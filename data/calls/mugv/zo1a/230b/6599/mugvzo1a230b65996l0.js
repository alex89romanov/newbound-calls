var me = this;
var ME = $('#'+me.UUID)[0];

// ---------------------------------------------------------------- state
// The server keeps calls and history; this page keeps the media. One call
// at a time per device; this tab's id tells its own calls from another tab's.
var TAB = 't' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
var SECURE = !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection);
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
var HI_WAIT_MS = 3000;     // an Answer clicked on another Newbound page (calls.ring) waits this long for us
// The ring banner on other pages opens this tab by name, so a Calls tab it
// opened before is reused rather than a new one each time. Only a top-level
// tab (not Development's preview frame), and only while Calls is in it.
try { if (window.top === window && !window.name) { window.name = 'nb-calls'; window.addEventListener('pagehide', function(){ if (window.name == 'nb-calls') window.name = ''; }); } } catch (e) {}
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
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10h.01"/>',
  in: '<path d="M17 7 7 17m0-8v8h8"/>',
  out: '<path d="M7 17 17 7m-8 0h8v8"/>',
  send: '<path d="M4 12 20 4l-4 16-4-7Z"/>',
  present: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M12 13V7.5M9 10l3-3 3 3"/>',
  stopshare: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4M9.5 7.5l5 5m0-5-5 5"/>'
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
function q(sel){ return ME.querySelector(sel); }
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
    S.check[p] = { state: ok(r) && r.data ? r.data.state : 'error', detail: ok(r) && r.data ? r.data.detail : (r && r.msg), at: Date.now() };
    if (S.sel == p) renderMain();
  });
}
function loadSettings(){ send_settings(function(r){ if (ok(r) && r.data) S.settings = r.data; }); }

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
    h += '<div class="cl-row'+(S.sel == p.id ? ' on' : '')+'" role="listitem button" tabindex="0" data-sel="'+esc(p.id)+'" aria-label="'+esc(p.name)+(p.connected ? ', online' : ', offline')+(p.missed ? ', '+p.missed+' missed' : '')+'">'
      + '<span class="cl-dot'+(p.connected ? ' on' : '')+'"></span>'
      + '<span class="cl-row-name">'+esc(p.name)+'</span>'
      + '<span class="cl-row-time">'+(l ? esc(stamp(l.start)) : '')+'</span>'
      + (l ? '<span class="cl-row-last'+(l.result == 'missed' ? ' missed' : '')+'">'+ic(l.dir == 'out' ? 'out' : 'in')+'<span>'+esc(histLine(l))+'</span></span>'
           : '<span class="cl-row-last none"><span>No calls yet</span></span>')
      + (p.missed ? '<span class="cl-badge" title="Missed calls">'+p.missed+'</span>' : '<span></span>')
      + '</div>';
  });
  list.innerHTML = h;
  renderFoot();
}

function renderFoot(){
  var f = q('.cl-foot'), h = '';
  if (!SECURE) h = 'This page can’t use a camera or microphone. Open Calls on this computer as <b>localhost</b> to call.';
  else {
    h = 'Calls ring while Calls is open in a browser tab.';
    if ('Notification' in window && Notification.permission == 'default') h += '<br><button class="cl-btn small" data-act="alerts">Turn on call alerts</button>';
  }
  f.innerHTML = h;
}

// ---------------------------------------------------------------- a peer
function stateText(p, chk){
  if (!p.connected) return 'Offline';
  if (!chk || chk.state == 'checking') return 'Online';
  return { ok: 'Online', busy: 'Online · on another call', offline: 'Offline', not_allowed: 'Online · hasn’t allowed calls from you', not_installed: 'Online · no Calls app', error: 'Online' }[chk.state] || 'Online';
}

