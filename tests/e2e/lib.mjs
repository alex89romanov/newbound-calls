// Shared by the end-to-end scripts: disposable instances, peer links, and
// reading a Calls page's state. Node 22+, no npm packages.

import { until } from './cdp.mjs';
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
  await t.click(`[data-sel="${id}"]`);
  await until('the peer check', () => t.eval(`(function(){var c=${ROOT}.CALLS.check[${JSON.stringify(id)}]; return c && c.state != 'checking'})()`), 20000);
}


