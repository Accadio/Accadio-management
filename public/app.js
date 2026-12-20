import { metricsFor, matchesOrderSearch, matchesAnalytics } from '/analytics-model.js';
import { createEzzuChat, ezzuReplyStatus } from '/ezzu-chat.js';
import { createTv, tvPreferences, saveTvPreferences } from '/tv.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const names = { admin: 'Admin', packing: 'Packing', production: 'Production', rider: 'Delivery Riders',controller:'Web Controller' };
const eventLabels = {
  invoice_version:'Invoice version saved',document_invoice:'Customer Invoice copy',
  document_production:'Production Slip copy',document_packing:'Packing Slip copy',document_delivery:'Delivery Slip copy',
  create:'Order created', submit:'Submitted to Production', accept:'Accepted by Production', line_ready:'Preparation recorded',
  shop_check:'Items checked', branch_send:'Shop dispatch recorded', shop_complete:'Shop dispatch completed',
  pack:'Packing checked', verify:'Packing verified', ack_packing:'Packing handoff acknowledged',
  assign:'Dispatch confirmed by Packing', reassign:'Rider reassigned', accept_pickup:'Rider acknowledged pickup',
  out:'Delivery started', arrive:'Rider arrived', deliver:'Delivered', fail:'Delivery failed',
  receipt:'Payment recorded', edit_payment:'Pending payment corrected', verify_payment:'Ledger entry verified',
  handover:'Cash handover reported', cancel_booking:'Order cancelled', revise:'Cake specifications revised',
  edit_booking:'Booking details revised', ack_revision:'Production revision acknowledged'
};
const statusNames = {
  draft: 'Draft', submitted: 'Awaiting Production', preparing: 'In Preparation', ready: 'Ready to Pack',
  hold: 'On Hold', verified: 'Packing Verified', assigned: 'Awaiting Pickup', picked_up: 'Picked Up',
  out: 'Dispatched', arrived: 'Arrived', delivered: 'Delivered', completed: 'Completed', failed: 'Delivery Failed',
  return_pending: 'Return Pending', returned: 'Returned', cancelled: 'Cancelled'
};
const documentTitles={invoice:'Customer Invoice',production:'Production Slip',packing:'Packing Slip',delivery:'Delivery Slip'};
const types = { delivery: 'Delivery', pickup: 'Counter Pickup', branch: 'Shop Dispatch' };
const glyphs = {
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  cake: '<path d="M3 17h18v4H3zM5 17v-5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5M9 10V7m6 3V7m-6-3h.01m6 0h.01M5 14c2 2 4 2 7 0 3 2 5 2 7 0"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M7.5 5 17 9"/>',
  board: '<rect x="5" y="4" width="14" height="16" rx="3"/><path d="M9 9h6m-6 4h4"/>',
  dispatch: '<path d="M3 6h10M3 11h7m-7 5h5m4-3 3 3 6-7"/>',
  truck: '<path d="M4.5 17H3V6h11v11H9m5-8h4l3 4v4h-1.5M14 17h1.5"/><circle cx="6.8" cy="17.3" r="2.1"/><circle cx="17.6" cy="17.3" r="2.1"/>',
  money: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01m12 0h.01"/>',
  chart: '<path d="M4 3v17h17M9 16v-4m4 4V8m4 8V5"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h2m3 0h2m3 0h1"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pin: '<path d="M19 10c0 5-7 11-7 11s-7-6-7-11a7 7 0 0 1 14 0Z"/><circle cx="12" cy="10" r="2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  exit: '<path d="M10 4H4v16h6m5-13 5 5-5 5m-7-5h12"/>',
  gear: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2"/>',
  alert: '<path d="M10.3 4 2 18a1 1 0 0 0 .9 1.5h18.2A1 1 0 0 0 22 18L13.7 4a2 2 0 0 0-3.4 0ZM12 9v4m0 3h.01"/>',
  print: '<path d="M6 8V3h12v5m0 9h3V8H3v9h3m0-3h12v7H6z"/>',
  tv: '<rect x="2.5" y="4.5" width="19" height="13" rx="2"/><path d="M12 17.5v3m-4 0h8"/>',
  refresh: '<path d="M20 9A8 8 0 1 0 20 15m0-10v4h-4"/>'
};
const icon = key => '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (glyphs[key] ?? glyphs.board) + '</svg>';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: value % 100 ? 2 : 0 }).format((value ?? 0) / 100);
const fmtDate = value => new Intl.DateTimeFormat('en-IN', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(value.slice(0, 10) + 'T12:00:00+05:30'));
const fmtTime = value => new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(value));
const dateInIST = value => new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(value);
const fmtStamp = value => value ? fmtDate(new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(value))) + ' · ' + fmtTime(value) : '—';
const shopStages={draft:'Created',submitted:'Sent to Production',preparing:'Preparing',ready:'Ready for Packing',verified:'Dispatched',completed:'Completed'};
const status = order => '<span class="status status-' + order.status + '">' +
  (order.state.shopDispatch ? shopStages[order.status] || statusNames[order.status] : statusNames[order.status]) + '</span>';
const payStatus = order => '<span class="status status-' + (order.money.due ? 'due">Pending Payment' : 'paid">Paid') + '</span>';
const initials = str => str.split(' ').slice(0, 2).map(part => part[0]).join('');
const menu = {
  controller: [['home','home','Control Centre'],['access','user','Users & Access'],['settings','gear','App Settings'],
    ['sync','board','Order Sync'],['operations','chart','Operations Overview'],['view-as','box','View as Workspace'],['bug-reports','alert','Problem Reports']],
  admin: [['home','home','Overview'],['orders','board','Orders'],['branch','box','Shop Dispatch'],['stock','box','Ready Stock'],['delivery','truck','Delivery'],['shift','clock','Rider shifts'],['invoices','board','Invoice report'],['cash','money','Receivables & Cash'],['reports','chart','Reports & Analytics'],['exceptions','clock','Today’s Exceptions'],['settings','gear','Business Settings']],
  packing: [['home','home','Packing Home'],['orders','board','Order Queue'],['dispatch','dispatch','Dispatch'],['branch','box','Shop Dispatch'],['stock','box','Ready Stock'],['invoices','board','Invoice report'],['reports','chart','Packing Reports'],['exceptions','clock','Today’s Exceptions']],
  production: [['home','home','Production Home'],['orders','calendar','Production Sheet'],['branch','box','Shop Dispatch'],['stock','box','Ready Stock'],['reports','chart','Production Reports'],['exceptions','clock','Today’s Exceptions']],
  rider: [['home','home','Delivery Riders'],['delivery','truck','My Deliveries'],['shift','clock','My Shift'],['cash','money','Cash Settlements'],['reports','chart','Reports & Analytics'],['exceptions','clock','Today’s Exceptions']]
};
const dispatchShops=[['central','Accadio The Bake Cafe','accadio'],['caramello','Caramello Cakestry','caramello'],['lavanya','Lavanya','lavanya']];
const shopBrand=id=>dispatchShops.find(shop=>shop[0]===id)?.[2];
const authorisedShops=()=>dispatchShops.filter(([id,,brand])=>context.scopes.some(s=>s.branch_id===id&&s.brand_id===brand));
const roleIcon = { admin: 'chart', packing: 'box', production: 'cake', rider: 'truck',controller:'gear' };
const alertIcon = { ready: 'check', overdue: 'clock', design: 'calendar', revision: 'board', failed: 'alert', cash: 'money' };
function destinationLabel(role,key){
  if(key==='alerts') return 'Alerts';
  if(key==='tv' && role==='admin') return 'TV Mode';
  return menu[role]?.find(([route])=>route===key)?.[2];
}
const ezzu = createEzzuChat({api, context:()=>({
  assistantName:context?.assistantName, role:user?.role, accountId:user?.id, test:Boolean(demo?.enabled), key:current, screen:destinationLabel(user?.role,current),
  order:ezzuPageOrder(),
  scopes:context?.scopes, images:!controller() && context?.ezzuImages, selectedBranch, selectedBrand, selectedCounter:filters.counter
}),act:useEzzuAction,accountChanged:reloadWorkspaceAccount});
function ezzuPageOrder() {
  if (!dialog.open) return null;
  const invoice = dialog.querySelector('[data-invoice]')?.dataset.invoice;
  if (invoice) return context?.orders.find(order=>order.id===invoice) ||
    {id:invoice,number:dialog.querySelector('#dialog-title')?.textContent};
  return dialog.querySelector('.detail-top,#action-form') ? detailOrder : null;
}
function mountEzzu() {
  ezzu.mount(dialog.open ? dialog : document.body, Boolean(user && !tvPending && !tv.isActive() &&
    !document.documentElement.classList.contains('privacy-shielded')));
}
let installOffer, controllerHealth, controllerOrders=[], lastControlRefresh=0, browserAlertBusy=false, browserAlertFailure=false, controlPreviewOpen=false;
const controller=()=>user?.role==='controller';
function readDevice(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
function writeDevice(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{/* Device storage is optional. */}}
const installed=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const deviceKey=()=> 'accadio-notifications:'+user.id;
function notificationStatus(){
  if(!window.isSecureContext || !('Notification' in window) || !('serviceWorker' in navigator))return 'Unsupported';
  if(Notification.permission==='denied')return 'Blocked';
  if(browserAlertFailure)return 'Off';
  return Notification.permission==='granted' && readDevice(deviceKey(),false) && context.deviceNotifications?'Enabled':'Off';
}
const notificationTopics={
  admin:'Order completion, payment records and settlement exceptions.',
  production:'New orders, revisions and approaching deadlines.',
  packing:'Ready to Pack, rework and dispatch issues.',
  rider:'Assigned or changed deliveries.',
  controller:'Verified website and order-sync issues.'
};
function notificationSettings(){
  const state=notificationStatus();
  openDialog('My Settings','<p>'+esc(notificationTopics[user.role])+'</p><p>Device previews contain a generic reminder. Check Alerts inside ACCADIO for details.</p>'+
    rowBox('This device',state)+(context.deviceNotifications?'':'<p>Device alerts are off in App Settings.</p>')+
    (browserAlertFailure?'<p>The browser could not show a notification. Try enabling it again.</p>':'')+
    (state==='Blocked'?'<p>Allow notifications in your browser’s site permissions, then return here.</p>':'')+
    '<div class="line-actions">'+(state==='Enabled'?button('Turn off device notifications','notifications-off'):
      state==='Off'&&context.deviceNotifications?button('Enable Notifications','notifications-allow','primary'):'')+
    button('Open Alerts','notification-alerts')+(!installed()?button('Install ACCADIO','install-app'):'')+'</div>');
}
async function deliverDeviceAlerts(alerts,account){
  if(browserAlertBusy || !alerts.length || !user || account!==user.id || notificationStatus()!=='Enabled') return;
  const key=deviceKey()+':seen', seen=new Set(readDevice(key,[]));
  const fresh=alerts.filter(a=>!a.acknowledged&&!seen.has(a.id));
  if(!fresh.length)return;
  browserAlertBusy=true;
  try {
    const registration=await navigator.serviceWorker.getRegistration();
    if(user?.id!==account)return;
    if(!registration?.active)throw new Error('Notification worker unavailable');
    await registration.showNotification('ACCADIO',{body:'You have an update. Open ACCADIO to review it.',icon:'/icon-192.png',tag:'accadio-workspace-update'});
    fresh.forEach(a=>seen.add(a.id));
    writeDevice(key,[...seen].slice(-1000));
    if(user?.id===account && readDevice(deviceKey()+':failed',false)){
      await api('/api/notifications/delivery',{data:{failed:false}}).catch(()=>{});
      writeDevice(deviceKey()+':failed',false);
    }
  }catch{
    if(user?.id===account){
      browserAlertFailure=true;
      writeDevice(deviceKey()+':failed',true);
      await api('/api/notifications/delivery',{data:{failed:true}}).catch(()=>{});
    }
  }
  finally{browserAlertBusy=false;}
}
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();installOffer=event;if(user&&!dialog.open)render({preserve:true});});
navigator.serviceWorker?.addEventListener('message',event=>{
  if(event.data?.type==='open-alerts' && user && !tv.isActive()&&!tvPending)nav('alerts');
});
window.addEventListener('appinstalled',()=>{installOffer=null;if(user)render({preserve:true});});
if('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('/sw.js').catch(()=>{});
const canPack = () => ['admin', 'packing'].includes(user.role);
let user, context, demo, current = 'home', selectedBrand = '', selectedBranch = '', detailOrder = null, menuOpen = false;
let stock, filters = {}, refreshRunning = false, noticeTimer, sound = null;
let tvPending = false, tvExpired = false, accessEpoch = 0, checkingAccess = false, checkAgain = false;
let lastActivity = Date.now(), renderQueued = false, changedRows = [];
let connectionStatus = navigator.onLine ? 'Live' : 'Offline';
function showConnection(status) {
  connectionStatus = status;
  const indicator = document.querySelector('#connection-status');
  if (indicator) indicator.textContent = status==='Live'?'':status;
  ezzu.connection(status);
}
const tvDraftStorage = 'accadio-tv-draft';
const tvSignal = 'accadio-tv-change';
const credentialFields = () => text('Username','username','required autocomplete="username" maxlength="80"') +
  text('Password','password','required autocomplete="current-password" type="password" maxlength="160"');
const tv = createTv({ app, api, brand: () => brand(), close: () => { if (dialog.open) dialog.close(); },
  escape: esc, icon, statusNames, onExpired: () => { tvExpired = true; } });
const rang = new Set();
const handover = new URL(location.href).searchParams.get('handover');

async function openScannedOrder() {
  if (!handover || !/^[a-zA-Z0-9_-]{8,80}$/.test(handover) || !new URL(location.href).searchParams.has('handover')) return;
  history.replaceState(null, '', '/');
  await openOrder(handover);
}

const button = (label, action, style = 'secondary', symbol = '') => `<button type="button" class="btn ${style}" data-click="${action}">${symbol ? icon(symbol) : ''}${label}</button>`;
const brand = (logoId=context?.branding?.logoId) => '<img class="wordmark" src="'+
  (logoId ? '/api/business-logo/'+encodeURIComponent(logoId) : '/accadio.png')+'" alt="Business logo">';

const orderLink = order => `<button class="order-link" type="button" data-order="${esc(order.id)}">${esc(order.number)}</button>`;
const text = (label, name, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const area = (label, name, attrs = '') => `<label class="wide">${label}<textarea name="${name}" ${attrs}></textarea></label>`;
const check = (label, name, attrs = '') => `<label class="check wide"><input type="checkbox" name="${name}" ${attrs}>${label}</label>`;
const select = (label, name, options, chosen = '', required = false) => `<label>${label}<select aria-label="${esc(label)}" name="${name}"${required ? ' required' : ''}>${options.map(([value, title]) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></label>`;
const empty = message => `<p class="empty">${message}</p>`;
const listPart = (heading, rows, options = {}) => `<section class="panel"><div class="panel-head"><div><h2>${heading}</h2>${options.sub ? '<p>' + options.sub + '</p>' : ''}</div>${options.extra ?? ''}</div>${options.filters ?? ''}${orderTable(rows, options)}</section>`;
function homeIcon(key,symbol,label,badge=false){
  return '<button type="button" class="icon-btn home-shortcut" data-click="nav:'+key+'" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+
    icon(symbol)+(badge?'<span class="unread-dot" aria-hidden="true"></span>':'')+'</button>';
}

async function api(path, options = {}) {
  const { data, file, multipart, method, signal, onFrame } = options;
  const epoch = accessEpoch;
  const result = await fetch(path, {
    signal,
    method: method ?? (data || file || multipart ? 'POST' : 'GET'),
    headers: { ...(data ? {'Content-Type':'application/json'} : file ? {'Content-Type':file.type} : {}),
      ...(onFrame?{'Accept':'application/x-ndjson'}:{}) },
    body: data ? JSON.stringify(data) : multipart ?? file
  });
  if(result.ok && onFrame && result.headers.get('content-type')?.startsWith('application/x-ndjson')) {
    const reader=result.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='';
    try {
      while(true) {
        const {done,value}=await reader.read();
        if(done) break;
        if(epoch!==accessEpoch) throw new DOMException('The workspace changed.','AbortError');
        buffer+=value;
        const lines=buffer.split('\n');
        buffer=lines.pop();
        for(const line of lines) {
          if(!line) continue;
          const frame=JSON.parse(line);
          if(frame.result) return frame.result;
          if(frame.error) throw Object.assign(new Error(frame.error),{status:frame.status});
          onFrame(frame);
        }
      }
      throw new Error('The reply ended early. Try again.');
    } finally {
      await reader.cancel().catch(()=>{});
      reader.releaseLock();
    }
  }
  const payload = await result.json().catch(() => ({}));
  if (epoch !== accessEpoch) throw new DOMException('The workspace changed.', 'AbortError');
  if (!result.ok) {
    if (result.status === 423 && payload.code === 'tv_locked') showLockedTv();
    const error = new Error(payload.error || 'The service could not be reached.');
    error.status = result.status;
    error.field = payload.field;
    throw error;
  }
  return payload;
}
function toast(message) {
  clearTimeout(noticeTimer);
  notice.textContent = message;
  noticeTimer = setTimeout(() => { notice.textContent = ''; }, 4300);
}
function showLogin() {
  if (tv.isActive() || tvPending) return;
  app.innerHTML = `<div class="login"><div class="login-brand">${brand()}<div><h1>Bakery operations.</h1><p>Manage cake orders across production, packing and delivery.</p></div></div>
    <main id="content" class="login-content"><section class="login-card"><h2>Staff sign in</h2>
      <p>Enter your ACCADIO account details.</p>
      <form id="login-form">
        ${credentialFields()}
        <p class="feedback" aria-live="polite" hidden></p>
        <button class="btn primary" type="submit">Sign in</button>
      </form>
      ${demo?.enabled ? `<div class="demo-accounts"><h3>Test workspace accounts</h3><p>Choose a person to fill in their demo credentials.</p><div class="account-grid">
      ${demo.accounts.map(account => `<button type="button" class="account" data-demo="${esc(account.username)}">${icon(roleIcon[account.role])}<span><strong>${esc(account.name)}</strong><small>${names[account.role]}</small></span></button>`).join('')}
      </div></div>` : ''}
    </section></main></div>`;
}
const motion = Object.fromEntries(Object.entries({entry:580,selection:400,update:350,drawer:680})
  .map(([key,duration])=>[key,{duration,easing:'cubic-bezier(.16,1,.3,1)'}]));
// Stagger the opening viewport on navigation. Live data updates keep their own row/count motion.
function revealWorkspace() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const main = app.querySelector('.main');
  if (!main) return;
  const groups=main.querySelectorAll(':scope > .page-title h1, .daily-cover h1, .daily-cover .btn, :scope > .metrics, :scope > .panel, :scope > .operations-charts, :scope > .queue-focus');
  const cta=app.querySelector('.mast-actions .primary');
  if(cta)cta.animate([{opacity:.55,scale:'.96'},{opacity:1,scale:'1'}],{...motion.entry,delay:135,fill:'backwards'});
  const heading=main.querySelector('h1');
  const photo=main.querySelector('.cover-photo');
  if(photo)photo.animate([{clipPath:'inset(0 0 0 80%)'},{clipPath:'inset(0)'}],{...motion.entry,duration:820});
  let index=0;
  for(const node of groups){
    if(node.getBoundingClientRect().top>=innerHeight)continue;
    const frames=node===heading
      ? [{clipPath:'inset(0 0 100%)',transform:'translate3d(0,12px,0)'},{clipPath:'inset(-10%)',transform:'none'}]
      : [{opacity:.45,transform:'translate3d(0,10px,0)'},{opacity:1,transform:'none'}];
    node.animate(frames,{...motion.entry,delay:Math.min(index++,5)*54,fill:'backwards'});
  }
}

const reducedWorkspaceMotion=matchMedia('(prefers-reduced-motion: reduce)');
const finePointer=matchMedia('(hover:hover) and (pointer:fine)');
let cover,scrollFrame,sectionObserver;
function moveCover(){
  if(!cover?.isConnected||scrollFrame||reducedWorkspaceMotion.matches)return;
  scrollFrame=requestAnimationFrame(()=>{
    scrollFrame=0;
    if(!cover?.isConnected||reducedWorkspaceMotion.matches)return;
    const offset=Math.min(1,scrollY/360);
    cover.style.setProperty('--drift',offset*24+'px');
  });
}
function observeWorkspace(preserve){
  sectionObserver?.disconnect();
  cover=app.querySelector('.daily-cover');
  if(reducedWorkspaceMotion.matches)return;
  moveCover();
  if(preserve||!window.IntersectionObserver)return;
  sectionObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
      if(!entry.isIntersecting)continue;
      sectionObserver.unobserve(entry.target);
      if(!reducedWorkspaceMotion.matches)entry.target.animate(
        [{opacity:.6,transform:'translate3d(0,15px,0)'},{opacity:1,transform:'none'}],motion.entry);
    }
  });
  for(const panel of app.querySelectorAll('.main > .panel,.dashboard-grid .panel,.main > .operations-charts')){
    if(panel.getBoundingClientRect().top>=innerHeight)sectionObserver.observe(panel);
  }
}
window.addEventListener('scroll',moveCover,{passive:true});
let hovered,hoverFrame;
function resetHover(){
  if(!hovered)return;
  hovered.style.removeProperty('--pointer-x');
  hovered.style.removeProperty('--pointer-y');
  hovered=null;
}
app.addEventListener('pointermove',event=>{
  if(!finePointer.matches||reducedWorkspaceMotion.matches)return;
  const target=event.target.closest('.shell .primary,.shell .daily-cover .light,.shell .metric[data-click],.daily-cover');
  if(hovered!==target)resetHover();
  hovered=target;
  if(!target||hoverFrame)return;
  hoverFrame=requestAnimationFrame(()=>{
    hoverFrame=0;
    if(!hovered?.isConnected||reducedWorkspaceMotion.matches)return;
    const rect=hovered.getBoundingClientRect();
    hovered.style.setProperty('--pointer-x',String((event.clientX-rect.left)/rect.width-.5));
    hovered.style.setProperty('--pointer-y',String((event.clientY-rect.top)/rect.height-.5));
  });
},{passive:true});
app.addEventListener('pointerleave',resetHover);
reducedWorkspaceMotion.addEventListener('change',()=>{
  resetHover();
  if(reducedWorkspaceMotion.matches){
    cover?.style.removeProperty('--drift');
    for(const animation of app.querySelector('.shell')?.getAnimations({subtree:true})||[]){
      if(!animation.animationName&&animation.effect?.getTiming().iterations===1)animation.cancel();
    }
  }
  observeWorkspace(true);
});

