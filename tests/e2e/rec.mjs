// Recording a call (Calls 8): the ask, the REC label on every page, one "no", Always allow,
// a newcomer asked on arrival, an older Calls, phone width; then the file itself (R08-R11).
// Three instances, three headless Chromes, real WebRTC.
//   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run-rec.sh [name filter]
import { Browser, until, sleep } from './cdp.mjs';
import { mkdtempSync, mkdirSync, rmSync, readdirSync, existsSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn, AUDIT } from './lib.mjs';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-rec-out-'));
const FILTER = process.argv[2] || '';
const WORK = mkdtempSync(join(tmpdir(), 'calls-rec-e2e-'));
mkdirSync(OUT, { recursive: true });
workIn(WORK);

const results = [];
async function test(name, fn) {
  if (FILTER && !name.includes(FILTER)) return;
  const t0 = Date.now();
  try { await fn(); results.push([name, 'pass', Date.now() - t0]); console.log('ok   ' + name + '  (' + Math.round((Date.now() - t0) / 1000) + ' s)'); }
  catch (e) { results.push([name, 'FAIL', Date.now() - t0, e.message]); console.log('FAIL ' + name + '\n     ' + e.stack.split('\n').slice(0, 3).join('\n     ')); }
}
function assert(c, msg) { if (!c) throw new Error(msg); }
async function shot(t, name) { await t.shot(join(OUT, name + '.png')); }
const audit = async (t, what) => { const r = await t.eval(AUDIT); assert(!r || !r.length, what + ': layout audit ' + JSON.stringify(r).slice(0, 400)); };
// What a page shows about recording.
const rec = (t) => t.eval(`(function(){var S=${ROOT}.CALLS, c=S.call; return {st: c&&c.rec.st, by: c&&c.rec.by, file: c&&c.rec.file, ask: S.recAsk ? (S.recAsk.late ? 'late' : 'ask') : '',
  pill: (document.querySelector('.cl-top .cl-pill-rec, .cl-top .cl-pill-wait')||{}).textContent||'',
  button: (document.querySelector('.cl-ctl [data-act="rec"]')||{}).disabled === false,
  banner: (document.querySelector('.cl-banner:not([hidden])')||{}).textContent||''}})()`);
const recFiles = (n) => { const d = join(n.dir, 'runtime', 'calls', 'recordings'); return existsSync(d) ? readdirSync(d).filter((f) => /\.(webm|mp4)$/.test(f)) : []; };

