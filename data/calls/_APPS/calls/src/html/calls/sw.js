// Calls' service worker. It does one job: the Answer / Decline buttons on the
// incoming-call notification, and bringing the Calls tab forward on a click
// (a click on the notification itself answers, like its Answer button). It
// handles no fetches; the only thing it stores is an answer for a Calls tab
// it has to open (Cache "calls", key /calls/handoff), which Calls takes at load.
self.addEventListener('install', function(){ self.skipWaiting(); });
self.addEventListener('activate', function(e){ e.waitUntil(self.clients.claim()); });

self.addEventListener('notificationclick', function(e){
  var n = e.notification, d = n.data || {};
  n.close();
  if (!d.id) return;
  if (e.action == 'decline') {
    e.waitUntil(fetch('decline?id=' + encodeURIComponent(d.id), { credentials: 'include' }).catch(function(){}));
    return;
  }
  var h = { id: d.id, kind: e.action == 'answer' || !e.action ? (d.kind || 'audio') : 'audio', at: Date.now() };
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(list){
    // A Calls tab that is already open answers and comes to the front.
    var home = new URL(self.registration.scope).pathname;   // /calls/
    for (var i = 0; i < list.length; i++) {
      var path = new URL(list[i].url).pathname;
      if (path == home || path == home + 'index.html') { list[i].postMessage({ calls_answer: h }); return list[i].focus(); }
    }
    // Otherwise a new one opens and finds the answer waiting for it.
    return caches.open('calls').then(function(c){
      return c.put('handoff', new Response(JSON.stringify(h), { headers: { 'Content-Type': 'application/json' } }));
    }).then(function(){ return self.clients.openWindow('index.html'); });
  }));
});