function logInForm(event) {
  event.preventDefault();
  const form = event.target;
  runForm(form, async () => {
    const signedIn = await api('/api/sign-in', { data: Object.fromEntries(new FormData(form)) });
    if (signedIn.mode === 'tv') return showLockedTv();
    user = signedIn;
    if(controller()) history.replaceState(null,'','/control'+location.search);
    current = 'home';
    context = await api('/api/workspace');
    render();
    revealWorkspace();
    await restoreDraft();
    if(controller())void loadControl('home');
    else await openScannedOrder();
    if(new URLSearchParams(location.search).has('alerts')){history.replaceState(null,'',location.pathname);nav('alerts');}
  });
}
function filterBrand(orders) {
  return orders.filter(order => (!selectedBrand || order.brand_id === selectedBrand) && (!selectedBranch || order.branch_id === selectedBranch));
}
function allOrders() {
  // Rider worklists always reflect server-authorised assignments. Report filters are local to analytics.
  return user.role === 'rider' ? context.orders : filterBrand(context.orders);
}
function visibleAlerts() {
  const ids = new Set(allOrders().map(order => order.id));
  return context.alerts.filter(item => ids.has(item.orderId) && !item.acknowledged);
}
function uniqueBy(list, key) {
  return Array.from(new Map(list.map(item => [item[key], item])).values());
}
function render({ preserve = false, slide = false } = {}) {
  if (!user || tv.isActive() || tvPending) return;
  const saved = preserve ? saveView() : null;
  const counts=new Map(Array.from(app.querySelectorAll('.metric'),el=>[el.querySelector('h2').textContent,el.querySelector('strong').textContent]));
  const previousNav = slide ? app.querySelector('.nav.active')?.getBoundingClientRect().top : null;
  const items = menu[user.role];
  const active = destinationLabel(user.role,current) || items[0][2];
  const pending = controller()?controllerIssues().length:visibleAlerts().length;
  const brands = uniqueBy(context.scopes, 'brand_id');
  const branches = uniqueBy(context.scopes.filter(item => !selectedBrand || item.brand_id === selectedBrand), 'branch_id');
  app.innerHTML = `<div class="shell ${menuOpen ? 'menu-open' : ''}"><button class="backdrop" type="button" data-click="menu" aria-label="Close menu" ${menuOpen ? '' : 'hidden'}></button>
    <aside class="sidebar"><div class="sidebar-brand">${brand()}<button class="mobile-nav-close" data-click="menu" type="button" aria-label="Close workspace menu">${icon('close')}</button></div>
      <div><span class="sidebar-label">Workspace</span><div class="side-workspace">${icon(roleIcon[user.role])}<div><strong>${names[user.role]}</strong><span>${user.role==='admin' ? 'Admin access' : 'Staff access'}</span></div></div></div>
      <nav id="workspace-navigation" aria-label="Workspace navigation">${items.map(([key, symbol, label]) => `<button type="button" class="nav ${current === key ? 'active' : ''}" ${current === key ? 'aria-current="page"' : ''} data-click="nav:${key}"><span class="nav-indicator" aria-hidden="true"></span>${icon(symbol)}${label}</button>`).join('')}</nav>
      <div class="side-foot"><div class="user-box"><span class="avatar">${esc(initials(user.name))}</span><div><strong>${esc(user.name)}</strong><small>${names[user.role]}</small></div></div>
        ${user.role==='admin'?button('Bug Reports','bug-reports','nav','alert'):''}
        ${button('Report a Problem','report-problem','nav','alert')}
        ${button('My Settings','notification-settings','nav','gear')}
        ${!installed() ? button('Install ACCADIO','install-app','nav') : ''}
        ${button('My Account','my-account','nav','user')}
        <button class="nav" type="button" data-click="signout">${icon('exit')} Sign out</button></div>
    </aside>
    <div><header class="mast"><button type="button" class="btn menu-button" aria-label="Workspace menu" aria-controls="workspace-navigation" aria-expanded="${menuOpen}" data-click="menu">${icon('menu')}<span>Menu</span></button>
      <div class="crumb"><span>Bakery operations</span>${icon('chevron')}<strong>${active}</strong></div>
      <div class="mast-actions">${user.role==='admin' && current==='home' ? `<form id="home-search"><input aria-label="Search orders" id="home-query" type="search" placeholder="Search orders" required><button type="submit" aria-label="Find orders" class="icon-btn">${icon('search')}</button></form>
        ` : ''}
        ${current==='home' ? homeIcon('alerts','bell',pending?'Alerts ('+pending+' unread)':'Alerts',pending>0) : ''}
        ${current==='home' && user.role==='admin' ? homeIcon('tv','tv','TV Mode') : ''}
        <span id="connection-status" class="row-secondary" role="status">${connectionStatus==='Live'?'':connectionStatus}</span>
        <button type="button" class="icon-btn" aria-label="Refresh" title="Refresh" data-click="refresh">${icon('refresh')}</button>
        ${canPack() && (current !== 'home' || user.role === 'admin') && context.scopes.length ? button('New order', 'new', 'primary', 'plus') : ''}</div>
    </header>
    <main id="content" class="main">
      <div class="context"><span class="context-date">${icon('calendar')}${fmtDate(context.today)} · IST</span>
        ${(user.role !== 'rider' || current==='reports') ? `<div class="context-tools">
          <select id="brand-filter" aria-label="Filter by brand"><option value="">All brands</option>${brands.map(item => `<option value="${esc(item.brand_id)}"${selectedBrand === item.brand_id ? ' selected' : ''}>${esc(item.brand)}</option>`).join('')}</select>
          <select id="branch-filter" aria-label="${current==='branch'?'Filter by sending shop':'Filter by fulfilment branch'}"><option value="">${current==='branch'?'All sending shops':'All branches'}</option>${branches.map(item => `<option value="${esc(item.branch_id)}"${selectedBranch === item.branch_id ? ' selected' : ''}>${esc(item.branch)}</option>`).join('')}</select>
        </div>` : ''}
      </div>
      ${current==='home' ? '<div class="line-actions workspace-preferences">'+button('Enable Notifications','notification-settings','secondary','bell')+'</div>' : ''}
      ${installOffer&&!installed()&&!readDevice('accadio-install-dismissed',false) ? '<aside class="panel panel-body install-prompt"><strong>Install ACCADIO for quick access?</strong><div class="line-actions">'+button('Install App','install-app','primary')+button('Not Now','install-dismiss','ghost')+'</div></aside>':''}
      ${view()}
      ${current==='orders' && user.role==='admin' && context.manageableDrafts?.length ? '<section class="panel panel-body"><h2>Manage unfinished drafts</h2>'+context.manageableDrafts.map(d=>'<div>'+esc(d.customer||'Untitled booking')+'<details><summary>More</summary>'+button('Delete draft','remove-draft:'+esc(d.id),'danger')+'</details></div>').join('')+'</section>':''}
      ${canPack() && ['home','orders','branch'].includes(current) && context.drafts?.some(d=>current!=='branch'||['branch','shop'].includes(d.kind)) ? '<section class="panel"><div class="panel-head"><h2>My unfinished bookings</h2></div><div class="panel-body line-actions">'+context.drafts.filter(d=>current!=='branch'||['branch','shop'].includes(d.kind)).map(d=>button(esc(d.customer||'Untitled booking'),'resume-booking:'+esc(d.id))).join('')+'</div></section>':''}
    </main></div></div>`;
  if (saved) restoreView(saved);
  mountEzzu();
  ezzu.updateContext();
  observeWorkspace(preserve);
  const indicator = app.querySelector('.nav.active .nav-indicator');
  if (slide && indicator && previousNav != null && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const offset = previousNav - indicator.closest('.nav').getBoundingClientRect().top;
    if (offset) indicator.animate([{ transform:'translateY(' + offset + 'px)' }, { transform:'translateY(0)' }], motion.selection);
  }
  if(preserve && !matchMedia('(prefers-reduced-motion: reduce)').matches){
    for(const metric of app.querySelectorAll('.metric')){
      const value=metric.querySelector('strong'),label=metric.querySelector('h2').textContent;
      if(counts.has(label)&&counts.get(label)!==value.textContent)value.animate([{opacity:.55,transform:'translateY(4px)'},{opacity:1,transform:'none'}],motion.update);
    }
  }
  animateChangedRows();
}
function hero(kicker, title, description, action = '') {
  return `<section class="hero hero-${user.role}"><div><div class="hero-kicker">${icon(roleIcon[user.role])}${kicker}</div><h1>${title}</h1><p>${description}</p></div>${action}</section>`;
}
function metric(symbol, label, value, note, target) {
  const tag = target ? 'button' : 'div';
  return `<${tag} class="metric"${target ? ' type="button" data-click="' + target + '"' : ''}><div class="metric-top"><span class="metric-icon">${icon(symbol)}</span><h2>${label}</h2>${target?icon('chevron'):''}</div><strong>${value}</strong><small>${note}</small></${tag}>`;
}
function explicitTotals(rows) {
  return rows.reduce((sum, order) => sum + (order.money?.due ?? 0), 0);
}
function nextOrderPanel(orders) {
  const order=orders[0];
  if(!order)return '';
  const [team,task]=orderHandoff(order);
  return `<section class="queue-focus">
    <div class="focus-time">${icon('clock')}<div><small>Next due</small><strong>${esc(fmtTime(order.due_at))}</strong></div></div>
    <div class="focus-order"><strong>${esc(order.number)} · ${esc(order.due_at.startsWith(context.today)?'Today':fmtDate(order.due_at.slice(0,10)))}</strong>
    <span>${esc([team,task].filter(Boolean).join(' · ')||statusNames[order.status])}</span></div>
    ${button('Open Order','order:'+esc(order.id),'secondary','chevron')}
  </section>`;
}
function dailyCover(title,description='',action='') {
  return `<section class="daily-cover">
    <div class="cover-photo" aria-hidden="true"></div>
    <div class="cover-copy"><h1>${esc(title)}</h1>${description?'<p>'+esc(description)+'</p>':''}${action}</div>
  </section>`;
}
function home() {
  const orders = allOrders();
  const today = orders.filter(order => order.due_at.startsWith(context.today) && !['draft','cancelled'].includes(order.status));
  const active = today.filter(order => !['completed','delivered','returned'].includes(order.status));
  const preparing = active.filter(order => order.status === 'preparing');
  const byDue = (a,b) => a.due_at.localeCompare(b.due_at);
  const ready = orders.filter(order => !order.state.shopDispatch && order.status === 'ready').sort(byDue);
  const shopReady=orders.filter(o=>o.state.shopDispatch && (['preparing','ready'].includes(o.status) &&
    o.state.lines.some(line=>(line.preparedQuantity||0)>(line.transfer?.sent||0)) || o.status==='verified')).sort(byDue);
  const assigned = active.filter(order => ['assigned','picked_up','out','arrived'].includes(order.status));
  const due = orders.filter(order => ['completed','delivered'].includes(order.status) && order.money?.due);
  const studio = `<section class="panel fin-mini"><h2>Customer receivables</h2><strong>${money(explicitTotals(due))}</strong><span>${due.length} delivered order${due.length === 1 ? '' : 's'} with a balance due</span></section>`;
  const count = (symbol, label, rows, note, target) => metric(symbol, label, rows.length, note, target);
  const alertPanel = `<section class="panel"><div class="panel-head"><div><h2>Needs attention</h2><p>Open workflow alerts</p></div></div><div class="panel-body">${alertsList(visibleAlerts().slice(0, 4), false)}</div></section>`;
  if (user.role === 'rider') {
    const todo = orders.filter(order => ['assigned','picked_up','out','arrived','failed','return_pending'].includes(order.status));
    return shiftView() + nextOrderPanel(todo.slice().sort(byDue)) + `
      <div class="page-title"><h2>My active deliveries</h2></div>${riderCards(todo.sort((a,b)=>a.due_at.localeCompare(b.due_at)))}`;
  }
  if (user.role === 'production') {
    const rank=o=>o.status==='submitted'?0:o.status==='preparing'?1:2;
    const sheet=today.slice().sort((a,b)=>rank(a)-rank(b)||a.due_at.localeCompare(b.due_at));
    const queued = orders.filter(order => ['submitted','preparing','hold'].includes(order.status) &&
      !order.due_at.startsWith(context.today)).sort(byDue);
    return dailyCover('Today’s production sheet')+nextOrderPanel([...sheet,...queued].filter(o=>['submitted','preparing','hold'].includes(o.status)&&o.state.lines.some(l=>!l.ready||l.hold)).sort(byDue))+listPart('Due-time sheet',sheet,{production:true,extra:button('+ Add Ready Stock','stock-new','primary')})+
      (queued.length ? listPart('Open work from other dates',queued,{production:true}) : '');

  }
  if (user.role === 'packing') {
    const handovers = orders.filter(order => ['verified','assigned'].includes(order.status)).sort(byDue);
    const awaitingRider = handovers.filter(order => order.status === 'verified' && order.state.type === 'delivery');
    const dispatchPanel = '<section class="panel"><div class="panel-head"><h2>Awaiting rider dispatch</h2>'+icon('dispatch')+'</div><div class="panel-body">'+
      (awaitingRider.map(order => `<div class="dispatch-row"><div>${orderLink(order)}<small class="row-secondary">${esc(order.branch_name)} · ${esc(fmtStamp(order.due_at))}</small></div>
        ${button('Assign Rider','dispatch-order:'+esc(order.id),'secondary','truck')}</div>`).join('') || empty('All verified deliveries have a rider.'))+'</div></section>';
    const readyPanel = listPart('Ready to Pack', ready, { empty: 'No cake orders are ready to pack.', readyActions:true });
    return dailyCover('Packing desk', 'Book orders, check prepared cakes and coordinate dispatch.', button('New order','new','light','plus')) + nextOrderPanel([...ready,...awaitingRider].sort(byDue)) +
      `<div class="metrics">${count('board','Today’s orders',today,'All due orders','nav:orders')}
      ${count('cake','Ready to Pack',ready,'Prepared by Production','filter:ready:all')}
      ${count('truck','In delivery',assigned,'With an assigned rider','nav:dispatch')}
      ${count('check','Completed',today.filter(order => order.status === 'completed'),'Operationally closed','filter:completed')}</div>
      <div class="dashboard-grid"><div class="stack">${readyPanel}${shopReady.length?listPart('Shop Dispatch · ready to act',shopReady,{extra:button('Shop Dispatch','nav:branch','ghost')}):''}${listPart('Upcoming handovers', handovers.filter(order => order.status === 'assigned' || order.state.type !== 'delivery'), { extra: button('Open queue','nav:orders','ghost') })}</div><div class="stack">${dispatchPanel}${alertPanel}${studio}</div></div>`;
  }
  const weekday = new Intl.DateTimeFormat('en-IN', {weekday: 'short', timeZone: 'Asia/Kolkata'});
  const days = Array.from({length: 7}, (_, index) => {
    const date = new Date(context.today + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - 6 + index);
    const day = date.toISOString().slice(0,10);
    return {day, label: index === 6 ? 'Today' : weekday.format(date),
      value: orders.filter(order => order.due_at.startsWith(day) && !['draft','cancelled'].includes(order.status)).length};
  });
  const peak = Math.max(1, ...days.map(day => day.value));
  const statusColors = {
    submitted: '#557565', preparing: '#a36537', ready: '#8861a5', hold: '#ad7138',
    verified: '#4c8869', assigned: '#668b9c', picked_up: '#437780', out: '#3972aa',
    arrived: '#477d97', delivered: '#358851', completed: '#145837', failed: '#a15144',
    return_pending: '#ab7857', returned: '#8c6e67'
  };
  const groups = Object.groupBy(today, order => order.status);
  const statuses = Object.entries(statusNames).filter(([key]) => groups[key]).map(([key,label]) => ({
    label, color: statusColors[key], count: groups[key].length
  }));
  let offset = 0;
  const slices = statuses.map(({count,color}) => {
    const share = count / today.length * 100;
    const arc = `<circle cx="57" cy="57" r="44" fill="none" stroke="${color}" stroke-width="10" pathLength="100" stroke-dasharray="${share} ${100-share}" stroke-dashoffset="${-offset}"/>`;
    offset += share;
    return arc;
  }).join('');
  const legend = statuses.length ? '<ul>' + statuses.map(({label,color,count}) =>
    `<li><svg class="status-dot" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="${color}"/></svg>${label}<strong>${count}</strong></li>`
  ).join('') + '</ul>' : empty('No orders due today.');
  const priorities=orders.filter(o=>!['draft','delivered','completed','returned','cancelled'].includes(o.status)).sort((a,b)=>a.due_at.localeCompare(b.due_at));
  return dailyCover('Welcome, '+user.name.split(' ')[0])+
    `<div class="metrics">${count('board','Today’s orders',today,'Due today','nav:orders')}
    ${count('cake','In preparation',preparing,'In the kitchen','filter:preparing')}
    ${count('truck','In delivery',assigned,'Assigned to riders','nav:delivery')}
    ${metric('money','Payment due',money(explicitTotals(due)),'Delivered orders','nav:cash')}</div>
    ${nextOrderPanel(priorities)}
    <div class="operations-charts home-charts"><section class="panel panel-body"><h2>Order volume</h2><p>Orders by due date · last seven days</p>
    <svg class="volume-chart" viewBox="0 0 512 143" role="img" aria-label="${days.map(d=>d.day+' '+d.value+' orders').join(', ')}">
    <path d="M10 111 H502 M10 68 H502 M10 25 H502" fill="none" stroke="#dae5dc" stroke-dasharray="3 4"/>
    <defs><linearGradient id="order-volume" x2="0" y2="100%"><stop stop-color="#7fb589"/><stop offset="1" stop-color="#3e855e"/></linearGradient></defs>
    ${days.map(({label,value},i) => {
      const height = value / peak * 76, x = 23 + i * 72;
      const isToday = i === days.length - 1;
      return `<rect x="${x}" y="35" width="33" height="76" rx="6" fill="#eaf2ed"/><rect x="${x}" y="${111-height}" width="33" height="${height}" rx="6" fill="${isToday ? '#185a3b' : 'url(#order-volume)'}"/>
        <text class="day-total" x="${x+16.5}" y="${102-height}" text-anchor="middle">${value}</text>
        <text class="${isToday ? 'today-label' : ''}" x="${x+16.5}" y="134" text-anchor="middle">${label}</text>`;
    }).join('')}</svg></section>
    <section class="panel panel-body"><h2>Today’s status</h2><div class="status-summary">
    <svg class="donut" viewBox="0 0 114 114" aria-hidden="true"><circle cx="57" cy="57" r="44" fill="none" stroke="#d5e4d6" stroke-width="10"/>
      <g transform="rotate(-90 57 57)">${slices}</g><text class="ring-total" x="57" y="58" text-anchor="middle">${today.length}</text>
      <text class="ring-label" x="57" y="74" text-anchor="middle">Orders</text></svg>${legend}</div></section></div>`+
    listPart('Priorities',priorities,{extra:button('View all orders','nav:orders','ghost')});
}
function shopTotals(orders) {
  const transfers=orders.filter(o=>o.state.type==='branch');
  if(!transfers.length)return '';
  return '<section class="panel panel-body"><h2>Shop Dispatch totals</h2>'+[
    ['Sending shop','branch_id'],['Destination shop','booking_branch']
  ].map(([label,key])=>'<section class="details-section"><h3>'+label+'</h3>'+
    Object.entries(Object.groupBy(transfers,o=>o[key])).map(([id,rows])=>{
      const units={};
      for(const o of rows)for(const line of o.state.lines){
        const unit=line.unit||'cakes';
        units[unit]=(units[unit]||0)+(line.transfer?.sent||0);
      }
      const summary=Object.entries(units).map(([unit,count])=>count+' '+unit+' sent').join(' · ');
      const name=dispatchShops.find(shop=>shop[0]===id)?.[1]||(label==='Sending shop'?rows[0].branch_name:rows[0].booking_name);
      return '<details><summary>'+esc(name)+' · '+rows.length+' dispatch'+(rows.length===1?'':'es')+
        (summary?' · '+esc(summary):'')+'</summary><div class="line-actions">'+rows.map(orderLink).join('')+'</div></details>';
    }).join('')+'</section>').join('')+'</section>';
}
function orderTable(orders, options = {}) {
  if (!orders.length) return empty(options.empty ?? 'No orders match this view.');
  const prod = options.production;
  const shop=current==='branch';
  function branchOutstanding(order) {
    if(order.state.type!=='branch' || ['draft','cancelled'].includes(order.status))return '';
    const total=order.state.lines.reduce((n,line)=>n+line.quantity-
      (order.state.shopDispatch ? (line.transfer?.sent||0) : (line.transfer?.received||0)+(line.transfer?.closed||0)),0);
    const shortages=order.state.lines.reduce((n,line)=>n+(line.transfer?.short||0),0);
    return '<span class="row-secondary">'+total+' outstanding'+(shortages?' · '+shortages+' short':'')+'</span>';
  }
  return `<div class="table-scroll mobile-records order-records"><table><thead><tr><th>Order</th><th>${prod ? 'Items' : shop?'Destination shop':'Customer / brand'}</th><th>Due</th><th>Status</th><th>${prod ? 'Maker' : shop?'Sending shop':'Balance'}</th></tr></thead>
    <tbody>${orders.map(order => `<tr data-order-row="${esc(order.id)}"><td data-label="Order">${orderLink(order)}${invoiceLink(order)}<span class="row-secondary">${types[order.state.type]}</span>
    ${prod && !['draft','cancelled'].includes(order.status)?'<div class="line-actions document-actions" aria-label="Production Slip"><span>Production Slip</span>'+documentLinks(order,'production',true)+'</div>':''}</td>
    <td data-label="${prod ? 'Items' : shop?'Destination shop':'Customer / brand'}">${esc(prod ? order.state.lines.map(line => line.product ? line.quantity+' '+line.unit+' · '+line.product : line.flavour + ' · ' + line.weight + ' × ' + line.quantity).join(', ') : shop?order.booking_name:order.state.customer ?? order.state.recipient)}
    <span class="row-secondary">${esc(prod ? order.branch_name : order.brand_name)}</span></td><td data-label="Due">${fmtTime(order.due_at)}${order.due_at.startsWith(context.today) ? '' : '<span class="row-secondary">' + esc(order.due_at.slice(0,10)) + '</span>'}</td>
    <td data-label="Status">${status(order)}<span class="row-secondary">${esc(nextAction(order))}</span>${branchOutstanding(order)}
    ${options.readyActions ? button(order.state.type==='pickup'?'Verify for pickup':'Verify &amp; Dispatch','order:'+esc(order.id),'secondary') : ''}</td><td data-label="${prod ? 'Maker' : shop?'Sending shop':'Balance'}">${prod ? esc(order.state.lines.map(line => line.makerName || line.assigneeName).filter(Boolean).join(', ') || 'Unassigned') :
      shop ? esc(order.branch_name) : order.status === 'cancelled' ? '—' : `<span class="${order.money.due ? 'due-amount' : ''}">${money(order.money.due)}</span>${['delivered','completed'].includes(order.status) ? '<span class="row-secondary">' + (order.money.due ? 'Pending Payment' : 'Paid') + '</span>' : ''}`}</td></tr>`).join('')}</tbody></table></div>`;
}
function orderHandoff(order) {
  const {state,status} = order;
  if(state.shopDispatch){
    if(status==='verified')return ['Packing','Complete Dispatch',state.shopDispatchedAt];
    if(['preparing','ready'].includes(status) && state.lines.some(l=>(l.checkedQuantity||0)>(l.transfer?.sent||0)))return ['Packing','Dispatch items'];
    if(['preparing','ready'].includes(status) && state.lines.some(l=>(l.preparedQuantity||0)>(l.checkedQuantity||0)))return ['Packing','Check items'];
  }
  const packingTime=state.readyForPackingAt;
  const actions = {
    draft:['Packing','Submit to Production',order.created_at],
    submitted:['Production',state.lines.some(line=>line.productionStaffId)?'Start preparation':'Accept for Production',state.submittedAt],
    preparing:['Production',state.needsAck?'Acknowledge revision':'Record preparation for remaining cake lines',state.acceptedAt],
    hold:['Production','Review packing correction'],
    ready:['Packing',state.check?.packerId?'Verify packing':'Record packing checks',packingTime],
    verified:['Packing',state.type==='delivery'?'Assign Rider':state.type==='pickup'?'Confirm counter pickup':
      state.lines.some(line=>line.transfer?.short)?'Resolve shortage':
      state.lines.some(line=>(line.transfer?.sent||0)<line.quantity)?'Dispatch branch transfer':'Record receipt',state.check?.at],
    assigned:[order.rider_name || 'Delivery Rider','Accept pickup',state.dispatch?.assignedAt],
    picked_up:[order.rider_name || 'Delivery Rider','Start delivery',state.dispatch?.pickedUpAt],
    out:[order.rider_name || 'Delivery Rider','Mark arrived'],
    arrived:[order.rider_name || 'Delivery Rider','Record delivery outcome'],
    failed:['Packing','Review delivery exception',state.deliveryFailure?.at],
    return_pending:['Packing','Inspect returned goods'],
    delivered:['Packing','Mark Completed',state.delivery?.at]
  };
  return actions[status] || [];
}
function nextAction(order) {
  const [team,task,at]=orderHandoff(order);
  const minutes=at ? Math.max(0,Math.floor((Date.now()-Date.parse(at))/60000)) : null;
  return [team,task,Number.isFinite(minutes)?minutes+' min':''].filter(Boolean).join(' · ') || 'No pending handoff';
}

