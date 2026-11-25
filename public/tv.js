const dayFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
const timeFormat = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const metrics = [
  ['preparing', 'In Preparation', 'cake'],
  ['ready', 'Ready to Pack', 'box'],
  ['out', 'Out for Delivery', 'truck'],
  ['completed', 'Completed', 'check']
];
const idleKey = 'accadio-tv-preferences';

export function tvPreferences() {
  try {
    const value = JSON.parse(localStorage.getItem(idleKey));
    if (value && Number.isInteger(value.minutes) && value.minutes >= 1 && value.minutes <= 120)
      return { branchId: String(value.branchId ?? ''), enabled: value.enabled === true, minutes: value.minutes };
  } catch { /* Use browser defaults if storage is unavailable. */ }
  return { branchId: '', enabled: false, minutes: 5 };
}
export function saveTvPreferences(preferences) {
  localStorage.setItem(idleKey, JSON.stringify(preferences));
}

export function createTv({ app, api, brand, close, escape, icon, statusNames, onUnlock, onExpired }) {
  let active = false;
  let interval, clock, request, generation = 0, latest = null;
  let earlyFullscreen = false;
  function fullscreenButton() {
    const control = app.querySelector('#tv-fullscreen');
    if (control) control.hidden = Boolean(document.fullscreenElement);
  }
  async function fullscreen() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen)
        await document.documentElement.requestFullscreen();
    } catch {
      app.querySelector('#tv-display-feedback')?.replaceChildren('Fullscreen is unavailable here. The board still works in this view.');
    } finally { fullscreenButton(); }
  }
  function setFullscreenIntent() {
    earlyFullscreen = !document.fullscreenElement;
    if (earlyFullscreen) void fullscreen();
  }
  function cancelFullscreenIntent() {
    if (earlyFullscreen && document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    earlyFullscreen = false;
  }
  function show() {
    if (active) return;
    active = true;
    earlyFullscreen = false;
    latest = null;
    app.innerHTML = `<main id="content" class="tv" aria-label="ACCADIO operations display">
      <div class="tv-inner">
        <header class="tv-header"><div class="tv-identity">${brand()}<p id="tv-scope">Loading branch display…</p></div>
          <div class="tv-clock"><time id="tv-time"></time><span id="tv-today"></span></div></header>
        <section class="tv-metrics" aria-label="Order counts">${metrics.map(([key,label,symbol]) =>
          `<article class="tv-metric tv-metric-${key}"><span class="tv-metric-symbol">${icon(symbol)}</span><h2>${label}</h2><strong id="tv-count-${key}">—</strong></article>`).join('')}</section>
        <section class="tv-next" aria-labelledby="tv-next-title"><div class="tv-next-head"><h2 id="tv-next-title">Urgent orders</h2><span>Due today and overdue</span></div>
          <div id="tv-orders"><p class="tv-empty">Loading orders…</p></div></section>
        <footer class="tv-footer"><div class="tv-health" aria-live="polite"><strong id="tv-connection">Connecting</strong><span id="tv-last">Awaiting first refresh</span></div>
          <span id="tv-display-feedback" role="status"></span><div class="line-actions">
            <button id="tv-fullscreen" type="button" class="btn secondary" data-tv="fullscreen">Fullscreen</button>
            <button type="button" class="btn light" data-tv="unlock">Unlock Admin</button></div></footer>
      </div></main>`;
    fullscreenButton();
    updateClock();
    void refresh();
    interval = setInterval(refresh, 10_000);
    clock = setInterval(updateClock, 1000);
  }
  function updateClock() {
    const now = new Date();
    app.querySelector('#tv-time')?.replaceChildren(timeFormat.format(now));
    app.querySelector('#tv-today')?.replaceChildren(dayFormat.format(now) + ' · IST');
  }
  function markStale(message) {
    app.querySelector('#tv-connection')?.replaceChildren('Updates paused');
    app.querySelector('.tv-health')?.setAttribute('data-stale', 'true');
    if (!latest) app.querySelector('#tv-orders')?.replaceChildren(Object.assign(document.createElement('p'), { className:'tv-empty', textContent: message }));
  }
  function updateBoard(next) {
    app.querySelector('#tv-connection').textContent = 'Live';
    app.querySelector('.tv-health').removeAttribute('data-stale');
    app.querySelector('#tv-last').textContent = 'Last refresh ' + new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata'
    }).format(new Date(next.generatedAt)) + ' IST';
    app.querySelector('#tv-scope').textContent = next.branch + ' · ' + dayFormat.format(new Date(next.day + 'T12:00:00+05:30'));
    for (const [key] of metrics) {
      const value = app.querySelector('#tv-count-' + key);
      if (value.textContent !== String(next.counts[key])) {
        value.textContent = next.counts[key];
        value.getAnimations().forEach(animation => animation.cancel());
        if (latest && !matchMedia('(prefers-reduced-motion: reduce)').matches)
          value.animate([{opacity:.5, transform:'translateY(4px)'},{opacity:1, transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
      }
    }
    if (JSON.stringify(next.urgent) !== JSON.stringify(latest?.urgent)) {
      app.querySelector('#tv-orders').innerHTML = next.urgent.length
        ? `<table class="tv-table"><thead><tr><th>Order</th><th>Due (IST)</th><th>Status</th></tr></thead><tbody>${next.urgent.map(row => `<tr><td>${escape(row.reference)}</td>
          <td>${row.dueAt.slice(0,10) === next.day ? '' : shortDate.format(new Date(row.dueAt)) + ' · '}${timeFormat.format(new Date(row.dueAt))}</td>
          <td><span class="status status-${escape(row.status)}">${statusNames[row.status] ?? 'Open'}</span></td></tr>`).join('')}</tbody></table>`
        : '<p class="tv-empty">No pending orders.</p>';
    }
    latest = next;
  }
  async function refresh() {
    if (!active || request) return;
    const cycle = generation;
    request = new AbortController();
    const timer = setTimeout(() => request?.abort(), 7000);
    try {
      const data = await api('/api/tv', { signal:request.signal });
      if (active && cycle === generation) updateBoard(data);
    } catch (error) {
      if (!active || cycle !== generation) return;
      markStale(error.status === 401 ? 'Session expired. Sign in to recover the display.' : 'The order feed is unavailable.');
      if (error.status === 401) onExpired();
    } finally {
      clearTimeout(timer);
      if (cycle === generation) request = null;
    }
  }
  function leave() {
    active = false;
    generation++;
    clearInterval(interval);
    clearInterval(clock);
    request?.abort();
    request = null;
    latest = null;
    close();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  }
  document.addEventListener('fullscreenchange', fullscreenButton);
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('tab-hidden', document.hidden);
    if (active && !document.hidden) void refresh();
  });
  window.addEventListener('offline', () => { if (active) markStale('This device is offline.'); });
  window.addEventListener('online', () => { if (active) void refresh(); });
  return { show, leave, fullscreen, setFullscreenIntent, cancelFullscreenIntent, onUnlock,
    isActive: () => active, refresh };
}
