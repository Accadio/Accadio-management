import bakery from '../public/bakery.jpg';
import invoiceLogo from '../public/invoice-logo.png';
import invoiceLogoMono from '../public/invoice-logo-mono.png';
import { operationsPdf } from './operations-report.js';
import { premiumInvoiceMarkup } from './invoice-layout.js';
import invoiceStyles from '../public/invoice.css';
import { shopBrand } from './shops.js';
import { controlAudit, controlRoute } from './control.js';
import { providerConfig } from './ezzu-provider.js';
import analyticsModelSource from './analytics-model.js' with {type:'text'};
import { createLocation, saveDefaults } from './locations.js';
import { listReports, manageableDrafts, removeRecord, savedReport, saveReport } from './records.js';
import { analyticsExport } from './analytics-export.js';
import logo from '../public/accadio.png';
import pwaWorker from '../public/pwa-worker.js';
import smallIcon from '../public/icon-192.png';
import largeIcon from '../public/icon-512.png';
import inter from '../public/fonts/inter.woff2';
import epilogue from '../public/fonts/epilogue.woff2';
import manrope from '../public/fonts/manrope.woff2';
import { changeFund } from './funds.js';
import { drafts, saveDraft } from './drafts.js';
import { invoice, invoiceReport, reportBytes } from './invoices.js';
import { changeShift } from './shifts.js';
import page from '../public/index.html';
import styles from '../public/app.css';
import script from '../public/app.js';
import ezzuScript from '../public/ezzu-chat.js';
import tvScript from '../public/tv.js';
import printGuard from '../public/print-guard.js';
import { currentUser, digest, identity, signIn, signOut, unlockTv } from './auth.js';
import { accountProfile, changePassword, changeStaff, controllerInvitationAvailable, redeemPasswordLink, staffDirectory } from './accounts.js';
import { demoPassword, demoUsers } from './demo.js';
import { changeOrder, createOrder, detail, findOrder, reportOrders, workspace } from './orders.js';
import { bugScreenshot, createBugReport, listBugReports, updateBugStatus } from './bug-reports.js';
import { askEzzu } from './ezzu.js';
import { ezzuSupport } from './ezzu-support.js';
import { documentHtml, documentModel, getDocument, invoiceDocument, recordCopy } from './order-documents.js';
import { documentPdf } from './document-pdf.js';
import { printDimensions, printFormat, printSettings } from './printing-settings.js';
import printMalayalam from './fonts/NotoSansMalayalam-Regular.ttf';
import { enterTv, readTv, restoreTvDraft, tvLocked } from './tv.js';
import { availableForLine, listReadyStock, recordCakeLot, releaseCake, reserveCake } from './stock.js';
import { body, businessDate, ensure, HttpError, limitedBytes, output, query, textField } from './shared.js';
import { PDFDocument } from 'pdf-lib';

