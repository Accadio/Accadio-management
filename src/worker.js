import cursor from '../public/cursor.png';
import logo from '../public/accadio.png';
import inter from '../public/fonts/inter.woff2';
import manrope from '../public/fonts/manrope.woff2';
import { changeFund } from './funds.js';
import { drafts, saveDraft } from './drafts.js';
import { invoice, invoicePdf, invoiceReport, reportBytes } from './invoices.js';
import { changeShift } from './shifts.js';
import page from '../public/index.html';
import styles from '../public/app.css';
import script from '../public/app.js';
import tvScript from '../public/tv.js';
import printGuard from '../public/print-guard.js';
import { currentUser, identity, signIn, signOut, unlockTv } from './auth.js';
import { demoPassword, demoUsers } from './demo.js';
import { changeOrder, createOrder, detail, findOrder, reportOrders, workspace } from './orders.js';
import { printOrder } from './print.js';
import { enterTv, readTv, restoreTvDraft, tvLocked } from './tv.js';
import { availableForLine, listReadyStock, recordCakeLot, releaseCake, reserveCake } from './stock.js';
import { body, ensure, HttpError, limitedBytes, output, query, textField } from './shared.js';

const assets = new Map([
  ['/cursor.png',[cursor,'image/png']],
  ['/accadio.png',[logo,'image/png']],
  ['/inter.woff2',[inter,'font/woff2']],
  ['/manrope.woff2',[manrope,'font/woff2']],
  ['/', [page, 'text/html; charset=utf-8']],
  ['/app.css', [styles, 'text/css; charset=utf-8']],
  ['/app.js', [script, 'application/javascript; charset=utf-8']],
  ['/tv.js', [tvScript, 'application/javascript; charset=utf-8']],
  ['/print-guard.js', [printGuard, 'application/javascript; charset=utf-8']]
]);
const securityHeaders = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' blob:; style-src 'self'; script-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'geolocation=(), camera=(self), fullscreen=(self)',
  'Cache-Control': 'no-store'
};

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const { method } = request;
  if ((method === 'GET' || method === 'HEAD') && assets.has(path)) {
    const [content, type] = assets.get(path);
    return new Response(method === 'HEAD' ? null : content, { headers: { 'Content-Type': type, ...securityHeaders } });
  }
  if (method === 'POST') {
    const origin = request.headers.get('origin');
    ensure(!origin || origin === url.origin, 'Request origin is not allowed.', 403);
    ensure(request.headers.get('sec-fetch-site') !== 'cross-site', 'Request origin is not allowed.', 403);
  }
  ensure(path.startsWith('/api/') || path.startsWith('/print/'), 'Page not found.', 404);
  const user = await currentUser(request, env);
  if (user?.tv_lock_id) {
    if (method === 'GET' && path === '/api/tv') return readTv(env, user);
    if (method === 'POST' && path === '/api/tv/unlock') return unlockTv(request, env, user);
    return tvLocked();
  }
  if (method === 'GET' && path === '/api/demo') {
    const demoEnabled=env.DEMO_MODE==='1' && !await query(env.DB,'SELECT 1 FROM staff WHERE demo=0 LIMIT 1').first();
    return output(demoEnabled ? {
      enabled: true, password: demoPassword,
      accounts: demoUsers.map(({ username, name, role, is_owner }) => ({ username, name, role, is_owner }))
    } : { enabled: false });
  }
  if (method === 'POST' && path === '/api/sign-in') return signIn(request, env);
  if (method === 'POST' && path === '/api/sign-out') return signOut(request, env);
  ensure(user, 'Sign in to continue.', 401);
  if (method === 'GET' && path === '/api/me') return output(identity(user));
  if (method === 'POST' && path === '/api/tv/enter') return enterTv(request, env, user);
  if (method === 'POST' && path === '/api/tv/draft/restore') return restoreTvDraft(request, env, user);
  if(path==='/api/report-orders' && method==='GET') return output(await reportOrders(env.DB,user,url.searchParams.get('from'),url.searchParams.get('until')));
  const testPrint=/^\/print\/test-page\/(invoice|packing)$/.exec(path);
  if(testPrint && ['GET','HEAD'].includes(method)){
    ensure(user.role==='admin','Admin access required.',403);
    const settings=await query(env.DB,'SELECT * FROM business_settings WHERE demo=?',user.demo).first();
    const sample={id:'test-page',number:'PRINT TEST',invoice_number:'TEST',packing_number:'TEST',brand_name:settings?.business_name||'ACCADIO',
      booking_name:'Printer test',due_at:new Date().toISOString(),creator_name:user.name,revision:1,money:{total:10000,verified:0,due:10000},
      state:{customer:'Sample customer',recipient:'Sample recipient',check:{packer:'Sample',verifier:'Sample'},deliveryCharge:0,discount:0,
        lines:[{flavour:'Sample cake',weight:'1 kg',quantity:1,price:10000,batch:'Sample batch'}]}};
    return new Response(method==='HEAD'?null:printOrder(sample,testPrint[1],url.searchParams.get('format'),url.origin,true),{headers:{...securityHeaders,'Content-Type':'text/html; charset=utf-8'}});
  }
  if (path === '/api/ready-stock' && method === 'GET') return listReadyStock(env.DB,user);
  if (path === '/api/ready-stock' && method === 'POST') return recordCakeLot(request,env.DB,user);
  const stock = /^\/api\/orders\/([\w-]+)\/ready-stock$/.exec(path);
  if (stock && method === 'GET') return availableForLine(env.DB,user,stock[1],url.searchParams.get('line'));
  if (stock && method === 'POST') return reserveCake(request,env.DB,user,stock[1]);
  const release = /^\/api\/orders\/([\w-]+)\/release-stock$/.exec(path);
  if (release && method === 'POST') return releaseCake(request,env.DB,user,release[1]);
  if(path==='/api/setup-directory' && method==='POST'){
    ensure(user.role==='admin','Admin access required.',403);
    const data=await body(request), id=textField(data.id,80,true), name=textField(data.name,100,true);
    // Shared directory records can only be changed when every affected scope is managed.
    const fields={brand:'brand_id',branch:'branch_id',staff:'staff_id'};
    ensure(Object.hasOwn(fields,data.kind),'Invalid directory.');
    const column=fields[data.kind];
    const allowed=await query(env.DB,`SELECT COUNT(*) AS n FROM staff_scopes s WHERE s.${column}=? GROUP BY s.${column}
      HAVING MIN(EXISTS(SELECT 1 FROM staff_scopes a WHERE a.staff_id=? AND a.brand_id=s.brand_id AND a.branch_id=s.branch_id))=1
      AND MIN((SELECT demo FROM staff WHERE id=s.staff_id)=?)=1`,id,user.id,user.demo).first();
    ensure(allowed,'This record includes another scope or environment.',403);
    if(data.kind==='staff'){
      ensure(['production','packing','rider'].includes(data.role),'Select a staff role.');
      const result=await query(env.DB,"UPDATE staff SET name=?,role=? WHERE id=? AND role<>'admin' AND (role=? OR (NOT EXISTS(SELECT 1 FROM rider_shifts WHERE rider_id=? AND ended_at IS NULL) AND NOT EXISTS(SELECT 1 FROM orders WHERE rider_id=? AND status NOT IN ('completed','returned','delivered'))))",name,data.role,id,data.role,id,id).run();
      ensure(result.meta.changes,'This staff account cannot be changed during an active assignment.',409);
    }else{
      await query(env.DB,'UPDATE '+(data.kind==='brand'?'brands':'branches')+' SET name=? WHERE id=?',name,id).run();
    }
    return output({ok:true});
  }
  if (path === '/api/business-settings' && method === 'POST') {
    ensure(user.role==='admin','Admin access required.',403);
    const data=await body(request);
    const name=textField(data.name,100,true);
    ensure(['76mm','A4'].includes(data.width),'Choose a supported printer width.');
    await query(env.DB,'INSERT INTO business_settings VALUES(?,?,?) ON CONFLICT(demo) DO UPDATE SET business_name=excluded.business_name,printer_width=excluded.printer_width',user.demo,name,data.width).run();
    return output({ok:true});
  }
  if (method === 'GET' && path === '/api/workspace') {
    const result=await workspace(env.DB,user);
    if(user.role==='admin') result.directory=(await query(env.DB,`SELECT DISTINCT e.id,e.name,e.role FROM staff e JOIN staff_scopes s ON s.staff_id=e.id JOIN staff_scopes a ON a.staff_id=? AND a.brand_id=s.brand_id AND a.branch_id=s.branch_id WHERE e.demo=? AND e.role<>'admin' AND e.active=1 ORDER BY e.name`,user.id,user.demo).all()).results;
    if(user.role==='admin') result.settings=await query(env.DB,'SELECT * FROM business_settings WHERE demo=?',user.demo).first();
    return output(result);
  }
  if (path === '/api/orders' && method === 'POST') return output(await createOrder(env.DB, user, await body(request)), 201);
  if(path==='/api/customer-funds' && method==='POST')return output(await changeFund(env.DB,user,await body(request)));
  if (path === '/api/shifts' && method === 'POST') return output(await changeShift(env.DB,user,await body(request)));
  if (path === '/api/alerts/ack' && method === 'POST') {
    const data = await body(request);
    const alert = (await workspace(env.DB, user)).alerts.find(item => item.id === data.alertId);
    ensure(alert, 'Alert not found.', 404);
    await query(env.DB, 'INSERT OR IGNORE INTO alert_acknowledgements VALUES (?,?,?)',
      user.id, alert.id, new Date().toISOString()).run();
    return output({ ok: true });
  }
  const match = /^\/api\/orders\/([\w-]+)(?:\/(actions|evidence)(?:\/([\w-]+))?)?$/.exec(path);
  if (match) {
    const [, id, resource, evidenceId] = match;
    if (method === 'GET' && !resource) return output(await detail(env.DB, user, id));
    if (method === 'POST' && resource === 'actions' && !evidenceId) return output(await changeOrder(env.DB, user, id, await body(request)));
    if (resource === 'evidence') return accessEvidence(request, env, user, id, evidenceId);
  }
  if (path==='/api/drafts' && method==='POST') return output(await saveDraft(env.DB,user,await body(request)));
  const draftPath=/^\/api\/drafts\/([\w-]+)$/.exec(path);
  if(draftPath && method==='GET') return output(await drafts(env.DB,user,draftPath[1]));
  const docPath=/^\/api\/invoices\/([\w-]+?)(\.pdf)?$/.exec(path);
  if(method==='GET' && docPath) {
    const data=await invoice(env.DB,user,docPath[1]);
    return docPath[2]?download(await invoicePdf(data),'pdf',data.document.invoice_number):output(data);
  }
  if(method==='GET' && path==='/api/invoice-report') {
    const report=await invoiceReport(env.DB,user,url.searchParams);
    const format=url.searchParams.get('format');
    if (['xlsx','pdf'].includes(format)) return download(await reportBytes(report,format),format,'invoices-'+report.generatedAt.replace(/[:.]/g,'-'));
    return output(report);
  }
  const print = /^\/print\/([\w-]+)\/(invoice|packing)$/.exec(path);
  if ((method === 'GET' || method === 'HEAD') && print) {
    if(print[2]==='invoice') {
      const {document,current}=await invoice(env.DB,user,print[1]);
      document.money=current;
      return new Response(method==='HEAD'?null:printOrder(document,'invoice',url.searchParams.get('format'),url.origin,true),
        {headers:{'Content-Type':'text/html; charset=utf-8',...securityHeaders}});
    }
    ensure(['admin', 'packing'].includes(user.role), 'Packing access is required.', 403);
    const order = await detail(env.DB, user, print[1]);
    ensure(order.state.check?.verifier && order.invoice_number && order.packing_number, 'Verify packing for the current revision first.', 409);
    return new Response(method === 'HEAD' ? null : printOrder(order, print[2], url.searchParams.get('format'), url.origin, user.role === 'admin'), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', ...securityHeaders }
    });
  }
  throw new HttpError(404, 'Page not found.');
}
function download(bytes,format,name) {
  const mime=format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  return new Response(bytes,{headers:{...securityHeaders,'Content-Type':mime,'Content-Disposition':'attachment; filename="'+name.replace(/[^a-z0-9_-]/gi,'_')+'.'+format+'"'}});
}
function canViewEvidence(user, kind) {
  if (user.role === 'rider') return kind === 'delivery';
  if (user.role === 'production') return kind === 'design';
  return true;
}
function validImage(bytes, mime) {
  if (mime === 'image/jpeg') return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (mime === 'image/png') return [137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value);
  if (mime === 'image/webp') {
    const text = new TextDecoder();
    return text.decode(bytes.slice(0,4)) === 'RIFF' && text.decode(bytes.slice(8,12)) === 'WEBP';
  }
  return false;
}
async function accessEvidence(request, env, user, id, evidenceId) {
  const order = await findOrder(env.DB, user, id);
  ensure(user.role !== 'production' || order.status !== 'draft', 'Order not found.', 404);
  ensure(env.BUCKET, 'Private file storage requires setup.', 503);
  if (request.method === 'GET' && evidenceId) {
    const item = await query(env.DB, 'SELECT * FROM evidence WHERE id=? AND order_id=?', evidenceId, id).first();
    ensure(item && canViewEvidence(user, item.kind), 'Evidence not found.', 404);
    const object = await env.BUCKET.get(id + '/' + evidenceId);
    ensure(object, 'Evidence file not found.', 404);
    return new Response(object.body, { headers: { 'Content-Type': item.mime, ...securityHeaders } });
  }
  ensure(request.method === 'POST' && !evidenceId, 'Evidence not found.', 404);
  const kind = new URL(request.url).searchParams.get('kind');
  const design = kind === 'design' && ['packing', 'admin'].includes(user.role) && ['draft', 'submitted'].includes(order.status);
  const proof = kind === 'delivery' && (user.role === 'rider' && order.status === 'arrived' ||
    ['packing', 'admin'].includes(user.role) && order.status === 'verified' && order.state.type !== 'delivery');
  ensure(design || proof, 'Evidence can only be attached during the relevant step.', 403);
  const mime = request.headers.get('content-type');
  ensure(['image/jpeg', 'image/png', 'image/webp'].includes(mime), 'Use a JPEG, PNG or WebP file.', 415);
  const bytes = await limitedBytes(request, 4_194_304);
  ensure(validImage(bytes, mime), 'The file does not match the selected image format.', 415);
  const newId = crypto.randomUUID();
  const key = id + '/' + newId;
  await env.BUCKET.put(key, bytes);
  try {
    const result = await query(env.DB, 'INSERT INTO evidence SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND version=?)',
      newId, id, user.id, kind, mime, new Date().toISOString(), id, order.version).run();
    ensure(result.meta.changes === 1, 'Order changed. Reopen it before uploading.', 409);
  } catch (error) {
    await env.BUCKET.delete(key);
    throw error;
  }
  return output({ id: newId }, 201);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      if (error instanceof HttpError) return output({ error: error.message }, error.status);
      const message = String(error.message ?? '');
      if (/CHECK constraint failed: available/.test(message)) return output({error:'Advance balance changed. Reopen it before allocating.'},409);
      if (/duplicate company reference|UNIQUE constraint failed/.test(message)) return output({ error: 'That action or payment reference was already recorded. Reopen the order.' }, 409);
      console.error('ACCADIO request error', error.name, message.slice(0, 160));
      return output({ error: 'The service could not finish the request. Try again.' }, 500);
    }
  }
};
