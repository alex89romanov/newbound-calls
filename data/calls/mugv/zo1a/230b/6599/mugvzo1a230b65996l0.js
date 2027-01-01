var me = this;
var ME = $('#'+me.UUID)[0];

// ---------------------------------------------------------------- state
// The server keeps calls and history; this page keeps the media. One call
// at a time per device; this tab's id tells its own calls from another tab's.
var TAB = 't' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
var SECURE = !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection);
// Newbound's secure address (app.https, window.NBSecure, mounted by ⌂): on a
// plain-http page opened from another device, offer it instead of only
// explaining. Without it (an older Newbound) the messages stay as they were.
function secureBtn(){ return (!SECURE && window.NBSecure && NBSecure.needed()) ? ' <button class="cl-btn small" data-act="secure">Use the secure address</button>' : ''; }
var RING_MS = 45000;        // the caller's page gives up after this (tests shorten it: localStorage calls.ring_ms)
var CONNECT_MS = 20000;     // answered but no media path: give up
var RECONNECT_MS = 30000;   // a dropped call gets this long to come back
var ICE_WAIT_MS = 3000;     // gathering cap (host candidates only: fast)
try { if (+localStorage.getItem('calls.ring_ms') > 0) RING_MS = +localStorage.getItem('calls.ring_ms'); } catch (e) {}
var HANDOFF_MS = 15000;
// Calls 6: every connection has a second data channel, `ctl`, for renegotiation
// and the newer features. Both sides send {t:'hi', v} when it opens; an older
// Calls has no ctl and says nothing, so after HI_WAIT_MS it counts as old.
var CALLS_V = 6;
// Calls 7: AI notes. This page says 7 in its hi. Notes need 7 on every leg, because a page
// that can't show "Notes on" must never be in a call that is being noted.
var MY_V = 8, NOTES_V = 7;
var NOTES_ASK_MS = 60000; // a notes request nobody answers counts as no
// Calls 8: recording. Every page in a recorded call must show the REC label, so recording
// needs 8 on every leg; an older page in the call means no recording.
var REC_V = 8;
var REC_ASK_MS = 60000; // a recording request nobody answers counts as no
var HI_WAIT_MS = 3000;     // an Answer clicked on another Newbound page (calls.ring) waits this long for us
// The ring banner on other pages opens this tab by name, so a Calls tab it
// opened before is reused rather than a new one each time. Only a top-level
// tab (not Development's preview frame), and only while Calls is in it.
try { if (window.top === window && !window.name) { window.name = 'nb-calls'; window.addEventListener('pagehide', function(){ if (window.name == 'nb-calls') window.name = ''; }); } } catch (e) {}
var UI = null; // app.ui, once it is in (uiReady)
var S = { peers: [], sel: null, check: {}, hist: [], settings: { save_chat: false, ring_sound: true },
          incoming: null, call: null, modal: null, loaded: false };

