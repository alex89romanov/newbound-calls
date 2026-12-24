// QA pass: every Calls screen at four widths, with an automatic layout
// audit (no sideways scrolling, no clipped button text, no overlapping
// controls, nothing off-screen). Writes PNGs and qa.json to $CALLS_E2E_OUT.
// Exits 1 if the walk stops or any shot or keyboard walk has a finding.
//   CALLS_TEST_HOST=/path/to/newbound-host tests/e2e/run-qa.sh

import { Browser, until, sleep } from './cdp.mjs';
import { api, instance, know, link, ROOT, page, st, selectPeer, workIn, AUDIT } from './lib.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const OUT = process.env.CALLS_E2E_OUT || mkdtempSync(join(tmpdir(), 'calls-qa-'));
const WORK = mkdtempSync(join(tmpdir(), 'calls-qa-work-'));
mkdirSync(OUT, { recursive: true });
workIn(WORK);
const SIZES = [[1440, 900], [1024, 768], [768, 1024], [390, 844]];
const report = [];

async function capture(t, name, sizes = SIZES) {
  for (const [w, h] of sizes) {
    await t.size(w, h, w < 600);
    await sleep(350);
    const file = `${name}-${w}.png`;
    await t.shot(join(OUT, file));
    const problems = await t.eval(AUDIT);
    report.push({ screen: name, width: w, file, problems });
    if (problems.length) console.log(`  ${name} @${w}: ` + problems.join(' | '));
  }
  await t.size(1280, 800);
  await sleep(350); // the call screen re-lays itself out for the width (a ResizeObserver, next frame)
}

// 200% browser zoom on a 1440x900 screen = a 720x450 CSS viewport at 2 device pixels per px.
async function zoom2(t, name) {
  await t.send('Emulation.setDeviceMetricsOverride', { width: 720, height: 450, deviceScaleFactor: 2, mobile: false });
  await sleep(350);
  const file = `${name}-1440@2x.png`;
  await t.shot(join(OUT, file));
  const problems = await t.eval(AUDIT);
  report.push({ screen: name, width: '1440@2x', file, problems });
  if (problems.length) console.log(`  ${name} @1440@2x: ` + problems.join(' | '));
  await t.size(1280, 800);
  await sleep(350);
}
// Tab through the call screen: the order, each stop's spoken name, and a visible focus ring.
async function keyboard(t, name, stops = 16) {
  // Park the mouse in a corner first: a button still under it from the last click shows its
  // hover look whether it has focus or not, which hides the focus look this walk checks.
  await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 });
  await t.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur(), 1');
  const seen = [];
  for (let i = 0; i < stops; i++) {
    await t.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    await t.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
    seen.push(await t.eval(`(function(){var e=document.activeElement; if(!e||e===document.body) return '(page)';
      var nm=(e.getAttribute('aria-label')||e.getAttribute('title')||e.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60);
      // Visible focus (DESIGN.md v1.1 §X.10): a ring (text fields, the main button) or the hover look
      // (a different background, text or border colour than when it isn't focused).
      var s=getComputedStyle(e), ring=(s.outlineStyle!='none'&&parseFloat(s.outlineWidth)>0)||s.boxShadow!='none';
      var look=function(){ var c=getComputedStyle(e); return c.backgroundColor+'|'+c.color+'|'+c.borderColor; }, on=look();
      e.blur(); var off=look(); e.focus();
      var seen=ring||on!=off;
      return (e.dataset.act||e.tagName.toLowerCase())+': '+(nm||'(NO NAME)')+(seen?'':' (NO FOCUS LOOK)')+(e.disabled?' [disabled]':'');})()`));
  }
  report.push({ screen: name, width: 'keyboard', file: '', problems: seen.filter((x) => /NO NAME|NO FOCUS LOOK/.test(x)), stops: seen });
  console.log(`  ${name} keyboard: ` + seen.join(' → '));
}

