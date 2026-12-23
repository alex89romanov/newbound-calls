// AI notes in a call (Calls 7): the ask, the "Notes on" label, the Notes panel, Pause and Stop,
// Always allow, an older Calls, no AI installed, phone width; with a third person, the ask on
// arrival and the note-taker leaving. Three instances, three headless Chromes.
// The callnotes add-on isn't needed: the test switch calls.notes_stub plays a ready one.
//   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run-notes.sh [name filter]
import { Browser, until, sleep } from './cdp.mjs';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn, AUDIT } from './lib.mjs';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-notes-out-'));
const FILTER = process.argv[2] || '';
const WORK = mkdtempSync(join(tmpdir(), 'calls-notes-e2e-'));
mkdirSync(OUT, { recursive: true });
workIn(WORK);
const LOCAL = JSON.stringify({ model: { name: 'Llama 3.1 8B (Ollama)', online: false } });
const ONLINE = JSON.stringify({ model: { name: 'Claude (Anthropic)', online: true } });

const results = [];
async function test(name, fn) {
  if (FILTER && !name.includes(FILTER)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, 'pass', Date.now() - t0]); console.log('ok   ' + name); }
  catch (e) { results.push([name, 'FAIL', Date.now() - t0, e.message]); console.log('FAIL ' + name + '\n     ' + e.stack.split('\n').slice(0, 3).join('\n     ')); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }
async function shot(t, name) { await t.shot(join(OUT, name + '.png')); }
const notes = (t) => t.eval(`(function(){var S=${ROOT}.CALLS, c=S.call; return {st: c&&c.notes.st, by: c&&c.notes.by, ask: !!S.notesAsk,
  pill: (document.querySelector('.cl-top .cl-pill-notes, .cl-top .cl-pill-wait')||{}).textContent||'', button: !!document.querySelector('.cl-ctl [data-act="notes"]'),
  panel: !!document.querySelector('.cl-notes:not([hidden])'), banner: (document.querySelector('.cl-banner:not([hidden])')||{}).textContent||'',
  any: /notes/i.test(document.querySelector('.cl-call') ? document.querySelector('.cl-call').innerText : '')}})()`);
const audit = async (t, what) => { const r = await t.eval(AUDIT); assert(!r || !r.length, what + ': layout audit ' + JSON.stringify(r).slice(0, 400)); };

// 20 s of a 440 Hz tone, 1 s on and 0.8 s off: WAV, 16 kHz mono.
function bursts() {
  const rate = 16000, n = rate * 20, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / rate, on = (t % 1.8) < 1; b.writeInt16LE(on ? Math.round(Math.sin(2 * Math.PI * 440 * t) * 8000) : 0, 44 + i * 2); }
  return b;
}