// ---------------------------------------------------------------- icons (kit: 24 grid, 1.75 stroke)
var P = {
  phone: '<path d="M7 3h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L21 14v3a2.5 2.5 0 0 1-2.5 2.5A15.5 15.5 0 0 1 4.5 5.5 2.5 2.5 0 0 1 7 3Z"/>',
  hang: '<g transform="rotate(135 12 12)"><path d="M7 3h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L21 14v3a2.5 2.5 0 0 1-2.5 2.5A15.5 15.5 0 0 1 4.5 5.5 2.5 2.5 0 0 1 7 3Z"/></g>',
  video: '<rect x="2.5" y="6.5" width="13" height="11" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5Z"/>',
  videooff: '<rect x="2.5" y="6.5" width="13" height="11" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5ZM3 3l18 18"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
  micoff: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6M3 3l18 18"/>',
  chat: '<path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5 4v-4H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/>',
  gear: '<path d="m9 3-1 3-3 1-2 4 2 2v4l4 2 3-1 3 1 4-2v-4l2-2-2-4-3-1-1-3Z"/><circle cx="12" cy="12" r="3"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M6 9.5V20h12V9.5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.4M12 16.8v.2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  in: '<path d="M17 7 7 17m0-8v8h8"/>',
  out: '<path d="M7 17 17 7m-8 0h8v8"/>',
  send: '<path d="M4 12 20 4l-4 16-4-7Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  more: '<circle cx="5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="19" cy="12" r="1.3" fill="currentColor"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3a6.5 6.5 0 0 1 3.5 5.7"/>',
  present: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M12 13V7.5M9 10l3-3 3 3"/>',
  stopshare: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M9.5 7.5l5 5m0-5-5 5"/>',
  // AI notes (Calls 7)
  spark: '<path d="M12 3.5l1.7 5 5 1.7-5 1.7-1.7 5-1.7-5-5-1.7 5-1.7Z"/><path d="M18.5 15.5l.6 1.8 1.8.6-1.8.6-.6 1.8-.6-1.8-1.8-.6 1.8-.6Z"/>',
  device: '<rect x="3" y="4.5" width="18" height="12" rx="2"/><path d="M8 20h8M12 16.5V20"/>',
  cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9A6 6 0 0 1 18 9a4.75 4.75 0 0 1-.5 9.5Z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M7 4.5v15l12-7.5Z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  // recording (Calls 8)
  rec: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none"/>',
  file: '<path d="M4 7.5V19a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19V9a1.5 1.5 0 0 0-1.5-1.5h-7L9.5 5h-4A1.5 1.5 0 0 0 4 6.5Z"/>'
};
function ic(n){ return '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+P[n]+'</svg>'; }

// ---------------------------------------------------------------- helpers
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function pad(n){ return n < 10 ? '0'+n : ''+n; }
function clock(t){ var d = new Date(t); return pad(d.getHours())+':'+pad(d.getMinutes()); }
function day(t){
  var d = new Date(t), n = new Date();
  if (d.toDateString() == n.toDateString()) return 'Today';
  var y = new Date(n.getTime() - 86400000);
  if (d.toDateString() == y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function stamp(t){ return !t ? '' : day(t) == 'Today' ? clock(t) : day(t); }
function dur(s){ s = Math.max(0, Math.floor(s)); var m = Math.floor(s/60), r = s%60; return m >= 60 ? Math.floor(m/60)+':'+pad(m%60)+':'+pad(r) : m+':'+pad(r); }
function durWords(s){ if (s < 60) return s+' sec'; return Math.round(s/60)+' min'; }
function initial(name){ var c = String(name || '?').trim().charAt(0); return c ? c.toUpperCase() : '?'; }
function peerById(id){ for (var i = 0; i < S.peers.length; i++) if (S.peers[i].id == id) return S.peers[i]; return null; }
function nameOf(id){ var p = peerById(id); return p ? p.name : 'this peer'; }
function q(sel){ return ME.querySelector(sel) || (SETDR ? SETDR.el.querySelector(sel) : null); }
function ok(r){ return r && r.status == 'ok'; }
function store(k, v){ try { if (v === undefined) return localStorage.getItem('calls.'+k); localStorage.setItem('calls.'+k, v); } catch (e) { return null; } }

function histLine(h){
  var kind = h.kind == 'video' ? 'video' : 'audio';
  var dir = h.dir == 'out' ? 'Outgoing' : 'Incoming';
  switch (h.result) {
    case 'answered': return dir+' '+kind+' · '+durWords(h.dur || 0);
    case 'missed': return 'Missed '+kind+' call';
    case 'declined': return dir+' · Declined';
    case 'busy': return dir+' · Busy';
    case 'no_answer': return dir+' · No answer';
    case 'cancelled': return dir+' · Cancelled';
    case 'failed': return dir+' · Couldn’t connect';
    case 'lost': return dir+' '+kind+' · Connection lost';
    default: return dir+' '+kind;
  }
}

// ---------------------------------------------------------------- loading
function loadPeers(cb){
  send_peers(function(r){
    if (ok(r) && Array.isArray(r.data)) { S.peers = r.data; S.loaded = true; }
    renderList();
    if (!S.call) renderMain(); // also the "Pick a peer" text once the list is in
    if (cb) cb();
  });
}
function loadHistory(){
  var p = S.sel; if (!p) return;
  send_history(p, function(r){
    if (S.sel != p || !ok(r) || !Array.isArray(r.data)) return;
    S.hist = r.data;
    var pr = peerById(p); if (pr) pr.missed = 0;
    renderList(); renderMain();
  });
}
function checkPeer(p){
  S.check[p] = { state: 'checking', at: Date.now() };
  renderMain();
  send_check(p, function(r){
    S.check[p] = { state: ok(r) && r.data ? r.data.state : 'error', detail: ok(r) && r.data ? r.data.detail : (r && r.msg), version: ok(r) && r.data ? r.data.version : '', at: Date.now() };
    if (S.sel == p) renderMain();
  });
}
function loadSettings(){ send_settings(function(r){ if (ok(r) && r.data) { S.settings = r.data; renderAllowed(); } }); loadFfmpeg(); }
// Made by others (DESIGN.md §X.23): whether FFmpeg is on this device, from
// calls.notices, for the Recordings line in Calls settings. Asked again each
// time the settings open, so a newly installed FFmpeg shows.
function loadFfmpeg(){
  if (typeof send_notices != 'function') return;
  send_notices(function(r){
    if (!ok(r) || !r.data || !Array.isArray(r.data.items)) return;
    S.ffmpeg = { found: r.data.items.some(function(i){ return i.id == 'ffmpeg'; }), device: r.data.device || 'device' };
    if (S.modal == 'settings') settingsDrawer();
  });
}

// ---------------------------------------------------------------- the list
function renderList(){
  var list = q('.cl-list');
  var peers = S.peers.slice().sort(function(a, b){
    var ta = a.last ? a.last.start : 0, tb = b.last ? b.last.start : 0;
    return (tb - ta) || ((b.connected ? 1 : 0) - (a.connected ? 1 : 0)) || String(a.name).localeCompare(String(b.name));
  });
  q('.cl-none').hidden = !S.loaded || peers.length > 0;
  var h = '';
  peers.forEach(function(p){
    var l = p.last;
    // One 40 px line (§X.4): status dot, name, last call, missed count, time.
    // The kit's side-list row (§X.4, .nb-row): its theme draws the row; Calls' own words inside.
    h += '<div class="nb-row cl-row-w'+(S.sel == p.id ? ' on' : '')+'" role="listitem">'
      + '<button type="button" class="nb-row-b cl-row'+(S.sel == p.id ? ' on' : '')+'" data-sel="'+esc(p.id)+'"'+(S.sel == p.id ? ' aria-current="true"' : '')+' aria-label="'+esc(p.name)+(p.connected ? ', online' : ', offline')+(p.missed ? ', '+p.missed+' missed' : '')+'">'
      + '<span class="cl-dot'+(p.connected ? ' on' : '')+'" title="'+(p.connected ? 'Online' : 'Offline')+'"></span>'
      + '<span class="cl-row-name">'+esc(p.name)+'</span>'
      + (l ? '<span class="cl-row-last'+(l.result == 'missed' ? ' missed' : '')+'"><span>'+esc(histLine(l))+'</span></span>'
           : '<span class="cl-row-last none"><span>No calls yet</span></span>')
      + (p.missed ? '<span class="nb-count red cl-badge" title="Missed calls">'+p.missed+'</span>' : '')
      + '<span class="cl-row-time">'+(l ? esc(stamp(l.start)) : '')+'</span>'
      + '</button></div>';
  });
  list.innerHTML = h;
  renderFoot();
}

function renderFoot(){
  var f = q('.cl-foot'), h = '';
  if (!SECURE) h = 'This page can’t use a camera or microphone. Open Calls on this computer as <b>localhost</b> to call.' + secureBtn();
  else {
    h = 'Calls ring while Calls is open in a browser tab.';
  }
  f.innerHTML = h;
}

// ---------------------------------------------------------------- a peer
function stateText(p, chk){
  if (!p.connected) return 'Offline';
  if (!chk || chk.state == 'checking') return 'Online';
  return { ok: 'Online', busy: 'Online · on another call', offline: 'Offline', not_allowed: 'Online · hasn’t allowed calls from you', not_installed: 'Online · no Calls app', error: 'Online' }[chk.state] || 'Online';
}

// The header's path (app:header, §X.2): "Calls", or "Calls ▸ marc-laptop" with
// "Calls" the way back (nb-header-title). The page starts once the header is in
// (app.ui, kit v5); if the header was slower than app.ui's 3 s, the path
// follows when it comes (nb-header-ready).
var HEAD = { want: null, at: null };
function renderHead(p){
  HEAD.want = p ? p.name : '';
  var h = q('.cl-hdr');
  if (!h || !h.api || !h.api.setPath) {
    if (!HEAD.wait) { HEAD.wait = true; document.addEventListener('nb-header-ready', function(){ HEAD.wait = false; renderHead(S.sel ? peerById(S.sel) : null); }, { once: true }); }
    return;
  }
  if (HEAD.at === HEAD.want) return;
  HEAD.at = HEAD.want;
  h.api.setPath(HEAD.want ? [{ label: HEAD.want }] : []);
}
function hdrBtn(k){ return q(k == 'settings' ? '.nb-hdr-gear' : '.nb-hdr a[aria-label="Help"]'); }
function renderMain(){
  var main = q('.cl-main');
  var p = S.sel ? peerById(S.sel) : null;
  ME.querySelector('.cl').classList.toggle('open', !!p);
  renderHead(p);
  if (!p) { main.innerHTML = S.peers.length ? '<div class="cl-body"><div class="cl-col"><div class="nb-ph cl-first"><h2>Calls</h2><p>Pick a peer on the left to call them.</p></div></div></div>' : '<div class="cl-blank"></div>'; return; }
  var chk = S.check[p.id];
  var st = chk ? chk.state : 'checking';
  var can = SECURE && p.connected && (st == 'ok');
  // The page heading (§X.5): the person, on the content's left edge; then the call buttons, the main one last.
  var h = '<div class="cl-body"><div class="cl-col"><div class="cl-ph"><div class="cl-ava" style="'+avStyle(p.id)+'" aria-hidden="true"><span>'+esc(initial(p.name))+'</span></div>'
    + '<div><div class="cl-phn"><h2>'+esc(p.name)+'</h2>'+(UI && UI.info ? UI.info({ name: p.name, text: 'The device Calls rings when you call '+p.name+'.', details: [{ title: 'Peer ID', value: p.id }] }) : '')+'</div><div class="cl-ph-sub"><span class="cl-dot'+(p.connected ? ' on' : '')+'" aria-hidden="true"></span>'+esc(stateText(p, chk))+'</div></div></div>'
    + '<div class="cl-acts">'
    + '<button class="cl-btn" data-call="audio"'+(can ? '' : ' disabled')+'>'+ic('phone')+'Audio call</button>'
    + '<button class="cl-btn primary" data-call="video"'+(can ? '' : ' disabled')+'>'+ic('video')+'Video call</button></div>';
  var why = '', warn = false;
  if (!SECURE) { why = 'This page can’t use a camera or microphone, because it isn’t opened as <b>localhost</b> on this computer (or over HTTPS). Open Calls on the computer you’re calling from.' + secureBtn(); warn = true; }
  else if (!p.connected || st == 'offline') why = esc(p.name)+' is offline. You can call when their device is back online.';
  else if (st == 'checking') why = '';
  else if (st == 'not_allowed') why = esc(p.name)+' hasn’t allowed calls from you yet. They can turn on <b>“Can call me”</b> for you in their Calls app.';
  else if (st == 'not_installed') why = esc(p.name)+' doesn’t have Calls yet. Calls needs to be installed on both devices.';
  else if (st == 'busy') why = esc(p.name)+' is on another call right now.';
  else if (st == 'error') why = 'Couldn’t reach '+esc(p.name)+'’s Calls: '+esc(chk.detail || 'unknown error')+' <button class="cl-btn small" data-act="recheck">Try again</button>';
  if (why) h += '<div class="cl-why'+(warn ? ' warn' : '')+'">'+(warn ? '<span class="cl-warn" aria-hidden="true">⚠</span>' : ic('info'))+'<span>'+why+'</span></div>';
  // the "Can call me" switch = this device's Calls group
  var sub = p.admin ? esc(p.name)+' is an admin on this device, so they can always call. Change that in <a class="cl-link" href="../security/index.html">Security</a>.'
                    : 'Adds '+esc(p.name)+' to the Calls group in Security. Turn off to block their calls.';
  h += '<div class="cl-sect"><span class="lbl">Permission</span><div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">'+esc(p.name)+' can call me</div>'
    + '<div class="cl-opt-sub">'+sub+'</div></div>'
    + '<button type="button" class="nb-sw cl-sw" role="switch" aria-checked="'+(!!p.allow)+'" data-act="allow"'+(p.admin ? ' aria-disabled="true"' : '')+' aria-label="'+esc(p.name)+' can call me"><i aria-hidden="true"></i></button></div></div>';
  h += '<div class="cl-sect"><span class="lbl">Calls with '+esc(p.name)+'</span><div class="cl-hist">';
  if (!S.hist.length) h += '<div class="cl-hnone">No calls yet.</div>';
  S.hist.forEach(function(x, i){
    h += '<div class="cl-h'+(x.result == 'missed' ? ' missed' : '')+'">'+ic(x.dir == 'out' ? 'out' : 'in')
      + '<span class="cl-h-what">'+esc(histLine(x))+'</span><span class="cl-h-when">'+esc(day(x.start)+' '+clock(x.start))+'</span>'
      + (x.chat && x.chat.length ? '<button class="cl-h-chat" data-chat="'+i+'">View chat ('+x.chat.length+')</button>' : '')
      + '</div>' + recHistRows(x) + ntHistRow(x);
  });
  h += '</div></div></div></div>';
  main.innerHTML = h;
}

function select(id){
  if (S.sel != id) S.hist = [];
  S.sel = id;
  renderList();
  renderMain();
  loadHistory();
  var c = S.check[id];
  if (!c || Date.now() - c.at > 15000 || c.state != 'ok') checkPeer(id);
}

// ---------------------------------------------------------------- media
function mediaError(e){
  var n = e && e.name;
  if (n == 'NotAllowedError' || n == 'SecurityError') return 'Calls can’t use your microphone or camera. Allow them for this page in the browser’s address bar, then try again.';
  if (n == 'NotFoundError' || n == 'OverconstrainedError') return 'No microphone was found on this device.';
  if (n == 'NotReadableError') return 'Your microphone or camera is in use by another app.';
  return 'Couldn’t start your microphone or camera'+(e && e.message ? ': '+e.message : '.');
}
function constraints(video){
  var mic = store('mic'), cam = store('cam');
  return { audio: mic ? { deviceId: { ideal: mic } } : true,
           video: video ? (cam ? { deviceId: { ideal: cam } } : true) : false };
}
// A video call falls back to sound only when there is no camera.
function getMedia(kind){
  if (kind != 'video') return navigator.mediaDevices.getUserMedia(constraints(false));
  return navigator.mediaDevices.getUserMedia(constraints(true)).catch(function(e){
    if (e && (e.name == 'NotFoundError' || e.name == 'NotReadableError' || e.name == 'OverconstrainedError'))
      return navigator.mediaDevices.getUserMedia(constraints(false)).then(function(s){ s.noCamera = true; return s; });
    throw e;
  });
}
function stopStream(s){ if (s) s.getTracks().forEach(function(t){ t.stop(); }); }

// Wait for ICE gathering (one SDP carries every candidate), capped.
function waitIce(pc){
  return new Promise(function(res){
    if (pc.iceGatheringState == 'complete') return res();
    var done = false;
    function fin(){ if (!done) { done = true; pc.removeEventListener('icegatheringstatechange', chk); res(); } }
    function chk(){ if (pc.iceGatheringState == 'complete') fin(); }
    pc.addEventListener('icegatheringstatechange', chk);
    setTimeout(fin, ICE_WAIT_MS);
  });
}

// ---------------------------------------------------------------- the call
function newCall(o){
  var c = { id: o.id || null, peer: o.peer, name: o.name || nameOf(o.peer), kind: o.kind, dir: o.dir, phase: o.phase,
           mic: true, cam: o.kind == 'video', chatOpen: false, msgs: [], unread: 0, start: 0,
           timers: {}, stream: null, reason: '', detail: '', note: '',
           // share screen: share = null | 'me' | the sharing peer's id; screen = my shared stream
           share: null, screen: null,
           // Calls 6 groups: one leg per person (pc, chat, ctl, streams), by peer id. The leg
           // Newbound rang first is the main one (c.peer, c.id). room = '' for a one-to-one call.
           legs: {}, room: '', host: '', members: [],
           // roster: everyone in the room I know of (id -> {id, name, v, at}); invited: who a member
           // announced (id -> the member); myAt: when I joined, as the person who added me said
           roster: {}, invited: {}, myAt: 0, peopleOpen: false,
           // failed: people who couldn't join (id -> {name, text}), for Try again in People
           failed: {},
           // Calls 7 AI notes: who takes them ('me' or a peer id), and the Notes panel
           notes: notesBlank(), notesOpen: false,
           // Calls 8 recording: who records ('me' or a peer id), and what
           rec: recBlank() };
  newLeg(c, { peer: o.peer, name: c.name, id: c.id, dir: o.dir });
  // The main leg's connection, as one-to-one code (and the tests) read it: c.pc, c.remote, c.peerV ...
  LEG_FIELDS.forEach(function(k){
    Object.defineProperty(c, k, { enumerable: false, configurable: true,
      get: function(){ var L = mainLeg(c); return L ? L[k] : undefined; },
      set: function(v){ var L = mainLeg(c); if (L) L[k] = v; } });
  });
  return c;
}
var LEG_FIELDS = ['pc', 'dc', 'ctl', 'remote', 'extra', 'camSid', 'rshare', 'peerV', 'polite', 'makingOffer', 'negPending',
                  'sigSeen', 'quality', 'route', 'remoteCam', 'remoteMic', 'screenTx', 'screenSid'];
function newLeg(c, o){
  var L = { peer: o.peer, name: o.name || nameOf(o.peer), id: o.id || null, dir: o.dir, polite: o.dir == 'in',
            pc: null, dc: null, ctl: null, remote: null, camSid: '', extra: {}, rshare: null, peerV: null,
            makingOffer: false, negPending: false, sigSeen: 0, quality: 3, route: '', remoteCam: undefined, remoteMic: undefined,
            screenTx: null, screenSid: '', start: 0, timers: {} };
  c.legs[o.peer] = L;
  return L;
}
function mainLeg(c){ return c && c.legs ? c.legs[c.peer] : null; }
function legList(c){ return c && c.legs ? Object.keys(c.legs).map(function(k){ return c.legs[k]; }) : []; }
function legById(c, id){ return legList(c).filter(function(L){ return L.id && L.id == id; })[0] || null; }
function solo(c){ return legList(c).length <= 1; }
function clearLegTimers(L){ for (var k in L.timers) { clearTimeout(L.timers[k]); clearInterval(L.timers[k]); } L.timers = {}; }
function clearTimers(c){
  for (var k in c.timers) { clearTimeout(c.timers[k]); clearInterval(c.timers[k]); } c.timers = {};
  legList(c).forEach(clearLegTimers);
}
function closeLegPC(L){
  clearLegTimers(L);
  try { if (L.dc) L.dc.close(); } catch (e) {}
  try { if (L.ctl) L.ctl.close(); } catch (e) {}
  try { if (L.pc) L.pc.close(); } catch (e) {}
}
// One person's connection ended while others go on (groups): drop just that leg.
function closeLeg(c, L){
  if (!c.legs[L.peer] || L.peer == c.peer && solo(c)) return;
  closeLegPC(L);
  delete c.legs[L.peer];
  applyCaps(c);
  if (c.share == L.peer) c.share = null;
  var a = q('.cl-video audio[data-leg="'+L.peer+'"]'); if (a) { a.srcObject = null; a.remove(); }
  if (S.call === c) renderCall();
}

function makePC(c, L){
  L = L || mainLeg(c);
  var pc = new RTCPeerConnection({ iceServers: [] }); // Phases 1-2: no outside servers
  L.pc = pc;
  L.dc = pc.createDataChannel('chat', { negotiated: true, id: 0 });
  L.dc.onopen = function(){ sendState(c, L); };
  L.dc.onmessage = function(e){
    var m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m && m.state && typeof m.state == 'object') {
      L.remoteCam = m.state.cam !== false; L.remoteMic = m.state.mic !== false;
      if (S.call === c) renderCall();
      return;
    }
    if (!m || typeof m.t != 'string' || !m.t) return;
    if (typeof m.id == 'string' && c.msgs.some(function(x){ return x.id == m.id; })) return;
    c.msgs.push({ me: false, t: m.t.slice(0, 4000), at: Date.now(), from: L.peer, name: L.name, id: typeof m.id == 'string' ? m.id.slice(0, 40) : '' });
    if (!c.chatOpen) c.unread++;
    if (S.call === c) { renderChat(); renderControls(); }
  };
  pc.ontrack = function(e){
    // Their first stream is their camera (and mic); a later, different stream is a screen.
    var s = e.streams && e.streams[0];
    if (s && !L.camSid) L.camSid = s.id;
    if (s && s.id != L.camSid) {
      L.extra[s.id] = s;
      e.track.onunmute = e.track.onmute = e.track.onended = function(){ if (S.call === c) renderCall(); };
      if (S.call === c) renderCall();
      return;
    }
    if (!L.remote) L.remote = new MediaStream();
    if (L.remote.getTracks().indexOf(e.track) < 0) L.remote.addTrack(e.track);
    // A video track starts muted and unmutes when frames arrive; the other
    // side turning its camera off mutes it again. Redraw on both.
    e.track.onunmute = e.track.onmute = e.track.onended = function(){ if (S.call === c) renderCall(); };
    if (L === mainLeg(c)) attachRemote(c); else legAudio(c, L);
  };
  pc.oniceconnectionstatechange = function(){ onIce(c, L); };
  // Tests set calls.no_ctl to play an older Calls, which has no ctl channel.
  if (store('no_ctl') != '1') {
    L.ctl = pc.createDataChannel('ctl', { negotiated: true, id: 1 });
    L.ctl.onopen = function(){
      ctlSend(L, { t: 'hi', v: MY_V });
      L.timers.hi = setTimeout(function(){ if (L.peerV == null) { L.peerV = 0; if (S.call === c) renderCall(); } }, HI_WAIT_MS);
    };
    L.ctl.onmessage = function(e){ onCtl(c, L, e.data); };
  }
  pc.onnegotiationneeded = function(){ if (L.start) negotiate(c, L); };
  return pc;
}

// ---- the control channel (Calls 6), one per leg
function ctlSend(L, m){
  if (!L || !L.ctl || L.ctl.readyState != 'open') return false;
  try { L.ctl.send(JSON.stringify(m)); return true; } catch (e) { return false; }
}
// The newer features need Calls 6 on both sides of every leg.
function legOK(L){ return !!L && L.peerV >= CALLS_V; }
// Everyone connected is on Calls 6 (someone still ringing or connecting doesn't count yet:
// they get the newer things, like a screen being shared, when their ctl says hi).
function newOK(c){ var ls = legList(c).filter(function(L){ return L.start; }); return ls.length > 0 && ls.every(legOK); }
// ctl travels over the leg's own media path: use it only while that path is up.
// A dropped leg restarts through the signal door instead (restartIce).
function ctlReady(L){
  var s = L.pc && L.pc.iceConnectionState;
  return legOK(L) && !!L.ctl && L.ctl.readyState == 'open' && (s == 'connected' || s == 'completed');
}
function onCtl(c, L, data){
  if (S.call !== c || c.legs[L.peer] !== L) return;
  var m; try { m = JSON.parse(data); } catch (x) { return; }
  if (!m || typeof m.t != 'string') return;
  if (m.t == 'hi') {
    var v = Math.floor(+m.v) || 0;
    clearTimeout(L.timers.hi); delete L.timers.hi;
    if (L.peerV !== v) { L.peerV = v; renderCall(); }
    if (v >= NOTES_V) notesCheckLegs(c);
    recCheckLegs(c);
    if (L.negPending) negotiate(c, L);
    // ctl opens a moment after the connection: who is in the room goes out now.
    if (c.room && v >= CALLS_V) ctlSend(L, roomMsg(c));
    // Someone who joins while I share gets my screen too.
    if (c.share == 'me' && c.screen && v >= CALLS_V) legShare(L, c.screen, c.screen.getVideoTracks()[0]);
    return;
  }
  if (m.t == 'sdp' && m.d && (m.d.type == 'offer' || m.d.type == 'answer') && typeof m.d.sdp == 'string') onCtlSdp(c, L, m.d);
  if (m.t == 'share') onShareMsg(c, L, !!m.on, typeof m.stream == 'string' ? m.stream.slice(0, 100) : '');
  if (m.t == 'room') onRoomMsg(c, L, m);
  if (m.t == 'relay') onRelay(c, L, m);
  if (m.t == 'notes') onNotesMsg(c, L, m);
  if (m.t == 'rec') onRecMsg(c, L, m);
}

// ---- AI notes (Calls 7)
// The note-taker's device does the work, through the optional callnotes add-on. Calls itself
// asks everyone first, shows who takes notes, and lets anyone stop them. Without callnotes
// there is no Notes button, but the label, the ask and Stop still work, so a person with no
// AI installed still sees that notes are on and can say no. Messages: {t:'notes', ...} on ctl.
S.notesCap = null; // {ready, model: {name, online}} from callnotes.status, or null
function notesBlank(){ return { st: 'off', by: '', model: null, yes: {}, wait: {}, lines: [] }; }
function cleanModel(m){ return { name: String(m && m.name || 'the AI model').slice(0, 80), online: !!(m && m.online) }; }
function notesProbe(){
  // Test switch for the automated tests: calls.notes_stub = {"model":{...}} acts as a ready callnotes.
  var stub = store('notes_stub');
  if (stub) { try { var s = JSON.parse(stub); S.notesCap = { ready: true, model: cleanModel(s.model) }; } catch (e) { S.notesCap = null; } return; }
  // Ask callnotes only when it is installed: an unknown library answers 404.
  fetch('../app/libs', { credentials: 'same-origin' }).then(function(r){ return r.json(); }).then(function(r){
    var has = r && Array.isArray(r.data) && r.data.some(function(l){ return l && l.id == 'callnotes'; });
    // The history's Read links need the add-on, ready or not.
    if (!!has != !!S.notesLib) { S.notesLib = !!has; if (S.sel && S.hist.length) renderMain(); }
    return has ? fetch('../callnotes/status', { credentials: 'same-origin' }).then(function(x){ return x.json(); }) : null;
  }).then(function(r){
    S.notesCap = r && ok(r) && r.data && r.data.ready ? { ready: true, model: cleanModel(r.data.model) } : null;
    if (S.call) renderControls();
  }).catch(function(){ S.notesCap = null; });
}
function notesLegs(c){ return legList(c).filter(function(L){ return L.start; }); }
// Someone connected whose Calls can't show "Notes on" (older than 7, or no ctl at all).
function notesOld(c){ return notesLegs(c).filter(function(L){ return L.peerV != null && L.peerV < NOTES_V; })[0] || null; }
function notesMine(c){ return !!c && c.notes.by == 'me'; }
function notesRunning(c){ return !!c && (c.notes.st == 'on' || c.notes.st == 'paused'); }
function notesByName(c){ var L = c.legs[c.notes.by]; return L ? L.name : 'Someone'; }
function notesState(c){ return { t: 'notes', on: notesRunning(c), paused: c.notes.st == 'paused', model: c.notes.model }; }
function notesSendAll(c, m){ notesLegs(c).forEach(function(L){ ctlSend(L, m); }); }
// The note-taker presses Ask everyone.
function notesAsk(c){
  var ls = notesLegs(c);
  if (!S.notesCap || !ls.length || c.notes.st != 'off') return;
  if (notesOld(c)) { S.modal = 'notesold'; renderModal(); return; }
  ntWarm();
  c.notes = notesBlank(); c.notes.st = 'asking'; c.notes.by = 'me'; c.notes.model = S.notesCap.model;
  ls.forEach(function(L){ c.notes.wait[L.peer] = 1; ctlSend(L, { t: 'notes', ask: true, model: c.notes.model }); });
  clearTimeout(c.timers.notesAsk);
  c.timers.notesAsk = setTimeout(function(){
    if (S.call !== c || c.notes.st != 'asking') return;
    var who = Object.keys(c.notes.wait).map(function(p){ return c.legs[p] ? c.legs[p].name : ''; }).filter(Boolean);
    notesOff(c, (who.length ? who.join(' and ') : 'Someone')+' didn’t answer, so there are no AI notes for this call.');
  }, NOTES_ASK_MS);
  renderCall();
}
// Notes end here; when I take them, everyone is told.
function notesOff(c, why){
  var mine = notesMine(c);
  clearTimeout(c.timers.notesAsk);
  c.notes = notesBlank(); c.notesOpen = false;
  if (mine) notesSendAll(c, { t: 'notes', on: false });
  if (S.modal == 'notesinfo' || S.modal == 'notes') { S.modal = null; renderModal(); }
  if (why) showNote(c, why); else renderCall();
}
// While I take notes: ask anyone who joins, and stop if someone's Calls can't show it.
function notesCheckLegs(c){
  if (!notesMine(c) || c.notes.st == 'off') return;
  var old = notesOld(c);
  if (old) { notesOff(c, 'Notes stopped: '+old.name+'’s Calls is older and can’t show that notes are on.'); return; }
  if (!notesRunning(c)) return;
  notesLegs(c).forEach(function(L){
    if (L.peerV >= NOTES_V && !c.notes.yes[L.peer] && !c.notes.wait[L.peer]) { c.notes.wait[L.peer] = 1; ctlSend(L, { t: 'notes', ask: true, late: true, model: c.notes.model }); }
  });
}
function onNotesMsg(c, L, m){
  if (m.ask === true) {
    // Someone wants to take notes, or I joined a call that has them.
    if (c.notes.st != 'off' && c.notes.by != L.peer) { ctlSend(L, { t: 'notes', answer: 'busy' }); return; }
    c.notes = notesBlank(); c.notes.st = 'asking'; c.notes.by = L.peer; c.notes.model = cleanModel(m.model);
    if ((S.settings.notes_always || []).indexOf(L.peer) >= 0) { ctlSend(L, { t: 'notes', answer: 'yes' }); renderCall(); return; }
    S.notesAsk = { peer: L.peer, name: L.name, model: c.notes.model, late: m.late === true };
    renderModal(); renderCall(); return;
  }
  if (typeof m.answer == 'string' && notesMine(c)) {
    if (!c.notes.wait[L.peer]) return;
    delete c.notes.wait[L.peer];
    if (m.answer == 'yes') c.notes.yes[L.peer] = 1;
    else if (c.notes.st == 'asking') { notesOff(c, m.answer == 'busy' ? L.name+' is already in a call with notes.' : L.name+' said no, so there are no AI notes for this call.'); return; }
    else return; // a late joiner who doesn't allow notes leaves the call
    if (c.notes.st == 'asking' && !Object.keys(c.notes.wait).length) {
      clearTimeout(c.timers.notesAsk); c.notes.st = 'on'; c.notesOpen = true; c.chatOpen = false; c.peopleOpen = false;
      ntBegin(c);
      notesSendAll(c, notesState(c)); showNote(c, 'Everyone allowed it. Taking notes.'); return;
    }
    if (notesRunning(c)) ctlSend(L, notesState(c));
    renderCall(); return;
  }
  if (m.stop === true && notesMine(c)) { notesOff(c, L.name+' stopped the notes. The notes so far are kept.'); return; }
  if (typeof m.on == 'boolean' && c.notes.by == L.peer) {
    if (!m.on) {
      var was = notesRunning(c);
      c.notes = notesBlank();
      if (S.notesAsk && S.notesAsk.peer == L.peer) { S.notesAsk = null; renderModal(); }
      if (S.modal == 'notesinfo') { S.modal = null; renderModal(); }
      if (was) showNote(c, L.name+'’s notes stopped.'); else renderCall();
      return;
    }
    c.notes.st = m.paused === true ? 'paused' : 'on';
    if (m.model) c.notes.model = cleanModel(m.model);
    renderCall();
  }
}
// My answer to a notes request.
function notesAnswer(yes){
  var a = S.notesAsk, c = S.call, box = q('[data-notes-always]'), always = !!(box && box.checked);
  S.notesAsk = null; renderModal();
  if (!a || !c || !c.legs[a.peer]) return;
  var L = c.legs[a.peer];
  if (yes && always) send_notes_always(a.peer, true, function(r){ if (ok(r) && r.data) S.settings = r.data; });
  if (!yes && a.late) { ctlSend(L, { t: 'notes', answer: 'leave' }); hangup(); return; }
  ctlSend(L, { t: 'notes', answer: yes ? 'yes' : 'no' });
  if (!yes) c.notes = notesBlank();
  renderCall();
}
// Stop: the note-taker ends them; anyone else asks the note-taker to.
function notesStop(c){
  if (notesMine(c)) { notesOff(c, 'Notes stopped. The notes so far are written when the call ends.'); return; }
  var L = c.legs[c.notes.by], name = notesByName(c);
  if (L) ctlSend(L, { t: 'notes', stop: true });
  c.notes = notesBlank(); S.modal = null; renderModal();
  showNote(c, 'You stopped the notes. '+name+' is told.');
}
function notesPause(c){
  if (!notesMine(c) || !notesRunning(c)) return;
  c.notes.st = c.notes.st == 'paused' ? 'on' : 'paused';
  notesSendAll(c, notesState(c));
  showNote(c, c.notes.st == 'paused' ? 'Notes paused for everyone. Nothing is saved until you resume.' : 'Notes on again.');
}
// Where the work happens, said plainly: speech to text never leaves the device; the summary may.
function notesWhere(model, where){
  var m = model || cleanModel(null);
  return '<div class="cl-where"><div>'+ic('device')+'<span>Speech becomes text on '+where+' (Whisper). No sound goes online.</span></div>'
    + (m.online ? '<div class="warn">'+ic('cloud')+'<span>⚠ The summary is written by <b>'+esc(m.name)+'</b>, online. The text of the call is sent there.</span></div>'
                : '<div>'+ic('device')+'<span>The summary is written by '+esc(m.name)+', on '+where+'. Nothing goes online.</span></div>')
    + '</div>';
}
function notesPill(c){
  var n = c.notes;
  if (n.st == 'asking') return notesMine(c) ? '<span class="cl-pill cl-pill-wait">Asking for notes · '+Object.keys(n.yes).length+' of '+(Object.keys(n.yes).length + Object.keys(n.wait).length)+'</span>' : '';
  if (!notesRunning(c)) return '';
  var paused = n.st == 'paused', mine = notesMine(c);
  return '<button class="cl-pill cl-pill-notes'+(paused ? ' paused' : '')+'" data-act="'+(mine ? 'notespanel' : 'notesinfo')+'" title="'+(mine ? 'Open the notes panel' : esc(notesByName(c))+' is taking notes')+'">'
    + (paused ? 'Notes paused' : mine ? 'Notes on' : 'Notes on · '+esc(notesByName(c)))+'</button>';
}
function notesButton(c){
  if (!S.notesCap) return '';
  var n = c.notes, mine = notesMine(c), theirs = n.st != 'off' && !mine, old = notesOld(c), live = c.phase == 'live';
  var title = theirs ? notesByName(c)+' is taking notes' : mine && n.st == 'asking' ? 'Asking everyone' : mine ? 'The notes panel'
    : old ? old.name+'’s Calls is older. Ask them to update.' : !live ? 'Take notes with AI (once the call is connected)' : 'Take notes with AI';
  var on = mine && notesRunning(c) ? c.notesOpen : S.modal == 'notes';
  return '<div class="cl-rbw"><button class="cl-rb'+(on ? ' on' : '')+'" data-act="notes" aria-pressed="'+!!on+'" title="'+esc(title)+'"'+(theirs || !live || n.st == 'asking' ? ' disabled' : '')+'>'+ic('spark')+'</button>Notes</div>';
}
function renderNotes(){
  var c = S.call, box = q('.cl-notes');
  if (!c || !box) return;
  var n = c.notes, show = c.notesOpen && notesMine(c) && notesRunning(c) && c.phase != 'ended';
  box.hidden = !show;
  if (!show) return;
  var paused = n.st == 'paused', m = n.model || cleanModel(null), nt = c.nt, lines = nt ? nt.lines : n.lines;
  var h = '<div class="cl-dh"><h2>Notes</h2><button class="cl-iconbtn" data-act="notespanel" title="Close the notes panel" aria-label="Close the notes panel">'+ic('close')+'</button></div>'
    + '<div class="cl-nstat'+(paused ? ' paused' : '')+'"><span class="st">'+(paused ? 'Paused. Nothing is saved.' : 'Taking notes')+'</span>'
    + '<dl class="cl-nwhere"><dt>Text</dt><dd>Whisper, on this device</dd><dt>Notes</dt><dd'+(m.online ? ' class="warn"' : '')+'>'+(m.online ? '⚠ ' : '')+esc(m.name)+(m.online ? ', online' : ', on this device')+'</dd></dl>'
    + (nt && nt.err ? '<span class="cl-nbehind warn">'+esc(nt.err)+'</span>'
      : nt && !paused && nt.behind >= 60 ? '<span class="cl-nbehind">About '+Math.round(nt.behind / 60)+' min behind. This device is slow; it catches up after the call.</span>' : '')
    + '</div><div class="cl-nlines" aria-live="polite">';
  if (!lines.length) h += '<div class="cl-note">Lines appear here a few seconds after people speak.</div>';
  lines.forEach(function(l){ h += '<div class="cl-nl" style="'+avStyle(l.from)+'"><div class="w"><b>'+esc(l.name)+'</b><span>'+clock(l.at)+'</span></div><div class="t">'+esc(l.t)+'</div></div>'; });
  h += '</div><div class="cl-nfoot"><div class="cl-nrow"><button class="cl-btn" data-act="notespause">'+ic(paused ? 'play' : 'pause')+(paused ? 'Resume' : 'Pause')+'</button>'
    + '<button class="cl-btn" data-act="notesstop">'+ic('stop')+'Stop notes</button></div>'
    + '<p class="cl-text">Everyone sees “'+(paused ? 'Notes paused' : 'Notes on')+'” at the top of their call. The notes are written when the call ends.</p></div>';
  box.innerHTML = h;
  var ls = q('.cl-nlines'); if (ls) ls.scrollTop = ls.scrollHeight;
}

// ---- AI notes: each person's speech, cut at pauses, to this device's Call notes (N3; no protocol change)
// The note-taker's page taps each person's sound: my microphone, and the sound of
// everyone who allowed notes (each leg brings one person, so every line has the
// right name with no guessing). A piece ends after 400 ms of quiet, or at 15 s, and
// one with less than 250 ms of speech is dropped. Each piece goes to this device's
// own Newbound as WAV, 16 kHz mono (callnotes.piece), which turns it into text with
// Whisper and hands the lines back (callnotes.lines, every 2 s). Paused time isn't
// tapped at all. Nothing goes to anyone else. When the call ends, the last pieces
// go up and callnotes.finish has the notes written.
// Test switch: with calls.notes_stub set, pieces are counted in c.nt.sent instead of sent.
var NT_RATE = 16000, NT_FRAME = 320, NT_FRAME_MS = 20, NT_QUIET_MS = 400, NT_MAX_MS = 15000, NT_MIN_VOICE_MS = 250, NT_PRE_MS = 200, NT_LEVEL = 0.01, NT_QUEUE = 100;
var NT_WORKLET = "class T extends AudioWorkletProcessor{constructor(){super();this.b=[];this.n=0;}process(i){var c=i[0]&&i[0][0];if(c){this.b.push(c.slice(0));this.n+=c.length;if(this.n>=2048){var o=new Float32Array(this.n),k=0;for(var j=0;j<this.b.length;j++){o.set(this.b[j],k);k+=this.b[j].length;}this.port.postMessage(o,[o.buffer]);this.b=[];this.n=0;}}return true;}}registerProcessor('cl-notes-tap',T);";
function ntStub(){ return !!store('notes_stub'); }
function ntPost(cmd, fields, cb){
  var fd = new FormData();
  for (var k in fields) { if (fields[k] instanceof Blob) fd.append(k, fields[k], 'piece.wav'); else fd.append(k, fields[k]); }
  fetch('../callnotes/'+cmd, { method: 'POST', body: fd, credentials: 'same-origin' }).then(function(x){ return x.json(); })
    .then(function(j){ if (cb) cb(j); }).catch(function(){ if (cb) cb(null); });
}
// The AudioContext (and its tap module) start on the click, when the browser lets sound start.
function ntWarm(){
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!S.ntCtx && AC) {
      S.ntCtx = new AC();
      if (S.ntCtx.audioWorklet && window.AudioWorkletNode) {
        var url = URL.createObjectURL(new Blob([NT_WORKLET], { type: 'text/javascript' }));
        S.ntCtx.audioWorklet.addModule(url).then(function(){ S.ntWorklet = true; }).catch(function(){});
      }
    }
    if (S.ntCtx && S.ntCtx.state == 'suspended') S.ntCtx.resume();
  } catch (e) {}
}
// Everyone whose speech is noted: me, and everyone who allowed it.
function ntPeople(c){
  var p = [{ id: S.me || 'me', name: S.myName || 'You' }];
  notesLegs(c).forEach(function(L){ if (c.notes.yes[L.peer]) p.push({ id: L.peer, name: L.name }); });
  return p;
}
// Notes are on, mine: tell Call notes who is in the call, then tap and send.
function ntBegin(c){
  if (!c.nt) c.nt = { room: c.room || c.id, taps: {}, up: [], busy: false, tries: 0, n: 0, lines: [], behind: 0, err: '', people: '', tick: 0, sent: [], stub: ntStub() };
  c.nt.model = c.notes.model || c.nt.model;
  ntWarm();
  ntStart(c);
  clearInterval(c.timers.nt);
  c.timers.nt = setInterval(function(){ ntTick(c); }, 1000);
}
function ntStart(c){
  var nt = c.nt, p = JSON.stringify(ntPeople(c));
  if (p == nt.people) return;
  nt.people = p;
  if (nt.stub) return;
  ntPost('start', { room: nt.room, people: p, tz: String(-new Date().getTimezoneOffset()) }, function(j){
    if (S.call !== c || c.nt !== nt || ok(j)) return;
    nt.people = '';
    if (notesMine(c) && notesRunning(c)) notesOff(c, 'Notes stopped: '+((j && j.msg) || 'Call notes on this device didn’t answer.'));
  });
}
function ntTick(c){
  var nt = c.nt;
  if (S.call !== c || !nt) return;
  ntTaps(c, notesMine(c) && c.notes.st == 'on' && c.phase == 'live');
  if (notesMine(c) && notesRunning(c)) ntStart(c);
  if (!nt.stub && ++nt.tick % 2 == 0) ntPoll(c);
}
// The lines so far, and how far Whisper is behind. Asking also tells Call notes the page is still here.
function ntPoll(c){
  var nt = c.nt;
  if (nt.polling) return;
  nt.polling = true;
  ntPost('lines', { room: nt.room, since: String(nt.n) }, function(j){
    nt.polling = false;
    if (!j || !ok(j) || !j.data) return;
    var d = j.data, add = Array.isArray(d.lines) ? d.lines : [], was = nt.behind + '|' + nt.err;
    add.forEach(function(l){ if (l && typeof l.t == 'string') nt.lines.push({ from: String(l.from || ''), name: String(l.name || ''), at: +l.at || 0, t: l.t }); });
    nt.n += add.length;
    if (nt.lines.length > 300) nt.lines.splice(0, nt.lines.length - 300);
    nt.behind = +d.behind || 0; nt.err = String(d.error || '');
    if (S.call === c && (add.length || was != nt.behind + '|' + nt.err)) renderNotes();
  });
}
// One tap per voice: add the ones that are new, drop the ones that went (or all, when paused or off).
function ntTaps(c, on){
  var nt = c.nt, want = {};
  if (on) {
    var add = function(t, who, name){ if (t && t.readyState == 'live') want[t.id] = { t: t, who: who, name: name }; };
    if (c.stream) c.stream.getAudioTracks().forEach(function(t){ add(t, S.me || 'me', S.myName || 'You'); });
    notesLegs(c).forEach(function(L){ if (c.notes.yes[L.peer] && L.remote) L.remote.getAudioTracks().forEach(function(t){ add(t, L.peer, L.name); }); });
  }
  for (var id in nt.taps) if (!want[id]) { ntUntap(nt.taps[id]); delete nt.taps[id]; }
  for (var k in want) if (!nt.taps[k]) nt.taps[k] = ntTap(c, want[k]);
}
function ntTap(c, w){
  var ctx = S.ntCtx, tap = { c: c, who: w.who, name: w.name, seg: ntSeg(ctx ? ctx.sampleRate : 48000) };
  if (!ctx) return tap;
  if (ctx.state == 'suspended') ctx.resume();
  try {
    tap.src = ctx.createMediaStreamSource(new MediaStream([w.t]));
    if (S.ntWorklet) { tap.node = new AudioWorkletNode(ctx, 'cl-notes-tap'); tap.node.port.onmessage = function(e){ ntFeed(tap, e.data); }; }
    else { tap.node = ctx.createScriptProcessor(4096, 1, 1); tap.node.onaudioprocess = function(e){ ntFeed(tap, e.inputBuffer.getChannelData(0)); }; }
    // A node only runs when it reaches the output: through a silent gain.
    tap.mute = ctx.createGain(); tap.mute.gain.value = 0;
    tap.src.connect(tap.node); tap.node.connect(tap.mute); tap.mute.connect(ctx.destination);
  } catch (e) { ntUntap(tap); }
  return tap;
}
// Stopping a tap drops the piece it was cutting: paused or stopped speech isn't kept.
function ntUntap(tap){
  tap.off = true;
  ['src', 'node', 'mute'].forEach(function(k){ try { if (tap[k]) tap[k].disconnect(); } catch (e) {} tap[k] = null; });
}
// The cutter: 16 kHz samples (each the mean of the input samples it covers), 20 ms frames,
// a noise floor that follows the quiet, and a piece from the first voiced frame (with
// 200 ms before it) to 400 ms of quiet.
function ntSeg(rate){ return { step: rate / NT_RATE, pos: 0, acc: 0, accN: 0, fr: new Float32Array(NT_FRAME), fn: 0, pre: [], cur: null, floor: null }; }
function ntFeed(tap, x){
  if (tap.off) return;
  var s = tap.seg;
  for (var i = 0; i < x.length; i++) {
    s.acc += x[i]; s.accN++; s.pos += 1;
    if (s.pos < s.step) continue;
    s.pos -= s.step;
    s.fr[s.fn++] = s.acc / s.accN; s.acc = 0; s.accN = 0;
    if (s.fn == NT_FRAME) { ntFrame(tap, s.fr); s.fr = new Float32Array(NT_FRAME); s.fn = 0; }
  }
}
function ntFrame(tap, f){
  var s = tap.seg, e = 0;
  for (var i = 0; i < f.length; i++) e += f[i] * f[i];
  var rms = Math.sqrt(e / f.length);
  // The floor drops at once to anything quieter and rises slowly (about 10 s), so speech never becomes the floor.
  s.floor = s.floor == null || rms < s.floor ? rms : s.floor + (rms - s.floor) * 0.002;
  var voiced = rms > Math.max(NT_LEVEL, s.floor * 3);
  if (!s.cur) {
    s.pre.push(f);
    if (s.pre.length > NT_PRE_MS / NT_FRAME_MS) s.pre.shift();
    if (voiced) { s.cur = { at: Date.now() - s.pre.length * NT_FRAME_MS, frames: s.pre, voice: 1, quiet: 0 }; s.pre = []; }
    return;
  }
  var p = s.cur;
  p.frames.push(f);
  if (voiced) { p.voice++; p.quiet = 0; } else p.quiet++;
  if (p.quiet * NT_FRAME_MS >= NT_QUIET_MS) ntCut(tap, p.quiet - NT_PRE_MS / NT_FRAME_MS);
  else if (p.frames.length * NT_FRAME_MS >= NT_MAX_MS) ntCut(tap, 0);
}
function ntCut(tap, drop){
  var p = tap.seg.cur;
  tap.seg.cur = null;
  if (drop > 0) p.frames.length -= drop;
  if (p.voice * NT_FRAME_MS < NT_MIN_VOICE_MS) return;
  var c = tap.c, nt = c.nt;
  if (!nt || S.call !== c) return;
  if (nt.up.length >= NT_QUEUE) nt.up.shift(); // this device's Newbound isn't keeping up at all: drop the oldest
  nt.up.push({ who: tap.who, name: tap.name, at: p.at, dur: p.frames.length * NT_FRAME_MS, wav: ntWav(p.frames) });
  ntPump(c);
}
function ntWav(frames){
  var n = frames.length * NT_FRAME, b = new ArrayBuffer(44 + n * 2), d = new DataView(b), o = 0;
  var str = function(t){ for (var i = 0; i < t.length; i++) d.setUint8(o++, t.charCodeAt(i)); };
  var u32 = function(v){ d.setUint32(o, v, true); o += 4; }, u16 = function(v){ d.setUint16(o, v, true); o += 2; };
  str('RIFF'); u32(36 + n * 2); str('WAVE'); str('fmt '); u32(16); u16(1); u16(1); u32(NT_RATE); u32(NT_RATE * 2); u16(2); u16(16); str('data'); u32(n * 2);
  frames.forEach(function(f){ for (var i = 0; i < f.length; i++) { var v = Math.max(-1, Math.min(1, f[i])); d.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; } });
  return new Blob([b], { type: 'audio/wav' });
}
// One piece at a time, in order; a failed upload is tried again a few times.
function ntPump(c){
  var nt = c.nt;
  if (!nt || nt.busy) return;
  if (!nt.up.length) { if (nt.drained) { var f = nt.drained; nt.drained = null; f(); } return; }
  var p = nt.up[0];
  if (nt.stub) { nt.up.shift(); nt.sent.push({ who: p.who, name: p.name, at: p.at, dur: p.dur, bytes: p.wav.size }); return ntPump(c); }
  nt.busy = true;
  ntPost('piece', { room: nt.room, who: p.who, name: p.name, at: String(p.at), dur: String(p.dur), data: p.wav }, function(j){
    nt.busy = false;
    if (j && ok(j)) { nt.up.shift(); nt.tries = 0; nt.sent.push(p.at); if (nt.sent.length > 50) nt.sent.shift(); }
    else if (j || ++nt.tries > 3) { nt.up.shift(); nt.tries = 0; nt.err = 'Call notes refused a piece: '+((j && j.msg) || 'no answer')+'.'; if (S.call === c) renderNotes(); }
    else { setTimeout(function(){ ntPump(c); }, 1000 * nt.tries); return; }
    ntPump(c);
  });
}
// The call ended: stop tapping, send what's left (20 s at most), then have the notes written.
function ntEnd(c){
  var nt = c.nt;
  if (!nt || nt.ended) return;
  nt.ended = true;
  ntTaps(c, false);
  if (nt.stub) return;
  var row = c.room || c.id || nt.room, done = false;
  var go = function(){
    if (done) return; done = true;
    nt.state = 'writing';
    ntPost('finish', { room: nt.room, row: row }, function(j){ if (j && ok(j) && j.data) ntState(c, j.data); });
    c.ntWatch = setInterval(function(){
      if (S.call !== c) { clearInterval(c.ntWatch); c.ntWatch = 0; return; }
      ntPost('lines', { room: nt.room, since: '999999' }, function(j){ if (j && ok(j) && j.data) ntState(c, j.data); });
    }, 3000);
  };
  nt.drained = go;
  setTimeout(go, 20000);
  ntPump(c);
}
function ntState(c, d){
  var nt = c.nt, was = nt.state;
  nt.state = d.state == 'live' ? 'writing' : String(d.state || '');
  nt.behind = +d.behind || 0;
  if (nt.state != 'writing' && c.ntWatch) { clearInterval(c.ntWatch); c.ntWatch = 0; }
  if (was != nt.state && S.call === c && c.phase == 'ended') renderCall();
}
// Notes ready to read: Read is the end card's one main button (DESIGN.md §X.10), Call again steps back.
function ntReady(c){ return !!(c.nt && !c.nt.stub && c.nt.ended && c.nt.state == 'ready'); }
// The end card: the notes are being written, or ready to read.
function ntEndRow(c){
  var nt = c.nt;
  if (!nt || nt.stub || !nt.ended || !nt.state || nt.state == 'none' || nt.state == 'empty') return '';
  var href = '../callnotes/index.html#'+encodeURIComponent(nt.room), m = nt.model || {};
  if (nt.state == 'writing') return '<div class="cl-endi">'+ic('spark')+'<span class="t"><b>Writing the notes</b><span>'
    + (nt.behind >= 60 ? 'Whisper is still catching up. ' : '')+(m.online ? esc(m.name)+', online. ' : 'On this device. ')+'About a minute.</span></span></div>';
  if (nt.state == 'failed') return '<div class="cl-endi">'+ic('spark')+'<span class="t"><b>The notes couldn’t be written</b><span>The transcript is kept on this device. You can try again in Call notes.</span></span>'
    + '<a class="cl-btn" href="'+href+'">Open</a></div>';
  return '<div class="cl-endi">'+ic('spark')+'<span class="t"><b>Notes are ready</b><span>Read them, then send them to the others if you like.</span></span>'
    + '<a class="cl-btn primary" href="'+href+'">Read</a></div>';
}
// A history row with notes this device wrote: open them in Call notes.
function ntHistRow(x){
  if (!x.notes || !S.notesLib) return '';
  return '<div class="cl-hrec">'+ic('spark')+'<span class="cl-hrec-what">AI notes</span>'
    + '<span class="cl-hrec-acts"><a class="cl-btn" href="../callnotes/index.html#'+encodeURIComponent(String(x.notes))+'">Read</a></span></div>';
}

