// Shared by the end-to-end scripts: disposable instances, peer links, and
// reading a Calls page's state. Node 22+, no npm packages.

import { until, sleep } from './cdp.mjs';
import { execFileSync, spawn } from 'node:child_process';
import { openSync, writeFileSync, readFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const HOST = process.env.CALLS_TEST_HOST || '/home/gm/Desktop/nb-calls-host';
let WORK = '';
export function workIn(dir) { WORK = dir; }

// ---------------------------------------------------------------- instances
export function nb(inst, ...args) {
  return execFileSync('python3', [join(REPO, 'tools', 'nb.py'), inst, ...args], { encoding: 'utf8' });
}
export async function api(n, path, opts = {}) {
  const r = await fetch(n.base + path, { ...opts, headers: { cookie: 'sessionid=' + n.sid, ...(opts.headers || {}) } });
  return r.json();
}
export async function instance(name, port, opts = {}) {
  const dir = join(WORK, name);
  nb(dir, 'make-instance', REPO, String(port), HOST, '--peer');
  nb(dir, 'new-admin');
  if (opts.open) { // listen on every address (the QA run opens it from a non-local address)
    const cfg = join(dir, 'config.properties');
    writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('http_address=127.0.0.1', 'http_address=0.0.0.0'));
  }
  const log = openSync(join(dir, 'server.log'), 'w');
  const proc = spawn(join(HOST, 'target', 'release', 'newbound'), [], { cwd: dir, stdio: ['ignore', log, log] });
  const base = 'http://127.0.0.1:' + port;
  await until(name + ' to answer', async () => (await fetch(base + '/app/deviceid')).ok, 60000);
  const sid = nb(dir, 'session').trim();
  const n = { name, dir, port, p2p: port + 50, base, sid, proc };
  n.id = (await api(n, '/app/deviceid')).msg;
  return n;
}
export async function know(a, b, groups) {
  const body = JSON.stringify({ id: b.id, displayname: b.name, password: Math.random().toString(36).slice(2), groups, keepalive: true, address: '127.0.0.1', port: b.p2p });
  const r = await api(a, '/security/setuser', { method: 'POST', headers: { 'content-type': 'application/json' }, body });
  if (r.status != 'ok') throw new Error('setuser: ' + JSON.stringify(r));
}
export async function link(a, b) {
  nb(a.dir, 'call', 'peer', 'service', 'tcp_connect', JSON.stringify({ uuid: b.id, ipaddr: '127.0.0.1', port: b.p2p }));
  await until('the peer link', async () => {
    const r = await api(a, '/peer/peers');
    return (r.data || []).some((p) => p.id == b.id && p.connected);
  }, 60000);
}

// ---------------------------------------------------------------- pages
export const ROOT = "Array.from(document.querySelectorAll('*')).find(e => e.CALLS)";
export async function page(browser, n, tab) {
  const t = tab || await browser.tab();
  await t.cookie(n.base, 'sessionid', n.sid);
  await t.size(1280, 800);
  await t.goto(n.base + '/calls/index.html');
  await until(n.name + ' page', () => t.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
  return t;
}
export const st = (t) => t.eval(`(function(){var S=${ROOT}.CALLS; var c=S.call; return {phase: c&&c.phase, reason: c&&c.reason, id: c&&c.id, incoming: S.incoming&&S.incoming.id, msgs: c?c.msgs.length:0, unread: c?c.unread:0, start: c&&c.start}})()`);
export const media = (t) => t.eval(`(async function(){var c=${ROOT}.CALLS.call; if(!c||!c.pc) return null; var s=await c.pc.getStats(), v=0, a=0, pair=null;
  s.forEach(function(x){ if(x.type=='inbound-rtp'&&x.kind=='video') v=x.framesDecoded||0; if(x.type=='inbound-rtp'&&x.kind=='audio') a=x.packetsReceived||0; });
  s.forEach(function(x){ if(x.type=='candidate-pair'&&x.nominated&&x.state=='succeeded') { var l=s.get(x.localCandidateId), r=s.get(x.remoteCandidateId); pair={local:l&&(l.address||l.ip), remote:r&&(r.address||r.ip), type:l&&l.candidateType}; } });
  return {video: v, audio: a, ice: c.pc.iceConnectionState, pair: pair, remoteW: (document.querySelector('.cl-remote')||{}).videoWidth||0};})()`);
export async function selectPeer(t, id) {
  // Wait until the row stops moving: on the kit the header's alerts banner can
  // arrive a moment after the list and push it down.
  let last = '', same = 0;
  for (let i = 0; i < 40 && same < 5; i++) {
    const at = await t.eval(`(function(){var e=document.querySelector('[data-sel="${id}"]'); if(!e) return ''; var r=e.getBoundingClientRect(); return r.top+','+r.height;})()`);
    same = at && at === last && !at.endsWith(',0') ? same + 1 : 0;
    last = at; await sleep(200);
  }
  await t.click(`[data-sel="${id}"]`);
  await until('the peer check', () => t.eval(`(function(){var c=${ROOT}.CALLS.check[${JSON.stringify(id)}]; return c && c.state != 'checking'})()`), 20000);
}

// The audit runs in the page: visible interactive elements must not overlap
// each other, must sit inside the viewport, and their text must not be cut.
export const AUDIT = `(function(){
  var out = [], vw = innerWidth, vh = innerHeight;
  if (document.documentElement.scrollWidth > vw + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + vw);
  var els = Array.from(document.querySelectorAll('button, a, input, select, textarea, [role=switch], .cl-row')).filter(function(e){
    var r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false;
    var s = getComputedStyle(e); if (s.visibility == 'hidden' || s.display == 'none' || +s.opacity == 0) return false;
    var x = r.left + r.width/2, y = r.top + r.height/2;
    if (x < 0 || y < 0 || x >= vw || y >= vh) return true;  // off-screen: the check below reports it
    var c = document.elementFromPoint(x, y);
    return !c || e.contains(c) || c.contains(e);            // covered by something else: not visible
  });
  function name(e){ return e.tagName.toLowerCase() + (e.className && typeof e.className == 'string' ? '.' + e.className.split(' ')[0] : '') + (e.dataset.act ? '[' + e.dataset.act + ']' : '') + (e.textContent.trim() ? ' "' + e.textContent.trim().slice(0, 24) + '"' : ''); }
  var top = document.querySelector('.cl-backdrop') || document.querySelector('.cl-call');
  var scope = top ? els.filter(function(e){ return top.contains(e); }) : els;
  scope.forEach(function(e){
    var r = e.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1 || r.bottom > vh + 1) {
      var sc = e.closest('.cl-list,.cl-body,.cl-msgs,.cl-modal-b,.cl-db'); // these scroll
      if (!sc) out.push('off-screen: ' + name(e) + ' ' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
    }
    if ((e.tagName == 'BUTTON' || e.tagName == 'A') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow != 'visible') out.push('text cut: ' + name(e));
  });
  for (var i = 0; i < scope.length; i++) for (var j = i + 1; j < scope.length; j++) {
    var a = scope[i], b = scope[j];
    if (a.contains(b) || b.contains(a)) continue;
    var p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    var w = Math.min(p.right, q.right) - Math.max(p.left, q.left), h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
    if (w > 2 && h > 2) out.push('overlap: ' + name(a) + ' / ' + name(b) + ' (' + Math.round(w) + 'x' + Math.round(h) + ')');
  }
  return out;
})()`;
