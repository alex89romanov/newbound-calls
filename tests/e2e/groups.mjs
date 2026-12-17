// End-to-end, group calls (Calls 6): three and four instances, one headless
// Chrome each, real WebRTC between every pair. G01-G10.
//
// Run it through tests/e2e/run-groups.sh (a private network namespace, as
// run.sh gives calls.mjs):
//
//   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run-groups.sh [filter]

import { Browser, until, sleep } from './cdp.mjs';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn } from './lib.mjs';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-groups-out-'));
const FILTER = process.argv[2] || '';
const WORK = mkdtempSync(join(tmpdir(), 'calls-groups-'));
mkdirSync(OUT, { recursive: true });
workIn(WORK);

const results = [];
async function test(name, fn) {
  if (FILTER && !name.includes(FILTER)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, 'pass']); console.log('ok   ' + name + '  (' + Math.round((Date.now() - t0) / 1000) + ' s)'); }
  catch (e) { results.push([name, 'FAIL', e.message]); console.log('FAIL ' + name + '\n     ' + e.stack.split('\n').slice(0, 3).join('\n     ')); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }

// Every leg of this page's call: who, connected, relayed, frames and audio packets received.
const legs = (t) => t.eval(`(async function(){var c=${ROOT}.CALLS.call; if(!c) return null; var out=[];
  for (var k in c.legs){ var L=c.legs[k], v=0, a=0;
    if (L.pc) { var s = await L.pc.getStats(); s.forEach(function(x){ if(x.type=='inbound-rtp'&&x.kind=='video') v=Math.max(v,x.framesDecoded||0); if(x.type=='inbound-rtp'&&x.kind=='audio') a=Math.max(a,x.packetsReceived||0); }); }
    out.push({peer:L.peer, name:L.name, start:!!L.start, relayed:!!L.relayed, v:v, a:a}); }
  return out;})()`);