let A, B, ba, bb, ta, tb;
try {
  A = await instance('alex-desktop', 34711, { open: true });
  B = await instance('marc-laptop', 34712);
  await know(A, B, ['calls']); await know(B, A, ['calls']);
  await link(A, B);
  ba = await Browser.launch({ name: 'qa-a', extra: ['--no-sandbox'] });
  bb = await Browser.launch({ name: 'qa-b', extra: ['--no-sandbox'] });
  ta = await page(ba, A); tb = await page(bb, B);
  await api(A, '/calls/set_setting?key=save_chat&value=true');
  ta = await page(ba, A, ta);

  // Some history first: a call with a saved chat, a declined one, a missed one.
  await selectPeer(ta, B.id);
  await ta.click('[data-call="video"]');
  await until('ring', async () => (await st(tb)).incoming, 15000);
  await capture(tb, '05-incoming-video');
  await capture(ta, '06-calling');
  await tb.click('[data-act="accept"]');
  await until('live', async () => (await st(ta)).phase == 'live' && (await st(tb)).phase == 'live', 20000);
  await sleep(1500);
  await capture(ta, '07-live-video');
  await ta.click('[data-act="chat"]');
  await ta.click('.cl-chatin'); await ta.type('Can you see the slides?'); await ta.key('Enter');
  await tb.click('[data-act="chat"]'); await tb.click('.cl-chatin'); await tb.type('Yes, all good. A long reply to check that wrapping in the chat bubble looks right on every width.'); await tb.key('Enter');
  await until('chat', async () => (await ta.eval(`${ROOT}.CALLS.call.msgs.length`)) == 2, 10000);
  await capture(ta, '08-live-chat');
  await ta.click('.cl-chat [data-act="chat"]');
  await zoom2(ta, '07-live-video');
  await keyboard(ta, '07-live-video');

  // Share screen (Calls 6): a shares, b sees it big; then b's Share waits.
  await until('both Calls 6', async () => (await ta.eval(`${ROOT}.CALLS.call.peerV`)) >= 6 && (await tb.eval(`${ROOT}.CALLS.call.peerV`)) >= 6, 10000);
  await ta.click('.cl-ctl [data-act="share"]');
  await until('b sees the screen', async () => tb.eval(`(function(){var v=${ROOT}.querySelector('.cl-screen'); return !!v && !v.hidden && v.videoWidth > 0})()`), 15000);
  await sleep(800);
  await capture(ta, '16-sharing');
  await capture(tb, '17-sees-screen');
  await zoom2(ta, '16-sharing'); await zoom2(tb, '17-sees-screen');
  await keyboard(ta, '16-sharing');
  // b's chat is still open from 08: the screen beside the chat, also at 200%.
  if (await tb.eval(`${ROOT}.querySelector('.cl-chat').hidden`)) await tb.click('.cl-ctl [data-act="chat"]');
  await sleep(300);
  await capture(tb, '17b-sees-screen-chat');
  await zoom2(tb, '17b-sees-screen-chat');
  await tb.click('.cl-chat [data-act="chat"]');
  await ta.click('.cl-pill');
  await until('b back', async () => tb.eval(`${ROOT}.querySelector('.cl-screen').hidden`), 10000);
  await ta.click('.cl-ctl [data-act="settings"]'); await sleep(500);
  await capture(ta, '09-devices-in-call');
  await ta.key('Escape');
  await ta.click('[data-act="hangup"]');
  await until('ended', async () => (await st(tb)).phase == 'ended', 10000);
  await capture(ta, '10-ended');
  await ta.click('[data-act="closecall"]'); await tb.click('[data-act="closecall"]');

  await tb.eval(`(function(){var r=${ROOT}; var e=r.querySelector('[data-act="back"]'); if (e) e.click();})()`);
  await ta.click('[data-call="audio"]');
  await until('ring', async () => (await st(tb)).incoming, 15000);
  await capture(tb, '11-incoming-audio');
  await ta.click('[data-act="hangup"]'); // cancel: a missed call at b
  await sleep(1500);
  await selectPeer(tb, A.id); await tb.click('[data-call="audio"]');
  await until('ring', async () => (await st(ta)).incoming, 15000);
  await ta.click('[data-act="decline"]');
  await until('declined', async () => (await st(tb)).reason == 'declined', 10000);
  await capture(tb, '12-declined');
  await tb.click('[data-act="closecall"]');

  // Share against an older Calls (b plays one: no ctl): a says why.
  await tb.eval("localStorage.setItem('calls.no_ctl', '1')");
  await ta.eval(`(function(){var r=${ROOT}; var e=r.querySelector('[data-act="back"]'); if (e) e.click();})()`);
  await selectPeer(ta, B.id);
  await ta.click('[data-call="video"]');
  await until('ring', async () => (await st(tb)).incoming, 15000);
  await tb.click('[data-act="accept"]');
  await until('a counts b as older', async () => (await ta.eval(`${ROOT}.CALLS.call.peerV`)) === 0, 15000);
  await ta.click('.cl-ctl [data-act="share"]'); await sleep(400);
  await capture(ta, '18-share-older');
  await ta.click('[data-act="hangup"]');
  await until('ended', async () => (await st(tb)).phase == 'ended', 10000);
  await ta.click('[data-act="closecall"]'); await tb.click('[data-act="closecall"]');
  await tb.eval("localStorage.removeItem('calls.no_ctl')");
  await tb.eval(`(function(){var r=${ROOT}; var e=r.querySelector('[data-act="back"]'); if (e) e.click();})()`);
  await tb.eval(`(function(){var r=${ROOT}; var e=r.querySelector('[data-act="back"]'); if (e) e.click();})()`);

  await ta.eval(`(function(){var r=${ROOT}; var e=r.querySelector('[data-act="back"]'); if (e) e.click();})()`);
  await sleep(300);
  await capture(ta, '01-list');
  await selectPeer(ta, B.id);
  await capture(ta, '02-peer');
  await ta.click('.cl-h-chat'); await sleep(300);
  await capture(ta, '03-saved-chat');
  await ta.key('Escape');
  // Settings with an Always allow on it (Calls 9): B may record and take notes without asking.
  for (const k of ['rec_always', 'notes_always']) await api(A, '/calls/' + k, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'peer=' + B.id + '&on=true' });
  await ta.click('[data-act="settings"]'); await sleep(600);
  await capture(ta, '04-settings');
  await ta.click('[data-act="clear"]'); await sleep(300);
  await capture(ta, '04b-clear-confirm');
  await ta.click('[data-act="clearno"]');
  await ta.click('.cl-drawer [data-act="closemodal"]');

  await selectPeer(tb, A.id);
  await tb.click('[data-act="allow"]');
  await until('off', async () => !(await api(B, '/calls/peers')).data.find((p) => p.id == A.id).allow, 10000);
  await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={};})()`);
  await selectPeer(ta, B.id);
  await capture(ta, '13-not-allowed');
  await tb.click('[data-act="allow"]');

  // The page opened from a non-local address: no camera or microphone.
  const tc = await ba.newTab();
  await tc.cookie('http://10.77.0.1:34711', 'sessionid', A.sid);
  await tc.goto('http://10.77.0.1:34711/calls/index.html');
  await until('page', () => tc.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
  await selectPeer(tc, B.id);
  await capture(tc, '14-not-localhost');

  // Offline peer.
  B.proc.kill('SIGKILL');
  await until('b offline', async () => !((await api(A, '/calls/peers')).data.find((p) => p.id == B.id) || {}).connected, 60000);
  await ta.eval(`(function(){var r=${ROOT}; r.CALLS.check={}; r.CALLS.sel=null;})()`);
  await ta.goto(A.base + '/calls/index.html');
  await until('page', () => ta.eval(`!!(${ROOT}) && ${ROOT}.CALLS.loaded`), 20000);
  await selectPeer(ta, B.id);
  await capture(ta, '15-offline');
  console.log('captured ' + report.length + ' shots');
} catch (e) {
  console.log('QA FAILED: ' + e.stack);
  process.exitCode = 1;
} finally {
  writeFileSync(join(OUT, 'qa.json'), JSON.stringify(report, null, 1));
  for (const b of [ba, bb]) if (b) await b.close();
  for (const n of [A, B]) if (n) { try { n.proc.kill('SIGKILL'); } catch (e) {} }
  await sleep(500);
  rmSync(WORK, { recursive: true, force: true });
  const bad = report.filter((r) => r.problems.length);
  console.log(`${report.length - bad.length}/${report.length} shots clean`);
  if (bad.length) process.exitCode = 1;
}