let A, B, C, ba, bb, bc, ta, tb, tc;
// A device takes at most 6 rings a minute from one peer (CALLS-31). The suite calls B from A
// more often than that, so callUp waits when a 7th ring would be refused.
const RINGS = [];
async function ringRoom() {
  const now = Date.now(), recent = RINGS.filter((t) => now - t < 60000);
  if (recent.length >= 6) await sleep(60000 - (now - recent[recent.length - 6]) + 1000);
  RINGS.push(Date.now());
}
// A live video call from A to B, with each page's test switches set first.
async function callUp(aStore = {}, bStore = {}) {
  for (const [t, n, s] of [[ta, A, aStore], [tb, B, bStore]]) {
    await t.eval(`(function(){ ['notes_stub','no_ctl'].forEach(function(k){ localStorage.removeItem('calls.'+k); }); var s=${JSON.stringify(s)}; for (var k in s) localStorage.setItem('calls.'+k, s[k]); })()`);
    await page(t.browser || null, n, t);
  }
  await selectPeer(ta, B.id);
  await ringRoom();
  await ta.click('[data-call="video"]');
  try { await until('b to ring', async () => (await st(tb)).incoming, 15000); }
  catch (e) {
    const why = { a: await st(ta), check: await ta.eval(`${ROOT}.CALLS.check[${JSON.stringify(B.id)}]`), b: await st(tb),
      activeA: (await api(A, '/calls/active')).data, activeB: (await api(B, '/calls/active')).data, banner: (await notes(ta)).banner };
    throw new Error(e.message + ': ' + JSON.stringify(why).slice(0, 1500) + '\n     a page: ' + ta.logs.slice(-8).join(' || ').slice(0, 1500));
  }
  await tb.click('[data-act="accept"]');
  await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await sleep(3500); // both ctl channels have said hi
}
async function hangUp() {
  for (const t of [ta, tb, tc]) await t.eval(`(function(){var r=${ROOT}; var b=r.querySelector('.cl-ctl [data-act="hangup"]'); if(b) b.click(); })()`);
  await until('no call left', async () => { for (const n of [A, B, C]) if ((await api(n, '/calls/active')).data.length) return false; return true; }, 70000);
  for (const t of [ta, tb, tc]) await t.eval(`(function(){var c=${ROOT}.querySelector('[data-act="closecall"]'); if(c) c.click(); })()`);
}
// A adds `who` to the call from the People panel.
async function add(t, who) {
  await until('the People button', () => t.eval(`!!${ROOT}.querySelector('[data-act="people"]')`), 10000);
  if (!(await t.eval(`!${ROOT}.querySelector('.cl-people').hidden`))) await t.click('[data-act="people"]');
  await until('the Add button', () => t.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${who.id}"]:not([disabled])')`), 10000);
  await t.click(`[data-act="add"][data-peer="${who.id}"]`);
}
// A adds C; C answers and is asked about the notes already on.
async function addC() {
  await add(ta, C);
  await until('c rings', async () => (await st(tc)).incoming, 20000);
  await tc.click('[data-act="accept"]');
  await until('c is asked, as a late joiner', async () => (await notes(tc)).ask, 30000);
}
async function askAndAllow(always) {
  await ta.click('.cl-ctl [data-act="notes"]');
  await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
  await ta.click('[data-act="notesask"]');
  await until('b is asked', async () => (await notes(tb)).ask, 8000);
  if (always) await tb.click('[data-notes-always]');
  await tb.click('[data-act="notesallow"]');
  await until('notes on at a', async () => (await notes(ta)).st == 'on', 8000);
}

async function main() {
  console.log('work ' + WORK + '\nout  ' + OUT);
  A = await instance('alex-desktop', 34451);
  B = await instance('marc-laptop', 34452);
  C = await instance('eyevea', 34453);
  for (const [x, y] of [[A, B], [A, C], [B, C]]) { await know(x, y, ['calls']); await know(y, x, ['calls']); }
  await link(A, B); await link(A, C); await link(B, C);
  // The microphones play a tone, 1 s on and 0.8 s off (A13 cuts it at the pauses).
  const wav = join(WORK, 'bursts.wav');
  writeFileSync(wav, bursts());
  const mic = '--use-file-for-fake-audio-capture=' + wav;
  ba = await Browser.launch({ name: 'a', extra: ['--no-sandbox', mic] });
  bb = await Browser.launch({ name: 'b', extra: ['--no-sandbox', mic] });
  bc = await Browser.launch({ name: 'c', extra: ['--no-sandbox', mic] });
  ta = await page(ba, A); tb = await page(bb, B); tc = await page(bc, C);

  await test('A01 no AI installed: no trace of notes', async () => {
    await callUp();
    const a = await notes(ta), b = await notes(tb);
    assert(!a.button && !b.button && !a.any && !b.any, 'no Notes button or word: ' + JSON.stringify([a, b]));
    const v = await api(A, '/calls/about');
    assert(v.data.version == '8', 'Calls says 8: ' + JSON.stringify(v));
    await shot(ta, 'A01-a-no-ai');
    await hangUp();
  });

  await test('A02 ask everyone, allow, Notes on for both', async () => {
    await callUp({ notes_stub: LOCAL });
    assert((await notes(ta)).button && !(await notes(tb)).button, 'only A has the Notes button');
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    const pop = await ta.eval("document.querySelector('.cl-pop').innerText");
    assert(/on this device \(Whisper\)/.test(pop) && /Nothing goes online/.test(pop), 'local model: nothing online: ' + pop);
    await shot(ta, 'A02-a-popover'); await audit(ta, 'popover');
    await ta.click('[data-act="notesask"]');
    await until('b is asked', async () => (await notes(tb)).ask, 8000);
    assert(/Asking for notes · 0 of 1/.test((await notes(ta)).pill), 'a waits: ' + (await notes(ta)).pill);
    const box = await tb.eval("document.querySelector('.cl-askbox').innerText");
    assert(/alex-desktop wants AI notes/.test(box) && /Always allow alex-desktop/.test(box), 'the ask names who: ' + box);
    await shot(tb, 'A02-b-asked'); await shot(ta, 'A02-a-asking'); await audit(tb, 'ask box');
    await tb.click('[data-act="notesallow"]');
    await until('notes on at a', async () => (await notes(ta)).st == 'on', 8000);
    await until('b shows Notes on', async () => /Notes on · alex-desktop/.test((await notes(tb)).pill), 8000);
    const a = await notes(ta);
    assert(a.pill == 'Notes on' && a.panel, 'a: label and the Notes panel: ' + JSON.stringify(a));
    await shot(ta, 'A02-a-on'); await shot(tb, 'A02-b-on'); await audit(ta, 'panel');
    await tb.click('.cl-top [data-act="notesinfo"]');
    await until('b popover', () => tb.eval("!!document.querySelector('.cl-pop [data-act=\"notesstop\"]')"), 5000);
    await shot(tb, 'A02-b-info'); await tb.click('.cl-pop [data-act="closemodal"]');
  });

  await test('A03 pause and resume reach everyone', async () => {
    await ta.click('[data-act="notespause"]');
    await until('b sees paused', async () => /Notes paused/.test((await notes(tb)).pill), 5000);
    await shot(ta, 'A03-a-paused');
    await ta.click('[data-act="notespause"]');
    await until('b sees on again', async () => /Notes on/.test((await notes(tb)).pill), 5000);
  });

  await test('A04 anyone can stop the notes', async () => {
    await tb.click('.cl-top [data-act="notesinfo"]');
    await until('b popover', () => tb.eval("!!document.querySelector('.cl-pop [data-act=\"notesstop\"]')"), 5000);
    await tb.click('.cl-pop [data-act="notesstop"]');
    await until('a stops', async () => (await notes(ta)).st == 'off', 5000);
    const a = await notes(ta);
    assert(/marc-laptop stopped the notes/.test(a.banner) && !a.pill && !a.panel, 'a is told who: ' + JSON.stringify(a));
    assert(!(await notes(tb)).pill, 'no label at b');
    await shot(ta, 'A04-a-stopped');
  });

  await test('A05 one no and there are no notes', async () => {
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    await ta.click('[data-act="notesask"]');
    await until('b is asked', async () => (await notes(tb)).ask, 8000);
    await tb.click('[data-act="notesdeny"]');
    await until('a told', async () => /said no/.test((await notes(ta)).banner), 5000);
    assert((await notes(ta)).st == 'off' && (await notes(tb)).st == 'off', 'off on both');
  });

  await test('A06 Always allow skips the next ask', async () => {
    await askAndAllow(true);
    const s = await api(B, '/calls/settings');
    assert((s.data.notes_always || []).includes(A.id), 'b keeps A in notes_always: ' + JSON.stringify(s.data));
    await ta.click('[data-act="notesstop"]');
    await until('off', async () => (await notes(ta)).st == 'off' && (await notes(tb)).st == 'off', 5000);
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    await ta.click('[data-act="notesask"]');
    await until('on without asking b', async () => (await notes(ta)).st == 'on', 8000);
    assert(!(await notes(tb)).ask, 'b was not asked');
    await ta.click('[data-act="notesstop"]');
    await api(B, '/calls/notes_always', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'peer=' + A.id + '&on=false' });
    await hangUp();
  });

  await test('A07 an online model is named in the ask', async () => {
    await callUp({ notes_stub: ONLINE });
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    await ta.click('[data-act="notesask"]');
    await until('b is asked', async () => (await notes(tb)).ask, 8000);
    const box = await tb.eval("document.querySelector('.cl-askbox').innerText");
    assert(/Claude \(Anthropic\), online\. The text of the call is sent there/.test(box), 'the ask says the text goes online: ' + box);
    await shot(tb, 'A07-b-asked-online');
    await tb.click('[data-act="notesdeny"]');
    await hangUp();
  });

  await test('A08 an older Calls: notes aren’t possible', async () => {
    await callUp({ notes_stub: LOCAL }, { no_ctl: '1' });
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the reason', () => ta.eval("!!document.querySelector('.cl-pop') && /older/.test(document.querySelector('.cl-pop').innerText)"), 5000);
    assert((await notes(tb)).ask == false, 'nothing reached b');
    await shot(ta, 'A08-a-older');
    await hangUp();
  });

  await test('A09 phone width: Notes under More, the panel full screen', async () => {
    await callUp({ notes_stub: LOCAL });
    await ta.size(390, 800, true);
    await until('the narrow call bar', () => ta.eval("!!document.querySelector('.cl-ctl [data-act=\"more\"]')"), 5000);
    await ta.click('.cl-ctl [data-act="more"]');
    await until('the More sheet', () => ta.eval("!!document.querySelector('.cl-sheet [data-act=\"notes\"]')"), 5000);
    await shot(ta, 'A09-a-more');
    await ta.click('.cl-sheet [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    await shot(ta, 'A09-a-popover'); await audit(ta, 'phone popover');
    await ta.click('[data-act="notesask"]');
    await until('b is asked', async () => (await notes(tb)).ask, 8000);
    await tb.click('[data-act="notesallow"]');
    await until('notes on at a', async () => (await notes(ta)).panel, 8000);
    await shot(ta, 'A09-a-panel'); await audit(ta, 'phone panel');
    await ta.click('.cl-notes [data-act="notespanel"]');
    await sleep(300); await shot(ta, 'A09-a-label');
    await hangUp();
    await ta.size(1280, 800);
  });

  await test('A10 a newcomer is asked on arrival, with Allow or Leave call (CALLS-74)', async () => {
    await callUp({ notes_stub: LOCAL });
    await page(null, C, tc);
    await askAndAllow(false);
    await addC();
    const box = await tc.eval("document.querySelector('.cl-askbox').innerText");
    assert(/alex-desktop is taking AI notes in this call/.test(box), 'c is told notes are on: ' + box);
    assert(await tc.eval("!!document.querySelector('.cl-askbox [data-act=\"notesleave\"]') && !!document.querySelector('.cl-askbox [data-act=\"notesallow\"]')"), 'c gets Leave call and Allow: ' + box);
    assert(!(await tc.eval("!!document.querySelector('.cl-askbox [data-act=\"notesdeny\"]')")), 'no plain Don’t allow for a late joiner');
    await shot(tc, 'A10-c-asked'); await audit(tc, 'late ask box');
    await tc.click('[data-act="notesallow"]');
    await until('c shows Notes on', async () => /Notes on · alex-desktop/.test((await notes(tc)).pill), 8000);
    assert((await notes(ta)).st == 'on' && /Notes on · alex-desktop/.test((await notes(tb)).pill), 'still on at a and b');
    await shot(tc, 'A10-c-on');
  });

  await test('A11 the note-taker leaves: the notes stop for everyone (CALLS-76)', async () => {
    if ((await notes(ta)).st != 'on') throw new Error('needs A10');
    await ta.click('.cl-ctl [data-act="hangup"]');
    for (const [t, who] of [[tb, 'b'], [tc, 'c']]) {
      await until(who + ' drops the label', async () => { const x = await notes(t); return x.st == 'off' && !x.pill; }, 15000);
      try { await until(who + ' is told why', async () => /alex-desktop left, so the notes stopped\./.test((await notes(t)).banner), 5000); }
      catch (e) { throw new Error(e.message + ': ' + JSON.stringify(await notes(t))); }
    }
    assert((await st(tb)).phase == 'live' && (await st(tc)).phase == 'live', 'b and c go on talking');
    await shot(tb, 'A11-b-stopped');
    await hangUp();
  });

  await test('A12 nobody answers the ask for a minute: no notes (CALLS-69)', async () => {
    await callUp({ notes_stub: LOCAL });
    await ta.click('.cl-ctl [data-act="notes"]');
    await until('the Notes popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"notesask\"]')"), 5000);
    await ta.click('[data-act="notesask"]');
    await until('b is asked', async () => (await notes(tb)).ask, 8000);
    await sleep(50000);
    assert((await notes(ta)).st != 'on', 'still not on after 50 s');
    await until('a told b didn’t answer', async () => /marc-laptop didn’t answer, so there are no AI notes for this call\./.test((await notes(ta)).banner), 20000);
    assert((await notes(ta)).st == 'off' && !(await notes(ta)).pill, 'off at a: ' + JSON.stringify(await notes(ta)));
    await until('b’s ask goes away', async () => !(await notes(tb)).ask && !(await notes(tb)).pill, 5000);
    await shot(ta, 'A12-a-no-answer');
    await hangUp();
  });

  // AI notes N3: the note-taker's page cuts each person's sound at pauses. With the stub,
  // the pieces are counted instead of sent (Chrome's fake microphone beeps once a second).
  const pieces = (t) => t.eval(`(function(){var S=${ROOT}.CALLS, c=S.call; return c&&c.nt ? {me: S.me, sent: c.nt.sent, taps: Object.keys(c.nt.taps).length, ctx: S.ntCtx && S.ntCtx.state, wl: !!S.ntWorklet, notes: c.notes.st} : null})()`);
  await test('A13 each person’s sound is cut at pauses into pieces, none while paused', async () => {
    await callUp({ notes_stub: LOCAL });
    await askAndAllow(false);
    let last = null;
    const p = await until('pieces from both', async () => { const x = last = await pieces(ta); return x && x.sent.some((s) => s.who == x.me) && x.sent.some((s) => s.who == B.id) ? x : null; }, 20000)
      .catch((e) => { throw new Error(e.message + ': ' + JSON.stringify(last).slice(0, 600)); });
    assert(p.taps == 2, 'one tap per person: ' + p.taps);
    const mine = p.sent.filter((s) => s.who == p.me), theirs = p.sent.filter((s) => s.who == B.id);
    assert(theirs.every((s) => s.name == 'marc-laptop'), 'their pieces carry their name: ' + JSON.stringify(theirs[0]));
    assert(p.sent.every((s) => s.dur > 0 && s.dur <= 15000 && s.bytes == 44 + s.dur * 32), 'WAV, 16 kHz mono, at most 15 s: ' + JSON.stringify(p.sent.slice(0, 2)));
    assert(p.sent.some((s) => s.dur < 5000), 'cut at pauses, not only at 15 s: ' + JSON.stringify(p.sent.map((s) => s.dur)));
    assert(mine.length && theirs.length, 'both');
    await ta.click('.cl-notes [data-act="notespause"]');
    await until('paused, no taps', async () => (await pieces(ta)).taps == 0, 5000);
    const n = (await pieces(ta)).sent.length;
    await sleep(4000);
    assert((await pieces(ta)).sent.length == n, 'nothing while paused');
    await ta.click('.cl-notes [data-act="notespause"]');
    await until('tapping again', async () => (await pieces(ta)).taps == 2, 5000);
    await hangUp();
  });
}

try { await main(); }
catch (e) { console.log('SETUP FAILED: ' + e.stack); results.push(['setup', 'FAIL', 0, e.message]); }
finally {
  for (const t of [ta, tb, tc]) if (t) for (const l of t.logs.filter((l) => /EXCEPTION/.test(l))) console.log('page: ' + l);
  for (const b of [ba, bb, bc]) if (b) await b.close();
  for (const n of [A, B, C]) if (n) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  if (!process.env.CALLS_E2E_KEEP) rmSync(WORK, { recursive: true, force: true });
}
const failed = results.filter((r) => r[1] != 'pass');
console.log(`\n${results.length - failed.length}/${results.length} passed` + (failed.length ? '; failed: ' + failed.map((f) => f[0]).join(', ') : ''));
process.exit(failed.length ? 1 : 0);
