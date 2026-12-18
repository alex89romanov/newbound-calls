// QA pass for recording (Calls 8): every recording screen at four widths and at
// 200% zoom, with the layout audit (lib.mjs AUDIT), a keyboard walk and Escape.
// Writes PNGs and qa-rec.json to $CALLS_E2E_OUT. Run it in its own network
// namespace, like the e2e:
//   CALLS_TEST_HOST=/path/to/host tests/e2e/run-qa-rec.sh

import { Browser, until, sleep } from './cdp.mjs';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn, AUDIT } from './lib.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-qa-rec-'));
const WORK = mkdtempSync(join(tmpdir(), 'calls-qa-rec-work-'));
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
async function key(t, k, code, vk) { await t.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk }); await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk }); }
const tab = (t) => key(t, 'Tab', 'Tab', 9), esc = (t) => key(t, 'Escape', 'Escape', 27);
const focusName = (t) => t.eval(`(function(){var e=document.activeElement; if(!e||e===document.body) return '(page)';
  var nm=(e.getAttribute('aria-label')||e.getAttribute('title')||(e.labels&&e.labels[0]&&e.labels[0].textContent)||e.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60);
  var s=getComputedStyle(e), ring=(s.outlineStyle!='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!='none';
  var look=function(){ var c=getComputedStyle(e); return c.backgroundColor+'|'+c.color+'|'+c.borderColor; }, on=look();
  e.blur(); var off=look(); e.focus();
  return (e.dataset.act||e.tagName.toLowerCase()+(e.type?':'+e.type:''))+': '+(nm||'(NO NAME)')+(ring||on!=off||e.type=='radio'||e.type=='checkbox'?'':' (NO FOCUS LOOK)')+(e.disabled?' [disabled]':'');})()`);
async function keyboard(t, name, stops = 12) {
  await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  const seen = [];
  for (let i = 0; i < stops; i++) { await tab(t); seen.push(await focusName(t)); }
  report.push({ screen: name, width: 'keyboard', file: '', problems: seen.filter((x) => /NO NAME|NO FOCUS LOOK/.test(x)), stops: seen });
  console.log(`  ${name} keyboard: ` + seen.join(' → '));
}
function check(name, ok, what) { report.push({ screen: name, width: 'check', file: '', problems: ok ? [] : [what] }); console.log(`  ${name}: ${ok ? 'ok' : 'PROBLEM ' + what}`); }

