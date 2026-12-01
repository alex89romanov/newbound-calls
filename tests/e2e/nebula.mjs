// Phase 2 end to end: a call over Nebula between two devices on separate
// networks. N01.
//
//   Alex's network (ns A)          router (this process)        Marc's network (ns B)
//   10.1.0.2 ---- va ---- 10.1.0.1    forwards UDP 4242 only    10.2.0.1 ---- vb ---- 10.2.0.2
//   nebula1 192.168.100.1  (lighthouse)  <=== Nebula tunnel ===>   nebula1 192.168.100.2
//
// The router forwards nothing between the two networks except Nebula's own
// UDP 4242, so the only way the browsers can reach each other is the Nebula
// tunnel: exactly a call over the internet between two homes in one Nebula
// network. The Newbound peers link over their Nebula addresses too.
//
// Linux only. Run through tests/e2e/run-nebula.sh (it makes the private
// user + network namespace this script then splits). Needs nebula and
// nebula-cert: NEBULA_BIN (default: the live checkout's runtime/nebula/bin).

import { NsBrowser, until, sleep } from './cdp.mjs';
import { execFileSync, execSync, spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, openSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const HOST = process.env.CALLS_TEST_HOST || '/home/gm/Desktop/nb-calls-host';
const NEB = process.env.NEBULA_BIN || '/home/gm/Desktop/newbound/runtime/nebula/bin';
const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-e2e-out-'));
const WORK = mkdtempSync(join(tmpdir(), 'calls-neb-'));
mkdirSync(OUT, { recursive: true });
const procs = [];
const sh = (c) => execSync(c, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const inNs = (pid, c) => sh(`nsenter -t ${pid} -n sh -c ${JSON.stringify(c)}`);
function assert(c, m) { if (!c) throw new Error(m); }

// ---- two networks and a router
function holder() {
  const p = spawn('unshare', ['-n', 'sleep', '3600'], { stdio: 'ignore' });
  procs.push(p);
  return p.pid;
}
async function networks() {
  const PA = holder(), PB = holder();
  await sleep(300);
  sh('ip link set lo up');
  sh(`ip link add va type veth peer name va0 netns ${PA}`);
  sh(`ip link add vb type veth peer name vb0 netns ${PB}`);
  sh('ip addr add 10.1.0.1/24 dev va && ip link set va up && ip addr add 10.2.0.1/24 dev vb && ip link set vb up');
  writeFileSync('/proc/sys/net/ipv4/ip_forward', '1');
  // Only Nebula's own UDP crosses between the two networks.
  sh(`nft -f - <<'EOF'
table inet calls_router {
  chain forward {
    type filter hook forward priority 0; policy drop;
    udp dport 4242 accept
    udp sport 4242 accept
  }
}
EOF`);
  inNs(PA, 'ip link set lo up && ip addr add 10.1.0.2/24 dev va0 && ip link set va0 up && ip route add default via 10.1.0.1');
  inNs(PB, 'ip link set lo up && ip addr add 10.2.0.2/24 dev vb0 && ip link set vb0 up && ip route add default via 10.2.0.1');
  return { PA, PB };
}

// ---- a Nebula network of two
function nebula(PA, PB) {
  const d = join(WORK, 'nebula'); mkdirSync(d);
  execFileSync(join(NEB, 'nebula-cert'), ['ca', '-name', 'calls-test', '-out-crt', join(d, 'ca.crt'), '-out-key', join(d, 'ca.key')]);
  for (const [n, ip] of [['a', '192.168.100.1/24'], ['b', '192.168.100.2/24']])
    execFileSync(join(NEB, 'nebula-cert'), ['sign', '-ca-crt', join(d, 'ca.crt'), '-ca-key', join(d, 'ca.key'), '-name', n, '-ip', ip, '-out-crt', join(d, n + '.crt'), '-out-key', join(d, n + '.key')]);
  const conf = (n, lighthouse) => `pki:
  ca: ${d}/ca.crt
  cert: ${d}/${n}.crt
  key: ${d}/${n}.key
static_host_map:
  "192.168.100.1": ["10.1.0.2:4242"]
lighthouse:
  am_lighthouse: ${lighthouse}
  interval: 60
  hosts: ${lighthouse ? '[]' : '["192.168.100.1"]'}
listen:
  host: 0.0.0.0
  port: 4242
punchy:
  punch: true
tun:
  dev: nebula1
  mtu: 1300
logging:
  level: info
firewall:
  outbound: [{ port: any, proto: any, host: any }]
  inbound: [{ port: any, proto: any, host: any }]
`;
  for (const [n, pid, lh] of [['a', PA, true], ['b', PB, false]]) {
    writeFileSync(join(d, n + '.yml'), conf(n, lh));
    const log = openSync(join(d, n + '.log'), 'w');
    procs.push(spawn('nsenter', ['-t', String(pid), '-n', join(NEB, 'nebula'), '-config', join(d, n + '.yml')], { stdio: ['ignore', log, log] }));
  }
  return d;
}

// ---- Newbound in each network
function nb(pid, inst, ...args) {
  return execFileSync('nsenter', ['-t', String(pid), '-n', 'python3', join(REPO, 'tools', 'nb.py'), inst, ...args], { encoding: 'utf8' });
}
async function instance(name, port, pid, under) {
  const dir = join(WORK, name);
  nb(pid, dir, 'make-instance', REPO, String(port), HOST, '--peer');
  nb(pid, dir, 'new-admin');
  // Reachable from the router on the network address, for this script's API calls.
  const cfg = join(dir, 'config.properties');
  writeFileSync(cfg, readFileSync(cfg, 'utf8').replace('http_address=127.0.0.1', 'http_address=0.0.0.0'));
  const log = openSync(join(dir, 'server.log'), 'w');
  procs.push(spawn('nsenter', ['-t', String(pid), '-n', join(HOST, 'target', 'release', 'newbound')], { cwd: dir, stdio: ['ignore', log, log] }));
  const api = 'http://' + under + ':' + port;
  await until(name + ' up', async () => (await fetch(api + '/app/deviceid')).ok, 60000);
  const sid = nb(pid, dir, 'session').trim();
  const n = { name, dir, port, p2p: port + 50, pid, api, page: 'http://127.0.0.1:' + port, sid };
  n.id = (await call(n, '/app/deviceid')).msg;
  return n;
}
async function call(n, path, opts = {}) {
  const r = await fetch(n.api + path, { ...opts, headers: { cookie: 'sessionid=' + n.sid, ...(opts.headers || {}) } });
  return r.json();
}

const ROOT = "Array.from(document.querySelectorAll('*')).find(e => e.CALLS)";
const st = (t) => t.eval(`(function(){var S=${ROOT}.CALLS; var c=S.call; return {phase: c&&c.phase, reason: c&&c.reason, incoming: S.incoming&&S.incoming.id}})()`);
const media = (t) => t.eval(`(async function(){var c=${ROOT}.CALLS.call; if(!c||!c.pc) return null; var s=await c.pc.getStats(), v=0, a=0, pair=null;
  s.forEach(function(x){ if(x.type=='inbound-rtp'&&x.kind=='video') v=x.framesDecoded||0; if(x.type=='inbound-rtp'&&x.kind=='audio') a=x.packetsReceived||0; });
  s.forEach(function(x){ if(x.type=='candidate-pair'&&x.nominated&&x.state=='succeeded') { var l=s.get(x.localCandidateId), r=s.get(x.remoteCandidateId); pair={local:l&&(l.address||l.ip), remote:r&&(r.address||r.ip), type:l&&l.candidateType}; } });
  return {video: v, audio: a, pair: pair};})()`);

let ok = false;
try {
  console.log('work ' + WORK + '\nout  ' + OUT);
  const { PA, PB } = await networks();
  const nd = nebula(PA, PB);
  // The tunnel is up when b can reach a's Nebula address.
  await until('the Nebula tunnel', async () => { try { inNs(PB, 'ping -c1 -W1 192.168.100.1 >/dev/null'); return true; } catch (e) { return false; } }, 40000, 1000);
  // ... and the router really passes nothing else.
  let leaked = true; try { inNs(PB, 'ping -c1 -W1 10.1.0.2 >/dev/null'); } catch (e) { leaked = false; }
  assert(!leaked, 'the router must not route between the two networks');
  console.log('ok   Nebula tunnel up; the networks are otherwise cut off from each other');

  const A = await instance('alex-home', 34611, PA, '10.1.0.2');
  const B = await instance('marc-home', 34612, PB, '10.2.0.2');
  // The peers know each other by their Nebula addresses.
  for (const [x, y, ip] of [[A, B, '192.168.100.2'], [B, A, '192.168.100.1']]) {
    const r = await call(x, '/security/setuser', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: y.id, displayname: y.name, password: 'p' + Math.random().toString(36).slice(2), groups: ['calls'], keepalive: true, address: ip, port: y.p2p }) });
    assert(r.status == 'ok', 'setuser ' + JSON.stringify(r));
  }
  nb(PA, A.dir, 'call', 'peer', 'service', 'tcp_connect', JSON.stringify({ uuid: B.id, ipaddr: '192.168.100.2', port: B.p2p }));
  await until('the peer link over Nebula', async () => ((await call(A, '/peer/peers')).data || []).some((p) => p.id == B.id && p.connected), 60000);
  console.log('ok   the Newbound peers are linked over Nebula');

  const ba = await NsBrowser.launch({ name: 'na', ns: PA }); procs.push(ba.proc);
  const bb = await NsBrowser.launch({ name: 'nb', ns: PB }); procs.push(bb.proc);
  const ta = await ba.tab(), tb = await bb.tab();
  for (const [t, n] of [[ta, A], [tb, B]]) {
    await t.cookie(n.page, 'sessionid', n.sid);
    await t.size(1280, 800);
    await t.goto(n.page + '/calls/index.html');
    await until(n.name + ' page', () => t.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
  }
  await ta.click(`[data-sel="${B.id}"]`);
  await until('the check', () => ta.eval(`(function(){var c=${ROOT}.CALLS.check[${JSON.stringify(B.id)}]; return c && c.state == 'ok'})()`), 20000);
  await ta.click('[data-call="video"]');
  await until('marc rings', async () => (await st(tb)).incoming, 20000);
  await tb.click('[data-act="accept"]');
  await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 30000);
  await until('frames both ways', async () => { const a = await media(ta), b = await media(tb); return a && b && a.video > 20 && b.video > 20 && a.audio > 20 && b.audio > 20; }, 30000);
  const pa = (await media(ta)).pair;
  console.log('     route: ' + JSON.stringify(pa));
  assert(pa && /^192\.168\.100\./.test(pa.local) && /^192\.168\.100\./.test(pa.remote), 'the call runs over the Nebula addresses: ' + JSON.stringify(pa));
  await sleep(1500);
  await ta.shot(join(OUT, 'N01-a-call-over-nebula.png')); await tb.shot(join(OUT, 'N01-b-call-over-nebula.png'));
  console.log('ok   N01 a video call between two separate networks runs over Nebula');
  await ta.click('[data-act="hangup"]');
  await until('marc sees it end', async () => (await st(tb)).phase == 'ended', 15000);
  ok = true;
} catch (e) {
  console.log('FAIL N01 ' + e.stack.split('\n').slice(0, 4).join('\n     '));
} finally {
  for (const p of procs.reverse()) { try { p.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  if (!process.env.CALLS_E2E_KEEP) rmSync(WORK, { recursive: true, force: true });
}
console.log(ok ? '\n1/1 passed' : '\n0/1 passed');
process.exit(ok ? 0 : 1);