function alertsList(alerts, controls) {
  if (!alerts.length) return '<p class="row-secondary">No open alerts in this view.</p>';
  return `<div class="alert-list">${alerts.map(item => `<div class="alert-row" data-type="${item.type}">${icon(alertIcon[item.type])}<div><p>${esc(item.message)}</p>
    <button class="order-link" type="button" data-order="${esc(item.orderId)}">${esc(item.number)}</button></div>
    ${controls ? `<button class="icon-btn" type="button" data-click="ack:${esc(item.id)}" aria-label="Acknowledge ${esc(item.number)}" title="Acknowledge">${icon('check')}</button>` : ''}</div>`).join('')}</div>`;
}
function riderCards(orders) {
  if (!orders.length) return '<section class="panel">' + empty('You have no deliveries in this view.') + '</section>';
  return `<div class="rider-grid">${orders.map(order => `<section class="panel delivery-card">
    <div class="delivery-meta"><strong>${esc(order.number)}</strong>${status(order)}</div><h2>${esc(order.state.recipient)}</h2>
    <p class="row-secondary">${esc(nextAction(order))}</p>
    <p>${esc(order.state.address || 'Counter pickup')}${order.state.landmark ? ' · ' + esc(order.state.landmark) : ''}</p>
    <div class="delivery-meta"><span>Due ${fmtTime(order.due_at)}</span><strong>${money(order.money.due)} due</strong></div>
    ${invoiceLink(order)}${button('Open Order','order:' + esc(order.id),'primary','truck')}
    </section>`).join('')}</div>`;
}
function headings(title, description) {
  return `<div class="page-title"><h1>${title}</h1>${description ? '<p>' + description + '</p>' : ''}</div>`;
}
function tableFilters(production, report = false) {
  return `<form id="filter-form" class="filters">
    ${text('Search','q','type="search" placeholder="'+(production?'Order or cake':'Order, invoice, phone or rider')+'" value="' + esc(filters.q) + '"')}
    ${text(report ? 'From date' : 'Due date','day','type="date" value="' + esc(filters.day) + '"')}
    ${report ? text('To date','until','type="date" value="' + esc(filters.until) + '"') : ''}
    ${select('Status','state',[['','Any status'], ...Object.entries(current==='branch'?{...statusNames,...shopStages}:statusNames)],filters.state)}
    ${report || current==='branch' ? select(current==='branch'?'Destination shop':'Booking counter','counter',
      [['',current==='branch'?'All destination shops':'All booking locations'],...(current==='branch'?authorisedShops():uniqueBy(context.scopes,'branch_id').map(s=>[s.branch_id,s.branch]))],filters.counter):''}
    ${production ? text('Weight','weight','placeholder="e.g. 1 kg" value="' + esc(filters.weight) + '"') + text('Due by','time','type="time" value="' + esc(filters.time) + '"') : ''}
    ${!report && user.role==='admin'?check('Include archived orders','includeArchive',filters.includeArchive?'checked':''):''}
    <button class="btn primary" type="submit">Apply</button>${button('Clear', 'clear-filters', 'ghost')}
  </form>`;
}
function applyFilters(orders, range = false) {
  return orders.filter(order => {
    const state = order.state;
    return (!filters.state || order.status === filters.state)
      && (current!=='branch' || !filters.counter || order.booking_branch===filters.counter)
      && (!filters.day || (range ? order.due_at.slice(0, 10) >= filters.day : order.due_at.startsWith(filters.day)))
      && (!filters.until || order.due_at.slice(0, 10) <= filters.until)
      && (!filters.time || order.due_at.slice(11, 16) <= filters.time)
      && (!filters.weight || state.lines.some(line => line.weight.toLowerCase().includes(filters.weight.toLowerCase())))
      && matchesOrderSearch(order,filters.q);
  });
}
let analyticsCache=null, analyticsPending=null;
function analytics() {
  const day=86400000, end=Date.parse(filters.until || context.today);
  const start=filters.day?Date.parse(filters.day):end-((context.defaults?.reportDays ?? 7)-1)*day;
  const span=Math.round((end-start)/day)+1;
  const savedReports=user.role==='admin'?button('Saved reports','saved-reports'):'';
  const controls=tableFilters(false,true);
  if(!(span>0 && span<=366)) return controls+savedReports+empty('Choose a period between 1 and 366 days.');
  const metrics=metricsFor(user.role);
  const period=(from)=>Array.from({length:span},(_,i)=>new Date(from+i*day).toISOString().slice(0,10));
  const dates=period(start),prior=period(start-span*day);
  const key=[user.id,prior[0],dates.at(-1)].join(':');
  if(analyticsCache?.key!==key){
    if(analyticsPending!==key){
      analyticsPending=key;
      api('/api/report-orders?from='+prior[0]+'&until='+dates.at(-1)).then(data=>{
        if(analyticsPending===key) analyticsCache={key,data};
      }).catch(()=>{if(analyticsPending===key)analyticsCache={key,error:true};}).finally(()=>{
        if(analyticsPending===key){analyticsPending=null;if(current==='reports'&&user)render({preserve:true});}
      });
    }
    return controls+savedReports+empty('Loading analytics…');
  }
  if(analyticsCache.error)return controls+savedReports+empty('Analytics unavailable. Use Refresh to retry.');
  const criteria={brand:selectedBrand,branch:selectedBranch,counter:filters.counter||'',status:filters.state||'',q:filters.q||''};
  const rows=analyticsCache.data.filter(o=>matchesAnalytics(o,criteria));
  const params=new URLSearchParams({...criteria,from:dates[0],until:dates.at(-1)});
  const exports=['pdf','xlsx'].map(format=>'<a class="btn secondary" href="/api/analytics-export?'+esc(params.toString())+'&amp;format='+format+'">'+(format==='pdf'?'Export PDF':'Export Excel (.xlsx)')+'</a>').join(' ');
  const groups=Object.groupBy(rows,o=>o.due_at.slice(0,10));
  const values=(days,measure)=>days.map(d=>(groups[d]||[]).reduce((n,o)=>n+Number(measure(o)),0));
  const points=(v,max)=> (v.length===1?[v[0],v[0]]:v).map((n,i,a)=> (3+294*i/(a.length-1))+','+(54-48*n/max)).join(' ');
  const title=headings('Reports & Analytics','Current totals grouped by order due date · '+dates[0]+' to '+dates.at(-1));
  const actions='<div class="line-actions report-actions">'+exports+(user.role==='admin'?button('Save report file','save-report')+orderPdfLink(true):'')+savedReports+'</div>';
  if(![...dates,...prior].some(d=>groups[d]))return title+controls+actions+empty('No matching orders in either period.');
  const cards=metrics.map(([name,measure,currency])=>{
    const v=values(dates,measure),total=v.reduce((a,b)=>a+b,0);
    return '<section class="metric"><h2>'+name+'</h2><strong>'+(currency?money(total):total)+'</strong><svg class="spark" viewBox="0 0 300 60" aria-hidden="true"><polyline points="'+points(v,Math.max(1,...v))+'"/></svg></section>';
  }).join('');
  const a=values(dates,metrics[0][1]),b=values(prior,metrics[0][1]),max=Math.max(1,...a,...b);
  const selected=dates.flatMap(day=>groups[day]||[]);
  const breakdown=Object.entries(Object.groupBy(selected,o=>o.status)).map(([key,items])=>
    '<div class="status-line"><span class="status status-'+esc(key)+'">'+esc(statusNames[key])+'</span><strong>'+items.length+'</strong></div>').join('')||empty('No orders in the selected period.');
  return title+controls+actions+'<div class="metrics analytics">'+cards+'</div><div class="operations-charts"><section class="panel panel-body trend"><h2>'+metrics[0][0]+'</h2><p>Emerald · selected period &nbsp; Orange · '+prior[0]+' to '+prior.at(-1)+'</p><svg viewBox="0 0 300 60" role="img" aria-label="Daily counts: '+a.join(', ')+'; previous: '+b.join(', ')+'"><polyline class="comparison" points="'+points(b,max)+'"/><polyline points="'+points(a,max)+'"/></svg></section><section class="panel panel-body"><h2>Status breakdown</h2>'+breakdown+'</section></div>'+(user.role==='admin'?shopTotals(rows):'');
}
function exceptionView(orders) {
  const now = Date.now();
  const entries = [];
  const admin = user.role==='admin';
  const rider = user.role==='rider';
  for (const order of orders) {
    const {state,status} = order;
    const late = Date.parse(order.due_at)<now;
    const add = (issue,team,next,since)=>entries.push({order,issue,team,next,since});
    if (!rider && late && ['submitted','preparing','hold'].includes(status))
      add('Overdue preparation','Production','Review preparation',order.due_at);
    if (canPack() && status==='ready') {
      if(state.packingAcknowledged?.revision!==order.revision)
        add('Unacknowledged Packing handoff','Packing','Acknowledge handoff',state.readyForPackingAt);
      else add('Waiting for packing','Packing','Review packing checks',state.readyForPackingAt);
    }
    if ((canPack() || rider) && ['failed','return_pending'].includes(status))
      add('Delivery exception',order.rider_name || 'Delivery Rider',rider?'Review return options':'Review failed delivery',state.deliveryFailure?.at);
    if ((canPack() || rider) && late && ['assigned','picked_up','out','arrived'].includes(status))
      add('Delayed delivery',order.rider_name || 'Delivery Rider','Review delivery status',order.due_at);
    if (!rider && state.lines.some(line=>line.transfer?.short))
      add('Branch shortage','Packing','Review transfer quantities');
    if ((admin || rider) && order.money.cashHeld>0)
      add('Unsettled rider cash',order.rider_name || 'Delivery Rider',rider?'Report cash handover':'Review cash handover');
  }
  entries.sort((a,b)=>(Date.parse(a.since)||Infinity)-(Date.parse(b.since)||Infinity));
  return headings('Today’s Exceptions','Open issues across your current branch and brand, including earlier orders that still need attention.') +
    (entries.length ? `<section class="panel table-scroll"><table><thead><tr><th>Order</th><th>Exception</th><th>Waiting</th><th>Responsible</th><th>Next action</th></tr></thead>
      <tbody>${entries.map(({order,issue,team,next,since})=>{
        const hours = Math.floor(Math.max(0,now-Date.parse(since))/3600000);
        const age = hours>=24 ? Math.floor(hours/24)+'d '+(hours%24)+'h' : hours ? hours+'h' : 'Under 1h';
        return `<tr><td>${orderLink(order)}</td><td>${issue}</td><td>${since ? age : '—'}</td><td>${esc(team)}</td>
          <td>${button(next,'order:'+esc(order.id),'secondary')}</td></tr>`;
      }).join('')}</tbody></table></section>` : empty('No exceptions need attention in this view.'));
}
const operationalViews={
  late:['Late orders',o=>Date.parse(o.due_at)<Date.now()&&!['draft','delivered','completed','returned'].includes(o.status)],
  delivery:['Delivery exceptions',o=>['failed','return_pending'].includes(o.status)],
  payment:['Payments awaiting verification',o=>o.pending_payment],
  cash:['Rider cash handovers',o=>o.cash_handover],
  stock:['Stock reservations',o=>o.reserved],
  shortage:['Branch shortages',o=>o.shortage]
};
function controlTable(rows){
  if(!rows.length)return empty('No matching orders in your scope.');
  return '<div class="table-scroll mobile-records"><table><thead><tr><th>Order</th><th>Status / branch</th><th>Last saved</th><th>Next step</th></tr></thead><tbody>'+
    rows.map(o=>'<tr><td data-label="Order">'+button(esc(o.number),'control-order:'+esc(o.id),'ghost')+
      '</td><td data-label="Status / branch">'+status(o)+'<span class="row-secondary">'+esc(o.branch)+'</span>'+
      '</td><td data-label="Last saved">'+esc(eventLabels[o.last_event?.action]||o.last_event?.action?.replaceAll('_',' ')||'No event saved')+
      '<span class="row-secondary">'+esc(o.last_event?.at?fmtStamp(o.last_event.at):'—')+'</span>'+
      '</td><td data-label="Next step">'+esc(o.team)+'<span class="row-secondary">'+esc(o.action)+'</span></td></tr>').join('')+
    '</tbody></table></div>';
}
async function openControlOrder(id){
  const order=await api('/api/control/orders?'+new URLSearchParams({id}));
  const timeline=order.timeline.map(event=>'<li><strong>'+esc(eventLabels[event.action]||event.action.replaceAll('_',' '))+
    '</strong><br><small>'+esc(fmtStamp(event.at))+' · '+esc(event.actor)+'</small></li>').join('');
  openDialog(esc(order.number)+' · Order sync',
    '<section class="next-step">'+status(order)+rowBox('Next step',order.action,order.team)+
    rowBox('Last saved event',eventLabels[order.last_event?.action]||order.last_event?.action?.replaceAll('_',' ')||'No event saved',
      order.last_event?.at?fmtStamp(order.last_event.at):'')+'</section>'+
    '<section class="detail-grid">'+(order.packing_ack?rowBox('Packing acknowledged',fmtStamp(order.packing_ack)):'')+
    (order.rider_ack?rowBox('Rider acknowledged pickup',fmtStamp(order.rider_ack)):'')+'</section>'+
    '<section class="details-section"><h3>Recorded handoffs</h3><ul class="event-list">'+timeline+'</ul></section>','order');
}
async function openControlAudit(){
  const rows=await api('/api/control/audit');
  openDialog('Activity log',rows.length?'<ul class="event-list">'+rows.map(row=>'<li><strong>'+esc(row.action)+
    '</strong><br>'+esc(row.target)+'<br><small>'+esc(row.actor)+' · '+esc(fmtStamp(row.at))+'</small></li>').join('')+'</ul>':empty('No activity recorded.'));
}
function controllerIssues(){
  const health=controllerHealth;
  if(!health)return [];
  const issues=[];
  if(health.connection==='Check failed')issues.push({id:'connectivity-failed',label:'ACCADIO health check failed',owner:'Web Controller',route:'home',at:health.checkedAt});
  if(health.waiting)issues.push({id:'handoffs-waiting',label:health.waiting+' handoffs awaiting acknowledgment for over 15 min',owner:'Packing or Delivery Rider',route:'sync',at:health.checkedAt});
  if(health.notificationFailures)issues.push({id:'device-delivery-error',label:health.notificationDelivery,owner:'Web Controller',route:'home',at:health.notificationFailureAt});
  if(health.assistant!=='Not checked'&&health.assistant!=='Provider reached')
    issues.push({id:'provider:'+health.assistant,label:'Ezzu AI · '+health.assistant,owner:'Web Controller',route:'settings',at:health.providerCheckedAt||health.checkedAt});
  return issues;
}
async function loadControl(target,force=false){
  if(!controller())return;
  const account=user.id;
  lastControlRefresh=Date.now();
  try{
    if(['home','alerts'].includes(target) && (!controllerHealth||force)){
      const checked=await api('/api/control/health');
      if(user?.id!==account)return;
      if(controllerHealth?.providerCheckedAt&&checked.assistant==='Not checked'){
        checked.assistant=controllerHealth.assistant;
        checked.providerCheckedAt=controllerHealth.providerCheckedAt;
      }
      controllerHealth=checked;
      void deliverDeviceAlerts(controllerIssues(),account);
    }
    if(['sync','operations'].includes(target)){
      const rows=await api('/api/control/orders');
      if(user?.id!==account)return;
      controllerOrders=rows;
    }
    if(user?.id===account && current===target && !dialog.open)render({preserve:true});
  }catch(error){
    if(user?.id!==account || error.name==='AbortError')return;
    if(['home','alerts'].includes(target) && (!error.status || error.status>=500)){
      controllerHealth={connection:'Check failed',checkedAt:new Date().toISOString(),assistant:'Not checked'};
      if(current===target&&!dialog.open)render({preserve:true});
    }
    toast(error.message);
  }
}
function printingPanel(){
  const {paper=76,margin=3,usable=68}=context.printing||{};
  const sampleLinks=Object.entries(documentTitles).map(([kind,label])=>
    '<a class="btn secondary" target="_blank" rel="noopener" href="/print/test-page/'+kind+'">'+esc(label)+' preview / test print</a>').join('');
  return '<section class="panel panel-body"><form id="thermal-settings" class="form"><h2>Thermal Printing</h2>'+
    select('Paper width','paper',[[58,'58 mm'],[76,'76 mm'],[80,'80 mm']],paper)+
    text('Usable print width (mm)','usable','type="number" min="35" step=".1" required value="'+usable+'"')+
    text('Margin on each side (mm)','margin','type="number" min="2" max="8" step=".1" required value="'+margin+'"')+
    '<p class="feedback" hidden></p><button class="btn primary" type="submit">Save printing settings</button></form>'+
    '<div class="line-actions">'+sampleLinks+'</div></section>';
}
function controlSettings(){
  const saved=context.settings;
  return headings('App Settings','Manage the workspace appearance and app-wide defaults.')+
    '<form id="business-settings" class="panel form panel-body">'+
    '<h2>Business profile and printing</h2>'+
    text('Business name','name','required maxlength="100" value="'+esc(saved?.business_name||'ACCADIO')+'"')+
    text('Business address','address','maxlength="220" value="'+esc(saved?.address)+'"')+
    text('Business contact','contact','maxlength="100" value="'+esc(saved?.contact)+'"')+
    text('Opening hours','openingHours','maxlength="160" value="'+esc(saved?.opening_hours)+'"')+
    text('Payment details on new invoices','paymentDetails','maxlength="220" value="'+esc(saved?.payment_details)+'"')+
    '<input type="hidden" name="leadMinutes" value="'+esc(saved?.lead_minutes??0)+'"><input type="hidden" name="expiryDays" value="'+esc(saved?.expiry_days??0)+'">'+
    '<input type="hidden" name="width" value="'+esc(saved?.printer_width||'A4')+'">'+
    select('Default report and export period','reportDays',[['7','Last 7 days'],['14','Last 14 days'],['30','Last 30 days']],String(saved?.report_days??7))+
    settingsFeedback+'<button class="btn primary">Save settings</button><div class="line-actions">'+
      ''+
    '</div></form>'+
    '<form id="business-logo-form" class="panel form panel-body"><h2>Business logo</h2>'+
    text('PNG logo up to 256 KB','logo','type="file" accept="image/png" required')+settingsFeedback+'<button class="btn primary">Save logo</button></form>'+
    '<form class="panel form panel-body" id="control-defaults"><h2>Browser notification defaults</h2>'+
    select('Offer browser notifications','enabled',[['on','Enabled'],['off','Off']],context.deviceNotifications?'on':'off')+
    settingsFeedback+'<button class="btn primary">Save notification default</button></form>'+
    '<form class="panel form panel-body" id="location-defaults"><h2>Production deadline alerts</h2>'+
    '<input type="hidden" name="scope" value="'+esc(JSON.stringify([saved?.default_brand||'',saved?.default_location||'']))+'">'+
    select('Alert Production before order is due','deadline',[15,30,60,120].map(n=>[String(n),n+' minutes']),String(saved?.deadline_minutes??60))+
    settingsFeedback+'<button class="btn primary">Save deadline alert</button></form>'+
    '<form id="assistant-settings" class="panel form panel-body"><h2>AI Assistant</h2>'+
    text('Display name','displayName','required maxlength="40" value="'+esc(context.assistantName)+'"')+
    settingsFeedback+'<button class="btn primary">Save name</button>'+button('Integration status','ezzu-support')+'</form>'+printingPanel();
}
function controllerView(){
  if(current==='settings')return controlSettings();
  if(current==='access')return headings('Users & Access','Manage roles, branch and counter access, and password resets.')+
    '<div class="line-actions">'+button('Manage users','staff-access','primary')+button('Activity log','control-audit')+'</div>';
  if(current==='sync')return headings('Order Sync','Follow saved handoffs by order number.')+controlTable(controllerOrders);
  if(current==='operations')return headings('Operations Overview','Review orders that need attention. Admin handles payment verification.')+
    '<form id="control-operations" class="filters">'+select('Show','queue',Object.entries(operationalViews).map(([key,[title]])=>[key,title]),filters.queue||'late')+'</form>'+
    controlTable(controllerOrders.filter(operationalViews[filters.queue||'late'][1]));
  if(current==='view-as')return headings('View as Workspace','Preview a queue within your authorised branches. Your signed-in role stays Web Controller.')+
    '<form id="control-preview-form" class="panel panel-body form">'+select('Workspace','role',Object.entries(names).filter(([key])=>key!=='controller'))+
    '<div class="preview-rider" hidden>'+select('Rider','rider',[['','Choose a rider'],...context.staff.map(s=>[s.id,s.name])])+'</div>'+
    settingsFeedback+'<div class="line-actions"><button class="btn primary">View read-only queue</button>'+button('Activity log','control-audit')+'</div></form>';
  if(current==='bug-reports')return headings('Problem Reports','Review staff tickets, source pages, linked orders, and screenshots.')+button('View problem reports','bug-reports','primary');
  const issues=controllerIssues();
  const items=issues.length?issues.map(issue=>'<div class="dispatch-row"><div><strong>'+esc(issue.label)+'</strong><span class="row-secondary">'+
    esc(issue.owner)+' · '+esc(fmtStamp(issue.at))+'</span></div>'+button('Open '+destinationLabel(user.role,issue.route),'nav:'+issue.route)+'</div>').join(''):
    empty(controllerHealth?'No verified issue found in this check.':'Not checked.');
  if(current==='alerts')return headings('Alerts','Verified Control Centre issues.')+'<section class="panel panel-body">'+items+'</section>';
  const health=controllerHealth;
  return hero('Web Controller','Control Centre','Website health and saved order handoffs.',button('Check website health','control-health','light','refresh'))+
    '<section class="panel panel-body control-health"><h2>Website Health</h2><div class="detail-grid">'+
    rowBox('App connectivity',health?.connection||'Not checked')+rowBox('Order update delivery',health?.syncDelivery||'Not checked')+
    rowBox('Device notification delivery',health?.notificationDelivery||'Not checked')+rowBox('Ezzu AI',health?.assistant||'Not checked',health?.providerCheckedAt?fmtStamp(health.providerCheckedAt):'')+
    rowBox('Last website check',health?.checkedAt?fmtStamp(health.checkedAt):'Not checked')+'</div>'+
    button('Test Ezzu connection','control-ezzu')+'</section><section class="panel panel-body"><h2>Needs attention</h2>'+items+'</section>';
}

function orderPdfLink(owner=false) {
  const params=new URLSearchParams({day:filters.day||context.today,brand:selectedBrand||'',branch:selectedBranch||'',counter:filters.counter||'',
    ...(!owner&&{status:filters.state||'',q:filters.q||'',time:filters.time||'',weight:filters.weight||''})});
  return '<a class="btn secondary" href="/api/'+(owner?'daily-owner':'todays-orders')+'.pdf?'+esc(params.toString())+'">'+
    (owner?'Download Daily Owner PDF':'Download Today’s Orders PDF')+'</a>';
}
function view() {
  if(controller())return controllerView();
  const orders = allOrders();
  const prod = user.role === 'production';
  if (current === 'stock') return stockView();
  if (current === 'home') return home();
  if (current === 'exceptions') return exceptionView(orders);
  if (current === 'orders' || current === 'branch' || current === 'dispatch') {
    const rows = current === 'branch' ? orders.filter(order => order.state.type === 'branch') :
      current === 'dispatch' ? orders.filter(order => order.state.type === 'delivery' && ['verified','assigned','picked_up','out','arrived','delivered','completed','failed','return_pending','returned'].includes(order.status)) : orders;
    const title = current === 'branch' ? 'Shop Dispatch' : current === 'dispatch' ? 'Dispatch' : menu[user.role][1][2];
    const visible=applyFilters(rows.filter(o=>!o.state.archive || filters.includeArchive || filters.q));
    return headings(title,current==='branch'?'Track goods sent between shops.':prod?'Review cake lines, batches and maker assignments.':'Find customer orders by date, status or booking details.') +
      (current==='branch'&&canPack()?button('+ New Shop Dispatch','new-branch','primary'):'')+
      listPart(current==='branch'?'Dispatch records':'Order records',visible,{production:prod,filters:tableFilters(prod),extra:current==='orders'?orderPdfLink():''})+
      (current==='branch'&&user.role==='admin'?shopTotals(visible):'');
  }
  if (current === 'delivery') {
    if (user.role === 'rider') return headings('My Deliveries', 'Only your assigned deliveries appear here.') + riderCards(orders);
    return headings('Delivery', 'Review assignments and delivery progress.') +
      listPart('Delivery orders', orders.filter(order => order.state.type === 'delivery'));
  }
  if (current === 'cash') {
    const cashOrders = orders.filter(order => order.money.cashCollected || order.money.pendingSettlement || order.money.pending ||
      ['delivered','completed'].includes(order.status) && order.money.due);
    const mine = user.role === 'rider';
    return (user.role==='admin'?fundsPanel():'') + headings(mine ? 'Cash Settlements' : 'Receivables & Cash', 'Verified receipts reduce customer balances. Verified handovers reduce rider cash held.') +
      `<div class="metrics">${metric('money','Customer due',money(explicitTotals(cashOrders)),'Open balances in this view')}
      ${metric('truck','Rider cash held',money(cashOrders.reduce((sum,order) => sum + order.money.cashHeld,0)),'Verified cash still held')}
      ${metric('clock','Pending handovers',money(cashOrders.reduce((sum,order) => sum + order.money.pendingSettlement,0)),'Awaiting independent verification')}
      ${metric('board','Pending receipts',money(cashOrders.reduce((sum,order) => sum + order.money.pending,0)),'Customer payments reported')}</div>` +
      (mine ? riderCards(cashOrders) : listPart('Orders with balances or settlement activity', cashOrders));
  }
  if (current === 'reports') return analytics();
  if (current === 'alerts') return headings('Alerts','Open reminders and production handovers in this workspace.') +
    `<section class="panel"><div class="panel-head"><h2>Open alerts</h2>${canPack() ? button(sound ? 'Ready sound enabled' : 'Enable ready sound','sound','secondary','bell') : ''}</div><div class="panel-body">${alertsList(visibleAlerts(),true)}</div></section>`;
  if (current === 'tv' && user.role === 'admin') return tvSettings();
  if(current==='shift')return shiftView();
  if(current==='invoices')return invoiceView();
  return businessSettings();
}
async function openReports(){
  const rows=await api('/api/saved-reports');
  openDialog('Saved reports',rows.length?rows.map(r=>'<section class="panel panel-body"><h3>'+esc(r.label)+'</h3><a class="btn secondary" href="/api/saved-reports/'+esc(r.id)+'">Download '+esc(r.format.toUpperCase())+'</a><details><summary>More</summary>'+button('Delete report file','remove-report:'+esc(r.id),'danger')+'</details></section>').join(''):empty('No saved report files.'));
}
function removalForm(kind,id,label,version=0){
  const title=kind==='report'?'Delete report file':'Delete draft';
  openDialog(title,'<form class="form" id="record-removal" data-request="'+crypto.randomUUID()+'" data-kind="'+kind+'" data-version="'+version+'" data-id="'+esc(id)+'"><strong>'+esc(label)+'</strong><p>'+
    (kind==='report'?'Deletes this saved copy. Source orders and payments stay available.':'Permanently removes this unprocessed draft and logs the deletion.')+'</p>'+
    text('Type the record name to confirm','confirm','required autocomplete="off"')+area('Reason','reason','required maxlength="250"')+settingsFeedback+'<button class="btn danger">'+title+'</button></form>');
}
function directoryForm(kind,scope) {
  return '<form class="directory-form filters" data-kind="'+kind+'" data-id="'+esc(scope[kind+'_id'])+'">'+
    text(kind==='brand'?'Brand':scope.location_kind==='counter'?'Booking counter':'Branch','name','required maxlength="100" value="'+esc(scope[kind])+'"')+
    (kind==='branch'?text('Branch address','address','maxlength="220" value="'+esc(scope.branch_address)+'"')+
      text('Branch contact','contact','maxlength="100" value="'+esc(scope.branch_contact)+'"')+
      text('Branch opening hours','openingHours','maxlength="160" value="'+esc(scope.branch_hours)+'"'):'')+
    '<button class="btn secondary">Save</button><p class="feedback" hidden></p></form>';
}
function businessSettings(){
  const saved=context.settings;
  const scopeOptions=context.scopes.map(s=>[JSON.stringify([s.brand_id,s.branch_id]),s.brand+' · '+s.branch]);
  const missing=[!saved?.business_name && 'business name',!saved?.contact && 'contact details',!saved?.opening_hours && 'opening hours',!context.scopes.length && 'authorised location'].filter(Boolean);
  return headings('Business Settings','')+
    '<nav class="line-actions settings-index" aria-label="Settings sections">'+
    [['settings-profile','Business profile'],['settings-access','Users & Roles'],['settings-locations','Brands, branches & counters'],['settings-print','Printing'],['location-defaults','Notifications'],['settings-delivery','Delivery'],['assistant-settings','AI Assistant']]
      .map(([id,label])=>'<a class="btn secondary" href="#'+id+'">'+esc(label)+'</a>').join('')+'</nav>'+
    (missing.length?'<p>Setup remaining · '+missing.join(', ')+'</p>':'')+
    '<section id="settings-access" class="panel panel-body"><h2>Users &amp; Roles</h2><div class="line-actions">'+
    button('Admin Account','owner-account')+button('Staff &amp; Access','staff-access')+'</div></section>'+
    '<form id="business-settings" class="panel form panel-body"><h2 id="settings-profile">Business Profile</h2>'+
    text('Business name','name','required maxlength="100" value="'+esc(saved?.business_name||'')+'"')+
    text('Business address','address','maxlength="220" value="'+esc(saved?.address)+'"')+
    text('Business contact','contact','maxlength="100" value="'+esc(saved?.contact)+'"')+
    text('Opening hours','openingHours','maxlength="160" value="'+esc(saved?.opening_hours)+'"')+
    '<p>Currency INR · Timezone Asia/Kolkata</p><h2>Orders &amp; Stock</h2>'+
    text('Default order lead time in minutes','leadMinutes','type="number" min="0" max="10080" value="'+(saved?.lead_minutes ?? 0)+'"')+
    text('Default stock expiry in days','expiryDays','type="number" min="0" max="90" value="'+(saved?.expiry_days ?? 0)+'"')+
    '<h2>Reports &amp; Notifications</h2>'+
    select('Default analytics period','reportDays',[[7,'Last 7 days'],[14,'Last 14 days'],[30,'Last 30 days']],saved?.report_days ?? 7)+
    '<h2 id="settings-print">Payments, Invoices &amp; Printing</h2>'+
    text('Payment details for new invoices','paymentDetails','maxlength="220" value="'+esc(saved?.payment_details)+'"')+
    '<input type="hidden" name="width" value="'+esc(saved?.printer_width||'A4')+'">'+
    '<p class="feedback" hidden></p><button class="btn primary">Save settings</button></form>'+
    '<form id="business-logo-form" class="panel form panel-body"><h2>Business Logo</h2>'+
    brand()+select('Logo applies to','shop',[['','Default business logo'],...authorisedShops()])+
    text('PNG logo up to 256 KB','logo','type="file" accept="image/png" required')+
    '<p class="feedback" hidden></p><button class="btn primary">Save logo</button></form>'+
    printingPanel()+
    '<section id="settings-locations" class="panel panel-body"><h2>Brands, Branches &amp; Counters</h2><form class="form" id="create-location" data-request="'+crypto.randomUUID()+'">'+
    select('Add','kind',[['brand','Brand'],['branch','Branch'],['counter','Booking counter']])+select('Existing brand and location','anchor',scopeOptions,'',true)+
    text('Name','name','required maxlength="100"')+settingsFeedback+'<button class="btn primary">Add to directory</button></form></section>'+
    '<form class="panel form panel-body" id="location-defaults"><h2>Booking &amp; alert defaults</h2>'+
    select('Default booking location','scope',[['','First authorised location'],...scopeOptions],JSON.stringify([saved?.default_brand,saved?.default_location]))+
    select('Alert Production before an order is due','deadline',[15,30,60,120].map(n=>[String(n),n+' minutes']),String(saved?.deadline_minutes??60))+
    settingsFeedback+'<button class="btn primary">Save defaults</button></form>'+
    '<details class="panel panel-body"><summary>Edit brands, branches and counters</summary>'+['brand','branch'].map(k=>uniqueBy(context.scopes,k+'_id').map(v=>directoryForm(k,v)).join('')).join('')+'</details>'+
    '<section id="settings-delivery" class="panel panel-body"><h2>Delivery</h2>'+button('Rider Phones &amp; Vehicles','nav:shift')+'</section>'+
    '<form id="assistant-settings" class="panel form panel-body"><h2>AI Assistant</h2>'+
    text('Display Name','displayName','required maxlength="40" value="'+esc(context.assistantName||'Ezzu AI')+'"')+
    '<div class="line-actions"><button class="btn primary">Save display name</button><button class="btn secondary" name="restore" formnovalidate>Restore default</button></div>'+settingsFeedback+'</form>'+
    button('Assistant Sources &amp; Feedback','ezzu-support');
}
const settingsFeedback = '<p class="feedback" role="alert" hidden></p>';
async function showEzzuSupport() {
  const data=await api('/api/ezzu/support');
  const onDate='type="date"';
  const setup='<form class="form ezzu-source-form" data-action="configure"><h3>Official public links</h3>'+
    text('Official website origin or page path','website','type="url" maxlength="1500" value="'+esc(data.official.website)+'"')+
    text('Verified Instagram profile URL','instagram','type="url" maxlength="1500" value="'+esc(data.official.instagram)+'"')+
    '<p>Verify the website and profile for this workspace before saving. Instagram is curated by staff.</p>'+
    settingsFeedback+'<button class="btn primary" type="submit">Save public links</button></form>';
  const add='<form class="form ezzu-source-form" data-action="approve"><h3>Approve a public page or post</h3>'+
    select('Source','kind',[['website','Official website'],['instagram','Instagram']],'website',true)+
    select('Topic','topic',Object.entries(data.topics),'',true)+
    text('Original public URL','url','type="url" required maxlength="1500"')+
    text('Title','title','required maxlength="90"')+area('Approved public excerpt or caption','excerpt','required maxlength="800" rows="3"')+
    text('Publication date','published',onDate+' required value="'+esc(context.today)+'"')+
    text('Expiry date (required for promotions)','expires',onDate)+
    check('For an Instagram post, I verified it belongs to the configured profile','verified')+
    settingsFeedback+'<button class="btn primary" type="submit">Approve source</button></form>';
  const articles=data.sources.map(row=>'<form class="ezzu-source-form line-actions details-section" data-action="remove" data-id="'+esc(row.id)+'">'+
    '<a target="_blank" rel="noopener noreferrer" href="'+esc(row.url)+'">'+esc(row.title)+'</a>'+
    '<span>'+esc(row.published_on)+(row.expires_on?' · Expires '+esc(row.expires_on):'')+'</span>'+
    '<button type="submit" class="btn secondary">Remove source</button>'+settingsFeedback+'</form>').join('');
  const rows=data.recurring.map(row=>'<tr><td>'+esc(row.label)+'</td><td>'+esc(names[row.role])+'</td><td>'+esc(row.total)+'</td><td>'+
    esc(row.helpful||0)+'</td><td>'+esc(row.unresolved||0)+'</td></tr>').join('');
  const setupHint=data.provider.keyName?
    'In Sites → Environment variables, set <code>EZZU_PROVIDER</code> to <code>'+esc(data.provider.id)+'</code> and add <code>'+esc(data.provider.keyName)+'</code> as a secret. Use <code>'+esc(data.provider.modelKey)+'</code> to select a model. Deploy after saving.' :
    'Set <code>EZZU_PROVIDER</code> to <code>gemini</code>, <code>openai</code>, or <code>groq</code> and deploy.';
  const provider='<section class="details-section"><h3>Live chat provider</h3><p>'+
    esc(data.provider.name)+' · '+esc(data.provider.model||'')+'</p><p>'+
    (data.provider.configured?'Credentials configured. Test the connection to verify access.':esc(ezzuReplyStatus({mode:'unavailable',providerDiagnostic:data.provider.diagnostic})))+'</p>'+
    '<p>'+setupHint+'</p><form id="ezzu-provider-test" class="form"><button class="btn secondary" type="submit">Test connection</button><p role="status" id="ezzu-provider-result"></p>'+settingsFeedback+'</form></section>';
  if(controller())return openDialog('Integration status',provider);
  openDialog('Assistant Sources & Feedback',provider+setup+add+'<section><h3>Approved sources</h3>'+
    (articles||empty('No sources approved.'))+'</section><section><h3>Recurring questions · Last 30 days</h3>'+
    '<p>Counts use question categories. Staff messages and private record details are excluded.</p>'+
    (rows?'<div class="table-scroll"><table><thead><tr><th>Question topic</th><th>Workspace</th><th>Asked</th><th>Helpful</th><th>Still Need Help</th></tr></thead><tbody>'+
      rows+'</tbody></table></div>':empty('No assistant activity in this workspace.'))+'</section>');
}
function profileFields(profile={}) {
  return text('Name','name','required maxlength="100" value="'+esc(profile.name)+'"')+
    text('Contact number or details','contact','maxlength="60" value="'+esc(profile.contact)+'"')+
    text('Email','email','type="email" maxlength="254" value="'+esc(profile.email)+'"');
}
const currentPasswordField = () => text('Current password','currentPassword','required type="password" autocomplete="current-password" maxlength="160"');
const newPasswordFields = () => text('New password','newPassword','required type="password" autocomplete="new-password" minlength="12" maxlength="160"')+
  text('Confirm new password','confirmPassword','required type="password" autocomplete="new-password" minlength="12" maxlength="160"');
