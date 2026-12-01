var me = this;
var ME = $('#'+me.UUID)[0];
// The Peers dashboard mounts this tile with DATA.peer = the peer whose
// dashboard shows it. It runs this device's own Calls: a click opens Calls
// in a new tab, which places the call.
var PEER = (ME.DATA && ME.DATA.peer) || (ME.ctl && ME.ctl.peer) || '';
var PH = '<path d="M7 3h3l1.5 4.5-2 1.5a11 11 0 0 0 5.5 5.5l1.5-2L21 14v3a2.5 2.5 0 0 1-2.5 2.5A15.5 15.5 0 0 1 4.5 5.5 2.5 2.5 0 0 1 7 3Z"/>';
var VI = '<rect x="2.5" y="6.5" width="13" height="11" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5Z"/>';
function svg(p){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'; }
function el(s){ return ME.querySelector(s); }
el('[data-kind="audio"]').innerHTML = svg(PH);
el('[data-kind="video"]').innerHTML = svg(VI);

function show(name, state){
  var label = el('.clt-label'), note = el('.clt-note');
  label.textContent = name ? 'Call '+name : 'Call';
  label.title = label.textContent;
  var can = state == 'ok' || state == 'busy';
  ME.querySelectorAll('.clt-btn').forEach(function(b){
    b.disabled = !can;
    b.title = (b.dataset.kind == 'video' ? 'Video call' : 'Audio call')+(name ? ' with '+name : '');
  });
  note.textContent = {
    checking: '',
    offline: 'Offline',
    not_allowed: (name || 'They')+' hasn’t allowed calls from you yet',
    not_installed: (name || 'This peer')+' doesn’t have Calls',
    busy: 'On another call',
    error: 'Calls can’t reach this peer',
    nocalls: 'Calls isn’t ready on this device'
  }[state] || '';
}

me.ready = function(){
  if (!PEER) return show('', 'error');
  show('', 'checking');
  invokeCommand('calls', 'calls', 'peers', {}, function(r){
    var name = '';
    if (r && r.status == 'ok' && Array.isArray(r.data)) r.data.forEach(function(p){ if (p.id == PEER) name = p.name; });
    invokeCommand('calls', 'calls', 'check', { peer: PEER }, function(c){
      if (!c || c.status != 'ok' || !c.data) return show(name, 'nocalls');
      show(name, c.data.state);
    });
  });
};

$(ME).on('click', '.clt-btn', function(){
  if (this.disabled || !PEER) return;
  window.open('../calls/index.html#call='+encodeURIComponent(PEER)+'&kind='+this.dataset.kind, '_blank');
});