// ---- recording (Calls 8)
// The recorder's page makes the file and sends it to its own Newbound in pieces
// (rec_start, rec_chunk, rec_stop); nothing goes to anyone else. Everyone is asked
// first (D2): it starts when all allow, one "no" stops it, and someone who joins
// later is asked on arrival (Allow, or Leave). Every page shows the REC label while
// it runs, and only the recorder can stop it. Messages: {t:'rec', ...} on ctl.
S.recMode = store('rec_mode') || 'av';
var REC_MODES = [['av', 'Audio + video', 'The call as you see it, everyone in it'], ['a', 'Audio only', 'A small file. Good for meetings'], ['v', 'Video only', 'Pictures without sound']];
function recBlank(){ return { st: 'off', by: '', mode: 'av', yes: {}, wait: {}, t0: 0, file: '' }; }
function recModeOK(m){ return m == 'a' || m == 'v' ? m : 'av'; }
function recModeWords(m){ return m == 'a' ? 'Audio only' : m == 'v' ? 'Video only' : 'Audio and video'; }
function recLegs(c){ return legList(c).filter(function(L){ return L.start; }); }
// Someone connected whose Calls can't show the REC label (older than 8, or no ctl at all).
function recOld(c){ return recLegs(c).filter(function(L){ return L.peerV != null && L.peerV < REC_V; })[0] || null; }
function recMine(c){ return !!c && c.rec.by == 'me'; }
function recOn(c){ return !!c && c.rec.st == 'on'; }
// Asking, or everyone said yes and the file is being made.
function recAsking(c){ return !!c && (c.rec.st == 'asking' || c.rec.st == 'starting'); }
function recByName(c){ var L = c.legs[c.rec.by]; return L ? L.name : 'Someone'; }
function recState(c){ return { t: 'rec', on: recOn(c), mode: c.rec.mode }; }
function recSendAll(c, m){ recLegs(c).forEach(function(L){ ctlSend(L, m); }); }
// The history row a recording belongs to: the room's in a group call, else the call's.
function recRowId(c){ return c.room || c.id; }
// The recorder presses Ask everyone.
function recAsk(c){
  var ls = recLegs(c);
  if (!ls.length || c.rec.st != 'off' || c.phase != 'live') return;
  if (recOld(c)) { S.modal = 'recold'; renderModal(); return; }
  recWarm();
  c.rec = recBlank(); c.rec.st = 'asking'; c.rec.by = 'me'; c.rec.mode = recModeOK(S.recMode);
  ls.forEach(function(L){ c.rec.wait[L.peer] = 1; ctlSend(L, { t: 'rec', ask: true, mode: c.rec.mode }); });
  clearTimeout(c.timers.recAsk);
  c.timers.recAsk = setTimeout(function(){
    if (S.call !== c || c.rec.st != 'asking') return;
    var who = Object.keys(c.rec.wait).map(function(p){ return c.legs[p] ? c.legs[p].name : ''; }).filter(Boolean);
    recOff(c, (who.length ? who.join(' and ') : 'Someone')+' didn’t answer, so the call isn’t being recorded.');
  }, REC_ASK_MS);
  renderCall();
}
// Everyone allowed it: make the file.
function recMaybeStart(c){
  if (!recMine(c) || c.rec.st != 'asking' || Object.keys(c.rec.wait).length) return;
  clearTimeout(c.timers.recAsk);
  c.rec.st = 'starting';
  recBegin(c, function(err, file){
    // Stopped or ended while the file was being made: close it again.
    if (S.call !== c || !recMine(c) || c.rec.st != 'starting') { if (file) send_rec_stop(file, function(){}); return; }
    if (err) { recOff(c, 'Couldn’t start recording: '+err); return; }
    c.rec.st = 'on'; c.rec.t0 = Date.now(); c.rec.file = file;
    recSendAll(c, recState(c));
    showNote(c, 'Everyone allowed it. Recording.');
  });
  renderCall();
}
// Recording ends here. When it's mine, the file is closed and everyone is told.
function recOff(c, why){
  var mine = recMine(c), was = c.rec.st;
  clearTimeout(c.timers.recAsk);
  if (mine && was == 'on') recEnd(c);
  if (mine && was != 'off') recSendAll(c, { t: 'rec', on: false });
  c.rec = recBlank();
  if (S.modal == 'rec' || S.modal == 'recold') { S.modal = null; renderModal(); }
  if (why) showNote(c, why); else renderCall();
}
function recStop(c){
  var secs = c.rec.t0 ? (Date.now() - c.rec.t0) / 1000 : 0;
  recOff(c, 'Recording saved: '+dur(secs)+' · on this device · in Calls’ history.');
}
// While I record: ask anyone who joins, and stop if someone's Calls can't show the label.
function recCheckLegs(c){
  if (!recMine(c) || c.rec.st == 'off') return;
  var old = recOld(c);
  if (old) { recOff(c, recOn(c) ? 'Recording stopped: '+old.name+'’s Calls is older and can’t show the REC label. What was recorded is saved.' : 'Recording isn’t possible in this call: '+old.name+'’s Calls is older.'); return; }
  if (!recOn(c)) return;
  recLegs(c).forEach(function(L){
    if (L.peerV >= REC_V && !c.rec.yes[L.peer] && !c.rec.wait[L.peer]) { c.rec.wait[L.peer] = 1; ctlSend(L, { t: 'rec', ask: true, late: true, mode: c.rec.mode }); }
  });
}
function onRecMsg(c, L, m){
  if (m.ask === true) {
    // Someone wants to record, or I joined a call they record.
    if (c.rec.st != 'off' && c.rec.by != L.peer) { ctlSend(L, { t: 'rec', answer: 'busy' }); return; }
    c.rec = recBlank(); c.rec.st = m.late === true ? 'on' : 'asking'; c.rec.by = L.peer; c.rec.mode = recModeOK(m.mode);
    if (m.late === true) c.rec.t0 = Date.now();
    if ((S.settings.rec_always || []).indexOf(L.peer) >= 0) { ctlSend(L, { t: 'rec', answer: 'yes' }); renderCall(); return; }
    S.recAsk = { peer: L.peer, name: L.name, mode: c.rec.mode, late: m.late === true };
    renderModal(); renderCall(); return;
  }
  if (typeof m.answer == 'string' && recMine(c)) {
    if (!c.rec.wait[L.peer]) return;
    delete c.rec.wait[L.peer];
    if (m.answer == 'yes') c.rec.yes[L.peer] = 1;
    else if (c.rec.st == 'asking') { recOff(c, m.answer == 'busy' ? 'Someone else is already recording this call.' : L.name+' said no, so the call isn’t being recorded.'); return; }
    else return; // a late joiner who doesn't allow it leaves the call
    if (c.rec.st == 'asking') { recMaybeStart(c); renderCall(); return; }
    if (recOn(c)) ctlSend(L, recState(c));
    renderCall(); return;
  }
  if (typeof m.on == 'boolean' && c.rec.by == L.peer) {
    if (!m.on) {
      var was = recOn(c);
      c.rec = recBlank();
      if (S.recAsk && S.recAsk.peer == L.peer) { S.recAsk = null; renderModal(); }
      if (was) showNote(c, L.name+' stopped recording.'); else renderCall();
      return;
    }
    if (!recOn(c)) { c.rec.st = 'on'; c.rec.t0 = Date.now(); }
    if (m.mode) c.rec.mode = recModeOK(m.mode);
    renderCall();
  }
}
// My answer to a recording request.
function recAnswer(yes){
  var a = S.recAsk, c = S.call, box = q('[data-rec-always]'), always = !!(box && box.checked);
  S.recAsk = null; renderModal();
  if (!a || !c || !c.legs[a.peer]) return;
  var L = c.legs[a.peer];
  if (yes && always) send_rec_always(a.peer, true, function(r){ if (ok(r) && r.data) S.settings = r.data; });
  if (!yes && a.late) { ctlSend(L, { t: 'rec', answer: 'leave' }); hangup(); return; }
  ctlSend(L, { t: 'rec', answer: yes ? 'yes' : 'no' });
  if (!yes) c.rec = recBlank();
  renderCall();
}
// The file itself: a MediaRecorder type, the server's rec_start and rec_stop.
function recMime(mode){
  var list = mode == 'a' ? ['audio/webm;codecs=opus', 'audio/mp4'] : mode == 'v' ? ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
    : ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  if (!window.MediaRecorder || !MediaRecorder.isTypeSupported) return list[0];
  return list.filter(function(t){ return MediaRecorder.isTypeSupported(t); })[0] || '';
}
// The file (C10). Sound: WebAudio mixes my microphone and the sound of everyone who
// allowed it into one track. Their <audio> and <video> elements stay attached: Chrome
// feeds WebAudio silence from a remote track that isn't. Picture: a 1280x720 canvas
// (the shared screen big, else everyone in a grid, with names), redrawn by a timer in
// a Worker, because a hidden tab runs page timers at most once a second. Someone who
// hasn't allowed it yet (a newcomer) is left out of both. MediaRecorder cuts a piece
// every REC_SLICE_MS; each goes to this device's Newbound in order (rec_chunk), split
// at REC_PIECE. A tab that crashes keeps every piece it sent.
var REC_W = 1280, REC_H = 720, REC_FPS = 15, REC_SLICE_MS = 5000, REC_PIECE = 2 * 1024 * 1024;
function recModeLabel(m){ var x = REC_MODES.filter(function(r){ return r[0] == m; })[0]; return x ? x[1] : REC_MODES[0][1]; }
function fmtBytes(b){ b = +b || 0; return b < 1048576 ? Math.max(1, Math.round(b / 1024))+' KB' : b < 1073741824 ? (b / 1048576).toFixed(b < 10485760 ? 1 : 0)+' MB' : (b / 1073741824).toFixed(1)+' GB'; }
function recHref(f){ return '../calls/rec_get?file='+encodeURIComponent(f); }
// The AudioContext starts on the click (Ask everyone), when the browser lets sound start.
function recWarm(){
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!S.recCtx && AC) S.recCtx = new AC();
    if (S.recCtx && S.recCtx.state == 'suspended') S.recCtx.resume();
  } catch (e) {}
}
function recBegin(c, done){
  var mime = recMime(c.rec.mode);
  if (!mime || !window.MediaRecorder) return done('this browser can’t record.');
  recAfter(c, function(){ send_rec_start(recRowId(c), c.rec.mode, mime, function(r){
    if (!ok(r) || !r.data || !r.data.file) return done((r && r.msg) || 'Calls didn’t answer.');
    var file = r.data.file;
    if (S.call !== c || c.rec.st != 'starting') return done(null, file); // stopped meanwhile: closed again
    try { c.recorder = recMake(c, file, mime); }
    catch (e) { send_rec_stop(file, function(){}); return done(e && e.message ? e.message : 'the recorder didn’t start.'); }
    done(null, file);
  }); });
}
// Runs fn once the call's last recording is closed on the server (its last pieces can
// still be going up after Stop), or after 20 s at most.
function recAfter(c, fn){
  if (!c.recWait) return fn();
  var done = false, go = function(){ if (!done) { done = true; fn(); } };
  c.recWait.push(go);
  setTimeout(go, 20000);
}
// The colours and font of the page, for the canvas (the app.tokens values).
function recLook(){
  var cs = getComputedStyle(q('.cl-call') || ME), v = function(n){ return cs.getPropertyValue(n).trim(); };
  var k = { ground: v('--ground'), panel: v('--panel'), text: v('--text'), dim: v('--text-dim'), sans: v('--sans') || 'sans-serif', av: [], avt: [] };
  for (var i = 1; i <= 8; i++) { k.av[i] = v('--avatar-'+i); k.avt[i] = v('--avatar-'+i+'-text'); }
  return k;
}
function recMake(c, file, mime){
  var mode = c.rec.mode, tracks = [];
  var r = { c: c, file: file, mode: mode, seq: 0, queue: [], busy: false, tries: 0, bytes: 0, frames: 0, t0: Date.now(), srcs: {}, vids: {} };
  if (mode != 'a') {
    r.canvas = document.createElement('canvas'); r.canvas.width = REC_W; r.canvas.height = REC_H;
    r.g = r.canvas.getContext('2d');
    r.vt = r.canvas.captureStream(0).getVideoTracks()[0];
    tracks.push(r.vt);
    // The videos the canvas draws from: rendered (1 px, see-through), so they keep playing.
    r.box = document.createElement('div'); r.box.className = 'cl-recsrc'; r.box.setAttribute('aria-hidden', 'true');
    (q('.cl-call') || ME).appendChild(r.box);
    r.look = recLook();
    r.url = URL.createObjectURL(new Blob(['var t=0;onmessage=function(e){clearInterval(t);if(e.data>0)t=setInterval(function(){postMessage(0);},e.data);};'], { type: 'text/javascript' }));
    r.worker = new Worker(r.url);
    r.worker.onmessage = function(){ recDraw(r); };
  }
  if (mode != 'v') {
    recWarm();
    if (!S.recCtx) throw new Error('this browser can’t mix the sound.');
    r.dest = S.recCtx.createMediaStreamDestination();
    tracks.push(r.dest.stream.getAudioTracks()[0]);
    recMix(r);
    r.mixTimer = setInterval(function(){ recMix(r); }, 1000);
  }
  var opts = { mimeType: mime, audioBitsPerSecond: 128000 };
  if (mode != 'a') opts.videoBitsPerSecond = 2500000;
  r.mr = new MediaRecorder(new MediaStream(tracks), opts);
  r.mr.ondataavailable = function(e){ recPiece(r, e.data); };
  r.mr.onstop = function(){ r.stopped = true; recPump(r); };
  r.mr.onerror = function(){ recLost(r, 'Recording stopped: the browser’s recorder failed. What was recorded is saved.'); };
  if (r.worker) { recDraw(r); r.worker.postMessage(Math.round(1000 / REC_FPS)); }
  r.mr.start(REC_SLICE_MS);
  return r;
}
// Who is in the picture and the sound: me, and everyone who allowed it.
function recPeople(c){
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  var out = [{ key: 'me', name: S.myName || 'You', stream: c.stream, cam: !!(hasCam && c.cam), av: avatarOf(S.me) }];
  recLegs(c).forEach(function(L){ if (c.rec.yes[L.peer]) out.push({ key: L.peer, name: L.name, stream: L.remote, cam: legVideoOn(L), av: avatarOf(L.peer) }); });
  return out;
}
function recScreen(c){
  if (c.share == 'me' && c.screen) return c.screen;
  var s = theirScreen(c);
  return s && c.rec.yes[c.share] ? s : null;
}
function recMix(r){
  var c = r.c, ctx = S.recCtx, want = {};
  if (!ctx || !r.dest || r.halted) return;
  if (ctx.state == 'suspended') ctx.resume();
  var add = function(t){
    if (!t || t.readyState != 'live') return;
    want[t.id] = 1;
    if (!r.srcs[t.id]) { try { var n = ctx.createMediaStreamSource(new MediaStream([t])); n.connect(r.dest); r.srcs[t.id] = n; } catch (e) {} }
  };
  if (c.stream) c.stream.getAudioTracks().forEach(add);
  recLegs(c).forEach(function(L){ if (c.rec.yes[L.peer] && L.remote) L.remote.getAudioTracks().forEach(add); });
  for (var id in r.srcs) if (!want[id]) { try { r.srcs[id].disconnect(); } catch (e) {} delete r.srcs[id]; }
}
function recVideo(r, s){
  if (!s || !s.getVideoTracks().length) return null;
  var v = r.vids[s.id];
  if (!v) {
    v = document.createElement('video'); v.muted = true; v.autoplay = true; v.playsInline = true; v.srcObject = s;
    r.box.appendChild(v); r.vids[s.id] = v;
    var p = v.play(); if (p && p.catch) p.catch(function(){});
  }
  v.used = true;
  return v.readyState >= 2 && v.videoWidth ? v : null;
}
function recBox(g, x, y, w, h, rad){ g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, rad); else g.rect(x, y, w, h); }
function recFit(g, v, x, y, w, h, cover){
  var s = cover ? Math.max(w / v.videoWidth, h / v.videoHeight) : Math.min(w / v.videoWidth, h / v.videoHeight);
  var dw = v.videoWidth * s, dh = v.videoHeight * s;
  g.drawImage(v, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}
function recTile(r, p, x, y, w, h){
  var g = r.g, k = r.look, v = p.cam ? recVideo(r, p.stream) : null;
  g.save(); recBox(g, x, y, w, h, 10); g.fillStyle = k.panel; g.fill(); g.clip();
  if (v) recFit(g, v, x, y, w, h, true);
  else {
    var rad = Math.round(Math.min(w, h) * 0.18);
    g.fillStyle = k.av[p.av] || k.dim; g.beginPath(); g.arc(x + w / 2, y + h / 2, rad, 0, Math.PI * 2); g.fill();
    g.fillStyle = k.avt[p.av] || k.text; g.font = '500 '+rad+'px '+k.sans; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(initial(p.name), x + w / 2, y + h / 2);
  }
  var fs = h > 240 ? 20 : 14, ch = fs + 12;
  g.font = '500 '+fs+'px '+k.sans; g.textAlign = 'left'; g.textBaseline = 'middle';
  var tw = Math.min(g.measureText(p.name).width, w - 32);
  recBox(g, x + 8, y + h - ch - 8, tw + 16, ch, ch / 2); g.fillStyle = k.ground; g.fill();
  g.fillStyle = k.text; g.fillText(p.name, x + 16, y + h - 8 - ch / 2, w - 32);
  g.restore();
}
function recDraw(r){
  var c = r.c, g = r.g, pad = 8;
  if (!g || r.halted) return;
  for (var id in r.vids) r.vids[id].used = false;
  g.fillStyle = r.look.ground; g.fillRect(0, 0, REC_W, REC_H);
  var ppl = recPeople(c), scr = recScreen(c);
  if (scr) {
    // The screen big; the cameras in a strip on the right.
    var sw = 240, th = Math.round(sw * 9 / 16), sv = recVideo(r, scr);
    if (sv) recFit(g, sv, pad, pad, REC_W - sw - pad * 3, REC_H - pad * 2, false);
    ppl.slice(0, Math.floor((REC_H - pad) / (th + pad))).forEach(function(p, i){ recTile(r, p, REC_W - sw - pad, pad + i * (th + pad), sw, th); });
  } else {
    var n = ppl.length, cols = n <= 1 ? 1 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
    var tw = Math.min((REC_W - pad * (cols + 1)) / cols, ((REC_H - pad * (rows + 1)) / rows) * 16 / 9), th2 = tw * 9 / 16;
    var y0 = (REC_H - (th2 * rows + pad * (rows - 1))) / 2;
    ppl.forEach(function(p, i){
      var row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), x0 = (REC_W - (tw * inRow + pad * (inRow - 1))) / 2;
      recTile(r, p, x0 + (i % cols) * (tw + pad), y0 + row * (th2 + pad), tw, th2);
    });
  }
  for (var id2 in r.vids) if (!r.vids[id2].used) { r.vids[id2].srcObject = null; r.vids[id2].remove(); delete r.vids[id2]; }
  r.frames++;
  if (r.vt && r.vt.requestFrame) r.vt.requestFrame();
}
function recPiece(r, blob){
  if (!blob || !blob.size || r.closed) return;
  var at = Date.now();
  for (var o = 0; o < blob.size; o += REC_PIECE) r.queue.push({ blob: blob.slice(o, o + REC_PIECE), at: at });
  recPump(r);
}
// One piece at a time, in order. A failed upload is sent again (the server lets the same piece through once).
function recPump(r){
  if (r.busy) return;
  if (r.closed) r.queue = [];
  if (!r.queue.length) { if (r.stopped) recFinish(r); return; }
  r.busy = true;
  var p = r.queue[0], fd = new FormData();
  fd.append('file', r.file); fd.append('seq', String(r.seq)); fd.append('at', String(p.at)); fd.append('data', p.blob, 'piece');
  fetch('../calls/rec_chunk', { method: 'POST', body: fd, credentials: 'same-origin' }).then(function(x){ return x.json(); }).then(function(j){
    r.busy = false;
    if (!ok(j)) { recLost(r, 'Recording stopped: '+((j && j.msg) || 'Calls refused a piece')+'. What was recorded is saved.'); return; }
    r.queue.shift(); r.seq++; r.tries = 0;
    if (j.data && j.data.bytes) r.bytes = j.data.bytes;
    if (j.data && j.data.stopped == 'disk') { recLost(r, 'Recording stopped: this device’s disk is almost full. What was recorded is saved.'); return; }
    recPump(r);
  }).catch(function(){
    r.busy = false;
    if (++r.tries > 5) { recLost(r, 'Recording stopped: this device’s Newbound didn’t answer. What was recorded is saved.'); return; }
    setTimeout(function(){ recPump(r); }, 1000 * r.tries);
  });
}
// Stop the recorder. The pieces still queued go up, then rec_stop closes the file.
function recHalt(r){
  if (r.halted) return;
  r.halted = true; r.secs = Math.round((Date.now() - r.t0) / 1000);
  if (r.worker) { r.worker.terminate(); r.worker = null; }
  clearInterval(r.mixTimer);
  try { if (r.mr && r.mr.state != 'inactive') { r.mr.stop(); return; } } catch (e) {}
  r.stopped = true; recPump(r);
}
// Something went wrong while recording (the disk, the server, the recorder): stop, keep what's saved.
function recLost(r, why){
  r.closed = true;
  if (S.call === r.c && r.c.recorder === r && recMine(r.c)) recOff(r.c, why);
  else recHalt(r);
}
function recFinish(r){
  if (r.finished) return;
  r.finished = true;
  for (var id in r.srcs) { try { r.srcs[id].disconnect(); } catch (e) {} }
  for (var v in r.vids) r.vids[v].srcObject = null;
  r.srcs = {}; r.vids = {};
  if (r.box) r.box.remove();
  if (r.vt) r.vt.stop();
  if (r.url) URL.revokeObjectURL(r.url);
  send_rec_stop(r.file, function(x){
    var c = r.c, s = c.recSaved;
    var w = c.recWait || []; c.recWait = null;
    w.forEach(function(f){ f(); });
    if (s && s.file == r.file) { s.saving = false; s.bytes = ok(x) && x.data ? x.data.bytes : r.bytes; }
    if (S.call === c && c.phase == 'ended') renderCall();
    if (S.sel) loadHistory();
  });
}
function recEnd(c){
  var r = c.recorder;
  c.recorder = null;
  if (!r) { if (c.rec.file) send_rec_stop(c.rec.file, function(){ if (S.sel) loadHistory(); }); return; }
  if (!r.finished) c.recWait = c.recWait || [];
  recHalt(r);
  c.recSaved = { file: r.file, mode: r.mode, secs: r.secs, bytes: r.bytes, saving: true };
}
// The end card's row: the recording made in this call.
function recEndRow(c){
  var s = c.recSaved;
  if (!s) return '';
  return '<div class="cl-endi">'+ic('rec')+'<span class="t"><b>'+(s.saving ? 'Saving the recording…' : 'Recording saved')+'</b><span>'+esc(recModeLabel(s.mode))+' · '+durWords(s.secs || 0)+(s.saving ? '' : ' · '+fmtBytes(s.bytes))+' · on this device</span></span>'
    + (s.saving ? '' : '<a class="cl-btn" href="'+recHref(s.file)+'" download>'+ic('file')+'Open</a>')+'</div>';
}
// A call's recordings in its history: Open (a download) and Delete, with a confirm in the row.
function recHistRows(x){
  return (Array.isArray(x.recordings) ? x.recordings : []).map(function(r){
    var f = String(r.file || '');
    if (S.recDel == f) return '<div class="cl-hrec del">'+ic('rec')+'<span class="cl-hrec-what">Delete this recording? It can’t be undone.</span>'
      + '<span class="cl-hrec-acts"><button class="cl-btn" data-act="recdelno">Cancel</button><button class="cl-btn danger" data-act="recdelyes" data-file="'+esc(f)+'">Delete</button></span></div>';
    return '<div class="cl-hrec">'+ic('rec')+'<span class="cl-hrec-what">Recording · '+esc(recModeLabel(r.mode))+' · '+durWords(r.dur || 0)+' · '+fmtBytes(r.bytes)+'</span>'
      + '<span class="cl-hrec-acts"><a class="cl-btn" href="'+recHref(f)+'" download>'+ic('file')+'Open</a><button class="cl-btn quiet" data-act="recdel" data-file="'+esc(f)+'" aria-label="Delete this recording">Delete</button></span></div>';
  }).join('');
}
function recPill(c){
  var r = c.rec;
  if (recAsking(c) && recMine(c)) return '<span class="cl-pill cl-pill-wait cl-pill-recwait">Asking to record · '+Object.keys(r.yes).length+' of '+(Object.keys(r.yes).length + Object.keys(r.wait).length)+' allowed</span>';
  if (!recOn(c)) return '';
  if (recMine(c)) return '<button class="cl-pill cl-pill-rec" data-act="recstop" title="Stop recording">REC <span class="cl-rectime">'+dur((Date.now() - r.t0) / 1000)+'</span></button>';
  return '<span class="cl-pill cl-pill-rec" title="'+esc(recByName(c))+' is recording this call">'+esc(recByName(c))+' is recording</span>';
}
function recButton(c){
  var r = c.rec, mine = recMine(c), theirs = r.st != 'off' && !mine, on = mine && recOn(c), live = c.phase == 'live' && recLegs(c).length > 0, old = recOld(c);
  var title = theirs ? recByName(c)+' is already recording' : mine && !on ? 'Asking everyone' : on ? 'Stop recording'
    : old ? old.name+'’s Calls is older. Ask them to update.' : !live ? 'Record this call (once the call is connected)' : 'Record this call';
  var pressed = on || S.modal == 'rec';
  return '<div class="cl-rbw"><button class="cl-rb'+(on ? ' recon' : S.modal == 'rec' ? ' on' : '')+'" data-act="rec" aria-pressed="'+pressed+'" title="'+esc(title)+'"'+(theirs || !live || (mine && !on) ? ' disabled' : '')+'>'+ic('rec')+'</button>'+(on ? 'Stop rec' : 'Record')+'</div>';
}

