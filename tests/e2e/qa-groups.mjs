// QA pass for group calls (Calls 6): every group screen at four widths and at
// 200% zoom, with the layout audit (lib.mjs AUDIT) and a keyboard walk.
// Writes PNGs and qa-groups.json to $CALLS_E2E_OUT. Run it in its own network
// namespace, like the e2e:
//   CALLS_TEST_HOST=/path/to/host tests/e2e/run-qa-groups.sh

import { Browser, until, sleep } from './cdp.mjs';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn, AUDIT } from './lib.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-qa-groups-'));
const WORK = mkdtempSync(join(tmpdir(), 'calls-qa-groups-work-'));
mkdirSync(OUT, { recursive: true });
workIn(WORK);
const SIZES = [[1440, 900], [1024, 768], [768, 1024], [390, 844]];
const report = [];

async function capture(t, name, sizes = SIZES, zoom = true) {
  for (const [w, h] of sizes) {
    await t.size(w, h, w < 600); await sleep(450);
    const file = `${name}-${w}.png`;
    await t.shot(join(OUT, file));
    const problems = await t.eval(AUDIT);
    report.push({ screen: name, width: w, file, problems });
    if (problems.length) console.log(`  ${name} @${w}: ` + problems.join(' | '));
  }
  if (zoom) {
    // 200% browser zoom on a 1440x900 screen = a 720x450 CSS viewport at 2 device pixels per px.
    await t.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 450, deviceScaleFactor: 2, mobile: false });
    await sleep(450);
    const file = `${name}-1440@2x.png`;
    await t.shot(join(OUT, file));
    const problems = await t.eval(AUDIT);
    report.push({ screen: name, width: '1440@2x', file, problems });
    if (problems.length) console.log(`  ${name} @1440@2x: ` + problems.join(' | '));
  }
  await t.size(1280, 800); await sleep(200);
}
async function tab(t){ await t.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); }
async function esc(t){ await t.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); }
const focusName = (t) => t.eval(`(function(){var e=document.activeElement; if(!e||e===document.body) return '(page)';
  var nm=(e.getAttribute('aria-label')||e.getAttribute('title')||e.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60);
  var s=getComputedStyle(e), ring=(s.outlineStyle!='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!='none';
  return (e.dataset.act||e.tagName.toLowerCase())+': '+(nm||'(NO NAME)')+(ring?'':' (NO FOCUS RING)')+(e.disabled?' [disabled]':'');})()`);
async function keyboard(t, name, stops = 20) {
  await t.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1');
  const seen = [];
  for (let i = 0; i < stops; i++) { await tab(t); seen.push(await focusName(t)); }
  report.push({ screen: name, width: 'keyboard', file: '', problems: seen.filter((x) => /NO NAME|NO FOCUS RING/.test(x)), stops: seen });
  console.log(`  ${name} keyboard: ` + seen.join(' → '));
}
async function openPeople(t) { if (await t.eval(`${ROOT}.querySelector('.cl-people').hidden`)) await t.click('[data-act="people"]'); await sleep(300); }
async function closePeople(t) { if (!(await t.eval(`${ROOT}.querySelector('.cl-people').hidden`))) await t.click('.cl-people [data-act="people"]'); await sleep(200); }