const assets = new Map([
  ['/bakery.jpg',[bakery,'image/jpeg']],
  ['/invoice-logo.png',[invoiceLogo,'image/png']],
  ['/invoice-logo-mono.png',[invoiceLogoMono,'image/png']],
  ['/manifest.webmanifest',[JSON.stringify({id:'/',name:'ACCADIO Bakery Operations',short_name:'ACCADIO',start_url:'/',scope:'/',display:'standalone',theme_color:'#14392e',background_color:'#fafaf7',
    icons:[192,512].map(size=>({src:'/icon-'+size+'.png',sizes:size+'x'+size,type:'image/png'}))}),'application/manifest+json']],
  ['/sw.js',[pwaWorker,'application/javascript']],
  ['/icon-192.png',[smallIcon,'image/png']],
  ['/icon-512.png',[largeIcon,'image/png']],
  ['/analytics-model.js',[analyticsModelSource,'application/javascript']],
  ['/accadio.png',[logo,'image/png']],
  ['/epilogue.woff2',[epilogue,'font/woff2']],
  ['/inter.woff2',[inter,'font/woff2']],
  ['/manrope.woff2',[manrope,'font/woff2']],
  ['/print-ml.ttf',[printMalayalam,'font/ttf']],
  ['/', [page, 'text/html; charset=utf-8']],
  ['/app.css', [styles, 'text/css; charset=utf-8']],
  ['/invoice.css',[invoiceStyles,'text/css; charset=utf-8']],
  ['/app.js', [script, 'application/javascript; charset=utf-8']],
  ['/ezzu-chat.js', [ezzuScript, 'application/javascript; charset=utf-8']],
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
  if (path==='/control' && ['GET','HEAD'].includes(method)) {
    const controller=await currentUser(request,env);
    ensure(controller?.role==='controller','Web Controller access is required.',403);
    return new Response(method==='HEAD'?null:page,{headers:{...securityHeaders,'Content-Type':'text/html; charset=utf-8'}});
  }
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
  if (method === 'POST' && path === '/api/password-link') return redeemPasswordLink(request,env);
  const user = await currentUser(request, env);
  const logoPath=/^\/api\/business-logo\/([a-f0-9-]{36})$/.exec(path);
  if (logoPath && method==='GET') {
    ensure(user,'Sign in to continue.',401);
    const image=await query(env.DB,'SELECT png FROM business_logos WHERE id=? AND demo=?',logoPath[1],user.demo).first();
    ensure(image,'Logo not found.',404);
    return new Response(new Uint8Array(image.png),{headers:{...securityHeaders,'Content-Type':'image/png'}});
  }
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
  if(path==='/api/notifications/delivery' && method==='POST') {
    const data=await body(request);
    ensure(typeof data.failed==='boolean','Invalid notification status.');
    if(data.failed)await query(env.DB,`INSERT INTO device_notification_failure VALUES(?,?)
      ON CONFLICT(staff_id) DO UPDATE SET failed_at=excluded.failed_at`,user.id,new Date().toISOString()).run();
    else await query(env.DB,'DELETE FROM device_notification_failure WHERE staff_id=?',user.id).run();
    return output({ok:true});
  }
  if(path.startsWith('/api/control/'))return controlRoute(request,env,user,path);
  if(user.role==='controller') {
    const shared=['/api/me','/api/workspace','/api/account/password','/api/staff-access','/api/business-settings',
      '/api/assistant-name','/api/printing','/api/business-logo','/api/location-defaults','/api/ezzu','/api/ezzu/feedback','/api/ezzu/support','/api/bug-reports','/api/alerts/ack'];
    ensure(shared.includes(path) || /^\/api\/bug-reports\/[a-f0-9-]{36}\/(?:status|screenshot)$/.test(path)
      || /^\/print\/test-page\/(?:invoice|production|packing|delivery)$/.test(path),'This action is outside Control Centre.',403);
  }
  if (path==='/api/ezzu' && method==='POST') return askEzzu(request,env,user,validImage);
  if (path==='/api/ezzu/support' && ['GET','POST'].includes(method) || path==='/api/ezzu/feedback' && method==='POST')
    return ezzuSupport(request,env,user,path);
  if (path==='/api/bug-reports' && method==='GET') return listBugReports(env.DB,user,url.searchParams.get('mine')==='1');
  if (path==='/api/bug-reports' && method==='POST') return createBugReport(request,env.DB,user,validImage);
  const bug=/^\/api\/bug-reports\/([a-f0-9-]{36})\/(screenshot|status)$/.exec(path);
  if (bug?.[2]==='screenshot' && method==='GET') {
    const image=await bugScreenshot(env.DB,user,bug[1]);
    return new Response(new Uint8Array(image.screenshot),{headers:{...securityHeaders,'Content-Type':image.mime,
      'Content-Disposition':'attachment; filename="report-screenshot.'+image.mime.split('/')[1]+'"'}});
  }
  if (bug?.[2]==='status' && method==='POST') return updateBugStatus(request,env.DB,user,bug[1]);
  if (path==='/api/account/owner' && ['GET','POST'].includes(method)) return accountProfile(request,env.DB,user);
  if (path==='/api/account/password' && method==='POST') return changePassword(request,env.DB,user);
  if (path==='/api/staff-access' && method==='GET') return output(await staffDirectory(env.DB,user));
  if (path==='/api/staff-access' && method==='POST') return changeStaff(request,env.DB,user,env.WEB_CONTROLLER_USERNAME);
  if (method === 'GET' && path === '/api/me') return output(identity(user));
  if (method === 'POST' && path === '/api/tv/enter') return enterTv(request, env, user);
  if (method === 'POST' && path === '/api/tv/draft/restore') return restoreTvDraft(request, env, user);
  if(path==='/api/record-removal' && method==='POST')return output(await removeRecord(env.DB,user,await body(request)));
  if(path==='/api/saved-reports' && method==='POST')return output(await saveReport(env.DB,user,await body(request)),201);
  if(path==='/api/saved-reports' && method==='GET')return output(await listReports(env.DB,user));
  const file=/^\/api\/saved-reports\/([a-f0-9-]{36})$/.exec(path);
  if(file && method==='GET'){
    const report=await savedReport(env.DB,user,file[1]);
    return download(new Uint8Array(report.file),report.format,report.label);
  }
  if(path==='/api/analytics-export' && method==='GET'){
    const params=url.searchParams,format=params.get('format');
    ensure(['pdf','xlsx'].includes(format),'Choose PDF or Excel.');
    return download(await analyticsExport(env.DB,user,params),format,'analytics-'+params.get('from')+'-'+params.get('until'));
  }
  if(path==='/api/report-orders' && method==='GET') return output(await reportOrders(env.DB,user,url.searchParams.get('from'),url.searchParams.get('until')));
  if(path==='/api/printing' && method==='POST'){
    ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
    const prefs=printDimensions(await body(request));
    await controlAudit(env.DB,user,'Thermal printing settings',JSON.stringify(prefs)).run();
    return output(prefs);
  }
  const testPrint=/^\/print\/test-page\/(invoice|production|packing|delivery)$/.exec(path);
  if(testPrint && ['GET','HEAD'].includes(method)){
    ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
    if(method==='HEAD')return new Response(null,{headers:securityHeaders});
    const settings=await query(env.DB,'SELECT * FROM business_settings WHERE demo=?',user.demo).first();
    const sample={id:'test-page',number:'PRINT TEST',invoice_number:'TEST',brand_name:settings?.business_name||'ACCADIO',
      booking_name:'Printer test',due_at:new Date().toISOString(),created_at:new Date().toISOString(),revision:1,
      state:{type:'delivery',customer:'Sample customer',recipient:'Sample recipient',address:'Sample delivery address',deliveryCharge:0,discount:0,
        lines:[{product:'Sample cake',flavour:'Vanilla',weight:'1 kg',quantity:1,price:10000,inscription:'ജന്മദിനാശംസകൾ'}]}};
    const issuer=settings && {address:settings.address,contact:settings.contact,paymentDetails:settings.payment_details,logoId:settings.logo_id};
    const doc=documentModel(sample,testPrint[1],{issuer,payment:{total:10000,verified:0,due:10000},sample:true});
    return thermalHtml(doc,printFormat(await printSettings(env.DB,user),url.searchParams.get('format')),url.origin,true);
  }
  if (path === '/api/ready-stock' && method === 'GET') return listReadyStock(env.DB,user);
  if (path === '/api/ready-stock' && method === 'POST') return recordCakeLot(request,env.DB,user);
  const stock = /^\/api\/orders\/([\w-]+)\/ready-stock$/.exec(path);
  if (stock && method === 'GET') return availableForLine(env.DB,user,stock[1],url.searchParams.get('line'));
  if (stock && method === 'POST') return reserveCake(request,env.DB,user,stock[1]);
  const release = /^\/api\/orders\/([\w-]+)\/release-stock$/.exec(path);
  if (release && method === 'POST') return releaseCake(request,env.DB,user,release[1]);
  if(path==='/api/locations' && method==='POST'){await createLocation(env.DB,user,await body(request));return output({ok:true});}
  if(path==='/api/location-defaults' && method==='POST'){await saveDefaults(env.DB,user,await body(request));return output({ok:true});}
  if(path==='/api/setup-directory' && method==='POST'){
    ensure(user.role==='admin','Admin access required.',403);
    const data=await body(request), id=textField(data.id,80,true), name=textField(data.name,100,true);
    // Shared directory records can only be changed when every affected scope is managed.
    const fields={brand:'brand_id',branch:'branch_id'};
    ensure(Object.hasOwn(fields,data.kind),'Invalid directory.');
    const column=fields[data.kind];
    const allowed=await query(env.DB,`SELECT COUNT(*) AS n FROM staff_scopes s WHERE s.${column}=? GROUP BY s.${column}
      HAVING MIN(EXISTS(SELECT 1 FROM staff_scopes a WHERE a.staff_id=? AND a.brand_id=s.brand_id AND a.branch_id=s.branch_id))=1
      AND MIN((SELECT demo FROM staff WHERE id=s.staff_id)=?)=1`,id,user.id,user.demo).first();
    ensure(allowed,'This record includes another scope or environment.',403);
    if(data.kind==='brand') await query(env.DB,'UPDATE brands SET name=? WHERE id=?',name,id).run();
    else {
      const values=['address','contact','openingHours'].map((field,index)=>{
        try { return textField(data[field],[220,100,160][index]); }
        catch(error) { error.field=field; throw error; }
      });
      const previous=await query(env.DB,'SELECT opening_hours FROM branches WHERE id=?',id).first();
      ensure(previous,'Branch not found.',404);
      ensure(data.expectedHours===undefined || previous.opening_hours===data.expectedHours,'Branch hours changed. Reopen the form before saving.',409);
      const changes=[query(env.DB,'UPDATE branches SET name=?,address=?,contact=?,opening_hours=? WHERE id=? AND opening_hours=? RETURNING id',
        name,...values,id,previous.opening_hours)];
      if(previous.opening_hours!==values[2]) changes.push(query(env.DB,
        'INSERT INTO branch_hours_events SELECT ?,?,?,?,?,? WHERE changes()=1',
        crypto.randomUUID(),id,user.id,previous.opening_hours,values[2],new Date().toISOString()));
      const [saved]=await env.DB.batch(changes);
      ensure(saved.results.length,'Branch hours changed. Reopen the form before saving.',409);
    }
    return output({ok:true});
  }
  if (path==='/api/assistant-name' && method==='POST') {
    ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
    const {displayName}=await body(request);
    ensure(typeof displayName==='string' && displayName.trim().length>0 && displayName.trim().length<=40 &&
      !/[\p{Cc}\p{Cf}<>]/u.test(displayName),'Enter a display name of 1 to 40 printable characters.');
    await env.DB.batch([query(env.DB,`INSERT INTO business_settings(demo,business_name,printer_width,assistant_name) VALUES(?,'ACCADIO','A4',?)
      ON CONFLICT(demo) DO UPDATE SET assistant_name=excluded.assistant_name`,user.demo,displayName.trim()),controlAudit(env.DB,user,'Assistant name changed','AI settings')]);
    return output({ok:true});
  }
  if (path === '/api/business-settings' && method === 'POST') {
    ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
    const data=await body(request);
    const settingsField=(name,max,required=false)=>{
      try { return textField(data[name],max,required); }
      catch(error) { error.field=name; throw error; }
    };
    const name=settingsField('name',100,true);
    if (!['76mm','A4'].includes(data.width)) throw Object.assign(new HttpError(400,'Choose a supported printer size.'),{field:'width'});
    const fields=['address','contact','openingHours','paymentDetails'].map((field,i)=>settingsField(field,[220,100,160,220][i]));
    const defaults = [['leadMinutes',0,n=>n>=0&&n<=10080],['expiryDays',0,n=>n>=0&&n<=90],['reportDays',7,n=>[7,14,30].includes(n)]]
      .map(([field,fallback,valid])=>{
        const value=Number(data[field]??fallback);
        if (!Number.isInteger(value) || !valid(value)) throw Object.assign(new HttpError(400,'Enter a supported default.'),{field});
        return value;
      });
    await env.DB.batch([query(env.DB,`INSERT INTO business_settings(demo,business_name,printer_width,address,contact,opening_hours,payment_details,lead_minutes,expiry_days,report_days)
      VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(demo) DO UPDATE SET business_name=excluded.business_name,printer_width=excluded.printer_width,
      address=excluded.address,contact=excluded.contact,opening_hours=excluded.opening_hours,payment_details=excluded.payment_details,
      lead_minutes=excluded.lead_minutes,expiry_days=excluded.expiry_days,report_days=excluded.report_days`,
    user.demo,name,data.width,...fields,...defaults),controlAudit(env.DB,user,'Business profile or defaults saved','Business Settings')]);
    return output({ok:true});
  }
  if (path==='/api/business-logo' && method==='POST') {
    ensure(['admin','controller'].includes(user.role),'Admin access required.',403);
    let bytes;
    try {
      ensure(request.headers.get('content-type')==='image/png','Choose a PNG logo.');
      bytes=await limitedBytes(request,262144);
      ensure(bytes.length>=24 && validImage(bytes,'image/png'),'Choose a valid PNG logo.');
      const dimensions=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      ensure(dimensions.getUint32(16)<=1024 && dimensions.getUint32(20)<=1024,'Use a logo no larger than 1024 × 1024 pixels.');
      try { await (await PDFDocument.create()).embedPng(bytes); }
      catch { throw new HttpError(400,'The PNG could not be opened. Export it again and retry.'); }
    } catch(error) { error.field='logo'; throw error; }
    const id=crypto.randomUUID(), shop=url.searchParams.get('shop');
    if(shop) {
      const brand=shopBrand(shop);
      ensure(brand && await query(env.DB,'SELECT 1 FROM staff_scopes WHERE staff_id=? AND brand_id=? AND branch_id=?',
        user.id,brand,shop).first(),'This shop is outside your scope.',403);
      await env.DB.batch([query(env.DB,'INSERT INTO business_logos VALUES(?,?,?)',id,user.demo,bytes),
        controlAudit(env.DB,user,'Invoice logo · '+shop,id)]);
      return output({id});
    }
    await env.DB.batch([
      query(env.DB,'INSERT INTO business_logos VALUES(?,?,?)',id,user.demo,bytes),
      query(env.DB,`INSERT INTO business_settings(demo,business_name,printer_width,logo_id) VALUES(?,'ACCADIO','A4',?)
        ON CONFLICT(demo) DO UPDATE SET logo_id=excluded.logo_id`,user.demo,id),
      controlAudit(env.DB,user,'Branding updated','Business logo')
    ]);
    return output({id});
  }
  if (method === 'GET' && path === '/api/workspace') {
    const result=user.role==='controller'?{
      today:businessDate(),orders:[],funds:[],drafts:[],shifts:null,alerts:[],
      scopes:(await query(env.DB,`SELECT s.brand_id,s.branch_id,br.name AS brand,b.name AS branch FROM staff_scopes s
        JOIN brands br ON br.id=s.brand_id JOIN branches b ON b.id=s.branch_id WHERE s.staff_id=?`,user.id).all()).results,
      staff:(await query(env.DB,`SELECT DISTINCT a.id,a.name FROM staff a JOIN staff_scopes s ON s.staff_id=a.id
        JOIN staff_scopes mine ON mine.staff_id=? AND mine.brand_id=s.brand_id AND mine.branch_id=s.branch_id
        WHERE a.role='rider' AND a.active=1 AND a.demo=? ORDER BY a.name`,user.id,user.demo).all()).results
    }:await workspace(env.DB,user);
    result.accountId=user.id;
    result.workspaceRole=user.role;
    result.workspaceDemo=Boolean(user.demo);
    const assistant=providerConfig(env);
    result.ezzuImages=assistant.configured && assistant.images;
    const settings=await query(env.DB,'SELECT * FROM business_settings WHERE demo=?',user.demo).first();
    result.deviceNotifications=settings?.device_notifications!==0;
    if(['admin','controller'].includes(user.role)) result.printing=await printSettings(env.DB,user);
    if(user.role==='controller')result.settings=settings;
    if(user.role==='admin'){
      result.settings=settings;
      result.manageableDrafts=await manageableDrafts(env.DB,user);
      result.controllerInvitation=await controllerInvitationAvailable(env.DB,user,env.WEB_CONTROLLER_USERNAME);
    }
    result.branding=settings && {name:settings.business_name,logoId:settings.logo_id,openingHours:settings.opening_hours};
    result.assistantName=settings?.assistant_name || 'Ezzu AI';
    result.defaults=settings && {leadMinutes:settings.lead_minutes,expiryDays:settings.expiry_days,reportDays:settings.report_days,brand:settings.default_brand,branch:settings.default_location};
    return output(result);
  }
  if (path === '/api/orders' && method === 'POST') return output(await createOrder(env.DB, user, await body(request)), 201);
  if(path==='/api/customer-funds' && method==='POST')return output(await changeFund(env.DB,user,await body(request)));
  if (path === '/api/shifts' && method === 'POST') return output(await changeShift(env.DB,user,await body(request)));
  if (path === '/api/alerts/ack' && method === 'POST') {
    const data = await body(request);
    ensure(user.role!=='controller','Use Control Centre to review website issues.',403);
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
  if(method==='GET' && docPath && !docPath[2]){
    const data=await invoice(env.DB,user,docPath[1],url.searchParams.get('revision'));
    return output({...data,previewHtml:premiumInvoiceMarkup(invoiceDocument(data))});
  }
  const pdfRoute=/^\/api\/order-documents\/([\w-]+)\/(invoice|production|packing|delivery)\.pdf$/.exec(path);
  if(method==='GET' && (pdfRoute || docPath?.[2])){
    return await serveOrderDocument(request,env,user,url,pdfRoute?.[1]||docPath[1],pdfRoute?.[2]||'invoice',true);
  }
  if(method==='GET' && ['/api/todays-orders.pdf','/api/daily-owner.pdf'].includes(path)) {
    const owner=path==='/api/daily-owner.pdf';
    return download(await operationsPdf(env.DB,user,url.searchParams,owner),'pdf',owner?'daily-owner':'todays-orders');
  }
  if(method==='GET' && path==='/api/invoice-report') {
    const report=await invoiceReport(env.DB,user,url.searchParams);
    const format=url.searchParams.get('format');
    if (['xlsx','pdf'].includes(format)) return download(await reportBytes(report,format),format,'invoices-'+report.generatedAt.replace(/[:.]/g,'-'));
    return output(report);
  }
  const print=/^\/print\/([\w-]+)\/(invoice|production|packing|delivery)$/.exec(path);
  if(print && ['GET','HEAD','POST'].includes(method))
    return await serveOrderDocument(request,env,user,url,print[1],print[2],false);
  throw new HttpError(404, 'Page not found.');
}
function thermalHtml(doc,dimensions,origin,test=false) {
  const nonce=crypto.randomUUID();
  return new Response(documentHtml(doc,dimensions,nonce,origin,test),{headers:{
    ...securityHeaders,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':securityHeaders['Content-Security-Policy'].replace("style-src 'self'","style-src 'self' 'nonce-"+nonce+"'")
  }});
}
async function serveOrderDocument(request,env,user,url,id,kind,pdf) {
  const format=url.searchParams.get('format'),revision=url.searchParams.get('revision');
  const doc=await getDocument(env.DB,user,id,kind,revision);
  if(request.method==='HEAD')return new Response(null,{headers:securityHeaders});
  const dim=printFormat(await printSettings(env.DB,user),format);
  const version=await digest(JSON.stringify([doc.blocks,doc.invoice,doc.logoId,doc.issuerName,dim]));
  const label=dim.a4?'A4':dim.paper+' mm';
  if(request.method==='POST'){
    ensure(request.headers.get('X-Document-Version')===version,'This document changed. Reopen the updated preview.',409);
    return output({reprint:await recordCopy(env.DB,user,doc,label,'Print')});
  }
  if(pdf){
    const image=doc.logoId&&await query(env.DB,'SELECT png FROM business_logos WHERE id=? AND demo=?',doc.logoId,user.demo).first();
    doc.reprint=await recordCopy(env.DB,user,doc,label,'PDF');
    return download(await documentPdf(doc,dim,{logo:image?new Uint8Array(image.png):undefined,origin:url.origin}),
      'pdf',doc.heading+'-'+kind+'-'+(dim.a4?'A4':dim.paper+'mm'));
  }
  doc.version=version;
  const queryString=url.searchParams.toString();
  doc.download='/api/order-documents/'+encodeURIComponent(id)+'/'+kind+'.pdf'+(queryString?'?'+queryString:'');
  return thermalHtml(doc,dim,url.origin);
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
    const result = await query(env.DB, 'INSERT INTO evidence SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM active_orders WHERE id=? AND version=?)',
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
      if (error instanceof HttpError) return output({ error: error.message, ...(error.field && {field:error.field}) }, error.status);
      const message = String(error.message ?? '');
      if (message.includes('The last active Admin must retain access.')) return output({error:'The last active Admin must retain access.'},409);
      if (/CHECK constraint failed: available/.test(message)) return output({error:'Advance balance changed. Reopen it before allocating.'},409);
      if (/duplicate company reference|UNIQUE constraint failed/.test(message)) return output({ error: 'That action or payment reference was already recorded. Reopen the order.' }, 409);
      console.error('ACCADIO request error', error.name, message.slice(0, 160));
      return output({ error: 'The service could not finish the request. Try again.' }, 500);
    }
  }
};