// ---- share screen (Calls 6): one sharer at a time
function canShare(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia); }
function theirScreen(c){
  var L = c && c.share && c.share != 'me' ? c.legs[c.share] : null;
  if (!L || !L.rshare || !L.rshare.on) return null;
  var s = L.extra[L.rshare.stream];
  return s && s.getVideoTracks().length ? s : null;
}
function sharerName(c){ var L = c && c.share && c.share != 'me' ? c.legs[c.share] : null; return L ? L.name : c.name; }
function showNote(c, text){
  c.note = text; clearTimeout(c.timers.note);
  c.timers.note = setTimeout(function(){ c.note = ''; if (S.call === c) renderCall(); }, 6000);
  if (S.call === c) renderCall();
}
// Called straight from the click: Safari only opens its picker from the user's own click.
function shareStart(c){
  if (!c || c.phase != 'live' || c.share || !canShare()) return;
  if (!newOK(c)) {
    var old = legList(c).filter(function(L){ return L.start && !legOK(L); })[0] || mainLeg(c);
    showNote(c, old.name+'’s Calls is older. Ask them to update to share your screen.'); return;
  }
  var p;
  try { p = navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); } catch (e) { p = Promise.reject(e); }
  p.then(function(s){
    var t = s.getVideoTracks()[0];
    if (S.call !== c || c.phase == 'ended' || !t) { stopStream(s); return; }
    if (c.share && c.share != 'me') { stopStream(s); showNote(c, sharerName(c)+' is already sharing.'); return; }
    try { t.contentHint = 'detail'; } catch (e) {}
    c.screen = s; c.share = 'me';
    t.onended = function(){ shareStop(c); };   // the browser's own "Stop sharing" bar
    legList(c).forEach(function(L){ legShare(L, s, t); });
    renderCall();
  }).catch(function(e){
    if (S.call !== c) return;
    var msg = String((e && e.message) || '');
    // Cancelling the picker is a choice, not an error: say nothing.
    if (e && e.name == 'NotAllowedError' && /system/i.test(msg)) showNote(c, 'Your computer blocks screen sharing for this browser. On a Mac: System Settings → Privacy & Security → Screen Recording, then restart the browser.');
    else if (!(e && (e.name == 'NotAllowedError' || e.name == 'AbortError'))) showNote(c, 'Couldn’t share your screen.');
  });
}
// My screen onto one leg: its first share adds one sending slot; later shares reuse it (no new SDP lines).
function legShare(L, s, t){
  if (!L.pc) return;
  if (!L.screenTx) {
    L.screenSid = s.id;
    L.screenTx = L.pc.addTransceiver(t, { direction: 'sendonly', streams: [s] });
  } else {
    L.screenTx.sender.replaceTrack(t).catch(function(){});
  }
  ctlSend(L, { t: 'share', on: true, stream: L.screenSid });
}
function shareStop(c){
  if (!c || c.share != 'me') return;
  c.share = null;
  legList(c).forEach(function(L){
    if (L.screenTx) L.screenTx.sender.replaceTrack(null).catch(function(){});
    ctlSend(L, { t: 'share', on: false, stream: L.screenSid });
  });
  stopStream(c.screen); c.screen = null;
  if (S.call === c) renderCall();
}
function onShareMsg(c, L, on, stream){
  L.rshare = { on: on, stream: stream };
  if (on && c.share == 'me') {
    // Both started at once: the side that answered the call gives way.
    if (L.polite) { shareStop(c); showNote(c, L.name+' is already sharing.'); }
    else return renderCall();
  }
  if (on) c.share = L.peer; else if (c.share == L.peer) c.share = null;
  renderCall();
}
// Renegotiation while connected ("perfect negotiation"): either side may offer;
// when both offer at once, the side that answered the call (polite) gives way.
function negotiate(c, L){
  if (S.call !== c || !L.pc || L.pc.signalingState == 'closed') return;
  if (!ctlReady(L)) { L.negPending = true; return; }
  L.negPending = false;
  L.makingOffer = true;
  var pc = L.pc;
  pc.createOffer()
    .then(function(o){ if (pc.signalingState != 'stable') return; return pc.setLocalDescription(o); })
    .then(function(){ if (pc.localDescription && pc.signalingState == 'have-local-offer') ctlSend(L, { t: 'sdp', d: { type: 'offer', sdp: pc.localDescription.sdp } }); })
    .catch(function(){})
    .then(function(){ L.makingOffer = false; });
}
function onCtlSdp(c, L, d){
  var pc = L.pc; if (!pc || pc.signalingState == 'closed') return;
  var collision = d.type == 'offer' && (L.makingOffer || pc.signalingState != 'stable');
  if (collision && !L.polite) return;   // ours wins; theirs is dropped
  var ready = collision && pc.signalingState == 'have-local-offer'
    ? pc.setLocalDescription({ type: 'rollback' }).then(function(){ return pc.setRemoteDescription(d); })
    : pc.setRemoteDescription(d);
  ready.then(function(){
    if (d.type != 'offer') return;
    return pc.createAnswer().then(function(a){ return pc.setLocalDescription(a); })
      .then(function(){ ctlSend(L, { t: 'sdp', d: { type: 'answer', sdp: pc.localDescription.sdp } }); });
  }).catch(function(){});
}

function onIce(c, L){
  if (S.call !== c || !L.pc || c.legs[L.peer] !== L) return;
  var s = L.pc.iceConnectionState;
  if (s == 'connected' || s == 'completed') {
    clearTimeout(c.timers.connect); delete c.timers.connect;
    clearTimeout(L.timers.drop); clearTimeout(L.timers.lost); clearInterval(L.timers.retry);
    delete L.timers.drop; delete L.timers.lost; delete L.timers.retry;
    if (!L.start) { L.start = Date.now(); if (L.id) send_media(L.id, function(){}); }
    if (!c.start) c.start = L.start;
    L.dropped = false;
    if (c.phase != 'live' && !legList(c).some(function(x){ return x.dropped; })) { c.phase = 'live'; }
    // Someone I added is connected: they join the room with a join time, and everyone hears of it.
    if (L.invitee && !(c.roster[L.peer] && c.roster[L.peer].at)) c.roster[L.peer] = { id: L.peer, name: L.name, v: L.peerV || 0, at: Date.now() };
    if (c.room) tellRoom(c);
    applyCaps(c);
    renderCall();
    watchQuality(c, L);
    if (L.negPending) negotiate(c, L);
  }
  else if (s == 'disconnected') {
    if (L.start && !L.timers.drop) L.timers.drop = setTimeout(function(){ delete L.timers.drop; reconnect(c, L); }, 3000);
  }
  else if (s == 'failed') {
    if (!L.start) { if (solo(c)) giveUp(c, 'failed', 'no_route'); else { if (L.id) send_hangup(L.id, 'failed', function(){}); closeLeg(c, L); } }
    else reconnect(c, L);
  }
}

// Phase 2: a dropped leg comes back by an ICE restart, which the side that placed it drives.
function reconnect(c, L){
  if (S.call !== c || c.phase == 'ended' || L.dropped) return;
  L.dropped = true;
  if (solo(c)) c.phase = 'reconnecting';
  renderCall();
  L.timers.lost = setTimeout(function(){
    if (solo(c)) giveUp(c, 'lost', 'lost');
    else { if (L.id) send_hangup(L.id, 'lost', function(){}); closeLeg(c, L); }
  }, RECONNECT_MS);
  if (L.dir == 'out') {
    restartIce(c, L);
    L.timers.retry = setInterval(function(){ restartIce(c, L); }, 8000);
  }
}
function restartIce(c, L){
  if (S.call !== c || !L.pc || L.pc.signalingState == 'closed') return;
  if (!L.id) { if (L.relayed) relayRestart(c, L); return; }
  var pc = L.pc;
  if (pc.signalingState != 'stable') { try { pc.setLocalDescription({ type: 'rollback' }); } catch (e) {} }
  pc.createOffer({ iceRestart: true }).then(function(o){ return pc.setLocalDescription(o); })
    .then(function(){ return waitIce(pc); })
    .then(function(){ if (S.call === c) send_signal(L.id, 'offer', pc.localDescription.sdp, function(){}); })
    .catch(function(){});
}
// The other side's renegotiation message arrived through the door (CALL event with a new signal count).
function onSignal(c, L){
  send_state(L.id, function(r){
    if (S.call !== c || !ok(r) || !r.data || r.data.signal <= L.sigSeen) return;
    L.sigSeen = r.data.signal;
    var t = r.data.signal_type, sdp = r.data.signal_sdp, pc = L.pc;
    if (!pc) return;
    if (t == 'offer') {
      pc.setRemoteDescription({ type: 'offer', sdp: sdp })
        .then(function(){ return pc.createAnswer(); })
        .then(function(a){ return pc.setLocalDescription(a); })
        .then(function(){ return waitIce(pc); })
        .then(function(){ if (S.call === c) send_signal(L.id, 'answer', pc.localDescription.sdp, function(){}); })
        .catch(function(){});
    }
    else if (t == 'answer' && pc.signalingState == 'have-local-offer') {
      pc.setRemoteDescription({ type: 'answer', sdp: sdp }).catch(function(){});
    }
  });
}

function watchQuality(c, L){
  if (L.timers.quality) return;
  L.timers.quality = setInterval(function(){
    if (S.call !== c || !L.pc) return;
    L.pc.getStats().then(function(stats){
      var rtt = null, lost = 0, got = 0, route = '';
      stats.forEach(function(s){
        if (s.type == 'candidate-pair' && s.nominated && s.state == 'succeeded') {
          if (s.currentRoundTripTime != null) rtt = s.currentRoundTripTime;
          var r = stats.get(s.remoteCandidateId); if (r) route = r.address || r.ip || '';
        }
        if (s.type == 'inbound-rtp') { lost += s.packetsLost || 0; got += s.packetsReceived || 0; }
      });
      var loss = got + lost > 0 ? lost / (got + lost) : 0;
      // Loss over the last interval (the totals above count since the start): over 10 % for 10 s = struggling.
      var dl = lost - (L.prevLost || 0), dg = got - (L.prevGot || 0), now = Date.now();
      L.prevLost = lost; L.prevGot = got;
      if (dl + dg > 50 && dl / (dl + dg) > 0.1) { if (!L.lossSince) L.lossSince = now; } else L.lossSince = 0;
      var bad = legList(c).some(function(x){ return x.lossSince && now - x.lossSince >= 10000; });
      if (bad != !!c.struggling) { c.struggling = bad; if (S.call === c) renderCall(); }
      var qn = 3;
      if ((rtt != null && rtt > 0.4) || loss > 0.08) qn = 1; else if ((rtt != null && rtt > 0.2) || loss > 0.03) qn = 2;
      if (qn != L.quality || route != L.route) { L.quality = qn; L.route = route; renderTop(); }
    }).catch(function(){});
  }, 3000);
}