function passwordForm(resetToken) {
  const content = '<form id="'+(resetToken?'password-link-form':'password-change-form')+'" class="form">'+
    (resetToken?'':currentPasswordField())+newPasswordFields()+settingsFeedback+'<button class="btn primary" type="submit">Save password</button></form>';
  if (resetToken) {
    app.innerHTML = '<main class="login-content"><section class="login-card panel"><h1>Set password</h1>'+content+'</section></main>';
    app.querySelector('form').dataset.token=resetToken;
  } else openDialog('Change Password',content);
}
async function ownerAccount() {
  const profile=await api('/api/account/owner');
  openDialog('Admin Account','<form id="owner-profile-form" class="form">'+profileFields(profile)+
    settingsFeedback+'<div class="line-actions"><button class="btn primary" type="submit">Save profile</button>'+
    button('Change Password','change-password')+'</div></form>');
}
let staffAccounts = [];
async function showStaffAccess() {
  staffAccounts = await api('/api/staff-access');
  openDialog('Staff &amp; Access',button('Invite staff','staff-invite','primary','plus')+
    (staffAccounts.length ? '<div class="table-scroll"><table><thead><tr><th>Staff</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>'+
    staffAccounts.map(account=>'<tr><td>'+esc(account.name)+'<span class="row-secondary">'+esc(account.username)+'</span></td><td>'+names[account.role]+
      '</td><td>'+(account.active?'Active':'Inactive')+'</td><td><div class="line-actions">'+button('Edit staff','staff-edit:'+esc(account.id))+
      (account.active?button('Password reset','staff-reset:'+esc(account.id),'ghost'):'')+'</div></td></tr>').join('')+'</tbody></table></div>' :
      empty('No staff accounts in your scope.')));
}
function staffForm(action,id) {
  const account = staffAccounts.find(item=>item.id===id);
  if (action!=='invite' && !account) return;
  const reset=action==='reset';
  const roles=['admin','production','packing','rider'].map(role=>[role,names[role]]);
  if(action==='invite'&&context.controllerInvitation)roles.push(['controller',names.controller]);
  const scopeFields=context.scopes.map(scope=>{
    const pair = [scope.brand_id,scope.branch_id];
    const checked = account?.scopes.some(([brand,branch])=>brand===pair[0]&&branch===pair[1]);
    return check(esc(scope.brand+' · '+scope.branch),'scopes','value="'+esc(JSON.stringify(pair))+'"'+(checked?' checked':''));
  }).join('');
  const form = reset ? '<p>Create a one-time reset link for '+esc(account.name)+'. Share it privately with that person.</p>' :
    (action==='invite'? text('Username','username','required minlength="3" maxlength="80" autocomplete="off"'):'<p>Username '+esc(account.username)+'</p>')+
    profileFields(account)+select('Role','role',roles,account?.role??'packing')+
    '<fieldset data-field="scopes"><legend>Authorised brands and branches</legend>'+scopeFields+'</fieldset>'+
    (account?check('Active account','active',account.active?'checked':''):'');
  const label=reset?'Create reset link':account?'Save staff':'Create invitation link';
  openDialog(reset?'Password reset':account?'Edit staff':'Invite staff','<form id="staff-access-form" class="form" data-action="'+action+
    '" data-id="'+esc(id)+'" data-version="'+esc(account?.account_version)+'">'+form+currentPasswordField()+settingsFeedback+
    '<div class="line-actions"><button type="submit" class="btn primary">'+label+'</button>'+button('Back to Staff &amp; Access','staff-access','ghost')+'</div></form>');
}
function openDialog(title, contents, layout = '') {
  const chatFocus = document.activeElement?.closest('#ezzu-widget') ? document.activeElement : null;
  if (dialog.contains(document.querySelector('#ezzu-widget'))) ezzu.mount(document.body,false);
  dialog.classList.remove('invoice-drawer');
  dialog.classList.toggle('order-drawer',layout==='order');
  delete dialog.dataset.returnOrder;
  dialog.innerHTML = `<header class="dialog-head"><h2 id="dialog-title">${title}</h2><div class="line-actions"><button class="icon-btn" type="button" aria-label="Close dialog" data-click="close">${icon('close')}</button></div></header><div class="dialog-content">${contents}</div>`;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop=0;
  mountEzzu();
  ezzu.updateContext();
  observeWorkspace(preserve);
  chatFocus?.focus({preventScroll:true});
}
function problemForm(orderId='', description='', orderNumber='', sourceScreen=current, fromEzzu=false) {
  const orders=context.orders.map(order=>[order.id,order.number]);
  const linkedNumber=detailOrder?.id===orderId ? detailOrder.number : orderNumber;
  if(orderId && linkedNumber && !orders.some(([id])=>id===orderId)) orders.unshift([orderId,linkedNumber]);
  openDialog('Report a Problem','<form id="problem-form" class="form" data-request="'+crypto.randomUUID()+'" data-screen="'+esc(sourceScreen)+'">'+
    area('What went wrong?','description','required maxlength="1200"')+
    select('Link an order (optional)','orderId',[['','No order'],...orders],orderId)+
    text('Screenshot (optional, up to 1 MB)','screenshot','type="file" accept="image/png,image/jpeg,image/webp"')+
    settingsFeedback+'<div class="line-actions"><button class="btn primary" type="submit">Submit report</button>'+
    button('My reports','my-bug-reports','ghost')+'</div></form>');
  const form=dialog.querySelector('#problem-form');
  form.elements.description.value=description;
  if(fromEzzu) form.dataset.ezzu='true';
}
function reviewEzzuBranch(settings) {
  if(user.role!=='admin' || !settings) return;
  nav('settings');
  const form=app.querySelector('.directory-form[data-kind="branch"][data-id="'+CSS.escape(settings.id)+'"]');
  if(!form) return toast('Open Business Settings and confirm your branch access.');
  form.closest('details').open=true;
  const hours=form.elements.openingHours;
  if(hours.value!==settings.current) return toast('Branch hours changed. Review the current values or ask Ezzu again.');
  form.dataset.expectedHours=settings.current;
  form.dataset.editing='true';
  if(settings.proposed!==null) hours.value=settings.proposed;
  hours.focus();
  toast(settings.proposed===null?'Review the existing schedule, enter the proposed closing time and select Save.':'Review the proposed hours, then select Save.');
}
async function useEzzuAction(route,result,page) {
  const [action,value]=route.split(':');
  try {
    if(action==='report') return problemForm(result.orderId,result.draft,result.orderNumber,page.key,true);
    if(action==='ticket') return await showBugReports(false,value);
    if(action==='invoice') return await openInvoice(value);
    if(action==='stock-reserve' && canPack()) {
      if(dialog.open) dialog.close();
      nav('stock');
      await loadStock();
      const choices=app.querySelectorAll('button[data-click^="reserve-lot:"]');
      if(choices.length===1) choices[0].focus();
      else toast('Choose an eligible batch and select Reserve for Order.');
      return;
    }
    if(action==='invoice-pdf') {
      const file=document.createElement('a');
      file.href='/api/invoices/'+encodeURIComponent(value)+'.pdf';
      file.download='';
      file.click();
      return;
    }
    if(action==='dispatch') {
      const order=await api('/api/orders/'+encodeURIComponent(value));
      showOrder(order);
      if(canPack() && order.status==='verified' && order.state.type==='delivery') actionForm('assign','');
      return;
    }
    if(action==='control-order' && controller()) return await openControlOrder(value);
    if(action==='order') {
      await openOrder(value);
      if (!result.focus) return;
      if(result.focus==='Payments & settlement') { dialog.querySelector('#order-payments')?.scrollIntoView(); return; }
      const control=Array.from(dialog.querySelectorAll('button[data-click]')).find(button=>button.textContent.trim()===result.focus);
      if (control) {
        const group=control.closest('details');
        if (group) group.open=true;
        control.focus();
      }
      return;
    }
    if(dialog.open) dialog.close();
    if(action==='branch-review') return reviewEzzuBranch(result.settings);
    if(action==='nav') return nav(value);
    if(action==='new' && canPack()) return newForm();
    if(action==='staff-access' && user.role==='admin') return await showStaffAccess();
    if(action==='my-account') openDialog('My Account',rowBox('Signed in as',user.name,names[user.role])+button('Change Password','change-password','primary'));
  } catch(error) { if(error.name!=='AbortError') toast(error.message); }
}
async function showBugReports(manage=false,ticket='') {
  const reports=await api('/api/bug-reports'+(manage?'':'?mine=1'));
  const rows=ticket?reports.filter(row=>row.id===ticket):reports;
  openDialog(manage?'Bug Reports':'My reports',button('Report a Problem','report-problem','primary')+
    (rows.length ? rows.map(row=>`<section class="details-section"><h3>Ticket ${esc(row.id.slice(0,8).toUpperCase())} · ${esc(row.status)}</h3>
      <p>${esc(row.description)}</p><small>${esc(row.reporter_name)} · ${names[row.workspace]} · ${esc(destinationLabel(row.workspace,row.screen) || row.screen)} · ${fmtStamp(row.created_at)} IST</small>
      <div class="line-actions">${row.order_number ? (manage ? (controller()?button(esc(row.order_number),'control-order:'+esc(row.order_id),'ghost'):orderLink({id:row.order_id,number:row.order_number})) : '<span>'+esc(row.order_number)+'</span>') : ''}
      ${row.attachment ? '<a class="btn secondary" href="/api/bug-reports/'+encodeURIComponent(row.id)+'/screenshot">Download screenshot</a>' : ''}</div>
      ${manage ? '<form class="bug-status-form line-actions" data-id="'+esc(row.id)+'">'+select('Status','status',['New','In Progress','Resolved'].map(s=>[s,s]),row.status)+
      '<button class="btn secondary" type="submit">Save status</button>'+settingsFeedback+'</form>' : ''}
      </section>`).join('') : empty('No reports to show.')));
}
function rowBox(title, value, sub = '') {
  return '<div class="info-block"><span>' + title + '</span><strong>' + esc(value || '—') + '</strong>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>';
}
function getStaff(order, role) {
  return uniqueBy(context.staff.filter(item => item.role === role && item.brand_id === order.brand_id && item.branch_id === order.branch_id &&
    (role==='production' || context.staff.some(other => other.id === item.id && other.brand_id === order.brand_id && other.branch_id === order.booking_branch))), 'id');
}
function actionButton(label, action, id = '', style = 'secondary') {
  return button(label, 'action:' + action + ':' + esc(id), style);
}
function shopLineActions(order,line) {
  const ready=line.preparedQuantity||0, checked=line.checkedQuantity||0, sent=line.transfer?.sent||0;
  const stage=order.status==='cancelled'?'Cancelled':order.status==='completed'?'Completed':sent===line.quantity?'Dispatched':
    sent?'Partly dispatched':ready>sent?'Ready for Packing':line.preparationStartedAt?'Preparing':
    order.status==='draft'?'Created':'Sent to Production';
  const controls=['<span class="row-secondary"><strong>'+stage+'</strong> · Requested '+line.quantity+
    ' · Ready '+ready+' · Dispatched '+sent+' · Remaining '+(line.quantity-sent)+'</span>'];
  if(user.role==='production' && ['submitted','preparing'].includes(order.status) && !order.state.needsAck && ready<line.quantity)
    controls.push(actionButton(line.preparationStartedAt?'Record preparation':'Start preparation',
      line.preparationStartedAt?'line_ready':'accept',line.id,'primary'));
  if(canPack() && ['preparing','ready'].includes(order.status)){
    if(ready>checked)controls.push(actionButton('Check items','shop_check',line.id,'primary'));
    if(checked>sent)controls.push(actionButton('Dispatch items','branch_send',line.id,'primary'));
  }
  return controls.join('');
}
function lineActions(order, line, promotedLine) {
  if(order.state.shopDispatch)return shopLineActions(order,line);
  const canMake = ['admin','production'].includes(user.role);
  const actions = [];
  const occasional = [];
  const routedBranch=Boolean(line.productionStaffId);
  if(order.state.type==='branch'){
    const t=line.transfer||{sent:0,received:0,short:0};
    const outstanding=line.quantity-t.received-(t.closed||0);
    const stage=order.status==='cancelled'?'Cancelled':!outstanding?(t.closed?'Shortage resolved':'Received'):
      t.sent?'Dispatched':line.ready?'Ready':line.preparationStartedAt||!routedBranch&&order.status==='preparing'?'Preparing':
      order.status==='draft'?'Draft':'Submitted';
    actions.push('<span class="row-secondary"><strong>'+stage+'</strong> · '+line.quantity+' requested · '+t.sent+' dispatched · '+t.received+' received · '+outstanding+' outstanding'+
      (t.short?' · '+t.short+' short':'')+(t.closed?' · '+t.closed+' shortage closed':'')+'</span>');
    if(canPack() && order.status==='verified'){
      if(t.sent<line.quantity)actions.push(actionButton('Dispatch items','branch_send',line.id));
      if(t.sent>t.received+t.short+(t.closed||0))actions.push(actionButton('Record receipt','branch_receive',line.id));
      if(t.short)actions.push(actionButton('Resolve shortage','branch_resolve',line.id));
    }
  }
  if(routedBranch && user.role==='production' && ['submitted','preparing'].includes(order.status) && !line.preparationStartedAt && !line.ready)
    actions.push(actionButton('Start preparation','accept',line.id,'primary'));
  if (canMake && order.status === 'preparing' && !order.state.needsAck && !line.ready) {
    if(!routedBranch) actions.push(actionButton(line.assigneeId ? 'Change maker' : 'Assign maker','assign_maker', line.id));
    if (line.assigneeId && (!routedBranch||line.preparationStartedAt) && user.role === 'production' && line.id!==promotedLine) actions.push(actionButton('Record preparation','line_ready',line.id));
  }
  if (canMake && order.status === 'hold') actions.push(actionButton('Release for corrections','release_hold',line.id));
  if (canPack() && ['draft','submitted','preparing','ready','hold','verified'].includes(order.status))
    occasional.push(actionButton('Revise cake specifications','revise',line.id));
  if (canPack() && (!line.transfer?.sent && order.reservations?.some(r=>r.line_id===line.id) || order.state.type!=='branch') && ['submitted','preparing','ready','verified','hold'].includes(order.status))
    if(stockLineMatchesProduct(line)) {
      const reserved=order.reservations?.some(r=>r.line_id===line.id);
      actions.push(button(reserved?'Release Reservation':'Ready stock', 'stock-allocate:' + esc(line.id)));
    }

  if (user.role==='production' && ['hold','preparing'].includes(order.status)) occasional.push(actionButton('Record wastage','wastage',line.id));
  if (canMake && (user.role === 'admin' || line.makerId === user.id) && line.ready &&
      ['preparing','ready'].includes(order.status) && !order.state.check?.packerId)
    occasional.push(actionButton('Correct preparation details','correct_preparation',line.id));
  if (occasional.length) actions.push('<div class="secondary-actions"><span>Cake line options</span><div class="line-actions">'+occasional.join('')+'</div></div>');
  return actions.join('');
}
function orderActions(order) {
  const state = order.state, status = order.status;
  const actions = [];
  const occasional=[];
  let primary=null;
  function add(label,action,style='secondary'){
    if(style==='primary'&&!primary) primary={label,action};
    else (style==='danger'?occasional:actions).push(actionButton(label,action,'',style==='primary'?'secondary':style));
  }
  if(state.shopDispatch && canPack()){
    if(status==='draft')add('Submit to Production','submit','primary');
    if(status==='verified')add('Complete Dispatch','shop_complete','primary');
  }
  if (canPack() && !state.shopDispatch) {
    if (status === 'draft') add('Submit to Production','submit','primary');
    if (status === 'ready') {
      if (!state.needsAck && state.packingAcknowledged?.revision!==order.revision) add('Acknowledge Packing handoff','ack_packing');
      if (!state.check?.packerId) add('Record packing checks','pack','primary');
      else add('Verify packing','verify','primary');
      if (state.check?.packerId && (state.check.packerId === user.id || user.role === 'admin'))
        occasional.push(actionButton('Reset packing checks','reset_packing'));
      add('Hold for correction','hold','danger');
    }
    if (status === 'verified' && state.type!=='branch') add(state.type === 'delivery' ? 'Assign Rider' : 'Confirm counter handover',state.type === 'delivery' ? 'assign' : 'counter','primary');
    if (status === 'assigned' || status === 'failed' && !state.dispatch?.pickedUpAt) add('Reassign rider','reassign');
    if (status === 'delivered') add('Mark Completed','complete','primary');
    if (status === 'return_pending') add('Receive and inspect return','return','primary');
  }
  if (['admin','production'].includes(user.role)) {
    if (status === 'submitted' && !state.lines.some(line=>line.productionStaffId)) add('Accept for Production','accept','primary');
    if (status === 'preparing' && state.needsAck) add('Acknowledge revision','ack_revision','primary');
  }
  if (user.role === 'rider') {
    if (status === 'assigned') add('Accept pickup','accept_pickup','primary');
    if (status === 'picked_up') add('Start delivery','out','primary');
    if (status === 'out') add('Mark arrived','arrive','primary');
    if (status === 'arrived') add('Record proof & deliver','deliver','primary');
    if (['assigned','picked_up','out','arrived'].includes(status)) add('Report failed delivery','fail','danger');
    if (status === 'failed' && state.dispatch?.pickedUpAt) add('Request return','return_pending','primary');
    if (state.contact && /^\+?[\d\s()\-]{5,25}$/.test(state.contact)) actions.push(`<a class="btn secondary" href="tel:${esc(state.contact.replace(/[\s()]/g,''))}">Call recipient</a>`);
    if (state.address && !state.address.startsWith('Fictional')) actions.push(`<a class="btn secondary" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(state.address + ' ' + state.landmark)}" target="_blank" rel="noopener">Open navigation</a>`);
  }
  if (canPack() && !state.shopDispatch && ['draft','submitted'].includes(status)) {
    actions.push(button('Attach design photo','upload-design','secondary'));

  }
  if (canPack() && (['draft','submitted'].includes(status) ||
      (user.role==='admin' && ['preparing','ready','hold','verified'].includes(status) && !state.lines.some(line=>line.transfer?.sent))))
    actions.push(actionButton('Edit Order','edit_booking'));
  if(user.role==='admin'){
    if(status==='draft' && !order.payments.length && !order.evidence.length && order.events.every(e=>e.action==='create'))
      occasional.push(button('Delete draft','remove-order','danger'));
    if(['draft','submitted','preparing','hold','ready'].includes(status) && !order.payments.length)
      occasional.push(actionButton('Cancel booking','cancel_booking','','danger'));
    if(!state.archive && ['completed','delivered','returned','cancelled'].includes(status))
      occasional.push(actionButton('Archive order','archive_order','','danger'));
  }
  return {primary,secondary:actions,exceptions:occasional};
}
function canVerifyPayment(payment){
  return !payment.verified_at && canPack() && (user.role==='admin' ||
    payment.kind!=='refund' && (payment.kind!=='receipt'||payment.reporter_role!=='rider') && payment.reported_by!==user.id);
}
function funds(order,promotedPayment) {
  const m = order.money;
  if (!m || order.state.shopDispatch || order.status === 'cancelled') return '';
  const paymentNames = { upi:'UPI', cash:'Cash', bank:'Bank', card:'Card', prepaid:'Prepaid' };
  const buttons = [];
  if(user.role==='admin' && order.invoice_number && m.due>m.pending && eligibleFunds(order).length)buttons.push(actionButton('Allocate customer advance','allocate'));
  if (m.due > m.pending && (canPack() || user.role === 'rider' && order.state.dispatch?.pickedUpAt) && order.status !== 'returned')
    buttons.push(actionButton('+ Record Payment','receipt'));
  if (user.role === 'rider' && m.cashHeld > m.pendingSettlement) buttons.push(actionButton('Report cash handover','handover'));
  return `<section id="order-payments" class="details-section"><h3>Payments & settlement</h3><div class="detail-grid">
    ${rowBox('Invoice total',money(m.total))}${user.role==='rider'?rowBox('Verified advance',money(m.advance)):''}${rowBox('Customer balance',money(m.due),money(m.verified) + ' verified · ' + money(m.pending) + ' pending')}
    ${rowBox('Rider cash held',money(m.cashHeld),money(m.handedOver) + ' verified handover · ' + money(m.pendingSettlement) + ' pending')}
    ${order.state.dispatch ? rowBox('Collectible at assignment',money(order.state.dispatch.collectible)) : ''}
    </div><div class="line-actions">${buttons.join('')}</div>
    ${order.payments?.length ? `<div class="table-scroll"><table><thead><tr><th>Entry</th><th>Amount</th><th>Status</th><th>Staff</th></tr></thead><tbody>
      ${order.payments.map(payment => `<tr><td>${payment.kind === 'handover' ? 'Cash handover' : payment.kind==='refund'?'Company refund':paymentNames[payment.method] + ' receipt'}</td>
      <td>${money(payment.amount)}</td><td>${payment.verified_at ? 'Verified' : 'Pending'} ${payment.id!==promotedPayment && canVerifyPayment(payment) ? actionButton('Verify Payment','verify_payment',payment.id) : ''}</td>
      <td>${payment.kind==='receipt'&&payment.verified_at&&user.role==='admin'&&order.invoice_number?actionButton('Report refund','refund',payment.id):''}${payment.kind==='receipt'&&!payment.verified_at&&user.role==='rider'&&payment.reported_by===user.id?actionButton('Edit payment','edit_payment',payment.id):''}${esc(payment.reporter_name)}${payment.verifier_name ? '<span class="row-secondary">Verified by ' + esc(payment.verifier_name) + '</span>' : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}</section>`;
}
function documentLinks(order,kind,onlyThermal=false,revision='') {
  const id=encodeURIComponent(order.id), base='/print/'+id+'/'+kind, pdf='/api/order-documents/'+id+'/'+kind+'.pdf';
  const args=revision?'revision='+encodeURIComponent(revision)+'&amp;':'';
  const printLabel='Print Thermal';
  return '<a class="btn secondary" href="'+base+'?'+args+'format=thermal" target="_blank" rel="noopener">'+esc(printLabel)+'</a>'+
    '<a class="btn secondary" href="'+pdf+'?'+args+'format=thermal" download>Download PDF</a>'+
    (onlyThermal?'':'<a class="btn secondary" href="'+base+'?'+args+'format=a4" target="_blank" rel="noopener">Print A4</a>'+
      '<a class="btn secondary" href="'+pdf+'?'+args+'format=a4" download>Download A4 PDF</a>');
}
function documents(order) {
  const invoice=order.state.type!=='branch'&&invoiceLink(order);
  const production=['production','packing','admin'].includes(user.role) && !['draft','cancelled'].includes(order.status);
  const delivery=(canPack()||user.role==='rider')&&order.state.type==='delivery'&&order.rider_id&&order.state.dispatch?.assignedAt;
  const packing=canPack() && (['ready','hold','verified','assigned','picked_up','out','arrived','delivered','completed','failed','returned','return_pending'].includes(order.status) ||
    order.state.shopDispatch&&order.state.lines.some(line=>line.preparedQuantity>0));
  const sections=[
    invoice?'<div><h4>Customer Invoice</h4><div class="line-actions document-actions">'+invoice+documentLinks(order,'invoice')+'</div></div>':'',
    production?'<div><h4>Production Slip</h4><div class="line-actions document-actions">'+documentLinks(order,'production',true)+'</div></div>':'',
    packing?'<div><h4>Packing Slip</h4><div class="line-actions document-actions">'+documentLinks(order,'packing',true)+'</div></div>':'',
    delivery?'<div><h4>Delivery Slip</h4><div class="line-actions document-actions">'+documentLinks(order,'delivery',true)+'</div></div>':''
  ].join('');
  return sections?'<section class="details-section"><h3>Documents</h3>'+sections+'</section>':'';
}
function showOrder(order) {
  if (tv.isActive() || tvPending) return;
  const previous = detailOrder?.id === order.id ? detailOrder.status : null;
  detailOrder = order;
  const state = order.state;
  const rider = user.role === 'rider';
  const held = order.status === 'hold';
  const {primary,secondary,exceptions}=orderActions(order);
  const promotedLine=!state.shopDispatch && user.role==='production' && order.status==='preparing' && !state.needsAck ?
    state.lines.find(line=>!line.ready && line.assigneeId && (!line.productionStaffId||line.preparationStartedAt)) : null;
  const promotedPayment=user.role==='admin' && ['delivered','completed'].includes(order.status) ?
    order.payments?.find(canVerifyPayment) : null;
  const step=promotedPayment ? {label:'Verify Payment',action:'verify_payment',id:promotedPayment.id,team:'Admin',task:'Review the pending payment'} :
    promotedLine ? {label:'Record preparation',action:'line_ready',id:promotedLine.id,team:'Production',task:promotedLine.flavour+' · '+promotedLine.weight} :
    primary;
  if(promotedPayment && primary) secondary.unshift(actionButton(primary.label,primary.action));
  const [team,task]=orderHandoff(order);
  openDialog(esc(order.number) + ' · ' + types[state.type], `
    <section class="next-step" aria-labelledby="next-step-title">
      <div class="detail-top">${status(order)} ${!state.shopDispatch && order.money && order.status !== 'cancelled' ? payStatus(order) : ''}</div>
      <p class="next-step-due">${icon('clock')} Due ${esc(fmtStamp(order.due_at))} IST · ${esc(order.branch_name)}</p>
      <div class="next-step-main">
        <div><h3 id="next-step-title">Next step</h3>
          <p><strong>${esc(step?.team || team || names[user.role])}</strong> · ${esc(step?.task || task || 'No pending handoff')}</p>
        </div>
        ${step ? actionButton(step.label,step.action,step.id,'primary') : ''}
      </div>
    </section>
    ${secondary.length ? '<section class="secondary-actions"><h3>Order actions</h3><div class="line-actions">'+secondary.join('')+'</div></section>' : ''}
    ${exceptions.length ? '<section class="secondary-actions"><h3>Corrections and exceptions</h3><div class="line-actions">'+exceptions.join('')+'</div></section>' : ''}
    ${state.cancellation ? '<p class="feedback">'+esc(state.cancellation.reason)+'</p>' : ''}
    ${rider && state.type === 'delivery' ? riderTimeline(order.status, previous) : ''}
    ${state.needsAck ? '<p class="feedback">Production must acknowledge the new revision before packing can continue.</p>' : ''}
    ${held ? '<p class="feedback">Packing is paused while Production corrects the held cake.</p>' : ''}
    <div class="detail-grid">
      ${state.shopDispatch ? rowBox('Sending shop',order.branch_name)+rowBox('Destination shop',order.booking_name) : user.role === 'production' ? rowBox('Brand',order.brand_name) : rowBox(rider ? 'Recipient' : 'Customer', rider ? state.recipient : state.customer, order.brand_name)}
      ${rowBox('Revision',String(order.revision))}
      ${!rider ? rowBox('Booked by',order.creator_name,order.booking_name) : ''}
      ${state.acceptedBy ? rowBox('Production accepted by',state.acceptedBy,state.acceptedAt ? fmtStamp(state.acceptedAt) : '') : ''}
      ${state.readyForPackingAt ? rowBox('Ready in Packing',fmtStamp(state.readyForPackingAt)+' IST') : ''}
      ${state.packingAcknowledged?.revision===order.revision ? rowBox('Packing acknowledged by',state.packingAcknowledged.by,fmtStamp(state.packingAcknowledged.at)+' IST') : ''}
      ${order.rider_name ? rowBox('Assigned rider',order.rider_name,state.dispatch?.pickedUpAt ? 'Custody accepted ' + fmtTime(state.dispatch.pickedUpAt) : '') : ''}
      ${state.address ? rowBox('Destination',state.address,state.landmark) : ''}
      ${state.instructions ? rowBox('Instructions',state.instructions) : ''}
      ${state.delivery ? rowBox('Proof of handover',state.delivery.receiver,fmtStamp(state.delivery.at) + ' · ' + (state.delivery.method === 'photo' ? 'Photo' : 'Confirmation')) : ''}
    </div>

    <section class="details-section"><h3>${state.type==='branch'?'Shop dispatch items':'Cake lines'}</h3>${state.lines.map(line => `<div class="info-block">
      <strong>${line.product ? esc(line.product)+' · '+line.quantity+' '+esc(line.unit)+(line.weight?' · '+esc(line.weight):'') : esc(line.flavour)+' · '+esc(line.weight)+' × '+line.quantity}${line.shape ? ' · ' + esc(line.shape) : ''}</strong>
      ${rider ? '' : `<span>${line.ready ? 'Quality released' : 'Not released'}${line.batch ? ' · Batch ' + esc(line.batch) : ''} ${line.makerName ? ' · Prepared by ' + esc(line.makerName) : ''}</span>
      ${line.inscription ? '<span>Inscription · ' + esc(line.inscription) + '</span>' : ''}
      ${line.design || line.packaging || line.accessories ? '<span>' + [line.design,line.packaging,line.accessories].filter(Boolean).map(esc).join(' · ') + '</span>' : ''}
      ${line.assigneeName ? '<span>Assigned to ' + esc(line.assigneeName) + (line.originalAssignee && line.originalAssignee !== line.assigneeName ? ' · Originally ' + esc(line.originalAssignee) : '') + '</span>' : ''}
      ${line.ingredients ? '<span>Ingredient lots / actual use · ' + esc(line.ingredients) + '</span>' : ''}`}
      ${(order.reservations||[]).filter(r=>r.line_id===line.id).map(r=>rowBox('Reserved · '+r.quantity, r.batch_reference,'Expiry '+r.expires_on+' · Available '+r.available)).join('')}<div class="line-actions">${lineActions(order,line,promotedLine?.id)}</div></div>`).join('')}</section>
    ${funds(order,promotedPayment?.id)}
    ${button('Report a Problem','report-problem:'+esc(order.id),'ghost')}
    ${documents(order)}
    ${order.evidence?.length ? `<section class="details-section"><h3>Private attachments</h3><div class="line-actions">
      ${order.evidence.map(item => `<a class="btn secondary" href="/api/orders/${esc(order.id)}/evidence/${esc(item.id)}" target="_blank" rel="noopener">${item.kind === 'delivery' ? 'Delivery proof' : 'Design photo'}</a>`).join('')}</div></section>` : ''}
    <details><summary>Order History</summary>${order.events?.length ? `<ul class="event-list">
      ${order.events.map(event => `${event.action==='line_ready' && event.note.endsWith('All lines ready for Packing.') ?
        '<li><strong>Ready to Pack · Automatic</strong><br><small>'+fmtStamp(event.at)+' IST</small></li>' : ''}
        <li><strong>${event.action==='document_production' && event.revision<order.revision?'Superseded · ':''}${esc(eventLabels[event.action] || event.action.replaceAll('_',' '))}</strong><br>${esc(event.note)}<br>
        <small>${[esc(event.actor_name),names[event.actor_role],event.at && fmtStamp(event.at)+' IST','Revision '+event.revision].filter(Boolean).join(' · ')}</small>
        ${event.action==='invoice_version' && canPack() ? '<div class="line-actions">'+documentLinks(order,'invoice',true,String(event.revision))+'</div>':
          event.action==='document_production' && user.role!=='rider' && !['draft','cancelled'].includes(order.status) ?
            '<div class="line-actions">'+documentLinks(order,'production',true)+'</div>':
          event.action==='document_delivery' && (canPack() || user.role==='rider') ? '<div class="line-actions">'+documentLinks(order,'delivery',true)+'</div>':
          event.action==='document_packing' && canPack() && ['ready','verified','assigned','picked_up','out','arrived','delivered','completed','failed','returned','return_pending'].includes(order.status) ?
            '<div class="line-actions">'+documentLinks(order,'packing',true)+'</div>':''}</li>`).join('')}
      </ul>` : empty('No history is available for your workspace.')}</details>`,'order');
}
async function openOrder(id) {
  openDialog('Order', '<p data-opening-order="'+esc(id)+'" role="status">Loading order…</p>');
  const placeholder=dialog.querySelector('[data-opening-order]');
  try {
    const order=await api('/api/orders/'+encodeURIComponent(id),{signal:AbortSignal.timeout(12000)});
    if(dialog.open&&placeholder.isConnected)showOrder(order);
  } catch(error) {
    if(dialog.open&&placeholder.isConnected&&!tv.isActive()&&!tvPending&&error.name!=='AbortError')
      openDialog('Order','<p class="feedback">'+esc(error.name==='TimeoutError'?'The order took too long to load.':error.message)+'</p>'+
        (error.status!==404?button('Retry','order:'+esc(id),'secondary'):''));
  }
}
function newLine(index) {
  return `<fieldset class="cake-line"><legend>Cake ${index}</legend><div class="quick-grid">
    ${select('Production section','section',[['cake','Cake Production'],['bake','Bake Production']],'cake')}
    ${text('Product name (optional for cake)','product','maxlength="80"')}
    ${text('Flavour','flavour','required maxlength="80"')}${text('Weight','weight','required maxlength="35"')}
    ${text('Quantity','quantity','required type="number" min="1" max="500" value="1"')}
    ${text('Unit price (₹)','price','required type="number" min="0" max="1000000" step=".01"')}</div>
    ${text('Inscription','inscription','maxlength="250"')}
    <details><summary>Cake design & packaging</summary><div class="field-grid">
    ${text('Type / shape','shape','maxlength="80"')}${text('Design notes','design','maxlength="300"')}
    ${text('Accessories','accessories','maxlength="180"')}${text('Packaging','packaging','maxlength="180"')}</div></details>
    ${index>1?button('Remove cake','remove-line','ghost'):''}</fieldset>`;
}
function branchLine(index,shop=false) {
  return `<fieldset class="cake-line"><legend>Item ${index}</legend><div class="field-grid">
    ${text('Product','product','required maxlength="80"')}
    ${shop?select('Production section','section',[['','Choose Production section'],['cake','Cake Production'],['bake','Bake Production']],'',true):
    select('Production account','productionStaffId',[['','Choose Production account']],'',true)}
    ${text('Quantity','quantity','required type="number" min="1" max="500" value="1"')}
    ${select('Unit','unit',[['pieces','Pieces'],['cakes','Cakes'],['packs','Packs'],['trays','Trays'],['kg','kg']])}
    ${text('Flavour (if applicable)','flavour','maxlength="80"')}
    ${text('Weight (if applicable)','weight','maxlength="35"')}
    ${text('Add-ons (optional)','accessories','maxlength="180"')}</div>
    ${index>1?button('Remove item','remove-line','ghost'):''}</fieldset>`;
}
function updateBranchForm(form) {
  if(form.dataset.kind==='shop'){
    const source=form.elements.branch.value;
    form.elements.brand.value=shopBrand(source)||'';
    const destination=form.elements.bookingBranch;
    const previous=destination.value;
    if(destination.dataset.source===source)return;
    destination.dataset.source=source;
    destination.replaceChildren(new Option('Choose destination shop',''),...authorisedShops().filter(([id])=>id!==source)
      .map(([id,label])=>new Option(label,id)));
    destination.value=previous!==source&&[...destination.options].some(o=>o.value===previous)?previous:'';
    return;
  }
  const available=uniqueBy(context.staff.filter(s=>s.role==='production' && s.brand_id===form.elements.brand.value &&
    s.branch_id===form.elements.branch.value),'id');
  for(const field of form.querySelectorAll('[name=productionStaffId]')) {
    if(field.dataset.scope===form.elements.brand.value+':'+form.elements.branch.value)continue;
    const previous=field.value;
    field.replaceChildren(new Option('Choose Production account',''),...available.map(s=>new Option(s.name,s.id)));
    field.value=available.some(s=>s.id===previous)?previous:'';
    field.dataset.scope=form.elements.brand.value+':'+form.elements.branch.value;
  }
}
function newForm(kind) {
  const candidates=context.scopes.filter(s=>(!selectedBrand||s.brand_id===selectedBrand)&&(!selectedBranch||s.branch_id===selectedBranch));
  const scope=candidates.find(s=>s.branch_id==='central' && s.brand_id==='accadio') || candidates.find(s=>s.brand_id===context.defaults?.brand && s.branch_id===context.defaults?.branch)||candidates[0]||context.scopes[0];
  if (!scope) return toast('Ask Admin to assign a brand and branch before booking.');
  const lead=context.defaults?.leadMinutes;
  const due=lead ? new Date(Date.now()+lead*60000) : null;
  const time=due ? new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Asia/Kolkata'}).format(due) : '';
  const brands=uniqueBy(context.scopes,'brand_id').map(s=>[s.brand_id,s.brand]);
  const branches=context.scopes.filter(s=>s.brand_id===scope.brand_id).map(s=>[s.branch_id,s.branch]);
  if(kind==='shop'){
    const locations=authorisedShops();
    if(locations.length<2)return toast('Ask Admin to grant access to the sending and destination shops.');
    const sending=locations.some(([id])=>id==='central')?'central':locations[0][0];
    openDialog('New Shop Dispatch',`<form id="new-form" class="form" data-kind="shop" data-request="${crypto.randomUUID()}">
      <input type="hidden" name="type" value="branch"><input type="hidden" name="brand" value="${esc(shopBrand(sending))}">
      <div class="field-grid">
        ${select('Sending shop','branch',locations,sending,true)}
        ${select('Destination shop','bookingBranch',[['','Choose destination shop']],'',true)}
        ${text('Required date','dueDate','type="date" required value="'+(due?dateInIST(due):context.today)+'"')}
        ${text('Required time (IST)','dueTime','type="time" required value="'+time+'"')}
      </div>
      <div id="cake-lines" class="form">${branchLine(1,true)}</div>
      ${button('Add item','add-line','secondary','plus')}
      ${area('Notes (optional)','instructions','maxlength="350"')}
      <p class="feedback" aria-live="polite" hidden></p>
      <div class="line-actions"><button class="btn primary" type="submit">Submit to Production</button>
      ${button('Save Draft','save-draft','secondary')}</div></form>`);
    updateBranchForm(dialog.querySelector('form'));
    return;
  }
  if(kind==='branch') {
    openDialog('New Branch Order',`<form id="new-form" class="form" data-kind="branch" data-request="${crypto.randomUUID()}">
      <input type="hidden" name="type" value="branch">
      <div class="field-grid">
        ${select('Brand','brand',brands,scope.brand_id)}
        ${select('Supplying branch','branch',branches,scope.branch_id,true)}
        ${select('Receiving branch','bookingBranch',[['','Choose receiving branch'],...branches],'',true)}
        ${text('Required date','dueDate','type="date" required value="'+(due ? dateInIST(due) : context.today)+'"')}
        ${text('Required time (IST)','dueTime','type="time" required value="'+time+'"')}
      </div>
      <div id="cake-lines" class="form">${branchLine(1)}</div>
      ${button('Add item','add-line','secondary','plus')}
      ${area('Notes (optional)','instructions','maxlength="350"')}
      <p class="feedback" aria-live="polite" hidden></p>
      <div class="line-actions"><button class="btn primary" type="submit">Submit to Production</button>
      ${button('Save Draft','save-draft','secondary')}</div></form>`);
    updateBranchForm(dialog.querySelector('form'));
    return;
  }
  openDialog('New cake order',`<form id="new-form" class="form" data-request="${crypto.randomUUID()}">
    <div class="field-grid">${text('Customer name','customer','required maxlength="120"')}${text('Contact number','contact','type="tel" maxlength="40"')}
    ${select('Order type','type',[['','Choose delivery or pickup'],...Object.entries(types).filter(([key])=>key!=='branch')],'',true)}${text('Due date','dueDate','type="date" required value="'+(due ? dateInIST(due) : context.today)+'"')}
    ${text('Due time (IST)','dueTime','type="time" required value="'+time+'"')}<small>${esc(user.name)} · <span id="booking-scope"></span></small></div>
    <div id="delivery-fields" class="field-grid" hidden>${text('Delivery address','address','maxlength="350"')}${text('Recipient','recipient','maxlength="120"')}
    ${text('Landmark','landmark','maxlength="250"')}${text('Delivery charge (₹)','deliveryCharge','type="number" min="0" step=".01"')}</div>
    <div id="cake-lines" class="form">${newLine(1)}</div>
    <details id="booking-details"><summary>Add details</summary><div class="field-grid">
    ${select('Brand','brand',brands,scope.brand_id)}${select('Booking branch / counter','bookingBranch',branches,scope.branch_id)}
    ${select('Fulfilment branch','branch',branches,scope.branch_id)}${text('Discount (₹)','discount','type="number" min="0" step=".01"')}
    ${area('Order instructions','instructions','maxlength="350"')}${text('Design photo','photo','type="file" accept="image/png,image/jpeg,image/webp"')}
    ${check('Design order · Two-day reminder','designOrder')}${check('Bulk order · Two-day reminder','bulkOrder')}</div>
    <div class="line-actions">${button('Add another cake line','add-line','secondary','plus')}</div></details>
    <details><summary>Advance payment</summary><div class="field-grid">${text('Advance (₹)','advance','type="number" min="0" step=".01"')}
    ${select('Advance method','advanceMethod',paymentOptions)}${text('Non-cash reference','advanceReference','maxlength="120"')}</div></details>
    <div class="booking-summary" id="booking-summary" aria-live="polite"></div>
    <div hidden id="duplicate-confirm">${check('I reviewed the possible duplicate','confirmDuplicate')}</div>
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">Submit to Production</button>
    ${button('Save unfinished draft','save-draft','secondary')}</div></form>`);
  updateBooking(dialog.querySelector('form'));
}
function updateBooking(form) {
  if(form.dataset.kind) return updateBranchForm(form);
  for(const line of form.querySelectorAll('.cake-line')){
    const bake=line.querySelector('[name=section]')?.value==='bake';
    for(const name of ['flavour','weight'])line.querySelector('[name='+name+']').required=!bake;
    const product=line.querySelector('[name=product]');
    if(product)product.required=bake;
  }
  const delivery=form.elements.type.value==='delivery';
  const branchOrder=form.elements.type.value==='branch';
  form.elements.bookingBranch.parentElement.firstChild.textContent=branchOrder?'Receiving branch':'Booking branch';
  form.elements.branch.parentElement.firstChild.textContent=branchOrder?'Sending branch':'Fulfilment branch';
  form.querySelector('button[type=submit]').textContent='Submit to Production';
  form.querySelector('#delivery-fields').hidden=!delivery;
  for(const input of form.querySelectorAll('#delivery-fields input')) input.disabled=!delivery;
  form.elements.address.required=delivery;
  const scope=context.scopes.find(item=>item.brand_id===form.elements.brand.value && item.branch_id===form.elements.branch.value);
  form.querySelector('#booking-scope').textContent=[scope?.brand,scope?.branch,scope?.branch_address,scope?.branch_contact,
    scope?.branch_hours || context.branding?.openingHours].filter(Boolean).join(' · ');
  try {
    const total=Array.from(form.querySelectorAll('.cake-line')).reduce((n,line)=>n+paise(line.querySelector('[name=price]').value)*Number(line.querySelector('[name=quantity]').value),0)
      +(delivery?paise(form.elements.deliveryCharge.value):0)-paise(form.elements.discount.value);
    const advance=paise(form.elements.advance.value);
    form.querySelector('#booking-summary').textContent='Total '+money(total)+'   ·   Advance '+money(advance)+'   ·   Due after verification '+money(total-advance);
  } catch {form.querySelector('#booking-summary').textContent='Check the amounts.';}
}
async function saveBookingDraft() {
  const form=dialog.querySelector('#new-form');
  if(form.dataset.kind && (!form.elements.bookingBranch.value || form.elements.bookingBranch.value===form.elements.branch.value))
    return toast('Choose different supplying and receiving branches before saving.');
  if(form.elements.photo?.files.length) return toast('Attach the design photo when you save the order. Remove it to save this draft.');
  const {customer,brand,branch,bookingBranch}=Object.fromEntries(new FormData(form));
  const destinationName=form.dataset.kind==='shop'?dispatchShops.find(([id])=>id===bookingBranch)?.[1]:
    context.scopes.find(item=>item.brand_id===brand&&item.branch_id===bookingBranch)?.branch;
  const result=await api('/api/drafts',{data:{id:form.dataset.request,version:Number(form.dataset.draftVersion||0),
    body:{customer:customer||destinationName,
      kind:form.dataset.kind,brand,branch,bookingBranch,fields:controls(form),lines:form.querySelectorAll('.cake-line').length}}});
  form.dataset.draftVersion=result.version;
  dialog.close();await refresh();toast('Unfinished booking saved.');
}
async function resumeBooking(id) {
  const draft=await api('/api/drafts/'+encodeURIComponent(id));
  newForm(draft.body.kind);
  const form=dialog.querySelector('#new-form');
  for(let i=2;i<=draft.body.lines;i++)form.querySelector('#cake-lines').insertAdjacentHTML('beforeend',draft.body.kind?branchLine(i,draft.body.kind==='shop'):newLine(i));
  fillControls(form,draft.body.fields);
  form.dataset.request=draft.id;form.dataset.draftVersion=draft.version;updateBooking(form);
}
const paymentOptions = [['cash','Cash'],['upi','UPI'],['bank','Bank'],['card','Card'],['prepaid','Prepaid']];
const actions = {
  ack_packing: ['Acknowledge Packing handoff','Confirm that Packing has seen this order.'],
  correct_preparation: ['Correct preparation details','Update the recorded batch or ingredient lots. The original details are kept in the timeline.'],
  reset_packing: ['Reset packing checks','Packing must record fresh checks before independent verification.'],
  edit_booking: ['Edit Order','Update the due time, contact details or instructions.'],
  edit_payment: ['Edit payment','Admin will verify the corrected submission.'],
  archive_order: ['Archive order','Hides this order from the default orders list. Invoices, balances, reports and order history remain available.'],
  cancel_booking: ['Cancel booking','The order and reason will remain in order history. Any unused stock reservations will be released.'],
  shop_check:['Check items','Confirm the actual quantity checked by Packing.'],
  shop_complete:['Complete Dispatch','Confirm all requested items have been sent.'],
  branch_send:['Dispatch items','Record the actual quantity leaving the fulfilment branch.'],
  branch_receive:['Record receipt','Confirm actual quantities at the receiving branch.'],
  branch_resolve:['Resolve shortage','Record late arrivals or close the outstanding shortage with a reason.'],
  allocate:['Allocate customer advance','Apply a verified company receipt to this invoice.'],
  refund:['Report company refund','Enter the amount paid back by the company. A different administrator must verify the reference.'],
  submit: ['Submit to Production', 'Send this order’s current revision to Production.'],
  accept: ['Accept for Production', 'Your account will be recorded as the person who accepted this order.'],
  ack_revision: ['Acknowledge revision','Confirm you reviewed the revised cake specifications.'],
  assign_maker: ['Assign maker',''],
  line_ready: ['Record preparation',''],
  release_hold: ['Release for corrections','Send the held line back to preparation and complete its quality check again.'],
  wastage:['Record wastage',''],
  revise: ['Revise inscription','Any existing packing verification will need to be repeated.'],
  pack: ['Record packing checks',''],
  verify: ['Verify packing','Confirm the recorded checks for this order.'],
  hold: ['Hold for correction','Production can reopen the held cake for corrections.'],
  assign: ['Assign Rider','Confirm the delivery details using the company phone before dispatch.'],
  reassign: ['Reassign rider','Confirm the new rider and reason for reassignment.'],
  accept_pickup: ['Accept pickup','Confirm you received the cake and correct accessories from Packing.'],
  out: ['Start delivery','Mark this order as dispatched.'],
  arrive: ['Mark arrived','Record that you have arrived at the destination.'],
  deliver: ['Record proof & deliver','Record the actual recipient and confirm the handover.'],
  counter: ['Confirm counter handover','Record the person who received the order.'],
  complete: ['Mark Completed','Confirm fulfilment is complete. Any outstanding amount remains in receivables.'],
  fail: ['Report failed delivery','Record the reason the handover could not be completed.'],
  return_pending: ['Request return','Record why the goods are being handed back to Packing.'],
  return: ['Receive and inspect return','Record the inspection before the returned goods are accepted.'],
  receipt: ['Record Payment','This entry stays pending until verification.'],
  handover: ['Report cash handover','Record the actual amount handed over for verification.'],
  verify_payment: ['Verify Payment','Confirm you checked the receipt or cash handover evidence.']
};
function actionForm(action, itemId) {
  const order = detailOrder;
  const [label, intro] = action==='accept' && itemId ? ['Start preparation','Confirm you started this branch order item.'] : actions[action];
  const line = order.state.lines.find(item => item.id === itemId);
  let fields = '';
  if (action === 'assign_maker' || action === 'assign' || action === 'reassign') {
    const role = action === 'assign_maker' ? 'production' : 'rider';
    const options = getStaff(order,role).filter(item => action !== 'reassign' || item.id !== order.rider_id).map(item => {
      const duty=(context.shifts?.available||context.shifts?.records||[]).some(r=>r.rider_id===item.id && r.branch_id===order.branch_id && !r.ended_at);
      return [item.id,item.name+(role==='rider'?(duty?' · On shift':' · Off shift'):'')];
    });
    if (role === 'rider') {
      if (!options.length) {
        openDialog(label, empty('No eligible rider is available for this brand and branch.') + button('Back to order','back-order','ghost'));
        return;
      }
      options.unshift(['','Choose a rider']);
    }
    fields += select(role === 'production' ? 'Production employee' : 'Delivery rider','staffId',options,line?.assigneeId,true);
  }
  if (action === 'accept_pickup') fields += pickupFields.map(([key,label])=>check(label,key,'required')).join('');
  if (action === 'edit_booking') {
    const state = order.state;
    fields += text('Due date','dueDate','type="date" required value="'+esc(order.due_at.slice(0,10))+'"') +
      text('Due time (IST)','dueTime','type="time" required value="'+esc(order.due_at.slice(11,16))+'"') +
      text('Contact number','contact','type="tel" maxlength="40" value="'+esc(state.contact)+'"') +
      '<label>Order instructions<textarea name="instructions" maxlength="350">'+esc(state.instructions)+'</textarea></label>';
    if (state.type === 'delivery') fields += text('Recipient','recipient','required maxlength="120" value="'+esc(state.recipient)+'"') +
      text('Delivery address','address','required maxlength="350" value="'+esc(state.address)+'"') +
      text('Landmark','landmark','maxlength="250" value="'+esc(state.landmark)+'"');
  }
  if (['cancel_booking','archive_order'].includes(action)) fields += text('Type '+esc(order.number)+' to confirm','orderNumber','required maxlength="30" autocomplete="off"');
  if ((action === 'assign_maker' && line?.assigneeId) ||
    (action==='edit_booking' && order.status!=='draft') ||
    ['edit_payment','archive_order','cancel_booking','correct_preparation','reset_packing','hold','revise','reassign','fail','return_pending','return','release_hold'].includes(action))
    fields += area('Reason','reason','required maxlength="200"');
  if(action==='wastage') fields+=text('Quantity','quantity','type="number" min="1" max="500" required')+area('Reason','reason','required maxlength="200"');
  if (action === 'revise') fields += text('Cake message','inscription','maxlength="250" value="' + esc(line.inscription) + '"') +
    text('Weight','weight','required maxlength="35" value="'+esc(line.weight)+'"') +
    text('Design','design','maxlength="300" value="'+esc(line.design)+'"');
  if(action.startsWith('branch_'))fields+=text(action==='branch_receive'?'Received quantity':'Quantity','quantity',
    'type="number" min="'+(action==='branch_receive'?0:1)+'" required');
  if(action==='branch_resolve')fields+=select('Resolution','resolution',[['received','Items arrived'],['closed','Close shortage without receipt']])+area('Reason','reason','required maxlength="250"');
  if(action==='branch_receive')fields+=text('Short quantity','short','type="number" min="0" value="0"')+area('Shortage reason','reason','maxlength="250"');
  if(order.state.shopDispatch && action==='branch_send')fields=text('Quantity dispatched','quantity','type="number" min="1" max="'+
    ((line.checkedQuantity||0)-(line.transfer?.sent||0))+'" required');
  if(action==='shop_check')fields=text('Quantity checked','quantity','type="number" min="1" max="'+
    ((line.preparedQuantity||0)-(line.checkedQuantity||0))+'" required')+check('I checked these items for dispatch','checked','required');
  if (action === 'line_ready') fields=check('Cake and batch passed the quality check','qc','required')+
    '<details><summary>Optional preparation details</summary>'+text('Batch reference','batch','maxlength="90" value="'+esc(line.batch||'')+'"')+
    '<label>Ingredient lots / actual use<textarea name="ingredients" maxlength="500">'+esc(line.ingredients||'')+'</textarea></label></details>';
  if(order.state.shopDispatch && action==='line_ready')fields=text('Quantity prepared','quantity','type="number" min="1" max="'+
    (line.quantity-(line.preparedQuantity||0))+'" required')+fields;
  if (action === 'correct_preparation') fields += text('Batch reference','batch','maxlength="90" value="'+esc(line.batch)+'"')+
    '<label>Ingredient lots / actual use<textarea name="ingredients" maxlength="500">'+esc(line.ingredients)+'</textarea></label>';
  if(action==='pack') fields+=check('Item count, flavour, weight and inscription verified','packingItems','required')+
    check('Packaging and accessories checked','packingMaterials','required')+check('Batch, quality release and handover readiness checked','packingHandover','required');
  if (action === 'verify') fields += check('I checked the current revision, flavour, weight, quantity, inscription, design, accessories, packaging, batch and quality release','checked','required');
  if (action === 'fail') fields += select('Failure category','failureType',
    ['No answer','Wrong address','Customer refused','Damage','Other'].map(label=>[label,label]));
  if (action === 'assign' || action === 'reassign') fields +=
    rowBox('Delivery details',order.state.address,[fmtStamp(order.due_at),order.state.contact].filter(Boolean).join(' · ')) +
    rowBox('Amount to collect',money(order.money.due),'Confirm the payment method with the customer.') +
    select('Collection method (if agreed)','collectionMethod',[['','Not specified'],['cash','Cash'],['upi','Company UPI']],order.state.dispatch?.collectionMethod)+
    text('Vehicle / day log','vehicle','required maxlength="100"') +
    check('Confirmed time, place, availability, outstanding balance, payment method and delivery charge','confirmed','required') +
    check('Checked clean delivery box, fuel and vehicle condition','checks','required');
  if (action === 'deliver' || action === 'counter') fields += text('Actual receiver','receiver','required maxlength="120"') +
    text('Proof photo (optional)','photo','type="file" accept="image/jpeg,image/png,image/webp"') + check('I handed over the order to the recorded receiver','confirmed','required');
  if (action === 'return') fields += check('I received the goods and checked for damage or shortage','checked','required');
  if(action==='allocate')fields+=select('Verified advance','fundId',eligibleFunds(order).map(f=>[f.id,f.reference+' · '+money(f.available)]))+text('Amount (₹)','amount','type="number" required min=".01" step=".01"');
  if(action==='refund')fields+=text('Refund amount (₹)','amount','type="number" required min=".01" step=".01"')+text('Refund reference','reference','required maxlength="120"')+area('Reason','reason','required maxlength="250"');
  if (action === 'edit_payment') {
    const payment = order.payments.find(entry=>entry.id===itemId);
    fields += text('Amount (₹)','amount','required type="number" min=".01" step=".01" value="'+payment.amount/100+'"') +
      select('Payment method','method',paymentOptions.slice(0,2),payment.method) +
      text('Payment reference (required for UPI)','reference','maxlength="120" value="'+esc(payment.method==='cash' && payment.reference===payment.id?'':payment.reference)+'"');
  }
  if (['receipt','handover'].includes(action)) fields += text('Amount (₹)','amount','required type="number" min=".01" step=".01"') +
    (action === 'receipt' ? select('Payment method','method',user.role==='rider'?paymentOptions.slice(0,2):paymentOptions) : '') +
    text(action === 'receipt' ? 'Payment reference (required for non-cash)' : 'Handover reference (optional)','reference','maxlength="120"');
  openDialog(label,`<form id="action-form" class="form" data-action="${action}" data-item="${esc(itemId)}" data-version="${order.version}" data-work-version="${order.state.shopDispatch && line ? line.workVersion||0 : ''}" data-request="${crypto.randomUUID()}">
    ${intro ? '<p>' + intro + '</p>' : ''}${fields}<p class="feedback" aria-live="polite" hidden></p>
    <div class="line-actions"><button type="submit" class="btn primary">${action==='assign'?'Send to Delivery':action==='verify'&&order.state.type==='delivery'?'Verify and choose rider':label}</button>${action==='verify'&&order.state.type==='delivery'?'<button class="btn secondary" type="submit" name="verifyOnly">Verify only</button>':''}${button('Back to order','back-order','ghost')}</div>
    </form>`,'order');
}
function uploadForm() {
  openDialog('Attach design photo',`<form id="upload-form" class="form">${text('JPEG, PNG or WebP up to 4 MB','photo','type="file" required accept="image/jpeg,image/png,image/webp"')}
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">Upload private photo</button>${button('Back to order','back-order','ghost')}</div></form>`,'order');
}
function paise(value) {
  const amount = String(value ?? '');
  if (!/^\d*(\.\d{1,2})?$/.test(amount)) throw new Error('Enter rupees with up to two decimal places.');
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
async function runForm(form, perform) {
  const feedback = form.querySelector('.feedback');
  const submit = form.querySelector('button[type="submit"],button:not([type])');
  if (submit.disabled) return;
  submit.disabled = true;
  submit.setAttribute('aria-busy','true');
  const label = submit.innerHTML;
  const previousNotice = notice.textContent;
  form.querySelector('[data-field-error]')?.remove();
  const previousInvalid = form.querySelector('[aria-describedby="settings-field-error"]');
  previousInvalid?.removeAttribute('aria-invalid');
  previousInvalid?.removeAttribute('aria-describedby');
  submit.textContent = 'Saving…';
  if (feedback) feedback.hidden = true;
  try {
    await perform();
    if (notice.textContent===previousNotice && user && !tv.isActive()) toast('Saved.');
  }
  catch (error) {
    const field = error.field && (form.querySelector('[data-field="'+CSS.escape(error.field)+'"]') ||
      form.querySelector('[name="'+CSS.escape(error.field)+'"]')?.closest('label'));
    if (field) {
      const message = document.createElement('small');
      message.className = 'feedback';
      message.dataset.fieldError = '';
      message.id = 'settings-field-error';
      message.setAttribute('role','alert');
      message.textContent = error.message;
      field.append(message);
      const input=field.querySelector('input,select,textarea');
      input?.setAttribute('aria-invalid','true');
      input?.setAttribute('aria-describedby',message.id);
      input?.focus();
    }
    else if (feedback) {
      feedback.textContent = 'Save failed. '+error.message;
      feedback.hidden = false;
    } else toast('Save failed. '+error.message);
  } finally {
    submit.disabled = false;
    submit.removeAttribute('aria-busy');
    submit.innerHTML = label;
  }
}
async function submitOrder(form) {
  const data = Object.fromEntries(new FormData(form));
  for (const key of ['deliveryCharge','discount','advance']) data[key] = paise(data[key]);
  for (const key of ['designOrder','bulkOrder','confirmDuplicate']) data[key] = data[key] === 'on';
  data.lines = Array.from(form.querySelectorAll('.cake-line'), fieldset => {
    const line = Object.fromEntries(Array.from(fieldset.querySelectorAll('input,select'), input => [input.name,input.value]));
    return { ...line, quantity: Number(line.quantity), price: paise(line.price) };
  });
  const photo=form.elements.photo?.files[0];
  delete data.photo;
  data.draftVersion=Number(form.dataset.draftVersion||0);
  data.requestId = form.dataset.request;
  data.sendToProduction = true;
  if(form.dataset.kind==='shop')data.shopDispatch=true;
  try {
    const order = await api('/api/orders',{data});
    showOrder(order);
    if(photo) {
      try { await upload(photo,'design'); await openOrder(order.id); }
      catch(error) {toast(order.number+' saved. Photo upload failed: '+error.message);}
    }
    await refresh();
    toast(order.number+' · Sent to Production.');
  } catch (error) {
    if (error.status === 409 && error.message.startsWith('Possible duplicate')) form.querySelector('#duplicate-confirm').hidden = false;
    throw error;
  }
}
async function upload(file, kind) {
  if (!file?.size) throw new Error('Select an image before uploading.');
  if (file.size > 4_194_304) throw new Error('The file exceeds 4 MB.');
  return api('/api/orders/' + detailOrder.id + '/evidence?kind=' + kind,{file});
}
async function submitAction(form, submitter) {
  const { action, item, request, version, workVersion } = form.dataset;
  const data = Object.fromEntries(new FormData(form));
  for (const key of ['checked','confirmed','checks','qc','packingItems','packingMaterials','packingHandover',...pickupFields.map(([key])=>key)]) data[key] = data[key] === 'on';
  for(const k of ['quantity','short'])if(k in data)data[k]=Number(data[k]);
  if (data.amount) data.amount = paise(data.amount);
  if (data.photo?.size) {
    if (!form.dataset.uploaded) form.dataset.uploaded = (await upload(data.photo,'delivery')).id;
    data.evidenceId = form.dataset.uploaded;
  }
  delete data.photo;
  const order = await api('/api/orders/' + detailOrder.id + '/actions',{data:{ ...data, action, lineId:item, paymentId:item, requestId:request, version:Number(version), ...(workVersion && {workVersion:Number(workVersion)}) }});
  showOrder(order);
  await refresh();
  if (action === 'assign' || action === 'reassign') toast('Sent to '+order.rider_name+' · My Deliveries');
  else if (action === 'submit') toast(order.number+' · Sent to Production.');
  else if (action === 'line_ready' && (order.status==='ready' || order.state.shopDispatch)) toast(order.number+' · Ready in Packing.');
  else if (action === 'verify' && order.state.type === 'delivery') {
    if(submitter?.name!=='verifyOnly') actionForm('assign','');
    toast('Packing verified. Choose a rider, then select Send to Delivery.');
  }
  else if (action === 'edit_booking' && order.status==='ready') toast('Revision saved. Record and verify packing before dispatch.');
  else if (action === 'edit_payment') toast('Payment corrected. Awaiting Admin verification.');
  else toast('Order updated.');
}
async function refresh(quiet = false) {
  if (refreshRunning || !user || tvPending || tv.isActive()) return;
  refreshRunning = true;
  try {
    const next = await api('/api/workspace',{signal:AbortSignal.timeout(10000)});
    if(next.accountId!==user.id || next.workspaceRole!==user.role || next.workspaceDemo!==context.workspaceDemo)
      return await reloadWorkspaceAccount();
    if(JSON.stringify(context.scopes.map(s=>[s.brand_id,s.branch_id]))!==JSON.stringify(next.scopes.map(s=>[s.brand_id,s.branch_id]))) {
      ezzu.clear();
      mountEzzu();
    }
    if (user.role==='rider') ezzu.riderOrders(next.orders);
    showConnection('Live');
    if(next.deviceNotifications && !controller())void deliverDeviceAlerts(next.alerts,user.id);
    if(controller() && ['home','alerts','sync','operations'].includes(current) && Date.now()-lastControlRefresh>30000)
      void loadControl(current,true);
    document.querySelector('#sync-warning')?.remove();
    if(current==='invoices')void loadInvoices(false,next.orders);
    if(current==='stock'&&!dialog.open)void loadStock();
    if (quiet && JSON.stringify(next) === JSON.stringify(context)) {
      if (renderQueued && !dialog.open) { renderQueued = false; render({ preserve:true }); }
      return;
    }
    if(quiet && current==='settings' && app.querySelector('form[data-editing]')) return;
    const previousVersions=new Map(context.orders.map(o=>[o.id,o.version]));
    changedRows.push(...next.orders.filter(order=>previousVersions.get(order.id)!==order.version).map(order=>order.id));
    if(current==='reports') analyticsCache=null;
    context = next;
    if (sound) {
      const ready = context.alerts.filter(alert => alert.type === 'ready' && !alert.acknowledged && !rang.has(alert.id));
      if (ready.length) {
        ready.forEach(alert => rang.add(alert.id));
        const oscillator = sound.createOscillator(), volume = sound.createGain();
        oscillator.frequency.value = 630;
        volume.gain.value = .16;
        oscillator.connect(volume).connect(sound.destination);
        oscillator.start();
        volume.gain.exponentialRampToValueAtTime(.001,sound.currentTime + .36);
        oscillator.stop(sound.currentTime + .38);
      }
    }
    if(quiet && dialog.open) {
      renderQueued=true;
      const invoicePanel=dialog.querySelector('[data-invoice]');
      if (user.role === 'rider' && detailOrder && dialog.querySelector('#action-form,.detail-top,[data-invoice]') &&
          !next.orders.some(order => order.id === (invoicePanel?.dataset.invoice || detailOrder.id))) {
        detailOrder = null;
        delete dialog.dataset.returnOrder;
        dialog.close();
        dialog.replaceChildren();
        toast('This delivery is no longer assigned to you.');
        return;
      }
      const displayed=invoicePanel || dialog.querySelector('.detail-top');
      const shown=invoicePanel?.dataset.invoice || (displayed && detailOrder?.id);
      if (shown && next.orders.find(o=>o.id===shown)?.version!==previousVersions.get(shown)) {
        try {
          if (invoicePanel) await openInvoice(shown,null,invoicePanel);
          else {
            const fresh=await api('/api/orders/'+encodeURIComponent(shown));
            if (dialog.open && displayed.isConnected) {
              const position=dialog.scrollTop;
              const action=dialog.contains(document.activeElement)?document.activeElement.dataset.click:null;
              showOrder(fresh);
              dialog.scrollTop=position;
              if(action)dialog.querySelector('[data-click="'+CSS.escape(action)+'"]')?.focus({preventScroll:true});
            }
          }
        } catch(error) {
          if ([403,404].includes(error.status) && displayed.isConnected) {
            detailOrder=null;
            dialog.close();
            dialog.replaceChildren();
          } else throw error;
        }
      }
    }
    else render({ preserve:true });
  } catch (error) {
    if (error.status === 401 && !tv.isActive()) await signedOut();
    else if(error.status!==423 && error.name!=='AbortError'){
      showConnection(navigator.onLine ? 'Reconnecting' : 'Offline');
      if(!document.querySelector('#sync-warning'))app.querySelector('.mast')?.insertAdjacentHTML('afterend','<p class="feedback" id="sync-warning" role="status">Updates paused. Showing the last confirmed records.</p>');
      if(!quiet)toast(error.message);
    }
  } finally { refreshRunning = false; }
}
function animateChangedRows() {
  const changed = new Set(changedRows);
  changedRows = [];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const row of app.querySelectorAll('[data-order-row]')) {
    if (changed.has(row.dataset.orderRow)) row.animate([{ opacity:.55, transform:'translateY(-5px)' }, { opacity:1, transform:'none' }], motion.update);
  }
}
function nav(target) {
  if (destinationLabel(user.role,target)) {
    analyticsCache=null;analyticsPending=null;
    current = target;
    filters = {};
    menuOpen = false;
    render({ slide:true });
    revealWorkspace();
    if(controller())void loadControl(target);
    if(target==='invoices')void loadInvoices(true);
    if (target === 'stock') void loadStock();
    document.querySelector('#content h1')?.setAttribute('tabindex','-1');
    document.querySelector('#content h1')?.focus();
  }
}
document.addEventListener('click', async event => {
  const control = event.target.closest('button');
  if (!control) return;
  const { click, order, demo: demoLogin, tv: tvAction } = control.dataset;
  if (tvAction === 'fullscreen') return tv.fullscreen();
  if (tvAction === 'unlock') return openUnlock();
  if (tv.isActive() || tvPending) {
    if (click === 'close' && dialog.open) dialog.close();
    return;
  }
  if (demoLogin) {
    const form = document.querySelector('#login-form');
    form.elements.username.value = demoLogin;
    form.elements.password.value = demo.password;
    form.querySelector('button[type="submit"],button:not([type])').focus();
    return;
  }
  if (order) return openOrder(order);
  if (!click) return;
  const [action, ...params] = click.split(':');
  try {
    switch (action) {
      case 'report-problem': problemForm(params[0]); break;
      case 'my-bug-reports': await showBugReports(false,params[0]); break;
      case 'ezzu-support': await showEzzuSupport(); break;
      case 'bug-reports': if(user.role==='admin'||controller()) await showBugReports(true); break;
      case 'my-account':
        openDialog('My Account',rowBox('Signed in as',user.name,names[user.role])+button('Change Password','change-password','primary'));
        break;
      case 'change-password': passwordForm(); break;
      case 'notification-settings': notificationSettings();break;
      case 'notifications-allow':
        if(notificationStatus()==='Off'&&context.deviceNotifications){
          let permission=Notification.permission;
          if(permission==='default')permission=await Notification.requestPermission();
          browserAlertFailure=false;
          writeDevice(deviceKey(),permission==='granted');
          writeDevice(deviceKey()+':seen',context.alerts.map(a=>a.id));
          notificationSettings();
        }
        break;
      case 'notifications-off':writeDevice(deviceKey(),false);notificationSettings();break;
      case 'notification-alerts':dialog.close();nav('alerts');break;
      case 'install-dismiss':writeDevice('accadio-install-dismissed',true);render({preserve:true});break;
      case 'install-app':
        if(installOffer){
          const offer=installOffer;installOffer=null;
          await offer.prompt();const choice=await offer.userChoice;
          if(choice.outcome==='dismissed')writeDevice('accadio-install-dismissed',true);
          if(user && !dialog.open)render({preserve:true});
        }else openDialog('Install ACCADIO','<p>Chrome or Edge: open the browser menu and select Install app or Install ACCADIO if available.</p><p>Safari on iPhone or iPad: tap Share, then Add to Home Screen.</p>');
        break;
      case 'control-health':await loadControl('home',true);break;
      case 'control-ezzu':{
        const result=await api('/api/control/ezzu',{data:{}});
        controllerHealth={...controllerHealth,assistant:result.state==='connected'?'Provider reached':ezzuReplyStatus({mode:'unavailable',providerDiagnostic:result.diagnostic,providerStatus:result.state}),providerCheckedAt:result.checkedAt};
        void deliverDeviceAlerts(controllerIssues(),user.id);
        render({preserve:true});break;
      }
      case 'control-order':await openControlOrder(params[0]);break;
      case 'control-preview-exit':dialog.close();nav('home');break;
      case 'control-audit':await openControlAudit();break;
      case 'owner-account': await ownerAccount(); break;
      case 'staff-access': await showStaffAccess(); break;
      case 'staff-invite': staffForm('invite'); break;
      case 'staff-edit': staffForm('edit',params[0]); break;
      case 'staff-reset': staffForm('reset',params[0]); break;
      case 'copy-password-link': {
        const link=dialog.querySelector('#staff-password-link');
        link.select();
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(link.value);
          toast('Link copied.');
        }
        break;
      }
      case 'reserve-lot': reserveLot(params[0]); break;
      case 'nav': nav(params[0]); break;
      case 'filter': nav('orders'); filters = { state: params[0], day: params[1] === 'all' ? '' : context.today }; render(); break;
      case 'invoice-retry': await loadInvoices(true);break;
      case 'clear-filters': filters = {}; render(); if(current==='invoices')void loadInvoices();break;
      case 'dispatch-order': {
        const order = await api('/api/orders/'+encodeURIComponent(params[0]));
        showOrder(order);
        if (canPack() && order.status === 'verified' && order.state.type === 'delivery') actionForm('assign','');
        break;
      }
      case 'order': await openOrder(params[0]); break;
      case 'save-draft': await saveBookingDraft(); break;
      case 'saved-reports': await openReports();break;
      case 'save-report': {
        const url=new URL(app.querySelector('a[href^="/api/analytics-export"]').href);
        openDialog('Save report file','<form class="form" id="save-report" data-request="'+crypto.randomUUID()+'" data-query="'+esc(url.searchParams.toString())+'">'+text('Report name','label','required maxlength="100"')+select('File format','format',[['pdf','PDF'],['xlsx','Excel (.xlsx)']])+settingsFeedback+'<button class="btn primary">Save file</button></form>');break;
      }
      case 'remove-report': {
        const item=(await api('/api/saved-reports')).find(r=>r.id===params[0]);
        if(item)removalForm('report',item.id,item.label);break;
      }
      case 'remove-order': removalForm('order',detailOrder.id,detailOrder.number,detailOrder.version);break;
      case 'remove-draft': {
        const d=context.manageableDrafts.find(d=>d.id===params[0]);if(d)removalForm('draft',d.id,d.customer||'Untitled booking',d.version);break;
      }
      case 'resume-booking': await resumeBooking(params[0]);break;
      case 'fund-new': newFund();break;
      case 'fund-verify': await api('/api/customer-funds',{data:{action:'verify',id:params[0]}});await refresh();break;
      case 'asset': case 'shift': shiftForm(params[0],params[1]);break;
      case 'invoice': await openInvoice(params[0],control);break;
      case 'new-branch': newForm('shop'); break;
      case 'new': newForm(); break;
      case 'stock-new': stockLotForm(); break;
      case 'stock-edit': stockLotForm(params[0]); break;
      case 'stock-allocate': await stockAllocationForm(params[0]); break;
      case 'release-stock-order':
        await openOrder(params[0]);
        if(detailOrder?.id===params[0])await stockAllocationForm(params[1]);
        break;
      case 'open-tv': await enterTv(true); break;
      case 'close': if(dialog.dataset.returnOrder)await openOrder(dialog.dataset.returnOrder);else dialog.close(); break;
      case 'back-order': await openOrder(detailOrder.id); break;
      case 'action': actionForm(params[0],params[1]); break;
      case 'upload-design': uploadForm(); break;
      case 'menu':
        menuOpen = !menuOpen;
        render({preserve:true});
        app.querySelector(menuOpen ? '.mobile-nav-close' : '.menu-button')?.focus({preventScroll:true});
        break;
      case 'refresh': await refresh(); if(controller())await loadControl(current,true); if (current === 'stock') await loadStock(); if (current==='invoices')await loadInvoices(true); break;
      case 'signout':
        await api('/api/sign-out',{data:{}});
        await signedOut();
        break;
      case 'add-line': {
        const lines = document.querySelector('#cake-lines');
        if (lines.children.length >= 12) return toast('An order can contain up to 12 items.');
        const form=lines.closest('form');
        const itemTemplate=form.dataset.kind?index=>branchLine(index,form.dataset.kind==='shop'):newLine;
        lines.insertAdjacentHTML('beforeend',itemTemplate(lines.children.length + 1));
        updateBooking(form);
        lines.lastElementChild.querySelector('input').focus();
        break;
      }
      case 'remove-line':
        control.closest('fieldset').remove();
        updateBooking(dialog.querySelector('form'));
        Array.from(document.querySelectorAll('#cake-lines legend')).forEach((legend,index) => { legend.textContent = (legend.closest('form').dataset.kind?'Item ':'Cake ')+(index+1); });
        break;
      case 'ack':
        await api('/api/alerts/ack',{data:{alertId:params.join(':')}});
        await refresh();
        break;
      case 'sound':
        if (!sound) {
          sound = new AudioContext();
          await sound.resume();
          await refresh();
        } else {
          await sound.close();
          sound = null;
          render();
        }
        break;
    }
  } catch (error) { if (error.status !== 423 && error.name !== 'AbortError') toast(error.message); }
});
document.addEventListener('change', event => {
  const field = event.target;
  if(field.form?.id==='staff-access-form' && field.form.dataset.action==='invite' && field.name==='role' && field.value==='controller')
    field.form.elements.name.value='Web Controller';
  if(field.form?.id==='control-preview-form' && field.name==='role')field.form.querySelector('.preview-rider').hidden=field.value!=='rider';
  if(field.form?.id==='control-operations' && field.name==='queue'){filters.queue=field.value;render({preserve:true});}
  if(field.name==='branchId' && field.form?.id==='shift-form')shiftOptions(field.form);
  if (field.id === 'brand-filter') { selectedBrand = field.value; selectedBranch = ''; render(); }
  if (field.id === 'branch-filter') { selectedBranch = field.value; render(); }
  if(current==='invoices'&&['brand-filter','branch-filter'].includes(field.id))void loadInvoices();
  if (field.form?.id === 'tv-settings') updateTvPreferences(field.form);
  if (field.form?.id === 'stock-lot-form' && field.name === 'brandId') {
    const options = context.scopes.filter(item => item.brand_id === field.value);
    field.form.elements.branchId.replaceChildren(...options.map(item => new Option(item.branch,item.branch_id)));
  }
  if (field.form?.id === 'new-form' && field.form.dataset.kind!=='shop' && field.name === 'brand') {
    const options = context.scopes.filter(item => item.brand_id === field.value);
    for (const key of ['bookingBranch','branch']) field.form.elements[key].replaceChildren(
      ...(field.form.dataset.kind==='branch' && key==='bookingBranch'?[new Option('Choose receiving branch','')]:[]),
      ...options.map(item => new Option(item.branch,item.branch_id)));
  }
  if(field.form?.id==='thermal-settings' && field.name==='paper')
    field.form.elements.usable.value=Number(field.value)-8;
  if(field.form?.id==='new-form') updateBooking(field.form);
  if (field.form?.id === 'action-form' && field.name === 'photo') delete field.form.dataset.uploaded;
});
document.addEventListener('input',event=>{if(event.target.form?.matches('#business-settings,#thermal-settings,#assistant-settings,#location-defaults,#create-location,.directory-form'))event.target.form.dataset.editing='true';if(event.target.form?.id==='new-form')updateBooking(event.target.form);});
document.addEventListener('submit', event => {
  const form = event.target;
  if(form.id==='fund-form'){event.preventDefault();return runForm(form,async()=>{
    const data=Object.fromEntries(new FormData(form));const scope=context.scopes.find(s=>s.brand_id+'|'+s.branch_id===data.scope);
    await api('/api/customer-funds',{data:{...data,brand:scope.brand_id,branch:scope.branch_id,amount:paise(data.amount),action:'report',id:form.dataset.request}});
    dialog.close();await refresh();
  });}
  if(form.id==='shift-form'){event.preventDefault();return runForm(form,()=>submitShift(form));}
  if (form.id === 'login-form') return logInForm(event);
  event.preventDefault();
  if(form.id==='control-defaults')return runForm(form,async()=>{
    await api('/api/control/defaults',{data:{enabled:form.elements.enabled.value==='on'}});
    await refresh();toast('Notification default saved.');
  });
  if(form.id==='control-preview-form')return runForm(form,async()=>{
    const choice=Object.fromEntries(new FormData(form));
    const result=await api('/api/control/preview',{data:choice});
    controlPreviewOpen=true;
    openDialog('View as '+names[choice.role],'<p>Read-only · Signed in as '+esc(user.name)+'</p>'+button('Exit','control-preview-exit','primary')+controlTable(result.orders));
  });
  if(form.id==='ezzu-provider-test')return runForm(form,async()=>{
    const result=await api('/api/ezzu/support',{data:{action:'test-provider'}});
    form.querySelector('#ezzu-provider-result').textContent=result.state==='connected'?'Connection verified.':
      ezzuReplyStatus({mode:'unavailable',providerStatus:result.state,providerDiagnostic:result.diagnostic});
  });
  if(form.matches('.ezzu-source-form')) return runForm(form,async()=>{
    const data={...Object.fromEntries(new FormData(form)),action:form.dataset.action,id:form.dataset.id,
      verified:Boolean(form.elements.verified?.checked)};
    await api('/api/ezzu/support',{data});
    await showEzzuSupport();
    toast('Assistant sources updated.');
  });
  if(form.id==='problem-form') return runForm(form,async()=>{
    const multipart=new FormData(form);
    multipart.set('screen',form.dataset.screen);
    multipart.set('requestId',form.dataset.request);
    const result=await api('/api/bug-reports',{multipart});
    const ticket=result.id.slice(0,8).toUpperCase();
    if(form.dataset.ezzu) ezzu.ticket(result.id);
    openDialog('Report submitted','<p>Your ticket number is <strong>'+esc(ticket)+'</strong>.</p>'+
      button('View ticket status','my-bug-reports:'+esc(result.id),'primary'));
    toast('Report submitted · '+ticket);
  });
  if(form.matches('.bug-status-form')) return runForm(form,async()=>{
    await api('/api/bug-reports/'+encodeURIComponent(form.dataset.id)+'/status',{data:Object.fromEntries(new FormData(form))});
    await showBugReports(true);toast('Report status saved.');
  });
  if(form.matches('.directory-form')) return runForm(form,async()=>{
    await api('/api/setup-directory',{data:{...Object.fromEntries(new FormData(form)),kind:form.dataset.kind,id:form.dataset.id,expectedHours:form.dataset.expectedHours}});
    delete form.dataset.expectedHours;
    delete form.dataset.editing;await refresh();toast('Directory saved.');
  });
  if(form.id==='home-search'){
    const q=form.querySelector('input').value.trim();nav('orders');filters={q};render();return;
  }
  if(form.id==='create-location')return runForm(form,async()=>{
    const f=Object.fromEntries(new FormData(form)),[anchorBrand,anchorBranch]=JSON.parse(f.anchor);
    await api('/api/locations',{data:{...f,anchorBrand,anchorBranch,requestId:form.dataset.request}});
    delete form.dataset.editing;await refresh();toast('Directory updated. Assign staff under Users & Roles.');
  });
  if(form.id==='location-defaults')return runForm(form,async()=>{
    const [brand,branch]=JSON.parse(form.elements.scope.value||'["",""]');
    await api('/api/location-defaults',{data:{brand,branch,deadline:form.elements.deadline.value}});
    delete form.dataset.editing;await refresh();toast('Defaults saved.');
  });
  if(form.id==='save-report') return runForm(form,async()=>{
    await api('/api/saved-reports',{data:{requestId:form.dataset.request,filters:Object.fromEntries(new URLSearchParams(form.dataset.query)),...Object.fromEntries(new FormData(form))}});
    await openReports();toast('Report file saved.');
  });
  if(form.id==='record-removal')return runForm(form,async()=>{
    const {id,request,kind,version}=form.dataset;
    await api('/api/record-removal',{data:{kind,id,version:Number(version),requestId:request,...Object.fromEntries(new FormData(form))}});
    if(kind==='report')await openReports();else {dialog.close();await refresh();}
    toast('Record deleted.');
  });
  if(form.id==='assistant-settings') return runForm(form,async()=>{
    const displayName=event.submitter?.name==='restore'?'Ezzu AI':form.elements.displayName.value;
    await api('/api/assistant-name',{data:{displayName}});delete form.dataset.editing;await refresh();toast('Display name saved.');
  });
  if(form.id==='thermal-settings') return runForm(form,async()=>{
    await api('/api/printing',{data:Object.fromEntries(new FormData(form))});
    await refresh();toast('Printing settings saved.');
  });
  if(form.id==='business-settings') return runForm(form,async()=>{
    await api('/api/business-settings',{data:Object.fromEntries(new FormData(form))}); delete form.dataset.editing;await refresh();toast('Settings saved.');
  });
  if(form.id==='business-logo-form') return runForm(form,async()=>{
    const shop=form.elements.shop?.value;
    await api('/api/business-logo'+(shop?'?shop='+encodeURIComponent(shop):''),{file:form.elements.logo.files[0]});
    await refresh();
    toast('Business logo saved.');
  });
  if(form.id==='owner-profile-form') return runForm(form,async()=>{
    const saved=await api('/api/account/owner',{data:Object.fromEntries(new FormData(form))});
    user={...user,name:saved.name};
    render({preserve:true});
    toast('Owner profile saved.');
  });
  if(form.id==='password-change-form') return runForm(form,async()=>{
    await api('/api/account/password',{data:Object.fromEntries(new FormData(form))});
    dialog.close();
    toast('Password changed. Other sessions signed out.');
  });
  if(form.id==='password-link-form') return runForm(form,async()=>{
    await api('/api/password-link',{data:{...Object.fromEntries(new FormData(form)),token:form.dataset.token}});
    demo=await api('/api/demo');
    showLogin();
    toast('Password saved. Sign in with your new password.');
  });
  if(form.id==='staff-access-form') return runForm(form,async()=>{
    const fields=new FormData(form);
    const {action,id,version}=form.dataset;
    const result=await api('/api/staff-access',{data:{...Object.fromEntries(fields),action,id,version,
      active:fields.has('active'),scopes:fields.getAll('scopes').map(value=>JSON.parse(value))}});
    await refresh();
    if (result.resetToken) {
      const link=new URL('/',location.origin);
      link.hash='password='+result.resetToken;
      openDialog(action==='invite'?'Invitation link':'Password reset link',
        '<p>Share this one-time link privately with the staff member. It expires in one hour.</p>'+
        '<label>One-time link<input id="staff-password-link" readonly value="'+esc(link.href)+'"></label>'+
        '<div class="line-actions">'+button('Copy link','copy-password-link','primary')+button('Back to Staff &amp; Access','staff-access')+'</div>');
    } else {
      await showStaffAccess();
      toast('Staff details and access saved.');
    }
  });
  if (form.id === 'stock-lot-form') return runForm(form, () => saveStockLot(form));
  if (form.id === 'stock-allocation-form') return runForm(form, () => saveStockAllocation(form));
  if (form.id === 'tv-unlock-form') return runForm(form, () => unlock(form));
  if (form.id === 'tv-settings') return enterTv(true).catch(error => toast(error.message));
  if (form.id === 'filter-form') { filters = Object.fromEntries(new FormData(form)); render(); if(current==='invoices')void loadInvoices(); }
  if (form.id === 'new-form') runForm(form, () => submitOrder(form));
  if (form.id === 'action-form') runForm(form, () => submitAction(form,event.submitter));
  if (form.id === 'upload-form') runForm(form, async () => {
    await upload(form.elements.photo.files[0],'design');
    await openOrder(detailOrder.id);
    toast('Private design photo attached.');
  });
});
document.addEventListener('keydown', event => {
  if (!dialog.open && menuOpen && event.key === 'Escape') { menuOpen = false; render(); }
});
function eligibleFunds(order) {
  return (context.funds||[]).filter(f=>f.customer===order.state.customer&&f.brand_id===order.brand_id&&f.branch_id===order.booking_branch&&f.verified_at&&f.available>0);
}
function fundsPanel() {
  const rows=context.funds.filter(f=>(!selectedBrand||f.brand_id===selectedBrand)&&(!selectedBranch||f.branch_id===selectedBranch));
  return `<section class="panel"><div class="panel-head"><h2>Customer advances</h2>${button('Record advance','fund-new','secondary')}</div>
    <div class="panel-body">${rows.map(f=>`<div class="info-block"><strong>${esc(f.customer)} · ${money(f.amount)}</strong><span>${esc(f.reference)} · ${f.verified_at?money(f.available)+' available to allocate':'Pending verification'}</span>
    ${!f.verified_at?button('Verify advance','fund-verify:'+esc(f.id)):''}</div>`).join('')||empty('No customer advances recorded.')}</div></section>`;
}
function newFund() {
  openDialog('Record customer advance',`<form id="fund-form" class="form" data-request="${crypto.randomUUID()}">${select('Brand and booking branch','scope',context.scopes.map(s=>[s.brand_id+'|'+s.branch_id,s.brand+' · '+s.branch]))}
    ${text('Customer invoice name','customer','required maxlength="120"')}${text('Amount (₹)','amount','type="number" required min=".01" step=".01"')}
    ${select('Receipt method','method',paymentOptions)}${text('Company receipt reference','reference','required maxlength="120"')}
    <p class="feedback" hidden></p><button class="btn primary" type="submit">Record advance</button></form>`);
}
const sopFields=[['phoneUsable','Company phone selected and usable'],['vehicleSelected','Vehicle selected'],
  ['boxClean','Delivery box clean'],['vehicleFuelChecked','Vehicle condition and fuel checked'],
  ['handoversReviewed','Pending deliveries and cash handovers reviewed']];
const pickupFields=[['pickupSlip','Delivery slip matches this order'],['pickupItems','Items and accessories match the slip'],
  ['pickupAddress','Address and recipient match the slip'],['pickupAmount','Collection amount matches the slip']];
function shiftView() {
  const s=context.shifts;
  const rows=s.records.filter(r=>!selectedBranch || r.branch_id===selectedBranch);
  const active=rows.find(r=>!r.ended_at);
  const admin=user.role==='admin';
  const table=rows.length?`<div class="table-scroll"><table><thead><tr><th>Rider / date</th><th>Phone / vehicle</th><th>Start / end (IST)</th><th>Handover</th></tr></thead><tbody>${rows.map(r=>
    `<tr><td>${esc(r.rider)}<small class="row-secondary">${esc(r.day)}</small></td><td>${esc(r.phone)}<small class="row-secondary">${esc(r.vehicle)}</small></td><td>${fmtTime(r.started_at)} · ${r.ended_at?fmtTime(r.ended_at):'Active'}</td><td>${esc(r.handover||'—')}</td></tr>`).join('')}</tbody></table></div>`:empty('No shifts recorded.');
  if(admin) return headings('Rider shifts','Company phones, vehicles and shift handovers.')+
    `<section class="panel"><div class="panel-head"><h2>Shift register</h2>${button('Add asset','asset:add','primary','plus')}</div>${table}</section>
      <section class="panel"><div class="panel-head"><h2>Company assets</h2></div><div class="panel-body">${s.assets.filter(a=>!selectedBranch||a.branch_id===selectedBranch).map(a=>
        `<div class="info-block"><strong>${esc(a.label)} · ${esc(a.kind)}</strong><span>${esc(a.branch_id)} · ${a.busy?'In use':'Available'}</span>${!a.busy?'<div class="line-actions">'+button('Rename','asset:rename:'+esc(a.id))+button('Retire','asset:retire:'+esc(a.id))+'</div>':''}</div>`).join('')||empty('Add a company phone and vehicle to start shifts.')}</div></section>`;
  const held=s.cash.reduce((n,r)=>n+r.held,0);
  const outstanding=s.orders.reduce((n,r)=>n+r.outstanding,0);
  const delivered=context.orders.filter(o=>o.state.delivery?.at && new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(o.state.delivery.at))===context.today).length;
  const shiftDescription=active?active.phone+' · '+active.vehicle:'Choose your company phone and vehicle before starting.';
  return (current==='home'?dailyCover('My Shift',shiftDescription):headings('My Shift',esc(shiftDescription)))+
    `<section class="panel"><div class="panel-head"><div><h2>${active?'On shift':'Off shift'}</h2>${active?'<p>Started '+fmtTime(active.started_at)+' IST · <span data-elapsed="'+esc(active.started_at)+'"></span></p>':''}</div>
    <div class="line-actions">${active?button(sopFields.every(([key])=>active.sop?.[key])?'Review shift checklist':'Complete shift checklist','shift:sop','secondary')+button('Swap assets','shift:swap')+button('End shift','shift:end','primary'):button('Start shift','shift:start','primary')}</div></div>
    <div class="panel-body detail-grid">${rowBox('Open deliveries',String(outstanding))}${rowBox('Delivered today',String(delivered))}${rowBox('Cash to hand over',money(held))}</div></section>
    ${current==='shift'?'<section class="panel"><div class="panel-head"><h2>Shift history</h2></div>'+table+'</section>':''}`;
}
function shiftForm(action,assetId) {
  const s=context.shifts, asset=s.assets.find(a=>a.id===assetId), active=s.records.find(r=>!r.ended_at);
  const branchList=uniqueBy(context.scopes,'branch_id').map(x=>[x.branch_id,x.branch]);
  const admin=user.role==='admin', branchId=asset?.branch_id||(!admin&&active?.branch_id)||selectedBranch||'';
  const title={start:'Start shift',sop:'Save shift checklist',swap:'Swap assets',end:'End shift',add:'Add asset',retire:'Retire asset',rename:'Rename asset'}[action];
  let fields=select('Branch','branchId',[['','Choose branch'],...branchList],branchId);
  if(admin) {
    if(action==='add')fields+=select('Asset type','kind',[['phone','Company phone'],['vehicle','Vehicle']]);
    if(action!=='retire')fields+=text('Asset label / registration','label','required maxlength="100" value="'+esc(asset?.label||'')+'"');
    else fields+='<p>Retire '+esc(asset.label)+' from future shifts?</p>';
  } else {
    if(['start','swap'].includes(action))fields+=select('Company phone','phoneId',[])+select('Vehicle','vehicleId',[]);
    if(['swap','end'].includes(action))fields+=area(action==='swap'?'Reason for swap':'Handover for open deliveries','reason',action==='swap'?'required maxlength="400"':'maxlength="400"');
    if(['start','sop'].includes(action))fields+='<fieldset class="form"><legend>Shift checklist</legend>'+sopFields.map(([key,label])=>check(label,key,active?.sop?.[key]?'checked':'')).join('')+
      '<label>Issue to report (optional)<textarea name="issue" maxlength="400">'+esc(active?.sop?.issue||'')+'</textarea></label></fieldset>'+
      (active?.sop?.checkedAt?'<p>Last saved by '+esc(active.sop.checkedBy)+' · '+fmtStamp(active.sop.checkedAt)+'</p>':'');
    fields+='<p>'+s.orders.reduce((n,r)=>n+r.outstanding,0)+' open deliveries · '+money(s.cash.reduce((n,r)=>n+r.held,0))+' cash to hand over</p>';
  }
  openDialog(title,`<form id="shift-form" data-request="${crypto.randomUUID()}" data-action="${action}" data-asset="${esc(assetId||'')}" data-shift="${esc(active?.id||'')}" data-version="${active?.version||0}" class="form">${fields}
    <p class="feedback" hidden></p><button class="btn primary" type="submit">${title}</button></form>`);
  const form=dialog.querySelector('form');
  form.elements.branchId.required=true;
  if(asset||(!admin && active))form.elements.branchId.disabled=true;
  shiftOptions(form);
}
function shiftOptions(form) {
  for(const kind of ['phone','vehicle']) {
    const field=form.elements[kind+'Id'];if(!field)continue;
    const active=context.shifts.records.find(r=>r.id===form.dataset.shift);
    const own=active?.[kind+'_id'];
    const assets=context.shifts.assets.filter(a=>a.kind===kind&&a.branch_id===form.elements.branchId.value&&(!a.busy||a.id===own));
    field.replaceChildren(new Option('Choose '+kind,''),...assets.map(a=>new Option(a.label,a.id)));
    field.value=own||'';field.required=true;
  }
}
async function submitShift(form) {
  const data=Object.fromEntries(new FormData(form));
  for(const [key] of sopFields)data[key]=data[key]==='on';
  await api('/api/shifts',{data:{...data,branchId:form.elements.branchId.value,requestId:form.dataset.request,
    action:form.dataset.action,assetId:form.dataset.asset,shiftId:form.dataset.shift,version:Number(form.dataset.version)}});
  dialog.close();await refresh();toast('Saved.');
}
function invoiceLink(order) {
  return order.invoice_number && user.role!=='production' ? button('View Invoice · '+esc(order.invoice_number),'invoice:'+esc(order.id),'ghost','print'):'';
}
async function openInvoice(id,trigger,previousPanel=null) {
  const fromOrder=dialog.open && (dialog.querySelector('.detail-top') || dialog.dataset.returnOrder);
  const data=await api('/api/invoices/'+encodeURIComponent(id));
  if(tvPending||tv.isActive()||(previousPanel && (!dialog.open || !previousPanel.isConnected)))return;
  const d=data.currentDocument||data.document;
  openDialog(esc(d.invoice_number),`<section class="details-section" data-invoice="${esc(id)}">
    <div class="line-actions">${documentLinks({id},'invoice')}${button('View order','order:'+esc(id))}</div>
    ${data.previewHtml}
    <details><summary>Payment entries</summary>
    ${data.entries.map(p=>`<div class="info-block"><strong>${p.kind==='handover'?'Cash handover':p.kind==='refund'?'Company refund':esc(p.method.toUpperCase())+' receipt'} · ${money(p.amount)}</strong><span>${p.verified_at?'Verified':'Pending'} · ${esc(p.reference)}</span></div>`).join('')}
    </details>
    ${data.versions?.length>1?'<details><summary>Invoice versions</summary>'+data.versions.map(v=>'<div class="info-block"><strong>Revision '+v.revision+'</strong><span>'+esc(v.reason)+'</span>'+
      '<div class="line-actions">'+documentLinks({id},'invoice',true,String(v.revision))+'</div></div>').join('')+'</details>':''}</section>`);
  dialog.classList.add('invoice-drawer');dialog.scrollTop=0;
  dialog.dataset.returnOrder=fromOrder?id:'';
  if(trigger && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const r=trigger.getBoundingClientRect();
    dialog.animate([{transform:'translateX(32px)',clipPath:'inset('+Math.max(0,Math.min(innerHeight*.85,r.y))+'px 0 0 0)',opacity:.45},{transform:'none',clipPath:'inset(0)',opacity:1}],motion.drawer);
  }
}
let reportData=null,reportKey='',invoiceRefresh=null,invoiceLoadError='';
function reportQuery() {return new URLSearchParams({...filters,branch:selectedBranch,brand:selectedBrand}).toString();}
async function loadInvoices(force=false,orders=context.orders) {
  const key=reportQuery();
  const token=JSON.stringify([user.id,key,orders.map(order=>[order.id,order.version])]);
  if(!force&&invoiceRefresh?.token===token)return;
  invoiceRefresh?.controller.abort();
  const controller=new AbortController(), refresh={token,controller};
  invoiceRefresh=refresh;
  const timer=setTimeout(()=>controller.abort(),12000);
  try {
    const result=await api('/api/invoice-report?'+key,{signal:controller.signal});
    if(invoiceRefresh===refresh&&current==='invoices'&&key===reportQuery()){
      const changed=JSON.stringify(result.rows)!==JSON.stringify(reportData?.rows)||key!==reportKey||invoiceLoadError;
      reportKey=key;reportData=result;invoiceLoadError='';if(changed)render({preserve:true});
    }
  } catch(error) {
    if(invoiceRefresh===refresh&&current==='invoices'&&key===reportQuery()&&!tv.isActive()){
      invoiceLoadError=error.name==='AbortError'?'The invoice report took too long.':error.message;
      render({preserve:true});
    }
  } finally {clearTimeout(timer);}
}
function invoiceView() {
  const fields=`<form id="filter-form" class="filters">${text('From','from','type="date" value="'+esc(filters.from)+'"')}${text('Until','until','type="date" value="'+esc(filters.until)+'"')}
    ${select('Payment status','status',[['','All'],['due','Due'],['paid','Paid'],['pending','Pending verification']],filters.status)}
    ${select('Receipt method','method',[['','All methods'],...paymentOptions],filters.method)}${text('Invoice, order, customer or receipt','ref','value="'+esc(filters.ref)+'"')}
    ${select('Booking counter','counter',[['','All booking locations'],...uniqueBy(context.scopes,'branch_id').map(s=>[s.branch_id,s.branch])],filters.counter)}
    <button class="btn primary" type="submit">Apply</button>${button('Clear','clear-filters','ghost')}</form>`;
  const r=reportKey===reportQuery()?reportData:null;
  const exports=r?'<div class="line-actions report-actions">'+['pdf','xlsx'].map(f=>'<a class="btn secondary" href="/api/invoice-report?'+esc(reportQuery())+'&amp;format='+f+'">'+(f==='pdf'?'Export PDF':'Export Excel (.xlsx)')+'</a>').join('')+'</div>':'';
  return headings('Invoice report','Issued documents and current verified balances.')+fields+exports+
    (invoiceLoadError?'<div class="line-actions" role="status">'+esc(invoiceLoadError)+button('Retry','invoice-retry')+'</div>':'')+(r?
    `<div class="metrics">${Object.entries({total:'Billed',paid:'Verified paid',pending:'Pending verification',due:'Due'}).map(([k,label])=>metric('money',label,money(r.totals[k]),'')).join('')}</div>
    <section class="panel"><div class="panel-head"><h2>${r.rows.length} invoice${r.rows.length===1?'':'s'}</h2></div>
    ${r.rows.length?'<div class="table-scroll mobile-records"><table><thead><tr><th>Invoice</th><th>Order</th><th>Issued</th><th>Paid</th><th>Due</th></tr></thead><tbody>'+r.rows.map(o=>'<tr><td data-label="Invoice">'+invoiceLink({id:o.order_id,invoice_number:o.number})+'</td><td data-label="Order">'+esc(o.reference)+'</td><td data-label="Issued">'+fmtStamp(o.issued_at)+'</td><td data-label="Paid">'+money(o.paid)+'</td><td data-label="Due">'+money(o.due)+'</td></tr>').join('')+'</tbody></table></div>':empty('No matching invoices.')}</section>`:invoiceLoadError?'':empty('Loading invoices…'));
}

