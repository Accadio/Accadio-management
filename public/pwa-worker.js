// Authenticated pages, API responses and private attachments always use the network.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.mode !== 'navigate' || event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ACCADIO · Offline</title><h1>ACCADIO is offline</h1><p>Reconnect to access your workspace.</p><a href="/">Try again</a></html>',
    {status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}}
  )));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(window=>new URL(window.url).origin===self.location.origin);
    if(client){
      await client.focus();
      client.postMessage({type:'open-alerts'});
    }else{
      await self.clients.openWindow('/?alerts=1');
    }
  })());
});