// ---------------------------------------------------------------- groups (Calls 6)
// Everyone connects to everyone. Newbound rings only the person being added
// (invite -> their ring_group door). Every other connection is set up page to
// page: its offer and answer travel as {t:'relay'} over the ctl channel of a
// member connected to both. For each pair not yet connected, the person who
// joined later offers (join time `at`, set by whoever added them; ties: the
// larger id), so two offers for one pair never cross.
var GROUP_VIDEO_MAX = 4, GROUP_AUDIO_MAX = 8, JOIN_MS = 20000, RELAY_RETRY_MS = 4000;
var PEER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
var ROOM_ID = /^[A-Za-z0-9-]{1,64}$/;
// D1: a video call fits 4 people (every person sends a picture to every other); audio-only fits 8.
function groupCap(c){ return c.kind == 'video' ? GROUP_VIDEO_MAX : GROUP_AUDIO_MAX; }
// In a group, each camera sends at most about 640x360 at 600 kbit/s to each person, so 3 uploads
// fit home internet. The shared screen is never capped (a small screen can't be read). One to one: no cap.
var GROUP_VIDEO_BPS = 600000, GROUP_VIDEO_H = 360;
function applyCaps(c){
  var grp = legList(c).length >= 2;
  legList(c).forEach(function(L){
    if (!L.pc || !L.start) return;   // after negotiation (Firefox needs it)
    L.pc.getSenders().forEach(function(s){
      if (!s.track || s.track.kind != 'video' || (L.screenTx && s === L.screenTx.sender)) return;
      var p = s.getParameters();
      if (!p.encodings || !p.encodings.length) return;
      var e = p.encodings[0], h = (s.track.getSettings && s.track.getSettings().height) || 0;
      var bps = grp ? GROUP_VIDEO_BPS : undefined, scale = grp && h > GROUP_VIDEO_H ? h / GROUP_VIDEO_H : 1;
      if (e.maxBitrate === bps && (e.scaleResolutionDownBy || 1) === scale) return;
      if (bps) e.maxBitrate = bps; else delete e.maxBitrate;
      e.scaleResolutionDownBy = scale;
      s.setParameters(p).catch(function(){});
    });
  });
}
// The green outline: whoever is loudest, from the levels WebRTC reports (mine from my own mic).
function watchSpeaking(c){
  if (c.timers.speak) return;
  c.timers.speak = setInterval(function(){
    if (S.call !== c || c.phase == 'ended' || !isGroup(c)) return;
    var lv = {}, jobs = legList(c).map(function(L){
      if (!L.pc) return null;
      return L.pc.getStats().then(function(st){
        st.forEach(function(x){
          if (x.type == 'inbound-rtp' && x.kind == 'audio' && x.audioLevel != null) lv[L.peer] = Math.max(lv[L.peer] || 0, x.audioLevel);
          if (x.type == 'media-source' && x.kind == 'audio' && x.audioLevel != null) lv.me = Math.max(lv.me || 0, x.audioLevel);
        });
      }).catch(function(){});
    });
    Promise.all(jobs).then(function(){
      if (!c.mic) delete lv.me;
      legList(c).forEach(function(L){ if (L.remoteMic === false) delete lv[L.peer]; });
      var best = null, top = 0.04, now = Date.now();
      for (var k in lv) if (lv[k] > top) { top = lv[k]; best = k; }
      if (best) { c.speaking = best; c.speakAt = now; } else if (c.speaking && now - c.speakAt > 1200) c.speaking = null;
      var box = q('.cl-grid'); if (!box) return;
      Array.from(box.children).forEach(function(el){ el.classList.toggle('speak', el.getAttribute('data-tile') == c.speaking); });
    });
  }, 400);
}
function peopleIn(c){ return legList(c).length + 1; }
// Everyone in the room as this page knows it, me included: sent to every leg after any change.
function rosterOut(c){
  var out = [];
  // Connected people and everyone known; not someone still ringing (they join with a time once in).
  legList(c).forEach(function(L){ var r = c.roster[L.peer]; if (L.start || r) out.push({ id: L.peer, name: L.name, v: L.peerV || 0, at: r ? r.at : 0 }); });
  Object.keys(c.roster).forEach(function(id){ if (!c.legs[id]) out.push(c.roster[id]); });
  if (S.me) out.push({ id: S.me, name: '', v: MY_V, at: c.myAt || 0 });
  return out;
}
function roomMsg(c){ return { t: 'room', room: c.room, host: c.host, members: rosterOut(c) }; }
function tellRoom(c){
  if (!c.room) return;
  var m = roomMsg(c);
  legList(c).forEach(function(L){ ctlSend(L, m); });
}
function onRoomMsg(c, L, m){
  if (typeof m.room != 'string' || !ROOM_ID.test(m.room)) return;
  if (!c.room) {
    // Someone in this one-to-one call added a person: it is a group call now.
    if (m.room != c.id && m.room != L.id) return;
    c.room = m.room; c.host = typeof m.host == 'string' && PEER_ID.test(m.host) ? m.host : '';
    // Tell this device's server now, not at the next poll: its leg belongs to the room from here on.
    send_room(c.room, c.host, roomMembers(c), function(){});
  }
  if (m.room != c.room) return;
  if (typeof m.invited == 'string' && PEER_ID.test(m.invited)) c.invited[m.invited] = L.peer;
  if (m.left === true) {
    // The sender left (a member only ever says so for itself).
    if (m.why == 'unreachable') {
      var x = typeof m.unreachable == 'string' && (c.legs[m.unreachable] || c.roster[m.unreachable]);
      c.failed[L.peer] = { name: L.name, text: 'Couldn’t connect to '+(x ? x.name : 'everyone')+'.' };
      showNote(c, L.name+' couldn’t join: no direct path to '+(x ? x.name : 'everyone')+'.');
    }
    dropPerson(c, L);
    if (S.call === c) renderCall();
    return;
  }
  if (Array.isArray(m.members)) {
    var changed = false;
    m.members.slice(0, GROUP_AUDIO_MAX + 1).forEach(function(x){
      if (!x || typeof x.id != 'string' || !PEER_ID.test(x.id)) return;
      var at = Math.max(0, +x.at || 0);
      if (x.id == S.me) { if (at > (c.myAt || 0)) { c.myAt = at; changed = true; } return; }
      var r = c.roster[x.id];
      var name = (c.legs[x.id] && c.legs[x.id].name) || String(x.name || '').slice(0, 64) || nameOf(x.id);
      if (!r) { c.roster[x.id] = { id: x.id, name: name, v: Math.max(0, +x.v || 0), at: at }; changed = true; }
      else if (at > r.at) { r.at = at; changed = true; }
    });
    if (changed) tellRoom(c);
    connectMissing(c);
  }
  renderCall();
}
// Offer to every member I'm not connected to yet, where I joined later.
function connectMissing(c){
  if (c.phase == 'ended' || !S.me || !c.room) return;
  Object.keys(c.roster).forEach(function(id){
    if (c.legs[id] || id == S.me) return;
    var r = c.roster[id], mine = c.myAt || 0;
    if (!(mine > r.at || (mine == r.at && S.me > id))) return;   // they offer to me
    if (peopleIn(c) >= groupCap(c)) return;
    relayOffer(c, r);
  });
}
// A relayed leg that dropped: a new offer (ICE restart) through another member.
function relayRestart(c, L){
  var pc = L.pc;
  if (pc.signalingState != 'stable') { try { pc.setLocalDescription({ type: 'rollback' }); } catch (e) {} }
  pc.createOffer({ iceRestart: true }).then(function(o){ return pc.setLocalDescription(o); })
    .then(function(){ return waitIce(pc); })
    .then(function(){ if (S.call === c && c.legs[L.peer] === L) { L.answered = false; sendRelay(c, L, { type: 'offer', sdp: outSdp(L, pc.localDescription.sdp) }); } })
    .catch(function(){});
}
function outSdp(L, sdp){ return blocked(L.peer) ? badPath(sdp) : sdp; }
function inSdp(L, d){ return blocked(L.peer) ? { type: d.type, sdp: badPath(d.sdp) } : d; }
function addLocalTracks(c, L){
  if (!c.stream) return;
  c.stream.getTracks().forEach(function(t){ L.pc.addTrack(t, c.stream); });
  if (c.kind == 'video' && !c.stream.getVideoTracks().length) L.pc.addTransceiver('video', { direction: 'recvonly' });
}
// The members a relay can go through: connected, Calls 6, not the target itself.
function relayVia(c, L){
  var ls = legList(c).filter(function(x){ return x !== L && x.start && ctlReady(x); });
  ls.sort(function(a, b){ return (a.peer == L.via ? -1 : 0) - (b.peer == L.via ? -1 : 0); });
  return ls.length ? ls[(L.relayTry++ || 0) % ls.length] : null;
}
function sendRelay(c, L, sdp){
  var v = relayVia(c, L);
  if (v) ctlSend(v, { t: 'relay', to: L.peer, room: c.room, sdp: sdp });
}
function relayOffer(c, r){
  var L = newLeg(c, { peer: r.id, name: r.name, id: null, dir: 'out' });
  L.relayed = true; L.relayTry = 0; L.via = c.peer;
  var pc = makePC(c, L);
  addLocalTracks(c, L);
  pc.createOffer().then(function(o){ return pc.setLocalDescription(o); })
    .then(function(){ return waitIce(pc); })
    .then(function(){
      if (S.call !== c || c.legs[L.peer] !== L) return;
      var d = { type: 'offer', sdp: outSdp(L, pc.localDescription.sdp) };
      sendRelay(c, L, d);
      // The member in the middle may not reach them yet (two people added at once): try again.
      L.timers.relay = setInterval(function(){ if (!L.answered && pc.signalingState == 'have-local-offer') sendRelay(c, L, d); }, RELAY_RETRY_MS);
    }).catch(function(){ closeLeg(c, L); });
  L.timers.join = setTimeout(function(){ if (!L.start) joinFailed(c, L); }, JOIN_MS);
  renderCall();
}
// A connection in a group call that never came up. If I'm the newcomer, I can't be in the
// call with everyone: I leave and say why. If they are, they leave; I just drop the attempt.
function joinFailed(c, L){
  var r = c.roster[L.peer], mine = c.myAt || 0, imNew = !r || mine > r.at || (mine == r.at && S.me > L.peer);
  if (!imNew || !c.room) { closeLeg(c, L); return; }
  legList(c).forEach(function(x){ if (x !== L) ctlSend(x, { t: 'room', room: c.room, left: true, why: 'unreachable', unreachable: L.peer }); });
  send_leave(c.room, 'failed', function(){});
  endLocal(c, 'unreachable', L.name);
}
// Someone is gone from a group call for good. If they were the last one with me, the call ends.
function dropPerson(c, L){
  if (!c.legs[L.peer]) return;
  if (c.notes.by == L.peer && c.notes.st != 'off') { c.notes = notesBlank(); if (S.notesAsk && S.notesAsk.peer == L.peer) { S.notesAsk = null; renderModal(); } showNote(c, L.name+' left, so the notes stopped.'); }
  if (notesMine(c)) { delete c.notes.wait[L.peer]; delete c.notes.yes[L.peer]; }
  if (c.rec.by == L.peer && c.rec.st != 'off') { var recWas = recOn(c); c.rec = recBlank(); if (S.recAsk && S.recAsk.peer == L.peer) { S.recAsk = null; renderModal(); } if (recWas) showNote(c, L.name+' left, so the recording stopped. It’s saved on their device.'); }
  if (recMine(c)) { delete c.rec.wait[L.peer]; delete c.rec.yes[L.peer]; if (legList(c).length > 2) recMaybeStart(c); }
  delete c.roster[L.peer];
  if (legList(c).length <= 1) {
    if (c.room) send_leave(c.room, 'hangup', function(){});
    else if (L.id) send_hangup(L.id, 'hangup', function(){});
    endLocal(c, 'ended');
    return;
  }
  if (L.peer == c.peer) promoteMain(c, L);
  closeLeg(c, L);
}
// Test hook (like calls.no_ctl): calls.unreach = a peer id makes the connection with that one
// person impossible, by giving both sides addresses nobody can reach (192.0.2.1, TEST-NET-1).
function blocked(peer){ return store('unreach') == peer; }
// Test hook: calls.late_state = ms delays the answers to the poll (a slow server or network).
function late(f){ var ms = +store('late_state') || 0; return ms ? function(r){ setTimeout(function(){ f(r); }, ms); } : f; }
function badPath(sdp){ return sdp.replace(/(a=candidate:\S+ \d+ \S+ \d+ )(\S+)/g, '$1192.0.2.1').replace(/c=IN IP4 \S+/g, 'c=IN IP4 192.0.2.1'); }
// A relayed offer or answer, or one to pass on. L is the leg it arrived on.
function onRelay(c, L, m){
  if (!c.room || m.room != c.room) return;
  var sdp = m.sdp;
  if (!sdp || (sdp.type != 'offer' && sdp.type != 'answer') || typeof sdp.sdp != 'string' || sdp.sdp.length > 128000) return;
  if (m.to != null) {
    // Pass it on. Who it is from is the leg it came on, never what the message says.
    if (typeof m.to != 'string') return;
    var T = c.legs[m.to];
    if (T && T !== L) ctlSend(T, { t: 'relay', from: L.peer, room: c.room, sdp: sdp });
    return;
  }
  var from = m.from;
  if (typeof from != 'string' || !PEER_ID.test(from) || from == S.me) return;
  if (sdp.type == 'answer') {
    var X = c.legs[from];
    if (X && X.relayed && !X.answered && X.pc && X.pc.signalingState == 'have-local-offer') {
      X.answered = true;
      X.pc.setRemoteDescription(inSdp(X, sdp)).catch(function(){ joinFailed(c, X); });
    }
    return;
  }
  // An offer: only from someone a member brought into this call.
  if (!c.roster[from] && !c.invited[from]) return;
  var N = c.legs[from];
  if (N) {
    if (!N.relayed || N.dir != 'in' || !N.pc) return;
    if (N.lastOffer == sdp.sdp) {
      // Already answered: the answer may have been lost on the way; send it again.
      if (N.pc.localDescription && N.pc.localDescription.type == 'answer') ctlSend(L, { t: 'relay', to: from, room: c.room, sdp: { type: 'answer', sdp: outSdp(N, N.pc.localDescription.sdp) } });
      return;
    }
    // A new offer on a leg we have: they restarted it after a drop.
    N.lastOffer = sdp.sdp;
    N.pc.setRemoteDescription(inSdp(N, sdp))
      .then(function(){ return N.pc.createAnswer(); })
      .then(function(a){ return N.pc.setLocalDescription(a); })
      .then(function(){ return waitIce(N.pc); })
      .then(function(){ if (S.call === c && c.legs[from] === N) ctlSend(L, { t: 'relay', to: from, room: c.room, sdp: { type: 'answer', sdp: outSdp(N, N.pc.localDescription.sdp) } }); })
      .catch(function(){});
    return;
  }
  if (peopleIn(c) >= groupCap(c)) return;
  N = newLeg(c, { peer: from, name: (c.roster[from] && c.roster[from].name) || nameOf(from), id: null, dir: 'in' });
  N.relayed = true; N.via = L.peer; N.lastOffer = sdp.sdp;
  var pc = makePC(c, N);
  pc.setRemoteDescription(inSdp(N, sdp))
    .then(function(){ addLocalTracks(c, N); return pc.createAnswer(); })
    .then(function(a){ return pc.setLocalDescription(a); })
    .then(function(){ return waitIce(pc); })
    .then(function(){
      if (S.call !== c || c.legs[from] !== N) return;
      ctlSend(L, { t: 'relay', to: from, room: c.room, sdp: { type: 'answer', sdp: outSdp(N, pc.localDescription.sdp) } });
    }).catch(function(){ closeLeg(c, N); });
  N.timers.join = setTimeout(function(){ if (!N.start) joinFailed(c, N); }, JOIN_MS);
  renderCall();
}
// Add someone to this call: Newbound rings them; when they connect, everyone else connects to them.
function addPerson(c, peer){
  if (!c || c.phase != 'live' || c.legs[peer] || peer == S.me || !c.stream || !PEER_ID.test(peer)) return;
  var joined = legList(c).filter(function(L){ return L.start; });
  var unsure = joined.filter(function(L){ return L.peerV == null; })[0];
  if (unsure) { showNote(c, 'Wait a moment: still connecting to '+unsure.name+'.'); return; }
  var old = joined.filter(function(L){ return !legOK(L); })[0];
  if (old) { showNote(c, old.name+'’s Calls is older. Ask them to update to add people.'); return; }
  if (peopleIn(c) >= groupCap(c)) { showNote(c, 'This call is full.'); return; }
  var room = c.room || c.id;
  delete c.failed[peer];
  var L = newLeg(c, { peer: peer, name: nameOf(peer), id: null, dir: 'out' });
  L.invitee = true;
  var pc = makePC(c, L);
  addLocalTracks(c, L);
  renderCall();
  pc.createOffer().then(function(o){ return pc.setLocalDescription(o); })
    .then(function(){ return waitIce(pc); })
    .then(function(){
      if (S.call !== c || c.legs[peer] !== L) return;
      send_invite(room, peer, c.kind, pc.localDescription.sdp, TAB, function(r){
        if (S.call !== c || c.legs[peer] !== L) { if (ok(r) && r.data && r.data.state == 'ringing') send_hangup(r.data.id, 'cancelled', function(){}); return; }
        if (!ok(r) || !r.data || r.data.state != 'ringing') {
          closeLeg(c, L);
          var why = r && r.data && r.data.reason, n = L.name;
          showNote(c, why == 'busy' ? n+' is in another call.' : why == 'old' ? n+'’s Calls is older. Ask them to update.'
            : why == 'not_allowed' ? n+' hasn’t let you call.' : why == 'offline' ? n+' is offline.' : (r && r.msg) || 'Couldn’t add '+n+'.');
          return;
        }
        L.id = r.data.id;
        if (!c.room) { c.room = room; c.host = (r.data.group && r.data.group.host) || ''; }
        // The others accept this person's connection when it comes (through a member).
        legList(c).forEach(function(x){ if (x !== L) ctlSend(x, { t: 'room', room: c.room, host: c.host, invited: peer }); });
        L.timers.ring = setTimeout(function(){
          if (c.legs[peer] === L && !L.answered) { send_hangup(L.id, 'no_answer', function(){}); closeLeg(c, L); showNote(c, L.name+' didn’t answer.'); }
        }, RING_MS);
        renderCall();
      });
    }).catch(function(){ closeLeg(c, L); });
}
// What Newbound says about a leg it rang that isn't the main one (someone added to the call).
function legEvent(c, L, d){
  if (d.state == 'ended') {
    if (!L.start && L.invitee) {
      var r = d.reason, n = L.name;
      showNote(c, r == 'busy' ? n+' is in another call.' : r == 'declined' ? n+' declined.' : r == 'no_answer' || r == 'cancelled' ? n+' didn’t answer.' : n+' couldn’t join.');
    }
    closeLeg(c, L);
    return;
  }
  if (d.signal > L.sigSeen) onSignal(c, L);
  if (L.dir == 'out' && d.state == 'live' && !L.answered) {
    L.answered = true; clearTimeout(L.timers.ring);
    send_state(L.id, function(s){
      if (S.call !== c || c.legs[L.peer] !== L || !ok(s) || !s.data || !s.data.answer) return;
      L.pc.setRemoteDescription({ type: 'answer', sdp: s.data.answer }).catch(function(){ closeLeg(c, L); });
    });
    L.timers.connect = setTimeout(function(){
      if (c.legs[L.peer] === L && !L.start) { send_hangup(L.id, 'failed', function(){}); closeLeg(c, L); showNote(c, 'Couldn’t connect to '+L.name+'.'); }
    }, CONNECT_MS);
  }
}
// The sound of everyone but the main leg (whose sound plays in .cl-remote / .cl-remote-audio).
function legAudio(c, L){
  var box = q('.cl-video'); if (!box || !L.remote) return;
  var a = box.querySelector('audio[data-leg="'+L.peer+'"]');
  if (!a) { a = document.createElement('audio'); a.autoplay = true; a.hidden = true; a.setAttribute('data-leg', L.peer); box.appendChild(a); }
  if (a.srcObject !== L.remote) { a.srcObject = L.remote; var spk = store('spk'); if (spk && a.setSinkId) a.setSinkId(spk).catch(function(){}); }
}
// ---------------------------------------------------------------- the group screen (Calls 6, C5)
// The others in the group call someone rings me into: "Eyevea and Mac".
function withNames(d){
  var ms = d && d.group && Array.isArray(d.group.members) ? d.group.members : [];
  var n = ms.filter(function(m){ return m && m.id != d.peer && m.id != S.me; }).map(function(m){ return m.name || nameOf(m.id); });
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}
function isGroup(c){ return !!c && (!!c.room || legList(c).length > 1); }
// A person's colours (DESIGN.md §X.7): a hash of their peer id picks one of the eight --avatar-N pairs.
function avatarOf(id){ var h = 0; id = String(id || ''); for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0; return h % 8 + 1; }
function avStyle(id){ var n = avatarOf(id); return '--av:var(--avatar-'+n+');--avt:var(--avatar-'+n+'-text)'; } // design-ok: --avatar-1..8, N from the hash
function groupTitle(c){
  var n = legList(c).map(function(L){ return L.name; });
  return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1];
}
// Narrow call area (a phone, or chat open in a small window): fewer buttons, the rest under More.
function narrowNow(){ var st = q('.cl-stage'); return !!st && st.clientWidth < 560; }
function legVideoOn(L){
  if (!L.remote || L.remoteCam === false) return false;
  return L.remote.getVideoTracks().some(function(t){ return t.readyState == 'live' && !t.muted; });
}
function legStatus(c, L){
  if (L.dropped) return 'Reconnecting…';
  if (!L.start) return L.invitee && !L.answered ? 'Ringing…' : 'Connecting…';
  return '';
}
// One tile per person, kept in place between redraws (so videos don't restart).
function renderGrid(c){
  var box = q('.cl-grid'), root = q('.cl-call');
  if (!box || !root) return;
  var on = c.phase != 'ended' && isGroup(c);
  root.classList.toggle('group', on);
  // Someone shares: the tiles become a strip beside the screen (below it in a narrow area).
  box.classList.toggle('strip', on && (c.share == 'me' || !!theirScreen(c)));
  box.hidden = !on;
  if (!on) { Array.from(box.querySelectorAll('video')).forEach(function(v){ v.srcObject = null; }); box.innerHTML = ''; return; }
  watchSpeaking(c);
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  var want = [{ key: 'me', name: 'You', stream: c.stream, cam: !!(hasCam && c.cam), mic: c.mic, av: avatarOf(S.me), st: '' }]
    .concat(legList(c).map(function(L){ return { key: L.peer, name: L.name, stream: L.remote, cam: legVideoOn(L), mic: L.remoteMic !== false, av: avatarOf(L.peer), st: legStatus(c, L) }; }));
  Array.from(box.children).forEach(function(el){
    if (!want.some(function(w){ return w.key == el.getAttribute('data-tile'); })) { var v = el.querySelector('video'); if (v) v.srcObject = null; el.remove(); }
  });
  want.forEach(function(w){
    var el = box.querySelector('[data-tile="'+w.key+'"]');
    if (!el) {
      el = document.createElement('div');
      el.setAttribute('data-tile', w.key);
      el.innerHTML = '<video autoplay playsinline muted></video><div class="cl-tmid"><div class="cl-tava" aria-hidden="true"></div><div class="cl-tst"></div></div><span class="cl-tnm"></span>';
      box.appendChild(el);
    }
    el.className = 'cl-tile' + (w.key == 'me' ? ' me' : '') + (w.cam && !w.st ? '' : ' camoff') + (w.st ? ' waiting' : '') + (c.speaking == w.key ? ' speak' : '');
    el.style.setProperty('--av', 'var(--avatar-'+w.av+')'); el.style.setProperty('--avt', 'var(--avatar-'+w.av+'-text)'); // design-ok: --avatar-1..8, N from the hash
    var v = el.querySelector('video');
    if (v.srcObject !== (w.stream || null)) v.srcObject = w.stream || null;
    el.querySelector('.cl-tava').innerHTML = '<span>'+esc(initial(w.name))+'</span>';
    el.querySelector('.cl-tst').textContent = w.st;
    el.querySelector('.cl-tnm').innerHTML = (w.mic ? '' : ic('micoff')) + esc(w.name);
    el.setAttribute('aria-label', w.name + (w.mic ? '' : ', muted') + (w.st ? ', ' + w.st : ''));
  });
  layoutGrid();
}
// Each tile gets the largest size that fits: 16:9 on desktop, 3:4 in a narrow call area.
function layoutGrid(){
  var box = q('.cl-grid');
  if (!box || box.hidden) return;
  var tiles = box.children, n = tiles.length, W = box.clientWidth, H = box.clientHeight, gap = 10;
  if (!n || !W || !H) return;
  if (box.classList.contains('strip')) {
    var nw = narrowNow(), tw = nw ? 128 : W, th = nw ? H : Math.round(W * 9 / 16);
    for (var k = 0; k < n; k++) { tiles[k].style.width = tw + 'px'; tiles[k].style.height = th + 'px'; }
    return;
  }
  var ar = narrowNow() ? 3 / 4 : 16 / 9, best = 0;
  for (var cols = 1; cols <= n; cols++) {
    var rows = Math.ceil(n / cols), w = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows) * ar);
    if (w > best) best = w;
  }
  best = Math.floor(best) - 1;
  for (var i = 0; i < n; i++) { tiles[i].style.width = best + 'px'; tiles[i].style.height = Math.floor(best / ar) + 'px'; }
}
// What can't be added, and why (the People panel's Add list).
function addWhy(c, p){
  if (!p.connected) return 'Offline';
  var k = S.check[p.id];
  if (k && k.state == 'not_allowed') return 'Hasn’t let you call';
  if (k && k.state == 'not_installed') return 'No Calls app';
  if (k && k.state == 'busy') return 'On another call';
  if (k && k.version && +k.version < CALLS_V) return 'Older Calls: ask them to update';
  if (peopleIn(c) >= groupCap(c)) return 'The call is full';
  return '';
}
function renderPeople(){
  var c = S.call, box = q('.cl-people');
  if (!c || !box) return;
  box.hidden = !(c.peopleOpen && c.phase != 'ended');
  if (box.hidden) return;
  var row = function(id, name, sub, tail, cls){
    return '<div class="cl-pp'+(cls || '')+'" style="'+avStyle(id)+'"><span class="cl-pp-ava" aria-hidden="true"><span>'+esc(initial(name))+'</span></span>'
      + '<span class="cl-pp-t"><span class="cl-pp-n">'+esc(name)+'</span><span class="cl-pp-s">'+sub+'</span></span>'+(tail || '')+'</div>';
  };
  var inCall = row(S.me, 'You', c.host && c.host == S.me ? 'Started the call' : 'In the call', c.mic ? '' : ic('micoff'))
    + legList(c).map(function(L){
      var st = legStatus(c, L);
      var sub = st ? '<span class="'+(st == 'Ringing…' ? 'ring' : '')+'">'+st+'</span>' : (c.host && c.host == L.peer ? 'Started the call' : 'In the call');
      var tail = L.invitee && !L.answered && L.id ? '<button class="cl-btn small" data-act="cancel-add" data-peer="'+esc(L.peer)+'">Cancel</button>' : (L.remoteMic === false ? ic('micoff') : '');
      return row(L.peer, L.name, sub, tail);
    }).join('');
  var add = S.peers.filter(function(p){ return !c.legs[p.id] && p.id != S.me; }).map(function(p){
    var why = addWhy(c, p), f = c.failed[p.id];
    if (f && !why) return row(p.id, p.name, '<span class="bad">'+esc(f.text)+'</span>', '<button class="cl-btn small" data-act="add" data-peer="'+esc(p.id)+'">Try again</button>');
    return row(p.id, p.name, esc(why || 'Online'), '<button class="cl-btn small" data-act="add" data-peer="'+esc(p.id)+'"'+(why ? ' disabled' : '')+'>'+ic('plus')+'Add</button>', why && why != 'The call is full' ? ' dis' : '');
  }).join('');
  box.innerHTML = '<div class="cl-dh"><h2>People</h2><button class="cl-iconbtn" data-act="people" title="Close" aria-label="Close people">'+ic('close')+'</button></div>'
    + '<div class="cl-msgs">'
    + '<div class="cl-pp-sect"><span class="lbl">In this call · '+peopleIn(c)+' of '+groupCap(c)+'</span>'+inCall+'</div>'
    + '<div class="cl-pp-sect"><span class="lbl">Add someone</span>'+(add || '<div class="cl-note">Nobody else to add.</div>')
    + '<div class="cl-pp-cap">They ring like any call and join everyone. Video calls fit '+GROUP_VIDEO_MAX+' people; audio-only calls fit '+GROUP_AUDIO_MAX+'.</div></div></div>'
    + '<div class="cl-pp-foot">Everyone connects to everyone directly: no server in the middle. So each person must be able to reach the others (same network or the same Nebula).</div>';
}
// Opening People checks the peers it lists once, for the reasons above.
function checkForPeople(c){
  S.peers.forEach(function(p){
    if (!p.connected || c.legs[p.id] || (S.check[p.id] && Date.now() - S.check[p.id].at < 60000)) return;
    S.check[p.id] = { state: 'checking', at: Date.now() };
    send_check(p.id, function(r){
      S.check[p.id] = { state: ok(r) && r.data ? r.data.state : 'error', version: ok(r) && r.data ? r.data.version : '', at: Date.now() };
      if (S.call === c) renderPeople();
    });
  });
}
// The More sheet in a narrow call area.
function renderSheet(){
  var c = S.call, box = q('.cl-sheetroot');
  if (!c || !box) return;
  if (!(c.sheet && c.phase != 'ended' && c.phase != 'calling')) { box.innerHTML = ''; return; }
  var row = function(act, icon, t, s, dis){ return '<button class="cl-si" data-act="'+act+'"'+(dis ? ' disabled' : '')+'>'+ic(icon)+'<span class="t">'+t+(s ? '<span class="s">'+s+'</span>' : '')+'</span></button>'; };
  var theirs = !!c.share && c.share != 'me';
  box.innerHTML = '<div class="cl-scrim" data-act="more"></div><div class="cl-sheet" role="dialog" aria-label="More"><div class="cl-grab"></div>'
    + (S.me ? row('people', 'people', 'People', peopleIn(c)+' in the call · add someone') : '')
    + row('chat', 'chat', 'Chat', c.unread ? 'New message' : '')
    + (canShare() ? row('share', c.share == 'me' ? 'stopshare' : 'present', c.share == 'me' ? 'Stop sharing' : 'Share screen', theirs ? sharerName(c)+' is sharing' : '', theirs || c.phase != 'live' || c.peerV == null) : '')
    + row('rec', 'rec', recMine(c) && recOn(c) ? 'Stop recording' : 'Record', c.rec.st != 'off' && !recMine(c) ? recByName(c)+' is recording' : recMine(c) && !recOn(c) ? 'Asking everyone' : 'Saved on this device', (c.rec.st != 'off' && !recMine(c)) || (recMine(c) && !recOn(c)) || c.phase != 'live')
    + (S.notesCap ? row('notes', 'spark', 'Notes', notesMine(c) && notesRunning(c) ? (c.notes.st == 'paused' ? 'Paused' : 'On') : c.notes.st != 'off' ? notesByName(c)+' is taking notes' : 'Summary after the call', c.notes.st != 'off' && !notesMine(c) || c.phase != 'live') : '')
    + row('settings', 'gear', 'Devices', 'Microphone, camera, speaker')
    + '</div>';
}
var CALLRO = null;
function watchSize(){
  if (CALLRO) CALLRO.disconnect();
  var st = q('.cl-stage');
  if (!st || !window.ResizeObserver) return;
  CALLRO = new ResizeObserver(function(){
    var c = S.call; if (!c) return;
    var n = narrowNow();
    if (n !== c.narrow) { c.narrow = n; if (!n) c.sheet = false; renderControls(); renderSheet(); renderGrid(c); }
    layoutGrid();
  });
  CALLRO.observe(st);
}

function startCall(peer, kind){
  if (S.call || !SECURE) return;
  var c = S.call = newCall({ peer: peer, kind: kind, dir: 'out', phase: 'calling' });
  openCall();
  getMedia(kind).then(function(stream){
    if (S.call !== c) { stopStream(stream); return; }
    c.stream = stream;
    if (stream.noCamera) { c.cam = false; c.noCamera = true; }
    attachLocal(c);
    var pc = makePC(c);
    stream.getTracks().forEach(function(t){ pc.addTrack(t, stream); });
    if (kind == 'video' && !stream.getVideoTracks().length) pc.addTransceiver('video', { direction: 'recvonly' });
    return pc.createOffer().then(function(o){ return pc.setLocalDescription(o); })
      .then(function(){ return waitIce(pc); })
      .then(function(){
        if (S.call !== c) return;
        send_call(peer, kind, pc.localDescription.sdp, TAB, function(r){
          if (S.call !== c) { if (ok(r) && r.data && r.data.state == 'ringing') send_hangup(r.data.id, 'cancelled', function(){}); return; }
          if (!ok(r) || !r.data) return endLocal(c, 'error', r && r.msg);
          c.id = mainLeg(c).id = r.data.id;
          if (r.data.state == 'ended') return endLocal(c, r.data.reason || 'failed');
          c.timers.ring = setTimeout(function(){
            if (S.call === c && c.phase == 'calling') { send_hangup(c.id, 'no_answer', function(){}); endLocal(c, 'no_answer'); }
          }, RING_MS);
          // A fast peer may have answered already.
          send_state(c.id, function(s){ if (ok(s) && s.data) onMyCall(c, s.data); });
        });
      });
  }).catch(function(e){ endLocal(c, 'media', mediaError(e)); });
}

// The state of my own call changed on the server.
function onMyCall(c, d){
  if (S.call !== c) return;
  // Which leg: a group call has one per person Newbound rang. An id no leg has any more
  // is a person already gone (a late answer to a poll): it says nothing about the others.
  var L = d.id ? legById(c, d.id) : mainLeg(c);
  if (!L) return;
  if (L !== mainLeg(c)) { legEvent(c, L, d); return; }
  if (d.state == 'ended' && !solo(c)) {
    // One person left a group call; the others carry on.
    dropPerson(c, L);
    return;
  }
  if (d.state == 'ended') {
    if (c.phase == 'ended') return;
    var r = d.reason;
    // They called us at the same moment and their call won: it rings here instead.
    if (r == 'glare') { closeCall(); return; }
    if (r == 'lost' && c.start) return endLocal(c, 'lost');
    if (c.start || r == 'hangup') return endLocal(c, 'ended');
    // 'failed' always means the two browsers found no path to each other.
    if (r == 'failed') return endLocal(c, 'no_route');
    if (c.dir == 'in') return endLocal(c, r == 'cancelled' || r == 'no_answer' ? 'they_cancelled' : 'ended');
    return endLocal(c, r || 'ended');
  }
  if (d.signal > L.sigSeen) onSignal(c, L);
  if (c.dir == 'out' && d.state == 'live' && c.phase == 'calling') {
    clearTimeout(c.timers.ring);
    c.phase = 'connecting';
    renderCall();
    send_state(c.id, function(s){
      if (S.call !== c || !ok(s) || !s.data || !s.data.answer) return;
      c.pc.setRemoteDescription({ type: 'answer', sdp: s.data.answer }).catch(function(e){ giveUp(c, 'failed', 'no_route'); });
    });
    c.timers.connect = setTimeout(function(){ if (!c.start) giveUp(c, 'failed', 'no_route'); }, CONNECT_MS);
  }
}