const stockLineMatchesProduct=line=>!line.product || (/^(?:custom |design )?cake$/i.test(line.product) &&
  /^(?:cake|cakes|piece|pieces|pcs?)$/i.test(line.unit) && Boolean(line.weight));
function lotChoices(lot) {
  const key = s => s.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase();
  const weightKey=s=>key(s).replaceAll(' ','');
  const choices = [];
  for (const o of allOrders()) {
    if (o.state.type==='branch' || !['submitted','preparing','ready','verified'].includes(o.status) || o.state.needsAck ||
        o.brand_id !== lot.brand_id || o.branch_id !== lot.branch_id) continue;
    const through = [context.today,o.due_at.slice(0,10)].sort()[1];
    if (lot.expires_on < through || lot.available<=0) continue;
    for (const line of o.state.lines) {
      if (!stockLineMatchesProduct(line) || line.transfer?.sent || key(line.flavour)!==key(lot.flavour) || weightKey(line.weight)!==weightKey(lot.weight) ||
          stock.reservations.some(r=>r.order_id===o.id && r.line_id===line.id)) continue;
      // Keep the existing first-expiring-batch policy for the selected quantity.
      const earlier = stock.lots.slice(0,stock.lots.indexOf(lot)).filter(l =>
        l.brand_id===lot.brand_id && l.branch_id===lot.branch_id && l.expires_on>=through &&
        key(l.flavour)===key(line.flavour) && weightKey(l.weight)===weightKey(line.weight));
      const min=1+Math.max(0,...earlier.map(l=>l.available));
      const max=Math.min(line.quantity,lot.available);
      if(min<=max) choices.push({o,line,min,max});
    }
  }
  return choices;
}
function reservationBlock(lot) {
  if(lot.expires_on<context.today)return 'Expired';
  if(lot.available<=0)return 'Out of Stock';
  return '';
}
function reserveLot(id) {
  if(!canPack())return;
  const lot=stock?.lots.find(item=>item.id===id);
  if(!lot)return toast('This batch is no longer available. Refresh Ready Stock.');
  const details=rowBox(esc(lot.batch_reference),lot.flavour+' · '+lot.weight,'Expiry '+lot.expires_on+' · Available '+lot.available);
  const reason=reservationBlock(lot);
  const choices=reason?[]:lotChoices(lot);
  if(!choices.length){
    openDialog('Reserve for Order',details+empty(reason||'No matching orders available.'));
    return;
  }
  openDialog('Reserve for Order','<form id="reserve-row" class="form">'+details+
    select('Order line','choice',choices.map(({o,line},i)=>[String(i),o.number+' · '+line.flavour+' × '+line.quantity]))+
    text('Quantity','quantity','type="number" required')+
    '<p id="reservation-remaining" aria-live="polite"></p><p class="feedback" hidden></p><button class="btn primary">Confirm reservation</button></form>');
  const f=dialog.querySelector('form'), qty=f.elements.quantity, requestId=crypto.randomUUID();
  function showRemaining(){f.querySelector('#reservation-remaining').textContent = (lot.available-Number(qty.value))+' cakes available after reservation.';}
  function selectLine(){const {min,max}=choices[f.elements.choice.value];qty.min=min;qty.max=max;qty.value=max;showRemaining();}
  qty.addEventListener('input',showRemaining);
  selectLine(); f.elements.choice.onchange=selectLine;
  f.onsubmit=e=>{e.preventDefault();e.stopPropagation();runForm(f,async()=>{
    const {o,line}=choices[f.elements.choice.value];
    await api('/api/orders/'+o.id+'/ready-stock',{data:{lotId:id,lineId:line.id,version:o.version,quantity:Number(qty.value),confirmed:true,requestId}});
    dialog.close();await refresh();await loadStock();toast('Cakes reserved.');
  });};
}
function stockView() {
  const scopes = headings('Ready Stock','Review released batches and the cakes already reserved against order lines.');
  const action = user.role === 'production' ? button('+ Add Ready Stock','stock-new','primary','plus') : '';
  const lots = stock?.lots.filter(lot => (!selectedBrand || lot.brand_id === selectedBrand) && (!selectedBranch || lot.branch_id === selectedBranch));
  return scopes + `<section class="panel"><div class="panel-head"><h2>Finished cake lots</h2>${action}</div>
    ${!stock ? empty('Loading ready stock…') : stock.error ? empty('Ready stock could not be loaded. Use Refresh to try again.') : !lots.length ? empty('No finished cake lots in this view.') :
      `<div class="table-scroll mobile-records stock-records"><table><thead><tr><th>Batch / cake</th><th>Brand / branch</th><th>Expiry</th><th>Available</th><th>Reserved</th><th scope="col">Actions</th></tr></thead><tbody>
      ${lots.map(lot => {
        const reservations = stock.reservations.filter(item => item.lot_id === lot.id);
        const reason=reservationBlock(lot);
        const expired=reason==='Expired';
        const actions=canPack() ? (reason ? '<span class="status">'+reason+'</span>' :
          button('Reserve for Order','reserve-lot:'+esc(lot.id),'primary')) :
          user.role==='production' && lot.editable ? button('Edit batch','stock-edit:'+esc(lot.id)) : '';
        return `<tr><td data-label="Batch / cake"><strong>${esc(lot.batch_reference)}</strong><span class="row-secondary">${esc(lot.flavour)} · ${esc(lot.weight)} · ${esc(lot.maker)}</span></td>
          <td data-label="Brand / branch">${esc(lot.brand)}<span class="row-secondary">${esc(lot.branch)}</span></td>
          <td data-label="Expiry">${esc(lot.expires_on)}${expired ? '<span class="row-secondary">Expired</span>' : ''}</td>
          <td data-label="Available"><strong>${expired ? 0 : lot.available}</strong><span class="row-secondary">${lot.quantity} released</span></td>
          <td data-label="Reserved"><strong>${lot.reserved}</strong>${reservations.map(item => {
            const order=allOrders().find(o=>o.id===item.order_id);
            const releasable=canPack() && order && ['submitted','preparing','ready','verified','hold'].includes(order.status) &&
              !order.state.lines.find(l=>l.id===item.line_id)?.transfer?.sent;
            return `<div class="stock-allocation"><button class="order-link" type="button" data-order="${esc(item.order_id)}">${esc(item.reference)}</button><span class="row-secondary">${item.quantity} × ${esc((item.current_inscription ?? item.inscription) || 'No inscription')}</span>${releasable ? button('Release Reservation',
              'release-stock-order:'+esc(item.order_id)+':'+esc(item.line_id)) : ''}</div>`;
          }).join('')}</td>
          <td data-label="Actions">${actions || '—'}</td></tr>`;
      }).join('')}</tbody></table></div>`}</section>`;
}
let stockLoad;
async function loadStock() {
  if(stockLoad)return stockLoad;
  const epoch=accessEpoch;
  const request=(async()=>{
    let next;
    try {next=await api('/api/ready-stock',{signal:AbortSignal.timeout(12000)});}
    catch(error) {
      if(error.status===423||error.name==='AbortError')return;
      next={lots:[],reservations:[],error:true};
    }
    if(epoch!==accessEpoch||JSON.stringify(stock)===JSON.stringify(next))return;
    stock=next;
    if(current==='stock'){
      if(dialog.open)renderQueued=true; else render({preserve:true});
    }
  })();
  stockLoad=request;
  try {await request;} finally {if(stockLoad===request)stockLoad=null;}
}
function stockLotForm(lotId) {
  const lot = lotId && stock?.lots.find(item=>item.id===lotId && item.editable);
  if (user.role!=='production' || (lotId && !lot)) return;
  const brands = uniqueBy(context.scopes,'brand_id').map(item => [item.brand_id,item.brand]);
  const brand = lot?.brand_id || selectedBrand || (brands.some(([id])=>id==='accadio')?'accadio':brands[0]?.[0]);
  const branches = context.scopes.filter(item => item.brand_id === brand).map(item => [item.branch_id,item.branch]);
  const expiry = context.defaults?.expiryDays ? dateInIST(new Date(Date.now()+context.defaults.expiryDays*86400000)) : '';
  openDialog(lot ? 'Edit batch' : '+ Add Ready Stock',`<form id="stock-lot-form" class="form" data-request="${crypto.randomUUID()}" data-lot="${esc(lot?.id)}" data-version="${esc(lot?.version)}"><div class="field-grid">
    ${lot ? rowBox('Brand and branch',lot.brand,lot.branch) : select('Brand','brandId',brands,brand)+select('Shop','branchId',branches,selectedBranch||'central')}
    ${text('Batch reference','batch','required maxlength="90"')}${text('Flavour','flavour','required maxlength="80"')}
    ${text('Weight','weight','required maxlength="35" placeholder="e.g. 1 kg"')}${text('Quantity released','quantity','required type="number" min="1" max="500"')}
    ${text('Expiry date (IST)','expiry','required type="date" min="' + esc(context.today) + '" value="'+expiry+'"')}
    ${check('I recorded the actual batch and completed the quality check','qc','required')}</div>
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">${lot ? 'Save batch' : 'Release to Ready Stock'}</button></div></form>`);
  if (lot) {
    const form = dialog.querySelector('#stock-lot-form');
    form.dataset.brand = lot.brand_id;
    form.dataset.branch = lot.branch_id;
    for (const [key,value] of Object.entries({batch:lot.batch_reference,flavour:lot.flavour,weight:lot.weight,quantity:lot.quantity,expiry:lot.expires_on}))
      form.elements[key].value = value;
  }
}
async function saveStockLot(form) {
  const fields = Object.fromEntries(new FormData(form));
  if (form.dataset.lot) Object.assign(fields,{lotId:form.dataset.lot,version:form.dataset.version,brandId:form.dataset.brand,branchId:form.dataset.branch});
  await api('/api/ready-stock',{data:{...fields,quantity:Number(fields.quantity),qc:fields.qc === 'on',requestId:form.dataset.request}});
  dialog.close();
  await loadStock();
  toast(form.dataset.lot ? 'Ready Stock batch updated.' : 'Finished batch released.');
}
async function stockAllocationForm(lineId) {
  const order = detailOrder;
  const line = order?.state.lines.find(item => item.id === lineId);
  if (!line) return;
  openDialog('Ready stock', '<p>Loading eligible lots…</p>');
  try {
    const {active,lots} = await api('/api/orders/' + order.id + '/ready-stock?line=' + encodeURIComponent(lineId));
    const option = lots[0];
    const details = `<div class="info-block"><strong>${esc(line.flavour)} · ${esc(line.weight)} × ${line.quantity}</strong><span>${esc(line.inscription || 'No inscription')}</span></div>`;
    if (!(active || option)) {
      openDialog('Ready stock', details + '<p>No eligible batch can cover this line.</p>' + button('Back to order','back-order','ghost'));
      return;
    }
    const lot = active || option;
    openDialog(active ? 'Release Reservation' : 'Reserve ready cakes',
      `<form id="stock-allocation-form" class="form" data-request="${crypto.randomUUID()}" data-version="${order.version}"
        data-item="${esc(lineId)}" data-allocation="${esc(lot.id)}" data-release="${Boolean(active)}">${details}
        ${rowBox('Batch',lot.batch_reference,active ? active.quantity+' reserved' : 'First-expiring eligible batch · ' + option.expires_on)}
        ${active ? area('Reason for release','reason','required maxlength="220"') : check('Confirm flavour, weight and quantity for this order line','confirmed','required')}
        <p class="feedback" aria-live="polite" hidden></p><div class="line-actions">
        <button type="submit" class="btn primary">${active ? 'Release Reservation' : 'Reserve cakes'}</button>${button('Back to order','back-order','ghost')}</div></form>`);
  } catch (error) {
    if (!tv.isActive() && error.name !== 'AbortError') openDialog('Ready stock',`<p class="feedback">${esc(error.message)}</p>`);
  }
}
async function saveStockAllocation(form) {
  const data = Object.fromEntries(new FormData(form));
  const { request,version,item,allocation,release } = form.dataset;
  const releasing = release === 'true';
  const orderId = detailOrder.id;
  await api('/api/orders/' + orderId + (releasing ? '/release-stock' : '/ready-stock'),{data:{
    ...data, confirmed:data.confirmed === 'on', requestId:request,version:Number(version),lineId:item,
    [releasing ? 'reservationId' : 'lotId']:allocation
  }});
  await openOrder(orderId);
  await refresh();
  if (current === 'stock') await loadStock();
  toast(releasing ? 'Reservation released.' : 'Cakes reserved.');
}
function riderTimeline(currentStatus, previous) {
  const steps = [['assigned','Assigned'],['picked_up','Picked up'],['out','Dispatched'],['arrived','Arrived'],['delivered','Delivered']];
  const index = currentStatus === 'completed' ? 4 : steps.findIndex(([key]) => key === currentStatus);
  if (index < 0) return '';
  return `<ol class="rider-timeline" aria-label="Delivery progress">${steps.map(([, label], position) =>
    `<li class="${position <= index ? 'reached' : ''} ${position === index && previous && previous !== currentStatus ? 'rider-step-change' : ''}" ${position === index ? 'aria-current="step"' : ''}><span aria-hidden="true">${position < index ? icon('check') : ''}</span>${label}</li>`).join('')}</ol>`;
}
function controls(form) {
  if (!form) return [];
  return Array.from(form.elements)
    .filter(field => field.name && ['INPUT','SELECT','TEXTAREA'].includes(field.tagName) && !['password','file','button','submit'].includes(field.type))
    .map(field => ({ name:field.name, value:field.value, checked:field.type === 'checkbox' ? field.checked : undefined }));
}
function fillControls(form, snapshot = []) {
  const used = new Set();
  for (const saved of snapshot) {
    const input = Array.from(form.elements).find(field => !used.has(field) && field.name === saved.name && !['file','password'].includes(field.type));
    if (!input) continue;
    used.add(input);
    input.value = saved.value;
    if (input.type === 'checkbox') input.checked = Boolean(saved.checked);
    if (form.id === 'new-form' && ['brand','branch'].includes(input.name)) input.dispatchEvent(new Event('change', { bubbles:true }));
  }
}
function saveView() {
  const active = document.activeElement;
  const focus = active?.id && app.contains(active) ? ['id',active.id] :
    active?.name && app.contains(active) ? ['name',active.name] :
    active?.dataset.order && app.contains(active) ? ['data-order',active.dataset.order] :
    active?.dataset.click && app.contains(active) ? ['data-click',active.dataset.click] : null;
  const selection=typeof active?.selectionStart==='number' ? [active.selectionStart,active.selectionEnd,active.selectionDirection] : null;
  return { focus, selection, homeQuery:document.querySelector('#home-query')?.value, y:window.scrollY, fields:controls(document.querySelector('#filter-form')),
    tables:Array.from(app.querySelectorAll('.table-scroll'), wrapper => wrapper.scrollLeft) };
}
function restoreView(saved, { focus = true } = {}) {
  const search=document.querySelector('#home-query');
  if(search && saved.homeQuery!==undefined) search.value=saved.homeQuery;
  const filter = document.querySelector('#filter-form');
  if (filter) fillControls(filter, saved.fields);
  if (focus && saved.focus) {
    const [attr,value] = saved.focus;
    if (['id','name','data-order','data-click'].includes(attr)) {
      const target=app.querySelector('[' + attr + '="' + CSS.escape(value) + '"]');
      target?.focus({preventScroll:true});
      if(saved.selection && typeof target?.selectionStart==='number')target.setSelectionRange(...saved.selection);
    }
  }
  if (saved.tables) app.querySelectorAll('.table-scroll').forEach((wrapper,index) => { wrapper.scrollLeft = saved.tables[index] ?? 0; });
  window.scrollTo(0, saved.y ?? 0);
}
function displayBranches() {
  return uniqueBy(context.scopes, 'branch_id').map(item => [item.branch_id,item.branch]);
}
function tvSettings() {
  const settings = tvPreferences();
  const branches = displayBranches();
  return headings('TV Mode','Show a branch’s live order queue on the laptop and its mirrored TV.') +
    `<section class="panel tv-settings"><div class="panel-head"><div><h2>Mirrored display</h2><p>Opening the board locks the Admin workspace until you sign in again.</p></div></div>
    <form id="tv-settings" class="form panel-body">
      ${select('Display branch','branchId',branches,settings.branchId || selectedBranch)}
      ${check('Open TV Mode after inactivity','enabled',settings.enabled ? 'checked' : '')}
      ${text('Idle minutes','minutes','type="number" min="1" max="120" inputmode="numeric" required value="' + settings.minutes + '"')}
      <div><button class="btn primary" type="submit">${icon('tv')} Open TV Mode</button></div>
      <p class="row-secondary">Set your laptop to mirror its display. The board opens in this tab.</p>
    </form></section>`;
}
function updateTvPreferences(form) {
  const value = Number(form.elements.minutes.value);
  if (!Number.isInteger(value) || value < 1 || value > 120) return;
  try { saveTvPreferences({ minutes:value, enabled:form.elements.enabled.checked, branchId:form.elements.branchId.value }); }
  catch { toast('This browser cannot save idle display preferences.'); }
  lastActivity = Date.now();
}
function snapshotDraft() {
  const form = dialog.querySelector('form');
  if (!dialog.open || !['new-form','action-form','upload-form','stock-allocation-form'].includes(form?.id)) return null;
  return {
    form:form.id, kind:form.dataset.kind, workVersion:form.dataset.workVersion, fields:controls(form), version:Number(form.dataset.version) || null,
    draftVersion:form.dataset.draftVersion, request:form.dataset.request, uploaded:form.dataset.uploaded,
    allocation:form.dataset.allocation, release:form.dataset.release,
    lines:form.querySelectorAll('.cake-line').length, action:form.dataset.action, item:form.dataset.item,
    duplicate:form.querySelector('#duplicate-confirm')?.hidden === false,
    hadFile:Array.from(form.querySelectorAll('input[type=file]')).some(input => input.files.length),
    orderId:detailOrder?.id ?? null, dialogScroll:dialog.scrollTop, focused:document.activeElement?.name,
    current, selectedBrand, selectedBranch, filters, view:saveView()
  };
}
async function restoreDraft() {
  let draftId;
  try { draftId = sessionStorage.getItem(tvDraftStorage); } catch { return; }
  if (!draftId || user?.role !== 'admin') return;
  try {
    const { draft, photo } = await api('/api/tv/draft/restore',{data:{draftId}});
    sessionStorage.removeItem(tvDraftStorage);
    if (!draft) return;
    if (destinationLabel('admin',draft.current)) current = draft.current;
    if (current === 'stock') void loadStock();
    selectedBrand = draft.selectedBrand;
    selectedBranch = draft.selectedBranch;
    filters = draft.filters;
    render();
    restoreView(draft.view,{ focus:false });
    if (draft.form === 'new-form') {
      newForm(draft.kind);
      const lines = dialog.querySelector('#cake-lines');
      for (let index = 2; index <= Math.min(12, draft.lines); index++) lines.insertAdjacentHTML('beforeend',draft.kind?branchLine(index,draft.kind==='shop'):newLine(index));
    } else if (draft.orderId) {
      await openOrder(draft.orderId);
      if (!detailOrder || tv.isActive()) return;
      if (draft.form === 'action-form' && actions[draft.action]) actionForm(draft.action,draft.item);
      if (draft.form === 'upload-form') uploadForm();
      if (draft.form === 'stock-allocation-form') await stockAllocationForm(draft.item);
    }
    const form = dialog.querySelector('form');
    if (!form || form.id !== draft.form) return;
    if (draft.form === 'stock-allocation-form' && (form.dataset.allocation !== draft.allocation || form.dataset.release !== draft.release)) {
      const feedback = form.querySelector('.feedback');
      feedback.textContent = 'The eligible batch changed during TV Mode. Review the current batch before confirming.';
      feedback.hidden = false;
      return;
    }
    fillControls(form,draft.fields);
    if(form.id==='new-form') {if(draft.draftVersion) form.dataset.draftVersion=draft.draftVersion;updateBooking(form);}
    if (draft.request) form.dataset.request = draft.request;
    if (draft.uploaded) form.dataset.uploaded = draft.uploaded;
    if (draft.version) form.dataset.version = draft.version;
    if(draft.workVersion)form.dataset.workVersion=draft.workVersion;
    if (draft.duplicate) form.querySelector('#duplicate-confirm').hidden = false;
    if (photo && form.elements.photo) {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(photo.encoded), character => character.charCodeAt(0));
      transfer.items.add(new File([bytes],photo.name,{type:photo.type}));
      form.elements.photo.files = transfer.files;
    }
    dialog.scrollTop = draft.dialogScroll;
    if (draft.focused) form.querySelector('[name="' + CSS.escape(draft.focused) + '"]')?.focus({ preventScroll:true });
    const feedback = form.querySelector('.feedback');
    if (draft.version && draft.version !== detailOrder?.version) {
      feedback.textContent = 'The order changed during TV Mode. Review the current order before submitting.';
      feedback.hidden = false;
    } else if (draft.hadFile && !draft.uploaded && !photo) {
      feedback.textContent = 'Select your attachment again to continue.';
      feedback.hidden = false;
    }
  } catch (error) { if (error.name !== 'AbortError' && error.status !== 423) toast('Could not restore the unfinished form.'); }
}
function privacyShield(visible) {
  if (visible) document.querySelector('#privacy-shield').textContent = 'Checking access…';
  document.documentElement.classList.toggle('privacy-shielded', visible);
  app.inert = visible;
  dialog.inert = visible;
  mountEzzu();
}
function clearWorkspace() {
  controllerHealth=null;controllerOrders=[];lastControlRefresh=0;browserAlertFailure=false;controlPreviewOpen=false;
  if(location.pathname==='/control')history.replaceState(null,'','/');
  ezzu.clear();
  reportData=null;reportKey='';invoiceLoadError='';invoiceRefresh?.controller.abort();invoiceRefresh=null;
  user = null;
  context = null;
  stock = null;
  stockLoad=null;
  demo = null;
  detailOrder = null;
  selectedBrand = '';
  selectedBranch = '';
  filters = {};
  current = 'home';
  menuOpen = false;
  renderQueued = false;
  changedRows = [];
  sound?.close().catch(() => {});
  sound = null;
  rang.clear();
  notice.textContent = '';
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
  app.replaceChildren();
}
function showLockedTv() {
  if (tv.isActive()) return;
  accessEpoch++;
  tvPending = false;
  tvExpired = false;
  clearWorkspace();
  tv.show();
  privacyShield(false);
  window.scrollTo(0,0);
}
function broadcastTvChange() {
  try { localStorage.setItem(tvSignal, crypto.randomUUID()); } catch { /* Other tabs also check the server. */ }
}
async function enterTv(manual) {
  if (user?.role !== 'admin' || tvPending || tv.isActive()) return;
  const settingsForm = document.querySelector('#tv-settings');
  if (settingsForm) updateTvPreferences(settingsForm);
  const branches = displayBranches();
  const configured = settingsForm?.elements.branchId.value || tvPreferences().branchId;
  const branchId = branches.find(([id]) => id === configured)?.[0] || selectedBranch || branches[0]?.[0];
  if (!branchId) throw new Error('Choose a display branch in your scope.');
  const draft = snapshotDraft();
  const draftId = draft ? crypto.randomUUID() : null;
  if (draftId) {
    try { sessionStorage.setItem(tvDraftStorage,draftId); }
    catch { throw new Error('This browser cannot remember the unfinished form.'); }
  }
  if (manual) tv.setFullscreenIntent();
  tvPending = true;
  accessEpoch++;
  privacyShield(true);
  try {
    const file = draft && dialog.querySelector('input[type=file]')?.files[0];
    const data = draft ? { branchId,draft,draftId } : { branchId };
    if (file && !draft.uploaded) {
      const multipart = new FormData();
      multipart.append('payload',JSON.stringify(data));
      multipart.append('attachment',file);
      await api('/api/tv/enter',{multipart});
    } else await api('/api/tv/enter',{data});
    showLockedTv();
    broadcastTvChange();
  } catch (error) {
    if (tv.isActive()) return;
    tvPending = false;
    tv.cancelFullscreenIntent();
    if (error.status >= 400 && error.status < 500) {
      if (draftId) sessionStorage.removeItem(tvDraftStorage);
      privacyShield(false);
    } else {
      await checkAccess(true);
      if (tv.isActive()) { broadcastTvChange(); return; }
      if (draftId && !app.inert) sessionStorage.removeItem(tvDraftStorage);
    }
    throw error;
  }
}
function openUnlock() {
  openDialog('Unlock Admin', `<form class="form" id="tv-unlock-form"><p>Sign in with the administrator account that opened this display.</p>
    ${credentialFields()}<p class="feedback" aria-live="polite" hidden></p>
    <div class="line-actions"><button type="submit" class="btn primary">Sign in and unlock</button>${button('Back to display','close','ghost')}</div></form>`);
}
async function unlock(form) {
  const credentials = Object.fromEntries(new FormData(form));
  if (tvExpired) {
    const signedIn = await api('/api/sign-in',{ data:credentials });
    if (signedIn.mode !== 'tv') {
      if (signedIn.role !== 'admin') {
        await api('/api/sign-out',{data:{}});
        throw new Error('Use the administrator account that opened TV Mode.');
      }
      return unlockWorkspace(signedIn);
    }
  }
  const profile = await api('/api/tv/unlock',{data:credentials});
  broadcastTvChange();
  await unlockWorkspace(profile);
}
async function unlockWorkspace(profile) {
  accessEpoch++;
  tv.leave();
  privacyShield(true);
  try {
    user = profile;
    current = 'home';
    lastActivity = Date.now();
    [context,demo] = await Promise.all([api('/api/workspace'),api('/api/demo')]);
    render();
    privacyShield(false);
    await restoreDraft();
  } catch (error) {
    if (!tv.isActive()) {
      privacyShield(false);
      await signedOut();
    }
    throw error;
  }
}
async function reloadWorkspaceAccount() {
  accessEpoch++;
  clearWorkspace();
  privacyShield(false);
  await start();
}
async function signedOut() {
  accessEpoch++;
  clearWorkspace();
  privacyShield(false);
  try { demo = await api('/api/demo'); }
  catch { demo = null; }
  showLogin();
}
async function checkAccess(covered = false) {
  if (tvPending || (!tv.isActive() && user?.role !== 'admin')) return;
  if (covered) privacyShield(true);
  if (checkingAccess) { checkAgain ||= covered; return; }
  checkingAccess = true;
  try {
    const profile = await api('/api/me',{signal:AbortSignal.timeout(5000)});
    if (tv.isActive()) await unlockWorkspace(profile);
    else privacyShield(false);
  } catch (error) {
    if (error.status === 401 && !tv.isActive()) await signedOut();
    else if (error.status === 401 || error.status === 423 || tv.isActive()) privacyShield(false);
    else if (covered) {
      document.querySelector('#privacy-shield').textContent = 'Waiting to verify your Admin session…';
    }
  } finally {
    checkingAccess = false;
    if (checkAgain) { checkAgain = false; void checkAccess(true); }
  }
}
async function start() {
  try {
    const resetToken=new URLSearchParams(location.hash.slice(1)).get('password');
    if (resetToken) {
      history.replaceState(null,'',location.pathname+location.search);
      return passwordForm(resetToken);
    }
    user = await api('/api/me').catch(error => {
      if ([401,423].includes(error.status)) return null;
      throw error;
    });
    if (tv.isActive()) return;
    demo = await api('/api/demo');
    if (!user) return showLogin();
    if(controller() && location.pathname!=='/control')history.replaceState(null,'','/control'+location.search);
    context = await api('/api/workspace');
    render();
    revealWorkspace();
    await restoreDraft();
    if(controller())void loadControl('home');
    else await openScannedOrder();
    if(new URLSearchParams(location.search).has('alerts')){history.replaceState(null,'',location.pathname);nav('alerts');}
  } catch (error) {
    if (!tv.isActive()) app.innerHTML = `<main id="content" class="starting"><p class="feedback">${esc(error.message)}</p><p><a href="/">Reload ACCADIO</a></p></main>`;
  }
}
function checkIdle() {
  if (user?.role !== 'admin' || tvPending || document.hidden || dialog.querySelector('button[type="submit"]:disabled')) return;
  const preferences = tvPreferences();
  if (preferences.enabled && Date.now() - lastActivity >= preferences.minutes * 60_000) {
    lastActivity = Date.now();
    void enterTv(false).catch(error => toast(error.message));
  }
}
for (const event of ['pointerdown','pointermove','touchstart','keydown','input','scroll']) {
  document.addEventListener(event, () => { lastActivity = Date.now(); }, { passive:true, capture:true });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && user?.role === 'admin') privacyShield(true);
  else if (!document.hidden) {
    void checkAccess(true);
    void refresh(true);
  }
});
window.addEventListener('pagehide', () => { if (user?.role === 'admin') privacyShield(true); });
window.addEventListener('pageshow', event => { if (event.persisted) void checkAccess(true); });
window.addEventListener('popstate', () => { void checkAccess(true); });
window.addEventListener('storage', event => { if (event.key === tvSignal) void checkAccess(true); });
dialog.addEventListener('close', () => {
  if(controlPreviewOpen) {
    controlPreviewOpen=false;
    if(controller())void api('/api/control/preview',{data:{exit:true}}).catch(()=>toast('Could not record the workspace exit.'));
  }
  mountEzzu();
  ezzu.updateContext();
  observeWorkspace(preserve);
  if (renderQueued && !tv.isActive() && !tvPending) { renderQueued = false; render({ preserve:true }); }
});
window.addEventListener('offline',()=>showConnection('Offline'));
window.addEventListener('online',()=>{showConnection('Reconnecting');void refresh(true);});
dialog.addEventListener('cancel',event=>{if(dialog.dataset.returnOrder){event.preventDefault();void openOrder(dialog.dataset.returnOrder);}});
setInterval(()=>{
  const elapsed=app.querySelector('[data-elapsed]');
  if(elapsed)elapsed.textContent=Math.max(0,Math.floor((Date.now()-Date.parse(elapsed.dataset.elapsed))/60000))+' min elapsed';
  checkIdle();
},1000);
setInterval(() => { if (user?.role === 'admin' || tv.isActive()) void checkAccess(); }, 5000);
setInterval(() => { if (!document.hidden) void refresh(true); }, 2000);
start();