let A, B, C, ba, bb, bc, ta, tb, tc;
const PAGES = () => [[ta, A], [tb, B], [tc, C]];
// Fresh pages with each one's test switches, then a live video call from A to B.
async function callUp(stores = {}) {
  // Nobody is always allowed from an earlier test.
  for (const [x, y] of [[A, B], [A, C], [B, A], [B, C], [C, A], [C, B]])
    await api(x, '/calls/rec_always', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'peer=' + y.id + '&on=false' });
  for (const [t, n] of PAGES()) {
    const s = stores[n.name] || {};
    await t.eval(`(function(){ ['no_ctl','rec_mode'].forEach(function(k){ localStorage.removeItem('calls.'+k); }); var s=${JSON.stringify(s)}; for (var k in s) localStorage.setItem('calls.'+k, s[k]); })()`);
    await page(null, n, t);
  }
  await selectPeer(ta, B.id);
  await ta.click('[data-call="video"]');
  await until('b to ring', async () => (await st(tb)).incoming, 15000);
  await tb.click('[data-act="accept"]');
  await until('both live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await sleep(3500); // both ctl channels have said hi
}
async function hangUp() {
  for (const [t] of PAGES()) await t.eval(`(function(){var r=${ROOT}; var b=r && r.querySelector('.cl-ctl [data-act="hangup"]'); if(b) b.click(); })()`);
  await until('no call left', async () => {
    for (const n of [A, B, C]) if ((await api(n, '/calls/active')).data.length) return false;
    return true;
  }, 70000);
  for (const [t] of PAGES()) await t.eval(`(function(){var r=${ROOT}; var c=r && r.querySelector('[data-act="closecall"]'); if(c) c.click(); })()`);
}
// A opens Record, picks a mode, asks everyone.
async function askToRecord(mode = 'av') {
  await ta.click('.cl-ctl [data-act="rec"]');
  await until('the Record popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
  await ta.click(`.cl-pop input[data-recmode][value="${mode}"]`);
  await ta.click('[data-act="recask"]');
}
async function add(t, who) {
  await until('the People button', () => t.eval(`!!${ROOT}.querySelector('[data-act="people"]')`), 10000);
  if (!(await t.eval(`!${ROOT}.querySelector('.cl-people').hidden`))) await t.click('[data-act="people"]');
  await until('the Add button', () => t.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${who.id}"]:not([disabled])')`), 10000);
  await t.click(`[data-act="add"][data-peer="${who.id}"]`);
}

// The newest recording in A's history with `peer`, once rec_stop has put it there (and ffmpeg had a moment).
async function newestRecording(n, peer, after = 0) {
  let rec = null;
  await until('the recording in the history', async () => {
    const h = await api(n, '/calls/history?peer=' + peer.id);
    for (const row of h.data || []) for (const r of row.recordings || []) if (r.start >= after && (!rec || r.start > rec.start)) rec = r;
    return !!rec && rec.bytes > 0;
  }, 30000);
  await sleep(2500);
  rec.path = join(n.dir, 'runtime', 'calls', 'recordings', rec.file);
  return rec;
}
let FFPROBE = true;
try { execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch (e) { FFPROBE = false; }
// The file's streams (video, audio), length and video frames, from ffprobe; null without it.
function probe(path) {
  if (!FFPROBE) return null;
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,nb_read_frames:format=duration', '-of', 'json', path]).toString());
  const v = (j.streams || []).find((s) => s.codec_type == 'video');
  return { streams: (j.streams || []).map((s) => s.codec_type), dur: +(j.format && j.format.duration) || 0, frames: v ? +v.nb_read_frames || 0 : 0 };
}
async function recordFor(mode, secs) {
  await askToRecord(mode);
  await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
  await tb.click('[data-act="recallow"]');
  await until('REC at a', async () => (await rec(ta)).st == 'on', 8000);
  const t0 = Date.now();
  await sleep(secs * 1000);
  return t0;
}

async function main() {
  console.log('work ' + WORK + '\nout  ' + OUT);
  A = await instance('alex-desktop', 34410);
  B = await instance('marc-laptop', 34411);
  C = await instance('eyevea', 34412);
  for (const [x, y] of [[A, B], [A, C], [B, C]]) { await know(x, y, ['calls']); await know(y, x, ['calls']); }
  await link(A, B); await link(A, C); await link(B, C);
  ba = await Browser.launch({ name: 'a', extra: ['--no-sandbox'] });
  bb = await Browser.launch({ name: 'b', extra: ['--no-sandbox'] });
  bc = await Browser.launch({ name: 'c', extra: ['--no-sandbox'] });
  ta = await page(ba, A); tb = await page(bb, B); tc = await page(bc, C);

  await test('R01 ask everyone, all allow: REC on every page', async () => {
    await callUp();
    const v = await api(A, '/calls/about');
    assert(v.data.version == '8', 'Calls says 8: ' + JSON.stringify(v));
    assert((await rec(ta)).button && (await rec(tb)).button, 'both can record');
    await ta.click('.cl-ctl [data-act="rec"]');
    await until('the Record popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
    const pop = await ta.eval("document.querySelector('.cl-pop').innerText");
    assert(/Audio \+ video/.test(pop) && /Audio only/.test(pop) && /Video only/.test(pop) && /Saved on this device only/.test(pop), 'the three modes: ' + pop);
    await shot(ta, 'R01-a-menu'); await audit(ta, 'Record popover');
    await ta.click('[data-act="recask"]');
    await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
    assert(/Asking to record · 0 of 1 allowed/.test((await rec(ta)).pill), 'a waits: ' + (await rec(ta)).pill);
    const box = await tb.eval("document.querySelector('.cl-askbox').innerText");
    assert(/alex-desktop wants to record this call/.test(box) && /Audio and video\./.test(box) && /Always allow alex-desktop/.test(box), 'the ask names who and what: ' + box);
    assert(await tb.eval("document.activeElement && document.activeElement.dataset.act == 'recallow'"), 'Allow has the focus');
    await shot(tb, 'R01-b-asked'); await shot(ta, 'R01-a-asking'); await audit(tb, 'ask box');
    await tb.click('[data-act="recallow"]');
    await until('REC at a', async () => /^REC \d+:\d\d$/.test((await rec(ta)).pill), 8000);
    await until('REC at b', async () => (await rec(tb)).pill == 'alex-desktop is recording', 8000);
    const a = await rec(ta);
    assert(a.st == 'on' && /^[\w-]+-1\.webm$/.test(a.file), 'a records into a file: ' + JSON.stringify(a));
    assert(!(await rec(tb)).button, 'b can’t start a second recording');
    assert(recFiles(A).includes(a.file) && recFiles(B).length == 0, 'the file is on A only: ' + recFiles(A) + ' / ' + recFiles(B));
    await shot(ta, 'R01-a-rec'); await shot(tb, 'R01-b-rec'); await audit(ta, 'recording');
    await ta.click('.cl-ctl [data-act="rec"]');
    await until('off on both', async () => (await rec(ta)).st == 'off' && (await rec(tb)).st == 'off', 8000);
    assert(/Recording saved/.test((await rec(ta)).banner), 'a: saved: ' + (await rec(ta)).banner);
    assert(/stopped recording/.test((await rec(tb)).banner), 'b is told: ' + (await rec(tb)).banner);
    assert(!(await rec(tb)).pill, 'no label at b');
  });

  await test('R02 one no: nothing starts, the toast names who', async () => {
    const before = recFiles(A).length;
    await askToRecord('a');
    await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
    assert(/Audio only\./.test(await tb.eval("document.querySelector('.cl-askbox').innerText")), 'b is told it’s audio only');
    await tb.click('[data-act="recdeny"]');
    await until('a told', async () => /marc-laptop said no/.test((await rec(ta)).banner), 5000);
    assert((await rec(ta)).st == 'off' && (await rec(tb)).st == 'off' && !(await rec(ta)).pill, 'off on both');
    assert(recFiles(A).length == before, 'no file was made');
    await shot(ta, 'R02-a-no');
  });

  await test('R03 Always allow skips the next ask', async () => {
    await askToRecord();
    await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
    await tb.click('[data-rec-always]');
    await tb.click('[data-act="recallow"]');
    await until('REC at a', async () => (await rec(ta)).st == 'on', 8000);
    const s = await api(B, '/calls/settings');
    assert((s.data.rec_always || []).includes(A.id), 'b keeps A in rec_always: ' + JSON.stringify(s.data));
    await ta.click('[data-act="recstop"]'); // the REC label stops it too
    await until('off', async () => (await rec(ta)).st == 'off' && (await rec(tb)).st == 'off', 5000);
    await askToRecord();
    await until('on without asking b', async () => (await rec(ta)).st == 'on', 8000);
    assert(!(await rec(tb)).ask && (await rec(tb)).pill == 'alex-desktop is recording', 'b was not asked, and sees REC');
    await ta.click('.cl-ctl [data-act="rec"]');
    await until('off', async () => (await rec(ta)).st == 'off', 5000);
    await api(B, '/calls/rec_always', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'peer=' + A.id + '&on=false' });
    await tb.eval(`${ROOT}.CALLS.settings.rec_always = []`);
  });

  await test('R04 a newcomer is asked on arrival, and REC shows for all three', async () => {
    await askToRecord();
    await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
    await tb.click('[data-act="recallow"]');
    await until('REC at a', async () => (await rec(ta)).st == 'on', 8000);
    await add(ta, C);
    await until('c rings', async () => (await st(tc)).incoming, 20000);
    await tc.click('[data-act="accept"]');
    await until('c is asked, as a late joiner', async () => (await rec(tc)).ask == 'late', 30000);
    const box = await tc.eval("document.querySelector('.cl-askbox').innerText");
    assert(/alex-desktop is recording this call/.test(box) && /Leave call/.test(box), 'the late ask offers Leave: ' + box);
    await shot(tc, 'R04-c-asked');
    await tc.click('[data-act="recallow"]');
    await until('REC on c', async () => (await rec(tc)).pill == 'alex-desktop is recording', 8000);
    assert(/^REC /.test((await rec(ta)).pill) && (await rec(tb)).pill == 'alex-desktop is recording', 'and still on a and b');
    await shot(tc, 'R04-c-rec'); await shot(ta, 'R04-a-rec-three');
    await hangUp();
  });

  await test('R05 an older Calls: recording isn’t possible', async () => {
    await callUp({ 'marc-laptop': { no_ctl: '1' } });
    await ta.click('.cl-ctl [data-act="rec"]');
    await until('the reason', () => ta.eval("!!document.querySelector('.cl-pop') && /older/.test(document.querySelector('.cl-pop').innerText)"), 5000);
    assert((await rec(tb)).ask == '', 'nothing reached b');
    await shot(ta, 'R05-a-older');
    await ta.click('.cl-pop [data-act="closemodal"]');
    await hangUp();
  });

  await test('R06 phone width: Record under More', async () => {
    await callUp();
    await ta.size(390, 800, true);
    await until('the narrow call bar', () => ta.eval("!!document.querySelector('.cl-ctl [data-act=\"more\"]')"), 5000);
    await ta.click('.cl-ctl [data-act="more"]');
    await until('the More sheet', () => ta.eval("!!document.querySelector('.cl-sheet [data-act=\"rec\"]')"), 5000);
    await shot(ta, 'R06-a-more'); await audit(ta, 'More sheet');
    await ta.click('.cl-sheet [data-act="rec"]');
    await until('the Record popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
    await shot(ta, 'R06-a-menu'); await audit(ta, 'phone popover');
    await ta.click('[data-act="recask"]');
    await until('b is asked', async () => (await rec(tb)).ask == 'ask', 8000);
    await tb.click('[data-act="recallow"]');
    await until('REC at a', async () => /^REC /.test((await rec(ta)).pill), 8000);
    await shot(ta, 'R06-a-rec'); await audit(ta, 'phone REC');
    await hangUp();
    await ta.size(1280, 800);
  });
  await test('R07 10 s of Audio + video has sound and pictures; the end card says where it is', async () => {
    await callUp();
    const t0 = await recordFor('av', 10.5);
    // Hang up while it records: the file is finished and the end card shows it.
    await ta.click('.cl-ctl [data-act="hangup"]');
    await until('the end card row', () => ta.eval("/Recording saved/.test((document.querySelector('.cl-endi')||{}).textContent||'')"), 30000);
    const row = await ta.eval("document.querySelector('.cl-endi').innerText");
    assert(/Audio \+ video · \d+ sec · [\d.]+ (KB|MB) · on this device/.test(row.replace(/\s+/g, ' ')), 'the row: ' + row);
    await shot(ta, 'R07-a-endcard'); await audit(ta, 'end card');
    const r = await newestRecording(A, B, t0 - 5000);
    assert(statSync(r.path).size == r.bytes, 'the row has the file size: ' + statSync(r.path).size + ' vs ' + r.bytes);
    assert(r.mode == 'av' && r.dur >= 9, 'mode and length: ' + JSON.stringify(r));
    const p = probe(r.path);
    if (p) assert(p.streams.includes('video') && p.streams.includes('audio') && p.dur >= 8, 'audio and video: ' + JSON.stringify(p));
    else console.log('     (no ffprobe: streams not checked)');
    const hb = await api(B, '/calls/history?peer=' + A.id);
    assert(!(hb.data || []).some((x) => x.recordings), 'nothing on B');
    await hangUp();
  });

  await test('R08 Audio only has no video stream', async () => {
    await callUp();
    const t0 = await recordFor('a', 6);
    await ta.click('[data-act="recstop"]');
    await hangUp(); // the call's history row is written when it ends
    const r = await newestRecording(A, B, t0 - 5000);
    assert(r.mode == 'a' && /^audio\//.test(r.mime), 'an audio type: ' + JSON.stringify(r));
    const p = probe(r.path);
    if (p) assert(p.streams.includes('audio') && !p.streams.includes('video'), 'audio only: ' + JSON.stringify(p));
  });

  await test('R09 Video only has no sound', async () => {
    await callUp();
    const t0 = await recordFor('v', 6);
    await ta.click('[data-act="recstop"]');
    await hangUp();
    const r = await newestRecording(A, B, t0 - 5000);
    const p = probe(r.path);
    if (p) assert(p.streams.includes('video') && !p.streams.includes('audio'), 'video only: ' + JSON.stringify(p));
  });

  await test('R10 with the tab hidden, the recording still has 10 frames a second or more', async () => {
    await callUp();
    const t0 = await recordFor('av', 1);
    // Another tab in front: A's tab is hidden, and its page timers slow to once a second.
    const front = await (await fetch(`http://127.0.0.1:${ba.port}/json/new?about:blank`, { method: 'PUT' })).json();
    await fetch(`http://127.0.0.1:${ba.port}/json/activate/${front.id}`);
    await until('a hidden', async () => (await ta.eval('document.visibilityState')) == 'hidden', 5000);
    const f0 = await ta.eval(`${ROOT}.CALLS.call.recorder.frames`);
    await sleep(10000);
    const f1 = await ta.eval(`${ROOT}.CALLS.call.recorder.frames`);
    assert((await ta.eval('document.visibilityState')) == 'hidden', 'still hidden');
    await fetch(`http://127.0.0.1:${ba.port}/json/close/${front.id}`);
    const mine = (await (await fetch(`http://127.0.0.1:${ba.port}/json/list`)).json()).find((x) => x.type == 'page' && /\/calls\//.test(x.url));
    if (mine) await fetch(`http://127.0.0.1:${ba.port}/json/activate/${mine.id}`);
    await until('a visible', async () => (await ta.eval('document.visibilityState')) == 'visible', 5000);
    const drawn = (f1 - f0) / 10;
    assert(drawn >= 10, 'the canvas was drawn ' + drawn.toFixed(1) + ' times a second while hidden');
    await ta.click('[data-act="recstop"]');
    await hangUp();
    const r = await newestRecording(A, B, t0 - 5000);
    const p = probe(r.path);
    if (p) assert(p.dur > 0 && p.frames / p.dur >= 10, 'the file has ' + (p.frames / p.dur).toFixed(1) + ' frames a second: ' + JSON.stringify(p));
    console.log('     drawn ' + drawn.toFixed(1) + '/s hidden' + (p ? ', file ' + (p.frames / p.dur).toFixed(1) + ' fps over ' + p.dur.toFixed(1) + ' s' : ''));
  });

  await test('R11 history: Open downloads the file, Delete asks and removes it', async () => {
    await selectPeer(ta, B.id);
    await until('recordings in the history', () => ta.eval(`${ROOT}.querySelectorAll('.cl-hrec').length >= 4`), 10000);
    await shot(ta, 'R11-a-history'); await audit(ta, 'history');
    const first = await ta.eval(`(async function(){var a=${ROOT}.querySelector('.cl-hrec a[download]'); var r=await fetch(a.href, {credentials:'same-origin'}); var b=await r.blob(); return {size: b.size, type: r.headers.get('content-type'), cd: r.headers.get('content-disposition'), file: decodeURIComponent(a.href.split('file=')[1])};})()`);
    const path = join(A.dir, 'runtime', 'calls', 'recordings', first.file);
    assert(first.size == statSync(path).size && /attachment/.test(first.cd), 'Open gives the file: ' + JSON.stringify(first));
    const n = await ta.eval(`${ROOT}.querySelectorAll('.cl-hrec').length`);
    await ta.click(`[data-act="recdel"][data-file="${first.file}"]`);
    await until('the confirm', () => ta.eval(`!!${ROOT}.querySelector('.cl-hrec.del [data-act="recdelyes"]')`), 5000);
    assert(await ta.eval("document.activeElement && document.activeElement.dataset.act == 'recdelyes'"), 'Delete has the focus');
    await shot(ta, 'R11-a-confirm'); await audit(ta, 'delete confirm');
    await ta.click('[data-act="recdelyes"]');
    await until('one fewer', () => ta.eval(`${ROOT}.querySelectorAll('.cl-hrec').length == ${n - 1}`), 10000);
    assert(!existsSync(path), 'the file is gone');
    for (const [w, h, m] of [[390, 844, true]]) { await ta.size(w, h, m); await sleep(500); await shot(ta, 'R11-a-history-' + w); await audit(ta, 'history ' + w); }
    await ta.size(1280, 800);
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