function renderMain(){
  var main = q('.cl-main');
  var p = S.sel ? peerById(S.sel) : null;
  ME.querySelector('.cl').classList.toggle('open', !!p);
  if (!p) { main.innerHTML = '<div class="cl-blank">'+(S.peers.length ? 'Pick a peer to call.' : '')+'</div>'; return; }
  var chk = S.check[p.id];
  var st = chk ? chk.state : 'checking';
  var can = SECURE && p.connected && (st == 'ok');
  var h = '<header class="cl-bar"><button class="cl-back" data-act="back" title="Back to the list" aria-label="Back to the list">&#8249;</button>'
    + '<span class="cl-dot'+(p.connected ? ' on' : '')+'"></span><span class="cl-name">'+esc(p.name)+'</span><span class="cl-state">'+esc(stateText(p, chk))+'</span></header>';
  h += '<div class="cl-body"><div class="cl-card"><div class="cl-who"><div class="cl-ava" aria-hidden="true">'+esc(initial(p.name))+'</div>'
    + '<div class="cl-who-name">'+esc(p.name)+'</div>'
    + '<div class="cl-who-state"><span class="cl-dot'+(p.connected ? ' on' : '')+'"></span>'+(p.connected ? 'Online' : 'Offline')+'</div>'
    + '<div class="cl-actions">'
    + '<button class="cl-btn" data-call="audio"'+(can ? '' : ' disabled')+'>'+ic('phone')+'Audio call</button>'
    + '<button class="cl-btn primary" data-call="video"'+(can ? '' : ' disabled')+'>'+ic('video')+'Video call</button></div>';
  var why = '', warn = false;
  if (!SECURE) { why = 'This page can’t use a camera or microphone, because it isn’t opened as <b>localhost</b> on this computer (or over HTTPS). Open Calls on the computer you’re calling from.'; warn = true; }
  else if (!p.connected || st == 'offline') why = esc(p.name)+' is offline. You can call when their device is back online.';
  else if (st == 'checking') why = '';
  else if (st == 'not_allowed') why = esc(p.name)+' hasn’t allowed calls from you yet. They can turn on <b>“Can call me”</b> for you in their Calls app.';
  else if (st == 'not_installed') why = esc(p.name)+' doesn’t have Calls yet. Calls needs to be installed on both devices.';
  else if (st == 'busy') why = esc(p.name)+' is on another call right now.';
  else if (st == 'error') why = 'Couldn’t reach '+esc(p.name)+'’s Calls: '+esc(chk.detail || 'unknown error')+' <button class="cl-btn small" data-act="recheck">Try again</button>';
  if (why) h += '<div class="cl-why'+(warn ? ' warn' : '')+'">'+ic('info')+'<span>'+why+'</span></div>';
  h += '</div>';
  // the "Can call me" switch = this device's Calls group
  var sub = p.admin ? esc(p.name)+' is an admin on this device, so they can always call. Change that in <a class="cl-link" href="../security/index.html">Security</a>.'
                    : 'Adds '+esc(p.name)+' to the Calls group in Security. Turn off to block their calls.';
  h += '<div class="cl-sect"><span class="lbl">Permission</span><div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">'+esc(p.name)+' can call me</div>'
    + '<div class="cl-opt-sub">'+sub+'</div></div>'
    + '<button class="cl-sw" role="switch" aria-checked="'+(!!p.allow)+'" data-act="allow"'+(p.admin ? ' disabled' : '')+' aria-label="'+esc(p.name)+' can call me"></button></div></div>';
  h += '<div class="cl-sect"><span class="lbl">Calls with '+esc(p.name)+'</span><div class="cl-hist">';
  if (!S.hist.length) h += '<div class="cl-hnone">No calls yet.</div>';
  S.hist.forEach(function(x, i){
    h += '<div class="cl-h'+(x.result == 'missed' ? ' missed' : '')+'">'+ic(x.dir == 'out' ? 'out' : 'in')
      + '<span class="cl-h-what">'+esc(histLine(x))+'</span><span class="cl-h-when">'+esc(day(x.start)+' '+clock(x.start))+'</span>'
      + (x.chat && x.chat.length ? '<button class="cl-h-chat" data-chat="'+i+'">View chat ('+x.chat.length+')</button>' : '')
      + '</div>';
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
  return { id: o.id || null, peer: o.peer, name: o.name || nameOf(o.peer), kind: o.kind, dir: o.dir, phase: o.phase,
           mic: true, cam: o.kind == 'video', chatOpen: false, msgs: [], unread: 0, start: 0, sigSeen: 0,
           timers: {}, pc: null, dc: null, stream: null, remote: null, reason: '', detail: '', quality: 3,
           ctl: null, peerV: null, polite: o.dir == 'in', makingOffer: false, negPending: false,
           // share screen: share = null | 'me' | 'them'; camSid = the other side's camera stream id;
           // extra = their other streams by id (a screen); rshare = their last {on, stream} message
           share: null, screen: null, screenTx: null, screenSid: '', camSid: '', extra: {}, rshare: null, note: '' };
}
function clearTimers(c){ for (var k in c.timers) { clearTimeout(c.timers[k]); clearInterval(c.timers[k]); } c.timers = {}; }

function makePC(c){
  var pc = new RTCPeerConnection({ iceServers: [] }); // Phases 1-2: no outside servers
  c.pc = pc;
  c.dc = pc.createDataChannel('chat', { negotiated: true, id: 0 });
  c.dc.onopen = function(){ sendState(c); };
  c.dc.onmessage = function(e){
    var m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m && m.state && typeof m.state == 'object') {
      c.remoteCam = m.state.cam !== false; c.remoteMic = m.state.mic !== false;
      if (S.call === c) renderCall();
      return;
    }
    if (!m || typeof m.t != 'string' || !m.t) return;
    c.msgs.push({ me: false, t: m.t.slice(0, 4000), at: Date.now() });
    if (!c.chatOpen) c.unread++;
    if (S.call === c) { renderChat(); renderControls(); }
  };
  pc.ontrack = function(e){
    // Their first stream is their camera (and mic); a later, different stream is a screen.
    var s = e.streams && e.streams[0];
    if (s && !c.camSid) c.camSid = s.id;
    if (s && s.id != c.camSid) {
      c.extra[s.id] = s;
      e.track.onunmute = e.track.onmute = e.track.onended = function(){ if (S.call === c) renderCall(); };
      if (S.call === c) renderCall();
      return;
    }
    if (!c.remote) c.remote = new MediaStream();
    if (c.remote.getTracks().indexOf(e.track) < 0) c.remote.addTrack(e.track);
    // A video track starts muted and unmutes when frames arrive; the other
    // side turning its camera off mutes it again. Redraw on both.
    e.track.onunmute = e.track.onmute = e.track.onended = function(){ if (S.call === c) renderCall(); };
    attachRemote(c);
  };
  pc.oniceconnectionstatechange = function(){ onIce(c); };
  // Tests set calls.no_ctl to play an older Calls, which has no ctl channel.
  if (store('no_ctl') != '1') {
    c.ctl = pc.createDataChannel('ctl', { negotiated: true, id: 1 });
    c.ctl.onopen = function(){
      ctlSend(c, { t: 'hi', v: CALLS_V });
      c.timers.hi = setTimeout(function(){ if (c.peerV == null) { c.peerV = 0; if (S.call === c) renderCall(); } }, HI_WAIT_MS);
    };
    c.ctl.onmessage = function(e){ onCtl(c, e.data); };
  }
  pc.onnegotiationneeded = function(){ if (c.start) negotiate(c); };
  return pc;
}

// ---- the control channel (Calls 6)
function ctlSend(c, m){
  if (!c.ctl || c.ctl.readyState != 'open') return false;
  try { c.ctl.send(JSON.stringify(m)); return true; } catch (e) { return false; }
}
// The newer features need Calls 6 on both sides.
function newOK(c){ return !!c && c.peerV >= CALLS_V; }
// ctl travels over the call's own media path: use it only while that path is up.
// A dropped call restarts through the signal door instead (restartIce).
function ctlReady(c){
  var s = c.pc && c.pc.iceConnectionState;
  return newOK(c) && !!c.ctl && c.ctl.readyState == 'open' && (s == 'connected' || s == 'completed');
}
function onCtl(c, data){
  if (S.call !== c) return;
  var m; try { m = JSON.parse(data); } catch (x) { return; }
  if (!m || typeof m.t != 'string') return;
  if (m.t == 'hi') {
    var v = Math.floor(+m.v) || 0;
    clearTimeout(c.timers.hi); delete c.timers.hi;
    if (c.peerV !== v) { c.peerV = v; renderCall(); }
    if (c.negPending) negotiate(c);
    return;
  }
  if (m.t == 'sdp' && m.d && (m.d.type == 'offer' || m.d.type == 'answer') && typeof m.d.sdp == 'string') onCtlSdp(c, m.d);
  if (m.t == 'share') onShareMsg(c, !!m.on, typeof m.stream == 'string' ? m.stream.slice(0, 100) : '');
}

// ---- share screen (Calls 6): one sharer at a time
function canShare(){ return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia); }
function theirScreen(c){
  if (!c || !c.rshare || !c.rshare.on) return null;
  var s = c.extra[c.rshare.stream];
  return s && s.getVideoTracks().length ? s : null;
}
function showNote(c, text){
  c.note = text; clearTimeout(c.timers.note);
  c.timers.note = setTimeout(function(){ c.note = ''; if (S.call === c) renderCall(); }, 6000);
  if (S.call === c) renderCall();
}
// Called straight from the click: Safari only opens its picker from the user's own click.
function shareStart(c){
  if (!c || c.phase != 'live' || c.share || !canShare()) return;
  if (!newOK(c)) { showNote(c, c.name+'’s Calls is older. Ask them to update to share your screen.'); return; }
  var p;
  try { p = navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }); } catch (e) { p = Promise.reject(e); }
  p.then(function(s){
    var t = s.getVideoTracks()[0];
    if (S.call !== c || c.phase == 'ended' || !t) { stopStream(s); return; }
    if (c.share == 'them') { stopStream(s); showNote(c, c.name+' is already sharing.'); return; }
    try { t.contentHint = 'detail'; } catch (e) {}
    c.screen = s; c.share = 'me';
    t.onended = function(){ shareStop(c); };   // the browser's own "Stop sharing" bar
    if (!c.screenTx) {
      // The first share adds one sending slot; later shares reuse it (no new SDP lines).
      c.screenSid = s.id;
      c.screenTx = c.pc.addTransceiver(t, { direction: 'sendonly', streams: [s] });
    } else {
      c.screenTx.sender.replaceTrack(t).catch(function(){});
    }
    ctlSend(c, { t: 'share', on: true, stream: c.screenSid });
    renderCall();
  }).catch(function(e){
    if (S.call !== c) return;
    var msg = String((e && e.message) || '');
    // Cancelling the picker is a choice, not an error: say nothing.
    if (e && e.name == 'NotAllowedError' && /system/i.test(msg)) showNote(c, 'Your computer blocks screen sharing for this browser. On a Mac: System Settings → Privacy & Security → Screen Recording, then restart the browser.');
    else if (!(e && (e.name == 'NotAllowedError' || e.name == 'AbortError'))) showNote(c, 'Couldn’t share your screen.');
  });
}
function shareStop(c){
  if (!c || c.share != 'me') return;
  c.share = null;
  if (c.screenTx) c.screenTx.sender.replaceTrack(null).catch(function(){});
  stopStream(c.screen); c.screen = null;
  ctlSend(c, { t: 'share', on: false, stream: c.screenSid });
  if (S.call === c) renderCall();
}
function onShareMsg(c, on, stream){
  c.rshare = { on: on, stream: stream };
  if (on && c.share == 'me') {
    // Both started at once: the side that answered the call gives way.
    if (c.polite) { shareStop(c); showNote(c, c.name+' is already sharing.'); }
    else return renderCall();
  }
  if (on) c.share = 'them'; else if (c.share == 'them') c.share = null;
  renderCall();
}
// Renegotiation while connected ("perfect negotiation"): either side may offer;
// when both offer at once, the side that answered the call (polite) gives way.
function negotiate(c){
  if (S.call !== c || !c.pc || c.pc.signalingState == 'closed') return;
  if (!ctlReady(c)) { c.negPending = true; return; }
  c.negPending = false;
  c.makingOffer = true;
  var pc = c.pc;
  pc.createOffer()
    .then(function(o){ if (pc.signalingState != 'stable') return; return pc.setLocalDescription(o); })
    .then(function(){ if (pc.localDescription && pc.signalingState == 'have-local-offer') ctlSend(c, { t: 'sdp', d: { type: 'offer', sdp: pc.localDescription.sdp } }); })
    .catch(function(){})
    .then(function(){ c.makingOffer = false; });
}
function onCtlSdp(c, d){
  var pc = c.pc; if (!pc || pc.signalingState == 'closed') return;
  var collision = d.type == 'offer' && (c.makingOffer || pc.signalingState != 'stable');
  if (collision && !c.polite) return;   // ours wins; theirs is dropped
  var ready = collision && pc.signalingState == 'have-local-offer'
    ? pc.setLocalDescription({ type: 'rollback' }).then(function(){ return pc.setRemoteDescription(d); })
    : pc.setRemoteDescription(d);
  ready.then(function(){
    if (d.type != 'offer') return;
    return pc.createAnswer().then(function(a){ return pc.setLocalDescription(a); })
      .then(function(){ ctlSend(c, { t: 'sdp', d: { type: 'answer', sdp: pc.localDescription.sdp } }); });
  }).catch(function(){});
}