const mouseArrow = document.querySelector('#mouse-arrow');
const mouseDisplay = matchMedia('(any-hover:hover) and (any-pointer:fine) and (forced-colors:none)');
if (mouseArrow.showPopover) {
  let frame=0, x=0, y=0, target=null;
  const hideArrow = () => {
    cancelAnimationFrame(frame);
    frame=0;
    target=null;
    document.documentElement.classList.remove('custom-mouse');
    if (mouseArrow.matches(':popover-open')) mouseArrow.hidePopover();
  };
  function paintArrow(){
    frame=0;
    mouseArrow.style.transform='translate3d('+(x-2)+'px,'+(y-2)+'px,0)';
    if (!mouseArrow.matches(':popover-open')){
      mouseArrow.showPopover();
      document.documentElement.classList.add('custom-mouse');
    }
  }
  function positionArrow(event) {
    if (!mouseDisplay.matches || event.pointerType !== 'mouse') return hideArrow();
    if(target!==event.target){
      if(event.target.closest('input,textarea,select,[contenteditable],:disabled,[aria-disabled=true]')) return hideArrow();
      target=event.target;
      mouseArrow.classList.toggle('over-control',Boolean(target.closest('a,button,[role=button],summary')));
    }
    mouseArrow.classList.toggle('pressed',Boolean(event.buttons));
    x=event.clientX;
    y=event.clientY;
    if(!frame) frame=requestAnimationFrame(paintArrow);
  }
  document.addEventListener('pointerup',positionArrow,{passive:true});
  document.addEventListener('pointermove',positionArrow,{passive:true});
  document.addEventListener('pointerdown',positionArrow,{passive:true});
  document.documentElement.addEventListener('pointerleave',hideArrow);
  document.addEventListener('keydown',hideArrow);
  document.addEventListener('visibilitychange',hideArrow);
  document.addEventListener('fullscreenchange',hideArrow);
  document.querySelector('#dialog').addEventListener('toggle',hideArrow);
  window.addEventListener('blur',hideArrow);
  mouseDisplay.addEventListener('change',hideArrow);
}