const summary = async (t) => JSON.stringify((await legs(t) || []).map((l) => l.name + (l.relayed ? '(r)' : '') + ':' + (l.start ? 'up' : 'down') + ' v' + l.v + ' a' + l.a));
// Each page connected to each of `others`, with sound and pictures arriving on every leg.
async function allFlow(pages, n, what) {
  await until(what, async () => {
    for (const t of pages) {
      const ls = await legs(t);
      if (!ls || ls.length != n || !ls.every((l) => l.start && l.v > 20 && l.a > 20)) return false;
    }
    return true;
  }, 60000).catch(async (e) => {
    for (const t of pages) {
      console.log('     ' + (await summary(t)));
      console.log('       ' + JSON.stringify(await t.eval(`(function(){var S=${ROOT}.CALLS, c=S.call; return c && {me: S.me && S.me.slice(0,8), room: c.room, host: c.host && c.host.slice(0,8), myAt: c.myAt, roster: Object.keys(c.roster).map(function(k){return k.slice(0,8)+'@'+c.roster[k].at}), invited: Object.keys(c.invited).map(function(k){return k.slice(0,8)}), legs: Object.keys(c.legs).map(function(k){var L=c.legs[k]; return k.slice(0,8)+(L.relayed?'r':'')+(L.start?'+':'-')+'/v'+L.peerV;})}})()`)));
    }
    throw e;
  });
}
async function shot(t, name) { await t.shot(join(OUT, name + '.png')); }
// The grid: one tile per person, every other person's video playing.
const tiles = (t) => t.eval(`Array.from(${ROOT}.querySelectorAll('.cl-grid .cl-tile')).map(function(e){var v=e.querySelector('video'); return {k:e.getAttribute('data-tile'), w:v.videoWidth, cam:!e.classList.contains('camoff'), name:e.querySelector('.cl-tnm').textContent, box:[Math.round(e.offsetWidth),Math.round(e.offsetHeight)]};})`);
// Screens at 1440 and 390, with the People panel too.
async function shots(t, name) {
  if (await t.eval(`!${ROOT}.querySelector('.cl-people').hidden`)) await t.click('.cl-people [data-act="people"]');
  for (const [w, h, m] of [[1440, 900, false], [390, 844, true]]) {
    await t.size(w, h, m); await sleep(600);
    await shot(t, `${name}-${w}`);
    await t.click(w < 600 ? '[data-act="more"]' : '[data-act="people"]');
    if (w < 600) { await sleep(200); await shot(t, `${name}-${w}-more`); await t.click('.cl-sheet [data-act="people"]'); }
    await sleep(400); await shot(t, `${name}-${w}-people`);
    await t.click('.cl-people [data-act="people"]'); await sleep(200);
  }
  await t.size(1280, 800);
}
async function add(t, who) {
  if (await t.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${who.id}"]:not([disabled])') && !${ROOT}.querySelector('.cl-people').hidden`)) { await t.click(`[data-act="add"][data-peer="${who.id}"]`); return; }
  await until('the People button', () => t.eval(`!!${ROOT}.querySelector('[data-act="people"]')`), 10000);
  if (!(await t.eval(`!${ROOT}.querySelector('.cl-people').hidden`))) await t.click('[data-act="people"]');
  await until('the Add button', () => t.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${who.id}"]:not([disabled])')`), 10000);
  await t.click(`[data-act="add"][data-peer="${who.id}"]`);
}
// Pictures still arriving on every leg of every page (frame counts go up), nothing reconnecting.
async function flowing(pages, n, what, ms = 60000) {
  const base = [];
  for (const t of pages) base.push(Object.fromEntries((await legs(t) || []).map((l) => [l.peer, l.v])));
  await until(what, async () => {
    for (let i = 0; i < pages.length; i++) {
      const ls = await legs(pages[i]);
      if (!ls || ls.length != n || !ls.every((l) => l.start && l.v > (base[i][l.peer] || 0) + 30)) return false;
      if (await pages[i].eval(`Object.values(${ROOT}.CALLS.call.legs).some(function(L){return L.dropped})`)) return false;
    }
    return true;
  }, ms).catch(async (e) => { for (const t of pages) console.log('     ' + (await summary(t))); throw e; });
}
// Sound on every leg (an audio-only call has no pictures to count).
async function allSound(pages, n, what) {
  await until(what, async () => {
    for (const t of pages) { const ls = await legs(t); if (!ls || ls.length != n || !ls.every((l) => l.start && l.a > 20)) return false; }
    return true;
  }, 60000).catch(async (e) => { for (const t of pages) console.log('     ' + (await summary(t))); throw e; });
}
async function addAndJoin(t, who, tw) {
  await add(t, who);
  await until(who.name + ' rings', async () => (await st(tw)).incoming, 15000).catch(async (e) => {
    console.log('     banner: ' + await t.eval(`(${ROOT}.querySelector('.cl-banner')||{}).textContent`) + ' | their state: ' + JSON.stringify(await st(tw)) + ' | their active: ' + JSON.stringify((await api(who, '/calls/active')).data));
    console.log('     people: ' + await t.eval(`(${ROOT}.querySelector('.cl-people')||{}).textContent`));
    throw e;
  });
  await tw.click('[data-act="accept"]');
  // Joined: connected to the one who added them, and their Calls has said hi.
  await until(who.name + ' joined', () => t.eval(`(function(){var L=${ROOT}.CALLS.call.legs['${who.id}']; return !!L && !!L.start && L.peerV >= 6})()`), 20000);
}
async function three(A, B, C, ta, tb, tc, connect) {
  await connect();
  await add(ta, C);
  await until('c rings', async () => (await st(tc)).incoming, 15000);
  await tc.click('[data-act="accept"]');
  await allFlow([ta, tb, tc], 2, 'all three connected');
}
async function hangAll(pages) {
  for (const t of pages) await t.eval(`(function(){var r=${ROOT}; var b=r.querySelector('[data-act="hangup"]'); if(b) b.click(); var c=r.querySelector('[data-act="closecall"]'); if(c) c.click(); return 1})()`);
  await sleep(800);
  for (const t of pages) await t.eval(`(function(){var r=${ROOT}; var c=r.querySelector('[data-act="closecall"]'); if(c) c.click(); return 1})()`);
}

const nodes = [], browsers = [], tabs = [];
async function main() {
  console.log('work ' + WORK + '\nout  ' + OUT);
  const names = ['alex-desktop', 'marc-laptop', 'eyevea', 'studio-mac', 'kitchen-pi'];
  for (let i = 0; i < 5; i++) nodes.push(await instance(names[i], 34511 + i));
  for (const a of nodes) for (const b of nodes) if (a !== b) await know(a, b, ['calls']);
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) await link(nodes[i], nodes[j]);
  for (let i = 0; i < 5; i++) { const b = await Browser.launch({ name: 'g' + i, extra: ['--no-sandbox'] }); browsers.push(b); tabs.push(await page(b, nodes[i])); }
  const [A, B, C, D, E] = nodes, [ta, tb, tc, td, te] = tabs;
  const connect = async (kind = 'video') => {
    await selectPeer(ta, B.id);
    await ta.click(`[data-call="${kind}"]`);
    await until('b rings', async () => (await st(tb)).incoming, 15000);
    await tb.click('[data-act="accept"]');
    await until('a and b live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  };

  await test('G01 a calls b, adds c: c rings, joins, and connects to b through a', async () => {
    await connect();
    await add(ta, C);
    await until('c rings', async () => (await st(tc)).incoming, 15000);
    const inc = await tc.eval(`${ROOT}.CALLS.incoming`);
    assert(inc.room && inc.group && inc.group.members.length == 2, 'c is rung into a group with a and b: ' + JSON.stringify(inc.group));
    const what = await tc.eval(`${ROOT}.querySelector('.cl-ring-what').textContent`);
    assert(what.includes('with marc-laptop'), 'the incoming card says who else is in it: ' + what);
    await tc.click('[data-act="accept"]');
    await allFlow([ta, tb, tc], 2, 'all three connected, pictures and sound on every leg');
    const lb = await legs(tb), lc = await legs(tc);
    assert(lb.find((l) => l.peer == C.id).relayed && lc.find((l) => l.peer == B.id).relayed, 'b and c connected page to page, through a');
    const ra = (await api(A, '/calls/active')).data;
    assert(ra.length == 2 && ra.every((x) => x.room), "a's two legs Newbound rang belong to the room: " + JSON.stringify(ra.map((x) => x.room)));
    // b's server hears about the room from b's page, which tells it as soon as it learns it.
    await until("b's one leg is in the room too", async () => { const rb = (await api(B, '/calls/active')).data; return rb.length == 1 && !!rb[0].room; }, 5000);
    const ga = await tiles(ta);
    assert(ga.length == 3 && ga.filter((x) => x.k != 'me').every((x) => x.w > 0 && x.cam), "a's grid: three tiles, the other two playing video: " + JSON.stringify(ga));
    assert(new Set(ga.map((x) => x.box.join('x'))).size == 1, 'every tile the same size: ' + JSON.stringify(ga.map((x) => x.box)));
    assert((await ta.eval(`${ROOT}.querySelector('.cl-cname').textContent`)).includes('3 people'), 'the top bar says how many');
    await shots(ta, 'G01-a'); await shot(tc, 'G01-c');
    await hangAll([ta, tb, tc]);
    await until('nothing going on', async () => {
      for (const n of [A, B, C]) if ((await api(n, '/calls/active')).data.length) return false;
      return true;
    }, 70000);
    const h = (await api(A, '/calls/history?peer=')).data;
    assert(h[0].members && h[0].members.length == 2, 'one history row with both members: ' + JSON.stringify(h[0]));
  });

  await test('G02 four people: a adds c while b adds d at the same moment; all six connections come up', async () => {
    await sleep(2000);
    await connect();
    await Promise.all([add(ta, C), add(tb, D)]);
    await until('c and d ring', async () => (await st(tc)).incoming && (await st(td)).incoming, 15000);
    await Promise.all([tc.click('[data-act="accept"]'), td.click('[data-act="accept"]')]);
    await allFlow([ta, tb, tc, td], 3, 'everyone connected to everyone');
    for (const t of [ta, tb, tc, td]) console.log('     ' + (await summary(t)));
    const gd = await tiles(td);
    assert(gd.length == 4 && gd.filter((x) => x.k != 'me').every((x) => x.w > 0), "d's grid: four tiles, three playing: " + JSON.stringify(gd));
    await shots(ta, 'G02-a');
    await hangAll([ta, tb, tc, td]);
  });

  await test('G03 three people: chat and a shared screen reach everyone; a dropped network comes back', async () => {
    await sleep(2000);
    await three(A, B, C, ta, tb, tc, connect);
    // Chat: one message, everyone gets it once, with who sent it.
    await ta.click('.cl-ctl [data-act="chat"]');
    assert((await ta.eval(`${ROOT}.querySelector('.cl-chatin').placeholder`)) == 'Message everyone', 'a group chat goes to everyone');
    await ta.click('.cl-chatin'); await ta.type('Hello both'); await ta.key('Enter');
    for (const t of [tb, tc]) await until('the message arrives once, named', () => t.eval(`${ROOT}.CALLS.call.msgs.filter(function(m){return m.t=='Hello both' && m.name=='alex-desktop'}).length == 1`), 10000);
    await ta.click('.cl-chat [data-act="chat"]');
    // Share: both others see the screen big and the people in a strip.
    await ta.click('.cl-ctl [data-act="share"]');
    const shown = (t) => t.eval(`(function(){var r=${ROOT}, v=r.querySelector('.cl-screen'), g=r.querySelector('.cl-grid'); return !!v && !v.hidden && v.videoWidth > 0 && !g.hidden && g.classList.contains('strip') && g.children.length == 3})()`);
    for (const t of [tb, tc]) await until('the screen and the strip', () => shown(t), 15000);
    await sleep(600); await shot(tb, 'G03-b-sees-screen-1440');
    await tb.size(390, 844, true); await sleep(600); await shot(tb, 'G03-b-sees-screen-390'); await tb.size(1280, 800);
    await shot(ta, 'G03-a-sharing');
    await ta.click('.cl-pill');
    for (const t of [tb, tc]) await until('back to the grid', async () => !(await shown(t)) && await t.eval(`!${ROOT}.querySelector('.cl-grid').classList.contains('strip')`), 10000);
    // The network drops for 6 s and comes back: every leg, rung or relayed, reconnects.
    execSync('ip link set d0 down'); await sleep(6000); execSync('ip link set d0 up');
    await flowing([ta, tb, tc], 2, 'every leg back after the network returns', 60000);
  });

  await test('G04 leaving: a hangs up, b and c carry on at once; then b hangs up and c\'s call ends', async () => {
    await ta.click('[data-act="hangup"]');
    await until('b and c drop a straight away', async () => (await legs(tb)).length == 1 && (await legs(tc)).length == 1, 5000);
    await flowing([tb, tc], 1, 'b and c still talking', 20000);
    assert(!(await tb.eval(`${ROOT}.querySelector('.cl-cname').textContent`)).includes('alex'), 'a is gone from b\'s top bar');
    await shot(tb, 'G04-b-after-a-left');
    await tb.click('[data-act="hangup"]');
    await until('c\'s call ends', async () => (await st(tc)).phase == 'ended', 10000);
    assert((await tc.eval(`${ROOT}.querySelector('.cl-endcard h2').textContent`)).startsWith('Call ended'), 'c: "Call ended"');
    await hangAll([ta, tb, tc]);
    await until('nothing going on', async () => {
      for (const n of [A, B, C]) if ((await api(n, '/calls/active')).data.length) return false;
      return true;
    }, 70000);
  });

  await test('G05 c can\'t reach b: c leaves and says why, a sees Try again, a and b carry on', async () => {
    await sleep(2000);
    await tc.eval(`localStorage.setItem('calls.unreach', '${B.id}')`);
    try {
      await connect();
      await add(ta, C);
      await until('c rings', async () => (await st(tc)).incoming, 15000);
      await tc.click('[data-act="accept"]');
      await until('c gives up and leaves', async () => { const x = await st(tc); return x.phase == 'ended' && x.reason == 'unreachable'; }, 45000);
      const card = await tc.eval(`${ROOT}.querySelector('.cl-endcard').textContent`);
      assert(card.includes('Couldn’t join') && card.includes('marc-laptop'), 'c says why: ' + card);
      await until('a: Try again for c', () => ta.eval(`(function(){var p=${ROOT}.querySelector('.cl-people'); return !!p && !p.hidden && !!p.querySelector('[data-act="add"][data-peer="${C.id}"]') && p.textContent.includes('Try again')})()`), 10000);
      await flowing([ta, tb], 1, 'a and b carry on', 20000);
      await shot(ta, 'G05-a-try-again'); await shot(tc, 'G05-c-couldnt-join');
    } finally {
      await tc.eval(`localStorage.removeItem('calls.unreach')`);
      await hangAll([ta, tb, tc]);
    }
  });

  await test('G06 four people with video: the call is full, each camera is capped, the talker is outlined', async () => {
    await sleep(2000);
    await connect();
    await addAndJoin(ta, C, tc);
    await allFlow([ta, tb, tc], 2, 'three connected');
    await addAndJoin(ta, D, td);
    await allFlow([ta, tb, tc, td], 3, 'four connected');
    await until('people checked', () => ta.eval(`(function(){var b=${ROOT}.querySelector('.cl-people [data-act="add"][data-peer="${E.id}"]'); return !!b && b.disabled && b.closest('.cl-pp').textContent.includes('The call is full')})()`), 10000);
    // Caps: every camera sender at 600 kbit/s in a group, and what is sent stays under 700.
    const caps = await ta.eval(`(function(){var c=${ROOT}.CALLS.call, out=[]; for (var k in c.legs) c.legs[k].pc.getSenders().forEach(function(s){ if (s.track && s.track.kind=='video') { var e=(s.getParameters().encodings||[{}])[0]; out.push(e.maxBitrate||0); } }); return out;})()`);
    assert(caps.length == 3 && caps.every((b) => b == 600000), 'every camera sender capped: ' + JSON.stringify(caps));
    const sent = () => ta.eval(`(async function(){var c=${ROOT}.CALLS.call, out={}; for (var k in c.legs){ var s=await c.legs[k].pc.getStats(); s.forEach(function(x){ if(x.type=='outbound-rtp'&&x.kind=='video') out[k]=(out[k]||0)+x.bytesSent; }); } return out;})()`);
    const s0 = await sent(); await sleep(5000); const s1 = await sent();
    const kbps = Object.keys(s1).map((k) => Math.round((s1[k] - (s0[k] || 0)) * 8 / 5 / 1000));
    console.log('     camera kbit/s per leg: ' + kbps.join(', '));
    assert(kbps.length == 3 && kbps.every((x) => x <= 700), 'each camera sender at most 700 kbit/s: ' + kbps);
    // The fake microphone beeps: someone's tile gets the green outline.
    await until('a talker outlined', () => ta.eval(`!!${ROOT}.querySelector('.cl-grid .cl-tile.speak')`), 20000);
    await shot(ta, 'G06-a-four-speaking');
    await hangAll([ta, tb, tc, td]);
  });

  await test('G07 an audio-only call takes a fifth person', async () => {
    await sleep(2000);
    await connect('audio');
    for (const [n, t] of [[C, tc], [D, td], [E, te]]) await addAndJoin(ta, n, t);
    await allSound([ta, tb, tc, td, te], 4, 'five people, sound on every leg');
    assert((await ta.eval(`${ROOT}.querySelector('.cl-cname').textContent`)).includes('5 people'), 'five in the call');
    await shot(ta, 'G07-a-five-audio');
    await hangAll([ta, tb, tc, td, te]);
  });

  await test('G08 losing packets: "Your connection is struggling" shows, and goes when it stops', async () => {
    await sleep(2000);
    await three(A, B, C, ta, tb, tc, connect);
    // Everything here travels over loopback: lose a quarter of it for a while. Some machines
    // (CI runners) don't allow netem in a user namespace: then there is nothing to check.
    try { execSync('tc qdisc add dev lo root netem loss 25%', { stdio: 'ignore' }); }
    catch (e) { console.log('     note: netem is not available here; skipped'); await hangAll([ta, tb, tc]); return; }
    try {
      await until('the hint', () => ta.eval(`(function(){var b=${ROOT}.querySelector('.cl-banner'); return !!b && !b.hidden && b.textContent.includes('struggling')})()`), 40000);
      await shot(ta, 'G08-a-struggling');
    } finally { execSync('tc qdisc del dev lo root'); }
    await until('the hint goes', () => ta.eval(`(function(){var b=${ROOT}.querySelector('.cl-banner'); return !b || b.hidden || !b.textContent.includes('struggling')})()`), 30000);
    await hangAll([ta, tb, tc]);
  });

  await test('G09 saved chat: a calls b, adds c, all three chat; every device keeps it on the call\'s row, with who said what', async () => {
    await sleep(2000);
    for (const [n, t] of [[A, ta], [B, tb], [C, tc]]) {
      await api(n, '/calls/set_setting?key=save_chat&value=true');
      await t.eval(`(${ROOT}.CALLS.settings.save_chat = true, 1)`);
    }
    await three(A, B, C, ta, tb, tc, connect);
    const said = [[ta, 'From a'], [tb, 'From b'], [tc, 'From c']];
    for (const [t, text] of said) {
      await t.click('.cl-ctl [data-act="chat"]');
      await t.click('.cl-chatin'); await t.type(text); await t.key('Enter');
      await t.click('.cl-chat [data-act="chat"]');
    }
    for (const t of [ta, tb, tc]) await until('all three messages on every page', async () => (await st(t)).msgs == 3, 10000);
    // a (who started it) leaves first, so c, who was added, also has its main leg change; then b.
    const room = await ta.eval(`${ROOT}.CALLS.call.room`);
    assert(room, 'a is in a room');
    await ta.click('[data-act="hangup"]');
    await until('b and c drop a', async () => (await legs(tb)).length == 1 && (await legs(tc)).length == 1, 5000);
    await tb.click('[data-act="hangup"]');
    await until('c\'s call ends', async () => (await st(tc)).phase == 'ended', 10000);
    const names = { [A.id]: A.name, [B.id]: B.name, [C.id]: C.name };
    for (const [n, other, mine] of [[A, B, 'From a'], [B, A, 'From b'], [C, A, 'From c']]) {
      let row = null;
      await until(n.name + ': the chat on the call\'s row', async () => {
        const h = (await api(n, '/calls/history?peer=' + other.id)).data || [];
        // The call's one row has the room's id (a call this short may not have its room on b's row).
        row = h.find((r) => r.id == room && r.chat && r.chat.length == 3);
        return !!row;
      }, 10000).catch(async (e) => {
        const h = (await api(n, '/calls/history?peer=' + other.id)).data || [];
        console.log('     ' + n.name + ' rows: ' + JSON.stringify(h.map((r) => ({ id: r.id, room: r.room, result: r.result, chat: (r.chat || []).map((m) => m.t) }))));
        for (const t of [ta, tb, tc]) console.log('     page: ' + JSON.stringify(await t.eval(`(function(){var S=${ROOT}.CALLS, c=S.call; return {save: S.settings.save_chat, id: c && c.id, room: c && c.room, phase: c && c.phase, msgs: c && c.msgs.length}})()`)));
        throw e;
      });
      for (const m of row.chat) {
        if (m.t == mine) { assert(m.me === true && !m.name, n.name + ': my own message is marked as mine'); continue; }
        assert(m.me === false && m.from && names[m.from] == m.name && m.name == { 'From a': A.name, 'From b': B.name, 'From c': C.name }[m.t], n.name + ': "' + m.t + '" says who sent it, got ' + JSON.stringify(m));
      }
    }
    // c's history shows the names in the chat.
    await hangAll([ta, tb, tc]);
    await selectPeer(tc, A.id);
    await until('View chat', () => tc.eval(`!!${ROOT}.querySelector('.cl-h-chat')`), 10000);
    await tc.click('.cl-h-chat');
    await until('the chat with names', async () => JSON.stringify(await tc.eval(`Array.from(${ROOT}.querySelectorAll('.cl-drawer .cl-msg-w')).map(function(e){return e.textContent})`)) == JSON.stringify([A.name, B.name]), 5000);
    await shot(tc, 'G09-c-saved-chat');
    await tc.click('.cl-drawer [data-act="closemodal"]');
  });

  await test('G10 late answers about someone who left: b and c carry on (one used to end b\'s call)', async () => {
    await sleep(2000);
    await three(A, B, C, ta, tb, tc, connect);
    // b hears about calls only from its poll (no websocket), and every answer comes 7 s late:
    // more than one answer saying a's connection ended is on its way at once.
    await tb.eval(`(localStorage.setItem('calls.late_state', '7000'), SOCK && SOCK.close(), 1)`);
    await sleep(500);
    const room = await ta.eval(`${ROOT}.CALLS.call.room`);
    assert(room, 'a is in a room');
    // a's device leaves the room (its page says nothing over the call): the servers tell b and c.
    await api(A, '/calls/leave?room=' + encodeURIComponent(room) + '&reason=hangup');
    await until('b drops a', async () => (await legs(tb)).length == 1, 20000);
    await sleep(10000);   // the later answers about a arrive
    assert((await st(tb)).phase == 'live', 'b is still in the call with c, got ' + (await st(tb)).phase);
    await flowing([tb, tc], 1, 'b and c still talking', 20000);
    await tb.eval(`(localStorage.removeItem('calls.late_state'), 1)`);
    await hangAll([ta, tb, tc]);
  });
}

try { await main(); }
catch (e) { console.log('SETUP FAILED: ' + e.stack); results.push(['setup', 'FAIL', e.message]); }
finally {
  for (const t of tabs) for (const l of t.logs.filter((l) => /EXCEPTION/.test(l))) console.log('page: ' + l);
  for (const b of browsers) await b.close();
  for (const n of nodes) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  if (!process.env.CALLS_E2E_KEEP) rmSync(WORK, { recursive: true, force: true });
}
const failed = results.filter((r) => r[1] != 'pass');
console.log(`\n${results.length - failed.length}/${results.length} passed` + (failed.length ? '; failed: ' + failed.map((f) => f[0]).join(', ') : ''));
process.exit(failed.length ? 1 : 0);
