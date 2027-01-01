// End-to-end: two Newbound instances, two headless Chromes with a fake
// camera and microphone, real WebRTC calls between them. E01-E32.
//
// Run it through tests/e2e/run.sh, which gives it a private network
// namespace (the instances run the Peers app, whose LAN discovery must not
// reach real instances) with one extra interface for the media path.
//
//   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run.sh [filter]
//
// Screenshots and logs land in $CALLS_E2E_OUT (default: a temp folder).

import { Browser, until, sleep } from './cdp.mjs';
import { execFileSync, spawn, execSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, openSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-e2e-out-'));
const FILTER = process.argv[2] || '';
const WORK = mkdtempSync(join(tmpdir(), 'calls-e2e-'));
const MEDIA_IF = process.env.CALLS_MEDIA_IF || 'd0';
mkdirSync(OUT, { recursive: true });

import { nb, api, instance, know, link, ROOT, page, st, media, selectPeer, workIn, AUDIT } from './lib.mjs';
workIn(WORK);
async function shot(t, name) { await t.shot(join(OUT, name + '.png')); }

// ---------------------------------------------------------------- runner
const results = [];
async function test(name, fn) {
  if (FILTER && !name.includes(FILTER)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, 'pass', Date.now() - t0]); console.log('ok   ' + name); }
  catch (e) { results.push([name, 'FAIL', Date.now() - t0, e.message]); console.log('FAIL ' + name + '\n     ' + e.stack.split('\n').slice(0, 3).join('\n     ')); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }
const audit = async (t, what) => { const r = await t.eval(AUDIT); assert(!r || !r.length, what + ': layout audit ' + JSON.stringify(r).slice(0, 400)); };
function ip(cmd) { execSync('ip ' + cmd); }

let A, B, ba, bb, ta, tb;
async function reset() {
  // Back to the list on both pages, no call left over.
  for (const t of [ta, tb]) {
    await t.eval(`(function(){var r=${ROOT}; if(r.CALLS.call){ var b=r.querySelector('[data-act="hangup"],[data-act="closecall"]'); if(b) b.click(); var c=r.querySelector('[data-act="closecall"]'); if(c) c.click(); } if(r.CALLS.incoming){ var d=r.querySelector('[data-act="decline"]'); if(d) d.click(); } })()`);
  }
  await sleep(600);
  await until('no call left', async () => {
    const x = await api(A, '/calls/active'), y = await api(B, '/calls/active');
    return x.data.length == 0 && y.data.length == 0;
  }, 70000);
}