const nodes = [], browsers = [], tabs = [];
try {
  const names = ['alex-desktop', 'marc-laptop', 'eyevea'];
  for (let i = 0; i < 3; i++) nodes.push(await instance(names[i], 34420 + i));
  for (const a of nodes) for (const b of nodes) if (a !== b) await know(a, b, ['calls']);
  for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) await link(nodes[i], nodes[j]);
  for (let i = 0; i < 3; i++) { const b = await Browser.launch({ name: 'qr' + i, extra: ['--no-sandbox'] }); browsers.push(b); tabs.push(await page(b, nodes[i])); }
  const [A, B, C] = nodes, [ta, tb, tc] = tabs;

  // A calls B.
  await selectPeer(ta, B.id); await ta.click('[data-call="video"]');
  await until('b rings', async () => (await st(tb)).incoming, 15000);
  await tb.click('[data-act="accept"]');
  await until('live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await sleep(3500);

  // r01: the Record popover, with the keyboard: focus starts on the chosen mode, arrows move it, Esc closes and gives focus back.
  await ta.click('.cl-ctl [data-act="rec"]');
  await until('popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
  check('r01-menu focus', /radio: Audio \+ video/.test(await focusName(ta)), 'focus starts on the chosen mode: ' + await focusName(ta));
  await key(ta, 'ArrowDown', 'ArrowDown', 40);
  check('r01-menu arrows', await ta.eval("document.activeElement.value == 'a' && document.activeElement.checked"), 'ArrowDown picks Audio only');
  await key(ta, 'ArrowUp', 'ArrowUp', 38);
  await capture(ta, 'r01-menu');
  await ta.click('.cl-ctl [data-act="rec"]'); await sleep(200);
  await ta.click('.cl-ctl [data-act="rec"]');
  await until('popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
  await keyboard(ta, 'r01-menu');
  await esc(ta); await sleep(200);
  check('r01-menu esc', await ta.eval("!document.querySelector('.cl-pop') && document.activeElement && document.activeElement.dataset.act == 'rec'"), 'Esc closes the popover and focus goes back to Record: ' + await focusName(ta));

  // r02: asking; r03: the request on B.
  await ta.click('.cl-ctl [data-act="rec"]');
  await until('popover', () => ta.eval("!!document.querySelector('.cl-pop [data-act=\"recask\"]')"), 5000);
  await ta.click('[data-act="recask"]');
  await until('b asked', () => tb.eval(`!!${ROOT}.CALLS.recAsk`), 8000);
  await capture(ta, 'r02-asking');
  await capture(tb, 'r03-request');
  await keyboard(tb, 'r03-request', 6);
  const trapped = report[report.length - 1].stops.every((x) => /^(recallow|recdeny|input:checkbox)/.test(x));
  check('r03 focus stays in the request', trapped, 'Tab leaves the request box: ' + report[report.length - 1].stops.join(' → '));
  // r04: recording, on the recorder's page and the others'.
  await tb.click('[data-act="recallow"]');
  await until('rec on', () => ta.eval(`${ROOT}.CALLS.call.rec.st == 'on'`), 8000);
  await sleep(2500); // the note has gone
  await capture(ta, 'r04-recording');
  await capture(tb, 'r05-being-recorded');
  // On a phone the label fits: "Direct · encrypted" makes room for it.
  for (const [t, nm] of [[ta, 'r04'], [tb, 'r05']]) {
    await t.size(390, 844, true); await sleep(400);
    const fit = await t.eval(`(function(){var p=${ROOT}.querySelector('.cl-top .cl-pill-rec'); var r=p.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0 && p.scrollWidth <= p.clientWidth + 1;})()`);
    check(nm + ' label fits at 390', fit, 'the REC label is cut off on a phone');
    await t.size(1280, 800);
  }
  await keyboard(ta, 'r04-recording', 14);
  // Reduced motion: the REC dot stops blinking.
  const blink = () => ta.eval(`getComputedStyle(${ROOT}.querySelector('.cl-pill-rec'), '::before').animationName`);
  check('r04 blinks', (await blink()) != 'none', 'the REC dot blinks');
  await ta.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  check('r04 reduced motion', (await blink()) == 'none', 'with reduced motion the REC dot is still');
  await ta.send('Emulation.setEmulatedMedia', { features: [] });
  // r06: the More sheet on a phone, while recording.
  await ta.size(390, 844, true); await sleep(400);
  await ta.click('.cl-ctl [data-act="more"]'); await sleep(300);
  await capture(ta, 'r06-more-recording', [[390, 844]], false);
  await ta.size(1280, 800); await sleep(300);
  // r07: a newcomer asked on arrival.
  if (await ta.eval(`!!${ROOT}.querySelector('.cl-sheet')`)) await ta.click('.cl-ctl [data-act="more"]');
  if (await ta.eval(`${ROOT}.querySelector('.cl-people').hidden`)) await ta.click('[data-act="people"]');
  await until('Add C', () => ta.eval(`!!${ROOT}.querySelector('[data-act="add"][data-peer="${C.id}"]:not([disabled])')`), 15000);
  await ta.click(`[data-act="add"][data-peer="${C.id}"]`);
  await until('c rings', async () => (await st(tc)).incoming, 15000);
  await tc.click('[data-act="accept"]');
  await until('c asked', () => tc.eval(`!!${ROOT}.CALLS.recAsk`), 30000);
  await capture(tc, 'r07-request-late');
  await tc.click('[data-act="recallow"]');
  await sleep(2500);
  await ta.click('.cl-people [data-act="people"]'); await sleep(300);
  await capture(ta, 'r08-recording-three');
  // r09: the end of the call, with the recording.
  await ta.click('.cl-ctl [data-act="hangup"]');
  await until('saved', () => ta.eval("/Recording saved/.test((document.querySelector('.cl-endi')||{}).textContent||'')"), 30000);
  await capture(ta, 'r09-end');
  await keyboard(ta, 'r09-end', 4);
  for (const t of [tb, tc]) { await t.eval(`(function(){var r=${ROOT}; var b=r.querySelector('.cl-ctl [data-act="hangup"]'); if(b) b.click(); })()`); }
  await until('no call', async () => { for (const n of nodes) if ((await api(n, '/calls/active')).data.length) return false; return true; }, 70000);
  for (const t of tabs) await t.eval(`(function(){var c=${ROOT}.querySelector('[data-act="closecall"]'); if(c) c.click(); })()`);
  // r10: the history, and r11: Delete's confirm, by keyboard.
  await selectPeer(ta, B.id);
  await until('history', () => ta.eval(`${ROOT}.querySelectorAll('.cl-hrec').length >= 1`), 10000);
  await capture(ta, 'r10-history');
  await ta.click('[data-act="recdel"]');
  await sleep(300);
  check('r11 focus', /recdelyes/.test(await focusName(ta)), 'the confirm takes focus: ' + await focusName(ta));
  await esc(ta); await sleep(200);
  check('r11 esc', await ta.eval(`!${ROOT}.querySelector('.cl-hrec.del') && document.activeElement && document.activeElement.dataset.act == 'recdel'`), 'Esc cancels the confirm and focus goes back to Delete: ' + await focusName(ta));
  await ta.click('[data-act="recdel"]'); await sleep(300);
  await capture(ta, 'r11-delete-confirm');
  await ta.eval(`${ROOT}.querySelector('[data-act="recdelyes"]').focus()`);
  await ta.click('[data-act="recdelno"]'); await sleep(200);
  check('r11 cancel focus', /recdel: Delete this recording/.test(await focusName(ta)), 'Cancel gives focus back to Delete: ' + await focusName(ta));
  console.log('captured ' + report.length + ' items');
} catch (e) {
  console.log('QA FAILED: ' + e.stack);
  report.push({ screen: 'run', width: '', file: '', problems: ['QA FAILED: ' + e.message] });
} finally {
  writeFileSync(join(OUT, 'qa-rec.json'), JSON.stringify(report, null, 1));
  for (const b of browsers) await b.close();
  for (const n of nodes) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  rmSync(WORK, { recursive: true, force: true });
  const bad = report.filter((r) => r.problems.length);
  console.log(`${report.length - bad.length}/${report.length} clean`);
  process.exit(bad.length ? 1 : 0);
}
