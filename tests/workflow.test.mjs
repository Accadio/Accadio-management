import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { demoPassword } from '../src/demo.js';
import { addBusinessDays, businessDate } from '../src/shared.js';

test('ACCADIO core workflow against a fresh D1 and private R2', async t => {
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true, scriptPath: 'dist/server/index.js', compatibilityDate: '2026-11-20',
    d1Databases: ['DB'], r2Buckets: ['BUCKET'], bindings: { DEMO_MODE: '1' }
  }));
  t.after(() => runtime.dispose());
  const db = await runtime.getD1Database('DB');
  for (const file of (await readdir('drizzle')).filter(file => file.endsWith('.sql')).sort()) {
    const schema = await readFile('drizzle/' + file, 'utf8');
    const statements = schema.replace(/^--> statement-breakpoint$/gm, '').split(';').map(sql => sql.trim()).filter(Boolean);
    await db.batch(statements.map(sql => db.prepare(sql)));
  }
  const cookies = {};
  const makeId = () => crypto.randomUUID();
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l6sAAAAASUVORK5CYII=', 'base64');
  async function request(path, account, data, type = 'application/json', origin) {
    const headers = {};
    if (cookies[account]) headers.cookie = cookies[account];
    if (data !== undefined) headers['content-type'] = type;
    if (origin) headers.origin = origin;
    const response = await runtime.dispatchFetch('http://localhost' + path, {
      headers, method: data === undefined ? 'GET' : 'POST',
      body: data === undefined ? undefined : type === 'application/json' ? JSON.stringify(data) : data
    });
    const mime = response.headers.get('content-type') ?? '';
    const payload = mime.includes('json') ? await response.json() : mime.startsWith('image/') ? Buffer.from(await response.arrayBuffer()) : await response.text();
    return { status: response.status, payload, headers: response.headers };
  }
  function verify(result, expected = 200) {
    assert.equal(result.status, expected, JSON.stringify(result.payload));
    return result.payload;
  }
  async function signIn(username) {
    const result = await request('/api/sign-in', '', { username: username + '.demo', password: demoPassword });
    const payload = verify(result);
    cookies[username] = result.headers.get('set-cookie').split(';')[0];
    assert.match(result.headers.get('set-cookie'), /HttpOnly.*SameSite=Lax/);
    return payload;
  }
  const read = async (user, id) => verify(await request('/api/orders/' + id, user));
  const action = (user, order, name, extra = {}) => request('/api/orders/' + order.id + '/actions', user, {
    action: name, version: order.version, requestId: makeId(), ...extra
  });
  const act = async (user, order, name, extra) => verify(await action(user, order, name, extra));
  function draft(name, more = {}) {
    return {
      requestId: makeId(), brand: 'caramello', branch: 'central', bookingBranch: 'caramello', type: 'delivery',
      customer: name, address: 'Fictional test destination', dueDate: addBusinessDays(businessDate(), 2),
      dueTime: '16:15', designOrder: true, lines: [
        { flavour: 'Red Velvet', weight: '1 kg', shape: 'Round', quantity: 1, price: 60000, inscription: 'ജന്മദിനാശംസകൾ' },
        { flavour: 'Chocolate', weight: '0.5 kg', quantity: 1, price: 40000 }
      ], ...more
    };
  }
  async function prep(order, line) {
    return act('maker', order, 'line_ready', { lineId: line.id, batch: 'TEST-BATCH', ingredients: 'Flour 400 g lot TEST-01', qc: true });
  }
  let order, printInvoice, printPacking;
  await t.test('A and F: individual identities, scoped workspace data and fleet route checks', async () => {
    const users = {};
    for (const login of ['owner','admin','packing','verify','production','maker','rider1','rider2','rider3']) users[login] = await signIn(login);
    assert.deepEqual(new Set(Object.values(users).map(user => user.role)), new Set(['admin','packing','production','rider']));
    assert.equal(new Set(['rider1','rider2','rider3'].map(login => users[login].id)).size, 3);
    assert.equal(users.owner.is_owner, 1);
    assert.equal(users.admin.is_owner, 0);
    assert.equal(verify(await request('/api/fleet','owner')).configured, false);
    for (const username of ['admin','packing','verify','production','rider1','rider2','rider3']) verify(await request('/api/fleet',username), 403);
    verify(await request('/api/fleet',''), 401);
    verify(await request('/api/workspace',''), 401);
    const rider = verify(await request('/api/workspace','rider1'));
    assert.ok(rider.orders.length > 0 && rider.orders.every(item => item.rider_id === users.rider1.id));
    assert.equal(JSON.stringify(verify(await request('/api/workspace','packing'))).includes('coordinates'), false);
    verify(await request('/api/orders/demo-1046','rider2'), 404);
    verify(await request('/print/demo-1046/packing','rider1'), 403);
    verify(await request('/api/orders','production',draft('Forbidden')), 403);
    verify(await request('/api/sign-in','',{username:'packing.demo',password:demoPassword},'application/json','https://unrelated.example'),403);
    verify(await request('/api/orders','packing',draft('Outside scope',{brand:'accadio',bookingBranch:'lavanya'})),403);
  });
  await t.test('B: concurrent acceptance, line-level preparation, reminder and revision gate', async () => {
    const original = draft('Fictional two-line customer');
    order = verify(await request('/api/orders','packing',original),201);
    assert.equal(order.creator_name,'Meera Nair');
    assert.equal(verify(await request('/api/orders','packing',original),201).id,order.id);
    verify(await request('/api/orders','packing',{...original,requestId:makeId()}),409);
    verify(await request('/api/orders/' + order.id,'production'),404);
    const evidence = verify(await request('/api/orders/' + order.id + '/evidence?kind=design','packing',png,'image/png'),201);
    const proofPath = '/api/orders/' + order.id + '/evidence/' + evidence.id;
    assert.deepEqual(verify(await request(proofPath,'packing')),png);
    verify(await request(proofPath,''),401);
    order = await act('packing',order,'submit');
    const summary = verify(await request('/api/workspace','packing'));
    assert.ok(summary.alerts.some(alert => alert.orderId === order.id && alert.type === 'design'));
    const race = await Promise.all([action('production',order,'accept'),action('maker',order,'accept')]);
    assert.equal(race.filter(result => result.status === 200).length,1);
    assert.equal(race.filter(result => result.status === 409).length,1);
    order = verify(race.find(result => result.status === 200));
    assert.ok(['Devika Raj','Ishan Roy'].includes(order.state.acceptedBy));
    assert.equal(order.events.filter(event => event.action === 'accept').length,1);
    assert.deepEqual(verify(await request(proofPath,'production')),png);
    for (const line of order.state.lines) order = await act('production',order,'assign_maker',{lineId:line.id,staffId:'maker'});
    order = await prep(order,order.state.lines[0]);
    assert.equal(order.state.lines[0].makerName,'Ishan Roy');
    assert.equal(order.state.lines[0].batch,'TEST-BATCH');
    assert.equal(order.status,'preparing');
    assert.equal(order.state.lines[1].ready,false);
    order = await prep(order,order.state.lines[1]);
    const readyAlerts = verify(await request('/api/workspace','packing')).alerts.filter(alert => alert.type === 'ready' && alert.orderId === order.id);
    assert.equal(readyAlerts.length,1);
    verify(await request('/api/alerts/ack','packing',{alertId:readyAlerts[0].id}));
    verify(await request('/api/alerts/ack','packing',{alertId:readyAlerts[0].id}));
    assert.equal(verify(await request('/api/workspace','packing')).alerts.find(alert => alert.id === readyAlerts[0].id).acknowledged,true);
    order = await act('packing',order,'pack',{checked:true});
    verify(await action('packing',order,'verify',{checked:true}),403);
    order = await act('verify',order,'verify',{checked:true});
    const verifiedRevision = order;
    order = await act('packing',order,'revise',{lineId:order.state.lines[0].id,inscription:'Happy birthday!',reason:'Customer correction'});
    assert.equal(order.revision,2);
    assert.equal(order.state.needsAck,true);
    verify(await action('packing',verifiedRevision,'assign',{staffId:'rider-1',confirmed:true,checks:true,vehicle:'Fictional inspection'}),409);
    verify(await request('/print/' + order.id + '/invoice','packing'),409);
    order = await act('production',order,'ack_revision');
    order = await prep(order,order.state.lines[0]);
    order = await act('packing',order,'pack',{checked:true});
    order = await act('verify',order,'verify',{checked:true});
    assert.equal(order.state.check.revision,2);
  });
  await t.test('D: separate print documents, assignment security, custody retry and delivery evidence', async () => {
    printInvoice = verify(await request('/print/' + order.id + '/invoice','packing'));
    printPacking = verify(await request('/print/' + order.id + '/packing?format=thermal','packing'));
    assert.ok(printInvoice.includes(order.invoice_number) && printInvoice.includes('Fictional two-line customer'));
    assert.ok(printPacking.includes(order.packing_number) && printPacking.includes('Happy birthday!') && printPacking.includes('TEST-BATCH'));
    assert.ok(!printInvoice.includes('TEST-BATCH') && !printInvoice.includes('Happy birthday!') && !printInvoice.includes('Staff handover QR code'));
    assert.ok(printPacking.includes('Staff handover QR code'));
    order = await act('packing',order,'assign',{staffId:'rider-2',confirmed:true,checks:true,vehicle:'Fictional inspection'});
    order = await act('packing',order,'reassign',{staffId:'rider-1',confirmed:true,checks:true,vehicle:'Fictional inspection',reason:'Rider shift change'});
    assert.ok(order.events.some(event => event.action === 'reassign' && event.note.includes('Nila Thomas')));
    verify(await action('rider2',order,'accept_pickup'),404);
    verify(await action('packing',order,'accept_pickup'),403);
    const requestId = makeId();
    const pickup = await act('rider1',order,'accept_pickup',{requestId});
    verify(await action('rider1',order,'accept_pickup',{requestId}));
    assert.equal((await read('packing',order.id)).events.filter(event => event.action === 'accept_pickup').length,1);
    order = await act('rider1',pickup,'out');
    order = await act('rider1',order,'arrive');
    const proof = verify(await request('/api/orders/' + order.id + '/evidence?kind=delivery','rider1',png,'image/png'),201);
    order = await act('rider1',order,'deliver',{receiver:'Fictional recipient',confirmed:true,evidenceId:proof.id});
    assert.equal(order.state.delivery.method,'photo');
    assert.deepEqual(verify(await request('/api/orders/' + order.id + '/evidence/' + proof.id,'rider1')),png);
    verify(await request('/api/orders/' + order.id + '/evidence/' + proof.id,'rider2'),404);
    verify(await request('/api/orders/' + order.id + '/evidence/' + proof.id,'production'),404);
    order = await act('packing',order,'complete');
    assert.equal(order.status,'completed');
    assert.equal(order.money.due,100000);
  });
  await t.test('D: failed delivery and inspected return', async () => {
    let failed = await read('rider1','demo-1046');
    failed = await act('rider1',failed,'accept_pickup');
    failed = await act('rider1',failed,'out');
    failed = await act('rider1',failed,'fail',{reason:'No receiver at fictional address'});
    failed = await act('rider1',failed,'return_pending',{reason:'Returned to Central Kitchen'});
    failed = await act('packing',failed,'return',{checked:true,reason:'Inspected. No damage.'});
    assert.equal(failed.status,'returned');
  });
  await t.test('E: exact balances, split receipts, partial verified handover, duplicate retry and overdue alert', async () => {
    const a = verify(await request('/api/orders','packing',draft('Advance customer',{advance:40000,advanceMethod:'cash'})),201);
    assert.equal(a.money.due,100000);
    assert.equal(a.money.pending,40000);
    verify(await action('packing',a,'verify_payment',{paymentId:a.payments[0].id}),403);
    assert.equal((await act('verify',a,'verify_payment',{paymentId:a.payments[0].id})).money.due,60000);
    order = await act('rider1',order,'receipt',{method:'upi',amount:60000,reference:'FICTIONAL-UPI'});
    assert.equal(order.money.due,100000);
    assert.equal(order.money.cashHeld,0);
    order = await act('rider1',order,'receipt',{method:'cash',amount:40000});
    assert.equal(order.money.pending,100000);
    for (const payment of order.payments) order = await act('verify',order,'verify_payment',{paymentId:payment.id});
    assert.equal(order.money.due,0);
    assert.equal(order.money.cashHeld,40000);
    order = await read('rider1',order.id);
    const requestId = makeId();
    const before = order;
    order = await act('rider1',order,'handover',{amount:25000,requestId});
    verify(await action('rider1',before,'handover',{amount:25000,requestId}));
    assert.equal(order.money.pendingSettlement,25000);
    assert.equal(order.money.cashHeld,40000);
    const event = order.payments.find(payment => payment.kind === 'handover');
    order = await act('verify',order,'verify_payment',{paymentId:event.id});
    assert.equal(order.money.cashHeld,15000);
    assert.equal(order.money.due,0);
    assert.equal(order.payments.length,3);
    await db.prepare("UPDATE orders SET state=json_set(state,'$.delivery.at','2000-01-01T00:00:00Z') WHERE id=?").bind(order.id).run();
    assert.ok(verify(await request('/api/workspace','owner')).alerts.some(alert => alert.type === 'cash' && alert.orderId === order.id));
  });
  await t.test('C: ready stock is scoped, matched and reserved atomically', async () => {
    const flavour = 'Fictional Apple Spice';
    const lotInput = { requestId:makeId(), brandId:'caramello', branchId:'central', flavour,
      weight:'1 kg', batch:'FICTIONAL-READY-LOT', quantity:1, expiry:addBusinessDays(businessDate(),2), qc:true };
    verify(await request('/api/ready-stock','packing',lotInput),403);
    verify(await request('/api/ready-stock','rider1'),403);
    verify(await request('/api/ready-stock','maker',{...lotInput,qc:false}),400);
    const lot = verify(await request('/api/ready-stock','maker',lotInput),201);
    verify(await request('/api/ready-stock','maker',lotInput),201);
    const fresher = verify(await request('/api/ready-stock','maker',{
      ...lotInput, requestId:makeId(), batch:'FICTIONAL-LATER-LOT', expiry:addBusinessDays(businessDate(),3)
    }),201);
    const baseLine = { flavour, weight:'1 kg', quantity:1, price:90000, inscription:'Fictional order text' };
    const orders = [];
    for (const customer of ['Fictional reserve A','Fictional reserve B']) {
      const booked = verify(await request('/api/orders','packing',draft(customer,{lines:[baseLine]})),201);
      orders.push(await act('packing',booked,'submit'));
    }
    const mismatch = verify(await request('/api/orders','packing',draft('Fictional other brand',{
      brand:'accadio',bookingBranch:'central',lines:[baseLine]
    })),201);
    await act('packing',mismatch,'submit');
    const path = candidate => '/api/orders/' + candidate.id + '/ready-stock';
    const data = (candidate, lotId = lot.id) => ({ lotId, lineId:candidate.state.lines[0].id,
      requestId:makeId(), confirmed:true, version:candidate.version });
    assert.deepEqual(verify(await request(path(mismatch)+'?line='+mismatch.state.lines[0].id,'packing')).lots,[]);
    verify(await request(path(orders[0]),'packing',data(orders[0],fresher.id)),409);
    const candidates = verify(await request(path(orders[0])+'?line='+orders[0].state.lines[0].id,'packing'));
    assert.equal(candidates.lots[0].id,lot.id);
    const attempts = orders.map(candidate => data(candidate));
    const race = await Promise.all([
      request(path(orders[0]),'packing',attempts[0]),
      request(path(orders[1]),'production',attempts[1])
    ]);
    assert.deepEqual(race.map(result => result.status).sort(),[201,409]);
    const winner = race.findIndex(result => result.status === 201);
    const account = winner === 0 ? 'packing' : 'production';
    assert.equal(verify(await request(path(orders[winner]),account,attempts[winner])).id,attempts[winner].requestId);
    const ledger = verify(await request('/api/ready-stock','packing'));
    assert.equal(ledger.lots.find(row => row.id === lot.id).reserved,1);
    assert.equal(ledger.lots.find(row => row.id === fresher.id).reserved,0);
    const allocation = ledger.reservations.find(row => row.lot_id === lot.id);
    assert.equal(allocation.reference,orders[winner].number);
    assert.equal(allocation.inscription,baseLine.inscription);
    const current = await read(account,orders[winner].id);
    assert.ok(current.events.some(event => event.action === 'reserve_cake'));
    verify(await request('/api/orders/'+current.id+'/release-stock',account,{
      requestId:makeId(), reservationId:allocation.id, version:current.version, reason:'Fictional staff correction'
    }));
    const released = verify(await request('/api/ready-stock','packing'));
    assert.equal(released.lots.find(row => row.id === lot.id).reserved,0);
    assert.equal(released.reservations.some(row => row.lot_id === lot.id),false);
  });
  await t.test('H: TV branch scope, display allowlist, concurrent sessions and authenticated return', async () => {
    const draftId = makeId();
    const form = { form:'new-form', fields:[{ name:'customer', value:'Private unsaved booking' }] };
    cookies.oldOwner = cookies.owner;
    await signIn('owner');
    const privateOrder = await read('owner','demo-1044');
    verify(await request('/api/tv','owner'),404);
    verify(await request('/api/tv/enter','packing',{branchId:'central'}),403);
    verify(await request('/api/tv/enter','owner',{branchId:'unassigned'}),403);
    verify(await request('/api/tv',''),401);
    verify(await request('/api/tv/enter','owner',{branchId:'central',draftId,draft:form}));
    assert.equal((await request('/api/tv','owner')).headers.get('cache-control'),'no-store');
    for (const account of ['owner','oldOwner']) {
      for (const path of ['/api/me','/api/workspace','/api/orders/demo-1044','/print/demo-1044/invoice','/api/fleet','/api/demo','/api/ready-stock'])
        assert.equal(verify(await request(path,account,undefined),423).code,'tv_locked');
      verify(await request('/api/orders','owner',draft('Attempt while locked')),423);
      verify(await request('/api/sign-out',account,{}),423);
      verify(await request('/api/tv/draft/restore',account,{draftId}),423);
      verify(await request('/api/tv/enter',account,{branchId:'lavanya'}),423);
    }
    assert.ok(verify(await request('/api/workspace','admin')).orders.length);
    const restricted = await request('/api/sign-in','',{ username:'owner.demo', password:demoPassword });
    assert.deepEqual(verify(restricted),{ mode:'tv' });
    cookies.recoveredOwner = restricted.headers.get('set-cookie').split(';')[0];
    verify(await request('/api/workspace','recoveredOwner'),423);
    const board = verify(await request('/api/tv?branchId=lavanya','owner'));
    assert.deepEqual(Object.keys(board).sort(),['branch','counts','day','generatedAt','urgent']);
    assert.equal(board.branch,'ACCADIO Central Kitchen');
    assert.equal(board.day,businessDate());
    assert.ok(board.urgent.length && board.urgent.length <= 3);
    for (const item of board.urgent) assert.deepEqual(Object.keys(item).sort(),['dueAt','reference','status']);
    assert.ok(!JSON.stringify(board).includes('Demo') && !JSON.stringify(board).includes('money'));
    assert.deepEqual(Object.keys(board.counts).sort(),['completed','out','preparing','ready']);
    assert.ok(board.counts.completed >= 2);
    const originalDue = (await db.prepare('SELECT due_at FROM orders WHERE id=?').bind('demo-1047').first()).due_at;
    await db.prepare("UPDATE orders SET due_at=? WHERE id='demo-1047'").bind('2000-01-01T16:00:00+05:30').run();
    const carryover = verify(await request('/api/tv','oldOwner'));
    assert.equal(carryover.urgent[0].reference,'AC-1047');
    assert.equal(carryover.counts.ready,board.counts.ready - 1);
    await db.prepare("UPDATE orders SET due_at=? WHERE id='demo-1047'").bind(originalDue).run();

    verify(await request('/api/tv/unlock','owner',{username:'owner.demo',password:'invalid'}),401);
    verify(await request('/api/tv/unlock','owner',{username:'admin.demo',password:demoPassword}),403);
    verify(await request('/api/workspace','owner'),423);
    const unlock = await request('/api/tv/unlock','owner',{username:'owner.demo',password:demoPassword});
    assert.equal(verify(unlock).id,'owner');
    cookies.owner = unlock.headers.get('set-cookie').split(';')[0];
    verify(await request('/api/workspace','oldOwner'),401);
    verify(await request('/api/workspace','recoveredOwner'),401);
    assert.deepEqual(verify(await request('/api/tv/draft/restore','owner',{draftId})),{ draft:form });
    assert.deepEqual(verify(await request('/api/tv/draft/restore','owner',{draftId})),{ draft:null });
    assert.deepEqual((await read('owner','demo-1044')).money,privateOrder.money);

    const photoId = makeId();
    const photoForm = new FormData();
    photoForm.append('payload',JSON.stringify({branchId:'lavanya',draftId:photoId,draft:{form:'upload-form'}}));
    photoForm.append('attachment',new File([png],'private-photo.png',{type:'image/png'}));
    const multipart = new Request('http://localhost/api/tv/enter',{method:'POST', body:photoForm});
    const photoLock = await runtime.dispatchFetch(multipart.url,{
      method:'POST',headers:{cookie:cookies.admin,'content-type':multipart.headers.get('content-type')},
      body:new Uint8Array(await multipart.arrayBuffer())
    });
    assert.equal(photoLock.status,200,await photoLock.text());
    verify(await request('/api/tv/draft/restore','admin',{draftId:photoId}),423);
    const empty = verify(await request('/api/tv','admin'));
    assert.equal(empty.branch,'Lavanya Demo Counter');
    assert.deepEqual(empty.counts,{preparing:0,ready:0,out:0,completed:0});
    assert.deepEqual(empty.urgent,[]);
    const adminUnlock = await request('/api/tv/unlock','admin',{username:'admin.demo',password:demoPassword});
    assert.equal(verify(adminUnlock).is_owner,0);
    cookies.admin = adminUnlock.headers.get('set-cookie').split(';')[0];
    verify(await request('/api/fleet','admin'),403);
    const attachment = verify(await request('/api/tv/draft/restore','admin',{draftId:photoId}));
    assert.deepEqual(attachment.draft,{form:'upload-form'});
    assert.equal(attachment.photo.name,'private-photo.png');
    assert.deepEqual(Buffer.from(attachment.photo.encoded,'base64'),png);
    const bucket = await runtime.getR2Bucket('BUCKET');
    assert.equal((await bucket.list({prefix:'tv-drafts/'})).objects.length,0);
  });
  await t.test('Session revocation and a disabled demo mode', async () => {
    const loggedOut = verify(await request('/api/sign-out','packing',{}));
    assert.equal(loggedOut.ok,true);
    verify(await request('/api/workspace','packing'),401);
    await runtime.setOptions(convertV4MiniflareOptions({
      modules: true, scriptPath: 'dist/server/index.js', compatibilityDate: '2026-11-20',
      d1Databases: ['DB'], r2Buckets: ['BUCKET'], bindings: { DEMO_MODE: '0' }
    }));
    assert.equal(verify(await request('/api/demo','')).enabled,false);
    verify(await request('/api/me','owner'),401);
    verify(await request('/api/sign-in','',{username:'owner.demo',password:demoPassword}),401);
  });
});