async function main() {
  console.log('work ' + WORK + '\nout  ' + OUT);
  A = await instance('alex-desktop', 34411);
  B = await instance('marc-laptop', 34412);
  await know(A, B, ['calls']); await know(B, A, ['calls']);
  await link(A, B);
  ba = await Browser.launch({ name: 'a', extra: ['--no-sandbox'] });
  bb = await Browser.launch({ name: 'b', extra: ['--no-sandbox'] });
  ta = await page(ba, A); tb = await page(bb, B);

  await test('E01 a video call connects both ways', async () => {
    await selectPeer(ta, B.id);
    await shot(ta, 'E01-a-peer');
    await ta.click('[data-call="video"]');
    await until('b to ring', async () => (await st(tb)).incoming, 15000);
    await sleep(300); await shot(tb, 'E01-b-incoming'); await shot(ta, 'E01-a-calling');
    await tb.click('[data-act="accept"]');
    await until('a live', async () => (await st(ta)).phase == 'live', 20000);
    await until('b live', async () => (await st(tb)).phase == 'live', 20000);
    await until('video frames both ways', async () => {
      const ma = await media(ta), mb = await media(tb);
      return ma && mb && ma.video > 20 && mb.video > 20 && ma.audio > 20 && mb.audio > 20 && ma.remoteW > 0 && mb.remoteW > 0;
    }, 20000);
    const ma = await media(ta);
    console.log('     route a: ' + JSON.stringify(ma.pair));
    assert(ma.pair && ma.pair.type == 'host', 'a direct host route, no relay: ' + JSON.stringify(ma.pair));
    const t1 = await ta.eval("document.querySelector('.cl-ctime').textContent");
    await sleep(2500);
    const t2 = await ta.eval("document.querySelector('.cl-ctime').textContent");
    assert(t1 != t2, 'the call clock runs: ' + t1 + ' then ' + t2);
    await shot(ta, 'E01-a-live'); await shot(tb, 'E01-b-live');
  });

  await test('E02 chat crosses the call', async () => {
    await ta.click('[data-act="chat"]');
    await ta.click('.cl-chatin'); await ta.type('Hello from Alex'); await ta.key('Enter');
    await until('b gets the message', async () => (await st(tb)).msgs == 1, 10000);
    assert((await st(tb)).unread == 1, 'b sees it as unread');
    await shot(tb, 'E02-b-unread');
    await tb.click('[data-act="chat"]');
    await tb.click('.cl-chatin'); await tb.type('Hi! <b>not bold</b>'); await tb.key('Enter');
    await until('a gets the reply', async () => (await st(ta)).msgs == 2, 10000);
    const txt = await ta.eval("Array.from(document.querySelectorAll('.cl-msg-t')).map(e=>e.innerHTML).join('|')");
    assert(txt.includes('&lt;b&gt;'), 'chat is text, never HTML: ' + txt);
    await shot(ta, 'E02-a-chat'); await shot(tb, 'E02-b-chat');
  });

  await test('E03 mute and camera off', async () => {
    await ta.click('[data-act="mic"]'); await ta.click('[data-act="cam"]');
    const s = await ta.eval(`(function(){var c=${ROOT}.CALLS.call; return {mic: c.stream.getAudioTracks()[0].enabled, cam: c.stream.getVideoTracks()[0].enabled}})()`);
    assert(!s.mic && !s.cam, 'tracks off: ' + JSON.stringify(s));
    await shot(ta, 'E03-a-muted');
    await ta.click('[data-act="mic"]'); await ta.click('[data-act="cam"]');
  });

  await test('E04 hang up: both see it end, both histories have it', async () => {
    await ta.click('[data-act="hangup"]');
    await until('b ended', async () => (await st(tb)).phase == 'ended', 10000);
    const sa = await st(ta), sb = await st(tb);
    assert(sa.reason == 'ended' && sb.reason == 'ended', JSON.stringify([sa, sb]));
    await shot(ta, 'E04-a-ended'); await shot(tb, 'E04-b-ended');
    const ha = await api(A, '/calls/history?peer=' + B.id), hb = await api(B, '/calls/history?peer=' + A.id);
    assert(ha.data[0].result == 'answered' && ha.data[0].dir == 'out', JSON.stringify(ha.data[0]));
    assert(hb.data[0].result == 'answered' && hb.data[0].dir == 'in', JSON.stringify(hb.data[0]));
    await ta.click('[data-act="closecall"]'); await tb.click('[data-act="closecall"]');
    await sleep(500); await shot(ta, 'E04-a-history');
  });

  await test('E05 decline', async () => {
    await reset();
    await selectPeer(tb, A.id);
    await tb.click('[data-call="audio"]');
    await until('a rings', async () => (await st(ta)).incoming, 15000);
    await shot(ta, 'E05-a-incoming-audio');
    await ta.click('[data-act="decline"]');
    await until('b sees declined', async () => (await st(tb)).reason == 'declined', 10000);
    await shot(tb, 'E05-b-declined');
    await tb.click('[data-act="closecall"]');
  });

  await test('E06 two tabs ring, the first to answer gets it', async () => {
    await reset();
    const tb2 = await page(bb, B, await bb.newTab());
    await selectPeer(ta, B.id);
    await ta.click('[data-call="audio"]');
    await until('both b tabs ring', async () => (await st(tb)).incoming && (await st(tb2)).incoming, 15000);
    await tb2.click('[data-act="accept"]');
    await until('tab 1 stops ringing', async () => !(await st(tb)).incoming, 15000);
    await until('a live', async () => (await st(ta)).phase == 'live', 20000);
    assert(!(await st(tb)).phase, 'tab 1 has no call');
    await ta.click('[data-act="hangup"]');
    await until('tab 2 ended', async () => (await st(tb2)).phase == 'ended', 10000);
    await tb2.send('Page.close');
  });

  await test('E07 no answer', async () => {
    await reset();
    // Marc is on his list, not on Alex's page, so the missed call stays unseen.
    await tb.eval(`(function(){var r=${ROOT}; var e=r.querySelector('.nb-hdr-title a'); if (e) e.click();})()`);
    // A short ring for this test only; the page reads it when it loads.
    await ta.eval("localStorage.setItem('calls.ring_ms','8000')");
    ta = await page(ba, A, ta);
    try {
    await selectPeer(ta, B.id);
    await ta.click('[data-call="video"]');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await until('a gives up (ring_ms 8 s here)', async () => (await st(ta)).reason == 'no_answer', 20000);
    await until('b stops ringing', async () => !(await st(tb)).incoming, 10000);
    await shot(ta, 'E07-a-noanswer');
    await sleep(500);
    const row = (await api(B, '/calls/peers')).data.find((p) => p.id == A.id);
    assert(row.missed >= 1, 'b has a missed call: ' + JSON.stringify(row));
    await ta.click('[data-act="closecall"]');
    await sleep(500); await shot(tb, 'E07-b-missed-badge');
    } finally {
      await ta.eval("localStorage.removeItem('calls.ring_ms')");
      ta = await page(ba, A, ta);
    }
  });

  await test('E08 "Can call me" off: the caller is told, nothing rings', async () => {
    await reset();
    await selectPeer(tb, A.id);
    await tb.click('[data-act="allow"]');
    await until('switch off', async () => !(await api(B, '/calls/peers')).data.find((p) => p.id == A.id).allow, 10000);
    await shot(tb, 'E08-b-switch-off');
    await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
    await selectPeer(ta, B.id);
    const s = await ta.eval(`${ROOT}.CALLS.check[${JSON.stringify(B.id)}].state`);
    assert(s == 'not_allowed', 'a sees not_allowed: ' + s);
    assert(await ta.eval(`document.querySelector('[data-call="video"]').disabled`), 'buttons disabled');
    await shot(ta, 'E08-a-not-allowed');
    await tb.click('[data-act="allow"]');
    await until('switch on', async () => (await api(B, '/calls/peers')).data.find((p) => p.id == A.id).allow, 10000);
  });

  await test('E09 audio only answer of a video call', async () => {
    await reset();
    await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
    await selectPeer(ta, B.id);
    await ta.click('[data-call="video"]');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="accept-audio"]');
    await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
    await until('b sees a; a gets sound', async () => { const mb = await media(tb), ma = await media(ta); return mb.video > 10 && ma.audio > 10; }, 20000);
    const camOff = await tb.eval("document.querySelector('[data-act=\"cam\"]').disabled");
    assert(camOff, "b's camera button is off: it answered without the camera");
    await sleep(800); await shot(tb, 'E09-b-audio-only'); await shot(ta, 'E09-a-no-video');
  });

  await test('E10 reconnect after the media path drops (Phase 2)', async () => {
    await reset();
    await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
    await selectPeer(ta, B.id);
    await ta.click('[data-call="video"]');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="accept"]');
    await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
    // Take the media address away, then back.
    ip(`addr del 10.77.0.1/24 dev ${MEDIA_IF}`);
    await until('a reconnecting', async () => (await st(ta)).phase == 'reconnecting', 20000);
    await shot(ta, 'E10-a-reconnecting');
    await sleep(2000);
    ip(`addr add 10.77.0.1/24 dev ${MEDIA_IF}`);
    await until('a live again', async () => (await st(ta)).phase == 'live', 30000);
    await until('b live again', async () => (await st(tb)).phase == 'live', 30000);
    const v0 = (await media(tb)).video;
    await until('frames flow again', async () => (await media(tb)).video > v0 + 10, 15000);
    await ta.click('[data-act="hangup"]');
    await until('b ended', async () => (await st(tb)).phase == 'ended', 10000);
  });

  await test('E11 no route: the call ends with the plain reason (Phase 2)', async () => {
    await reset();
    ip(`addr del 10.77.0.1/24 dev ${MEDIA_IF}`); // only loopback left: no candidate pair can work
    try {
      await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
      await selectPeer(ta, B.id);
      await ta.click('[data-call="audio"]');
      await until('b rings', async () => (await st(tb)).incoming, 15000);
      await tb.click('[data-act="accept"]');
      try { await until('a gives up: no_route', async () => (await st(ta)).reason == 'no_route', 40000); }
      catch (e) { throw new Error(e.message + ' a=' + JSON.stringify(await st(ta)) + ' b=' + JSON.stringify(await st(tb)) + ' am=' + JSON.stringify(await media(ta).catch(() => null))); }
      await shot(ta, 'E11-a-no-route');
      const txt = await ta.eval("document.querySelector('.cl-endcard').innerText");
      assert(/Nebula/.test(txt), 'the reason names Nebula: ' + txt);
      await until('b ends too', async () => (await st(tb)).phase == 'ended', 30000);
      const ha = await api(A, '/calls/history?peer=' + B.id);
      assert(ha.data[0].result == 'failed', 'history says it could not connect: ' + JSON.stringify(ha.data[0]));
    } finally { ip(`addr add 10.77.0.1/24 dev ${MEDIA_IF}`); }
  });

  await test('E12 phone width: one pane at a time, call screen fits', async () => {
    await reset();
    await ta.size(390, 844, true);
    await ta.eval(`(function(){var r=${ROOT}; var e=r.querySelector('.nb-hdr-title a'); if (e) e.click();})()`);
    await sleep(400); await shot(ta, 'E12-a-phone-list');
    await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
    await selectPeer(ta, B.id);
    await shot(ta, 'E12-a-phone-peer');
    await ta.click('[data-call="video"]');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="accept"]');
    await until('a live', async () => (await st(ta)).phase == 'live', 20000);
    await sleep(1500); await shot(ta, 'E12-a-phone-call');
    // A narrow call area: Chat is under More.
    await ta.click('[data-act="more"]'); await sleep(200); await shot(ta, 'E12-a-phone-more');
    await ta.click('.cl-sheet [data-act="chat"]'); await sleep(300); await shot(ta, 'E12-a-phone-chat');
    const over = await ta.eval("document.documentElement.scrollWidth > window.innerWidth");
    assert(!over, 'no sideways scrolling at 390 px');
    await ta.click('.cl-chat [data-act="chat"]');
    await ta.click('[data-act="hangup"]');
    await ta.size(1280, 800);
  });

  await test('E13 the Peers dashboard Call tile places a call', async () => {
    await reset();
    // Adding a dashboard control needs admin rights on that peer: Marc makes
    // Alex an admin on his device, as two partners' devices usually are.
    await know(B, A, ['admin']);
    const tp = await ba.newTab();
    await tp.cookie(A.base, 'sessionid', A.sid);
    await tp.size(1440, 900);
    await tp.goto(A.base + '/peer/index.html?view=list');
    // Older Peers: a list row [data-peer]; Peers' Flat view (core 6816e41b
    // on): a row of the kit's table, marked data-nb-focus="row-<id>".
    const row = `[data-peer="${B.id}"], tr[data-nb-focus="row-${B.id}"]`;
    await until('the peer list', () => tp.eval(`!!document.querySelector('${row}')`), 20000);
    await tp.click(row);
    await until('the panel', () => tp.eval("!!document.querySelector('.navbar-hudtab-dash')"), 20000);
    await sleep(800);
    await tp.click('.navbar-hudtab-dash');
    await sleep(500);
    // Headless Chrome blocks notifications, so current Newbound shows its
    // Alerts banners under the header ("blocked alerts", then "turn on
    // alerts?"), and Peers' side panel sits under them, ⋯ included. Close
    // them first, as a person would.
    for (let i = 0; i < 5; i++) {
      const more = await tp.eval(`(function(){var x=Array.from(document.querySelectorAll('button.nba-bb')).find(function(x){return /^(OK|Not now)$/.test(x.textContent.trim())}); if(!x) return false; x.click(); return true;})()`);
      if (!more) break;
      await sleep(400);
    }
    await tp.click('.morebutton');
    await sleep(400);
    // Older Peers: a .hudaddcontrol button; the kit's ⋯ menu (ui.rowMenu):
    // a menu item "Add control…".
    await until('Add control in ⋯', () => tp.eval(`(function(){var e=document.querySelector('.hudaddcontrol')||Array.from(document.querySelectorAll('.nb-tmenu [role=menuitem]')).find(function(x){return /^Add control/.test(x.textContent)}); if(e) e.id='e2e-add-control'; return !!e})()`), 10000);
    await tp.click('#e2e-add-control');
    try { await until('Call in Add Control', () => tp.eval(`(function(){var e=Array.from(document.querySelectorAll('.add-ctl-item')).find(function(x){return x.dataset.type=='calls:tile'}); if(e) e.id='e2e-add-call'; return !!e})()`), 20000); }
    catch (e) {
      await tp.shot(join(OUT, 'E13-fail.png'));
      const avail = await api(A, '/peer/remote/' + B.id + '/app/read?lib=runtime&id=controls_available');
      const popup = await tp.eval("(document.querySelector('.add-control-popup')||{}).innerText");
      throw new Error(e.message + ' | remote read: ' + JSON.stringify(avail).slice(0, 300) + ' | popup: ' + popup);
    }
    await sleep(300); await tp.shot(join(OUT, 'E13-add-control.png'));
    await tp.click('#e2e-add-call');
    await until('the tile, ready', () => tp.eval("(function(){var b=document.querySelector('.clt-btn[data-kind=\"video\"]'); return b && !b.disabled})()"), 20000);
    await sleep(500); await tp.shot(join(OUT, 'E13-dashboard-tile.png'));
    const label = await tp.eval("document.querySelector('.clt-label').textContent");
    assert(label == 'Call ' + B.name, 'tile names the peer: ' + label);
    // Wait until the Add Control popup's backdrop is gone and the button itself is under the pointer.
    const TOP = "(function(){var b=document.querySelector('.clt-btn[data-kind=\"video\"]'); var r=b.getBoundingClientRect(); var e=document.elementFromPoint(r.left+r.width/2, r.top+r.height/2); return b.contains(e) ? 'ok' : (e ? e.tagName+'.'+e.className+' z='+getComputedStyle(e).zIndex : 'none')})()";
    // Seen 2026-12-01 on master 518ca62f in headless Chrome: after Add
    // Control closes, the Peers page leaves its .greyedout backdrop up (it
    // does the same for Peers' own Reboot tile, so it is not this tile's).
    // Not ours to fix: the test hides it and goes on.
    if ((await tp.eval(TOP)) != 'ok' && await tp.eval("!!document.querySelector('.greyedout')")) {
      console.log('     note: the Peers page left its backdrop up after Add Control; hiding it');
      await tp.eval("document.querySelectorAll('.greyedout').forEach(function(e){ e.style.display='none'; })");
      await sleep(300);
    }
    // On a Newbound with Alerts, its first-visit "Turn on alerts" card sits fixed at the top centre
    // and can cover the tile, depending on when it appears. Answer it as a person would: Not now.
    const notNow = () => tp.eval(`(function(){var b=document.querySelector('.nba-card [data-nba="notnow"]'); if (b) { b.click(); return 1; } return 0;})()`);
    try { await until('the tile button is clickable', async () => { await notNow(); await tp.shot(join(OUT, 'E13-dashboard-tile.png')); return (await tp.eval(TOP)) == 'ok'; }, 15000, 400); }
    catch (e) { throw new Error(e.message + '; on top: ' + await tp.eval(TOP)); }
    const before = (await (await fetch(`http://127.0.0.1:${ba.port}/json/list`)).json()).map((x) => x.id);
    await tp.click('.clt-btn[data-kind="video"]');
    const opened = await until('Calls opens in a new tab', async () => {
      const l = await (await fetch(`http://127.0.0.1:${ba.port}/json/list`)).json();
      return l.find((x) => x.type == 'page' && !before.includes(x.id) && /calls\/index\.html/.test(x.url));
    }, 15000);
    await until('b rings', async () => (await st(tb)).incoming, 30000);
    await tb.click('[data-act="accept"]');
    await until('b live', async () => (await st(tb)).phase == 'live', 20000);
    const hb = await api(A, '/calls/active');
    assert(hb.data.length == 1 && hb.data[0].kind == 'video', 'the tile placed a video call: ' + JSON.stringify(hb.data));
    await tb.click('[data-act="hangup"]');
    await until('ended at a', async () => (await api(A, '/calls/active')).data.length == 0, 15000);
    await fetch(`http://127.0.0.1:${ba.port}/json/close/${opened.id}`);
    await tp.ws.close();
  });

  await test('E14 an end card on screen does not block the next call', async () => {
    await reset();
    await know(B, A, ['calls']);
    await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
    await selectPeer(ta, B.id);
    await ta.click('[data-call="audio"]');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="decline"]');
    await until('a shows the declined card', async () => (await st(ta)).reason == 'declined', 10000);
    // Alex leaves the card up. Marc calls back.
    await selectPeer(tb, A.id);
    await tb.click('[data-call="audio"]');
    await until('a rings over the old card', async () => (await st(ta)).incoming, 15000);
    await ta.click('[data-act="accept"]');
    await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
    await tb.click('[data-act="hangup"]');
    await until('a ended', async () => (await st(ta)).phase == 'ended', 10000);
  });

  await test('E15 calls still work after the live-update connection drops', async () => {
    await reset();
    await ta.eval("SOCK && SOCK.close()"); // as after a laptop sleep or a Newbound restart
    await sleep(500);
    await selectPeer(tb, A.id);
    await tb.click('[data-call="video"]');
    try { await until('a rings without events (poll)', async () => (await st(ta)).incoming, 15000); }
    catch (e) { throw new Error(e.message + ' | A active: ' + JSON.stringify(await api(A, '/calls/active')) + ' | B state: ' + JSON.stringify(await st(tb)) + ' | SOCK=' + await ta.eval('SOCK ? SOCK.readyState : null') + ' | ws logs: ' + ta.logs.filter(function(l){ return /ebsocket|EXC/.test(l); }).slice(-6).join(' / ')); }
    await ta.click('[data-act="accept"]');
    await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
    await tb.click('[data-act="hangup"]');
    await until('a learns it ended without events', async () => (await st(ta)).phase == 'ended', 15000);
    ta = await page(ba, A, ta); // a fresh page gets its websocket back
  });

  await test('E16 a plain link cannot start a call by itself', async () => {
    await reset();
    const tl = await ba.newTab();
    await tl.cookie(A.base, 'sessionid', A.sid);
    await tl.goto(A.base + '/calls/index.html#call=' + B.id + '&kind=video');
    await until('the page', () => tl.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
    await sleep(3000);
    assert(!(await st(tl)).phase, 'no call was placed');
    assert(await tl.eval(`${ROOT}.CALLS.sel == ${JSON.stringify(B.id)}`), 'the peer is open');
    assert((await api(B, '/calls/active')).data.length == 0, 'nothing rang');
    await tl.ws.close();
  });

  await test('E17 signed out: the page sends you to Log In', async () => {
    // Cookies are per host name: the tests sign in on 127.0.0.1, so a tab
    // on "localhost" has no session.
    const tn = await ba.newTab();
    const u = new URL(A.base); u.hostname = u.hostname == 'localhost' ? '127.0.0.1' : 'localhost';
    await tn.goto(u.origin + '/calls/index.html');
    await until('the login page', async () => (await tn.eval('location.pathname')) == '/app/login.html', 15000);
    await tn.ws.close();
  });

  await test('E18 nothing picked: the right side says "Pick a peer on the left to call them."', async () => {
    const tp = await ba.newTab();
    await tp.cookie(A.base, 'sessionid', A.sid);
    await tp.goto(A.base + '/calls/index.html');
    await until('the page', () => tp.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
    await until('the hint', async () => (await tp.eval(`(${ROOT}.querySelector('.cl-main .cl-first p') || {}).textContent`)) == 'Pick a peer on the left to call them.', 10000);
    await tp.ws.close();
  });

  // ---- ring anywhere: calls.ring, a plugin on the ⌂ home control
  await homeSlot(B);
  // Calls registers its plugin a moment after start (its init timer).
  await until('Calls to register its plugin', () => existsSync(join(B.dir, 'runtime', 'dev', 'plugins.json')), 30000);
  const ringPage = async (path) => {
    const t = await bb.newTab();
    await t.cookie(B.base, 'sessionid', B.sid); await t.size(1280, 800);
    await t.goto(B.base + path);
    try { await until('the ring listener on ' + path, () => t.eval('!!window.NB_CALLS_RING'), 20000); }
    catch (e) {
      console.log('     ring page: slot ' + await t.eval("document.querySelectorAll('.nb-home-plugins').length") + ', mounted ' + await t.eval("Array.from(document.querySelectorAll('[data-nb-plugin]')).map(e=>e.getAttribute('data-nb-plugin')).join(',')") + ', registry ' + JSON.stringify(await t.eval('typeof NB_PLUGINS != "undefined" ? NB_PLUGINS : null')) + ', url ' + await t.eval('location.href'));
      console.log('     logs: ' + t.logs.slice(-12).join(' || ').slice(0, 2000));
      throw e;
    }
    t.targetId = (await (await fetch(`http://127.0.0.1:${bb.port}/json/list`)).json()).find((x) => x.type == 'page' && x.url.endsWith(path)).id;
    return t;
  };
  const rs = (t) => t.eval('window.NB_CALLS_RING.state()');
  const banner = (t) => t.eval(`(function(){var e=document.querySelector('.cr-root .cr'); return e ? e.className + ' | ' + e.textContent : ''})()`);
  const aCalls = async (kind) => {
    await selectPeer(ta, B.id);
    await ta.click(`[data-call="${kind}"]`);
  };
  const tr = await ringPage('/security/index.html');

  await test('E19 a call rings on another Newbound page; Answer opens Calls and connects', async () => {
    await reset();
    await aCalls('video');
    await until('the banner', async () => (await banner(tr)).includes('Video call'), 15000);
    assert((await banner(tr)).includes('alex-desktop'), 'the caller is named: ' + await banner(tr));
    assert((await st(tb)).incoming, 'the Calls tab rings too, with its own card');
    await sleep(400); await shot(tr, 'E19-b-banner');
    const before = await bb.pageIds();
    await tr.click('.cr-root [data-cr="answer"]');
    const tc = await bb.opened(before);
    await until('the new Calls tab answers', async () => { try { return (await st(tc)).phase == 'live'; } catch (e) { return false; } }, 25000);
    await until('a live', async () => (await st(ta)).phase == 'live', 20000);
    await until('the old Calls tab stops ringing', async () => !(await st(tb)).incoming, 10000);
    assert(!(await banner(tr)), 'the banner is gone');
    await shot(tc, 'E19-b-answered');
    await ta.click('[data-act="hangup"]');
    await until('b ended', async () => (await st(tc)).phase == 'ended', 10000);
    await bb.closeTab(tc);
  });

  await test('E20 Decline on the banner', async () => {
    await reset();
    await aCalls('audio');
    await until('the banner', async () => (await banner(tr)).includes('Audio call'), 15000);
    assert(!(await tr.eval(`!!document.querySelector('.cr-root [data-cr="audio"]')`)), 'no "Audio only" for an audio call');
    await tr.click('.cr-root [data-cr="decline"]');
    await until('a sees declined', async () => (await st(ta)).reason == 'declined', 10000);
    await until('"Call declined"', async () => (await banner(tr)).includes('Call declined'), 5000);
    await shot(tr, 'E20-b-declined');
    await until('the note fades', async () => !(await banner(tr)), 6000);
    await ta.click('[data-act="closecall"]');
  });

  await test('E21 stop ringing here, then a missed call with Call back (on the kit\'s header, a banner in the spot under it)', async () => {
    await reset();
    // On a page with the kit's header (kit v5) the missed call is a banner in
    // the spot under the header (DESIGN.md §X.12), not the floating card. A
    // second page (Applications) shows it too, and drops it when Call back is
    // pressed in the first.
    const tk = await ringPage('/app/index.html');
    const spot = (t) => t.eval(`(function(){var s=document.querySelector('.nb-slot'); var b=s&&!s.hidden&&Array.from(s.children).find(function(e){return !e.hidden}); return b ? b.className + ' | ' + b.textContent + ' | ' + Array.from(b.querySelectorAll('button')).map(function(x){return x.getAttribute('aria-label')||x.textContent}).join(',') : ''})()`);
    const kit = await tr.eval('!!(document.body.ui && document.body.ui.topBanner && document.body.ui.slot.el())');
    const missed = async (t) => kit ? /Missed video call from alex-desktop · \d\d:\d\d/.test(await spot(t)) : (await banner(t)).includes('Missed video call');
    await aCalls('video');
    await until('the banner', async () => (await banner(tr)).includes('Video call'), 15000);
    await tr.click('.cr-root [data-cr="ignore"]');
    await until('the banner hides', async () => !(await banner(tr)), 5000);
    await until('it stops ringing on the other page too', async () => !(await banner(tk)), 5000);
    assert((await rs(tr)).cur, 'still ringing for the caller');
    assert((await st(ta)).phase == 'calling', 'the caller isn’t told');
    await ta.click('[data-act="hangup"]');  // the caller gives up
    await until('the missed call', () => missed(tr), 10000);
    await until('the missed call on the other page', () => missed(tk), 10000);
    if (kit) {
      const sp = await spot(tr);
      assert(/Call back,Dismiss$/.test(sp), 'Call back and ✕: ' + sp);
      assert(!(await banner(tr)), 'no floating card where the spot is: ' + await banner(tr));
    }
    else console.log('     note: this Newbound has no spot under the header (kit v5); the card shows');
    await shot(tr, 'E21-b-missed');
    const before = await bb.pageIds();
    await tr.click(kit ? '.nb-slot .cr-top-missed .nb-banner-acts button' : '.cr-root [data-cr="callback"]');
    const tc = await bb.opened(before);
    await until('a rings back', async () => (await st(ta)).incoming, 20000);
    assert(!(await missed(tr)) && !(await banner(tr)), 'the missed call is gone');
    await until('the other page drops it too', async () => !(await missed(tk)), 5000);
    await bb.closeTab(tk);
    await ta.click('[data-act="decline"]');
    await until('the call back ends', async () => { try { return (await st(tc)).reason == 'declined'; } catch (e) { return false; } }, 10000);
    await bb.closeTab(tc);
  });

  await test('E22 answered in the Calls tab: the banner says so and goes', async () => {
    await reset();
    await aCalls('audio');
    await until('the banner', async () => (await banner(tr)).includes('Audio call'), 15000);
    await until('b rings', async () => (await st(tb)).incoming, 10000);
    await tb.click('[data-act="accept"]');
    await until('"Answered in another tab"', async () => (await banner(tr)).includes('Answered in another tab'), 10000);
    await until('the note fades', async () => !(await banner(tr)), 6000);
    await ta.click('[data-act="hangup"]');
    await until('b ended', async () => (await st(tb)).phase == 'ended', 10000);
    await tb.click('[data-act="closecall"]');
  });

  await test('E23 one tab plays the ringtone; Mute on one page silences every page', async () => {
    await reset();
    const tr2 = await ringPage('/app/index.html');
    await aCalls('video');
    await until('both banners', async () => (await banner(tr)).includes('Video call') && (await banner(tr2)).includes('Video call'), 15000);
    await sleep(800);
    const ringing = (await rs(tr)).ringing + (await rs(tr2)).ringing;
    assert(ringing <= 1, 'at most one page plays the ringtone, got ' + ringing);
    await tr.click('.cr-root [data-cr="mute"]');
    await until('the other page shows muted', () => tr2.eval(`(document.querySelector('.cr-root [data-cr="mute"]')||{}).getAttribute && document.querySelector('.cr-root [data-cr="mute"]').getAttribute('aria-pressed') == 'true'`), 5000);
    assert(!(await rs(tr)).ringing && !(await rs(tr2)).ringing, 'no page rings after Mute');
    assert((await banner(tr2)).includes('ringing silently'), 'it says so');
    await shot(tr2, 'E23-b-muted');
    await tr2.size(390, 844, true); await sleep(400); await shot(tr2, 'E23-b-phone-width');
    const fit = await tr2.eval(`(function(){var r=document.querySelector('.cr-root .cr').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth + 1})()`);
    assert(fit, 'the banner fits a phone-width page');
    await tr2.size(1280, 800);
    await tr2.click('.cr-root [data-cr="decline"]');
    await until('a sees declined', async () => (await st(ta)).reason == 'declined', 10000);
    await ta.click('[data-act="closecall"]');
    await bb.closeTab(tr2);
  });

  await test('E24 the notification\'s hand-off: a new Calls tab answers a call waiting in the cache', async () => {
    // What the service worker does when no Calls tab is open: it leaves the
    // answer in the Cache and opens Calls (a notification click can't be
    // scripted, so this test leaves the answer itself).
    await reset();
    const reg = await tr.eval(`navigator.serviceWorker.register('../calls/sw.js', { scope: '../calls/' }).then(function(r){ return r.scope; })`);
    assert(/\/calls\/$/.test(reg), 'the service worker registers from any page: ' + reg);
    await aCalls('video');
    await until('the banner', async () => (await banner(tr)).includes('Video call'), 15000);
    const id = (await rs(tr)).cur.id;
    await tr.eval(`caches.open('calls').then(function(c){ return c.put('/calls/handoff', new Response(JSON.stringify({ id: ${JSON.stringify(id)}, kind: 'audio', at: Date.now() }))); })`);
    const tc = await bb.newTab();
    await tc.cookie(B.base, 'sessionid', B.sid);
    await tc.goto(B.base + '/calls/index.html');
    await until('it answers, audio only', async () => { try { const s = await st(tc); return s.phase == 'live' || s.phase == 'connecting'; } catch (e) { return false; } }, 20000);
    assert(await tc.eval(`${ROOT}.CALLS.call.audioOnly === true`), 'answered as audio only');
    await until('a live', async () => (await st(ta)).phase == 'live', 20000);
    await ta.click('[data-act="hangup"]');
    await until('b ended', async () => (await st(tc)).phase == 'ended', 10000);
    await tc.ws.close();
  });

  await test('E25 a stale hand-off answers nothing', async () => {
    await reset();
    await aCalls('audio');
    await until('the banner', async () => (await banner(tr)).includes('Audio call'), 15000);
    const id = (await rs(tr)).cur.id;
    await tr.eval(`localStorage.setItem('calls.handoff', JSON.stringify({ id: ${JSON.stringify(id)}, kind: 'audio', at: Date.now() - 60000 }))`);
    const tc = await bb.newTab();
    await tc.cookie(B.base, 'sessionid', B.sid);
    await tc.goto(B.base + '/calls/index.html');
    await until('the page', () => tc.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
    await sleep(2500);
    assert(!(await st(tc)).phase, 'no call was answered');
    assert((await st(ta)).phase == 'calling', 'still ringing at the caller');
    await ta.click('[data-act="hangup"]');
    await tc.ws.close();
  });

  // ---- Newbound's Alerts (mraiser/newbound#76): only on a Newbound that has them
  await test('E26 Alert settings lists Calls; "Incoming calls" off: no banner on other pages, Calls still rings', async () => {
    try { await until('Alerts on the page', () => tr.eval('!!window.NBAlerts && window.NBAlerts.kinds().length > 0'), 10000); }
    catch (e) { console.log('     note: this Newbound has no Alerts; nothing to check'); return; }
    const kinds = await tr.eval(`NBAlerts.kinds().filter(k => k.app == 'calls').map(k => k.kind + '=' + k.what + (k.rings ? ' (rings)' : '')).join(', ')`);
    assert(kinds == 'calls.ring=Incoming calls (rings), calls.missed=Missed calls', 'Calls\' kinds: ' + kinds);
    // A peer may ring 6 times a minute (P13), and E19–E25 just used them up.
    await sleep(61000);
    // E25's call left a missed-call card: clear it, so a banner below means a ring.
    await tr.eval(`(function(){ var x = document.querySelector('.cr-root [data-cr="dismiss"]') || document.querySelector('.nb-slot .cr-top-missed .nb-banner-x'); if (x) x.click(); })()`);
    await until('no card', async () => !(await banner(tr)), 5000);
    await tr.eval(`new Promise(r => NBAlerts.setKind('calls.ring', false, r))`);
    try {
      await reset();
      await aCalls('audio');
      try { await until('b rings in Calls', async () => (await st(tb)).incoming, 15000); }
      catch (e) { console.log('     a: ' + JSON.stringify(await st(ta)) + ' | b: ' + JSON.stringify(await st(tb))); throw e; }
      await sleep(3500);   // a few of the banner's checks
      assert(!(await banner(tr)), 'no banner: ' + await banner(tr));
      assert(!(await rs(tr)).cur, 'not ringing on the page');
      await ta.click('[data-act="hangup"]');
      await until('b stops ringing', async () => !(await st(tb)).incoming, 10000);
    } finally {
      await tr.eval(`new Promise(r => NBAlerts.setKind('calls.ring', true, r))`);
    }
    // Back on: it rings again.
    await reset();
    await aCalls('audio');
    await until('the banner', async () => (await banner(tr)).includes('Audio call'), 15000);
    await ta.click('[data-act="hangup"]');
    await until('the banner goes', async () => !(await banner(tr)).includes('Audio call'), 10000);
  });

  // ---- Calls 6: the ctl channel (share screen, groups and recording build on it)
  const cv = (t, expr) => t.eval(`(function(){var c=${ROOT}.CALLS.call; return c ? (${expr}) : null})()`);
  async function liveVideoCall() {
    await reset();
    await aCalls('video');
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="accept"]');
    await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  }

  await test('E27 Calls 6 on both sides: a track added mid-call travels over ctl, not the signal door', async () => {
    await liveVideoCall();
    await until('both know the other is Calls 6', async () => (await cv(ta, 'c.peerV')) >= 6 && (await cv(tb, 'c.peerV')) >= 6, 10000);
    const id = (await st(ta)).id;
    const sig0 = (await api(A, '/calls/state?id=' + id)).data.signal;
    assert((await cv(tb, 'c.remote.getVideoTracks().length')) == 1, 'b has one remote video track to begin with');
    await ta.eval(`(function(){var c=${ROOT}.CALLS.call; var cv=document.createElement('canvas'); cv.width=320; cv.height=180; var g=cv.getContext('2d'), n=0;
      window.__e27 = setInterval(function(){ g.fillStyle = (n++ % 2) ? '#f0a63c' : '#56a3d9'; g.fillRect(0, 0, 320, 180); }, 100);
      var s = cv.captureStream(10); c.pc.addTrack(s.getVideoTracks()[0], s); return 1})()`);
    // A second stream is kept apart from the camera (it's how a shared screen arrives).
    await until('b receives the new stream', async () => (await cv(tb, 'Object.keys(c.extra).length')) == 1, 10000);
    assert((await cv(tb, 'c.remote.getVideoTracks().length')) == 1, "the camera's stream is unchanged");
    await until('frames on the new track', async () => (await tb.eval(`(async function(){var c=${ROOT}.CALLS.call, s=await c.pc.getStats(), n=0; s.forEach(function(x){ if(x.type=='inbound-rtp'&&x.kind=='video') n++; }); return n})()`)) >= 2, 10000);
    const sig1 = (await api(A, '/calls/state?id=' + id)).data.signal;
    assert(sig1 == sig0, 'no renegotiation went through the signal door: ' + sig0 + ' then ' + sig1);
    assert((await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 'the call stays live');
    await ta.eval('clearInterval(window.__e27)');
    await ta.click('[data-act="hangup"]');
  });

  await test('E28 against an older Calls (no ctl): the call works and the newer side knows', async () => {
    await tb.eval("localStorage.setItem('calls.no_ctl', '1')");
    try {
      await liveVideoCall();
      await until('a counts b as older (no hi within 3 s)', async () => (await cv(ta, 'c.peerV')) === 0, 8000);
      assert((await cv(tb, 'c.ctl')) === null, 'b plays an older Calls: no ctl channel');
      await until('video frames both ways', async () => { const ma = await media(ta), mb = await media(tb); return ma.video > 20 && mb.video > 20; }, 20000);
      assert((await cv(ta, 'c.negPending')) === false, 'nothing waits to renegotiate');
      if (await ta.eval("!!document.querySelector('.cl-ctl [data-act=\"share\"]')")) {
        await ta.click('.cl-ctl [data-act="share"]');
        await until('a says why it can\'t share', async () => /older/.test(await ta.eval("(document.querySelector('.cl-banner:not([hidden])')||{}).textContent||''")), 5000);
        assert((await cv(ta, 'c.share')) === null, 'nothing is shared');
        await shot(ta, 'E28-a-older');
      }
      await ta.click('[data-act="hangup"]');
    } finally {
      await tb.eval("localStorage.removeItem('calls.no_ctl')");
    }
  });

  await test('E29 share screen: B sees it big beside the cameras; stop, share again, stop from the browser bar', async () => {
    await liveVideoCall();
    await until('both on Calls 6', async () => (await cv(ta, 'c.peerV')) >= 6 && (await cv(tb, 'c.peerV')) >= 6, 10000);
    const bScreen = () => tb.eval(`(function(){var r=${ROOT}, v=r.querySelector('.cl-screen'), c=r.CALLS.call; return {present: r.querySelector('.cl-call').classList.contains('present'), shown: !!v && !v.hidden, w: v ? v.videoWidth : 0, mine: v && c && v.srcObject && v.srcObject.id, cam: c && c.remote && c.remote.getVideoTracks().length, camEl: c && r.querySelector('.cl-remote').srcObject === c.remote, pill: (r.querySelector('.cl-pill')||{}).textContent||''}})()`);
    await ta.click('.cl-ctl [data-act="share"]');
    await until('a shares', async () => (await cv(ta, 'c.share')) == 'me', 10000);
    await until('b shows the screen big', async () => { const x = await bScreen(); return x.present && x.shown && x.w > 0; }, 15000);
    let x = await bScreen();
    assert(x.cam == 1 && x.camEl, "b keeps a's camera in its own place: " + JSON.stringify(x));
    assert(x.pill.includes('is sharing'), 'b says who is sharing: ' + x.pill);
    assert(await ta.eval("!!document.querySelector('.cl-mine') && document.querySelector('.cl-call').classList.contains('present')"), "a sees the you're-sharing card");
    assert(await tb.eval("document.querySelector('.cl-ctl [data-act=\"share\"]').disabled"), "b's Share waits: one screen at a time");
    await sleep(800); await shot(ta, 'E29-a-sharing'); await shot(tb, 'E29-b-sees-screen');
    await tb.size(390, 800); await ta.size(390, 800); await sleep(600);
    await shot(tb, 'E29-b-phone-width'); await shot(ta, 'E29-a-phone-width');
    await tb.size(1280, 800); await ta.size(1280, 800); await sleep(300);
    const tx1 = await cv(ta, 'c.pc.getTransceivers().length');
    // Stop from the pill in the top bar.
    await ta.click('.cl-pill');
    await until('b back to the camera', async () => { const y = await bScreen(); return !y.present && !y.shown; }, 10000);
    assert((await cv(ta, 'c.screen')) === null, "a's screen capture stopped");
    // Share again: the same sending slot, no new SDP lines.
    await ta.click('.cl-ctl [data-act="share"]');
    await until('b shows it again', async () => { const y = await bScreen(); return y.present && y.shown && y.w > 0; }, 15000);
    assert((await cv(ta, 'c.pc.getTransceivers().length')) == tx1, 'no new transceiver on the second share');
    // The browser's own "Stop sharing" bar ends the track.
    await ta.eval(`(function(){var t=${ROOT}.CALLS.call.screen.getVideoTracks()[0]; t.stop(); t.dispatchEvent(new Event('ended')); return 1})()`);
    await until('b back again', async () => { const y = await bScreen(); return !y.present && !y.shown; }, 10000);
    assert((await cv(ta, 'c.share')) === null && !(await ta.eval("!!document.querySelector('.cl-mine')")), 'a is back to the call');
    assert((await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 'the call stays live');
    await ta.click('[data-act="hangup"]');
  });

  await test('E30 Settings lists each Always allow, and Remove takes it away', async () => {
    await reset();
    const form = { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'peer=' + A.id + '&on=true' };
    await api(B, '/calls/rec_always', form); await api(B, '/calls/notes_always', form);
    const allowed = async () => (await api(B, '/calls/settings')).data;
    await tb.click('.nb-hdr-gear');
    // Calls settings is the kit's drawer, at the page's end (outside Calls' own element)
    await until('two rows in Always allowed', () => tb.eval(`document.querySelectorAll('.nb-drawer .cl-always [data-act="unallow"]').length == 2`), 8000);
    const list = await tb.eval(`document.querySelector('.nb-drawer .cl-always').innerText`);
    assert(/alex-desktop/.test(list) && /Records calls without asking you/.test(list) && /Takes AI notes without asking you/.test(list), 'who and what: ' + list);
    await sleep(300); await shot(tb, 'E30-b-settings'); await audit(tb, 'Settings with Always allowed');
    await tb.size(390, 800); await sleep(400);
    await shot(tb, 'E30-b-settings-phone'); await audit(tb, 'Settings at phone width');
    await tb.size(1280, 800); await sleep(300);
    // Remove the recording one: the notes one stays, and the keyboard lands on it.
    await tb.click('.cl-always [data-act="unallow"][data-kind="rec"]');
    await until('rec_always empty on B', async () => { const d = await allowed(); return d.rec_always.length == 0 && d.notes_always.length == 1; }, 8000);
    assert(await tb.eval(`document.activeElement && document.activeElement.dataset.act == 'unallow' && document.activeElement.dataset.kind == 'notes'`), 'focus moves to the next Remove');
    await tb.click('.cl-always [data-act="unallow"][data-kind="notes"]');
    await until('notes_always empty on B', async () => (await allowed()).notes_always.length == 0, 8000);
    const empty = await tb.eval(`document.querySelector('.nb-drawer .cl-always').innerText`);
    assert(/^No one\./.test(empty), 'the empty list says so: ' + empty);
    assert(await tb.eval(`document.activeElement && document.activeElement.dataset.act == 'clear'`), 'focus goes to the next button down');
    await tb.click('.nb-drawer .nb-drawer-h .nb-ib');
  });

  await test('E32 Settings › Recordings says whether FFmpeg is here; About FFmpeg opens the kit notice', async () => {
    await reset();
    const d = (await api(B, '/calls/notices')).data;
    const found = d.items.some((i) => i.id == 'ffmpeg');
    // the link needs the kit's Made by others (ui.version 11); an older Newbound shows the line alone
    const kit11 = await tb.eval("!!(document.body.ui && typeof document.body.ui.madeByOthers == 'function')");
    await tb.click('.nb-hdr-gear');
    const sect = `[...document.querySelectorAll('.nb-drawer .cl-sect')].find((s) => (s.querySelector('.lbl') || {}).textContent == 'Recordings')`;
    await until('the Recordings line', () => tb.eval(`!!(${sect})`), 8000);
    const text = await tb.eval(`(${sect}).querySelector('.cl-text').textContent`);
    assert(found ? /^Uses FFmpeg, found on this device\./.test(text) : /^FFmpeg isn’t on this device\. .*Calls never installs it for you\.$/.test(text), 'the line follows notices (found: ' + found + '): ' + text);
    const link = await tb.eval(`!!(${sect}).querySelector('[data-act="aboutffmpeg"]')`);
    assert(link == (found && kit11), 'About FFmpeg only with FFmpeg and kit v11: link ' + link + ', found ' + found + ', kit11 ' + kit11);
    await sleep(300); await shot(tb, 'E32-b-recordings');
    if (link) {
      await tb.click('.nb-drawer [data-act="aboutffmpeg"]');
      await until('the notice', () => tb.eval(`!!document.querySelector('.nb-mbo-drawer .nb-mbo-item[data-id="ffmpeg"]')`), 8000);
      await sleep(300); await shot(tb, 'E32-b-about-ffmpeg'); await audit(tb, 'About FFmpeg');
      await tb.key('Escape');
      await until('the keyboard back on ⚙', () => tb.eval("!!document.activeElement && document.activeElement.classList.contains('nb-hdr-gear')"), 5000);
    } else {
      await tb.click('.nb-drawer .nb-drawer-h .nb-ib');
    }
  });

  await test('E31 phone width: the call banner is one line when it fits, and keeps its button', async () => {
    await tb.eval("localStorage.setItem('calls.no_ctl', '1')");
    const box = (t) => t.eval(`(function(){var b=${ROOT}.querySelector('.cl-banner'); if (!b || b.hidden) return null; var r=b.getBoundingClientRect(), x=b.querySelector('.cl-banner-t'), k=b.querySelector('button'), kr=k&&k.getBoundingClientRect();
      return {h: Math.round(r.height), w: Math.round(r.width), l: r.left, r: r.right, vw: innerWidth, text: b.textContent, cut: !!x && x.scrollWidth > x.clientWidth + 1, btn: k ? {l: kr.left, r: kr.right, h: Math.round(kr.height), cut: k.scrollWidth > k.clientWidth + 1} : null}})()`);
    const put = (t, html) => t.eval(`(function(){var b=${ROOT}.querySelector('.cl-banner'); b.hidden=false; b.innerHTML=${JSON.stringify(html)}; return 1})()`);
    try {
      await liveVideoCall();
      await until('a counts b as older', async () => (await cv(ta, 'c.peerV')) === 0, 8000);
      await ta.size(390, 800); await sleep(500);
      // A real note, the longest there is with a short name: share with an older Calls (Share is under More here).
      if (await ta.eval(`!!${ROOT}.querySelector('.cl-ctl [data-act="share"]')`)) await ta.click('.cl-ctl [data-act="share"]');
      else { await ta.click('.cl-ctl [data-act="more"]'); await until('the More sheet', () => ta.eval(`!!${ROOT}.querySelector('.cl-sheet [data-act="share"]')`), 5000); await ta.click('.cl-sheet [data-act="share"]'); }
      await until('the note', async () => /older/.test((await box(ta) || {}).text || ''), 5000);
      let b = await box(ta);
      await shot(ta, 'E31-a-long-note-phone');
      assert(b.l >= 0 && b.r <= b.vw && !b.cut, 'inside the screen, every word shown: ' + JSON.stringify(b));
      assert(b.w >= b.vw - 32 - 1 && b.h <= 55, 'longer than a phone is wide: the whole width, then two lines at most: ' + JSON.stringify(b));
      // The struggling hint with its button (the page shows it after 10 s of loss; its markup, here).
      await put(ta, '<span class="cl-banner-t">Your connection is struggling.</span><button class="cl-link" data-act="cam">Turn off your camera?</button>');
      b = await box(ta);
      await shot(ta, 'E31-a-struggling-phone');
      assert(b.h == 32, 'one line, 32 px, with the button: ' + JSON.stringify(b));
      assert(b.btn && !b.btn.cut && b.btn.h <= 22 && b.btn.l >= b.l && b.btn.r <= b.r, 'the whole button shows, on one line: ' + JSON.stringify(b));
      for (const text of ['marc-laptop left, so the notes stopped.', 'Everyone allowed it. Taking notes.', 'Connection dropped. Reconnecting…']) {
        await put(ta, '<span class="cl-banner-t">' + text + '</span>');
        b = await box(ta);
        assert(b.h == 32 && b.l >= 0 && b.r <= b.vw, 'one line: ' + JSON.stringify(b));
      }
      await ta.size(1280, 800);
      await ta.click('[data-act="hangup"]');
    } finally {
      await tb.eval("localStorage.removeItem('calls.no_ctl')");
      await ta.size(1280, 800);
    }
  });
}

// Newbound before the app:home plugin slot (mraiser/newbound, claude/plugin-empty-selector)
// has nothing in ⌂ a plugin can mount into; add it on this throwaway instance.
async function homeSlot(n) {
  const f = join(n.dir, 'data', 'app', 'lqjg', 'sq1a', '03ef', '4542', 'lqjgsq1a03ef45425nf.html');
  const html = readFileSync(f, 'utf8');
  if (html.includes('nb-home-plugins')) return;
  const old = html.trim();
  const out = nb(n.dir, 'call', 'dev', 'code', 'patch_control_facet', JSON.stringify({ lib: 'app', ctl: 'home', facet: 'html', old_snippet: old, new_snippet: old + "<span class='nb-home-plugins' hidden></span>", base: '', label: 'test: plugin slot', author: '', nn_sessionid: '' }));
  if (!/"status":"ok"/.test(out)) throw new Error('home slot: ' + out);
}

try { await main(); }
catch (e) { console.log('SETUP FAILED: ' + e.stack); results.push(['setup', 'FAIL', 0, e.message]); }
finally {
  for (const t of [ta, tb]) if (t) for (const l of t.logs.filter((l) => /EXCEPTION/.test(l))) console.log('page: ' + l);
  for (const b of [ba, bb]) if (b) await b.close();
  for (const n of [A, B]) if (n) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  if (!process.env.CALLS_E2E_KEEP) rmSync(WORK, { recursive: true, force: true });
}
const failed = results.filter((r) => r[1] != 'pass');
console.log(`\n${results.length - failed.length}/${results.length} passed` + (failed.length ? '; failed: ' + failed.map((f) => f[0]).join(', ') : ''));
process.exit(failed.length ? 1 : 0);