// ---- incoming
function showIncoming(id){
  if ((S.call && S.call.phase != 'ended') || (S.incoming && S.incoming.id == id)) return;
  if (store('taken.'+id) == '1') return;   // answered in another tab, on its way to "live"
  send_state(id, function(r){
    if (!ok(r) || !r.data || r.data.state != 'ringing' || r.data.dir != 'in') return;
    if (S.call && S.call.phase != 'ended') return;
    if (S.call) closeCall(true); // an old end card gives way to the new call
    S.incoming = r.data;
    renderModal();
    ringStart(r.data);
  });
}
function hideIncoming(){
  if (!S.incoming) return;
  S.incoming = null;
  ringStop();
  renderModal();
}
function accept(video){
  var inc = S.incoming; if (!inc) return;
  store('taken.'+inc.id, '1');   // the ring banner on other pages goes quiet now
  hideIncoming();
  if (!SECURE) { send_decline(inc.id, function(){}); return; }
  var c = S.call = newCall({ id: inc.id, peer: inc.peer, name: inc.name, kind: inc.kind, dir: 'in', phase: 'connecting' });
  // Rung into a group call: who else is in it (they connect to me, or I to them, once I'm in).
  if (inc.room && inc.group) {
    c.room = inc.room; c.host = inc.group.host || '';
    (inc.group.members || []).forEach(function(m){
      if (m && PEER_ID.test(m.id || '') && m.id != S.me && m.id != inc.peer) c.roster[m.id] = { id: m.id, name: String(m.name || '').slice(0, 64) || nameOf(m.id), v: +m.v || 0, at: 0 };
    });
  }
  c.cam = inc.kind == 'video' && video;
  c.audioOnly = inc.kind == 'video' && !video;
  openCall();
  getMedia(c.cam ? 'video' : 'audio').then(function(stream){
    if (S.call !== c) { stopStream(stream); return; }
    c.stream = stream;
    if (stream.noCamera) { c.cam = false; c.noCamera = true; }
    attachLocal(c);
    var pc = makePC(c);
    return pc.setRemoteDescription({ type: 'offer', sdp: inc.offer })
      .then(function(){ stream.getTracks().forEach(function(t){ pc.addTrack(t, stream); }); return pc.createAnswer(); })
      .then(function(a){ return pc.setLocalDescription(a); })
      .then(function(){ return waitIce(pc); })
      .then(function(){
        if (S.call !== c) return;
        send_answer(c.id, pc.localDescription.sdp, TAB, function(r){
          if (S.call !== c) return;
          if (!ok(r)) return endLocal(c, 'error', r && r.msg);
          // The browsers may have connected while this answer was on its way.
          if (c.start) send_media(c.id, function(){});
          c.timers.connect = setTimeout(function(){ if (!c.start) giveUp(c, 'failed', 'no_route'); }, CONNECT_MS);
        });
      });
  }).catch(function(e){
    send_hangup(c.id, 'device', function(){}); // the caller is told our camera/mic didn't start
    endLocal(c, 'media', mediaError(e));
  });
}
function decline(){
  var inc = S.incoming; if (!inc) return;
  hideIncoming();
  send_decline(inc.id, function(){ loadPeers(); if (S.sel) loadHistory(); });
}

// ---- ending
function hangup(){
  var c = S.call; if (!c) return;
  if (c.phase == 'ended') return closeCall();
  // A group call: tell everyone straight away (they drop my tile now, not when my connection times out).
  if (c.room) legList(c).forEach(function(L){ ctlSend(L, { t: 'room', room: c.room, left: true }); });
  if (c.room) send_leave(c.room, 'hangup', function(){});
  else {
    var reason = c.id ? (c.phase == 'calling' ? 'cancelled' : 'hangup') : null;
    if (c.id) send_hangup(c.id, reason, function(){});
  }
  endLocal(c, c.phase == 'calling' ? 'cancelled_by_me' : 'ended');
}
// Who is in this group call, as the page says to the server (`room`).
// Someone being added isn't in the room until Newbound has rung them (their leg has an id): the 3 s heartbeat
// must not list them before the invite, or the server refuses the invite as "Already in this call."
function roomMembers(c){ return legList(c).filter(function(L){ return !(L.invitee && !L.id); }).map(function(L){ return { id: L.peer, name: L.name, v: L.peerV || 0 }; }); }
// The main leg's person left a group call: another leg becomes the main one.
function promoteMain(c, L){
  var next = legList(c).filter(function(x){ return x !== L; })[0];
  if (!next) return;
  c.peer = next.peer; c.name = next.name; c.id = next.id || c.id;
}
function giveUp(c, serverReason, localReason){
  if (S.call !== c || c.phase == 'ended') return;
  // Still in a room: end the room here, so its history row is written now and the chat can be saved to it.
  if (c.room) send_leave(c.room, serverReason == 'lost' ? 'lost' : 'failed', function(){});
  else if (c.id) send_hangup(c.id, serverReason, function(){});
  endLocal(c, localReason);
}
function endLocal(c, reason, detail){
  if (c.phase == 'ended') return;
  if (S.notesAsk) { S.notesAsk = null; renderModal(); }
  clearTimeout(c.timers.notesAsk);
  if (S.recAsk) { S.recAsk = null; renderModal(); }
  clearTimeout(c.timers.recAsk);
  if (recMine(c) && recOn(c)) recEnd(c);
  else if (c.recorder) { recHalt(c.recorder); c.recorder = null; }
  c.rec = recBlank();
  ntEnd(c);
  c.secs = c.start ? Math.round((Date.now() - c.start) / 1000) : 0;
  c.phase = 'ended'; c.reason = reason; c.detail = detail || '';
  clearTimers(c);
  stopStream(c.stream); stopStream(c.screen); c.screen = null; c.share = null;
  legList(c).forEach(closeLegPC);
  // A group call's history row belongs to the room (written when the room ends), not to this leg.
  var rowId = c.room || c.id;
  if (rowId && c.msgs.length && S.settings.save_chat) {
    var chat = c.msgs.map(function(m){ return m.me ? { me: true, t: m.t, at: m.at } : { me: false, t: m.t, at: m.at, from: m.from || '', name: m.name || '' }; });
    // The history row is written when the server ends the call, which may land
    // just after this: try again briefly if it isn't there yet.
    var save = function(n){
      send_save_chat(rowId, chat, function(r){
        if (ok(r) && r.data && !r.data.saved && n < 4) setTimeout(function(){ save(n + 1); }, 600);
        else if (S.sel) loadHistory();
      });
    };
    setTimeout(function(){ save(0); }, 300);
  }
  document.title = 'Calls';
  if (reason == 'cancelled_by_me' || reason == 'they_cancelled') { closeCall(); }
  else renderCall();
  loadPeers();
  if (S.sel) loadHistory();
}
function closeCall(quiet){
  var c = S.call;
  S.call = null;
  if (c && c.ntWatch) { clearInterval(c.ntWatch); c.ntWatch = 0; }
  if (c) { clearTimers(c); stopStream(c.stream); stopStream(c.screen); legList(c).forEach(closeLegPC); }
  q('.cl-callroot').innerHTML = '';
  if (CALLRO) { CALLRO.disconnect(); CALLRO = null; }
  setBehind(false);
  if (quiet) return renderMain();
  if (c && !S.sel) select(c.peer);
  else renderMain();
  poll(); // a call may be ringing for us already
}
function callAgain(){
  var c = S.call; if (!c) return;
  var peer = c.peer, kind = c.kind;
  closeCall();
  startCall(peer, kind);
}

// ---------------------------------------------------------------- call screen
function openCall(){
  var c = S.call;
  var root = q('.cl-callroot');
  root.innerHTML = '<div class="cl-call" role="dialog" aria-label="Call with '+esc(c.name)+'"><div class="cl-stage">'
    + '<div class="cl-top"></div><div class="cl-banner" hidden></div>'
    + '<div class="cl-video"><div class="cl-grid" hidden></div><video class="cl-screen" autoplay playsinline muted hidden></video><video class="cl-remote" autoplay playsinline hidden></video><audio class="cl-remote-audio" autoplay hidden></audio><div class="cl-center"></div></div>'
    + '<div class="cl-self" hidden><video autoplay playsinline muted></video><div class="cl-off" hidden>'+ic('videooff')+'</div><span class="cl-cap">You</span></div>'
    + '<div class="cl-ctl"></div><div class="cl-sheetroot"></div></div><aside class="cl-chat" hidden></aside><aside class="cl-chat cl-people" hidden></aside><aside class="cl-chat cl-notes" aria-label="Notes" hidden></aside></div>';
  if (c.dir == 'out') document.title = 'Calling '+c.name+' — Calls';
  setBehind(true);
  watchSize();
  renderCall();
}
// While the call screen is up, the list and peer pane behind it are out of reach
// (Tab, screen readers, clicks), so keyboard users stay in the call.
// Everything behind the call screen (the header, the alerts banner or connection bar under it, the page) is out of reach.
function setBehind(off){ Array.prototype.forEach.call(q('.cl').children, function(e){ if (!e.matches('.cl-callroot, .cl-modalroot')) e.inert = off; }); }
function attachLocal(c){
  var v = q('.cl-self video');
  if (v && c.stream) v.srcObject = c.stream;
  renderCall();
}
function attachRemote(c){
  var v = q('.cl-remote'), a = q('.cl-remote-audio');
  if (!v || !c.remote) return;
  var spk = store('spk');
  if (c.remote.getVideoTracks().length) {
    v.srcObject = c.remote; v.hidden = false;
    if (spk && v.setSinkId) v.setSinkId(spk).catch(function(){});
    if (a) a.srcObject = null;
  } else if (a) {
    a.srcObject = c.remote;
    if (spk && a.setSinkId) a.setSinkId(spk).catch(function(){});
  }
  renderCall();
}
function remoteHasVideo(c){
  if (c.remoteCam === false) return false;
  return !!(c.remote && c.remote.getVideoTracks().some(function(t){ return t.readyState == 'live' && !t.muted; }));
}
// Tell the other side whether my camera and microphone are on (the data channel).
function sendState(c, L){
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  var msg = JSON.stringify({ state: { cam: !!(hasCam && c.cam), mic: !!c.mic } });
  (L ? [L] : legList(c)).forEach(function(x){ try { if (x.dc && x.dc.readyState == 'open') x.dc.send(msg); } catch (e) {} });
}

function renderCall(){
  var c = S.call, root = q('.cl-call');
  if (!c || !root) return;
  renderTop();
  var center = q('.cl-center'), self = q('.cl-self'), banner = q('.cl-banner'), rv = q('.cl-remote');
  var showVideo = c.phase != 'ended' && remoteHasVideo(c);
  rv.hidden = !showVideo;
  // Someone shares: the screen big, the cameras small beside it.
  var theirs = c.phase != 'ended' && c.share && c.share != 'me' ? theirScreen(c) : null, mine = c.phase != 'ended' && c.share == 'me';
  root.classList.toggle('present', !!(theirs || mine));
  var sv = q('.cl-screen');
  if (sv) {
    if (theirs) { if (sv.srcObject !== theirs) sv.srcObject = theirs; sv.hidden = false; }
    else { sv.hidden = true; if (sv.srcObject) sv.srcObject = null; }
  }
  var h = '';
  if (c.phase == 'ended') {
    h = endCard(c);
  } else if (mine) {
    h = '<div class="cl-mine">'+ic('present')+'<div class="who">You’re showing your screen to '+esc(c.name)+'</div>'
      + '<div class="sub">Your own screen isn’t shown here, so it doesn’t repeat itself.</div>'
      + '<button class="cl-btn danger" data-act="share">'+ic('stopshare')+'Stop sharing</button></div>';
  } else if (theirs) {
    h = '';
  } else if (!showVideo) {
    var sub = c.phase == 'calling' ? (c.kind == 'video' ? 'Video call' : 'Audio call')+' · ringing'
            : c.phase == 'connecting' ? 'Connecting…'
            : c.phase == 'reconnecting' ? 'Reconnecting…'
            : (c.kind == 'video' ? 'Camera off' : 'Audio call');
    var who = c.phase == 'calling' ? 'Calling '+esc(c.name)+'…' : esc(c.name);
    var cls = c.phase == 'calling' || c.phase == 'connecting' ? ' cl-ring' : c.phase == 'live' ? ' cl-talk' : '';
    h = '<div class="cl-ava'+cls+'" style="'+avStyle(c.peer)+'" aria-hidden="true"><span>'+esc(initial(c.name))+'</span></div><div class="who">'+who+'</div><div class="sub">'+sub+'</div>';
  }
  center.innerHTML = h;
  center.hidden = !h;
  center.style.margin = c.phase == 'ended' ? 'auto' : '';
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  self.hidden = c.phase == 'ended' || !(hasCam || c.kind == 'video');
  q('.cl-self video').hidden = !(hasCam && c.cam);
  q('.cl-self .cl-off').hidden = !!(hasCam && c.cam);
  var camOn = !!(hasCam && c.cam);
  var struggling = c.struggling && c.phase == 'live';
  banner.hidden = c.phase != 'reconnecting' && !(c.note && c.phase != 'ended') && !struggling;
  var btext = c.phase == 'reconnecting' ? 'Connection dropped. Reconnecting…' : c.note ? c.note : struggling ? 'Your connection is struggling.' : '';
  banner.innerHTML = btext ? '<span class="cl-banner-t">'+esc(btext)+'</span>' + (!c.note && c.phase != 'reconnecting' && struggling && camOn ? '<button class="cl-link" data-act="cam">Turn off your camera?</button>' : '') : '';
  renderControls();
  renderChat();
  renderPeople();
  renderNotes();
  renderGrid(c);
  renderSheet();
  notesCheckLegs(c);
  recCheckLegs(c);
}

function renderTop(){
  var c = S.call, top = q('.cl-top');
  if (!c || !top) return;
  if (c.phase == 'ended') { top.innerHTML = ''; return; }
  var t = c.start ? dur((Date.now() - c.start) / 1000) : '';
  var grp = isGroup(c);
  top.innerHTML = '<span class="cl-cname">'+esc(grp ? groupTitle(c) : c.name)+(grp ? ' <span class="cl-cn">· '+peopleIn(c)+' people</span>' : '')+'</span>'
    + (!grp && c.remoteMic === false && c.phase != 'calling' ? '<span class="cl-rmute" title="'+esc(c.name)+' is muted" aria-label="'+esc(c.name)+' is muted">'+ic('micoff')+'</span>' : '')
    + '<span class="cl-ctime">'+t+'</span>'
    + recPill(c)
    + notesPill(c)
    + (c.share == 'me' ? '<button class="cl-pill" data-act="share" title="Stop sharing your screen">'+ic('present')+'You’re sharing · Stop</button>'
      : c.share && c.share != 'me' && theirScreen(c) ? '<span class="cl-pill">'+ic('present')+esc(sharerName(c))+' is sharing</span>' : '')
    + (c.start ? '<span class="cl-safe" tabindex="0">'+ic('lock')+'Direct · encrypted'
      + '<span class="cl-tip" role="tooltip">Your sound, picture and chat go straight between your device and '+(grp ? 'each other person’s' : esc(c.name)+'’s')+', encrypted. No server is in the middle; Newbound only set up the call.'+(c.route ? '<br><br>Path: straight to '+esc(c.route)+'.' : '')+'</span></span>' : '')
    + (c.start ? '<span class="cl-bars q'+c.quality+'" title="Connection: '+(['poor','poor','fair','good'][c.quality])+'"><i style="height:5px"></i><i style="height:8px"></i><i style="height:11px"></i><i style="height:14px"></i></span>' : '');
  if (c.start && !c.timers.clock) c.timers.clock = setInterval(function(){
    var el = q('.cl-ctime'); if (el && S.call === c && c.phase != 'ended') el.textContent = dur((Date.now() - c.start) / 1000);
    var rt = q('.cl-rectime'); if (rt && S.call === c && c.rec.t0) rt.textContent = dur((Date.now() - c.rec.t0) / 1000);
  }, 1000);
}

function renderControls(){
  var c = S.call, ctl = q('.cl-ctl');
  if (!c || !ctl) return;
  if (c.phase == 'ended') { ctl.innerHTML = ''; return; }
  if (c.phase == 'calling') {
    ctl.innerHTML = '<div class="cl-rbw"><button class="cl-rb end" data-act="hangup" aria-label="Cancel the call">'+ic('hang')+'</button>Cancel</div>';
    return;
  }
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  var camTitle = hasCam ? (c.cam ? 'Turn camera off' : 'Turn camera on') : (c.noCamera ? 'No camera found' : c.audioOnly ? 'You answered without your camera' : 'Audio call');
  var dot = c.unread && !c.chatOpen ? '<span class="cl-dotn" aria-label="New message"></span>' : '';
  var mic = '<div class="cl-rbw"><button class="cl-rb'+(c.mic ? '' : ' off')+'" data-act="mic" aria-pressed="'+(!c.mic)+'" title="'+(c.mic ? 'Mute' : 'Unmute')+'">'+ic(c.mic ? 'mic' : 'micoff')+'</button>'+(c.mic ? 'Mute' : 'Unmute')+'</div>';
  var cam = '<div class="cl-rbw"><button class="cl-rb'+(hasCam && !c.cam ? ' off' : '')+'" data-act="cam" title="'+camTitle+'"'+(hasCam ? ' aria-pressed="'+(!c.cam)+'"' : ' disabled')+'>'+ic(hasCam && c.cam ? 'video' : 'videooff')+'</button>'+(hasCam && c.cam ? 'Camera' : 'Camera off')+'</div>';
  var end = '<div class="cl-rbw"><button class="cl-rb end" data-act="hangup" aria-label="Hang up">'+ic('hang')+'</button>Hang up</div>';
  c.narrow = narrowNow();
  if (c.narrow) {
    // A narrow call area: the rest is under More.
    ctl.innerHTML = mic + cam
      + '<div class="cl-rbw"><button class="cl-rb'+(c.sheet ? ' on' : '')+'" data-act="more" aria-expanded="'+!!c.sheet+'" title="More: people, chat, devices">'+ic('more')+dot+'</button>More</div>'
      + end;
    return;
  }
  ctl.innerHTML = mic + cam
    + (canShare() ? shareButton(c) : '')
    + recButton(c)
    + (S.me ? '<div class="cl-rbw"><button class="cl-rb'+(c.peopleOpen ? ' on' : '')+'" data-act="people" aria-pressed="'+c.peopleOpen+'" title="People: who is in the call, and add someone">'+ic('people')+'<span class="n">'+peopleIn(c)+'</span></button>People</div>' : '')
    + '<div class="cl-rbw"><button class="cl-rb'+(c.chatOpen ? ' on' : '')+'" data-act="chat" aria-pressed="'+c.chatOpen+'" title="Chat">'+ic('chat')+dot+'</button>Chat</div>'
    + notesButton(c)
    + '<div class="cl-rbw"><button class="cl-rb" data-act="settings" title="Microphone, camera and speaker">'+ic('gear')+'</button>Devices</div>'
    + end;
}

function shareButton(c){
  var mine = c.share == 'me', theirs = !!c.share && c.share != 'me';
  var title = mine ? 'Stop sharing your screen' : theirs ? sharerName(c)+' is sharing. One screen at a time.'
    : c.phase != 'live' || c.peerV == null ? 'Share your screen (once the call is connected)' : 'Share your screen, a window or a tab';
  var off = theirs || c.phase != 'live' || c.peerV == null;
  return '<div class="cl-rbw"><button class="cl-rb'+(mine ? ' on' : '')+'" data-act="share" aria-pressed="'+mine+'" title="'+esc(title)+'"'+(off ? ' disabled' : '')+'>'+ic(mine ? 'stopshare' : 'present')+'</button>'+(mine ? 'Stop share' : 'Share')+'</div>';
}

function renderChat(){
  var c = S.call, box = q('.cl-chat');
  if (!c || !box) return;
  box.hidden = !(c.chatOpen && c.phase != 'ended');
  if (box.hidden) return;
  var input = q('.cl-chatin'), draft = input ? input.value : '', focused = input && document.activeElement === input;
  var h = '<div class="cl-dh"><h2>Chat</h2><button class="cl-iconbtn" data-act="chat" title="Close chat" aria-label="Close chat">'+ic('close')+'</button></div>'
    + '<div class="cl-msgs" aria-live="polite"><div class="cl-note">'+(S.settings.save_chat ? 'Saved with your call history on this device.' : 'Only during this call. Not saved when the call ends.')+'</div>';
  var grp = isGroup(c), to = grp ? 'everyone' : c.name;
  c.msgs.forEach(function(m){ h += '<div class="cl-msg'+(m.me ? ' me' : '')+'" style="'+avStyle(m.from)+'">'+(grp && !m.me ? '<div class="cl-msg-w">'+esc(m.name || '')+'</div>' : '')+'<div class="cl-msg-t">'+esc(m.t)+'</div><div class="cl-msg-m">'+clock(m.at)+'</div></div>'; });
  h += '</div><form class="cl-chatform" data-form="chat"><input class="cl-chatin" maxlength="4000" placeholder="Message '+esc(to)+'" aria-label="Message '+esc(to)+'" autocomplete="off">'
    + '<button class="cl-btn primary cl-send" title="Send" aria-label="Send">'+ic('send')+'</button></form>';
  box.innerHTML = h;
  var ni = q('.cl-chatin'); ni.value = draft; if (focused || c.focusChat) { ni.focus(); c.focusChat = false; }
  var ms = q('.cl-msgs'); ms.scrollTop = ms.scrollHeight;
}

function endCard(c){
  var n = esc(c.name), title = '', text = '', again = true;
  switch (c.reason) {
    case 'ended': title = 'Call ended'+(c.secs ? ' · '+dur(c.secs) : ''); if (c.msgs.length) text = S.settings.save_chat ? 'The chat is saved in your call history.' : 'The chat wasn’t saved. You can change this in Settings.'; break;
    case 'busy': title = n+' is on another call'; text = 'Try again in a little while.'; break;
    case 'declined': title = n+' can’t answer right now'; break;
    case 'no_answer': title = 'No answer'; text = n+' didn’t pick up.'; break;
    case 'offline': title = n+' is offline'; text = 'You can call when their device is back online.'; break;
    case 'not_allowed': title = n+' hasn’t allowed calls from you'; text = 'They can turn on “Can call me” for you in their Calls app.'; again = false; break;
    case 'not_installed': title = n+' doesn’t have Calls'; text = 'Calls needs to be installed on both devices.'; again = false; break;
    case 'unreachable': title = 'Couldn’t join the call'; text = 'Your device couldn’t reach '+esc(c.detail || 'everyone')+'’s directly. In a group call everyone must be able to reach everyone (the same network, or the same Nebula).'; again = false; break;
    case 'no_route': title = 'Couldn’t connect'; text = 'Your device couldn’t reach '+n+'’s directly. On the same network this should work; over the internet you both need to be in the same Nebula network.'; break;
    case 'lost': title = 'Connection lost'+(c.secs ? ' · '+dur(c.secs) : ''); text = 'The connection to '+n+' dropped and didn’t come back.'; break;
    case 'media': title = 'Calls can’t use your microphone or camera'; text = esc(c.detail); break;
    case 'device': title = n+' couldn’t answer'; text = 'Their microphone or camera didn’t start.'; break;
    case 'cancelled': title = 'The call ended'; break;
    default: title = 'The call didn’t go through'; text = esc(c.detail || 'Something went wrong.');
  }
  return '<div class="cl-endcard"><div class="cl-ava" style="'+avStyle(c.peer)+'" aria-hidden="true"><span>'+esc(initial(c.name))+'</span></div><h2>'+title+'</h2>'+(text ? '<p>'+text+'</p>' : '')
    + recEndRow(c) + ntEndRow(c)
    + '<div class="cl-actions"><button class="cl-btn" data-act="closecall">Close</button>'
    + (again ? '<button class="cl-btn'+(ntReady(c) ? '' : ' primary')+'" data-act="again">'+ic(c.kind == 'video' ? 'video' : 'phone')+'Call again</button>' : '') + '</div></div>';
}