function onIce(c){
  if (S.call !== c || !c.pc) return;
  var s = c.pc.iceConnectionState;
  if (s == 'connected' || s == 'completed') {
    clearTimeout(c.timers.connect); clearTimeout(c.timers.drop); clearTimeout(c.timers.lost); clearInterval(c.timers.retry);
    delete c.timers.connect; delete c.timers.drop; delete c.timers.lost; delete c.timers.retry;
    if (!c.start) { c.start = Date.now(); if (c.id) send_media(c.id, function(){}); }
    if (c.phase != 'live') { c.phase = 'live'; renderCall(); }
    watchQuality(c);
    if (c.negPending) negotiate(c);
  }
  else if (s == 'disconnected') {
    if (c.phase == 'live' && !c.timers.drop) c.timers.drop = setTimeout(function(){ delete c.timers.drop; reconnect(c); }, 3000);
  }
  else if (s == 'failed') {
    if (!c.start) giveUp(c, 'failed', 'no_route');
    else reconnect(c);
  }
}

// Phase 2: a dropped call comes back by an ICE restart, which the caller drives.
function reconnect(c){
  if (S.call !== c || c.phase == 'reconnecting' || c.phase == 'ended') return;
  c.phase = 'reconnecting';
  renderCall();
  c.timers.lost = setTimeout(function(){ giveUp(c, 'lost', 'lost'); }, RECONNECT_MS);
  if (c.dir == 'out') {
    restartIce(c);
    c.timers.retry = setInterval(function(){ restartIce(c); }, 8000);
  }
}
function restartIce(c){
  if (S.call !== c || !c.pc || c.pc.signalingState == 'closed') return;
  if (c.pc.signalingState != 'stable') { try { c.pc.setLocalDescription({ type: 'rollback' }); } catch (e) {} }
  c.pc.createOffer({ iceRestart: true }).then(function(o){ return c.pc.setLocalDescription(o); })
    .then(function(){ return waitIce(c.pc); })
    .then(function(){ if (S.call === c) send_signal(c.id, 'offer', c.pc.localDescription.sdp, function(){}); })
    .catch(function(){});
}
// The other side's renegotiation message arrived (CALL event with a new signal count).
function onSignal(c){
  send_state(c.id, function(r){
    if (S.call !== c || !ok(r) || !r.data || r.data.signal <= c.sigSeen) return;
    c.sigSeen = r.data.signal;
    var t = r.data.signal_type, sdp = r.data.signal_sdp;
    if (t == 'offer') {
      c.pc.setRemoteDescription({ type: 'offer', sdp: sdp })
        .then(function(){ return c.pc.createAnswer(); })
        .then(function(a){ return c.pc.setLocalDescription(a); })
        .then(function(){ return waitIce(c.pc); })
        .then(function(){ if (S.call === c) send_signal(c.id, 'answer', c.pc.localDescription.sdp, function(){}); })
        .catch(function(){});
    }
    else if (t == 'answer' && c.pc.signalingState == 'have-local-offer') {
      c.pc.setRemoteDescription({ type: 'answer', sdp: sdp }).catch(function(){});
    }
  });
}