const nodes = [], browsers = [], tabs = [];
try {
  const names = ['alex-desktop', 'marc-laptop', 'eyevea', 'studio-mac', 'kitchen-pi'];
  for (let i = 0; i < 5; i++) nodes.push(await instance(names[i], 34611 + i));
  for (const a of nodes) for (const b of nodes) if (a !== b) await know(a, b, ['calls']);
  for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) await link(nodes[i], nodes[j]);
  for (let i = 0; i < 5; i++) { const b = await Browser.launch({ name: 'qg' + i, extra: ['--no-sandbox'] }); browsers.push(b); tabs.push(await page(b, nodes[i])); }
  const [A, B, C, D, E] = nodes, [ta, tb, tc, td, te] = tabs;
  const addTo = async (t, who) => { await openPeople(t); await until('Add ' + who.name, () => t.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${who.id}"]:not([disabled])')`), 15000); await t.click(`[data-act="add"][data-peer="${who.id}"]`); };
  const joined = (t, who) => until(who.name + ' joined', () => t.eval(`(function(){var L=${ROOT}.CALLS.call.legs['${who.id}']; return !!L && !!L.start && L.peerV == 6})()`), 25000);

  // A calls B; A adds C.
  await selectPeer(ta, B.id); await ta.click('[data-call="video"]');
  await until('b rings', async () => (await st(tb)).incoming, 15000);
  await tb.click('[data-act="accept"]');
  await until('live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await addTo(ta, C);
  await until('c rings', async () => (await st(tc)).incoming, 15000);
  await sleep(500);
  await capture(tc, 'g01-incoming-group');
  await tc.click('[data-act="accept"]'); await joined(ta, C);
  await until('b-c up', () => tb.eval(`(function(){var L=${ROOT}.CALLS.call.legs['${C.id}']; return !!L && !!L.start})()`), 25000);
  await closePeople(ta); await sleep(800);
  await capture(ta, 'g02-three');
  await keyboard(ta, 'g02-three');

  // A adds D: D rings (People shows Ringing with Cancel, a tile says Ringing).
  await addTo(ta, D);
  await until('d rings', async () => (await st(td)).incoming, 15000);
  await sleep(600);
  await capture(ta, 'g03-people-ringing');
  await keyboard(ta, 'g03-people-ringing', 24);
  // Esc closes People and focus goes back to its button.
  await esc(ta); await sleep(300);
  const pClosed = await ta.eval(`${ROOT}.querySelector('.cl-people').hidden`), fAfter = await focusName(ta);
  report.push({ screen: 'g03-esc', width: 'keyboard', file: '', problems: (pClosed ? [] : ['Esc did not close People']).concat(/^people/.test(fAfter) ? [] : ['focus after Esc: ' + fAfter]) });
  console.log('  esc: People closed ' + pClosed + ', focus ' + fAfter);
  await td.click('[data-act="accept"]'); await joined(ta, D);
  await until('everyone up', async () => { for (const t of [ta, tb, tc, td]) { if (await t.eval(`Object.values(${ROOT}.CALLS.call.legs).filter(function(L){return L.start}).length`) != 3) return false; } return true; }, 40000);
  await sleep(800);
  await capture(ta, 'g04-four');
  await openPeople(ta); await until('checked', () => ta.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${E.id}"][disabled]')`), 15000);
  await capture(ta, 'g05-people-full');
  await closePeople(ta);
  // The More sheet in a narrow call area.
  await ta.size(390, 844, true); await sleep(500);
  await ta.click('[data-act="more"]'); await sleep(300);
  await capture(ta, 'g06-more-sheet', [[390, 844]], false);
  await esc(ta); await sleep(300);
  report.push({ screen: 'g06-esc', width: 'keyboard', file: '', problems: (await ta.eval(`!!${ROOT}.querySelector('.cl-sheet')`)) ? ['Esc did not close More'] : [] });
  await ta.size(1280, 800);
  // Chat with names.
  await ta.click('.cl-ctl [data-act="chat"]'); await ta.click('.cl-chatin'); await ta.type('Can everyone see the plan?'); await ta.key('Enter');
  await tc.click('.cl-ctl [data-act="chat"]'); await tc.click('.cl-chatin'); await tc.type('Yes, all four of us. A longer line to see how a named bubble wraps in the panel.'); await tc.key('Enter');
  await until('b has both', () => tb.eval(`${ROOT}.CALLS.call.msgs.length >= 2`), 10000);
  await tb.click('.cl-ctl [data-act="chat"]'); await sleep(300);
  await capture(tb, 'g07-chat-named');
  await tb.click('.cl-chat [data-act="chat"]'); await ta.click('.cl-chat [data-act="chat"]'); await tc.click('.cl-chat [data-act="chat"]');
  // A shares: B sees it with the strip; A sees the you're-sharing card with the strip.
  await ta.click('.cl-ctl [data-act="share"]');
  await until('b sees it', () => tb.eval(`(function(){var v=${ROOT}.querySelector('.cl-screen'); return !!v && !v.hidden && v.videoWidth>0})()`), 15000);
  await sleep(800);
  await capture(tb, 'g08-sees-screen');
  await capture(ta, 'g09-sharing');
  await ta.click('.cl-pill'); await sleep(500);
  // The struggling hint, from real loss (a quarter of loopback for a while), as G08 in groups.mjs.
  try {
    (await import('node:child_process')).execSync('tc qdisc add dev lo root netem loss 25%', { stdio: 'ignore' });
    try {
      await until('the hint', () => ta.eval(`(function(){var b=${ROOT}.querySelector('.cl-banner'); return !!b && !b.hidden && b.textContent.includes('struggling')})()`), 40000);
      await capture(ta, 'g10-struggling', SIZES, false);
    } finally { (await import('node:child_process')).execSync('tc qdisc del dev lo root'); }
  } catch (e) { console.log('  struggling: ' + e.message); }
  // Everyone leaves.
  for (const t of [ta, tb, tc, td]) await t.eval(`(function(){var r=${ROOT}; var b=r.querySelector('[data-act="hangup"]'); if(b) b.click(); return 1})()`);
  await sleep(1000);
  for (const t of [ta, tb, tc, td]) await t.eval(`(function(){var r=${ROOT}; var c=r.querySelector('[data-act="closecall"]'); if(c) c.click(); return 1})()`);
  await until('nothing going on', async () => { for (const n of [A, B, C, D]) if ((await api(n, '/calls/active')).data.length) return false; return true; }, 70000);

  // Couldn't join: E can't reach B.
  await te.eval(`localStorage.setItem('calls.unreach', '${B.id}')`);
  await selectPeer(ta, B.id); await ta.click('[data-call="video"]');
  await until('b rings', async () => (await st(tb)).incoming, 15000);
  await tb.click('[data-act="accept"]');
  await until('live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await addTo(ta, E);
  await until('e rings', async () => (await st(te)).incoming, 15000);
  await te.click('[data-act="accept"]');
  await until('e gives up', async () => (await st(te)).phase == 'ended', 45000);
  await sleep(500);
  await capture(te, 'g11-couldnt-join');
  await openPeople(ta);
  await until('Try again', () => ta.eval(`${ROOT}.querySelector('.cl-people').textContent.includes('Try again')`), 10000);
  await capture(ta, 'g12-try-again');
  await te.eval(`localStorage.removeItem('calls.unreach')`);
  console.log('captured ' + report.filter((r) => r.file).length + ' shots');
} catch (e) {
  console.log('QA FAILED: ' + e.stack);
} finally {
  writeFileSync(join(OUT, 'qa-groups.json'), JSON.stringify(report, null, 1));
  for (const t of tabs) for (const l of t.logs.filter((l) => /EXCEPTION/.test(l))) console.log('page: ' + l);
  for (const b of browsers) await b.close();
  for (const n of nodes) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  rmSync(WORK, { recursive: true, force: true });
  const bad = report.filter((r) => r.problems.length);
  console.log(`${report.length - bad.length}/${report.length} checks clean`);
}
