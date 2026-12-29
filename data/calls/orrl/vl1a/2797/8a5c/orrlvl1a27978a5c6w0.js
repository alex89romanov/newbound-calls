var me = this;
var ME = $('#'+me.UUID)[0];
// calls.ring: mounted by the plugin registry on the ⌂ home control, so it is
// on (almost) every Newbound page. It rings for incoming calls there: a
// banner with Answer / Audio only / Decline, mute and "stop ringing here", a
// missed call (a banner in the spot under the header, DESIGN.md §X.12, on a
// page with the kit's header; a card elsewhere), and a system notification
// when Newbound is in the background. Answering hands the call to the Calls page, which owns the
// media; Calls' own page rings by itself, so this stays out of it.
(function(){
if (window.__nbCallsRing) return;                       // one per page, however many ⌂
window.__nbCallsRing = true;
// Not in Calls itself, not in a frame (Development's preview), and not on
// another device's pages seen through the peer tunnel: those calls aren't ours.
if (/\/calls\/(index\.html)?$/.test(location.pathname)) return;
if (/^\/peer\/remote\//.test(location.pathname)) return;
try { if (window.top !== window) return; } catch (e) { return; }

// Colours come only from the tokens, with no backup values (DESIGN.md §X.15). Stock
// pages have them from app.ui, Calls and Development from app.tokens; a page with
// neither gets app.tokens here.
try {
  if (!getComputedStyle(document.documentElement).getPropertyValue('--panel').trim() && typeof activateControl == 'function') {
    var tk = document.createElement('div'); tk.className = 'data-control'; tk.hidden = true;
    tk.setAttribute('data-control', 'app:tokens:{}'); document.body.appendChild(tk);
    activateControl(tk, function(){});
  }
} catch (e) {}

var SECURE = !!(window.isSecureContext && navigator.mediaDevices);
var IDLE_MS = 6000, BUSY_MS = 2500;
var GIVE_UP_MS = 120000;    // the server ends a ringing call after 60 s; this is a backstop
var CUR = null;             // the call ringing here: {id, peer, name, kind, at}
var DONE = {};              // calls this page is finished with
var MISSED = null;          // the missed-call card: {id, peer, name, kind, at}
var NOTE = null;            // a short line after the call: {name, text}
var ACTED = null;           // 'answered' (here) | 'declined' (here) | 'taken' (answered in another tab)
var DEAD = false;           // not allowed to use Calls (not an admin, logged out): stay quiet
var SOUND_ON = true;        // Calls' "Ring sound" setting
var BOX = null, RING = null, TIMER = null, NOTE_T = null, LOCKREL = null, LOCKABORT = null, WAKE = null;
var TOP = null;             // the missed call's banner in the spot under the header: {id, b}

// Newbound's Alerts (window.NBAlerts, mounted by ⌂ on a Newbound that has
// them): its "Incoming calls" switch, volume, permission ask and sound check.
// On an older Newbound none of this exists and the banner works as before.
function NA(){ return window.NBAlerts || null; }
// Settings → Alerts turned "Incoming calls" off: don't ring on other pages
// (Calls itself still rings). Unknown until the kinds load: then it rings.
function ringOff(){
  var a = NA(); if (!a || !a.kinds) return false;
  return a.kinds().some(function(k){ return k.kind == 'calls.ring' && !k.on; });
}
// Alerts were turned off in Settings (the browser still allows them).
function alertsOff(){ var a = NA(); return !!(a && a.state && a.state() == 'off' && 'Notification' in window && Notification.permission == 'granted'); }
// No Newbound tab in this browser can play sound yet: none was clicked.
function silentBrowser(){ var a = NA(); return !!(a && a.canSound && !a.canSound() && !RING); }
// The ring follows Alerts' volume; its default (70%) is full ring volume.
function loud(){ var a = NA(); if (!a || !a.volume) return 1; return Math.max(0, Math.min(1, a.volume() / 0.7)); }

var P = {
  phone: '<path d="M7 3h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L21 14v3a2.5 2.5 0 0 1-2.5 2.5A15.5 15.5 0 0 1 4.5 5.5 2.5 2.5 0 0 1 7 3Z"/>',
  hang: '<g transform="rotate(135 12 12)"><path d="M7 3h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L21 14v3a2.5 2.5 0 0 1-2.5 2.5A15.5 15.5 0 0 1 4.5 5.5 2.5 2.5 0 0 1 7 3Z"/></g>',
  video: '<rect x="2.5" y="6.5" width="13" height="11" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5Z"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  belloff: '<path d="M6 16v-5a6 6 0 0 1 9.5-4.9M18 11v5l1.5 2H8"/><path d="M10 20.5a2 2 0 0 0 4 0M3 3l18 18"/>',
  missed: '<path d="M4 7l6 6 4-4 6 6M20 10v5h-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>'
};
function ic(n){ return '<svg class="cr-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+P[n]+'</svg>'; }
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
// A person's circle colour (DESIGN.md §X.7): the same hash of the peer id as in Calls.
function avBg(id){ var h = 0; id = String(id || ''); for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return id ? ' style="background:var(--avatar-'+(h % 8 + 1)+')"' : ''; } // design-ok: --avatar-1..8, N from the hash
function initial(n){ var c = String(n || '?').trim().charAt(0); return c ? c.toUpperCase() : '?'; }
function pad(n){ return n < 10 ? '0'+n : ''+n; }
function clock(t){ var d = new Date(t); return pad(d.getHours())+':'+pad(d.getMinutes()); }
function ok(r){ return r && r.status == 'ok'; }
function authErr(r){ return r && /permission|not allowed|unauthori|forbidden|login/i.test(r.msg || ''); }
function cmd(name, args, cb){ invokeCommand('calls', 'calls', name, args || {}, cb || function(){}); }
// Shared with every Newbound tab and the Calls page: calls.<key>. Per call:
// mute.<id>, ignore.<id> (stop ringing here), taken.<id> (answered in some
// tab), seen.<id> (missed card dismissed). Swept once the call is over.
function store(k, v){ try { if (v === undefined) return localStorage.getItem('calls.'+k); if (v === null) localStorage.removeItem('calls.'+k); else localStorage.setItem('calls.'+k, v); } catch (e) { return null; } }
function muted(id){ return store('mute.'+id) == '1'; }
function ignored(id){ return store('ignore.'+id) == '1'; }
function taken(id){ return store('taken.'+id) == '1'; }
function kindWord(k){ return k == 'video' ? 'Video call' : 'Audio call'; }
// A ring into a group call (Calls 6): the others in it, "Eyevea and Mac".
function withNames(d){
  var ms = d && d.group && Array.isArray(d.group.members) ? d.group.members : [];
  var n = ms.filter(function(m){ return m && m.id != d.peer; }).map(function(m){ return String(m.name || 'someone'); });
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}
function ringing(){ return !!CUR && !ACTED && !ignored(CUR.id) && !taken(CUR.id); }

// ---------------------------------------------------------------- the banner
function box(){
  // First in the page, so the first Tab lands on it (it floats under the header,
  // and never takes the keyboard by itself).
  if (!BOX) { BOX = document.createElement('div'); BOX.className = 'cr-root'; document.body.insertBefore(BOX, document.body.firstChild); }
  return BOX;
}
function render(enter){
  var h = '';
  if (ringing()) {
    var v = CUR.kind == 'video', m = muted(CUR.id);
    h = '<div class="cr'+(enter ? ' cr-enter' : '')+'" role="alertdialog" aria-label="Incoming call from '+esc(CUR.name)+'">'
      + '<div class="cr-top"><div class="cr-ava cr-pulse"'+avBg(CUR.peer)+'><span>'+esc(initial(CUR.name))+'</span></div><div class="cr-text"><div class="cr-who">'+esc(CUR.name)+'</div>'
      + '<div class="cr-what">'+ic(v ? 'video' : 'phone')+kindWord(CUR.kind)+(CUR.with ? ' with '+esc(CUR.with) : '')+(m ? ' · <span class="cr-silent">ringing silently</span>' : '')+'</div></div>'
      + '<div class="cr-tools"><button type="button" class="cr-icon" data-cr="mute" title="'+(m ? 'Ring sound on' : 'Silence the ringing')+'" aria-label="'+(m ? 'Ring sound on' : 'Silence the ringing')+'" aria-pressed="'+m+'">'+ic(m ? 'belloff' : 'bell')+'</button>'
      + '<button type="button" class="cr-icon" data-cr="ignore" title="Stop ringing here (the caller isn’t told)" aria-label="Stop ringing here">'+ic('close')+'</button></div></div>'
      + '<div class="cr-btns"><button type="button" class="cr-btn cr-danger" data-cr="decline">'+ic('hang')+'Decline</button>';
    if (SECURE) h += (v ? '<button type="button" class="cr-btn" data-cr="audio">'+ic('phone')+'<span>Audio<span class="cr-long"> only</span></span></button>' : '')
      + '<button type="button" class="cr-btn cr-primary" data-cr="answer">'+ic(v ? 'video' : 'phone')+'Answer</button>';
    h += '</div>';
    if (!SECURE) h += '<div class="cr-foot">'+ic('info')+'<span>To answer, open Newbound on this computer (localhost). Browsers only allow the camera and microphone there.</span></div>';
    else if ('Notification' in window && Notification.permission == 'default') h += '<div class="cr-foot">'+ic('bell')+'<span>Ring even when Newbound is behind other windows.</span><button type="button" data-cr="alerts">Turn on alerts</button></div>';
    else if (SOUND_ON && !m && silentBrowser()) h += '<div class="cr-foot">'+ic('info')+'<span>This page can’t play sound until you click it.</span></div>';
    h += '</div>';
  }
  else if (missedShown() && !spot()) {
    h = '<div class="cr cr-missed'+(enter ? ' cr-enter' : '')+'" role="status">'
      + '<div class="cr-top"><div class="cr-ava"'+avBg(MISSED.peer)+'><span>'+esc(initial(MISSED.name))+'</span></div><div class="cr-text"><div class="cr-who">'+esc(MISSED.name)+'</div>'
      + '<div class="cr-what">'+ic('missed')+'Missed '+(MISSED.kind == 'video' ? 'video' : 'audio')+' call · '+clock(MISSED.at)+'</div></div>'
      + '<div class="cr-tools"><button type="button" class="cr-icon" data-cr="dismiss" title="Dismiss" aria-label="Dismiss">'+ic('close')+'</button></div></div>'
      + '<div class="cr-btns"><button type="button" class="cr-btn cr-sm" data-cr="callback">'+ic(MISSED.kind == 'video' ? 'video' : 'phone')+'Call back</button></div></div>';
  }
  else if (NOTE) {
    h = '<div class="cr cr-note'+(enter ? ' cr-enter' : '')+'" role="status"><div class="cr-top cr-only"><div class="cr-ava"><span>'+esc(initial(NOTE.name))+'</span></div><div class="cr-text"><div class="cr-who">'+esc(NOTE.name)+'</div><div class="cr-what">'+esc(NOTE.text)+'</div></div></div></div>';
  }
  flashTitle();
  topBanner();
  if (!h && !BOX) return;
  box().innerHTML = h;
}

// The missed call, on a page with the kit's header (kit v5): a banner in the
// spot under it (DESIGN.md §X.12, v1.15): "Missed video call from eyevea ·
// 11:40", Call back, ✕. One banner shows there at a time, the newest; when
// this one goes, the one it replaced (the alerts ask) comes back. On any other
// page it stays the card above. It shows while a call rings here too: the
// ring is a card of its own.
function missedShown(){ return !!MISSED && store('seen.'+MISSED.id) != '1'; }
function spot(){
  var u = document.body && document.body.ui;
  return u && u.topBanner && u.slot && u.slot.el && u.slot.el() ? u : null;
}
function topBanner(){
  var u = spot();
  if (TOP && (!missedShown() || !u || TOP.id != MISSED.id)) { var t = TOP; TOP = null; t.b.close(); }
  if (!u || !missedShown() || TOP) return;
  var m = MISSED;
  TOP = { id: m.id, b: u.topBanner({
    title: 'Missed '+(m.kind == 'video' ? 'video' : 'audio')+' call from '+m.name,
    text: clock(m.at),
    actions: [{ label: 'Call back', kind: 'secondary', onClick: function(){ callBack(); } }],
    dismiss: true,
    onDismiss: function(){ if (TOP && TOP.id == m.id) TOP = null; dismissMissed(); }
  }) };
  TOP.b.el.classList.add('cr-top-missed');
}
// app:header mounts the spot a moment after the page: a card already up moves there.
document.addEventListener('nb-slot', function(){ if (missedShown()) render(); });
function dismissMissed(){ if (!MISSED) return; store('seen.'+MISSED.id, '1'); MISSED = null; render(); }
function callBack(){
  if (!MISSED) return;
  var m = MISSED; store('seen.'+m.id, '1'); MISSED = null; render();
  window.open('../calls/index.html#call='+encodeURIComponent(m.peer)+'&kind='+m.kind, '_blank');
}

// The tab title flashes while it rings, so a background tab is easy to find.
var TITLE = null, FLASH = null, FLASHTEXT = '';
function flashTitle(){
  var want = ringing();
  if (want && !FLASH) {
    TITLE = document.title; FLASHTEXT = '📞 '+CUR.name+' is calling…';
    var on = false;
    FLASH = setInterval(function(){
      if (document.title != FLASHTEXT) TITLE = document.title;   // the page changed its title meanwhile
      on = !on; document.title = on ? FLASHTEXT : TITLE;
    }, 1000);
  }
  if (!want && FLASH) { clearInterval(FLASH); FLASH = null; if (document.title == FLASHTEXT) document.title = TITLE; }
}

// ---------------------------------------------------------------- the ringtone
// One Newbound tab plays it (the "calls-ringer" lock, shared with Calls). A
// tab only competes once its audio can actually play: browsers keep a page's
// audio off until that page has been clicked, so a tab nobody touched would
// hold the lock and ring silently. Others queue, and take over if it closes.
function canSound(){ return ringing() && SOUND_ON && !muted(CUR.id); }
function soundStart(){
  if (RING || LOCKABORT || WAKE || !canSound()) return;
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  var ctx = new AC();
  var id = CUR.id;
  var go = function(){
    if (!CUR || CUR.id != id || !canSound()) { try { ctx.close(); } catch (e) {} return; }
    if (ctx.state != 'running') {           // no click on this page yet: wait for one
      if (!WAKE) {
        WAKE = function(){ document.removeEventListener('pointerdown', WAKE, true); document.removeEventListener('keydown', WAKE, true); WAKE = null; ctx.resume().then(go, function(){}); };
        document.addEventListener('pointerdown', WAKE, true); document.addEventListener('keydown', WAKE, true);
      }
      return;
    }
    if (!(navigator.locks && navigator.locks.request)) return play(ctx);
    LOCKABORT = new AbortController();
    navigator.locks.request('calls-ringer', { signal: LOCKABORT.signal }, function(){
      if (!CUR || CUR.id != id || !canSound()) { try { ctx.close(); } catch (e) {} return; }
      return new Promise(function(res){ LOCKREL = res; play(ctx); });
    }).catch(function(){ try { ctx.close(); } catch (e) {} }).then(function(){ LOCKABORT = null; });
  };
  ctx.resume().then(go, go);
}
function play(ctx){
  var beep = function(){
    if (!RING || RING.ctx !== ctx) return;
    // "Ring-ring": two short bursts of a fuller chord (triangle waves, an
    // octave and a fifth over 660 Hz) through a compressor, so it is loud
    // enough to hear across a room without clipping.
    if (!ctx.__ringOut) {
      var comp = ctx.createDynamicsCompressor(), vol = ctx.createGain();
      comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 8;
      vol.gain.value = 0.9 * loud(); comp.connect(vol); vol.connect(ctx.destination);
      ctx.__ringOut = comp;
    }
    [0, 0.5].forEach(function(at){
      [[660, 0.55], [990, 0.3], [1320, 0.18]].forEach(function(n){
        var o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
        o.type = 'triangle'; o.frequency.value = n[0];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(n[1], t + 0.02);
        g.gain.setValueAtTime(n[1], t + 0.3);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
        o.connect(g); g.connect(ctx.__ringOut); o.start(t); o.stop(t + 0.45);
      });
    });
  };
  RING = { ctx: ctx, timer: setInterval(beep, 2600) };
  beep();
  render();                        // drops the "can't play sound" line
}
function soundStop(){
  if (RING) { clearInterval(RING.timer); try { RING.ctx.close(); } catch (e) {} RING = null; }
  if (LOCKREL) { var r = LOCKREL; LOCKREL = null; r(); }
  if (LOCKABORT) { try { LOCKABORT.abort(); } catch (e) {} LOCKABORT = null; }
  if (WAKE) { document.removeEventListener('pointerdown', WAKE, true); document.removeEventListener('keydown', WAKE, true); WAKE = null; }
}

// ---------------------------------------------------------------- the system notification
// Through Calls' service worker when there is one (it adds Answer / Decline
// buttons and brings the Calls tab forward); a plain one otherwise. Either
// way a click on it answers, as a click on the banner's Answer does.
var SWREG = null;
function registerWorker(){
  if (!SECURE || !('serviceWorker' in navigator) || SWREG) return;
  navigator.serviceWorker.register('../calls/sw.js', { scope: '../calls/' }).catch(function(){});
  navigator.serviceWorker.getRegistration('../calls/').then(function(r){
    if (!r) return;
    var w = r.installing || r.waiting;
    if (r.active || !w) { SWREG = r; return; }
    w.addEventListener('statechange', function(){ if (w.state == 'activated') SWREG = r; });
  }).catch(function(){});
}
function notify(){
  // In the background; or in front when no tab can play the ringtone, so
  // the system's notification sound is the ring.
  if (!ringing() || !(document.hidden || silentBrowser()) || alertsOff() || !('Notification' in window) || Notification.permission != 'granted') return;
  var c = CUR, title = c.name+' is calling', opts = {
    body: kindWord(c.kind)+' · click to answer', tag: 'calls-'+c.id, requireInteraction: true, silent: false,
    icon: '../app/asset/calls/calls.svg', data: { id: c.id, kind: c.kind, name: c.name }
  };
  var plain = function(){
    try {
      var n = new Notification(title, opts);
      n.onclick = function(){ window.focus(); n.close(); if (CUR && CUR.id == c.id && ringing()) answer(c.kind); };
      c.note = n;
    } catch (e) {}
  };
  if (SWREG && SWREG.active && SWREG.showNotification) {
    var o = {}; for (var k in opts) o[k] = opts[k];
    o.actions = [{ action: 'decline', title: 'Decline' }, { action: 'answer', title: 'Answer' }];
    SWREG.showNotification(title, o).catch(plain);
  }
  else plain();
}
function unnotify(c){
  if (!c) return;
  try { if (c.note) c.note.close(); } catch (e) {}
  if (SWREG && SWREG.getNotifications) SWREG.getNotifications({ tag: 'calls-'+c.id }).then(function(ns){ ns.forEach(function(n){ n.close(); }); }).catch(function(){});
}

// ---------------------------------------------------------------- what happens to a call
function ring(d){
  if (DONE[d.id] || (CUR && CUR.id == d.id)) return;
  if (CUR) return;                 // one at a time (the server says "busy" to a second caller)
  if (ringOff()) return;
  CUR = { id: d.id, peer: d.peer, name: d.name || 'Someone', kind: d.kind == 'video' ? 'video' : 'audio', at: Date.now(), with: withNames(d) };
  ACTED = taken(d.id) ? 'taken' : null; NOTE = null;
  if (MISSED && MISSED.peer == CUR.peer) MISSED = null;
  render(true); soundStart(); notify(); schedule();
}
// Ringing stopped here (answered or declined in some tab, or "stop ringing").
function quiet(){ soundStop(); if (CUR) unnotify(CUR); render(); }
// The call stopped ringing: answered, declined, or the caller gave up.
// d is the server's call record (with media) when there is one.
function resolve(d){
  var c = CUR; if (!c || d.id != c.id) return;
  CUR = null; DONE[c.id] = true;
  soundStop(); unnotify(c);
  var st = d.state || 'ended', reason = d.reason || '';
  if (st != 'ringing' && st != 'ended') {
    if (!ACTED) say(c.name, 'Answered in another tab');   // 'taken' already said so
  }
  else if (reason == 'declined') say(c.name, ACTED == 'declined' ? 'Call declined' : 'Declined in another tab');
  else if (!d.media && (reason == 'cancelled' || reason == 'no_answer' || reason == 'lost' || !reason)) {
    MISSED = { id: c.id, peer: c.peer, name: c.name, kind: c.kind, at: Date.now() };
  }
  ACTED = null;
  render(true); schedule();
}
function say(name, text){
  clearTimeout(NOTE_T);
  NOTE = { name: name, text: text };
  NOTE_T = setTimeout(function(){ NOTE = null; render(); }, 2500);
}

function answer(kind){
  var c = CUR; if (!c || !SECURE) return;
  store('handoff', JSON.stringify({ id: c.id, kind: kind, at: Date.now() }));
  // A user's click, so the browser lets this open (or reuse) the Calls tab.
  var w = window.open('../calls/index.html', 'nb-calls');
  if (!w) { store('handoff', null); return; }     // popup blocked: the banner stays
  ACTED = 'answered';
  store('taken.'+c.id, '1');                      // every other tab goes quiet now
  quiet();
}
function decline(){
  var c = CUR; if (!c) return;
  ACTED = 'declined'; quiet();
  cmd('decline', { id: c.id }, function(r){
    if (CUR !== c) return;
    if (ok(r) && r.data) return resolve(r.data);
    if (r && r.msg == 'That call has ended.') return resolve({ id: c.id, state: 'ended', reason: '' });
    ACTED = null; render(); soundStart();          // it didn't go through: keep ringing
  });
}

// ---------------------------------------------------------------- keeping up with the server
// Events when the websocket is up; polling too, because api.js never reopens it.
function onEvent(d){
  if (!d || !d.id || DEAD) return;
  if (CUR && d.id == CUR.id) { if (d.state != 'ringing') check(); return; }   // the record has media; the event doesn't
  if (d.dir == 'in' && d.state == 'ringing' && !CUR) check();
}
function check(){
  if (DEAD) return;
  try { if (typeof SOCK != 'undefined' && SOCK && SOCK.readyState > 1) SOCK = null; } catch (e) {}
  if (CUR) {
    var c = CUR;
    if (Date.now() - c.at > GIVE_UP_MS) { resolve({ id: c.id, state: 'ended', reason: 'gone' }); return schedule(); }
    cmd('state', { id: c.id }, function(r){
      if (CUR !== c) return;
      if (ok(r) && r.data) { if (r.data.state != 'ringing') resolve(r.data); }
      else if (r && r.msg == 'That call has ended.') resolve({ id: c.id, state: 'ended', reason: '' });
      else if (authErr(r)) { resolve({ id: c.id, state: 'ended', reason: 'gone' }); stop(); }
    });
    return schedule();
  }
  cmd('active', {}, function(r){
    if (!ok(r)) { if (authErr(r)) stop(); return; }
    var live = {};
    (r.data || []).forEach(function(d){ live[d.id] = true; if (d.dir == 'in' && d.state == 'ringing') ring(d); });
    sweep(live);
  });
  schedule();
}
// Per-call keys of calls that are over (and not on this page's missed card).
function sweep(live){
  try {
    var drop = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i), m = /^calls\.(mute|ignore|taken|seen)\.(.+)$/.exec(k || '');
      if (m && !live[m[2]] && !(CUR && CUR.id == m[2]) && !(MISSED && MISSED.id == m[2] && m[1] == 'seen')) drop.push(k);
    }
    drop.forEach(function(k){ localStorage.removeItem(k); });
  } catch (e) {}
}
function schedule(){ clearTimeout(TIMER); if (!DEAD) TIMER = setTimeout(check, CUR ? BUSY_MS : IDLE_MS); }
function stop(){ DEAD = true; clearTimeout(TIMER); soundStop(); if (BOX) BOX.innerHTML = ''; if (TOP) { var t = TOP; TOP = null; t.b.close(); } flashTitle(); }
function subscribe(tries){
  if (DEAD) return;
  if (typeof SOCK == 'undefined' || !SOCK || SOCK.readyState != 1) { if ((tries || 0) < 40) setTimeout(function(){ subscribe((tries || 0) + 1); }, 500); return; }
  subscribe_event('calls', 'CALL', onEvent);
}

// Other tabs: mute, "stop ringing here", answered somewhere, a dismissed missed call.
window.addEventListener('storage', function(e){
  if (!e.key || e.key.indexOf('calls.') != 0) return;
  if (CUR && e.key == 'calls.taken.'+CUR.id && e.newValue == '1' && !ACTED) {
    ACTED = 'taken'; say(CUR.name, 'Answered in another tab'); quiet(); return;
  }
  if (CUR && (e.key == 'calls.mute.'+CUR.id || e.key == 'calls.ignore.'+CUR.id)) {
    if (canSound()) soundStart(); else soundStop();
    if (ignored(CUR.id)) unnotify(CUR);
    render();
  }
  if (MISSED && e.key == 'calls.seen.'+MISSED.id) render();
});
document.addEventListener('visibilitychange', function(){ if (CUR) { if (document.hidden || silentBrowser()) notify(); else unnotify(CUR); } });

$(document).on('click', '.cr-root [data-cr]', function(e){
  e.preventDefault();
  var act = this.getAttribute('data-cr');
  if (act == 'answer') answer(CUR && CUR.kind);
  else if (act == 'audio') answer('audio');
  else if (act == 'decline') decline();
  else if (act == 'mute' && CUR) { store('mute.'+CUR.id, muted(CUR.id) ? null : '1'); if (canSound()) soundStart(); else soundStop(); render(); }
  else if (act == 'ignore' && CUR) { store('ignore.'+CUR.id, '1'); quiet(); }
  else if (act == 'dismiss') dismissMissed();
  else if (act == 'callback') callBack();
  else if (act == 'alerts' && NA() && NA().ask) NA().ask(function(){ if (Notification.permission == 'granted') registerWorker(); render(); });
  else if (act == 'alerts' && 'Notification' in window) Notification.requestPermission().then(function(p){ if (p == 'granted') registerWorker(); render(); });
});

// For tests and debugging.
window.NB_CALLS_RING = { state: function(){ return { cur: CUR, missed: MISSED, note: NOTE, acted: ACTED, dead: DEAD, ringing: !!RING }; } };

cmd('settings', {}, function(r){
  if (!ok(r)) { if (authErr(r)) return stop(); }
  else if (r.data) SOUND_ON = r.data.ring_sound !== false;
  if ('Notification' in window && Notification.permission == 'granted') registerWorker();
  check(); subscribe(0);
});
})();