function watchQuality(c){
  if (c.timers.quality) return;
  c.timers.quality = setInterval(function(){
    if (S.call !== c || !c.pc) return;
    c.pc.getStats().then(function(stats){
      var rtt = null, lost = 0, got = 0, route = '';
      stats.forEach(function(s){
        if (s.type == 'candidate-pair' && s.nominated && s.state == 'succeeded') {
          if (s.currentRoundTripTime != null) rtt = s.currentRoundTripTime;
          var r = stats.get(s.remoteCandidateId); if (r) route = r.address || r.ip || '';
        }
        if (s.type == 'inbound-rtp') { lost += s.packetsLost || 0; got += s.packetsReceived || 0; }
      });
      var loss = got + lost > 0 ? lost / (got + lost) : 0;
      var qn = 3;
      if ((rtt != null && rtt > 0.4) || loss > 0.08) qn = 1; else if ((rtt != null && rtt > 0.2) || loss > 0.03) qn = 2;
      if (qn != c.quality || route != c.route) { c.quality = qn; c.route = route; renderTop(); }
    }).catch(function(){});
  }, 3000);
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
          c.id = r.data.id;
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
  if (d.signal > c.sigSeen) onSignal(c);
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
  var reason = c.id ? (c.phase == 'calling' ? 'cancelled' : 'hangup') : null;
  if (c.id) send_hangup(c.id, reason, function(){});
  endLocal(c, c.phase == 'calling' ? 'cancelled_by_me' : 'ended');
}
function giveUp(c, serverReason, localReason){
  if (S.call !== c || c.phase == 'ended') return;
  if (c.id) send_hangup(c.id, serverReason, function(){});
  endLocal(c, localReason);
}
function endLocal(c, reason, detail){
  if (c.phase == 'ended') return;
  c.secs = c.start ? Math.round((Date.now() - c.start) / 1000) : 0;
  c.phase = 'ended'; c.reason = reason; c.detail = detail || '';
  clearTimers(c);
  stopStream(c.stream); stopStream(c.screen); c.screen = null; c.share = null;
  try { if (c.dc) c.dc.close(); } catch (e) {}
  try { if (c.pc) c.pc.close(); } catch (e) {}
  if (c.id && c.msgs.length && S.settings.save_chat) {
    var chat = c.msgs.map(function(m){ return { me: m.me, t: m.t, at: m.at }; });
    // The history row is written when the server ends the call, which may land
    // just after this: try again briefly if it isn't there yet.
    var save = function(n){
      send_save_chat(c.id, chat, function(r){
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
  if (c) { clearTimers(c); stopStream(c.stream); stopStream(c.screen); try { if (c.pc) c.pc.close(); } catch (e) {} }
  q('.cl-callroot').innerHTML = '';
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
    + '<div class="cl-video"><video class="cl-screen" autoplay playsinline muted hidden></video><video class="cl-remote" autoplay playsinline hidden></video><audio class="cl-remote-audio" autoplay hidden></audio><div class="cl-center"></div></div>'
    + '<div class="cl-self" hidden><video autoplay playsinline muted></video><div class="cl-off" hidden>'+ic('videooff')+'</div><span class="cl-cap">You</span></div>'
    + '<div class="cl-ctl"></div></div><aside class="cl-chat" hidden></aside></div>';
  if (c.dir == 'out') document.title = 'Calling '+c.name+' — Calls';
  setBehind(true);
  renderCall();
}
// While the call screen is up, the list and peer pane behind it are out of reach
// (Tab, screen readers, clicks), so keyboard users stay in the call.
function setBehind(off){ ['.cl-side', '.cl-main'].forEach(function(s){ var e = q(s); if (e) e.inert = off; }); }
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
function sendState(c){
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  try { if (c.dc && c.dc.readyState == 'open') c.dc.send(JSON.stringify({ state: { cam: !!(hasCam && c.cam), mic: !!c.mic } })); } catch (e) {}
}

function renderCall(){
  var c = S.call, root = q('.cl-call');
  if (!c || !root) return;
  renderTop();
  var center = q('.cl-center'), self = q('.cl-self'), banner = q('.cl-banner'), rv = q('.cl-remote');
  var showVideo = c.phase != 'ended' && remoteHasVideo(c);
  rv.hidden = !showVideo;
  // Someone shares: the screen big, the cameras small beside it.
  var theirs = c.phase != 'ended' && c.share == 'them' ? theirScreen(c) : null, mine = c.phase != 'ended' && c.share == 'me';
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
    h = '<div class="cl-ava'+cls+'" aria-hidden="true">'+esc(initial(c.name))+'</div><div class="who">'+who+'</div><div class="sub">'+sub+'</div>';
  }
  center.innerHTML = h;
  center.hidden = !h;
  center.style.margin = c.phase == 'ended' ? 'auto' : '';
  var hasCam = c.stream && c.stream.getVideoTracks().length;
  self.hidden = c.phase == 'ended' || !(hasCam || c.kind == 'video');
  q('.cl-self video').hidden = !(hasCam && c.cam);
  q('.cl-self .cl-off').hidden = !!(hasCam && c.cam);
  banner.hidden = c.phase != 'reconnecting' && !(c.note && c.phase != 'ended');
  banner.textContent = c.phase == 'reconnecting' ? 'Connection dropped. Reconnecting…' : c.note;
  renderControls();
  renderChat();
}

function renderTop(){
  var c = S.call, top = q('.cl-top');
  if (!c || !top) return;
  if (c.phase == 'ended') { top.innerHTML = ''; return; }
  var t = c.start ? dur((Date.now() - c.start) / 1000) : '';
  top.innerHTML = '<span class="cl-cname">'+esc(c.name)+'</span>'
    + (c.remoteMic === false && c.phase != 'calling' ? '<span class="cl-rmute" title="'+esc(c.name)+' is muted" aria-label="'+esc(c.name)+' is muted">'+ic('micoff')+'</span>' : '')
    + '<span class="cl-ctime">'+t+'</span>'
    + (c.share == 'me' ? '<button class="cl-pill" data-act="share" title="Stop sharing your screen">'+ic('present')+'You’re sharing · Stop</button>'
      : c.share == 'them' && theirScreen(c) ? '<span class="cl-pill">'+ic('present')+esc(c.name)+' is sharing</span>' : '')
    + (c.start ? '<span class="cl-safe" tabindex="0">'+ic('lock')+'Direct · encrypted'
      + '<span class="cl-tip" role="tooltip">Your sound, picture and chat go straight between your device and '+esc(c.name)+'’s, encrypted. No server is in the middle; Newbound only set up the call.'+(c.route ? '<br><br>Path: straight to '+esc(c.route)+'.' : '')+'</span></span>' : '')
    + (c.start ? '<span class="cl-bars q'+c.quality+'" title="Connection: '+(['poor','poor','fair','good'][c.quality])+'"><i style="height:5px"></i><i style="height:8px"></i><i style="height:11px"></i><i style="height:14px"></i></span>' : '');
  if (c.start && !c.timers.clock) c.timers.clock = setInterval(function(){
    var el = q('.cl-ctime'); if (el && S.call === c && c.phase != 'ended') el.textContent = dur((Date.now() - c.start) / 1000);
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
  ctl.innerHTML =
      '<div class="cl-rbw"><button class="cl-rb'+(c.mic ? '' : ' off')+'" data-act="mic" aria-pressed="'+(!c.mic)+'" title="'+(c.mic ? 'Mute' : 'Unmute')+'">'+ic(c.mic ? 'mic' : 'micoff')+'</button>'+(c.mic ? 'Mute' : 'Unmute')+'</div>'
    + '<div class="cl-rbw"><button class="cl-rb'+(hasCam && !c.cam ? ' off' : '')+'" data-act="cam" title="'+camTitle+'"'+(hasCam ? ' aria-pressed="'+(!c.cam)+'"' : ' disabled')+'>'+ic(hasCam && c.cam ? 'video' : 'videooff')+'</button>'+(hasCam && c.cam ? 'Camera' : 'Camera off')+'</div>'
    + (canShare() ? shareButton(c) : '')
    + '<div class="cl-rbw"><button class="cl-rb'+(c.chatOpen ? ' on' : '')+'" data-act="chat" aria-pressed="'+c.chatOpen+'" title="Chat">'+ic('chat')+(c.unread && !c.chatOpen ? '<span class="cl-dotn" aria-label="New message"></span>' : '')+'</button>Chat</div>'
    + '<div class="cl-rbw"><button class="cl-rb" data-act="settings" title="Microphone, camera and speaker">'+ic('gear')+'</button>Devices</div>'
    + '<div class="cl-rbw"><button class="cl-rb end" data-act="hangup" aria-label="Hang up">'+ic('hang')+'</button>Hang up</div>';
}

function shareButton(c){
  var mine = c.share == 'me', theirs = c.share == 'them';
  var title = mine ? 'Stop sharing your screen' : theirs ? c.name+' is sharing. One screen at a time.'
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
  var h = '<header class="cl-bar"><span class="cl-title">Chat</span><button class="cl-iconbtn" data-act="chat" title="Close chat" aria-label="Close chat">'+ic('close')+'</button></header>'
    + '<div class="cl-msgs" aria-live="polite"><div class="cl-note">'+(S.settings.save_chat ? 'Saved with your call history on this device.' : 'Only during this call. Not saved when the call ends.')+'</div>';
  c.msgs.forEach(function(m){ h += '<div class="cl-msg'+(m.me ? ' me' : '')+'"><div class="cl-msg-t">'+esc(m.t)+'</div><div class="cl-msg-m">'+clock(m.at)+'</div></div>'; });
  h += '</div><form class="cl-chatform" data-form="chat"><input class="cl-chatin" maxlength="4000" placeholder="Message '+esc(c.name)+'" aria-label="Message '+esc(c.name)+'" autocomplete="off">'
    + '<button class="cl-btn primary" style="padding:0 12px" title="Send" aria-label="Send">'+ic('send')+'</button></form>';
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
    case 'no_route': title = 'Couldn’t connect'; text = 'Your device couldn’t reach '+n+'’s directly. On the same network this should work; over the internet you both need to be in the same Nebula network.'; break;
    case 'lost': title = 'Connection lost'+(c.secs ? ' · '+dur(c.secs) : ''); text = 'The connection to '+n+' dropped and didn’t come back.'; break;
    case 'media': title = 'Calls can’t use your microphone or camera'; text = esc(c.detail); break;
    case 'device': title = n+' couldn’t answer'; text = 'Their microphone or camera didn’t start.'; break;
    case 'cancelled': title = 'The call ended'; break;
    default: title = 'The call didn’t go through'; text = esc(c.detail || 'Something went wrong.');
  }
  return '<div class="cl-endcard"><div class="cl-ava" aria-hidden="true">'+esc(initial(c.name))+'</div><h2>'+title+'</h2>'+(text ? '<p>'+text+'</p>' : '')
    + '<div class="cl-actions"><button class="cl-btn" data-act="closecall">Close</button>'
    + (again ? '<button class="cl-btn primary" data-act="again">'+ic(c.kind == 'video' ? 'video' : 'phone')+'Call again</button>' : '') + '</div></div>';
}

// ---------------------------------------------------------------- popups
function renderModal(){
  var root = q('.cl-modalroot'), h = '';
  if (S.incoming) {
    var inc = S.incoming, v = inc.kind == 'video';
    h = '<div class="cl-backdrop"><div class="cl-modal cl-ringbox" role="alertdialog" aria-modal="true" aria-label="Incoming call from '+esc(inc.name)+'">'
      + '<div class="cl-ava cl-ring" aria-hidden="true">'+esc(initial(inc.name))+'</div>'
      + '<div class="cl-ring-who">'+esc(inc.name)+'</div><div class="cl-ring-what">'+ic(v ? 'video' : 'phone')+(v ? 'Video call' : 'Audio call')+'</div>'
      + (!SECURE ? '<div class="cl-why warn" style="margin-top:14px">'+ic('info')+'<span>This page can’t use a camera or microphone. Answer from Calls on the computer itself (localhost).</span></div>' : '')
      + '<div class="cl-actions"><button class="cl-btn danger" data-act="decline">'+ic('hang')+'Decline</button>'
      + (v && SECURE ? '<button class="cl-btn" data-act="accept-audio" title="Answer without your camera">'+ic('phone')+'Audio only</button>' : '')
      + (SECURE ? '<button class="cl-btn good" data-act="accept">'+ic(v ? 'video' : 'phone')+'Answer</button>' : '')
      + '</div></div></div>';
    document.title = inc.name+' is calling — Calls';
  }
  else if (S.modal == 'settings') h = settingsHtml();
  else if (S.modal == 'clear') {
    h = '<div class="cl-backdrop" data-act="closemodal"><div class="cl-modal" role="alertdialog" aria-modal="true" aria-label="Clear call history" data-stop><div class="cl-modal-h"><span>Clear call history?</span><button class="cl-iconbtn" data-act="closemodal" aria-label="Close">'+ic('close')+'</button></div>'
      + '<div class="cl-modal-b"><p class="cl-text">Every call in the history on this device, and any saved call chats, will be deleted. This can’t be undone.</p>'
      + '<div class="cl-actions" style="justify-content:flex-end"><button class="cl-btn" data-act="closemodal">Cancel</button><button class="cl-btn danger" data-act="clearyes">Clear history</button></div></div></div></div>';
  }
  else if (S.modal && S.modal.chat) {
    var x = S.modal.chat;
    h = '<div class="cl-backdrop" data-act="closemodal"><div class="cl-modal" role="dialog" aria-modal="true" aria-label="Call chat" data-stop><div class="cl-modal-h"><span style="font-size:16px">Chat · '+esc(x.name)+' · '+esc(day(x.start)+' '+clock(x.start))+'</span><button class="cl-iconbtn" data-act="closemodal" aria-label="Close">'+ic('close')+'</button></div><div class="cl-modal-b"><div class="cl-msgs">';
    (x.chat || []).forEach(function(m){ h += '<div class="cl-msg'+(m.me ? ' me' : '')+'"><div class="cl-msg-t">'+esc(m.t)+'</div><div class="cl-msg-m">'+(m.at ? clock(m.at) : '')+'</div></div>'; });
    h += '</div></div></div></div>';
  }
  if (!S.incoming && S.call && S.call.phase != 'ended') document.title = 'Call with '+S.call.name+' — Calls';
  else if (!S.incoming && !S.call) document.title = 'Calls';
  root.innerHTML = h;
  if (S.modal == 'settings') fillDevices();
  var f = root.querySelector('.cl-modal button.good, .cl-modal [data-act="closemodal"].cl-iconbtn, .cl-modal button');
  if (f) f.focus();
}

function settingsHtml(){
  return '<div class="cl-backdrop" data-act="closemodal"><div class="cl-modal" role="dialog" aria-modal="true" aria-label="Calls settings" data-stop><div class="cl-modal-h"><span>Calls Settings</span><button class="cl-iconbtn" data-act="closemodal" aria-label="Close">'+ic('close')+'</button></div><div class="cl-modal-b">'
    + '<div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">Save call chat with call history</div><div class="cl-opt-sub">Kept on this device only. Off: the chat disappears when the call ends.</div></div><button class="cl-sw" role="switch" aria-checked="'+!!S.settings.save_chat+'" data-act="savechat" aria-label="Save call chat with call history"></button></div>'
    + '<div class="cl-opt"><div class="cl-opt-text"><div class="cl-opt-title">Ring sound</div><div class="cl-opt-sub">Play a sound for incoming calls.</div></div><button class="cl-sw" role="switch" aria-checked="'+!!S.settings.ring_sound+'" data-act="ringsound" aria-label="Ring sound"></button></div>'
    + '<div class="cl-devs">'
    + '<div class="cl-field"><label class="lbl" for="cl-mic-'+me.UUID+'">Microphone</label><select class="cl-sel" id="cl-mic-'+me.UUID+'" data-dev="mic"></select><div class="cl-meter" aria-hidden="true"><i></i></div></div>'
    + '<div class="cl-field"><label class="lbl" for="cl-cam-'+me.UUID+'">Camera</label><select class="cl-sel" id="cl-cam-'+me.UUID+'" data-dev="cam"></select></div>'
    + '<div class="cl-field cl-spkfield"><label class="lbl" for="cl-spk-'+me.UUID+'">Speaker</label><select class="cl-sel" id="cl-spk-'+me.UUID+'" data-dev="spk"></select></div>'
    + '<div class="cl-field cl-allowdev" hidden><button class="cl-btn small" data-act="allowdevices">Show device names</button><div class="cl-text" style="margin-top:6px">The browser asks once before Calls may see your microphone and camera.</div></div>'
    + '</div>'
    + '<div class="cl-field"><span class="lbl">Who can call me</span><div class="cl-text">Peers in your <b>Calls</b> group. Change it per peer with “Can call me”, or in <a class="cl-link" href="../security/index.html">Security</a>.</div></div>'
    + '<div class="cl-field" style="margin-top:20px"><button class="cl-btn text-danger" data-act="clear">Clear call history</button></div>'
    + '</div></div></div>';
}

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
  else navigator.mediaDevices.getUserMedia(constraints(false)).then(function(s){ if (S.modal == 'settings') go(s, true); else stopStream(s); }).catch(function(){});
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
    c.pc.getSenders().forEach(function(snd){ if (snd.track === old) snd.replaceTrack(t); });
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
  if (c && c.id == d.id) { onMyCall(c, d); return; }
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
    send_state(c.id, function(r){
      if (S.call !== c) return;
      if (ok(r) && r.data) onMyCall(c, r.data);
      else if (r && r.msg == 'That call has ended.') onMyCall(c, { state: 'ended', reason: 'hangup' });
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
$(ME).on('click', function(e){
  var t = e.target.closest('[data-sel],[data-call],[data-act],[data-chat]');
  if (!t || !ME.contains(t)) return;
  var d = t.dataset;
  if (d.act == 'closemodal' && t.classList.contains('cl-backdrop') && e.target !== t) return; // a click inside the popup
  if (d.sel) select(d.sel);
  else if (d.call) startCall(S.sel, d.call);
  else if (d.chat != null) { var x = S.hist[+d.chat]; if (x) { S.modal = { chat: { name: nameOf(x.peer), start: x.start, chat: x.chat } }; renderModal(); } }
  else switch (d.act) {
    case 'back': S.sel = null; renderList(); renderMain(); break;
    case 'recheck': checkPeer(S.sel); break;
    case 'settings': S.modal = 'settings'; loadSettings(); renderModal(); break;
    case 'closemodal': S.modal = null; stopPreview(); renderModal(); break;
    case 'allow':
      var p = peerById(S.sel); if (!p || p.admin) break;
      var want = !p.allow; p.allow = want; renderMain();
      send_set_allow(p.id, want, function(r){ if (!ok(r)) p.allow = !want; else p.allow = r.data.allow; renderMain(); });
      break;
    case 'savechat': set('save_chat'); break;
    case 'ringsound': set('ring_sound'); break;
    case 'allowdevices':
      navigator.mediaDevices.getUserMedia({ audio: true, video: true }).catch(function(){ return navigator.mediaDevices.getUserMedia({ audio: true }); })
        .then(function(s){ stopStream(s); fillDevices(); }).catch(function(){});
      break;
    case 'clear': S.modal = 'clear'; stopPreview(); renderModal(); break;
    case 'clearyes': send_clear_history(function(){ S.modal = null; renderModal(); loadPeers(); if (S.sel) loadHistory(); }); break;
    case 'alerts': if ('Notification' in window) Notification.requestPermission().then(function(p){ if (p == 'granted') registerWorker(); renderFoot(); }); break;
    case 'mic': if (S.call && S.call.stream) { S.call.mic = !S.call.mic; S.call.stream.getAudioTracks().forEach(function(t){ t.enabled = S.call.mic; }); sendState(S.call); renderControls(); } break;
    case 'cam': if (S.call && S.call.stream) { S.call.cam = !S.call.cam; S.call.stream.getVideoTracks().forEach(function(t){ t.enabled = S.call.cam; }); sendState(S.call); renderCall(); } break;
    case 'chat': if (S.call) { S.call.chatOpen = !S.call.chatOpen; S.call.unread = 0; S.call.focusChat = S.call.chatOpen; renderControls(); renderChat(); } break;
    case 'share': if (S.call) { if (S.call.share == 'me') shareStop(S.call); else shareStart(S.call); } break;
    case 'hangup': hangup(); break;
    case 'closecall': closeCall(); break;
    case 'again': callAgain(); break;
    case 'decline': decline(); break;
    case 'accept': accept(true); break;
    case 'accept-audio': accept(false); break;
  }
});
function set(key){
  var v = !S.settings[key]; S.settings[key] = v; renderModal();
  send_set_setting(key, v, function(r){ if (ok(r) && r.data) S.settings = r.data; renderModal(); if (S.call) renderChat(); });
}
$(ME).on('change', 'select[data-dev]', function(){ switchDevice(this.dataset.dev, this.value); });
$(ME).on('submit', 'form[data-form="chat"]', function(e){
  e.preventDefault();
  var c = S.call, inp = q('.cl-chatin'); if (!c || !inp) return;
  var t = inp.value.trim(); if (!t) return;
  if (!c.dc || c.dc.readyState != 'open') { inp.placeholder = 'Not connected yet'; return; }
  var m = { me: true, t: t.slice(0, 4000), at: Date.now() };
  c.dc.send(JSON.stringify({ t: m.t }));
  c.msgs.push(m); inp.value = '';
  renderChat(); q('.cl-chatin').focus();
});
$(ME).on('keydown', function(e){
  if (e.key == 'Enter' && e.target.matches && e.target.matches('.cl-row')) { e.preventDefault(); e.target.click(); }
  if (e.key == 'Escape' && S.modal) { S.modal = null; stopPreview(); renderModal(); }
});
// Closing the tab mid-call ends the call for the other side too.
window.addEventListener('pagehide', function(){
  var c = S.call;
  if (c && c.id && c.phase != 'ended' && navigator.sendBeacon) {
    navigator.sendBeacon('../calls/hangup', new URLSearchParams({ id: c.id, reason: c.phase == 'calling' ? 'cancelled' : 'hangup' }));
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

me.ready = function(){
  q('.cl-gear').innerHTML = ic('gear');
  renderFoot();
  renderMain();
  loadSettings();
  if ('Notification' in window && Notification.permission == 'granted') registerWorker();
  loadPeers(function(){ deepLink(); checkHandoff(); poll(); });
  subscribe();
  setInterval(function(){ if (!busyNow()) loadPeers(); }, 20000);
  setInterval(function(){ if (busyNow()) poll(); }, 3000);
  setInterval(function(){ if (!busyNow()) poll(); }, 5000);
};