// ---------------------------------------------------------------- popups
// Dialogs (DESIGN.md §X.12): the incoming call is a centred box; Settings and a
// saved chat open as a right-hand drawer under the header; Devices (in a call)
// and About open as a popover on their button. One at a time; its button again,
// ✕ or Escape closes it.
// Calls settings is the kit's drawer (ui.drawer, §X.12): it sits at the
// page's end, outside this control, so the page's events are wired to it too
// (wireSettings) and q() looks in it after the page.
var SETDR = null;
function settingsDrawer(){
  var html = settingsHtml();
  if (!SETDR) {
    loadFfmpeg();
    var box = document.createElement('div');
    box.className = 'cl-setb';
    box.innerHTML = html;
    var d = SETDR = UI.drawer({ title: 'Calls settings', body: box, from: S.modalFrom || hdrBtn('settings'), onClose: function(){
      if (SETDR !== d) return;
      SETDR = null;
      if (S.modal == 'settings') { S.modal = null; S.clearing = null; stopPreview(); renderModal(); }
    } });
    d.box = box; d.html = html;
    d.el.classList.add('cl-setdrawer');
    // This app (DESIGN.md §X.12 v1.17, the kit's ui.thisApp) ends the drawer,
    // after the settings box (which redraws itself); an older Newbound has none
    if (UI.thisApp) UI.thisApp(d.body, { id: 'calls' });
    wireSettings(d.el);
    return;
  }
  if (SETDR.html === html) return;
  // a setting changed: the same drawer, its contents again, the keyboard where it was
  var a = document.activeElement, key = a && SETDR.el.contains(a) ? focusKey(a) : null;
  SETDR.box.innerHTML = html; SETDR.html = html;
  var n = key && SETDR.box.querySelector(key); if (n) n.focus();
}
function focusKey(a){
  if (a.id) return '#' + CSS.escape(a.id);
  var d = a.dataset || {};
  if (d.act) return '[data-act="'+d.act+'"]' + (d.kind ? '[data-kind="'+d.kind+'"]' : '') + (d.peer ? '[data-peer="'+CSS.escape(d.peer)+'"]' : '');
  return null;
}
function closeSettingsDrawer(){ var d = SETDR; if (!d) return; SETDR = null; d.close(); }
function wireSettings(el){
  $(el).on('click', onPageClick);
  $(el).on('change', 'select[data-dev]', onDevChange);
  $(el).on('input', '.cl-confirm input', onClearInput);
  $(el).on('keydown', '.cl-confirm input', onClearKey);
}
function inPage(t){ return ME.contains(t) || !!(SETDR && SETDR.el.contains(t)); }
function drawer(label, title, body){
  return '<div class="cl-drawer" role="dialog" aria-label="'+esc(label)+'"><div class="cl-dh"><h2>'+title+'</h2><button class="cl-iconbtn" data-act="closemodal" aria-label="Close">'+ic('close')+'</button></div><div class="cl-db">'+body+'</div></div>';
}
function popover(label, body){
  return '<div class="cl-pop" role="dialog" aria-label="'+esc(label)+'"><div class="cl-dh"><h2>'+esc(label)+'</h2><button class="cl-iconbtn" data-act="closemodal" aria-label="Close">'+ic('close')+'</button></div><div class="cl-db">'+body+'</div></div>';
}
// A popover sits by the button that opened it: under it in the top half of the page, above it in the bottom half.
function placePop(){
  var pop = q('.cl-pop'), b = S.modalFrom && ME.contains(S.modalFrom) ? S.modalFrom : null;
  if (!pop) return;
  if (UI && UI.phone && UI.phone.matches) { pop.style.left = ''; pop.style.top = ''; return; }
  var box = ME.querySelector('.cl').getBoundingClientRect();
  var br = b ? b.getBoundingClientRect() : null, bar = b && b.closest('.nb-hdr');
  // From the header, a popover opens 8 px under the header, not under the button.
  var r = br ? { top: br.top, bottom: bar ? bar.getBoundingClientRect().bottom : br.bottom, left: br.left, right: br.right } : { top: box.top + 52, bottom: box.top + 52, left: box.right - 40, right: box.right - 16 };
  var w = pop.offsetWidth, h = pop.offsetHeight, gap = 8;
  var left = (r.left + r.right) / 2 > (box.left + box.right) / 2 ? r.right - w : r.left;
  if (S.modal == 'devices') left = (r.left + r.right) / 2 - w / 2;
  left = Math.max(box.left + gap, Math.min(left, box.right - w - gap));
  var top = r.top > box.top + box.height / 2 ? r.top - h - gap : r.bottom + gap;
  top = Math.max(box.top + gap, Math.min(top, box.bottom - h - gap));
  pop.style.left = (left - box.left)+'px'; pop.style.top = (top - box.top)+'px';
}
// The popovers that open on a call button (AI notes, Calls 7; recording, Calls 8).
var NOTES_POPS = ['notes', 'notesinfo', 'notesold', 'rec', 'recold'];
function renderModal(){
  var root = q('.cl-modalroot'), h = '';
  if (S.incoming) {
    var inc = S.incoming, v = inc.kind == 'video';
    h = '<div class="cl-backdrop"><div class="cl-modal cl-ringbox" role="alertdialog" aria-modal="true" aria-label="Incoming call from '+esc(inc.name)+'">'
      + '<div class="cl-ava cl-ring" style="'+avStyle(inc.peer)+'" aria-hidden="true"><span>'+esc(initial(inc.name))+'</span></div>'
      + '<div class="cl-ring-who">'+esc(inc.name)+'</div><div class="cl-ring-what">'+ic(v ? 'video' : 'phone')+(v ? 'Video call' : 'Audio call')+(withNames(inc) ? ' with '+esc(withNames(inc)) : '')+'</div>'
      + (!SECURE ? '<div class="cl-why warn" style="margin-top:16px">'+ic('info')+'<span>This page can’t use a camera or microphone. Answer from Calls on the computer itself (localhost).' + secureBtn() + '</span></div>' : '')
      + '<div class="cl-actions"><button class="cl-btn danger" data-act="decline">'+ic('hang')+'Decline</button>'
      + (v && SECURE ? '<button class="cl-btn" data-act="accept-audio" title="Answer without your camera">'+ic('phone')+'Audio only</button>' : '')
      + (SECURE ? '<button class="cl-btn primary" data-act="accept">'+ic(v ? 'video' : 'phone')+'Answer</button>' : '')
      + '</div></div></div>';
    document.title = inc.name+' is calling — Calls';
  }
  else if (S.notesAsk) {
    var na = S.notesAsk, nn = esc(na.name);
    h = '<div class="cl-backdrop"><div class="cl-modal cl-askbox" role="alertdialog" aria-modal="true" aria-label="'+nn+(na.late ? ' is taking AI notes' : ' wants AI notes')+'">'
      + '<div class="cl-dh"><span class="cl-ava" style="'+avStyle(na.peer)+'" aria-hidden="true"><span>'+esc(initial(na.name))+'</span></span><h2>'+(na.late ? nn+' is taking AI notes in this call' : nn+' wants AI notes for this call')+'</h2></div>'
      + '<div class="cl-db"><p class="cl-text">'+nn+'’s device turns what everyone says into text and writes a summary, decisions and next steps.</p>'
      + notesWhere(na.model, nn+'’s device')
      + '<p class="cl-text">You’ll see “Notes on” at the top while it runs, and you can stop it any time.'+(na.late ? ' To join without notes, leave the call.' : '')+'</p>'
      + '<label class="cl-check"><input type="checkbox" data-notes-always>Always allow '+nn+'</label>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="'+(na.late ? 'notesleave' : 'notesdeny')+'">'+(na.late ? 'Leave call' : 'Don’t allow')+'</button><button class="cl-btn primary" data-act="notesallow">Allow</button></div></div></div></div>';
  }
  else if (S.recAsk) {
    var ra = S.recAsk, rn = esc(ra.name);
    h = '<div class="cl-backdrop"><div class="cl-modal cl-askbox" role="alertdialog" aria-modal="true" aria-label="'+rn+(ra.late ? ' is recording this call' : ' wants to record this call')+'">'
      + '<div class="cl-dh"><span class="cl-ava" style="'+avStyle(ra.peer)+'" aria-hidden="true"><span>'+esc(initial(ra.name))+'</span></span><h2>'+(ra.late ? rn+' is recording this call' : rn+' wants to record this call')+'</h2></div>'
      + '<div class="cl-db"><p class="cl-text"><b>'+recModeWords(ra.mode)+'.</b> The recording is saved on '+rn+'’s device only.</p>'
      + '<p class="cl-text">You’ll see a red REC label for as long as it runs. '+(ra.late ? 'To join without being recorded, leave the call.' : 'You can leave the call at any time.')+'</p>'
      + '<label class="cl-check"><input type="checkbox" data-rec-always>Always allow '+rn+'</label>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="'+(ra.late ? 'recleave' : 'recdeny')+'">'+(ra.late ? 'Leave call' : 'Don’t allow')+'</button><button class="cl-btn primary" data-act="recallow">Allow</button></div></div></div></div>';
  }
  else if (S.modal == 'rec') h = popover('Record this call', '<div class="cl-ropts" role="radiogroup" aria-label="What to record">'
      + REC_MODES.map(function(m){ return '<label class="cl-ropt"><input type="radio" name="recmode-'+me.UUID+'" data-recmode value="'+m[0]+'"'+(recModeOK(S.recMode) == m[0] ? ' checked' : '')+'><span><span class="t">'+m[1]+'</span><span class="s">'+m[2]+'</span></span></label>'; }).join('')
      + '</div><p class="cl-text">Saved on this device only, in Calls’ history. Everyone in the call is asked first; it starts when they all allow.</p>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="closemodal">Cancel</button><button class="cl-btn primary" data-act="recask">Ask everyone</button></div>');
  else if (S.modal == 'recold' && S.call) h = popover('Recording isn’t possible in this call', '<p class="cl-text">'+esc((recOld(S.call) || { name: 'Someone' }).name)+'’s Calls is older and can’t show that the call is being recorded. Ask them to update Calls.</p>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="closemodal">Close</button></div>');
  else if (S.modal == 'notes') h = popover('Take notes with AI', '<p class="cl-text">Writes a summary, decisions, next steps and details, with who said what. You read them first, then choose who gets them.</p>'
      + notesWhere(S.notesCap && S.notesCap.model, 'this device')
      + '<p class="cl-text">Everyone in the call is asked first. Notes start when all say yes, and anyone can stop them.</p>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="closemodal">Cancel</button><button class="cl-btn primary" data-act="notesask">Ask everyone</button></div>');
  else if (S.modal == 'notesinfo' && S.call) h = popover(notesByName(S.call)+' is taking notes', notesWhere(S.call.notes.model, esc(notesByName(S.call))+'’s device')
      + '<p class="cl-text">You get the notes only if '+esc(notesByName(S.call))+' sends them to you.</p>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="closemodal">Close</button><button class="cl-btn" data-act="notesstop">'+ic('stop')+'Stop notes</button></div>');
  else if (S.modal == 'notesold' && S.call) h = popover('Notes aren’t possible in this call', '<p class="cl-text">'+esc((notesOld(S.call) || { name: 'Someone' }).name)+'’s Calls is older and can’t show that notes are on. Ask them to update Calls.</p>'
      + '<div class="cl-actions cl-end"><button class="cl-btn" data-act="closemodal">Close</button></div>');
  // S.modal == 'settings': the kit's drawer, below
  else if (S.modal == 'devices') h = popover('Devices', devicesHtml());
  else if (S.modal == 'about') h = popover('About Calls', '<p class="cl-text">Audio and video calls with your Newbound peers. The sound, the video and the chat go straight from one browser to the other, encrypted; no company server is in the middle.</p>'
      + '<p class="cl-text" style="margin-top:8px">Calls ring while Calls is open in a browser tab, or on any Newbound page with call alerts on. Who can call you: the peers you turn on <b>“Can call me”</b> for.</p>');
  else if (S.modal && S.modal.chat) {
    var x = S.modal.chat, b = '<p class="cl-text">'+esc(day(x.start)+' '+clock(x.start))+'</p><div class="cl-msgs">';
    (x.chat || []).forEach(function(m){ b += '<div class="cl-msg'+(m.me ? ' me' : '')+'" style="'+avStyle(m.from)+'">'+(x.grp && !m.me && m.name ? '<div class="cl-msg-w">'+esc(m.name)+'</div>' : '')+'<div class="cl-msg-t">'+esc(m.t)+'</div><div class="cl-msg-m">'+(m.at ? clock(m.at) : '')+'</div></div>'; });
    h = drawer('Call chat', 'Chat with '+esc(x.name), b + '</div>');
  }
  if (!S.incoming && S.call && S.call.phase != 'ended') document.title = 'Call with '+S.call.name+' — Calls';
  else if (!S.incoming && !S.call) document.title = 'Calls';
  root.innerHTML = h;
  if (S.modal == 'settings') settingsDrawer(); else closeSettingsDrawer();
  // The button that opened a drawer or popover shows its pressed look while it's open.
  ['settings', 'about'].forEach(function(k){ var b = hdrBtn(k); if (b) b.setAttribute('aria-expanded', S.modal == k ? 'true' : 'false'); });
  if (S.modal != 'about' && location.hash == '#about') { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} }
  if (S.modal == 'settings' || S.modal == 'devices') fillDevices();
  if (S.modal == 'devices' || S.modal == 'about' || NOTES_POPS.indexOf(S.modal) >= 0) placePop();
  if (S.clearing && S.modal == 'settings') { var ci = q('.cl-confirm input'); if (ci) { ci.value = S.clearing.typed || ''; ci.focus(); } return; }
  if (S.modal == 'settings') return;   // the kit put the keyboard in the drawer; a re-render keeps it where it was
  if (S.notesAsk) { var nb = root.querySelector('.cl-askbox [data-act="notesallow"]'); if (nb) nb.focus(); return; }
  if (S.recAsk) { var rb = root.querySelector('.cl-askbox [data-act="recallow"]'); if (rb) rb.focus(); return; }
  if (S.modal == 'rec') { var ro = root.querySelector('.cl-pop input[data-recmode]:checked'); if (ro) { ro.focus(); return; } }
  var f = root.querySelector('.cl-modal button.primary, .cl-drawer [data-act="closemodal"], .cl-pop [data-act="closemodal"], .cl-modal button');
  if (f) f.focus();
}
function devFields(){
  return '<div class="cl-devs">'
    + '<div class="cl-field"><label class="cl-flabel" for="cl-mic-'+me.UUID+'">Microphone</label><select class="cl-sel" id="cl-mic-'+me.UUID+'" data-dev="mic"></select><div class="cl-meter" aria-hidden="true"><i></i></div></div>'
    + '<div class="cl-field"><label class="cl-flabel" for="cl-cam-'+me.UUID+'">Camera</label><select class="cl-sel" id="cl-cam-'+me.UUID+'" data-dev="cam"></select></div>'
    + '<div class="cl-field cl-spkfield"><label class="cl-flabel" for="cl-spk-'+me.UUID+'">Speaker</label><select class="cl-sel" id="cl-spk-'+me.UUID+'" data-dev="spk"></select></div>'
    + '<div class="cl-field cl-allowdev" hidden><button class="cl-btn" data-act="allowdevices">Show device names</button><div class="cl-text" style="margin-top:8px">The browser asks once before Calls may see your microphone and camera.</div></div>'
    + '</div>';
}
function devicesHtml(){ return devFields(); }
function settingsHtml(){
  var clearing = S.clearing
    ? '<div class="cl-confirm" role="group" aria-label="Clear call history"><label class="cl-flabel" for="cl-clr-'+me.UUID+'">Type clear to confirm</label>'
      + '<input class="cl-input" id="cl-clr-'+me.UUID+'" aria-describedby="cl-clrh-'+me.UUID+'" autocomplete="off" spellcheck="false">'
      + '<p class="cl-text cl-help" id="cl-clrh-'+me.UUID+'">Deletes every call and saved chat on this device, for every peer. Calls with a recording stay until you delete the recording. It can’t be undone.</p>'
      + '<div class="cl-confirm-b"><button class="cl-btn" data-act="clearno">Cancel</button><button class="cl-btn danger" data-act="clearyes" disabled>Clear call history</button></div></div>'
    : '<button class="cl-btn danger" data-act="clear">Clear call history</button>';
  return '<div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">Save call chat with call history</div><div class="cl-opt-sub">Kept on this device only. Off: the chat disappears when the call ends.</div></div><button type="button" class="nb-sw cl-sw" role="switch" aria-checked="'+!!S.settings.save_chat+'" data-act="savechat" aria-label="Save call chat with call history"><i aria-hidden="true"></i></button></div>'
    + '<div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">Ring sound</div><div class="cl-opt-sub">Play a sound for incoming calls.</div></div><button type="button" class="nb-sw cl-sw" role="switch" aria-checked="'+!!S.settings.ring_sound+'" data-act="ringsound" aria-label="Ring sound"><i aria-hidden="true"></i></button></div>'
    + devFields()
    + '<div class="cl-sect"><span class="lbl">Who can call me</span><div class="cl-text">Peers in your <b>Calls</b> group. Change it per peer with “Can call me”, or in <a class="cl-link" href="../security/index.html">Security</a>.</div></div>'
    + '<div class="cl-sect"><span class="lbl" id="cl-alw-'+me.UUID+'">Always allowed</span><div class="cl-always" role="list" aria-labelledby="cl-alw-'+me.UUID+'">'+allowedHtml()+'</div></div>'
    + recordingsHtml()
    + '<div class="cl-sect"><span class="lbl">Call history</span>'+clearing+'</div>';
}
// One line on FFmpeg, which Calls runs after a recording ends when it's here
// (calls.notices). "About FFmpeg" opens the kit's Made by others notice
// (ui.version 11); an older Newbound shows the line without it.
function recordingsHtml(){
  var f = S.ffmpeg; if (!f) return '';
  var dev = esc(f.device);
  var line = f.found
    ? 'Uses FFmpeg, found on this '+dev+'. After a recording ends, it makes the file easy to skip through.'
    : 'FFmpeg isn’t on this '+dev+'. Recordings still play, but some players can’t skip through them. Calls never installs it for you.';
  var about = f.found && UI && typeof UI.madeByOthers == 'function' ? ' <button type="button" class="cl-link" data-act="aboutffmpeg">About FFmpeg</button>' : '';
  return '<div class="cl-sect"><span class="lbl">Recordings</span><div class="cl-text">'+line+about+'</div></div>';
}
// "Always allow <name>" on a recording or AI notes request, one row each, with Remove.
var ALLOW_KINDS = [['rec', 'rec_always', 'Records calls without asking you'], ['notes', 'notes_always', 'Takes AI notes without asking you']];
function allowedHtml(){
  var rows = [];
  ALLOW_KINDS.forEach(function(k){
    (S.settings[k[1]] || []).forEach(function(id){ var p = peerById(id); rows.push({ kind: k[0], id: id, name: p ? p.name : id.slice(0, 8), what: k[2] }); });
  });
  if (!rows.length) return '<div class="cl-text">No one. When someone asks to record a call or take AI notes, “Always allow” on their request adds them here.</div>';
  rows.sort(function(a, b){ return String(a.name).localeCompare(String(b.name)) || a.kind.localeCompare(b.kind); });
  return rows.map(function(r){
    return '<div class="cl-opt cl-alw" role="listitem"><div class="cl-opt-text"><div class="cl-opt-title">'+esc(r.name)+'</div><div class="cl-opt-sub">'+r.what+'</div></div>'
      + '<button class="cl-btn" data-act="unallow" data-kind="'+r.kind+'" data-peer="'+esc(r.id)+'" aria-label="Remove: '+esc(r.name)+' '+r.what.charAt(0).toLowerCase()+r.what.slice(1)+'">Remove</button></div>';
  }).join('');
}
function renderAllowed(){ var el = q('.cl-always'); if (el) el.innerHTML = allowedHtml(); }

// ---- devices: names, choice (per browser), mic level, live switch in a call
var PREVIEW = null;
function fillDevices(){
  if (!SECURE || !navigator.mediaDevices.enumerateDevices) { var d = q('.cl-devs'); if (d) d.innerHTML = '<p class="cl-text">This page can’t use a camera or microphone (it isn’t opened as localhost).</p>'; return; }
  navigator.mediaDevices.enumerateDevices().then(function(list){
    var named = list.some(function(d){ return d.label; });
    var groups = { mic: 'audioinput', cam: 'videoinput', spk: 'audiooutput' };
    Object.keys(groups).forEach(function(k){
      var sel = q('[data-dev="'+k+'"]'); if (!sel) return;
      var items = list.filter(function(d){ return d.kind == groups[k]; });
      var cur = store(k) || '';
      var h = '';
      items.forEach(function(d, i){
        var label = d.label || (k == 'mic' ? 'Microphone ' : k == 'cam' ? 'Camera ' : 'Speaker ')+(i+1);
        h += '<option value="'+esc(d.deviceId)+'"'+(d.deviceId == cur ? ' selected' : '')+'>'+esc(label)+'</option>';
      });
      if (!items.length) h = '<option value="">'+(k == 'cam' ? 'No camera found' : k == 'mic' ? 'No microphone found' : 'Default speaker')+'</option>';
      sel.innerHTML = h;
      sel.disabled = !items.length;
    });
    var spk = q('.cl-spkfield');
    if (spk) spk.hidden = !('setSinkId' in HTMLMediaElement.prototype);
    var ask = q('.cl-allowdev'); if (ask) ask.hidden = named;
    if (named) previewMic();
  });
}
function previewMic(){
  stopPreview();
  var meter = q('.cl-meter i'); if (!meter) return;
  var live = S.call && S.call.stream && S.call.stream.getAudioTracks().length ? S.call.stream : null;
  var go = function(stream, own){
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    var ctx = new AC(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
    an.fftSize = 512; src.connect(an);
    var buf = new Uint8Array(an.fftSize);
    PREVIEW = { ctx: ctx, stream: own ? stream : null, raf: 0 };
    (function tick(){
      if (!PREVIEW || PREVIEW.ctx !== ctx) return;
      an.getByteTimeDomainData(buf);
      var m = 0; for (var i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i] - 128));
      var el = q('.cl-meter i'); if (!el) return stopPreview();
      el.style.width = Math.min(100, Math.round(m / 128 * 180))+'%';
      PREVIEW.raf = requestAnimationFrame(tick);
    })();
  };
  if (live) go(live, false);
  else navigator.mediaDevices.getUserMedia(constraints(false)).then(function(s){ if (S.modal == 'settings' || S.modal == 'devices') go(s, true); else stopStream(s); }).catch(function(){});
}
function stopPreview(){
  if (!PREVIEW) return;
  cancelAnimationFrame(PREVIEW.raf);
  try { PREVIEW.ctx.close(); } catch (e) {}
  stopStream(PREVIEW.stream);
  PREVIEW = null;
}
function switchDevice(kind, id){
  store(kind, id);
  var c = S.call;
  if (kind == 'mic') previewMic();
  if (!c || !c.pc || c.phase == 'ended') return;
  if (kind == 'spk') {
    [q('.cl-remote'), q('.cl-remote-audio')].forEach(function(el){ if (el && el.setSinkId) el.setSinkId(id).catch(function(){}); });
    return;
  }
  var isVideo = kind == 'cam';
  var old = isVideo ? c.stream.getVideoTracks()[0] : c.stream.getAudioTracks()[0];
  if (!old) return;
  navigator.mediaDevices.getUserMedia(isVideo ? { video: { deviceId: { exact: id } } } : { audio: { deviceId: { exact: id } } }).then(function(s){
    if (S.call !== c || c.phase == 'ended') { stopStream(s); return; } // the call ended meanwhile
    var t = isVideo ? s.getVideoTracks()[0] : s.getAudioTracks()[0];
    t.enabled = isVideo ? c.cam : c.mic;
    legList(c).forEach(function(L){ if (L.pc) L.pc.getSenders().forEach(function(snd){ if (snd.track === old) snd.replaceTrack(t); }); });
    c.stream.removeTrack(old); old.stop(); c.stream.addTrack(t);
    if (isVideo) q('.cl-self video').srcObject = c.stream;
    if (!isVideo) previewMic();
  }).catch(function(){});
}

