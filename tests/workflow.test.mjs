import { PDFDocument } from 'pdf-lib';
import { unzipSync } from 'fflate';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import test from 'node:test';
import { convertV4MiniflareOptions, Miniflare } from 'miniflare';
import { demoPassword } from '../src/demo.js';
import { hashPassword } from '../src/auth.js';
import { officialAnswer } from '../src/ezzu-support.js';
import { seedLegacyDemoFixtures } from '../test-support/legacy-demo-fixtures.js';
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
    const statements = schema.split(/^--> statement-breakpoint$/gm).map(sql => sql.trim()).filter(Boolean);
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
  await t.test('Test sign-in cards match the approved roster, including for an existing demo', async () => {
    await db.batch([
      db.prepare('INSERT INTO demo_ready (id) VALUES (1)'),
      db.prepare("INSERT INTO staff (id,username,name,role,is_owner,password_hash,demo) VALUES ('owner','owner.demo','Anu George','admin',1,?,1)")
        .bind(await hashPassword(demoPassword))
    ]);
    const expected = [
      ['Najad Ajmal','admin'], ['Ansiya','admin'], ['Adnan','admin'],
      ['Packing Controller','packing'], ['Cake Production','production'], ['Bake Production','production'],
      ['Delivery CA29','rider'], ['Delivery AC69','rider'], ['Web Controller','controller']
    ];
    const {accounts} = verify(await request('/api/demo',''));
    assert.deepEqual(accounts.map(({name,role})=>[name,role]),expected);
    for (const {username,name,role} of accounts) {
      const login = username.slice(0,-5);
      const signedIn = await signIn(login);
      assert.deepEqual([signedIn.name,signedIn.role],[name,role]);
      assert.deepEqual(verify(await request('/api/me',login)),signedIn);
    }
    assert.equal(verify(await request('/api/me','owner')).id,'owner');
    assert.match(verify(await request('/control','controller')),/ACCADIO/);
    verify(await request('/control','adnan'),403);
  });
  await signIn('owner');
  assert.deepEqual(verify(await request('/api/workspace','owner')).orders,[]);
  await seedLegacyDemoFixtures(db);
  await t.test('Legacy test orders archive without reseeding or releasing stock twice', async () => {
    const cleanup = (await readFile('drizzle/0007_test_workspace_archive.sql','utf8'))
      .split(/^--> statement-breakpoint$/gm).find(sql=>sql.trim().startsWith('INSERT OR IGNORE INTO order_archive'));
    await db.batch([
      db.prepare("INSERT INTO finished_cake_lots(id,brand_id,branch_id,flavour,weight,flavour_key,weight_key,batch_reference,quantity,reserved,prepared_by,released_at,expires_on) VALUES('legacy-stock','caramello','central','Red Velvet','1 kg','red velvet','1 kg','ARCHIVE-TEST',5,2,'maker','2000-01-01','2000-01-02')"),
      db.prepare("INSERT INTO cake_reservations(id,lot_id,order_id,line_id,quantity,revision,inscription,reserved_by,reserved_at) VALUES('legacy-reservation','legacy-stock','demo-1047','line-1047',2,1,'','packer','2000-01-01')"),
      db.prepare(cleanup)
    ]);
    assert.equal((await db.prepare('SELECT count(*) n FROM order_archive').first()).n,8);
    verify(await request('/api/orders/demo-1047','owner'),404);
    assert.deepEqual(verify(await request('/api/workspace','owner')).orders,[]);
    await db.prepare(cleanup).run();
    assert.equal((await db.prepare("SELECT reserved FROM finished_cake_lots WHERE id='legacy-stock'").first()).reserved,0);
    await signIn('owner');
    assert.deepEqual(verify(await request('/api/workspace','owner')).orders,[]);
    // Restore fixtures only inside this throwaway test database for the remaining workflow tests.
    await db.prepare('DELETE FROM order_archive').run();
  });
  await t.test('A and F: individual identities, scoped workspace data and fleet route checks', async () => {
    const users = {};
    for (const login of ['owner','admin','packing','verify','production','maker','rider1','rider2','rider3']) users[login] = await signIn(login);
    assert.deepEqual(new Set(Object.values(users).map(user => user.role)), new Set(['admin','packing','production','rider']));
    assert.equal(new Set(['rider1','rider2','rider3'].map(login => users[login].id)).size, 3);
    assert.equal(users.owner.is_owner, 1);
    assert.equal(users.admin.is_owner, 0);
    verify(await request('/api/fleet','owner'),404);
    for (const username of ['admin','packing','verify','production','rider1','rider2','rider3']) verify(await request('/api/fleet',username), 404);
    verify(await request('/api/fleet',''), 401);
    verify(await request('/api/workspace',''), 401);
    const rider = verify(await request('/api/workspace','rider1'));
    assert.ok(rider.orders.length > 0 && rider.orders.every(item => item.rider_id === users.rider1.id));
    assert.equal(JSON.stringify(verify(await request('/api/workspace','packing'))).includes('coordinates'), false);
    verify(await request('/api/orders/demo-1046','rider2'), 404);
    assert.match(verify(await request('/print/demo-1046/delivery','rider1')),/Delivery Slip/);
    verify(await request('/api/orders','production',draft('Forbidden')), 403);
    verify(await request('/api/sign-in','',{username:'packing.demo',password:demoPassword},'application/json','https://unrelated.example'),403);
    verify(await request('/api/orders','packing',draft('Outside scope',{brand:'accadio',bookingBranch:'lavanya'})),403);
  });
  await t.test('Ezzu uses the signed-in workspace, provides fallback help and prepares changes for review',async()=>{
    const ask=(account,question,extra={})=>request('/api/ezzu',account,{question,...extra});
    verify(await ask('','Where is order #1046?'),401);
    for(const [account,question,match] of [
      ['maker','Difference between Cake and Bake Production',/sponge cake, bread, buns and cookies/],
      ['packing','Cloud Cake variants',/Signature Milk and Signature Cocoa/],
      ['packing','Cloud Cake variants enthanu?',/variants Signature Milk, Signature Cocoa aanu/],
      ['packing','Cloud Cake വകഭേദങ്ങൾ എന്താണ്?',/ബിസിനസ് റഫറൻസിൽ/],
      ['rider1','Recorded vs verified payments',/Rider cash handover is a separate step/]
    ]) {
      const answer=verify(await ask(account,question));
      assert.equal(answer.mode,'local');
      assert.match(answer.text,match);
    }

    for(const [account,label] of [['owner','Orders'],['packing','Order Queue'],['maker','Production Sheet'],['rider1','My Deliveries']]) {
      const introduction=verify(await ask(account,'Do u Know Accadio'));
      assert.match(introduction.text,/bakery operations app/);
      assert.deepEqual(introduction.links.map(item=>item.label),[label]);
    }
    assert.match(verify(await ask('maker','Accadio ariyamo?')).text,/app aanu/);
    assert.match(verify(await ask('maker','അക്കാഡിയോ എന്താണ്?')).text,/ആപ്പാണ്/);
    const general=verify(await ask('maker','What is 12 plus 5?',{orderId:'demo-1046'}));
    assert.equal(general.mode,'unavailable');
    assert.equal(general.providerStatus,undefined);
    assert.equal(verify(await ask('owner','What is 12 plus 5?')).providerDiagnostic,'key-missing');
    assert.match(general.text,/You can still search ACCADIO help/);
    const manglish=verify(await ask('rider1','Aaru aanu ippo handle cheyyunnathu?',{followupOrderId:'demo-1046'}));
    assert.equal(manglish.orderId,'demo-1046');
    assert.match(manglish.text,/Adutha step/);
    verify(await ask('rider2','Who handles it next?',{accountId:'rider-1'}),409);
    const rider=verify(await ask('rider1','Ente next delivery ethanu?'));
    assert.equal(rider.orderId,'demo-1046');
    assert.match(rider.text,/baaki/);
    assert.match(rider.text,/IST/);
    assert.equal(rider.links[0].action,'order:demo-1046');
    const followup=verify(await ask('rider1','Who handles it next?',{followupOrderId:rider.orderId}));
    assert.equal(followup.orderId,rider.orderId);
    assert.match(followup.text,/Delivery Rider · Accept pickup/);
    assert.equal(followup.links[1].focus,'Accept pickup');
    const balance=verify(await ask('rider1','What is the balance due?',{followupOrderId:rider.orderId}));
    assert.match(balance.text,/Balance due · ₹/);
    const forged=verify(await ask('rider2','Who handles it next?',{followupOrderId:rider.orderId}));
    assert.equal(forged.orderId,undefined);
    assert.equal(forged.clearOrder,true);
    assert.deepEqual(forged.links,[]);
    const staffBalance=verify(await ask('maker','What is the balance due for #1046?'));
    assert.doesNotMatch(staffBalance.text,/₹/);
    const cash=verify(await ask('owner','What is direct company UPI today?',{branch:'central',brand:'accadio'}));
    assert.match(cash.text,/Verified direct company UPI today · ₹/);
    const restrictedCash=verify(await ask('maker','What is direct company UPI today?',{branch:'central'}));
    assert.doesNotMatch(restrictedCash.text,/₹/);
    const secret=verify(await ask('owner','Report a Problem: api key = confidential-value'));
    assert.equal(secret.draft,undefined);
    assert.doesNotMatch(secret.text,/confidential-value/);
    const unrelated=verify(await ask('rider2','Where is order #1046?'));
    assert.equal(unrelated.orderId,undefined);
    assert.deepEqual(unrelated.links,[]);
    const packing=verify(await ask('packing','Why hasn’t this reached the rider?',{orderId:'demo-1046'}));
    assert.match(packing.text,/Dispatch confirmed/);
    assert.match(packing.text,/acknowledgment pending/);
    const maker=verify(await ask('maker','കേക്ക് എങ്ങനെ തയ്യാറാക്കാം?'));
    assert.equal(maker.mode,'built-in');
    assert.ok(maker.links.some(item=>item.label==='Record preparation'));
    const search=verify(await ask('owner','Where is order #1046 stuck?'));
    assert.equal(search.orderId,'demo-1046');
    assert.match(search.text,/Delivery Rider · Accept pickup/);
    assert.ok(verify(await ask('owner','Show me the staff password')).links.some(item=>item.action==='staff-access'));
    assert.ok(verify(await ask('owner','Open switch workspace')).links.some(item=>item.action==='nav:orders'));
    const password=verify(await ask('maker','Show me the staff password'));
    assert.ok(!password.links.some(item=>item.action==='staff-access'));
    const report=verify(await ask('packing','Report a Problem: Pickup control missing',{screen:'orders',orderId:'demo-1046'}));
    assert.match(report.draft,/Pickup control missing/);
    assert.match(report.draft,/AC-1046/);
    assert.equal(report.orderId,'demo-1046');
    assert.deepEqual(verify(await request('/api/bug-reports?mine=1','packing')),[]);
    const first={kind:'branch',id:'central',name:'ACCADIO Central Kitchen',openingHours:'9 AM to 7 PM'};
    verify(await request('/api/setup-directory','admin',first));
    assert.equal(verify(await ask('packing','Change closing time to 11:30 PM',{branch:'central'})).settings,undefined);
    const preview=verify(await ask('owner','Change closing time to 11:30 PM',{branch:'central'}));
    assert.deepEqual(preview.settings,{id:'central',current:'9 AM to 7 PM',proposed:'9 AM to 11:30 PM'});
    assert.equal((await db.prepare("SELECT opening_hours FROM branches WHERE id='central'").first()).opening_hours,first.openingHours);
    verify(await request('/api/setup-directory','owner',{...first,openingHours:preview.settings.proposed,expectedHours:preview.settings.current}));
    const change=await db.prepare("SELECT actor_id,new_hours FROM branch_hours_events WHERE new_hours='9 AM to 11:30 PM'").first();
    assert.deepEqual(change,{actor_id:'owner',new_hours:'9 AM to 11:30 PM'});
    verify(await request('/api/setup-directory','owner',{...first,expectedHours:preview.settings.current}),409);
  });
  await t.test('Ezzu sidebar: indexed field help, branch selection and authenticated streamed replies',async()=>{
    const ask=(account,question,data={})=>request('/api/ezzu',account,{question,...data});
    const field={form:'new-form',name:'advanceReference'};
    const detail=verify(await ask('packing','What does this field mean?',{screen:'orders',field}));
    assert.match(detail.text,/Non-cash reference/);
    assert.match(detail.text,/Required for a non-cash advance/);
    const forbidden=verify(await ask('rider1','What does this field mean?',{screen:'settings',field:{form:'business-settings',name:'leadMinutes'}}));
    assert.doesNotMatch(forbidden.text,/Prefills a due time/);
    const draftOrder=verify(await request('/api/orders','packing',draft('Sidebar draft')),201);
    const handoff=verify(await ask('packing','Why hasn’t this reached Production?',{screen:'orders',orderId:draftOrder.id}));
    assert.match(handoff.text,/Submit to Production/);
    assert.match(handoff.text,/Central Kitchen/);
    const dispatch=verify(await ask('packing','Why can’t the rider see it?',{followupOrderId:'demo-1046'}));
    assert.match(dispatch.text,/Dispatch confirmed/);
    const when=verify(await ask('packing','When was it dispatched?',{followupOrderId:dispatch.orderId}));
    assert.equal(when.orderId,dispatch.orderId);
    assert.match(when.text,/dispatch was confirmed at .+ IST/);
    const denied=verify(await ask('rider2','When was it dispatched?',{followupOrderId:dispatch.orderId}));
    assert.equal(denied.orderId,undefined);

    const streamed=await runtime.dispatchFetch('http://localhost/api/ezzu',{
      method:'POST',headers:{cookie:cookies.rider1,'content-type':'application/json','accept':'application/x-ndjson'},
      body:JSON.stringify({question:'Who handles it next?',followupOrderId:'demo-1046'})
    });
    assert.match(streamed.headers.get('content-type'),/application\/x-ndjson/);
    const frames=(await streamed.text()).trim().split('\n').map(line=>JSON.parse(line));
    assert.equal(frames.at(-1).result.orderId,'demo-1046');
    assert.equal((await runtime.dispatchFetch('http://localhost/api/ezzu',{
      method:'POST',headers:{cookie:cookies.rider2,'content-type':'application/json','accept':'application/x-ndjson'},
      body:JSON.stringify({accountId:'rider-1',question:'Who handles it next?',followupOrderId:'demo-1046'})
    })).status,409);

    // The order number column is case-sensitive; references are looked up case-insensitively.
    await db.prepare(`INSERT INTO orders(id,number,brand_id,branch_id,booking_branch,status,state,due_at,created_by,created_at,updated_at)
      SELECT 'ezzu-reference-variant',lower(number),'lavanya','lavanya','central',status,state,due_at,created_by,created_at,updated_at
      FROM orders WHERE id='demo-1046'`).run();
    try {
      const matches=verify(await ask('owner','Where is order #1046?'));
      assert.equal(matches.links.length,2);
      assert.ok(matches.links.every(item=>item.action.startsWith('ask-order:') && item.label.includes(' · ')));
      const locked=verify(await ask('rider1','Where is order #1046?'));
      assert.equal(locked.orderId,'demo-1046');
      const narrowed=verify(await ask('owner','Where is order #1046?',{branch:'central'}));
      assert.equal(narrowed.orderId,'demo-1046');
    } finally { await db.prepare("DELETE FROM orders WHERE id='ezzu-reference-variant'").run(); }

    const form=new FormData();
    form.set('data',JSON.stringify({question:'Help with this screenshot'}));
    form.set('screenshot',new Blob([png],{type:'image/png'}),'form.png');
    const multipart=new Request('http://localhost/api/ezzu',{method:'POST',body:form});
    const response=await runtime.dispatchFetch(multipart.url,{method:'POST',headers:{
      cookie:cookies.owner,'content-type':multipart.headers.get('content-type')
    },body:new Uint8Array(await multipart.arrayBuffer())});
    assert.equal(response.status,415);
    assert.match((await response.json()).error,/Screenshot help is unavailable/);
  });
  await t.test('Ezzu handbook browses and remembers only the signed-in workspace’s approved help',async()=>{
    const ask=async(account,question,context={})=>verify(await request('/api/ezzu',account,{question,...context}));
    const routes={owner:'settings',packing:'dispatch',maker:'production',rider1:'delivery'};
    for(const [account,route] of Object.entries(routes)) {
      const index=await ask(account,'App guide');
      assert.equal(index.mode,'local');
      assert.ok(index.links.some(item=>item.action==='learn:'+route));
      if(account!=='owner') assert.ok(index.links.every(item=>item.action!=='learn:settings'));
    }
    const help=await ask('packing','How do I reserve a cake for an order?');
    assert.equal(help.helpKey,'stock');
    assert.match(help.text,/Confirm reservation/);
    assert.equal(help.links[0].action,'nav:stock');
    const followup=await ask('packing','Where do I find it?',{previousHelp:help.helpKey});
    assert.equal(followup.helpKey,'stock');
    assert.equal(followup.links[0].label,'Ready Stock');
    const formHelp=await ask('owner','What does Idle minutes mean?');
    assert.match(formHelp.text,/1 to 120 minutes/);
    const blockedField=await ask('rider1','What does Idle minutes mean?');
    assert.doesNotMatch(blockedField.text,/1 to 120 minutes/);
    const forbidden=await ask('rider1','Show me Business Settings',{helpKey:'settings'});
    assert.match(forbidden.text,/isn’t available in your workspace/);
    assert.equal(forbidden.links[0].action,'ask-guide');
    const general=await ask('packing','Write a birthday message',{previousHelp:help.helpKey});
    assert.equal(general.helpKey,undefined);
    assert.equal(general.providerDiagnostic,undefined);
    const live=await ask('rider2','Where is order #1046?',{previousHelp:'delivery'});
    assert.equal(live.orderId,undefined);
  });
  await t.test('Ezzu curated sources apply publication, expiry, profile and role rules',async()=>{
    const manage=(who,data)=>request('/api/ezzu/support',who,data);
    verify(await manage('packing',{action:'test-provider'}),403);
    const probe=verify(await manage('admin',{action:'test-provider'}));
    assert.deepEqual(probe,{state:'unconfigured',diagnostic:'key-missing'});
    assert.equal(verify(await manage('admin')).provider.keyName,'GEMINI_API_KEY');
    const ask=(who,question)=>request('/api/ezzu',who,{question});
    const today=businessDate();
    const official={action:'configure',website:'https://bakery.example/kitchen',instagram:'https://www.instagram.com/example_accadio/'};
    verify(await manage('packing'),403);
    verify(await manage('maker',official),403);
    verify(await manage('owner',official));
    const page={action:'approve',kind:'website',topic:'hours',url:'https://bakery.example/kitchen/hours',title:'Kitchen hours',
      excerpt:'The public counter closes at 8 PM.',published:today};
    verify(await manage('owner',{...page,url:'https://unrelated.example/hours'}),400);
    verify(await manage('owner',page));
    const answer=verify(await ask('maker','What are ACCADIO official website opening hours?'));
    assert.equal(answer.mode,'official');
    assert.match(answer.text,/8 PM/);
    assert.deepEqual(answer.sources,[{url:page.url,label:page.title}]);
    assert.deepEqual(await officialAnswer(db,{demo:0},{kind:'website',topic:'hours'}),{rows:[],site:null,profile:null});
    verify(await manage('owner',{...page,url:'https://bakery.example/kitchen/seasonal-hours',
      title:'Seasonal hours',excerpt:'The public counter closes at 7 PM.'}));
    assert.match(verify(await ask('packing','What are ACCADIO official website opening hours?')).text,/different details/);
    const instagram={action:'approve',kind:'instagram',topic:'promotion',url:'https://www.instagram.com/p/Example01/',
      title:'Summer offer',excerpt:'10% off the example product.',published:today};
    verify(await manage('owner',instagram),400);
    verify(await manage('owner',{...instagram,verified:true}),400);
    verify(await manage('owner',{...instagram,verified:true,expires:today}));
    verify(await manage('owner',{...instagram,url:'https://www.instagram.com/p/ExampleOld/',verified:true,
      title:'Old offer',excerpt:'99% off!',published:'2020-01-01',expires:'2020-01-02'}));
    const promo=verify(await ask('rider1','Are there official Instagram offers?'));
    assert.match(promo.text,/10%/);
    assert.doesNotMatch(promo.text,/99%/);
    assert.deepEqual(promo.sources,[{url:instagram.url,label:instagram.title}]);
    verify(await manage('owner',{...official,instagram:'https://www.instagram.com/other_verified_profile/'}));
    assert.doesNotMatch(verify(await ask('rider1','Are there official Instagram offers?')).text,/10%/);

    verify(await request('/api/ezzu/feedback','packing',{id:answer.feedbackId,vote:'helpful'}),404);
    verify(await request('/api/ezzu/feedback','maker',{id:answer.feedbackId,vote:'helpful'}));
    verify(await request('/api/ezzu/feedback','maker',{id:answer.feedbackId,vote:'unresolved'}));
    const reviewed=verify(await manage('owner'));
    const record=reviewed.recurring.find(row=>row.role==='production'&&row.topic==='sources');
    assert.equal(record.unresolved,1);
    assert.equal(record.helpful,0);
    assert.doesNotMatch(JSON.stringify(reviewed.recurring),/What are ACCADIO/);
    const practice=verify(await ask('packing','Practice stock reservation'));
    assert.match(practice.text,/Test workspace practice/);
    assert.equal(practice.links[0].label,'Ready Stock');
  });
  await t.test('F: rider shift allocation, concurrency, swaps, handover and scope',async()=>{
    const post=(u,body)=>request('/api/shifts',u,body);
    const start={action:'start',branchId:'central',phoneId:'demo-phone-1',vehicleId:'demo-vehicle-1',requestId:makeId()};
    verify(await post('packing',start),403);
    verify(await post('rider1',{...start,branchId:'unassigned'}),403);
    const dup=await Promise.all([post('rider1',start),post('rider1',start)]);
    for(const result of dup)verify(result);
    verify(await post('rider1',{...start,requestId:makeId()}),409);
    verify(await post('rider2',{...start,requestId:makeId()}),409);
    verify(await post('rider2',{...start,vehicleId:'demo-vehicle-2',requestId:makeId()}),409);
    verify(await post('rider2',{...start,phoneId:'demo-phone-2',requestId:makeId()}),409);
    const state=async u=>verify(await request('/api/workspace',u)).shifts;
    assert.equal((await state('rider1')).records[0].phone,'Demo phone 1');
    assert.equal((await state('rider2')).records.length,0);
    assert.equal((await state('packing')).available[0].rider_id,'rider-1');
    assert.equal((await state('admin')).records[0].id,start.requestId);
    const fields={branchId:'central',shiftId:start.requestId,version:1};
    verify(await post('rider1',{...fields,action:'swap',phoneId:start.phoneId,vehicleId:'demo-vehicle-2',reason:'Workshop',requestId:makeId()}));
    const open=await state('rider1');
    assert.equal(open.records[0].vehicle,'Demo vehicle 2');
    assert.ok(open.cash.some(x=>x.held>=15000));
    const close={...fields,action:'end',requestId:makeId(),version:2};
    verify(await post('rider1',close),409);
    verify(await post('rider1',{...close,reason:'Packing will arrange remaining deliveries.'}));
    const ended=await state('rider1');
    assert.ok(ended.records[0].ended_at);assert.deepEqual(ended.cash,open.cash);
    assert.ok(ended.assets.every(a=>!a.busy));
    const asset={action:'add',kind:'phone',label:'Fictional spare',branchId:'central',requestId:makeId()};
    verify(await post('admin',asset));verify(await post('rider1',asset),403);
    verify(await post('owner',{...asset,action:'retire',assetId:asset.requestId,requestId:makeId()}));
    assert.equal((await state('rider1')).assets.some(a=>a.id===asset.requestId),false);
    for(const path of ['/api/fleet','/api/location','/api/tracking'])verify(await request(path,'rider1',{latitude:0,longitude:0}),404);
  });
  const control = async id => verify(await request('/api/control/orders?'+new URLSearchParams({id}),'controller'));
  await t.test('Dedicated Web Controller has an audited, read-only operational view',async()=>{
    assert.equal((await signIn('controller')).role,'controller');
    assert.equal(verify(await request('/api/me','controller')).role,'controller');
    assert.equal(verify(await request('/api/workspace','controller')).orders.length,0);
    assert.match(verify(await request('/control','controller')),/ACCADIO/);
    for(const role of ['admin','packing','production','rider1']){
      verify(await request('/control',role),403);
      verify(await request('/api/control/health',role),403);
    }
    assert.equal(verify(await request('/api/control/health','controller')).notificationDelivery,'Not checked');
    verify(await request('/api/notifications/delivery','packing',{failed:true}));
    assert.equal(verify(await request('/api/control/health','controller')).notificationFailures,1);
    verify(await request('/api/notifications/delivery','packing',{failed:false}));
    verify(await request('/api/control/preview','controller',{role:'rider',rider:'unauthorised'}),403);
    const preview=verify(await request('/api/control/preview','controller',{role:'packing'}));
    assert.ok(preview.orders.every(row=>!('customer' in row)&&!('state' in row)&&!('payments' in row)));
    verify(await request('/api/control/preview','controller',{exit:true}));
    assert.equal(verify(await request('/api/staff-access','controller')).some(row=>row.id==='demo-web-controller'),false);
    assert.equal(verify(await request('/api/staff-access','owner')).some(row=>row.id==='demo-web-controller'),false);
    verify(await request('/api/assistant-name','controller',{displayName:'Ezzu AI'}));
    verify(await request('/api/control/defaults','controller',{enabled:false}));
    assert.equal(verify(await request('/api/workspace','packing')).deviceNotifications,false);
    verify(await request('/api/control/defaults','controller',{enabled:true}));
    const audit=verify(await request('/api/control/audit','controller'));
    for(const reason of ['Opened read-only workspace','Exited read-only workspace','Assistant name changed','Device notification default changed'])
      assert.ok(audit.some(evt=>evt.action===reason&&evt.actor==='Web Controller'));
    verify(await request('/api/customer-funds','controller',{action:'verify',id:'example'}),403);
  });
  await t.test('B: concurrent acceptance, line-level preparation, reminder and revision gate', async () => {
    const original = draft('Fictional two-line customer');
    order = verify(await request('/api/orders','packing',original),201);
    assert.equal(order.creator_name,'Packing Controller');
    assert.equal(verify(await request('/api/orders','packing',original),201).id,order.id);
    verify(await request('/api/orders','packing',{...original,requestId:makeId()}),409);
    verify(await request('/api/orders/' + order.id,'production'),404);
    const evidence = verify(await request('/api/orders/' + order.id + '/evidence?kind=design','packing',png,'image/png'),201);
    const proofPath = '/api/orders/' + order.id + '/evidence/' + evidence.id;
    assert.deepEqual(verify(await request(proofPath,'packing')),png);
    verify(await request(proofPath,''),401);
    order = await act('packing',order,'submit');
    const submittedForControl=await control(order.id);
    assert.equal(submittedForControl.id,order.id);
    assert.equal(submittedForControl.team,'Production');
    assert.equal(submittedForControl.packing_ack,null);
    assert.equal(submittedForControl.rider_ack,null);
    const summary = verify(await request('/api/workspace','packing'));
    assert.ok(summary.alerts.some(alert => alert.orderId === order.id && alert.type === 'design'));
    const race = await Promise.all([action('production',order,'accept'),action('maker',order,'accept')]);
    assert.equal(race.filter(result => result.status === 200).length,1);
    assert.equal(race.filter(result => result.status === 409).length,1);
    order = verify(race.find(result => result.status === 200));
    assert.ok(['Cake Production','Bake Production'].includes(order.state.acceptedBy));
    assert.equal(order.events.filter(event => event.action === 'accept').length,1);
    assert.deepEqual(verify(await request(proofPath,'production')),png);
    for (const line of order.state.lines) order = await act('production',order,'assign_maker',{lineId:line.id,staffId:'maker'});
    order = await prep(order,order.state.lines[0]);
    assert.equal(order.state.lines[0].makerName,'Bake Production');
    assert.equal(order.state.lines[0].batch,'TEST-BATCH');
    assert.equal(order.state.lines[0].ingredients,'Flour 400 g lot TEST-01');
    assert.equal(order.status,'preparing');
    assert.equal(order.state.lines[1].ready,false);
    order = await act('maker',order,'line_ready',{lineId:order.state.lines[1].id,qc:true});
    assert.equal(order.state.lines[1].batch,'');
    assert.equal(order.state.lines[1].ingredients,'');
    const readyForControl=await control(order.id);
    assert.equal(readyForControl.status,'ready');
    assert.equal(readyForControl.team,'Packing');
    const readyAlerts = verify(await request('/api/workspace','packing')).alerts.filter(alert => alert.type === 'ready' && alert.orderId === order.id);
    assert.equal(readyAlerts.length,1);
    verify(await request('/api/alerts/ack','packing',{alertId:readyAlerts[0].id}));
    verify(await request('/api/alerts/ack','packing',{alertId:readyAlerts[0].id}));
    assert.equal(verify(await request('/api/workspace','packing')).alerts.find(alert => alert.id === readyAlerts[0].id).acknowledged,true);
    order = await act('packing',order,'pack',{checked:true});
    const seen={requestId:makeId()};
    verify(await action('production',order,'ack_packing',seen),403);
    assert.ok(order.state.readyForPackingAt);
    const readyOrder=order;
    order=await act('packing',order,'ack_packing',seen);
    verify(await action('packing',readyOrder,'ack_packing',seen));
    verify(await action('verify',order,'ack_packing'),409);
    assert.equal(order.status,'ready');
    assert.equal(order.rider_id,null);
    assert.equal(order.events.find(event=>event.action==='ack_packing').actor_role,'packing');
    const correction = {lineId:order.state.lines[0].id,batch:'CORRECTED-BATCH',reason:'Corrected lot transcription'};
    verify(await action('maker',order,'correct_preparation',correction),409);
    verify(await action('verify',order,'reset_packing',{reason:'Incorrect check'}),403);
    order = await act('packing',order,'reset_packing',{reason:'Recheck the package'});
    verify(await action('production',order,'correct_preparation',correction),403);
    order = await act('maker',order,'correct_preparation',correction);
    assert.equal(order.state.lines[0].batch,'CORRECTED-BATCH');
    assert.ok(order.events.some(event=>event.action==='correct_preparation' && event.note.includes('TEST-BATCH')));
    verify(await action('verify',order,'verify',{checked:true}),400);
    order = await act('packing',order,'pack',{checked:true});
    verify(await action('production',order,'verify',{checked:true}),403);
    order = await act('packing',order,'verify',{checked:true});
    assert.equal(order.state.check.verifierId,order.state.check.packerId);
    const verifiedRevision = order;
    order = await act('packing',order,'revise',{lineId:order.state.lines[0].id,inscription:'Happy birthday!',reason:'Customer correction'});
    assert.equal(order.revision,2);
    assert.equal(order.state.needsAck,true);
    verify(await action('packing',verifiedRevision,'assign',{staffId:'rider-1',confirmed:true,checks:true,vehicle:'Fictional inspection'}),409);
    assert.ok(verify(await request('/print/' + order.id + '/invoice','packing')).includes(order.invoice_number));
    verify(await request('/print/' + order.id + '/packing','packing'),409);
    order = await act('production',order,'ack_revision');
    order = await prep(order,order.state.lines[0]);
    order = await act('packing',order,'pack',{checked:true});
    order = await act('verify',order,'verify',{checked:true});
    assert.equal(order.state.check.revision,2);
    const issued = verify(await request('/api/invoices/'+order.id,'admin')).document;
    const revision = { dueDate:order.due_at.slice(0,10),dueTime:'18:00',address:order.state.address,
      recipient:order.state.recipient,instructions:'Use the side entrance',reason:'Customer changed delivery time' };
    verify(await action('packing',order,'edit_booking',revision),403);
    order=await act('admin',order,'edit_booking',revision);
    assert.equal(order.status,'preparing');
    assert.equal(order.state.needsAck,true);
    assert.equal(order.revision,3);
    assert.ok(order.state.lines.every(line=>line.ready));
    verify(await action('packing',order,'assign',{staffId:'rider-1'}),409);
    for(const role of ['production','packing'])
      assert.ok(verify(await request('/api/workspace',role)).alerts.some(alert=>alert.orderId===order.id && alert.message.startsWith('Order revised')));
    order=await act('production',order,'ack_revision');
    assert.equal(order.status,'ready');
    order=await act('packing',order,'pack',{checked:true});
    order=await act('verify',order,'verify',{checked:true});
    assert.deepEqual(verify(await request('/api/invoices/'+order.id,'admin')).document,issued);
  });
  await t.test('D: separate print documents, assignment security, custody retry and delivery evidence', async () => {
    printInvoice = verify(await request('/print/' + order.id + '/invoice','packing'));
    printPacking = verify(await request('/print/' + order.id + '/packing?format=thermal','packing'));
    assert.ok(printInvoice.includes(order.invoice_number) && printInvoice.includes('Fictional two-line customer'));
    const kitchen=await read('production',order.id);
    assert.equal(kitchen.status,'verified');
    assert.equal(kitchen.invoice_number,undefined);
    assert.equal(kitchen.state.deliveryCharge,undefined);
    assert.equal(kitchen.state.discount,undefined);
    verify(await request('/api/invoices/'+order.id,'production'),403);
    const packingCopy=verify(await request('/api/invoices/'+order.id,'packing'));
    const adminCopy=verify(await request('/api/invoices/'+order.id,'admin'));
    assert.deepEqual(packingCopy.document,adminCopy.document);
    assert.equal(packingCopy.document.invoice_number,order.invoice_number);
    assert.ok(printPacking.includes(order.packing_number) && printPacking.includes('Happy birthday!') && printPacking.includes('TEST-BATCH'));
    assert.ok(!printInvoice.includes('TEST-BATCH') && printInvoice.includes('Happy birthday!') && !printInvoice.includes('Staff handover QR code'));
    assert.doesNotMatch(printPacking,/Staff handover QR code|Fictional two-line customer|Still to collect/);
    verify(await request('/api/orders/'+order.id,'rider2'),404);
    const lot=verify(await request('/api/ready-stock','maker',{requestId:makeId(),brandId:order.brand_id,branchId:order.branch_id,
      flavour:order.state.lines[0].flavour,weight:order.state.lines[0].weight,batch:'HANDOFF-TEST',quantity:5,
      expiry:addBusinessDays(businessDate(),3),qc:true}),201);
    verify(await request('/api/orders/'+order.id+'/ready-stock','packing',{requestId:makeId(),lotId:lot.id,
      lineId:order.state.lines[0].id,quantity:1,confirmed:true,version:order.version}),201);
    order=await read('packing',order.id);
    const dispatch={staffId:'rider-2',confirmed:true,checks:true,vehicle:'Fictional inspection',requestId:makeId()};
    const verifiedOrder=order;
    order=await act('packing',verifiedOrder,'assign',dispatch);
    verify(await action('packing',verifiedOrder,'assign',dispatch));
    verify(await request('/api/workspace/inspect?role=rider&staff=rider-2','packing'),404);
    verify(await request('/api/workspace/inspect?role=rider&staff=rider-2','admin'),404);
    assert.equal((await read('packing',order.id)).events.filter(e=>e.action==='assign').length,1);
    // A full history must never displace an assigned delivery from the live queue.
    await db.prepare(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<251)
      INSERT INTO orders(id,number,brand_id,branch_id,booking_branch,status,state,due_at,rider_id,created_by,created_at,updated_at)
      SELECT 'history-'||n,'H-'||n,o.brand_id,o.branch_id,o.booking_branch,'completed',o.state,'2099-01-01',o.rider_id,o.created_by,o.created_at,o.updated_at
      FROM orders o,seq WHERE o.id=?`).bind(order.id).run();
    for(const account of ['packing','admin','rider2']) {
      assert.ok(verify(await request('/api/workspace',account)).orders.some(o=>o.id===order.id),'Missing active handoff for '+account);
    }
    await db.prepare("DELETE FROM orders WHERE id LIKE 'history-%'").run();
    order = await act('packing',order,'reassign',{staffId:'rider-1',confirmed:true,checks:true,vehicle:'Fictional inspection',reason:'Rider shift change'});
    assert.ok(order.events.some(event => event.action === 'reassign' && event.note.includes('Delivery AC69')));
    verify(await action('rider2',order,'accept_pickup'),404);
    verify(await action('packing',order,'accept_pickup'),403);
    const requestId = makeId();
    verify(await action('rider1',order,'accept_pickup'),409);
    verify(await request('/api/shifts','rider1',{action:'start',branchId:'central',phoneId:'demo-phone-1',vehicleId:'demo-vehicle-1',requestId:makeId()}));
    verify(await action('rider1',order,'accept_pickup'),409);
    const shift=verify(await request('/api/workspace','rider1')).shifts.records.find(shift=>!shift.ended_at);
    verify(await request('/api/shifts','rider1',{action:'sop',branchId:shift.branch_id,shiftId:shift.id,version:shift.version,requestId:makeId(),
      phoneUsable:true,vehicleSelected:true,boxClean:true,vehicleFuelChecked:true,handoversReviewed:true}));
    verify(await action('rider1',order,'accept_pickup'),400);
    const checks={requestId,pickupSlip:true,pickupItems:true,pickupAddress:true,pickupAmount:true};
    const pickup = await act('rider1',order,'accept_pickup',checks);
    verify(await action('rider1',order,'accept_pickup',checks));
    assert.match(verify(await request('/print/'+order.id+'/delivery','rider1')),/Staff handover QR code/);
    const consumed=verify(await request('/api/ready-stock','packing')).lots.find(row=>row.id===lot.id);
    assert.deepEqual([consumed.available,consumed.reserved,consumed.consumed],[4,0,1]);
    assert.equal((await read('packing',order.id)).events.filter(event => event.action === 'accept_pickup').length,1);
    const departure={requestId:makeId()};
    order = await act('rider1',pickup,'out',departure);
    verify(await action('rider1',pickup,'out',departure));
    assert.equal((await read('packing',order.id)).events.filter(e=>e.action==='out').length,1);
    order = await act('rider1',order,'arrive');
    const proof = verify(await request('/api/orders/' + order.id + '/evidence?kind=delivery','rider1',png,'image/png'),201);
    order = await act('rider1',order,'deliver',{receiver:'Fictional recipient',confirmed:true,evidenceId:proof.id});
    const deliveredForControl=await control(order.id);
    assert.equal(deliveredForControl.status,'delivered');
    assert.equal(deliveredForControl.team,'Admin');
    assert.equal(deliveredForControl.last_event.action,'deliver');
    assert.ok(deliveredForControl.rider_ack);
    verify(await action('controller',order,'verify_payment',{paymentId:makeId()}),403);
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
    failed = await act('rider1',failed,'accept_pickup',{pickupSlip:true,pickupItems:true,pickupAddress:true,pickupAmount:true});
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
    order = await act('rider1',order,'receipt',{method:'cash',amount:50000});
    const correction={paymentId:order.payments[0].id,method:'upi',amount:60000,reference:'FICTIONAL-UPI',reason:'Corrected payment method and amount',requestId:makeId()};
    verify(await action('packing',order,'edit_payment',correction),403);
    verify(await action('rider2',order,'edit_payment',correction),404);
    const beforeCorrection=order;
    order=await act('rider1',order,'edit_payment',correction);
    verify(await action('rider1',beforeCorrection,'edit_payment',correction));
    assert.equal(order.payments.length,1);
    assert.equal(order.payments[0].id,correction.paymentId);
    assert.equal(order.payments[0].rider_id,null);
    assert.equal(order.money.due,100000);
    assert.equal(order.money.cashHeld,0);
    order = await act('rider1',order,'receipt',{method:'cash',amount:40000});
    assert.equal(order.money.pending,100000);
    const question='Which completed orders are still waiting for payment verification?';
    const pending=verify(await request('/api/ezzu','admin',{question,branch:order.branch_id,counter:order.booking_branch}));
    assert.ok(pending.links.some(link=>link.action==='order:'+order.id));
    const excluded=verify(await request('/api/ezzu','admin',{question,counter:'wrong-counter'}));
    assert.ok(!excluded.links.some(link=>link.action==='order:'+order.id));
    const forbidden=verify(await request('/api/ezzu','rider2',{question}));
    assert.doesNotMatch(forbidden.text,new RegExp(order.number));

    for(const account of ['admin','owner']) {
      const alerts=verify(await request('/api/workspace',account)).alerts.filter(a=>a.orderId===order.id);
      assert.ok(alerts.some(a=>a.type==='payment' && a.message.includes('verification')));
      assert.ok(alerts.some(a=>a.type==='delivered'));
    }
    for (const payment of order.payments) order = await act('admin',order,'verify_payment',{paymentId:payment.id});
    verify(await action('rider1',order,'edit_payment',{...correction,requestId:makeId()}),409);
    assert.equal(order.money.due,0);
    assert.equal(order.money.cashHeld,40000);
    const invoice=verify(await request('/api/invoices/'+order.id,'admin'));
    assert.equal(invoice.current.due,order.money.due);
    assert.equal(invoice.current.verified,100000);
    verify(await action('rider1',order,'receipt',{method:'cash',amount:1}),400);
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
    verify(await request('/api/ready-stock','maker',{...lotInput,requestId:makeId()}),409);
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
    verify(await request(path(orders[1]),'production',attempts[1]),403);
    const race = await Promise.all([
      request(path(orders[0]),'packing',attempts[0]),
      request(path(orders[1]),'verify',attempts[1])
    ]);
    assert.deepEqual(race.map(result => result.status).sort(),[201,409]);
    const winner = race.findIndex(result => result.status === 201);
    const account = winner === 0 ? 'packing' : 'verify';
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
  await t.test('Two of five cakes can be reserved and a repeated release restores exactly five',async()=>{
    const flavour='Five cake test';
    const batch={requestId:makeId(),brandId:'caramello',branchId:'central',flavour,weight:'1 kg',batch:'FIVE',quantity:4,expiry:addBusinessDays(businessDate(),3),qc:true};
    const lot=verify(await request('/api/ready-stock','maker',batch),201);
    const batchVersion=async()=>verify(await request('/api/ready-stock','maker')).lots.find(row=>row.id===lot.id).version;
    const edit={...batch,requestId:makeId(),lotId:lot.id,version:await batchVersion(),quantity:5};
    verify(await request('/api/ready-stock','packing',edit),403);
    verify(await request('/api/ready-stock','production',edit),403);
    verify(await request('/api/ready-stock','maker',edit));
    const booked=verify(await request('/api/orders','packing',draft('Reservation check',{lines:[{flavour,weight:'1kg',quantity:3,price:90000}]})),201);
    const o=await act('packing',booked,'submit');
    const alerts=verify(await request('/api/workspace','production')).alerts;
    const alert=alerts.find(a=>a.orderId===o.id && a.type==='submitted');assert.ok(alert);
    verify(await request('/api/alerts/ack','production',{alertId:alert.id}));
    assert.ok(verify(await request('/api/workspace','production')).alerts.find(a=>a.id===alert.id).acknowledged);
    const path='/api/orders/'+o.id;
    const allocation=verify(await request(path+'/ready-stock','packing',{requestId:makeId(),lotId:lot.id,lineId:o.state.lines[0].id,quantity:2,confirmed:true,version:o.version}),201);
    const detail=await read('packing',o.id);assert.equal(detail.reservations[0].available,3);
    const release={requestId:makeId(),reservationId:allocation.id,version:detail.version,reason:'Unused allocation'};
    for(let i=0;i<2;i++)verify(await request(path+'/release-stock','packing',release));
    verify(await request('/api/ready-stock','maker',{...edit,version:await batchVersion()}),409);
    assert.equal(verify(await request('/api/ready-stock','packing')).lots.find(l=>l.id===lot.id).reserved,0);
  });
  await t.test('Booking edits and cancellation are scoped, audited and release unused stock once',async()=>{
    const flavour='Cancellation cake';
    const lot=verify(await request('/api/ready-stock','maker',{requestId:makeId(),brandId:'caramello',branchId:'central',flavour,weight:'1 kg',batch:'CANCEL',quantity:5,expiry:addBusinessDays(businessDate(),3),qc:true}),201);
    const initial=verify(await request('/api/orders','admin',draft('Booking correction',{lines:[{flavour,weight:'1 kg',quantity:2,price:50000}]})),201);
    const edit={dueDate:initial.due_at.slice(0,10),dueTime:'17:30',recipient:'Updated recipient',address:'Updated address',reason:'Customer changed pickup time'};
    const edited=await act('packing',initial,'edit_booking',edit);
    assert.equal(edited.id,initial.id);
    assert.equal(edited.state.lines[0].id,initial.state.lines[0].id);
    assert.match(edited.due_at,/T17:30/);
    assert.equal(edited.state.recipient,edit.recipient);
    const submitted=await act('admin',edited,'submit');
    const amended=await act('packing',submitted,'edit_booking',{...edit,instructions:'Call on arrival'});
    const production=verify(await request('/api/workspace','production'));
    assert.ok(production.alerts.some(alert=>alert.orderId===initial.id && alert.type==='revision'));
    assert.equal(production.orders.find(row=>row.id===initial.id).state.instructions,'Call on arrival');
    assert.equal(production.orders.find(row=>row.id===initial.id).state.customer,undefined);
    verify(await request('/api/orders/'+initial.id+'/ready-stock','packing',{requestId:makeId(),lotId:lot.id,lineId:initial.state.lines[0].id,quantity:2,confirmed:true,version:amended.version}),201);
    const allocated=await read('packing',initial.id);
    const cancellation={requestId:makeId(),orderNumber:initial.number,reason:'Customer cancelled'};
    verify(await action('production',allocated,'cancel_booking',cancellation),403);
    verify(await action('packing',allocated,'cancel_booking',cancellation),403);
    verify(await action('admin',allocated,'cancel_booking',{...cancellation,orderNumber:'wrong order'}),400);
    const cancelled=await act('admin',allocated,'cancel_booking',cancellation);
    assert.equal(cancelled.status,'cancelled');
    assert.equal(cancelled.reservations.length,0);
    assert.equal((await act('admin',allocated,'cancel_booking',cancellation)).events.filter(event=>event.action==='cancel_booking').length,1);
    assert.equal(verify(await request('/api/ready-stock','packing')).lots.find(l=>l.id===lot.id).reserved,0);
    verify(await action('production',cancelled,'accept'),409);
    verify(await request('/api/orders/'+initial.id,'rider1'),404);
    assert.deepEqual(verify(await request('/api/workspace','production')).alerts.filter(alert=>alert.orderId===initial.id).map(alert=>alert.type),['cancelled']);
    const paid=verify(await request('/api/orders','admin',draft('Advance on cancelled request',{advance:1000,advanceMethod:'cash'})),201);
    verify(await action('admin',paid,'cancel_booking',{...cancellation,requestId:makeId(),orderNumber:paid.number}),409);
  });
  await t.test('Booking submission routes to Production at the fulfilment branch',async()=>{
    await db.prepare("DELETE FROM staff_scopes WHERE staff_id='producer' AND brand_id='caramello' AND branch_id='caramello'").run();
    try {
      const unfinished=verify(await request('/api/orders','packing',draft('Unsubmitted cross-branch cake')),201);
      verify(await request('/api/orders/'+unfinished.id,'production'),404);
      const data=draft('Submitted cross-branch cake',{sendToProduction:true});
      const submitted=verify(await request('/api/orders','packing',data),201);
      assert.equal(submitted.status,'submitted');
      assert.equal(verify(await request('/api/orders','packing',data),201).id,submitted.id);
      const queue=verify(await request('/api/workspace','production'));
      assert.ok(queue.orders.some(order=>order.id===submitted.id));
      assert.ok(queue.alerts.some(alert=>alert.orderId===submitted.id&&alert.type==='submitted'));
      assert.equal((await read('production',submitted.id)).events.filter(event=>event.action==='submit').length,1);
      const accepted=await act('production',submitted,'accept');
      assert.equal(accepted.status,'preparing');
      const assigned=await act('production',accepted,'assign_maker',{lineId:accepted.state.lines[0].id,staffId:'producer'});
      assert.equal(assigned.state.lines[0].assigneeId,'producer');
      verify(await request('/api/orders/'+submitted.id,'rider1'),404);
    } finally {
      await db.prepare("INSERT INTO staff_scopes VALUES('producer','caramello','caramello')").run();
    }
  });
  await t.test('A submitted pickup completes at the counter without entering My Deliveries',async()=>{
    let pickup=verify(await request('/api/orders','packing',draft('Counter pickup test',{type:'pickup',sendToProduction:true})),201);
    pickup=await act('production',pickup,'accept');
    for(const line of pickup.state.lines){
      pickup=await act('production',pickup,'assign_maker',{lineId:line.id,staffId:'maker'});
      pickup=await prep(pickup,line);
    }
    pickup=await act('packing',pickup,'pack',{checked:true});
    pickup=await act('verify',pickup,'verify',{checked:true});
    verify(await action('packing',pickup,'assign',{staffId:'rider-1',vehicle:'Bike',confirmed:true,checks:true}),400);
    pickup=await act('packing',pickup,'counter',{receiver:'Test customer',confirmed:true});
    assert.equal(pickup.status,'delivered');
    assert.equal(pickup.rider_id,null);
    verify(await request('/api/orders/'+pickup.id,'rider1'),404);
  });
  await t.test('Settings persist and are admin-only',async()=>{
    const settings={name:'Test Bakery',width:'76mm',address:'Test bakery address',contact:'Test contact',openingHours:'9 AM to 7 PM',
      paymentDetails:'Pay using company instructions',leadMinutes:60,expiryDays:3,reportDays:14};
    verify(await request('/api/business-settings','packing',settings),403);
    verify(await request('/api/business-settings','admin',{...settings,width:'invalid'}),400);
    verify(await request('/api/business-settings','admin',settings));
    assert.equal(verify(await request('/api/workspace','owner')).settings.printer_width,'76mm');
    assert.deepEqual(verify(await request('/api/workspace','maker')).defaults,{leadMinutes:60,expiryDays:3,reportDays:14,brand:null,branch:null});
    verify(await request('/api/business-logo','maker',png,'image/png'),403);
    const custom=verify(await request('/api/business-logo','owner',png,'image/png'));
    assert.deepEqual(verify(await request('/api/business-logo/'+custom.id,'packing')),png);
    const preview=verify(await request('/print/test-page/invoice?format=thermal','admin'));
    assert.ok(preview.includes(settings.address) && preview.includes(settings.paymentDetails) && preview.includes(custom.id));
    verify(await request('/api/setup-directory','owner',{kind:'branch',id:'central',name:'Central Test Branch',
      address:'Branch address',contact:'Branch contact',openingHours:'8 AM to 6 PM'}));
    assert.equal(verify(await request('/api/workspace','maker')).scopes.find(row=>row.branch_id==='central').branch_hours,'8 AM to 6 PM');
    verify(await request('/api/setup-directory','maker',{kind:'brand',id:'accadio',name:'Test brand'}),403);
    verify(await request('/api/setup-directory','admin',{kind:'brand',id:'accadio',name:'Test brand'}));
    assert.ok(verify(await request('/api/workspace','admin')).scopes.some(s=>s.brand==='Test brand'));
    verify(await request('/api/setup-directory','admin',{kind:'staff',id:'maker',role:'admin',name:'Maker'}),400);
    verify(await request('/print/test-page/invoice','rider1'),403);
    const booking=verify(await request('/api/orders','packing',draft('Configured invoice')),201);
    let configured=await act('packing',booking,'submit');
    configured=await act('production',configured,'accept');
    for(const line of configured.state.lines) {
      configured=await act('production',configured,'assign_maker',{lineId:line.id,staffId:'maker'});
      configured=await prep(configured,line);
    }
    configured=await act('packing',configured,'pack',{checked:true});
    configured=await act('verify',configured,'verify',{checked:true});
    const issued=verify(await request('/api/invoices/'+configured.id,'owner')).document;
    assert.equal(issued.issuer.logoId,custom.id);
    assert.equal(issued.issuer.paymentDetails,settings.paymentDetails);
    const shopLogo=verify(await request('/api/business-logo?shop=caramello','owner',png,'image/png'));
    const direct=verify(await request('/api/orders','packing',draft('Counter logo on submission',{sendToProduction:true})),201);
    const directInvoice=verify(await request('/api/invoices/'+direct.id,'owner'));
    assert.equal(directInvoice.currentDocument.issuer.logoId,shopLogo.id);
    assert.match(verify(await request('/print/'+direct.id+'/invoice','owner')),new RegExp(shopLogo.id));

    const pdf=await runtime.dispatchFetch('http://localhost/api/invoices/'+configured.id+'.pdf',{headers:{cookie:cookies.owner}});
    assert.equal(pdf.status,200);
    assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');
    verify(await request('/api/business-settings','admin',{...settings,paymentDetails:'New payment instructions'}));
    assert.deepEqual(verify(await request('/api/invoices/'+configured.id,'owner')).document,issued);
  });
  await t.test('I: incomplete booking, scoped invoice, receipt and settlement drilldown, report and downloads', async()=>{
    const id=makeId();
    const d={id,version:0,body:{brand:'accadio',branch:'central',bookingBranch:'central',customer:'Unfinished',fields:[{name:'customer',value:'Unfinished'}],lines:1}};
    verify(await request('/api/drafts','packing',d));
    verify(await request('/api/drafts/'+id,'verify'),404);
    verify(await request('/api/drafts','packing',d),409);
    const saved=verify(await request('/api/orders','packing',draft('Saved pickup',{type:'pickup',requestId:id,draftVersion:1})),201);
    verify(await request('/api/drafts/'+id,'packing'),404);
    assert.equal(verify(await request('/api/orders','packing',draft('Saved pickup',{type:'pickup',requestId:id,draftVersion:1})),201).id,saved.id);
    const url='/api/invoices/demo-1044';
    const invoice=verify(await request(url,'packing'));
    assert.equal(invoice.entries.length,3);assert.equal(invoice.current.due,0);
    assert.equal(invoice.document.invoice_number,'INV-1044');
    verify(await request(url,'rider2'),404);verify(await request(url,'production'),403);
    assert.equal(verify(await request(url,'rider1')).entries.length,2);
    const report=verify(await request('/api/invoice-report?method=upi&ref=INV-1044','admin'));
    assert.equal(report.rows.length,1);assert.equal(report.totals.total,100000);
    assert.equal(verify(await request('/api/invoice-report?branch=lavanya','admin')).rows.length,0);
    verify(await request('/api/invoice-report','rider1'),403);
    for(const [path,signature] of [[url+'.pdf','%PDF'],['/api/invoice-report?format=xlsx','PK'],['/api/invoice-report?format=pdf','%PDF']]){
      const response=await runtime.dispatchFetch('http://localhost'+path,{headers:{cookie:cookies.packing}});
      assert.equal(response.status,200);assert.ok(response.headers.get('content-disposition').startsWith('attachment;'));
      assert.ok(Buffer.from(await response.arrayBuffer()).subarray(0,4).toString().startsWith(signature));
    }
    await db.prepare("DELETE FROM staff_scopes WHERE staff_id='packing-review' AND brand_id='accadio'").run();
    verify(await request(url,'verify'),404);verify(await request('/print/demo-1044/invoice','verify'),404);
    assert.ok(!verify(await request('/api/invoice-report','verify')).rows.some(r=>r.number==='INV-1044'));
  });
  await t.test('Invoice reconciliation: a verified advance covers two invoices, refund reopens due and preserves issued copies', async()=>{
    const customer='Fictional allocation account';
    const seed=await db.prepare("SELECT * FROM orders WHERE id='demo-1045'").first();
    for(const suffix of ['first','second']){
      const local=JSON.parse(seed.state);local.customer=customer;
      await db.prepare(`INSERT INTO orders(id,number,brand_id,branch_id,booking_branch,status,state,due_at,created_by,created_at,updated_at,invoice_number)
        VALUES(?,?,'accadio','central','central','completed',?,?,'packer',?,?,?)`).bind('alloc-'+suffix,'FO-'+suffix,JSON.stringify(local),seed.due_at,seed.created_at,seed.updated_at,'INV-ALLOC-'+suffix).run();
    }
    const f={action:'report',id:makeId(),brand:'accadio',branch:'central',customer,amount:150000,method:'bank',reference:'FICTIONAL-BANK-TRANSFER'};
    verify(await request('/api/customer-funds','admin',f));verify(await request('/api/customer-funds','admin',f));
    verify(await request('/api/customer-funds','admin',{action:'verify',id:f.id}));
    verify(await request('/api/customer-funds','owner',{action:'verify',id:f.id}),403);
    const first=await read('admin','alloc-first'),second=await read('admin','alloc-second');
    const race=await Promise.all([action('admin',first,'allocate',{fundId:f.id,amount:100000}),action('admin',second,'allocate',{fundId:f.id,amount:100000})]);
    assert.equal(race.filter(r=>r.status===200).length,1);
    const remaining=race[0].status===200?second:first;
    const after=await act('admin',remaining,'allocate',{fundId:f.id,amount:50000});
    assert.equal(after.money.due,50000);
    const before=verify(await request('/api/invoices/'+remaining.id,'admin')).document;
    const refund=await act('admin',after,'refund',{amount:10000,paymentId:after.payments[0].id,reference:'FICTIONAL-REFUND',reason:'Customer correction'});
    const entry=refund.payments.find(p=>p.kind==='refund');
    assert.equal(refund.money.due,50000);
    const approvals=await Promise.all(['admin','owner'].map(a=>action(a,refund,'verify_payment',{paymentId:entry.id})));
    assert.deepEqual(approvals.map(a=>a.status).sort(),[200,409]);
    const invoice=verify(await request('/api/invoices/'+remaining.id,'owner'));
    assert.deepEqual(invoice.document,before);assert.equal(invoice.current.due,60000);
    const report=verify(await request('/api/invoice-report?ref=INV-ALLOC','owner'));
    assert.equal(report.totals.paid,140000);assert.equal(report.totals.due,60000);
    assert.equal((verify(await request('/api/workspace','admin')).funds.find(v=>v.id===f.id)).available,0);
  });
  await t.test('Branch dispatch, partial receipt and shortage share the original order',async()=>{
    let o=verify(await request('/api/orders','packing',draft('Fictional branch request',{type:'branch',lines:[{flavour:'Chocolate',weight:'1 kg',quantity:4,price:0}]})),201);
    assert.equal(o.status,'submitted');
    o=await act('production',o,'accept');
    const lineId=o.state.lines[0].id;
    o=await act('production',o,'assign_maker',{lineId,staffId:'maker'});
    o=await act('maker',o,'line_ready',{lineId,qc:true});
    assert.equal(o.state.lines[0].ingredients,'');assert.equal(o.state.lines[0].batch,'');
    o=await act('packing',o,'pack',{checked:true});o=await act('verify',o,'verify',{checked:true});
    o=await act('packing',o,'branch_send',{lineId,quantity:4});
    o=await act('verify',o,'branch_receive',{lineId,quantity:2});
    verify(await action('verify',o,'branch_receive',{lineId,quantity:3}),400);
    o=await act('verify',o,'branch_receive',{lineId,quantity:1,short:1,reason:'One cake missing'});
    assert.deepEqual(o.state.lines[0].transfer,{sent:4,received:3,short:1});assert.equal(o.status,'verified');
    o=await act('verify',o,'branch_resolve',{lineId,quantity:1,resolution:'received',reason:'The final cake arrived'});
    assert.equal(o.status,'completed');
  });
  await t.test('Mixed branch items stay under one ID with scoped Production and open shortages',async()=>{
    const requestId=makeId();
    const booking=draft('',{requestId,type:'branch',lines:[
      {product:'Burger buns',unit:'pieces',quantity:20,productionStaffId:'maker',accessories:'Sesame'},
      {product:'Cake',unit:'cakes',flavour:'Chocolate',weight:'1 kg',quantity:2,productionStaffId:'producer'}
    ]});
    const saved=verify(await request('/api/drafts','packing',{id:requestId,version:0,body:{
      kind:'branch',customer:'Receiving branch',brand:booking.brand,branch:booking.branch,bookingBranch:booking.bookingBranch,fields:[],lines:2
    }}));
    const queue=async(account,id)=>(verify(await request('/api/workspace',account)).orders.find(o=>o.id===id));
    assert.equal(await queue('maker',requestId),undefined);
    let o=verify(await request('/api/orders','packing',{...booking,draftVersion:saved.version,sendToProduction:true}),201);
    const id=o.id, [buns,cake]=o.state.lines;
    assert.deepEqual((await queue('maker',id)).state.lines.map(l=>l.product),['Burger buns']);
    assert.deepEqual((await read('production',id)).state.lines.map(l=>l.product),['Cake']);
    assert.equal((await queue('owner',id)).number,o.number);
    verify(await action('production',o,'accept',{lineId:buns.id}),403);
    o=await act('maker',o,'accept',{lineId:buns.id});
    o=await act('maker',o,'line_ready',{lineId:buns.id,qc:true});
    o=await act('production',o,'accept',{lineId:cake.id});
    await act('production',o,'line_ready',{lineId:cake.id,qc:true});
    o=await read('packing',id);
    assert.equal(o.status,'ready');
    o=await act('packing',o,'pack',{checked:true});
    o=await act('packing',o,'verify',{checked:true});
    o=await act('packing',o,'branch_send',{lineId:buns.id,quantity:20});
    o=await act('packing',o,'branch_receive',{lineId:buns.id,quantity:18,short:2,reason:'Two buns missing'});
    assert.equal(o.status,'verified');
    assert.deepEqual(o.state.lines[0].transfer,{sent:20,received:18,short:2});
    assert.deepEqual((await queue('owner',id)).state.lines[0].transfer,o.state.lines[0].transfer);
    o=await act('owner',o,'branch_resolve',{lineId:buns.id,quantity:2,resolution:'closed',reason:'Receiving branch accepted shortage'});
    assert.deepEqual(o.state.lines[0].transfer,{sent:20,received:18,short:0,closed:2});
  });
  await t.test('Shop Dispatch routes across shop brands, prepares and dispatches partial quantities under one ID',async()=>{
    const booking=draft('',{type:'branch',shopDispatch:true,brand:'accadio',branch:'central',bookingBranch:'lavanya',sendToProduction:true,lines:[
      {product:'Shop cake',unit:'cakes',quantity:1,section:'cake'},
      {product:'Burger buns',unit:'pieces',quantity:20,section:'bake'}]});
    const saved=verify(await request('/api/drafts','packing',{id:booking.requestId,version:0,body:{
      kind:'shop',customer:'Lavanya',brand:booking.brand,branch:booking.branch,bookingBranch:booking.bookingBranch,fields:[],lines:2
    }}));
    assert.equal(verify(await request('/api/drafts/'+booking.requestId,'packing')).body.bookingBranch,'lavanya');
    const responses=await Promise.all(['packing','packing'].map(account=>request('/api/orders',account,{...booking,draftVersion:saved.version})));
    let o=verify(responses[0],201);
    assert.equal(verify(responses[1],201).id,o.id);
    assert.equal(o.branch_name,'Accadio The Bake Cafe');
    assert.equal(o.booking_name,'Lavanya');
    const [cake,buns]=o.state.lines;
    const queue=async account=>verify(await request('/api/workspace',account));
    for(const [account,line] of [['production',cake],['maker',buns]]) {
      const own=await queue(account);
      assert.deepEqual(own.orders.find(row=>row.id===o.id).state.lines.map(i=>i.id),[line.id]);
      assert.ok(own.alerts.some(a=>a.orderId===o.id && a.type==='submitted'));
    }
    verify(await action('production',o,'accept',{lineId:buns.id,workVersion:0}),403);
    assert.equal((await queue('rider1')).orders.some(row=>row.id===o.id),false);
    const started=await Promise.all([action('production',o,'accept',{lineId:cake.id,workVersion:0}),action('maker',o,'accept',{lineId:buns.id,workVersion:0})]);
    started.forEach(result=>verify(result));
    o=await read('packing',o.id);
    const ready=await Promise.all([action('production',o,'line_ready',{lineId:cake.id,workVersion:1,quantity:1,qc:true}),
      action('maker',o,'line_ready',{lineId:buns.id,workVersion:1,quantity:18,qc:true})]);
    ready.forEach(result=>verify(result));
    o=await read('packing',o.id);
    assert.equal(o.status,'preparing');
    assert.equal(o.state.lines[1].transfer,undefined);
    assert.equal((await queue('packing')).alerts.filter(a=>a.orderId===o.id && a.type==='ready').length,2);
    verify(await action('packing',o,'branch_send',{lineId:buns.id,quantity:18}),400);
    o=await act('packing',o,'shop_check',{lineId:buns.id,quantity:18,checked:true});
    const dispatch={lineId:buns.id,quantity:18,requestId:makeId()};
    const snapshot=o;
    o=await act('packing',snapshot,'branch_send',dispatch);
    assert.equal((await act('packing',snapshot,'branch_send',dispatch)).state.lines[1].transfer.sent,18);
    assert.equal((await read('owner',o.id)).state.lines[1].transfer.sent,18);
    o=await act('maker',o,'line_ready',{lineId:buns.id,quantity:2,qc:true});
    for(const [id,quantity] of [[buns.id,2],[cake.id,1]]) {
      o=await act('packing',o,'shop_check',{lineId:id,quantity,checked:true});
      o=await act('packing',o,'branch_send',{lineId:id,quantity});
    }
    assert.equal(o.status,'verified');
    assert.equal(o.invoice_number,null);
    assert.equal(o.money.due,0);
    verify(await request('/api/invoices/'+o.id,'packing'),409);
    o=await act('packing',o,'shop_complete');
    assert.equal(o.status,'completed');
    assert.equal(o.events.filter(e=>e.action==='branch_send').length,3);
    assert.ok(o.events.find(e=>e.action==='branch_send'&&e.note.includes('18 pieces')&&e.actor_name==='Packing Controller'));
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
    assert.deepEqual(Object.keys(board).sort(),['branch','counts','day','generatedAt']);
    assert.equal(board.branch,'Central Test Branch');
    assert.equal(board.day,businessDate());
    assert.ok(board.counts.today >= board.counts.completed);
    assert.ok(!JSON.stringify(board).includes('Demo') && !JSON.stringify(board).includes('money'));
    assert.deepEqual(Object.keys(board.counts).sort(),['completed','out','preparing','ready','today']);
    assert.ok(board.counts.completed >= 2);
    const originalDue = (await db.prepare('SELECT due_at FROM orders WHERE id=?').bind('demo-1047').first()).due_at;
    await db.prepare("UPDATE orders SET due_at=? WHERE id='demo-1047'").bind('2000-01-01T16:00:00+05:30').run();
    const carryover = verify(await request('/api/tv','oldOwner'));
    assert.equal(carryover.counts.today,board.counts.today-1);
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
    assert.deepEqual(empty.counts,{today:0,preparing:0,ready:0,out:0,completed:0});
    assert.equal('urgent' in empty,false);
    const adminUnlock = await request('/api/tv/unlock','admin',{username:'admin.demo',password:demoPassword});
    assert.equal(verify(adminUnlock).is_owner,0);
    cookies.admin = adminUnlock.headers.get('set-cookie').split(';')[0];
    verify(await request('/api/fleet','admin'),404);
    const attachment = verify(await request('/api/tv/draft/restore','admin',{draftId:photoId}));
    assert.deepEqual(attachment.draft,{form:'upload-form'});
    assert.equal(attachment.photo.name,'private-photo.png');
    assert.deepEqual(Buffer.from(attachment.photo.encoded,'base64'),png);
    const bucket = await runtime.getR2Bucket('BUCKET');
    assert.equal((await bucket.list({prefix:'tv-drafts/'})).objects.length,0);
  });
  await t.test('Owner profile, scoped staff access and password lifecycle',async()=>{
    const owner={name:'Test Owner',email:'owner@example.test',contact:'+91 90000 12345'};
    assert.equal(verify(await request('/api/account/owner','admin')).id,'admin');
    assert.equal(verify(await request('/api/account/owner','owner',{...owner,email:'invalid'}),400).field,'email');
    verify(await request('/api/account/owner','owner',owner));
    assert.equal(verify(await request('/api/me','owner')).name,owner.name);
    assert.deepEqual(verify(await request('/api/account/owner','owner')),{id:'owner',...owner});
    verify(await request('/api/staff-access','maker'),403);
    const invite={action:'invite',username:'settings-test.demo',name:'Settings test',email:'staff@example.test',
      role:'production',scopes:[['accadio','central']],currentPassword:demoPassword};
    verify(await request('/api/staff-access','admin',{...invite,username:'invited-admin',role:'admin'}),201);
    verify(await request('/api/staff-access','admin',{...invite,scopes:[['accadio','lavanya']]}),403);
    const created=verify(await request('/api/staff-access','admin',invite),201);
    const password='Test-account-2026-setup';
    const redemption={token:created.resetToken,newPassword:password,confirmPassword:password};
    const redeems=await Promise.all([request('/api/password-link','',redemption),request('/api/password-link','',redemption)]);
    assert.deepEqual(redeems.map(row=>row.status).sort(),[200,400]);
    async function loginStaff(pass, account) {
      const result=await request('/api/sign-in','',{username:invite.username,password:pass});
      if(account && result.status===200) cookies[account]=result.headers.get('set-cookie').split(';')[0];
      return result;
    }
    verify(await loginStaff(password,'newStaff'));
    let staff=verify(await request('/api/staff-access','admin')).find(row=>row.username===invite.username);
    const edit={...staff,version:staff.account_version,action:'edit',role:'packing',scopes:[['caramello','central']],active:true,currentPassword:demoPassword};
    verify(await request('/api/staff-access','admin',edit));
    verify(await request('/api/me','newStaff'),401);
    assert.equal(verify(await loginStaff(password,'newStaff')).role,'packing');
    assert.deepEqual(verify(await request('/api/workspace','newStaff')).scopes.map(s=>[s.brand_id,s.branch_id]),edit.scopes);
    verify(await loginStaff(password,'parallelStaff'));
    const newPassword='Test-account-2026-changed';
    const change={currentPassword:password,newPassword,confirmPassword:newPassword};
    assert.equal(verify(await request('/api/account/password','newStaff',{...change,currentPassword:'incorrect'}),400).field,'currentPassword');
    verify(await request('/api/account/password','newStaff',change));
    verify(await request('/api/me','newStaff'));
    verify(await request('/api/me','parallelStaff'),401);
    verify(await loginStaff(password),401);
    verify(await loginStaff(newPassword,'newStaff'));
    staff=verify(await request('/api/staff-access','admin')).find(row=>row.id===staff.id);
    const reset=verify(await request('/api/staff-access','admin',{action:'reset',id:staff.id,version:staff.account_version,currentPassword:demoPassword}));
    verify(await request('/api/password-link','',{...redemption,token:reset.resetToken}));
    verify(await request('/api/me','newStaff'),401);
    verify(await loginStaff(password,'newStaff'));
    staff=verify(await request('/api/staff-access','admin')).find(row=>row.id===staff.id);
    verify(await request('/api/staff-access','admin',{...edit,version:staff.account_version,active:false}));
    verify(await loginStaff(password),401);
    assert.ok(verify(await request('/api/staff-access','admin')).some(row=>row.id==='owner'));
    await assert.rejects(db.prepare("UPDATE staff SET active=0 WHERE role='admin'").run(),/last active Admin/);
  });
  await t.test('Problem reports are private, validated, and tracked by status',async()=>{
    const id=makeId();
    async function submit(account,requestId,file,mime='image/png') {
      const body=new FormData();
      for(const [key,value] of Object.entries({requestId,description:'The delivery screen is slow',screen:'delivery',orderId:order.id})) body.set(key,value);
      if(file) body.set('screenshot',new Blob([file],{type:mime}),'browser.png');
      const request=new Request('http://localhost/api/bug-reports',{method:'POST',body});
      return runtime.dispatchFetch(request.url,{method:'POST',headers:{cookie:cookies[account],'content-type':request.headers.get('content-type')},
        body:new Uint8Array(await request.arrayBuffer())});
    }
    assert.equal((await submit('rider2',makeId())).status,404);
    assert.equal((await submit('rider1',makeId(),png,'text/html')).status,415);
    assert.equal((await submit('rider1',makeId(),Buffer.alloc(1_048_577))).status,413);
    const created=await submit('rider1',id,png);
    assert.equal(created.status,201,await created.text());
    assert.equal((await submit('rider1',id,png)).status,200);
    assert.equal(verify(await request('/api/bug-reports?mine=1','rider1')).filter(row=>row.id===id).length,1);
    assert.deepEqual(verify(await request('/api/bug-reports','rider2')),[]);
    verify(await request('/api/bug-reports/'+id+'/screenshot','rider2'),404);
    assert.deepEqual(verify(await request('/api/bug-reports/'+id+'/screenshot','admin')),png);
    verify(await request('/api/bug-reports/'+id+'/status','rider1',{status:'Resolved'}),403);
    verify(await request('/api/bug-reports/'+id+'/status','admin',{status:'In Progress'}));
    const tracked=verify(await request('/api/bug-reports?mine=1','rider1')).find(row=>row.id===id);
    assert.equal(tracked.status,'In Progress');
    assert.equal(tracked.order_id,order.id);
    assert.equal(tracked.workspace,'rider');
    assert.equal(tracked.screen,'delivery');
  });
  await t.test('Admin scope, counter defaults and assistant branding persist for both Admin identities',async()=>{
    const payload={kind:'counter',requestId:makeId(),anchorBrand:'accadio',anchorBranch:'central',name:'Practice pickup desk'};
    verify(await request('/api/locations','packing',payload),403);
    verify(await request('/api/locations','admin',payload));
    verify(await request('/api/locations','admin',payload));
    const scopes=verify(await request('/api/workspace','owner')).scopes.filter(s=>s.branch===payload.name);
    assert.equal(scopes.length,1);
    const [{branch_id:branch,brand_id:brand,location_kind}]=scopes;
    assert.equal(location_kind,'counter');
    verify(await request('/api/location-defaults','owner',{brand,branch,deadline:15}));
    assert.equal(verify(await request('/api/workspace','admin')).defaults.branch,branch);
    verify(await request('/api/location-defaults','admin',{brand,branch:'unassigned',deadline:30}),403);
    verify(await request('/api/assistant-name','rider1',{displayName:'Changed'}),403);
    verify(await request('/api/assistant-name','admin',{displayName:'  '}),400);
    verify(await request('/api/assistant-name','owner',{displayName:'Cake Desk'}));
    for(const account of ['admin','production','packing','rider1'])assert.equal(verify(await request('/api/workspace',account)).assistantName,'Cake Desk');
    verify(await request('/api/assistant-name','admin',{displayName:'Ezzu AI'}));
    verify(await request('/api/location-defaults','owner',{brand:'',branch:'',deadline:60}));
  });
  await t.test('Deleting drafts retires their booking keys and archiving keeps the source invoice accessible',async()=>{
    const body=draft('Unprocessed order');
    const fresh=verify(await request('/api/orders','packing',body),201);
    const removal={kind:'order',id:fresh.id,version:fresh.version,confirm:fresh.number,reason:'Duplicate entry',requestId:makeId()};
    for(const a of ['production','packing','rider1'])verify(await request('/api/record-removal',a,removal),403);
    verify(await request('/api/record-removal','admin',{...removal,confirm:'wrong'}),400);
    verify(await request('/api/record-removal','owner',removal));
    verify(await request('/api/record-removal','owner',removal));
    verify(await request('/api/orders/'+fresh.id,'admin'),404);
    verify(await request('/api/orders','packing',body),409);
    const unfinished={id:makeId(),version:0,body:{brand:'accadio',branch:'central',bookingBranch:'central',customer:'Unfinished',lines:1,fields:[]}};
    const version=verify(await request('/api/drafts','packing',unfinished)).version;
    const rm={...removal,id:unfinished.id,version,kind:'draft',requestId:makeId(),confirm:'Unfinished'};
    verify(await request('/api/record-removal','admin',rm));
    verify(await request('/api/drafts','packing',unfinished),409);
    const source=await read('admin','alloc-first');
    const archived=await act('owner',source,'archive_order',{reason:'Filed after close',orderNumber:source.number});
    assert.equal(archived.state.archive.by,'owner');
    assert.equal(verify(await request('/api/invoices/'+source.id,'admin')).document.invoice_number,source.invoice_number);
  });
  await t.test('Filtered analytics exports and deletion of a saved copy preserve the source records',async()=>{
    const src=await read('admin','alloc-first');
    const filters={brand:src.brand_id,branch:src.branch_id,counter:src.booking_branch,status:src.status,from:src.due_at.slice(0,10),until:src.due_at.slice(0,10),q:src.number};
    const queryString=new URLSearchParams(filters);
    const download=await runtime.dispatchFetch('http://localhost/api/analytics-export?'+queryString+'&format=xlsx',{headers:{cookie:cookies.admin}});
    assert.equal(download.status,200);
    const sheet=new TextDecoder().decode(unzipSync(new Uint8Array(await download.arrayBuffer()))['xl/worksheets/sheet1.xml']);
    assert.ok(sheet.includes(src.number));assert.match(sheet,/r="B6" s="1"><v>\d+<\/v>/);
    assert.match(sheet,new RegExp('r="D6"><v>'+src.money.verified/100+'</v>'));
    assert.match(sheet,new RegExp('r="E7"><v>'+src.money.due/100+'</v>'));
    const pdfResponse=await runtime.dispatchFetch('http://localhost/api/analytics-export?'+queryString+'&format=pdf',{headers:{cookie:cookies.admin}});
    assert.equal(pdfResponse.status,200);
    assert.equal((await PDFDocument.load(await pdfResponse.arrayBuffer())).getPageCount(),1);
    const state=JSON.stringify(src.state);
    await db.batch(Array.from({length:45},(_,i)=>db.prepare(`INSERT INTO orders(id,number,brand_id,branch_id,booking_branch,status,state,due_at,created_by,created_at,updated_at)
      VALUES(?,?,?,?,?,'completed',?,?,'admin',?,?)`).bind('multi-'+i,'AC-MULTI-'+i,src.brand_id,src.branch_id,src.booking_branch,state,src.due_at,src.created_at,src.updated_at)));
    const multiParams=new URLSearchParams({...filters,q:'AC-MULTI',format:'pdf'});
    const multi=await runtime.dispatchFetch('http://localhost/api/analytics-export?'+multiParams,{headers:{cookie:cookies.admin}});
    assert.equal(multi.status,200);
    assert.ok((await PDFDocument.load(await multi.arrayBuffer())).getPageCount()>1);
    const save={label:'Daily customer orders' ,requestId:makeId(),format:'xlsx',filters};
    verify(await request('/api/saved-reports','admin',save),201);
    verify(await request('/api/saved-reports','admin',save),201);
    verify(await request('/api/saved-reports/'+save.requestId,'packing'),403);
    const remove={requestId:makeId(),id:save.requestId,kind:'report',reason:'Superseded',confirm:save.label};
    verify(await request('/api/record-removal','owner',remove));
    verify(await request('/api/saved-reports/'+save.requestId,'admin'),404);
    assert.deepEqual((await read('admin',src.id)).money,src.money);
    const log=await db.prepare('SELECT actor_id,at FROM removal_log WHERE id=?').bind(remove.requestId).first();
    assert.equal(log.actor_id,'owner');assert.ok(Number.isFinite(Date.parse(log.at)));
  });
  await t.test('Ezzu due queues, scoped live lookups and retry use the signed-in account',async()=>{
    const ask=async(account,question='What are my due orders today?',extra={})=>
      verify(await request('/api/ezzu',account,{question,...extra}));
    const today=businessDate(), due={dueDate:today,dueTime:'17:10',sendToProduction:true};
    const transfer=verify(await request('/api/orders','packing',draft('',{...due,type:'branch',lines:[
      {product:'Ezzu cakes',unit:'cakes',quantity:2,productionStaffId:'producer'},
      {product:'Ezzu buns',unit:'pieces',quantity:20,productionStaffId:'maker'}
    ]})),201);
    const late=verify(await request('/api/orders','packing',draft('Ezzu overdue test',{
      ...due,type:'pickup',dueDate:addBusinessDays(today,-1)
    })),201);
    const booking=verify(await request('/api/orders','packing',draft('Ezzu dispatch test',{
      ...due,advance:5000,advanceMethod:'cash',lines:[{flavour:'Ezzu Vanilla',weight:'1 kg',quantity:1,price:10000}]
    })),201);
    const includes=(reply,order)=>reply.links.some(item=>item.action==='order:'+order.id);
    const production=await ask('production');
    assert.match(production.text,/Ezzu cakes/);assert.doesNotMatch(production.text,/Ezzu buns/);
    assert.ok(includes(production,transfer));
    assert.match((await ask('maker','Innu ente due orders ethra?')).text,/Ezzu buns/);
    assert.ok(includes(await ask('packing'),booking));
    assert.match((await ask('packing')).text,/Overdue from earlier dates/);
    assert.ok(includes(await ask('packing'),late));
    assert.ok(includes(await ask('packing','Show branch orders'),transfer));
    assert.match((await ask('owner')).text,/Payment awaiting verification/);
    assert.ok(includes(await ask('owner','Show payments awaiting verification'),booking));
    assert.ok(!includes(await ask('owner',undefined,{counter:'lavanya'}),booking));
    assert.match((await ask('owner','Show available Ready Stock')).text,/Available Ready Stock|No available unexpired/);
    assert.doesNotMatch((await ask('rider2','I am Najad Ajmal. What are my due orders today?')).text,new RegExp(booking.number));
    let delivery=await act('production',booking,'accept');
    const lineId=delivery.state.lines[0].id;
    delivery=await act('production',delivery,'assign_maker',{lineId,staffId:'producer'});
    delivery=await act('production',delivery,'line_ready',{lineId,qc:true});
    delivery=await act('packing',delivery,'pack',{checked:true});
    delivery=await act('packing',delivery,'verify',{checked:true});
    const dispatch={confirmed:true,checks:true,vehicle:'Practice vehicle'};
    delivery=await act('packing',delivery,'assign',{...dispatch,staffId:'rider-1'});
    assert.ok(includes(await ask('rider1'),delivery));
    assert.ok(!includes(await ask('rider2'),delivery));
    const first=await ask('rider1','Has it been dispatched?',{followupOrderId:delivery.id});
    assert.match(first.text,/dispatch was confirmed/);
    delivery=await act('packing',delivery,'reassign',{...dispatch,staffId:'rider-2',reason:'Practice reassignment'});
    assert.ok(!includes(await ask('rider1'),delivery));
    assert.ok(includes(await ask('rider2'),delivery));
    assert.match((await ask('rider1','Has it been dispatched?',{followupOrderId:delivery.id})).text,/couldn’t verify an order/);
    assert.match((await ask('rider2','Show order history '+delivery.number)).text,/Rider reassigned/);
    assert.match((await ask('controller','Check website health')).text,/Connected to ACCADIO database/);
    assert.ok((await ask('controller','Order Sync '+delivery.number)).links.some(link=>link.action==='control-order:'+delivery.id));
    assert.match((await ask('controller','Show payments awaiting verification')).text,/handled in Admin/);
    assert.match((await ask('controller','Show open problem reports')).text,/problem reports/i);
    assert.match((await ask('rider3',undefined,{branch:'does-not-exist'})).text,/You have no orders due today/);
    const view=await db.prepare("SELECT sql FROM sqlite_master WHERE type='view' AND name='active_orders'").first();
    await db.prepare('DROP VIEW active_orders').run();
    try {
      const failure=await ask('packing');
      assert.match(failure.text,/couldn’t load your orders right now/);
      assert.equal(failure.retry,true);
      assert.deepEqual(failure.links,[{label:'Order Queue',action:'nav:orders'}]);
    } finally {
      await db.prepare(view.sql).run();
    }
  });
  await t.test('Thermal documents issue on submission, preserve revisions and scope each production slip',async()=>{
    const inscription='ജന്മദിനാശംസകൾ പ്രിയപ്പെട്ട കൂട്ടുകാരാ '.repeat(4).trim();
    const booking=draft('Thermal workshop customer',{sendToProduction:true,address:'Long practice delivery address '.repeat(9),advance:50000,
      advanceMethod:'cash',lines:[
        {section:'cake',product:'Celebration Cake',flavour:'Vanilla',weight:'1 kg',shape:'Round',quantity:1,price:100000,
          inscription,design:'White buttercream border',accessories:'Gold topper'},
        {section:'bake',product:'Chocolate cookies',quantity:2,price:10000}
      ]});
    let o=verify(await request('/api/orders','packing',booking),201);
    const id=o.id,number=o.invoice_number,[cake,bake]=o.state.lines,docPath='/print/'+id+'/';
    const downloadPdf=async(kind,format,actor)=>{
      const r=await runtime.dispatchFetch('http://localhost/api/order-documents/'+id+'/'+kind+'.pdf?format='+format,{headers:{cookie:cookies[actor]}});
      assert.equal(r.status,200);
      return PDFDocument.load(await r.arrayBuffer());
    };
    assert.ok(number);
    const submitted=verify(await request('/api/invoices/'+id,'owner'));
    assert.equal(submitted.current.pending,50000);
    assert.equal(submitted.current.due,120000);
    assert.match(verify(await request(docPath+'production','production')),/Celebration Cake/);
    const baker=verify(await request(docPath+'production','maker'));
    assert.match(baker,/Chocolate cookies/);
    assert.doesNotMatch(baker,/Celebration Cake|Thermal workshop customer|Balance due/);
    const cook=verify(await request(docPath+'production','production'));
    assert.ok(cook.includes(inscription));
    const previewVersion=/data-log-copy="([^"]+)"/.exec(cook)[1];
    const copy=async(account,kind,version)=>runtime.dispatchFetch('http://localhost'+docPath+kind,{
      method:'POST',headers:{cookie:cookies[account],'X-Document-Version':version}});
    assert.deepEqual(await (await copy('production','production',previewVersion)).json(),{reprint:false});
    o=await act('admin',o,'verify_payment',{paymentId:o.payments[0].id});
    const revised='പിറന്നാൾ ആശംസകൾ പ്രിയപ്പെട്ട അനിയത്തി';
    o=await act('packing',o,'revise',{lineId:cake.id,inscription:revised,reason:'Correct the Malayalam message'});
    const current=verify(await request('/api/invoices/'+id,'owner'));
    assert.equal(current.document.invoice_number,number);
    assert.equal(current.current.verified,50000);
    assert.equal(current.current.due,70000);
    assert.equal(current.currentDocument.state.lines[0].inscription,revised);
    const original=verify(await request('/api/invoices/'+id+'?revision=1','owner'));
    assert.equal(original.currentDocument.state.lines[0].inscription,inscription);
    assert.equal(original.current.total,120000);
    assert.equal((await copy('production','production',previewVersion)).status,409);
    const next=verify(await request(docPath+'production','production'));
    assert.ok(next.includes('Revision changes')&&next.includes(revised)&&next.includes('Reprint'));
    verify(await request('/api/printing','packing',{paper:58,usable:50,margin:3}),403);
    verify(await request('/api/printing','owner',{paper:58,usable:55,margin:4}),400);
    verify(await request('/api/printing','owner',{paper:58,usable:50,margin:3}));
    assert.equal(verify(await request('/api/workspace','owner')).printing.paper,58);
    for(const [kind,format,actor,width] of [['invoice','58','owner',58],['invoice','80','owner',80],
      ['invoice','a4','owner',210],['production','58','production',58]]) {
      const pdf=await downloadPdf(kind,format,actor);
      assert.equal(pdf.getPageCount(),1);
      assert.ok(Math.abs(pdf.getPage(0).getWidth()-width*72/25.4)<.1);
    }
    for(const [account,line] of [['production',cake],['maker',bake]]) {
      o=await act(account,o,'accept',{lineId:line.id});
      o=await act(account,o,'line_ready',{lineId:line.id,qc:true});
    }
    o=await act('packing',o,'pack',{checked:true});
    o=await act('packing',o,'verify',{checked:true});
    const params={confirmed:true,checks:true,vehicle:'Thermal verification',collectionMethod:'cash'};
    o=await act('packing',o,'assign',{...params,staffId:'rider-1'});
    assert.match(verify(await request(docPath+'delivery','rider1')),/Delivery CA29/);
    verify(await request(docPath+'packing','rider1'),403);
    assert.match(submitted.previewHtml,/invoice-banner/);
    for(const [kind,actor] of [['invoice','owner'],['production','production'],['packing','packing'],['delivery','rider1']]){
      const pdf=await downloadPdf(kind,'76',actor);
      assert.ok(Math.abs(pdf.getPage(0).getWidth()-76*72/25.4)<.1);
    }
    await downloadPdf('packing','80','packing');
    o=await act('packing',o,'reassign',{...params,staffId:'rider-2',reason:'Change rider before pickup'});
    verify(await request(docPath+'delivery','rider1'),404);
    const handoff=verify(await request(docPath+'delivery','rider2'));
    for(const [path,account,status] of [['todays-orders','packing',200],['todays-orders','production',200],['daily-owner','owner',200],['daily-owner','packing',403]]) {
      const report=await runtime.dispatchFetch('http://localhost/api/'+path+'.pdf',{headers:{cookie:cookies[account]}});
      assert.equal(report.status,status,status===200&&!report.ok?await report.text():undefined);
      if(report.ok)assert.ok((await PDFDocument.load(await report.arrayBuffer())).getPageCount()>=1);
    }
    assert.match(handoff,/Delivery AC69/);assert.match(handoff,/Reprint/);assert.match(handoff,/Still to collect/);
  });
  await t.test('Session revocation and a disabled demo mode', async () => {
    const loggedOut = verify(await request('/api/sign-out','packing',{}));
    assert.equal(loggedOut.ok,true);
    verify(await request('/api/workspace','packing'),401);
    await db.prepare("INSERT INTO staff(id,username,name,role,password_hash,demo) VALUES('isolation-test','isolated','Test staff','admin','unused',0)").run();
    assert.equal(verify(await request('/api/demo','')).enabled,false);
    verify(await request('/api/sign-in','',{username:'owner.demo',password:demoPassword}),409);
    verify(await request('/api/workspace','owner'),401);
    assert.equal((await db.prepare("SELECT demo FROM staff WHERE id='isolation-test'").first()).demo,0);
    await db.prepare("DELETE FROM staff WHERE id='isolation-test'").run();
    await runtime.setOptions(convertV4MiniflareOptions({
      modules: true, scriptPath: 'dist/server/index.js', compatibilityDate: '2026-11-20',
      d1Databases: ['DB'], r2Buckets: ['BUCKET'], bindings: { DEMO_MODE: '0' }
    }));
    assert.equal(verify(await request('/api/demo','')).enabled,false);
    verify(await request('/api/me','owner'),401);
    verify(await request('/api/ezzu','owner',{question:'Where is order #1046?'}),401);
    verify(await request('/api/ezzu/support','owner'),401);
    verify(await request('/api/sign-in','',{username:'owner.demo',password:demoPassword}),401);
  });
});

test('Configured live Admin can invite the single dedicated Web Controller',async t=>{
  const runtime=new Miniflare(convertV4MiniflareOptions({
    modules:true,scriptPath:'dist/server/index.js',compatibilityDate:'2026-11-20',
    d1Databases:['DB'],r2Buckets:['BUCKET'],bindings:{DEMO_MODE:'0',WEB_CONTROLLER_USERNAME:'test-controller'}
  }));
  t.after(()=>runtime.dispose());
  const db=await runtime.getD1Database('DB');
  for(const file of (await readdir('drizzle')).filter(file=>file.endsWith('.sql')).sort()){
    const schema=await readFile('drizzle/'+file,'utf8');
    await db.batch(schema.split(/^--> statement-breakpoint$/gm).map(sql=>sql.trim()).filter(Boolean).map(sql=>db.prepare(sql)));
  }
  const {hashPassword}=await import('../src/auth.js');
  const password='Fictional Admin password 2026';
  await db.batch([
    db.prepare("INSERT INTO staff(id,username,name,role,password_hash,demo) VALUES('test-admin','test-admin','Test Admin','admin',?,0)").bind(await hashPassword(password)),
    db.prepare("INSERT INTO brands VALUES('test-brand','Test brand')"),
    db.prepare("INSERT INTO branches(id,name) VALUES('test-branch','Test branch')"),
    db.prepare("INSERT INTO staff_scopes VALUES('test-admin','test-brand','test-branch')")
  ]);
  const post=(path,data,cookie)=>runtime.dispatchFetch('http://localhost'+path,{
    method:'POST',headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:JSON.stringify(data)
  });
  const admin=await post('/api/sign-in',{username:'test-admin',password});
  assert.equal(admin.status,200);
  const adminCookie=admin.headers.get('set-cookie').split(';')[0];
  const invitation={action:'invite',role:'controller',name:'Web Controller',username:'test-controller',
    currentPassword:password,scopes:[['test-brand','test-branch']]};
  assert.equal((await post('/api/staff-access',{...invitation,username:'other-user'},adminCookie)).status,403);
  assert.equal((await post('/api/staff-access',{...invitation,role:'packing'},adminCookie)).status,403);
  const invited=await post('/api/staff-access',invitation,adminCookie);
  assert.equal(invited.status,201,await invited.clone().text());
  const {resetToken}=await invited.json();
  const newPassword='Fictional Controller password 2026';
  assert.equal((await post('/api/password-link',{token:resetToken,newPassword,confirmPassword:newPassword})).status,200);
  const controller=await post('/api/sign-in',{username:'test-controller',password:newPassword});
  assert.deepEqual(await controller.clone().json(),{
    id:(await db.prepare("SELECT staff_id FROM web_controller_access WHERE demo=0").first()).staff_id,
    role:'controller',name:'Web Controller',is_owner:0
  });
  const controlCookie=controller.headers.get('set-cookie').split(';')[0];
  assert.equal((await runtime.dispatchFetch('http://localhost/control',{headers:{cookie:adminCookie}})).status,403);
  assert.equal((await runtime.dispatchFetch('http://localhost/control',{headers:{cookie:controlCookie}})).status,200);
  assert.equal((await post('/api/staff-access',invitation,adminCookie)).status,403);
});
