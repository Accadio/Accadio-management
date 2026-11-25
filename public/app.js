import { createTv, tvPreferences, saveTvPreferences } from '/tv.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const notice = document.querySelector('#notice');
const names = { admin: 'Admin/Owner', packing: 'Packing', production: 'Production', rider: 'Delivery Rider' };
const statusNames = {
  draft: 'Draft', submitted: 'Awaiting Production', preparing: 'In Preparation', ready: 'Prepared',
  hold: 'On Hold', verified: 'Packing Verified', assigned: 'Awaiting Pickup', picked_up: 'Picked Up',
  out: 'Dispatched', arrived: 'Arrived', delivered: 'Delivered', completed: 'Completed', failed: 'Delivery Failed',
  return_pending: 'Return Pending', returned: 'Returned'
};
const types = { delivery: 'Delivery', pickup: 'Counter Pickup', branch: 'Branch Order' };
const glyphs = {
  cake: '<path d="M3 17h18v4H3zM5 17v-5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v5M9 10V7m6 3V7m-6-3h.01m6 0h.01M5 14c2 2 4 2 7 0 3 2 5 2 7 0"/>',
  home: '<path d="m3 10 9-7 9 7v10H3zM9 20v-6h6v6"/>',
  box: '<path d="m3 7 9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10M7.5 5 17 9"/>',
  board: '<rect x="5" y="5" width="14" height="16" rx="2"/><path d="M9 3h6v4H9zm0 9h6m-6 4h6"/>',
  truck: '<path d="M2 6h12v11H2zm12 5h4l4 3v3h-8"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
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
const fmtStamp = value => value ? fmtDate(new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(value))) + ' · ' + fmtTime(value) : '—';
const status = order => '<span class="status status-' + order.status + '">' + statusNames[order.status] + '</span>';
const payStatus = order => '<span class="status status-' + (order.money.due ? 'due">Pending Payment' : 'paid">Paid') + '</span>';
const initials = str => str.split(' ').slice(0, 2).map(part => part[0]).join('');
const menu = {
  admin: [['home','home','Overview'],['orders','board','Orders'],['stock','box','Ready Stock'],['delivery','truck','Delivery'],['cash','money','Receivables & Cash'],['reports','chart','Reports & Analytics'],['alerts','bell','Alerts'],['tv','tv','TV Mode'],['settings','gear','Business Settings']],
  packing: [['home','home','Packing Home'],['orders','board','Order Queue'],['dispatch','truck','Dispatch'],['stock','box','Ready Stock'],['reports','chart','Packing Reports'],['alerts','bell','Alerts']],
  production: [['home','home','Production Home'],['orders','calendar','Production Sheet'],['branch','box','Branch Orders'],['stock','box','Ready Stock'],['reports','chart','Production Reports'],['alerts','bell','Alerts']],
  rider: [['home','home','Rider Home'],['delivery','truck','My Deliveries'],['shift','pin','Shift & GPS'],['cash','money','Cash Settlements'],['reports','chart','Reports & Analytics'],['alerts','bell','Alerts']]
};
const roleIcon = { admin: 'chart', packing: 'box', production: 'cake', rider: 'truck' };
const alertIcon = { ready: 'check', overdue: 'clock', design: 'calendar', revision: 'board', failed: 'alert', cash: 'money' };
const canPack = () => ['admin', 'packing'].includes(user.role);
let user, context, demo, current = 'home', selectedBrand = '', selectedBranch = '', detailOrder = null, menuOpen = false;
let stock, filters = {}, refreshRunning = false, noticeTimer, sound = null;
let tvPending = false, tvExpired = false, accessEpoch = 0, checkingAccess = false, checkAgain = false;
let lastActivity = Date.now(), renderQueued = false, readyMotion = [];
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
const brand = () => `<div class="brand"><span class="brand-mark">${icon('cake')}</span><div><span class="brand-word">ACCADIO</span><span class="brand-sub">The Bake Cafe</span></div></div>`;
const orderLink = order => `<button class="order-link" type="button" data-order="${esc(order.id)}">${esc(order.number)}</button>`;
const text = (label, name, attrs = '') => `<label>${label}<input name="${name}" ${attrs}></label>`;
const area = (label, name, attrs = '') => `<label class="wide">${label}<textarea name="${name}" ${attrs}></textarea></label>`;
const check = (label, name, attrs = '') => `<label class="check wide"><input type="checkbox" name="${name}" ${attrs}>${label}</label>`;
const select = (label, name, options, chosen = '') => `<label>${label}<select name="${name}">${options.map(([value, title]) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(title)}</option>`).join('')}</select></label>`;
const empty = message => `<p class="empty">${message}</p>`;
const listPart = (heading, rows, options = {}) => `<section class="panel"><div class="panel-head"><div><h2>${heading}</h2>${options.sub ? '<p>' + options.sub + '</p>' : ''}</div>${options.extra ?? ''}</div>${options.filters ?? ''}${orderTable(rows, options)}</section>`;
const alertNav = () => button('View alerts', 'nav:alerts', 'ghost');

async function api(path, options = {}) {
  const { data, file, multipart, method, signal } = options;
  const epoch = accessEpoch;
  const result = await fetch(path, {
    signal,
    method: method ?? (data || file || multipart ? 'POST' : 'GET'),
    headers: data ? { 'Content-Type': 'application/json' } : file ? { 'Content-Type': file.type } : {},
    body: data ? JSON.stringify(data) : multipart ?? file
  });
  const payload = await result.json().catch(() => ({}));
  if (epoch !== accessEpoch) throw new DOMException('The workspace changed.', 'AbortError');
  if (!result.ok) {
    if (result.status === 423 && payload.code === 'tv_locked') showLockedTv();
    const error = new Error(payload.error || 'The service could not be reached.');
    error.status = result.status;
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
      ${demo?.enabled ? `<div class="demo-accounts"><h3>Fictional demo accounts</h3><p>Choose a person to fill in their demo credentials.</p><div class="account-grid">
      ${demo.accounts.map(account => `<button type="button" class="account" data-demo="${esc(account.username)}">${icon(roleIcon[account.role])}<span><strong>${esc(account.name)}</strong><small>${account.is_owner ? 'Owner' : account.role === 'admin' ? 'Admin' : names[account.role]}</small></span></button>`).join('')}
      </div></div>` : ''}
    </section></main></div>`;
}
function logInForm(event) {
  event.preventDefault();
  const form = event.target;
  runForm(form, async () => {
    const signedIn = await api('/api/sign-in', { data: Object.fromEntries(new FormData(form)) });
    if (signedIn.mode === 'tv') return showLockedTv();
    user = signedIn;
    current = 'home';
    context = await api('/api/workspace');
    render();
    await restoreDraft();
    await openScannedOrder();
  });
}
function filterBrand(orders) {
  return orders.filter(order => (!selectedBrand || order.brand_id === selectedBrand) && (!selectedBranch || order.branch_id === selectedBranch));
}
function allOrders() { return filterBrand(context.orders); }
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
  const previousNav = slide ? app.querySelector('.nav.active')?.getBoundingClientRect().top : null;
  const items = menu[user.role];
  const active = items.find(([key]) => key === current) ?? items[0];
  const pending = visibleAlerts().length;
  const brands = uniqueBy(context.scopes, 'brand_id');
  const branches = uniqueBy(context.scopes.filter(item => !selectedBrand || item.brand_id === selectedBrand), 'branch_id');
  app.innerHTML = `<div class="shell ${menuOpen ? 'menu-open' : ''}"><button class="backdrop" type="button" data-click="menu" aria-label="Close menu" ${menuOpen ? '' : 'hidden'}></button>
    <aside class="sidebar">${brand()}
      <div><span class="sidebar-label">Workspace</span><div class="side-workspace">${icon(roleIcon[user.role])}<div><strong>${names[user.role]}</strong><span>${user.is_owner ? 'Owner access' : 'Staff access'}</span></div></div></div>
      <nav aria-label="Workspace navigation">${items.map(([key, symbol, label]) => `<button type="button" class="nav ${current === key ? 'active' : ''}" ${current === key ? 'aria-current="page"' : ''} data-click="nav:${key}"><span class="nav-indicator" aria-hidden="true"></span>${icon(symbol)}${label}${key === 'alerts' && pending ? '<span class="count">' + pending + '</span>' : ''}</button>`).join('')}</nav>
      <div class="side-foot"><div class="user-box"><span class="avatar">${esc(initials(user.name))}</span><div><strong>${esc(user.name)}</strong><small>${user.is_owner ? 'Owner' : names[user.role]}</small></div></div>
        <button class="nav" type="button" data-click="signout">${icon('exit')} Sign out</button></div>
    </aside>
    <div><header class="mast"><button type="button" class="icon-btn menu-button" aria-label="Workspace menu" aria-expanded="${menuOpen}" data-click="menu">${icon('menu')}</button>
      <div class="crumb"><span>Bakery operations</span>${icon('chevron')}<strong>${active[2]}</strong></div>
      <div class="mast-actions">${demo?.enabled ? '<span class="demo-badge">Demo</span>' : ''}
        <button type="button" class="icon-btn" aria-label="Refresh" title="Refresh" data-click="refresh">${icon('refresh')}</button>
        ${canPack() && current !== 'home' ? button('New order', 'new', 'primary', 'plus') : ''}</div>
    </header>
    <main id="content" class="main">
      <div class="context"><span class="context-date">${icon('calendar')}${fmtDate(context.today)} · IST</span>
        ${user.role !== 'rider' ? `<div class="context-tools">
          <select id="brand-filter" aria-label="Filter by brand"><option value="">All brands</option>${brands.map(item => `<option value="${esc(item.brand_id)}"${selectedBrand === item.brand_id ? ' selected' : ''}>${esc(item.brand)}</option>`).join('')}</select>
          <select id="branch-filter" aria-label="Filter by fulfilment branch"><option value="">All branches</option>${branches.map(item => `<option value="${esc(item.branch_id)}"${selectedBranch === item.branch_id ? ' selected' : ''}>${esc(item.branch)}</option>`).join('')}</select>
        </div>` : ''}
      </div>${view()}
    </main></div></div>`;
  if (saved) restoreView(saved);
  const indicator = app.querySelector('.nav.active .nav-indicator');
  if (slide && indicator && previousNav != null && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const offset = previousNav - indicator.closest('.nav').getBoundingClientRect().top;
    if (offset) indicator.animate([{ transform:'translateY(' + offset + 'px)' }, { transform:'translateY(0)' }], { duration:240, easing:'cubic-bezier(.2,.8,.2,1)' });
  }
  animateReadyRows();
}
function hero(kicker, title, description, action = '') {
  return `<section class="hero hero-${user.role}"><div><div class="hero-kicker">${icon(roleIcon[user.role])}${kicker}</div><h1>${title}</h1><p>${description}</p></div>${action}</section>`;
}
function metric(symbol, label, value, note, target) {
  const tag = target ? 'button' : 'div';
  return `<${tag} class="metric"${target ? ' type="button" data-click="' + target + '"' : ''}><div class="metric-top"><span class="metric-icon">${icon(symbol)}</span><h2>${label}</h2></div><strong>${value}</strong><small>${note}</small></${tag}>`;
}
function explicitTotals(rows) {
  return rows.reduce((sum, order) => sum + (order.money?.due ?? 0), 0);
}
function home() {
  const orders = allOrders();
  const today = orders.filter(order => order.due_at.startsWith(context.today) && order.status !== 'draft');
  const active = today.filter(order => !['completed','delivered','returned'].includes(order.status));
  const preparing = active.filter(order => order.status === 'preparing');
  const ready = active.filter(order => order.status === 'ready');
  const assigned = active.filter(order => ['assigned','picked_up','out','arrived'].includes(order.status));
  const due = orders.filter(order => ['completed','delivered'].includes(order.status) && order.money?.due);
  const studio = `<section class="panel fin-mini"><h2>Customer receivables</h2><strong>${money(explicitTotals(due))}</strong><span>${due.length} delivered order${due.length === 1 ? '' : 's'} with a balance due</span></section>`;
  const count = (symbol, label, rows, note, target) => metric(symbol, label, rows.length, note, target);
  const alertPanel = `<section class="panel"><div class="panel-head"><div><h2>Needs attention</h2><p>Open workflow alerts</p></div>${alertNav()}</div><div class="panel-body">${alertsList(visibleAlerts().slice(0, 4), false)}</div></section>`;
  if (user.role === 'rider') {
    const todo = orders.filter(order => ['assigned','picked_up','out','arrived','failed','return_pending'].includes(order.status));
    return hero('Delivery Rider', 'My route today', 'Review pickups, deliveries and cash handovers assigned to you.', button('My deliveries', 'nav:delivery', 'light', 'truck')) +
      `<div class="metrics">${count('box','Awaiting pickup',todo.filter(order => order.status === 'assigned'),'Accept custody from Packing','nav:delivery')}
      ${count('truck','On the road',todo.filter(order => ['picked_up','out','arrived'].includes(order.status)),'Deliveries in progress','nav:delivery')}
      ${count('check','Delivered today',today.filter(order => ['completed','delivered'].includes(order.status)),'Confirmed handovers','nav:reports')}
      ${metric('money','Cash held',money(orders.reduce((sum,order) => sum + order.money.cashHeld,0)),'Verified collections less handovers','nav:cash')}</div>
      <div class="page-title"><h2>My active deliveries</h2></div>${riderCards(todo)}`;
  }
  if (user.role === 'production') {
    const submitted = active.filter(order => order.status === 'submitted');
    const lineCount = active.flatMap(order => order.state.lines).filter(line => !line.ready).length;
    return hero('Production', 'Kitchen workbench', 'Accept jobs, record makers and release checked batches to Packing.', button('Production sheet', 'nav:orders', 'light', 'calendar')) +
      `<div class="metrics">${count('board','Awaiting acceptance',submitted,'Submitted by Packing','filter:submitted')}
      ${count('cake','In preparation',preparing,'Accepted kitchen orders','filter:preparing')}
      ${metric('box','Open cake lines',lineCount,'Lines waiting for a release','nav:orders')}
      ${count('check','Ready for Packing',ready,'Quality checks recorded','filter:ready')}</div>
      <div class="dashboard-grid">${listPart('Today’s production sheet', today.slice().sort((a,b) => a.due_at.localeCompare(b.due_at)), { production: true, extra: button('Open sheet','nav:orders','ghost') })}<div class="stack">${alertPanel}</div></div>`;
  }
  if (user.role === 'packing') {
    const readyPanel = listPart('Ready to Pack', ready, { empty: 'No cake orders are ready to pack.' });
    return hero('Packing', 'Packing desk', 'Book orders, check prepared cakes and coordinate dispatch.', button('New order','new','light','plus')) +
      `<div class="metrics">${count('board','Today’s orders',today,'All due orders','nav:orders')}
      ${count('cake','Ready to Pack',ready,'Prepared by Production','filter:ready')}
      ${count('truck','In delivery',assigned,'With an assigned rider','nav:dispatch')}
      ${count('check','Completed',today.filter(order => order.status === 'completed'),'Operationally closed','filter:completed')}</div>
      <div class="dashboard-grid"><div class="stack">${readyPanel}${listPart('Packing queue', active.filter(order => order.status !== 'ready').sort((a,b) => a.due_at.localeCompare(b.due_at)), { extra: button('Open queue','nav:orders','ghost') })}</div><div class="stack">${alertPanel}${studio}</div></div>`;
  }
  return hero('Admin / Owner', 'Operations overview', 'See what’s due, what’s moving and which balances need follow-up.', button('New order','new','light','plus')) +
    `<div class="metrics">${count('board','Today’s orders',today,'Due across the selected branches','nav:orders')}
    ${count('cake','In preparation',preparing,'Accepted by Production','filter:preparing')}
    ${count('truck','In delivery',assigned,'Assigned to riders','nav:delivery')}
    ${metric('money','Payment due',money(explicitTotals(due)),'Delivered orders with a balance','nav:cash')}</div>
    <div class="dashboard-grid">${listPart('Today’s orders', today.slice().sort((a,b) => a.due_at.localeCompare(b.due_at)), {
      sub: 'Cake bookings, handovers and collections', extra: button('View all orders','nav:orders','ghost') })}
      <div class="stack">${alertPanel}${studio}</div></div>`;
}
function orderTable(orders, options = {}) {
  if (!orders.length) return empty(options.empty ?? 'No orders match this view.');
  const prod = options.production;
  return `<div class="table-scroll"><table><thead><tr><th>Order</th><th>${prod ? 'Cake lines' : 'Customer / brand'}</th><th>Due</th><th>Status</th><th>${prod ? 'Maker' : 'Balance'}</th></tr></thead>
    <tbody>${orders.map(order => `<tr data-order-row="${esc(order.id)}"><td>${orderLink(order)}<span class="row-secondary">${types[order.state.type]}</span></td>
    <td>${esc(prod ? order.state.lines.map(line => line.flavour + ' · ' + line.weight + ' × ' + line.quantity).join(', ') : order.state.customer ?? order.state.recipient)}
    <span class="row-secondary">${esc(prod ? order.branch_name : order.brand_name)}</span></td><td>${fmtTime(order.due_at)}${order.due_at.startsWith(context.today) ? '' : '<span class="row-secondary">' + esc(order.due_at.slice(0,10)) + '</span>'}</td>
    <td>${status(order)}</td><td>${prod ? esc(order.state.lines.map(line => line.makerName || line.assigneeName).filter(Boolean).join(', ') || 'Unassigned') :
      `<span class="${order.money.due ? 'due-amount' : ''}">${money(order.money.due)}</span>${['delivered','completed'].includes(order.status) ? '<span class="row-secondary">' + (order.money.due ? 'Pending Payment' : 'Paid') + '</span>' : ''}`}</td></tr>`).join('')}</tbody></table></div>`;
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
    <p>${esc(order.state.address || 'Counter pickup')}${order.state.landmark ? ' · ' + esc(order.state.landmark) : ''}</p>
    <div class="delivery-meta"><span>Due ${fmtTime(order.due_at)}</span><strong>${money(order.money.due)} due</strong></div>
    ${button(order.status === 'assigned' ? 'Review pickup' : 'Open delivery','order:' + esc(order.id),'primary','truck')}
    </section>`).join('')}</div>`;
}
function headings(title, description) {
  return `<div class="page-title"><h1>${title}</h1>${description ? '<p>' + description + '</p>' : ''}</div>`;
}
function tableFilters(production, report = false) {
  return `<form id="filter-form" class="filters">
    ${text('Search','q','type="search" placeholder="Order or cake" value="' + esc(filters.q) + '"')}
    ${text(report ? 'From date' : 'Due date','day','type="date" value="' + esc(filters.day) + '"')}
    ${report ? text('To date','until','type="date" value="' + esc(filters.until) + '"') : ''}
    ${select('Status','state',[['','Any status'], ...Object.entries(statusNames)],filters.state)}
    ${production ? text('Weight','weight','placeholder="e.g. 1 kg" value="' + esc(filters.weight) + '"') + text('Due by','time','type="time" value="' + esc(filters.time) + '"') : ''}
    <button class="btn primary" type="submit">Apply</button>${button('Clear', 'clear-filters', 'ghost')}
  </form>`;
}
function applyFilters(orders, range = false) {
  return orders.filter(order => {
    const state = order.state;
    return (!filters.state || order.status === filters.state)
      && (!filters.day || (range ? order.due_at.slice(0, 10) >= filters.day : order.due_at.startsWith(filters.day)))
      && (!filters.until || order.due_at.slice(0, 10) <= filters.until)
      && (!filters.time || order.due_at.slice(11, 16) <= filters.time)
      && (!filters.weight || state.lines.some(line => line.weight.toLowerCase().includes(filters.weight.toLowerCase())))
      && (!filters.q || [order.number, state.customer, state.recipient, state.lines.map(line => line.flavour).join(' ')].join(' ').toLowerCase().includes(filters.q.toLowerCase()));
  });
}
function view() {
  const orders = allOrders();
  const prod = user.role === 'production';
  if (current === 'stock') return stockView();
  if (current === 'home') return home();
  if (current === 'orders' || current === 'branch' || current === 'dispatch') {
    const rows = current === 'branch' ? orders.filter(order => order.state.type === 'branch') :
      current === 'dispatch' ? orders.filter(order => order.state.type === 'delivery' && ['verified','assigned','picked_up','out','arrived','delivered','completed','failed','return_pending','returned'].includes(order.status)) : orders;
    const title = current === 'branch' ? 'Branch Orders' : current === 'dispatch' ? 'Dispatch' : menu[user.role][1][2];
    return headings(title, prod ? 'Review cake lines, batches and maker assignments.' : 'Find orders by date, status or booking details.') +
      listPart('Order records', applyFilters(rows), { production: prod, filters: tableFilters(prod) });
  }
  if (current === 'delivery') {
    if (user.role === 'rider') return headings('My Deliveries', 'Only your assigned deliveries appear here.') + riderCards(orders);
    return headings('Delivery', 'Review assignments and delivery progress.') +
      (user.is_owner ? `<div class="setup"><h2>Live Rider Tracking</h2><p>Setup required for Google Maps and approved Android devices.</p><div>${button('Open tracking status','fleet','secondary','pin')}</div></div><br>` : '') +
      listPart('Delivery orders', orders.filter(order => order.state.type === 'delivery'));
  }
  if (current === 'cash') {
    const cashOrders = orders.filter(order => order.money.cashCollected || order.money.pendingSettlement || order.money.pending ||
      ['delivered','completed'].includes(order.status) && order.money.due);
    const mine = user.role === 'rider';
    return headings(mine ? 'Cash Settlements' : 'Receivables & Cash', 'Verified receipts reduce customer balances. Verified handovers reduce rider cash held.') +
      `<div class="metrics">${metric('money','Customer due',money(explicitTotals(cashOrders)),'Open balances in this view')}
      ${metric('truck','Rider cash held',money(cashOrders.reduce((sum,order) => sum + order.money.cashHeld,0)),'Verified cash still held')}
      ${metric('clock','Pending handovers',money(cashOrders.reduce((sum,order) => sum + order.money.pendingSettlement,0)),'Awaiting independent verification')}
      ${metric('board','Pending receipts',money(cashOrders.reduce((sum,order) => sum + order.money.pending,0)),'Customer payments reported')}</div>` +
      (mine ? riderCards(cashOrders) : listPart('Orders with balances or settlement activity', cashOrders));
  }
  if (current === 'reports') {
    const rows = applyFilters(orders, true);
    return headings(menu[user.role].find(([key]) => key === 'reports')[2], 'Filter the records assigned to this workspace.') +
      `<div class="metrics">${metric('board','Orders',rows.length,'Matching records')}
      ${metric('check','Completed',rows.filter(order => order.status === 'completed').length,'Operationally completed')}
      ${metric('cake','Cake quantity',rows.reduce((sum,order) => sum + order.state.lines.reduce((total,line) => total + line.quantity,0),0),'Units on matching orders')}
      ${metric(prod ? 'box' : 'money',prod ? 'Released lines' : 'Verified receipts',prod ? rows.flatMap(order => order.state.lines).filter(line => line.ready).length : money(rows.reduce((sum,order) => sum + order.money.verified,0)),prod ? 'Prepared and checked' : 'Across matching orders')}</div>` +
      (user.role === 'rider' ? `<div class="panel">${tableFilters(false, true)}</div><br>${riderCards(rows)}` :
        listPart('Report records',rows,{production:prod,filters:tableFilters(prod,true)}));
  }
  if (current === 'alerts') return headings('Alerts','Open reminders and production handovers in this workspace.') +
    `<section class="panel"><div class="panel-head"><h2>Open alerts</h2>${canPack() ? button(sound ? 'Ready sound enabled' : 'Enable ready sound','sound','secondary','bell') : ''}</div><div class="panel-body">${alertsList(visibleAlerts(),true)}</div></section>`;
  if (current === 'tv' && user.role === 'admin') return tvSettings();
  if (current === 'shift') return headings('Shift & GPS','Location tracking requires an approved device and an authorised shift.') +
    `<div class="setup">${icon('pin')}<h2>Tracking setup required</h2><p>Tracking is off. Approved Android devices and the location service must be configured before a shift can share GPS samples.</p></div>`;
  return headings('Business Settings','Configuration for this demo workspace.') +
    `<div class="setup">${icon('gear')}<h2>Setup required</h2><p>Live business settings, staff provisioning and printer widths require configuration. Order dates use Asia/Kolkata and amounts use INR.</p></div>`;
}
function openDialog(title, contents) {
  dialog.innerHTML = `<header class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-btn" type="button" aria-label="Close dialog" data-click="close">${icon('close')}</button></header><div class="dialog-content">${contents}</div>`;
  if (!dialog.open) dialog.showModal();
}
function rowBox(title, value, sub = '') {
  return '<div class="info-block"><span>' + title + '</span><strong>' + esc(value || '—') + '</strong>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</div>';
}
function getStaff(order, role) {
  return uniqueBy(context.staff.filter(item => item.role === role && item.brand_id === order.brand_id && item.branch_id === order.branch_id &&
    context.staff.some(other => other.id === item.id && other.brand_id === order.brand_id && other.branch_id === order.booking_branch)), 'id');
}
function actionButton(label, action, id = '', style = 'secondary') {
  return button(label, 'action:' + action + ':' + esc(id), style);
}
function lineActions(order, line) {
  const canMake = ['admin','production'].includes(user.role);
  const actions = [];
  if (canMake && order.status === 'preparing' && !order.state.needsAck && !line.ready) {
    actions.push(actionButton(line.assigneeId ? 'Change maker' : 'Assign maker','assign_maker', line.id));
    if (line.assigneeId && user.role === 'production') actions.push(actionButton('Record preparation','line_ready',line.id,'primary'));
  }
  if (canMake && order.status === 'hold') actions.push(actionButton('Release for corrections','release_hold',line.id));
  if (canPack() && ['draft','submitted','preparing','ready','hold','verified'].includes(order.status))
    actions.push(actionButton('Revise inscription','revise',line.id));
  if (user.role !== 'rider' && ['submitted','preparing','ready','verified','hold'].includes(order.status))
    actions.push(button('Ready stock', 'stock-allocate:' + esc(line.id)));

  return actions.join('');
}
function orderActions(order) {
  const state = order.state, status = order.status;
  const actions = [];
  const add = (label, action, style = 'secondary') => actions.push(actionButton(label,action,'',style));
  if (canPack()) {
    if (status === 'draft') add('Submit to Production','submit','primary');
    if (status === 'ready') {
      if (!state.check?.packerId) add('Record packing checks','pack','primary');
      else if (state.check.packerId !== user.id) add('Verify packing','verify','primary');
      add('Hold for correction','hold','danger');
    }
    if (status === 'verified') add(state.type === 'delivery' ? 'Assign rider' : 'Confirm counter handover',state.type === 'delivery' ? 'assign' : 'counter','primary');
    if (status === 'assigned' || status === 'failed' && !state.dispatch?.pickedUpAt) add('Reassign rider','reassign');
    if (status === 'delivered') add('Mark Completed','complete','primary');
    if (status === 'return_pending') add('Receive and inspect return','return','primary');
  }
  if (['admin','production'].includes(user.role)) {
    if (status === 'submitted') add('Accept for Production','accept','primary');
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
  if (canPack() && ['draft','submitted'].includes(status)) actions.push(button('Attach design photo','upload-design','secondary'));
  return actions.join('');
}
function funds(order) {
  const m = order.money;
  if (!m) return '';
  const paymentNames = { upi:'UPI', cash:'Cash', bank:'Bank', card:'Card', prepaid:'Prepaid' };
  const buttons = [];
  if (m.due > m.pending && (canPack() || user.role === 'rider' && order.state.dispatch?.pickedUpAt) && order.status !== 'returned')
    buttons.push(actionButton('Report customer payment','receipt'));
  if (user.role === 'rider' && m.cashHeld > m.pendingSettlement) buttons.push(actionButton('Report cash handover','handover'));
  return `<section class="details-section"><h3>Payments & settlement</h3><div class="detail-grid">
    ${rowBox('Customer balance',money(m.due),money(m.verified) + ' verified · ' + money(m.pending) + ' pending')}
    ${rowBox('Rider cash held',money(m.cashHeld),money(m.handedOver) + ' verified handover · ' + money(m.pendingSettlement) + ' pending')}
    ${order.state.dispatch ? rowBox('Collectible at assignment',money(order.state.dispatch.collectible)) : ''}
    </div><div class="line-actions">${buttons.join('')}</div>
    ${order.payments?.length ? `<div class="table-scroll"><table><thead><tr><th>Entry</th><th>Amount</th><th>Status</th><th>Staff</th></tr></thead><tbody>
      ${order.payments.map(payment => `<tr><td>${payment.kind === 'handover' ? 'Cash handover' : paymentNames[payment.method] + ' receipt'}</td>
      <td>${money(payment.amount)}</td><td>${payment.verified_at ? 'Verified' : 'Pending'} ${!payment.verified_at && canPack() && payment.reported_by !== user.id ? actionButton('Verify','verify_payment',payment.id) : ''}</td>
      <td>${esc(payment.reporter_name)}${payment.verifier_name ? '<span class="row-secondary">Verified by ' + esc(payment.verifier_name) + '</span>' : ''}</td></tr>`).join('')}
      </tbody></table></div>` : ''}</section>`;
}
function documents(order) {
  if (!(canPack() && order.state.check?.verifier && order.invoice_number)) return '';
  const base = '/print/' + encodeURIComponent(order.id) + '/';
  return `<section class="details-section"><h3>Documents</h3><div class="line-actions">
    ${[['invoice','Customer Invoice'],['packing','Packing Slip']].map(([key,title]) =>
      `<a class="btn secondary" href="${base + key}" target="_blank" rel="noopener">${icon('print')}${title} · A4</a><a class="btn secondary" href="${base + key}?format=thermal" target="_blank" rel="noopener">${title} · Thermal</a>`).join('')}
    </div></section>`;
}
function showOrder(order) {
  if (tv.isActive() || tvPending) return;
  const previous = detailOrder?.id === order.id ? detailOrder.status : null;
  detailOrder = order;
  const state = order.state;
  const rider = user.role === 'rider';
  const held = order.status === 'hold';
  openDialog(esc(order.number) + ' · ' + types[state.type], `
    <div class="detail-top">${status(order)} ${order.money ? payStatus(order) : ''} <span class="row-secondary">Revision ${order.revision}</span></div>
    ${rider && state.type === 'delivery' ? riderTimeline(order.status, previous) : ''}
    ${state.needsAck ? '<p class="feedback">Production must acknowledge the new revision before packing can continue.</p>' : ''}
    ${held ? '<p class="feedback">Packing is paused while Production corrects the held cake.</p>' : ''}
    <div class="detail-grid">
      ${rowBox(rider ? 'Recipient' : 'Customer', rider ? state.recipient : state.customer, order.brand_name)}
      ${rowBox('Due in IST',fmtStamp(order.due_at), order.branch_name)}
      ${!rider ? rowBox('Booked by',order.creator_name,order.booking_name) : ''}
      ${state.acceptedBy ? rowBox('Production accepted by',state.acceptedBy,state.acceptedAt ? fmtStamp(state.acceptedAt) : '') : ''}
      ${order.rider_name ? rowBox('Assigned rider',order.rider_name,state.dispatch?.pickedUpAt ? 'Custody accepted ' + fmtTime(state.dispatch.pickedUpAt) : '') : ''}
      ${state.address ? rowBox('Destination',state.address,state.landmark) : ''}
      ${state.instructions ? rowBox('Instructions',state.instructions) : ''}
      ${state.delivery ? rowBox('Proof of handover',state.delivery.receiver,fmtStamp(state.delivery.at) + ' · ' + (state.delivery.method === 'photo' ? 'Photo' : 'Confirmation')) : ''}
    </div>
    <div class="line-actions">${orderActions(order)}</div>
    ${order.status === 'ready' && state.check?.packerId === user.id ? '<p class="row-secondary">A different authorised employee must verify the packing checks.</p>' : ''}
    <section class="details-section"><h3>Cake lines</h3>${state.lines.map(line => `<div class="info-block">
      <strong>${esc(line.flavour)} · ${esc(line.weight)} × ${line.quantity}${line.shape ? ' · ' + esc(line.shape) : ''}</strong>
      ${rider ? '' : `<span>${line.ready ? 'Quality released' : 'Not released'}${line.batch ? ' · Batch ' + esc(line.batch) : ''} ${line.makerName ? ' · Prepared by ' + esc(line.makerName) : ''}</span>
      ${line.inscription ? '<span>Inscription · ' + esc(line.inscription) + '</span>' : ''}
      ${line.design || line.packaging || line.accessories ? '<span>' + [line.design,line.packaging,line.accessories].filter(Boolean).map(esc).join(' · ') + '</span>' : ''}
      ${line.assigneeName ? '<span>Assigned to ' + esc(line.assigneeName) + (line.originalAssignee && line.originalAssignee !== line.assigneeName ? ' · Originally ' + esc(line.originalAssignee) : '') + '</span>' : ''}
      ${line.ingredients ? '<span>Ingredient lots / actual use · ' + esc(line.ingredients) + '</span>' : ''}`}
      <div class="line-actions">${lineActions(order,line)}</div></div>`).join('')}</section>
    ${funds(order)}
    ${documents(order)}
    ${order.evidence?.length ? `<section class="details-section"><h3>Private attachments</h3><div class="line-actions">
      ${order.evidence.map(item => `<a class="btn secondary" href="/api/orders/${esc(order.id)}/evidence/${esc(item.id)}" target="_blank" rel="noopener">${item.kind === 'delivery' ? 'Delivery proof' : 'Design photo'}</a>`).join('')}</div></section>` : ''}
    ${order.events?.length ? `<details><summary>Activity history</summary><ul class="event-list">
      ${order.events.map(event => `<li>${esc(event.note)}<br><small>${esc(event.actor_name)} · ${fmtStamp(event.at)} · v${event.revision}</small></li>`).join('')}
      </ul></details>` : ''}`);
}
async function openOrder(id) {
  openDialog('Order', '<p>Loading order…</p>');
  try { showOrder(await api('/api/orders/' + encodeURIComponent(id))); }
  catch (error) { if (!tv.isActive() && !tvPending && error.name !== 'AbortError') openDialog('Order', `<p class="feedback">${esc(error.message)}</p>`); }
}
function newLine(index) {
  return `<fieldset class="cake-line"><legend>Cake line ${index}</legend><div class="field-grid">
    ${text('Flavour','flavour','required maxlength="80"')}${text('Weight','weight','required maxlength="35" placeholder="e.g. 1 kg"')}
    ${text('Quantity','quantity','required type="number" min="1" max="500" value="1"')}
    ${text('Unit price (₹)','price','required type="number" min="0" max="1000000" step=".01"')}
    ${text('Cake type / shape','shape','maxlength="80"')}${text('Exact inscription','inscription','maxlength="250"')}
    ${text('Design notes','design','maxlength="300"')}${text('Accessories','accessories','maxlength="180"')}
    ${text('Packaging','packaging','maxlength="180"')}</div>
    ${index > 1 ? button('Remove cake line','remove-line','ghost') : ''}</fieldset>`;
}
function newForm() {
  const brands = uniqueBy(context.scopes, 'brand_id').map(item => [item.brand_id, item.brand]);
  const brandId = selectedBrand || brands[0]?.[0];
  const branchOptions = context.scopes.filter(item => item.brand_id === brandId).map(item => [item.branch_id, item.branch]);
  openDialog('Book a cake order', `<form id="new-form" class="form" data-request="${crypto.randomUUID()}">
    <div class="field-grid">${select('Brand','brand',brands,brandId)}${select('Order type','type',Object.entries(types))}
    ${select('Booking branch','bookingBranch',branchOptions,selectedBranch)}${select('Fulfilment branch','branch',branchOptions,selectedBranch)}
    ${text('Ordering contact / name','customer','required maxlength="120"')}${text('Recipient','recipient','maxlength="120"')}
    ${text('Contact number','contact','type="tel" maxlength="40"')}${text('Delivery address','address','maxlength="350"')}
    ${text('Landmark / map pin','landmark','maxlength="250"')}${text('Due time (IST)','dueTime','type="time" required')}
    ${text('Due date','dueDate','type="date" required value="' + context.today + '"')}
    ${area('Private order instructions','instructions','maxlength="350"')}
    ${check('Design order · Remind two days before','designOrder')}${check('Bulk order · Remind two days before','bulkOrder')}</div>
    <div id="cake-lines" class="form">${newLine(1)}</div>
    <div>${button('Add another cake line','add-line','secondary','plus')}</div>
    <div class="field-grid">${text('Delivery charge (₹)','deliveryCharge','type="number" min="0" step=".01" value="0"')}
      ${text('Discount (₹)','discount','type="number" min="0" step=".01" value="0"')}
      ${text('Advance reported (₹)','advance','type="number" min="0" step=".01" value="0"')}
      ${select('Advance method','advanceMethod',paymentOptions)}
      ${text('Non-cash advance reference','advanceReference','maxlength="120"')}
      <div hidden id="duplicate-confirm">${check('I reviewed the possible duplicate','confirmDuplicate')}</div></div>
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">Save order draft</button></div>
  </form>`);
}
const paymentOptions = [['cash','Cash'],['upi','UPI'],['bank','Bank'],['card','Card'],['prepaid','Prepaid']];
const actions = {
  submit: ['Submit to Production', 'Send this order’s current revision to Production.'],
  accept: ['Accept for Production', 'Your account will be recorded as the person who accepted this order.'],
  ack_revision: ['Acknowledge revision','Confirm you reviewed the revised cake specifications.'],
  assign_maker: ['Assign maker',''],
  line_ready: ['Record preparation','Record the actual batch, ingredient lots and outcome for this cake line.'],
  release_hold: ['Release for corrections','Send the held line back to preparation and complete its quality check again.'],
  revise: ['Revise inscription','Any existing packing verification will need to be repeated.'],
  pack: ['Record packing checks',''],
  verify: ['Verify packing','Your account will be recorded as the independent verifier.'],
  hold: ['Hold for correction','Production can reopen the held cake for corrections.'],
  assign: ['Assign rider','Confirm the delivery details using the company phone before dispatch.'],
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
  receipt: ['Report customer payment','This entry stays pending until a different authorised person verifies it.'],
  handover: ['Report cash handover','Record the actual amount handed over for independent verification.'],
  verify_payment: ['Verify payment entry','Confirm you checked the receipt or cash handover evidence.']
};
function actionForm(action, itemId) {
  const order = detailOrder;
  const [label, intro] = actions[action];
  const line = order.state.lines.find(item => item.id === itemId);
  let fields = '';
  if (action === 'assign_maker' || action === 'assign' || action === 'reassign') {
    const role = action === 'assign_maker' ? 'production' : 'rider';
    const options = getStaff(order,role).map(item => [item.id,item.name]);
    fields += select(role === 'production' ? 'Production employee' : 'Delivery rider','staffId',options,line?.assigneeId);
  }
  if ((action === 'assign_maker' && line?.assigneeId) || (action === 'line_ready' && line?.assigneeId !== user.id) ||
    ['hold','revise','reassign','fail','return_pending','return','release_hold'].includes(action))
    fields += area('Reason','reason','required maxlength="200"');
  if (action === 'revise') fields += text('New exact inscription','inscription','maxlength="250" value="' + esc(line?.inscription) + '"');
  if (action === 'line_ready') fields += text('Batch reference','batch','required maxlength="90"') +
    area('Actual ingredients, quantities and lot numbers','ingredients','required maxlength="500"') + check('Cake and batch passed the quality check','qc','required');
  if (action === 'pack' || action === 'verify') fields += check('I checked the current revision, flavour, weight, quantity, inscription, design, accessories, packaging, batch and quality release','checked','required');
  if (action === 'assign' || action === 'reassign') fields += text('Vehicle / day log','vehicle','required maxlength="100"') +
    check('Confirmed time, place, availability, outstanding balance, payment method and delivery charge','confirmed','required') +
    check('Checked clean delivery box, fuel and vehicle condition','checks','required');
  if (action === 'deliver' || action === 'counter') fields += text('Actual receiver','receiver','required maxlength="120"') +
    text('Proof photo (optional)','photo','type="file" accept="image/jpeg,image/png,image/webp"') + check('I handed over the order to the recorded receiver','confirmed','required');
  if (action === 'return') fields += check('I received the goods and checked for damage or shortage','checked','required');
  if (['receipt','handover'].includes(action)) fields += text('Amount (₹)','amount','required type="number" min=".01" step=".01"') +
    (action === 'receipt' ? select('Payment method','method',paymentOptions) : '') +
    text(action === 'receipt' ? 'Payment reference (required for non-cash)' : 'Handover reference (optional)','reference','maxlength="120"');
  openDialog(label,`<form id="action-form" class="form" data-action="${action}" data-item="${esc(itemId)}" data-version="${order.version}" data-request="${crypto.randomUUID()}">
    ${intro ? '<p>' + intro + '</p>' : ''}${fields}<p class="feedback" aria-live="polite" hidden></p>
    <div class="line-actions"><button type="submit" class="btn primary">${label}</button>${button('Back to order','back-order','ghost')}</div>
    </form>`);
}
function uploadForm() {
  openDialog('Attach design photo',`<form id="upload-form" class="form">${text('JPEG, PNG or WebP up to 4 MB','photo','type="file" required accept="image/jpeg,image/png,image/webp"')}
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">Upload private photo</button>${button('Back to order','back-order','ghost')}</div></form>`);
}
function paise(value) {
  const amount = String(value ?? '');
  if (!/^\d*(\.\d{1,2})?$/.test(amount)) throw new Error('Enter rupees with up to two decimal places.');
  const [whole, fraction = ''] = amount.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}
async function runForm(form, perform) {
  const feedback = form.querySelector('.feedback');
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  if (feedback) feedback.hidden = true;
  try { await perform(); }
  catch (error) {
    if (feedback) {
      feedback.textContent = error.message;
      feedback.hidden = false;
    } else toast(error.message);
  } finally { submit.disabled = false; }
}
async function submitOrder(form) {
  const data = Object.fromEntries(new FormData(form));
  for (const key of ['deliveryCharge','discount','advance']) data[key] = paise(data[key]);
  for (const key of ['designOrder','bulkOrder','confirmDuplicate']) data[key] = data[key] === 'on';
  data.lines = Array.from(form.querySelectorAll('.cake-line'), fieldset => {
    const line = Object.fromEntries(Array.from(fieldset.querySelectorAll('input'), input => [input.name,input.value]));
    return { ...line, quantity: Number(line.quantity), price: paise(line.price) };
  });
  data.requestId = form.dataset.request;
  try {
    const order = await api('/api/orders',{data});
    showOrder(order);
    await refresh();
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
async function submitAction(form) {
  const { action, item, request, version } = form.dataset;
  const data = Object.fromEntries(new FormData(form));
  for (const key of ['checked','confirmed','checks','qc']) data[key] = data[key] === 'on';
  if (data.amount) data.amount = paise(data.amount);
  if (data.photo?.size) {
    if (!form.dataset.uploaded) form.dataset.uploaded = (await upload(data.photo,'delivery')).id;
    data.evidenceId = form.dataset.uploaded;
  }
  delete data.photo;
  const order = await api('/api/orders/' + detailOrder.id + '/actions',{data:{ ...data, action, lineId:item, paymentId:item, requestId:request, version:Number(version) }});
  showOrder(order);
  await refresh();
  toast('Order updated.');
}
async function refresh(quiet = false) {
  if (refreshRunning || !user || tvPending || tv.isActive()) return;
  refreshRunning = true;
  try {
    const next = await api('/api/workspace');
    if (quiet && JSON.stringify(next) === JSON.stringify(context)) {
      if (renderQueued && !dialog.open) { renderQueued = false; render({ preserve:true }); }
      return;
    }
    const old = new Map(context.orders.map(order => [order.id,order.status]));
    readyMotion.push(...next.orders.filter(order => order.status === 'ready' && old.has(order.id) && old.get(order.id) !== 'ready').map(order => order.id));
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
    if (quiet && dialog.open) renderQueued = true;
    else render({ preserve:true });
  } catch (error) {
    if (error.status === 401 && !tv.isActive()) await signedOut();
    else if (error.status !== 423 && error.name !== 'AbortError' && !quiet) toast(error.message);
  } finally { refreshRunning = false; }
}
function animateReadyRows() {
  const changed = new Set(readyMotion);
  readyMotion = [];
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const row of app.querySelectorAll('[data-order-row]')) {
    if (changed.has(row.dataset.orderRow)) row.animate([{ opacity:.55, transform:'translateY(-5px)' }, { opacity:1, transform:'none' }], { duration:250, easing:'ease-out' });
  }
}
function nav(target) {
  if (menu[user.role].some(([key]) => key === target)) {
    current = target;
    filters = {};
    menuOpen = false;
    render({ slide:true });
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
    form.querySelector('button[type="submit"]').focus();
    return;
  }
  if (order) return openOrder(order);
  if (!click) return;
  const [action, ...params] = click.split(':');
  try {
    switch (action) {
      case 'nav': nav(params[0]); break;
      case 'filter': nav('orders'); filters = { state: params[0], day: context.today }; render(); break;
      case 'clear-filters': filters = {}; render(); break;
      case 'order': await openOrder(params[0]); break;
      case 'new': newForm(); break;
      case 'stock-new': stockLotForm(); break;
      case 'stock-allocate': await stockAllocationForm(params[0]); break;
      case 'open-tv': await enterTv(true); break;
      case 'close': dialog.close(); break;
      case 'back-order': await openOrder(detailOrder.id); break;
      case 'action': actionForm(params[0],params[1]); break;
      case 'upload-design': uploadForm(); break;
      case 'menu': menuOpen = !menuOpen; render(); break;
      case 'refresh': await refresh(); if (current === 'stock') await loadStock(); break;
      case 'signout':
        await api('/api/sign-out',{data:{}});
        await signedOut();
        break;
      case 'add-line': {
        const lines = document.querySelector('#cake-lines');
        if (lines.children.length >= 12) return toast('An order can contain up to 12 cake lines.');
        lines.insertAdjacentHTML('beforeend',newLine(lines.children.length + 1));
        lines.lastElementChild.querySelector('input').focus();
        break;
      }
      case 'remove-line':
        control.closest('fieldset').remove();
        Array.from(document.querySelectorAll('#cake-lines legend')).forEach((legend,index) => { legend.textContent = 'Cake line ' + (index + 1); });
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
      case 'fleet': {
        const result = await api('/api/fleet');
        openDialog('Live Rider Tracking', `<p>${esc(result.message)}</p>`);
        break;
      }
    }
  } catch (error) { if (error.status !== 423 && error.name !== 'AbortError') toast(error.message); }
});
document.addEventListener('change', event => {
  const field = event.target;
  if (field.id === 'brand-filter') { selectedBrand = field.value; selectedBranch = ''; render(); }
  if (field.id === 'branch-filter') { selectedBranch = field.value; render(); }
  if (field.form?.id === 'tv-settings') updateTvPreferences(field.form);
  if (field.form?.id === 'stock-lot-form' && field.name === 'brandId') {
    const options = context.scopes.filter(item => item.brand_id === field.value);
    field.form.elements.branchId.replaceChildren(...options.map(item => new Option(item.branch,item.branch_id)));
  }
  if (field.form?.id === 'new-form' && field.name === 'brand') {
    const options = context.scopes.filter(item => item.brand_id === field.value);
    for (const key of ['bookingBranch','branch']) field.form.elements[key].replaceChildren(...options.map(item => new Option(item.branch,item.branch_id)));
  }
  if (field.form?.id === 'action-form' && field.name === 'photo') delete field.form.dataset.uploaded;
});
document.addEventListener('submit', event => {
  const form = event.target;
  if (form.id === 'login-form') return logInForm(event);
  event.preventDefault();
  if (form.id === 'stock-lot-form') return runForm(form, () => saveStockLot(form));
  if (form.id === 'stock-allocation-form') return runForm(form, () => saveStockAllocation(form));
  if (form.id === 'tv-unlock-form') return runForm(form, () => unlock(form));
  if (form.id === 'tv-settings') return enterTv(true).catch(error => toast(error.message));
  if (form.id === 'filter-form') { filters = Object.fromEntries(new FormData(form)); render(); }
  if (form.id === 'new-form') runForm(form, () => submitOrder(form));
  if (form.id === 'action-form') runForm(form, () => submitAction(form));
  if (form.id === 'upload-form') runForm(form, async () => {
    await upload(form.elements.photo.files[0],'design');
    await openOrder(detailOrder.id);
    toast('Private design photo attached.');
  });
});
document.addEventListener('keydown', event => {
  if (!dialog.open && menuOpen && event.key === 'Escape') { menuOpen = false; render(); }
});
function stockView() {
  const scopes = headings('Ready Stock','Review released batches and the cakes already reserved against order lines.');
  const action = user.role === 'production' ? button('Release finished batch','stock-new','primary','plus') : '';
  const lots = stock?.lots.filter(lot => (!selectedBrand || lot.brand_id === selectedBrand) && (!selectedBranch || lot.branch_id === selectedBranch));
  return scopes + `<section class="panel"><div class="panel-head"><h2>Finished cake lots</h2>${action}</div>
    ${!stock ? empty('Loading ready stock…') : stock.error ? empty('Ready stock could not be loaded. Use Refresh to try again.') : !lots.length ? empty('No finished cake lots in this view.') :
      `<div class="table-scroll"><table><thead><tr><th>Batch / cake</th><th>Brand / branch</th><th>Expiry</th><th>Ready</th><th>Reservations</th></tr></thead><tbody>
      ${lots.map(lot => {
        const reservations = stock.reservations.filter(item => item.lot_id === lot.id);
        const expired = lot.expires_on < context.today;
        return `<tr><td><strong>${esc(lot.batch_reference)}</strong><span class="row-secondary">${esc(lot.flavour)} · ${esc(lot.weight)} · ${esc(lot.maker)}</span></td>
          <td>${esc(lot.brand)}<span class="row-secondary">${esc(lot.branch)}</span></td>
          <td>${esc(lot.expires_on)}${expired ? '<span class="row-secondary">Expired</span>' : ''}</td>
          <td><strong>${expired ? 0 : lot.quantity-lot.reserved}</strong><span class="row-secondary">${lot.quantity} released</span></td>
          <td>${lot.reserved ? '<span class="status stock-reserved">Ordered/Reserved · ' + lot.reserved + '</span>' : '—'}${reservations.map(item =>
            `<div class="stock-allocation"><button class="order-link" type="button" data-order="${esc(item.order_id)}">${esc(item.reference)}</button><span class="row-secondary">${item.quantity} × ${esc((item.current_inscription ?? item.inscription) || 'No inscription')}</span></div>`).join('')}</td></tr>`;
      }).join('')}</tbody></table></div>`}</section>`;
}
async function loadStock() {
  try { stock = await api('/api/ready-stock'); }
  catch (error) {
    if (error.status === 423 || error.name === 'AbortError') return;
    stock = { lots:[],reservations:[],error:true };
  }
  if (current === 'stock' && !dialog.open) render({preserve:true});
}
function stockLotForm() {
  const brands = uniqueBy(context.scopes,'brand_id').map(item => [item.brand_id,item.brand]);
  const brand = selectedBrand || brands[0]?.[0];
  const branches = context.scopes.filter(item => item.brand_id === brand).map(item => [item.branch_id,item.branch]);
  openDialog('Release finished batch',`<form id="stock-lot-form" class="form" data-request="${crypto.randomUUID()}"><div class="field-grid">
    ${select('Brand','brandId',brands,brand)}${select('Branch','branchId',branches,selectedBranch)}
    ${text('Batch reference','batch','required maxlength="90"')}${text('Flavour','flavour','required maxlength="80"')}
    ${text('Weight','weight','required maxlength="35" placeholder="e.g. 1 kg"')}${text('Quantity released','quantity','required type="number" min="1" max="500"')}
    ${text('Expiry date (IST)','expiry','required type="date" min="' + esc(context.today) + '"')}
    ${check('I recorded the actual batch and completed the quality check','qc','required')}</div>
    <p class="feedback" aria-live="polite" hidden></p><div class="line-actions"><button class="btn primary" type="submit">Release to Ready Stock</button></div></form>`);
}
async function saveStockLot(form) {
  const fields = Object.fromEntries(new FormData(form));
  await api('/api/ready-stock',{data:{...fields,quantity:Number(fields.quantity),qc:fields.qc === 'on',requestId:form.dataset.request}});
  dialog.close();
  await loadStock();
  toast('Finished batch released.');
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
    openDialog(active ? 'Release reservation' : 'Reserve ready cakes',
      `<form id="stock-allocation-form" class="form" data-request="${crypto.randomUUID()}" data-version="${order.version}"
        data-item="${esc(lineId)}" data-allocation="${esc(lot.id)}" data-release="${Boolean(active)}">${details}
        ${rowBox('Batch',lot.batch_reference,active ? 'Ordered/Reserved' : 'First-expiring eligible batch · ' + option.expires_on)}
        ${active ? area('Reason for release','reason','required maxlength="220"') : check('Confirm flavour, weight and quantity for this order line','confirmed','required')}
        <p class="feedback" aria-live="polite" hidden></p><div class="line-actions">
        <button type="submit" class="btn primary">${active ? 'Release reservation' : 'Reserve cakes'}</button>${button('Back to order','back-order','ghost')}</div></form>`);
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
    if (form.id === 'new-form' && input.name === 'brand') input.dispatchEvent(new Event('change', { bubbles:true }));
  }
}
function saveView() {
  const active = document.activeElement;
  const focus = active?.id && app.contains(active) ? ['id',active.id] :
    active?.name && app.contains(active) ? ['name',active.name] :
    active?.dataset.order && app.contains(active) ? ['data-order',active.dataset.order] :
    active?.dataset.click && app.contains(active) ? ['data-click',active.dataset.click] : null;
  return { focus, y:window.scrollY, fields:controls(document.querySelector('#filter-form')),
    tables:Array.from(app.querySelectorAll('.table-scroll'), wrapper => wrapper.scrollLeft) };
}
function restoreView(saved, { focus = true } = {}) {
  const filter = document.querySelector('#filter-form');
  if (filter) fillControls(filter, saved.fields);
  if (focus && saved.focus) {
    const [attr,value] = saved.focus;
    if (['id','name','data-order','data-click'].includes(attr)) app.querySelector('[' + attr + '="' + CSS.escape(value) + '"]')?.focus({ preventScroll:true });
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
    form:form.id, fields:controls(form), version:Number(form.dataset.version) || null,
    request:form.dataset.request, uploaded:form.dataset.uploaded,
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
    if (menu.admin.some(([key]) => key === draft.current)) current = draft.current;
    if (current === 'stock') void loadStock();
    selectedBrand = draft.selectedBrand;
    selectedBranch = draft.selectedBranch;
    filters = draft.filters;
    render();
    restoreView(draft.view,{ focus:false });
    if (draft.form === 'new-form') {
      newForm();
      const lines = dialog.querySelector('#cake-lines');
      for (let index = 2; index <= Math.min(12, draft.lines); index++) lines.insertAdjacentHTML('beforeend',newLine(index));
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
    if (draft.request) form.dataset.request = draft.request;
    if (draft.uploaded) form.dataset.uploaded = draft.uploaded;
    if (draft.version) form.dataset.version = draft.version;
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
}
function clearWorkspace() {
  user = null;
  context = null;
  stock = null;
  demo = null;
  detailOrder = null;
  selectedBrand = '';
  selectedBranch = '';
  filters = {};
  current = 'home';
  menuOpen = false;
  renderQueued = false;
  readyMotion = [];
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
    user = await api('/api/me').catch(error => {
      if ([401,423].includes(error.status)) return null;
      throw error;
    });
    if (tv.isActive()) return;
    demo = await api('/api/demo');
    if (!user) return showLogin();
    context = await api('/api/workspace');
    render();
    await restoreDraft();
    await openScannedOrder();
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
  if (renderQueued && !tv.isActive() && !tvPending) { renderQueued = false; render({ preserve:true }); }
});
setInterval(checkIdle, 1000);
setInterval(() => { if (user?.role === 'admin' || tv.isActive()) void checkAccess(); }, 5000);
setInterval(() => { if (!document.hidden) void refresh(true); }, 9000);
start();