// ---------------------------------------------------------------- ring sound + alerts
var RING = null;   // {tag, note, ctx, timer, lockrel, abort, wake} while this tab rings
function quietFor(id){ return store('mute.'+id) == '1' || store('ignore.'+id) == '1' || store('taken.'+id) == '1'; }
function ringStart(inc){
  ringStop();
  RING = { tag: 'calls-'+inc.id, id: inc.id };
  ringSound();
  ringNotify(inc);
}
// One Newbound tab plays the ringtone (the "calls-ringer" lock, shared with
// the ring banner on other pages), and only a tab whose audio can play:
// browsers keep a page's audio off until it has been clicked. Others queue.
function ringSound(){
  var R = RING;
  if (!R || R.ctx || R.abort || R.wake || !S.settings.ring_sound || quietFor(R.id)) return;
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  var ctx = new AC();
  var live = function(){ return RING === R && S.incoming && S.incoming.id == R.id && S.settings.ring_sound && !quietFor(R.id); };
  var go = function(){
    if (!live()) { try { ctx.close(); } catch (e) {} return; }
    if (ctx.state != 'running') {
      R.wake = function(){ document.removeEventListener('pointerdown', R.wake, true); document.removeEventListener('keydown', R.wake, true); R.wake = null; ctx.resume().then(go, function(){}); };
      document.addEventListener('pointerdown', R.wake, true); document.addEventListener('keydown', R.wake, true);
      return;
    }
    if (!(navigator.locks && navigator.locks.request)) return ringPlay(R, ctx);
    R.abort = new AbortController();
    navigator.locks.request('calls-ringer', { signal: R.abort.signal }, function(){
      if (!live()) { try { ctx.close(); } catch (e) {} return; }
      return new Promise(function(res){ R.lockrel = res; ringPlay(R, ctx); });
    }).catch(function(){ try { ctx.close(); } catch (e) {} }).then(function(){ R.abort = null; });
  };
  ctx.resume().then(go, go);
}
function ringPlay(R, ctx){
  var beep = function(){
    if (RING !== R || R.ctx !== ctx) return;
    // "Ring-ring": two short bursts of a fuller chord (triangle waves, an
    // octave and a fifth over 660 Hz) through a compressor, so it is loud
    // enough to hear across a room without clipping.
    if (!ctx.__ringOut) {
      var comp = ctx.createDynamicsCompressor(), vol = ctx.createGain();
      comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 8;
      vol.gain.value = 0.9; comp.connect(vol); vol.connect(ctx.destination);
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
  R.ctx = ctx; R.timer = setInterval(beep, 2600);
  beep();
}
// The same notification the ring banner shows (one tag per call, so a tab
// showing it again replaces it): Answer / Decline through the service worker
// when there is one. A click on it answers, as everywhere else.
function ringNotify(inc){
  if (!document.hidden || quietFor(inc.id) || !('Notification' in window) || Notification.permission != 'granted') return;
  var title = inc.name+' is calling', opts = {
    body: (inc.kind == 'video' ? 'Video call' : 'Audio call')+' · click to answer', tag: 'calls-'+inc.id, requireInteraction: true, silent: false,
    icon: '../app/asset/calls/calls.svg', data: { id: inc.id, kind: inc.kind, name: inc.name }
  };
  var plain = function(){
    try {
      var n = new Notification(title, opts);
      n.onclick = function(){ window.focus(); n.close(); if (S.incoming && S.incoming.id == inc.id) accept(inc.kind == 'video'); };
      if (RING && RING.id == inc.id) RING.note = n;
    } catch (e) {}
  };
  if (SWREG && SWREG.active && SWREG.showNotification) {
    var o = {}; for (var k in opts) o[k] = opts[k];
    o.actions = [{ action: 'decline', title: 'Decline' }, { action: 'answer', title: 'Answer' }];
    SWREG.showNotification(title, o).catch(plain);
  }
  else plain();
}
function ringSilence(){
  var R = RING; if (!R) return;
  if (R.timer) clearInterval(R.timer);
  try { if (R.ctx) R.ctx.close(); } catch (e) {}
  R.ctx = null; R.timer = null;
  if (R.lockrel) { var r = R.lockrel; R.lockrel = null; r(); }
  if (R.abort) { try { R.abort.abort(); } catch (e) {} R.abort = null; }
  if (R.wake) { document.removeEventListener('pointerdown', R.wake, true); document.removeEventListener('keydown', R.wake, true); R.wake = null; }
}
function ringStop(){
  var R = RING; if (!R) return;
  ringSilence();
  try { if (R.note) R.note.close(); } catch (e) {}
  if (SWREG && SWREG.getNotifications) SWREG.getNotifications({ tag: R.tag }).then(function(ns){ ns.forEach(function(n){ n.close(); }); }).catch(function(){});
  RING = null;
}

// ---- the service worker (notification buttons) and answers handed to us
var SWREG = null, SWURL = new URL('sw.js', location.href).href;
function registerWorker(){
  if (!SECURE || !('serviceWorker' in navigator) || SWREG) return;
  navigator.serviceWorker.register('sw.js', { scope: './' }).catch(function(){});
  navigator.serviceWorker.getRegistration('./').then(function(r){
    if (!r) return;
    var w = r.installing || r.waiting;
    if (r.active || !w) { SWREG = r; return; }
    w.addEventListener('statechange', function(){ if (w.state == 'activated') SWREG = r; });
  }).catch(function(){});
}
// An Answer clicked somewhere else: the ring banner on another Newbound page
// (localStorage), or the notification's service worker (a message to this
// tab, or the Cache when it opened this tab). All three are this origin only,
// so a link from outside can't answer a call, and the server must still say
// the call is ringing for us.
function takeHandoff(h){
  if (!h || !h.id || !(Date.now() - (h.at || 0) < HANDOFF_MS)) return;
  var video = h.kind == 'video';
  if (S.incoming && S.incoming.id == h.id) return accept(video);
  if (S.call && S.call.phase != 'ended') return;
  send_state(h.id, function(r){
    if (!ok(r) || !r.data || r.data.state != 'ringing' || r.data.dir != 'in') return;
    if (S.call && S.call.phase != 'ended') return;
    if (S.call) closeCall(true);
    S.incoming = r.data;
    accept(video);
  });
}
function checkHandoff(){
  var h = null;
  try { h = JSON.parse(store('handoff') || 'null'); } catch (e) {}
  try { localStorage.removeItem('calls.handoff'); } catch (e) {}
  if (!window.caches) return takeHandoff(h);
  caches.open('calls').then(function(c){
    return c.match('handoff').then(function(res){
      if (!res) return takeHandoff(h);
      return c.delete('handoff').then(function(){ return h ? null : res.json(); }).then(function(x){ takeHandoff(h || x); });
    });
  }).catch(function(){ takeHandoff(h); });
}
if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', function(e){
  // Only from Calls' own worker (not one a tunnelled page registered).
  if (!e.source || e.source.scriptURL != SWURL) return;
  if (e.data && e.data.calls_answer) takeHandoff(e.data.calls_answer);
});
// The ring banner on other pages: mute, "stop ringing here", answered there.
window.addEventListener('storage', function(e){
  var inc = S.incoming;
  if (!inc || !e.key) return;
  if (e.key == 'calls.taken.'+inc.id && e.newValue == '1') { hideIncoming(); return; }
  if (e.key == 'calls.mute.'+inc.id || e.key == 'calls.ignore.'+inc.id) {
    if (quietFor(inc.id)) ringSilence(); else ringSound();
    if (store('ignore.'+inc.id) == '1' && RING && RING.note) { try { RING.note.close(); } catch (x) {} }
  }
});

// ---------------------------------------------------------------- events from the server
function onCallEvent(d){
  if (!d || !d.id) return;
  var c = S.call;
  if (c && legById(c, d.id)) { onMyCall(c, d); return; }
  if (d.dir == 'in' && d.state == 'ringing') { showIncoming(d.id); return; }
  if (S.incoming && S.incoming.id == d.id && d.state != 'ringing') hideIncoming(); // answered elsewhere, or ended
  if (d.state == 'ended') { loadPeers(); if (S.sel) loadHistory(); }
}
function subscribe(){
  if (typeof SOCK == 'undefined' || !SOCK || SOCK.readyState != 1) return setTimeout(subscribe, 500);
  subscribe_event('calls', 'CALL', onCallEvent);
  subscribe_event('calls', 'HISTORY', function(){ loadPeers(); if (S.sel) loadHistory(); });
  subscribe_event('peer', 'UPDATE', function(){ loadPeers(); });
}
// Events stop for good if the websocket drops, so the page also polls: its own
// call (this is also how the server knows the page is still there), a ringing
// popup (did the caller give up?), or, when idle, whether anything rings.
function poll(){
  // api.js keeps sending into a websocket that is closing or closed (it only
  // checks that SOCK is set), and those commands never answer. Let it fall
  // back to plain HTTP instead.
  try { if (typeof SOCK != 'undefined' && SOCK && SOCK.readyState > 1) SOCK = null; } catch (e) {}
  var c = S.call;
  if (c && c.id && c.phase != 'ended') {
    // A group call: tell the server who is in it (this keeps the room alive there).
    if (c.room) send_room(c.room, c.host, roomMembers(c), function(){});
    legList(c).forEach(function(L){
      if (!L.id) return;   // a leg set up page to page has nothing on the server
      send_state(L.id, late(function(r){
        if (S.call !== c) return;
        if (ok(r) && r.data) onMyCall(c, r.data);
        else if (r && r.msg == 'That call has ended.') onMyCall(c, { id: L.id, state: 'ended', reason: 'hangup' });
      }));
    });
    return;
  }
  if (c && !c.id && c.phase != 'ended') return; // still placing it
  if (S.incoming) {
    var id = S.incoming.id;
    send_state(id, function(r){
      if (!S.incoming || S.incoming.id != id) return;
      if (!ok(r) || !r.data || r.data.state != 'ringing') hideIncoming();
    });
    return;
  }
  send_active(function(r){
    if (!ok(r) || !Array.isArray(r.data)) return;
    r.data.forEach(function(d){ onCallEvent(d); });
  });
}
function busyNow(){ return !!(S.incoming || (S.call && S.call.phase != 'ended')); }

// ---------------------------------------------------------------- input
function onPageClick(e){
  // A click outside an open popover closes it (and still does what it was for).
  if ((S.modal == 'about' || S.modal == 'devices' || NOTES_POPS.indexOf(S.modal) >= 0) && !e.target.closest('.cl-pop') && !e.target.closest('.nb-hdr-gear,.nb-hdr a[aria-label="Help"],[data-act="settings"],[data-act="about"],[data-act="more"],[data-act="notes"],[data-act="notesinfo"],[data-act="rec"]')) { S.modal = null; stopPreview(); renderModal(); if (S.call) renderControls(); }
  var t = e.target.closest('[data-sel],[data-call],[data-act],[data-chat]');
  if (!t || !inPage(t)) return;
  var d = t.dataset;
  if (d.act == 'closemodal' && t.classList.contains('cl-backdrop') && e.target !== t) return; // a click inside the popup
  if (d.sel) select(d.sel);
  else if (d.call) startCall(S.sel, d.call);
  else if (d.chat != null) { var x = S.hist[+d.chat]; if (x) { var from = {}; (x.chat || []).forEach(function(m){ if (!m.me && m.from) from[m.from] = 1; });
    // A group call's chat names who said what (a short one may have no room on its row).
    S.modal = { chat: { name: nameOf(x.peer), start: x.start, chat: x.chat, grp: !!x.room || Object.keys(from).length > 1 } }; renderModal(); } }
  else switch (d.act) {
    case 'back': S.sel = null; renderList(); renderMain(); break;
    case 'recheck': checkPeer(S.sel); break;
    case 'secure': if (window.NBSecure) NBSecure.offer({ force: true }); break;
    case 'settings': toggleSettings(t); break;
    case 'about': toggleAbout(t); break;
    // the notice takes the settings drawer's place; the keyboard goes back to ⚙ (as the kit's This app row does)
    case 'aboutffmpeg': if (UI && UI.madeByOthers) UI.madeByOthers({ app: 'calls', name: 'Calls', from: hdrBtn('settings') || t }); break;
    case 'closemodal': S.modal = null; S.clearing = null; stopPreview(); renderModal(); break;
    case 'allow':
      var p = peerById(S.sel); if (!p || p.admin) break;
      var want = !p.allow; p.allow = want; renderMain();
      send_set_allow(p.id, want, function(r){ if (!ok(r)) p.allow = !want; else p.allow = r.data.allow; renderMain(); });
      break;
    case 'unallow':
      // Removed here at once; the reply is the truth. Focus goes to the next Remove, or the list.
      var ak = ALLOW_KINDS.filter(function(k){ return k[0] == d.kind; })[0]; if (!ak || !d.peer) break;
      var host = SETDR ? SETDR.el : ME;
      var btns = [].slice.call(host.querySelectorAll('[data-act="unallow"]')), at = btns.indexOf(t);
      S.settings[ak[1]] = (S.settings[ak[1]] || []).filter(function(x){ return x != d.peer; });
      renderAllowed();
      var left = host.querySelectorAll('[data-act="unallow"]'), nx = left[Math.min(at, left.length - 1)];
      if (nx) nx.focus(); else { var cl = q('.cl-setb [data-act="clear"]'); if (cl) cl.focus(); }
      (ak[0] == 'notes' ? send_notes_always : send_rec_always)(d.peer, false, function(r){ if (ok(r) && r.data) S.settings = r.data; else loadSettings(); renderAllowed(); });
      break;
    case 'savechat': set('save_chat'); break;
    case 'ringsound': set('ring_sound'); break;
    case 'allowdevices':
      navigator.mediaDevices.getUserMedia({ audio: true, video: true }).catch(function(){ return navigator.mediaDevices.getUserMedia({ audio: true }); })
        .then(function(s){ stopStream(s); fillDevices(); }).catch(function(){});
      break;
    case 'clear': S.clearing = { typed: '' }; renderModal(); break;
    case 'clearno': S.clearing = null; renderModal(); var cb = q('[data-act="clear"]'); if (cb) cb.focus(); break;
    case 'clearyes':
      if (!S.clearing || S.clearing.typed.trim().toLowerCase() != 'clear') break;
      send_clear_history(function(){ S.clearing = null; renderModal(); loadPeers(); if (S.sel) loadHistory(); }); break;
    case 'alerts': if ('Notification' in window) Notification.requestPermission().then(function(p){ if (p == 'granted') registerWorker(); renderFoot(); }); break;
    case 'mic': if (S.call && S.call.stream) { S.call.mic = !S.call.mic; S.call.stream.getAudioTracks().forEach(function(t){ t.enabled = S.call.mic; }); sendState(S.call); renderControls(); } break;
    case 'cam': if (S.call && S.call.stream) { S.call.cam = !S.call.cam; S.call.stream.getVideoTracks().forEach(function(t){ t.enabled = S.call.cam; }); sendState(S.call); renderCall(); } break;
    case 'chat': if (S.call) { S.call.sheet = false; renderSheet(); if (!S.call.chatOpen && S.call.peopleOpen) { S.call.peopleOpen = false; renderPeople(); } if (!S.call.chatOpen && S.call.notesOpen) { S.call.notesOpen = false; renderNotes(); } S.call.chatOpen = !S.call.chatOpen; S.call.unread = 0; S.call.focusChat = S.call.chatOpen; renderControls(); renderChat(); } break;
    case 'share': if (S.call) { if (S.call.sheet) { S.call.sheet = false; renderSheet(); } if (S.call.share == 'me') shareStop(S.call); else shareStart(S.call); } break;
    case 'people': if (S.call) { S.call.sheet = false; S.call.peopleOpen = !S.call.peopleOpen; if (S.call.peopleOpen) { S.call.chatOpen = false; S.call.notesOpen = false; checkForPeople(S.call); } renderCall(); } break;
    case 'more': if (S.call) { S.call.sheet = !S.call.sheet; renderControls(); renderSheet(); } break;
    case 'cancel-add':
      var cx = S.call, LX = cx && d.peer && cx.legs[d.peer];
      if (LX && LX.invitee && !LX.answered) { if (LX.id) send_hangup(LX.id, 'cancelled', function(){}); closeLeg(cx, LX); }
      break;
    case 'add': if (S.call && d.peer) addPerson(S.call, d.peer); break;
    case 'notes':
      if (!S.call) break;
      var nc = S.call; if (nc.sheet) { nc.sheet = false; renderSheet(); }
      if (notesMine(nc) && notesRunning(nc)) { nc.notesOpen = !nc.notesOpen; if (nc.notesOpen) { nc.chatOpen = false; nc.peopleOpen = false; } renderCall(); break; }
      if (nc.notes.st != 'off') break;
      if (notesOld(nc)) { S.modal = S.modal == 'notesold' ? null : 'notesold'; }
      else S.modal = S.modal == 'notes' ? null : 'notes';
      S.modalFrom = q('.cl-ctl [data-act="notes"]') || q('.cl-ctl [data-act="more"]'); renderModal(); renderControls(); break;
    case 'notesask': S.modal = null; renderModal(); if (S.call) notesAsk(S.call); break;
    case 'rec':
      if (!S.call) break;
      var rc = S.call; if (rc.sheet) { rc.sheet = false; renderSheet(); }
      if (recMine(rc) && recOn(rc)) { recStop(rc); break; }
      if (rc.rec.st != 'off') break;
      if (recOld(rc)) S.modal = S.modal == 'recold' ? null : 'recold';
      else S.modal = S.modal == 'rec' ? null : 'rec';
      S.modalFrom = q('.cl-ctl [data-act="rec"]') || q('.cl-ctl [data-act="more"]'); renderModal(); renderControls(); break;
    case 'recask': S.modal = null; renderModal(); if (S.call) recAsk(S.call); break;
    case 'recstop': if (S.call && recMine(S.call) && recOn(S.call)) recStop(S.call); break;
    case 'recallow': recAnswer(true); break;
    case 'recdeny': case 'recleave': recAnswer(false); break;
    case 'recdel': S.recDel = d.file; renderMain(); var dy = q('[data-act="recdelyes"]'); if (dy) dy.focus(); break;
    case 'recdelno': var back = S.recDel; S.recDel = null; renderMain(); var db = back && Array.from(ME.querySelectorAll('[data-act="recdel"]')).filter(function(b){ return b.dataset.file == back; })[0]; if (db) db.focus(); break;
    case 'recdelyes': send_rec_delete(d.file, function(){ S.recDel = null; loadHistory(); }); break;
    case 'notespanel': if (S.call && notesMine(S.call)) { S.call.notesOpen = !S.call.notesOpen; if (S.call.notesOpen) { S.call.chatOpen = false; S.call.peopleOpen = false; } renderCall(); } break;
    case 'notesinfo': if (S.call) { S.modal = S.modal == 'notesinfo' ? null : 'notesinfo'; S.modalFrom = t; renderModal(); } break;
    case 'notespause': if (S.call) notesPause(S.call); break;
    case 'notesstop': if (S.call) notesStop(S.call); break;
    case 'notesallow': notesAnswer(true); break;
    case 'notesdeny': case 'notesleave': notesAnswer(false); break;
    case 'hangup': hangup(); break;
    case 'closecall': closeCall(); break;
    case 'again': callAgain(); break;
    case 'decline': decline(); break;
    case 'accept': accept(true); break;
    case 'accept-audio': accept(false); break;
  }
}
$(ME).on('click', onPageClick);
// ⚙ (the header's, or Devices in a call): in a call, Devices opens just the
// devices as a popover; otherwise the Settings drawer. Its button again closes it.
function toggleSettings(t){
  if (S.call && S.call.sheet) { S.call.sheet = false; renderControls(); renderSheet(); }
  var want = S.call && S.call.phase != 'ended' ? 'devices' : 'settings';
  stopPreview(); S.clearing = null;
  if (S.modal == want) { S.modal = null; renderModal(); return; }
  S.modal = want; S.modalFrom = want == 'devices' ? (q('.cl-ctl [data-act="settings"]') || q('.cl-ctl [data-act="more"]')) : t;
  if (want == 'settings') loadSettings();
  renderModal();
}
// ? opens About Calls (#about), until the guide ships inside Newbound.
function toggleAbout(t, open){
  S.clearing = null; stopPreview();
  S.modal = (open == null ? S.modal != 'about' : open) ? 'about' : (S.modal == 'about' ? null : S.modal);
  S.modalFrom = t || hdrBtn('about');
  renderModal();
}
function set(key){
  var v = !S.settings[key]; S.settings[key] = v; renderModal();
  send_set_setting(key, v, function(r){ if (ok(r) && r.data) S.settings = r.data; renderModal(); if (S.call) renderChat(); });
}
function onDevChange(){ switchDevice(this.dataset.dev, this.value); }
$(ME).on('change', 'select[data-dev]', onDevChange);
// A request box (recording, AI notes) is modal: Tab and Shift+Tab stay inside it until it's answered.
$(ME).on('keydown', '.cl-askbox', function(e){
  if (e.key != 'Tab') return;
  var f = Array.from(this.querySelectorAll('button, input')).filter(function(x){ return !x.disabled; });
  var i = f.indexOf(document.activeElement);
  if (f.length && (e.shiftKey ? i <= 0 : i == f.length - 1)) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
});
// The Record popover's choice (audio + video, audio only, video only) is kept for next time.
$(ME).on('change', 'input[data-recmode]', function(){ S.recMode = recModeOK(this.value); store('rec_mode', S.recMode); });
// Clear call history: the button wakes up once the field says "clear".
function onClearInput(){
  if (!S.clearing) return;
  S.clearing.typed = this.value;
  var b = q('[data-act="clearyes"]'); if (b) b.disabled = this.value.trim().toLowerCase() != 'clear';
}
function onClearKey(e){ if (e.key == 'Enter') { var b = q('[data-act="clearyes"]'); if (b && !b.disabled) b.click(); } }
$(ME).on('input', '.cl-confirm input', onClearInput);
$(ME).on('keydown', '.cl-confirm input', onClearKey);
window.addEventListener('resize', function(){ if (S.modal == 'devices' || S.modal == 'about' || NOTES_POPS.indexOf(S.modal) >= 0) placePop(); });
$(ME).on('submit', 'form[data-form="chat"]', function(e){
  e.preventDefault();
  var c = S.call, inp = q('.cl-chatin'); if (!c || !inp) return;
  var t = inp.value.trim(); if (!t) return;
  var open = legList(c).filter(function(L){ return L.dc && L.dc.readyState == 'open'; });
  if (!open.length) { inp.placeholder = 'Not connected yet'; return; }
  var m = { me: true, t: t.slice(0, 4000), at: Date.now() };
  m.id = TAB + '-' + (c.msgs.length + 1);
  open.forEach(function(L){ try { L.dc.send(JSON.stringify({ t: m.t, id: m.id })); } catch (e) {} });
  c.msgs.push(m); inp.value = '';
  renderChat(); q('.cl-chatin').focus();
});
$(ME).on('keydown', function(e){
  if (e.key == 'Enter' && e.target.matches && e.target.matches('.cl-row')) { e.preventDefault(); e.target.click(); }
  if (e.key == 'Escape' && S.modal) {
    var from = S.modal == 'settings' || S.modal == 'about' ? hdrBtn(S.modal) : null;
    var recPop = S.call && (S.modal == 'rec' || S.modal == 'recold');
    S.modal = null; S.clearing = null; stopPreview(); renderModal();
    if (recPop) { renderControls(); from = q('.cl-ctl [data-act="rec"]') || q('.cl-ctl [data-act="more"]'); }
    if (from) from.focus();
  }
  else if (e.key == 'Escape' && S.recDel) { var no = q('[data-act="recdelno"]'); if (no) no.click(); }
  else if (e.key == 'Escape' && S.call && S.call.phase != 'ended') {
    // Esc closes what's open over the call (More, then People, then Chat), and the keyboard goes back to its button.
    var c = S.call, back = null;
    if (c.sheet) { c.sheet = false; renderControls(); renderSheet(); back = '[data-act="more"]'; }
    else if (c.peopleOpen) { c.peopleOpen = false; renderCall(); back = '.cl-ctl [data-act="people"]'; }
    else if (c.chatOpen) { c.chatOpen = false; renderControls(); renderChat(); back = '.cl-ctl [data-act="chat"]'; }
    else if (c.notesOpen) { c.notesOpen = false; renderCall(); back = '.cl-ctl [data-act="notes"]'; }
    var b = back && (q(back) || q('[data-act="more"]')); if (b) b.focus();
  }
});
// Closing the tab mid-call ends the call for the other side too.
window.addEventListener('pagehide', function(){
  var c = S.call;
  if (c && c.id && c.phase != 'ended' && navigator.sendBeacon) {
    if (c.room) { legList(c).forEach(function(L){ ctlSend(L, { t: 'room', room: c.room, left: true }); }); navigator.sendBeacon('../calls/leave', new URLSearchParams({ room: c.room, reason: 'hangup' })); }
    else navigator.sendBeacon('../calls/hangup', new URLSearchParams({ id: c.id, reason: c.phase == 'calling' ? 'cancelled' : 'hangup' }));
  }
});

// A link from the Peers dashboard tile: #call=<peer>&kind=audio|video
function deepLink(){
  var m = location.hash.match(/call=([0-9a-fA-F-]{36})(?:&kind=(audio|video))?/);
  if (!m) return;
  try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
  select(m[1]);
  // Only a Newbound page of this device (the Peers dashboard tile) may start
  // the call by itself; a link from anywhere else just opens the peer.
  var trusted = false;
  try { trusted = !!(window.opener && window.opener.location.origin == location.origin); } catch (e) {}
  if (!trusted) return;
  var tries = 0;
  (function wait(){
    var chk = S.check[m[1]];
    if (chk && chk.state == 'ok') return startCall(m[1], m[2] || 'video');
    if (chk && chk.state != 'checking') return;
    if (++tries < 50) setTimeout(wait, 100);
  })();
}

// For tests and debugging: the page state on the control's element.
ME.CALLS = S;

// The page is on the kit (app.ui, app:header): it starts once app.ui is in,
// and on an older Newbound, whose app.ui lacks the kit, it says so instead.
// The page's own styles stay, and Peers (where Newbound is updated) and All
// apps are one click away.
function tooOld(){
  if (q('.cl-old')) return;
  q('.cl').hidden = true;
  var d = document.createElement('div');
  d.className = 'cl-old';
  d.setAttribute('role', 'alert');
  d.innerHTML = '<h1>Calls</h1><p>This app needs a newer Newbound on this device. Update Newbound in Peers.</p>'
    + '<p><a href="../peer/index.html">Open Peers</a> · <a href="../app/index.html">All apps</a></p>';
  ME.appendChild(d);
}
// A Newbound so old that its app.ui never calls uiReady: say so after 8 s
// rather than leave the page empty (and start anyway if it comes later).
me.ready = function(){ setTimeout(function(){ if (!UI) tooOld(); }, 8000); };
// app.ui calls this once the header is in and its alerts ask is decided
// (kit v5), so the page draws under the finished header and nothing jumps.
// Calls needs kit v5: the spot under the header, among others.
me.uiReady = function(ui){
  if (UI) return;
  UI = ui;
  if (!(ui.version >= 5)) { tooOld(); return; }
  start(ui);
};
function start(ui){
  var old = q('.cl-old'); if (old) old.remove();
  q('.cl').hidden = false;
  // the header: ⚙, ? (#about), and "Calls" in the path, the way back to the list
  ME.addEventListener('nb-header-settings', function(){ toggleSettings(hdrBtn('settings')); });
  ME.addEventListener('nb-header-title', function(){ if (S.sel) { S.sel = null; renderList(); renderMain(); } });
  ME.addEventListener('click', function(e){
    var h = e.target.closest && e.target.closest('.nb-hdr a[aria-label="Help"]');
    if (!h) return;
    e.preventDefault();
    toggleAbout(h);
  });
  ui.route(function(a){ if (a.about && S.modal != 'about') toggleAbout(hdrBtn('about'), true); });
  // after the connection bar's "Back online." (app:header) the page loads what it missed
  document.addEventListener('nb-refresh', function(){ if (!busyNow()) loadPeers(); });
  ui.phone.addEventListener('change', function(){ if (S.modal) renderModal(); });
  renderFoot();
  // ⌂ mounts NBSecure alongside this page: once it's there, offer the secure
  // address (it stays away after “Not now”) and show the buttons.
  if (!SECURE) (function wait(n){ if (window.NBSecure) { NBSecure.offer(); renderFoot(); renderMain(); } else if (n > 0) setTimeout(function(){ wait(n - 1); }, 300); })(20);
  renderMain();
  loadSettings();
  notesProbe();
  send_about(function(r){ if (ok(r) && r.data && r.data.name) S.myName = r.data.name; });
  if ('Notification' in window && Notification.permission == 'granted') registerWorker();
  loadPeers(function(){ deepLink(); checkHandoff(); poll(); });
  // This device's own id: group calls name everyone by id.
  fetch('../app/deviceid', { credentials: 'same-origin' }).then(function(r){ return r.json(); })
    .then(function(j){ if (j && PEER_ID.test(j.msg || '')) { S.me = j.msg; if (S.call) renderCall(); } }).catch(function(){});
  subscribe();
  setInterval(function(){ if (!busyNow()) loadPeers(); }, 20000);
  setInterval(function(){ if (busyNow()) poll(); }, 3000);
  setInterval(function(){ if (!busyNow()) poll(); }, 5000);
};
