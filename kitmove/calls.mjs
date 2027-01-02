// Calls: what a person does on the page, as tasks Newbound's kit-move suite
// (mraiser/newbound tools/kitmove) clicks through. Each task names the ledger
// features it proves (ledgers/calls.json). Tasks find things by role and
// visible name, never by class, so they run unchanged before and after the
// move onto the kit. A task that changes the device gets a group of its own
// (fresh sandboxes).
//
// The suite's Chrome has no camera or microphone. Tasks that place a call
// give the page a made-up one first (FAKE_MEDIA). Sound and picture really
// crossing between two browsers is this repo's own e2e suites' job
// (tests/e2e, with Chrome's fake devices), not this file's.
//
// Run from a Newbound checkout:
//   KITMOVE_APP_DIRS=<this folder> python3 tools/kitmove/kitmove.py run calls

import { pathToFileURL } from 'node:url';
import { join } from 'node:path';

const core = process.env.KITMOVE_CORE_APPS;
const { themeGroups, themeTasks } = await import(pathToFileURL(join(core, 'themes.mjs')).href);

const CORE = ['app', 'dev', 'security'];
const P = { apps: CORE, peer: true };
const { ownui, ...themeRules } = themeGroups;

export const groups = {
  main: { A: P },
  // each of these changes the device, so it gets a device of its own
  settings: { A: P },
  drawer: { A: P },
  clear: { A: P },
  // two devices that know each other (each an admin on the other, so each may call)
  pair: { A: P, B: P, pair: [['A', 'B']] },
  ring: { A: P, B: P, pair: [['A', 'B']] },
  answer: { A: P, B: P, pair: [['A', 'B']] },
  banner: { A: P, B: P, pair: [['A', 'B']] },
  missed: { A: P, B: P, pair: [['A', 'B']] },
  // reachable from another device's address (not localhost, not HTTPS)
  lan: { A: { ...P, config: { http_address: '0.0.0.0' } } },
  ...themeRules,
};

const PAGE = '/calls/index.html';

// A made-up microphone and camera: a quiet tone and a drawn picture. Runs in
// the page before its own scripts.
const FAKE_MEDIA = `(()=>{
  const md = navigator.mediaDevices; if (!md) return;
  let cv = null;
  const cam = () => {
    if (!cv) { cv = document.createElement('canvas'); cv.width = 320; cv.height = 240;
      const g = cv.getContext('2d'); let n = 0;
      setInterval(() => { g.fillStyle = '#2b3440'; g.fillRect(0, 0, 320, 240); g.fillStyle = '#d8dee6'; g.fillRect((n++ * 4) % 320, 100, 40, 40); }, 100); }
    return cv.captureStream(10).getVideoTracks()[0];
  };
  const mic = () => { const ac = new AudioContext(); const o = ac.createOscillator(); const d = ac.createMediaStreamDestination(); o.frequency.value = 0; o.connect(d); o.start(); return d.stream.getAudioTracks()[0]; };
  md.getUserMedia = async (c) => { const s = new MediaStream(); if (c && c.audio) s.addTrack(mic()); if (c && c.video) s.addTrack(cam()); return s; };
  md.enumerateDevices = async () => [
    { kind: 'audioinput', deviceId: 'fake-mic', label: 'Test microphone', groupId: 'g' },
    { kind: 'videoinput', deviceId: 'fake-cam', label: 'Test camera', groupId: 'g' },
    { kind: 'audiooutput', deviceId: 'default', label: 'Test speaker', groupId: 'g' }];
})()`;

// The page, with the alerts ask put away (on the kit it's the header's banner,
// before the move Calls' own line, which has no Not now).
async function home(t, hash = '', opts = {}) {
  await t.open(PAGE + hash, { settle: 1500, ...opts });
  if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
  await t.find('heading', 'Calls');
}

// Names that may change in the move onto the kit (DESIGN.md §X.2, the Calls
// rollout design): each task takes both, so it runs unchanged before and after.
// ? is a button "About Calls" before, the header's ? link "Help" after; both
// open About Calls.
async function openAbout(t) {
  if (await t.has('button', 'About Calls')) await t.click('button', 'About Calls');
  else await t.click('link', 'Help');
  await t.find('dialog', 'About Calls');
}
async function openSettings(t) {
  await t.click('button', 'Settings');
  await t.find('dialog', 'Calls settings');
  await t.find('switch', 'Ring sound');
  await t.sleep(400);
}
const peers = async (t, on = 'A') => (await t.http(on, '/calls/peers')).data || [];
async function other(t, on = 'A') {
  const ps = await t.until(async () => { const p = await peers(t, on); return p.length && p[0].connected ? p : null; }, 'a connected peer in Calls', 30000);
  return ps[0];
}
// The list row of a peer: "B, online" (and ", 1 missed" with missed calls).
const row = (name) => new RegExp('^' + name + ', (online|offline)');
async function pick(t, name) {
  await t.click(null, row(name));
  await t.find('heading', name);
}
// B's page calls A from another browser profile.
async function callFrom(t, kind = 'audio') {
  const b = await t.profile();
  await b.beforeLoad(FAKE_MEDIA);
  await b.open(PAGE, { on: 'B', settle: 1500 });
  if (await b.has('button', 'Not now')) await b.click('button', 'Not now');
  const a = await other(b, 'B');
  await pick(b, a.name);
  const btn = kind === 'video' ? 'Video call' : 'Audio call';
  await b.until(async () => !(await b.state('button', btn)).disabled, btn + ' is ready', 20000);
  await b.click('button', btn);
  return { b, aName: a.name };
}
const history = async (t, on, peer) => (await t.http(on, '/calls/history?peer=' + peer)).data || [];
// What the page shows: its message for an older Newbound, or its own first
// view (a device with no peers: "No peers yet"; with peers: "Pick a peer").
// The header alone (its ⚙, its title) doesn't count: it draws by itself.
const pageState = (t) => async () => (await t.eval(`/needs a newer Newbound/.test(document.body.innerText)`)) ? 'message'
  : ((await t.eval(`/No peers yet|Pick a peer/.test(document.body.innerText)`)) ? 'works' : null);
const onKit = (t) => t.eval(`!!document.querySelector('[data-control^="app:header"]')`);

export const tasks = [
  // ---------------------------------------------------------------- one device
  {
    id: 'empty', group: 'main', features: ['CALLS-01', 'CALLS-27'],
    title: 'With no peers, the page says how to get one; ⚙ and ? are in the header',
    run: async (t) => {
      await home(t);
      await t.see('No peers yet');
      await t.find('link', 'Peers');
      await t.find('button', 'Settings');
      await t.find('link', 'All apps');
      await t.shot('empty', { full: true });
    },
  },
  {
    id: 'about', group: 'main', features: [],
    title: '? opens About Calls: what Calls is, and that no server is in the middle; Escape closes it',
    run: async (t) => {
      await home(t);
      await openAbout(t);
      await t.see('no company server is in the middle');
      await t.see('Can call me');
      await t.shot('about');
      await t.press('Escape');
      await t.gone('dialog', 'About Calls');
    },
  },
  {
    id: 'settings', group: 'settings', features: ['CALLS-22', 'CALLS-23', 'CALLS-91', 'CALLS-16'],
    title: 'Settings: Save call chat (off) and Ring sound (on) save at once; Devices; Always allowed is empty',
    run: async (t) => {
      await t.beforeLoad(FAKE_MEDIA);
      await home(t);
      await openSettings(t);
      t.expect((await t.state('switch', 'Save call chat with call history')).checked === false, 'Save call chat is on by default');
      t.expect((await t.state('switch', 'Ring sound')).checked === true, 'Ring sound is off by default');
      await t.find('combobox', 'Microphone');
      await t.find('combobox', 'Camera');
      await t.see('Always allowed');
      await t.see('No one.');
      await t.see('Who can call me');
      await t.shot('settings', { full: true });
      await t.click('switch', 'Ring sound');
      await t.until(async () => (await t.http('A', '/calls/settings')).data.ring_sound === false, 'ring_sound saved as off');
      await t.click('switch', 'Save call chat with call history');
      await t.until(async () => (await t.http('A', '/calls/settings')).data.save_chat === true, 'save_chat saved as on');
      t.expect((await t.state('switch', 'Ring sound')).checked === false, 'Ring sound did not turn off on screen');
      await t.shot('settings-changed');
      await t.press('Escape');
      await t.gone('dialog', 'Calls settings');
      // the choice stays after a reload
      await home(t);
      await openSettings(t);
      t.expect((await t.state('switch', 'Ring sound')).checked === false, 'Ring sound came back on after a reload');
    },
  },
  {
    id: 'settings-kit-drawer', group: 'drawer', features: ['CALLS-22', 'CALLS-23', 'CALLS-91', 'CALLS-24'],
    title: 'Calls settings is the kit\'s drawer, with every setting and word; the keyboard stays put; Escape and ⚙ close it',
    run: async (t) => {
      await t.beforeLoad(FAKE_MEDIA);
      await home(t);
      await openSettings(t);
      const kit = await t.eval(`(()=>{const d=[...document.querySelectorAll('[role=dialog]')].find(e=>/^Calls settings/.test((e.querySelector('h2')||{}).textContent||'')); return d ? {kit: d.classList.contains('nb-drawer'), own: !!document.querySelector('.cl-drawer'), text: d.textContent} : null;})()`);
      t.expect(kit && kit.kit && !kit.own, 'Calls settings isn\'t the kit\'s drawer: ' + JSON.stringify(kit && { kit: kit.kit, own: kit.own }));
      for (const w of ['Save call chat with call history', 'Kept on this device only. Off: the chat disappears when the call ends.', 'Ring sound', 'Play a sound for incoming calls.',
        'Microphone', 'Camera', 'Who can call me', 'Peers in your Calls group. Change it per peer with “Can call me”, or in Security.', 'Always allowed',
        'No one. When someone asks to record a call or take AI notes, “Always allow” on their request adds them here.', 'Call history', 'Clear call history'])
        t.expect(kit.text.includes(w), 'the drawer lost “' + w + '”');
      await t.shot('drawer', { full: true });
      // a switch that flips keeps the keyboard on it, and saves
      await t.eval(`[...document.querySelectorAll('[role=switch]')].find(b=>__km.name(b)==='Ring sound').focus()`);
      await t.press(' ');
      await t.until(async () => (await t.http('A', '/calls/settings')).data.ring_sound === false, 'ring_sound saved as off');
      t.expect(await t.eval(`__km.name(document.activeElement)==='Ring sound'`), 'the keyboard left Ring sound when it flipped');
      await t.press(' ');
      await t.until(async () => (await t.http('A', '/calls/settings')).data.ring_sound === true, 'ring_sound back on');
      // the clear confirm opens inside it
      await t.click('button', 'Clear call history');
      await t.find('textbox', 'Type clear to confirm');
      t.expect(await t.eval(`!!document.querySelector('.nb-drawer .cl-confirm')`), 'the confirm isn\'t in the drawer');
      await t.shot('drawer-clear');
      await t.click('button', 'Cancel');
      // Escape closes it and puts the keyboard back on ⚙
      await t.press('Escape');
      await t.gone('dialog', 'Calls settings');
      t.expect(await t.eval(`__km.name(document.activeElement)==='Settings'`), 'focus did not go back to Settings');
      // ⚙ opens it, ⚙ again closes it
      await t.click('button', 'Settings');
      await t.find('dialog', 'Calls settings');
      await t.click('button', 'Settings');
      await t.gone('dialog', 'Calls settings');
      // a phone: a sheet from the bottom
      await t.viewport(390, 844, true);
      await home(t);
      await openSettings(t);
      // a sheet from the bottom, as wide as the phone less the look's float
      // (Half-Light's floats 8 px in, every corner round; Graphite's none)
      const sheet = await t.eval(`(()=>{const d=document.querySelector('.nb-drawer'); if(!d) return null; const r=d.getBoundingClientRect(); return {sheet: d.classList.contains('nb-sheet'), left: Math.round(r.left), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom)};})()`);
      t.expect(sheet && sheet.sheet && (sheet.left === 0 || sheet.left === 8) && sheet.right === sheet.left && Math.abs(sheet.bottom - sheet.left) <= 1, 'Calls settings isn\'t a sheet on a phone: ' + JSON.stringify(sheet));
      await t.shot('drawer-phone', { full: true });
    },
  },
  {
    id: 'clear-history', group: 'clear', features: ['CALLS-24', 'CALLS-64'],
    title: 'Clear call history deletes nothing until you type clear',
    run: async (t) => {
      await home(t);
      await openSettings(t);
      await t.click('button', 'Clear call history');
      await t.find('textbox', 'Type clear to confirm');
      await t.see('can’t be undone');
      const confirm = async () => t.eval(`(()=>{const b=__km.all('button').filter(b=>__km.name(b)==='Clear call history'); return b.length ? b[b.length-1].disabled : null;})()`);
      t.expect((await confirm()) === true, 'the confirm button works before typing clear');
      await t.shot('confirm', { full: true });
      await t.fill('textbox', 'Type clear to confirm', 'clea');
      t.expect((await confirm()) === true, 'the confirm button works with "clea"');
      await t.fill('textbox', 'Type clear to confirm', 'clear');
      t.expect((await confirm()) === false, 'the confirm button stays off after typing clear');
      await t.click('button', 'Cancel');
      await t.gone('textbox', 'Type clear to confirm');
      await t.click('button', 'Clear call history');
      await t.fill('textbox', 'Type clear to confirm', 'clear');
      await t.press('Enter');
      await t.gone('textbox', 'Type clear to confirm');
      await t.find('button', 'Clear call history');
    },
  },
  {
    id: 'phone', group: 'main', features: ['CALLS-27'],
    title: 'At 390 px the page fits, and Settings opens on top of it',
    run: async (t) => {
      await t.viewport(390, 844, true);
      await home(t);
      await t.shot('phone-list');
      await openSettings(t);
      await t.shot('phone-settings');
      await t.press('Escape');
      await openAbout(t);
      await t.shot('phone-about');
    },
  },
  {
    id: 'keyboard', group: 'main', features: [],
    title: 'The keyboard reaches ⌂, ⚙ and ?; Enter on ⚙ opens Settings and Escape gives focus back',
    run: async (t) => {
      await home(t);
      const seen = [];
      for (let i = 0; i < 14; i++) {
        await t.press('Tab');
        seen.push(await t.eval(`(()=>{const a=document.activeElement; return a ? (__km.name(a)||a.tagName) : ''})()`));
      }
      t.ctx.note = seen.join(' › ');
      for (const want of ['All apps', 'Settings']) t.expect(seen.includes(want), want + ' is not in the Tab order: ' + seen.join(' › '));
      t.expect(seen.includes('About Calls') || seen.includes('Help'), '? is not in the Tab order: ' + seen.join(' › '));
      await t.eval(`[...document.querySelectorAll('button')].find(b=>__km.name(b)==='Settings').focus()`);
      await t.shot('focus-settings', { keepFocus: true });
      await t.press('Enter');
      await t.find('dialog', 'Calls settings');
      await t.press('Escape');
      await t.gone('dialog', 'Calls settings');
      t.expect(await t.eval(`__km.name(document.activeElement)==='Settings'`), 'focus did not go back to Settings');
    },
  },
  {
    id: 'signed-out', group: 'main', features: ['CALLS-30'],
    title: 'Without a session, Calls sends you to sign in',
    run: async (t) => {
      await t.open(PAGE, { as: null });
      await t.until(() => t.eval(`/login/.test(location.pathname)`), 'redirect to the sign-in page', 10000);
      await t.shot('sign-in');
    },
  },
  {
    id: 'non-admin', group: 'main', features: [],
    title: 'A signed-in user who is not an admin: sent to sign in before the move, the No access page after it',
    run: async (t) => {
      await t.open(PAGE, { as: 'tester', settle: 1500 });
      t.ctx.note = 'lands on ' + (await t.eval('location.pathname'));
      await t.sleep(800);
      await t.shot('non-admin');
    },
  },
  {
    id: 'insecure', group: 'lan', features: ['CALLS-29', 'CALLS-54'],
    title: 'From another device over plain http, Calls says it can’t use the camera or microphone',
    run: async (t) => {
      const i = t.instance('A');
      const url = i.url.replace('127.0.0.1', t.otherAddress);
      await t.page.setCookie(url, 'sessionid', i.sessions.admin);
      await t.page.goto(url + PAGE, { settle: 2000 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      await t.see('can’t use a camera or microphone');
      await t.shot('insecure', { full: true });
    },
  },

  // ---------------------------------------------------------------- an older Newbound
  // The moved page on a device whose Newbound is older than the kit (kit v1
  // "Older peers"): it must say so clearly, never stay empty. Faked in the page:
  // app.ui's version is hidden (an app.ui before ui.version), or app.ui never
  // calls uiReady (older still). Before the move the page doesn't use app.ui,
  // so it simply works.
  {
    id: 'old-newbound', group: 'main', features: [],
    title: 'On an older Newbound (kit v4, before the spot under the header), Calls says it needs a newer one, with Peers and All apps',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'version',{configurable:true,get(){return 4},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 1500 });
      const old = await t.until(pageState(t), 'the page draws', 15000);
      t.ctx.note = old === 'message' ? 'says it needs a newer Newbound' : 'works (not on the kit)';
      t.expect(old === 'message' || !(await onKit(t)), 'the page is on the kit, yet it started on an older Newbound');
      if (old === 'message') { await t.find('link', 'Open Peers'); await t.find('link', 'All apps'); }
      await t.shot('old-newbound');
    },
  },
  {
    id: 'no-ui-ready', group: 'main', features: [],
    title: 'If app.ui never calls uiReady, Calls says it needs a newer Newbound within 10 seconds, never an empty page',
    run: async (t) => {
      await t.beforeLoad(`(()=>{Object.defineProperty(HTMLBodyElement.prototype,'ui',{configurable:true,get(){return this.__kmui},set(v){Object.defineProperty(v,'ready',{configurable:true,get(){return function(){}},set(){}});this.__kmui=v;}});})()`);
      await t.open(PAGE, { settle: 1500 });
      const st = await t.until(pageState(t), 'something on the page', 12000);
      t.ctx.note = st;
      t.expect(st === 'message' || !(await onKit(t)), 'the page is on the kit, yet it started without uiReady');
      await t.shot('no-ui-ready');
    },
  },

  // ---------------------------------------------------------------- two devices
  {
    id: 'peer-page', group: 'pair', features: ['CALLS-01', 'CALLS-02', 'CALLS-03', 'CALLS-25'],
    title: 'The list shows the peer online; its page has Audio call, Video call, the Can call me switch and the history',
    run: async (t) => {
      await home(t);
      const b = await other(t);
      await t.find(null, row(b.name), { timeout: 20000 });
      await t.see('No calls yet');
      await t.shot('list');
      await pick(t, b.name);
      await t.see('Online');
      await t.until(async () => !(await t.state('button', 'Video call')).disabled, 'Video call is ready', 20000);
      t.expect(!(await t.state('button', 'Audio call')).disabled, 'Audio call is off');
      // each is an admin on the other, so the switch is on and fixed
      const sw = await t.state('switch', b.name + ' can call me');
      t.expect(sw.checked === true, 'Can call me is off for an admin');
      await t.see('is an admin on this device');
      await t.see('Calls with ' + b.name, { timeout: 3000 }).catch(() => t.see('CALLS WITH ' + b.name.toUpperCase()));
      await t.shot('peer', { full: true });
      // back to the list: the path's "Calls"
      if (await t.has('button', 'Calls')) await t.click('button', 'Calls');
      else await t.click('link', 'Calls');
      await t.gone('button', 'Video call');
    },
  },
  {
    id: 'deep-link', group: 'pair', features: ['CALLS-28'],
    title: 'A link to a peer opens their page but never starts a call by itself',
    run: async (t) => {
      const b = await other(t);
      await t.open(PAGE + '#call=' + b.id + '&kind=video', { settle: 1500 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      await t.find('heading', b.name, { timeout: 15000 });
      await t.sleep(3000);
      t.expect(!(await t.has('button', 'Cancel the call')), 'a call started from a plain link');
      const st = (await t.http('A', '/calls/active')).data;
      t.expect(!st || !st.length, 'a call is active: ' + JSON.stringify(st));
    },
  },
  {
    id: 'ring-decline', group: 'ring', features: ['CALLS-02', 'CALLS-04', 'CALLS-06', 'CALLS-21'],
    title: 'B calls; A rings with Answer and Decline; Decline ends it, B is told, both histories have it',
    run: async (t) => {
      await home(t);
      const bpeer = await other(t);
      const { b, aName } = await callFrom(t, 'audio');
      await b.find('button', 'Cancel the call', { timeout: 15000 });
      await b.shot('calling');
      await t.find('alertdialog', 'Incoming call from ' + bpeer.name, { timeout: 20000 });
      await t.find('button', 'Answer');
      await t.find('button', 'Decline');
      await t.shot('incoming');
      await t.click('button', 'Decline');
      await t.gone('alertdialog', 'Incoming call from ' + bpeer.name);
      await b.find('heading', aName + ' can’t answer right now', { timeout: 15000 });
      await b.shot('declined');
      const ha = await t.until(async () => { const h = await history(t, 'A', bpeer.id); return h.length ? h : null; }, 'a history row on A');
      t.expect(ha[0].result === 'declined' && ha[0].dir === 'in', 'A has ' + JSON.stringify(ha[0]));
      await pick(t, bpeer.name);
      await t.see('Incoming · Declined');
      await t.shot('history', { full: true });
      await b.click('button', 'Close');
    },
  },
  {
    id: 'answer-hangup', group: 'answer', features: ['CALLS-05', 'CALLS-16', 'CALLS-49'],
    title: 'A video call answered with Audio only: the call screen has its controls, Record among them; Hang up ends it on both',
    run: async (t) => {
      await t.beforeLoad(FAKE_MEDIA);
      await home(t);
      const bpeer = await other(t);
      const { b } = await callFrom(t, 'video');
      await t.find('alertdialog', 'Incoming call from ' + bpeer.name, { timeout: 20000 });
      await t.find('button', 'Audio only');
      await t.click('button', 'Audio only', { settle: 1500 });
      await t.find('button', 'Hang up', { timeout: 15000 });
      for (const c of ['Mute', 'Chat']) await t.find('button', c);
      await t.find('button', /^(Microphone, camera and speaker|Devices)$/);
      // Record is there in every call (Calls 8); it waits for the call to connect
      await t.find('button', /record/i);
      // without the Call notes add-on there is no Notes button
      t.expect(!(await t.has('button', /^(Take notes with AI|The notes panel)/)), 'a Notes button without Call notes');
      await t.shot('call');
      await t.click('button', 'Hang up', { settle: 1200 });
      await t.find('button', 'Close', { timeout: 15000 });
      await b.find('button', 'Close', { timeout: 20000 });
      await t.shot('ended');
      await t.click('button', 'Close');
      await t.gone('button', 'Hang up');
      const ha = await t.until(async () => { const h = await history(t, 'A', bpeer.id); return h.length ? h : null; }, 'a history row on A');
      t.ctx.note = 'A history: ' + JSON.stringify(ha[0]).slice(0, 200);
    },
  },
  {
    id: 'ring-other-page', group: 'banner', features: ['CALLS-10', 'CALLS-12'],
    title: 'A call rings on another Newbound page (Applications) with Answer and Decline; ✕ stops it here',
    run: async (t) => {
      await t.open('/app/index.html', { settle: 1500 });
      if (await t.has('button', 'Not now')) await t.click('button', 'Not now');
      const bpeer = await other(t);
      const { b } = await callFrom(t, 'audio');
      await t.find('button', 'Answer', { timeout: 25000 });
      await t.find('button', 'Decline');
      await t.see(bpeer.name);
      await t.shot('banner');
      await t.click('button', 'Decline');
      await t.gone('button', 'Answer', { timeout: 10000 });
      await b.find('button', 'Close', { timeout: 15000 });
      await t.shot('after-decline');
    },
  },

  {
    id: 'missed-other-page', group: 'missed', features: ['CALLS-12'],
    title: 'B gives up ringing: on another page with the kit\'s header A gets "Missed audio call from B · time" in the spot under it, with Call back and ✕; ✕ brings back what it replaced',
    run: async (t) => {
      await t.open('/app/index.html', { settle: 1500 });
      const spot = () => t.eval(`(function(){var s=document.querySelector('.nb-slot'); if(!s||s.hidden) return ''; var b=Array.from(s.children).find(function(e){return !e.hidden}); return b ? b.textContent + ' | ' + Array.from(b.querySelectorAll('button')).map(function(x){return x.getAttribute('aria-label')||x.textContent}).join(',') : ''})()`);
      const card = () => t.eval(`(function(){var e=document.querySelector('.cr-root .cr'); return e ? e.textContent : ''})()`);
      const ask = await spot();             // the alerts ask, when this browser can be asked
      const bpeer = await other(t);
      const { b } = await callFrom(t, 'audio');
      await t.find('button', 'Answer', { timeout: 25000 });
      await b.click('button', 'Cancel the call');
      const where = await t.until(async () => /Missed audio call from/.test(await spot()) ? 'spot' : (/Missed audio call/.test(await card()) ? 'card' : null), 'the missed call', 20000);
      t.ctx.note = where === 'spot' ? 'in the spot under the header' : 'a floating card';
      await t.find('button', 'Call back');
      await t.shot('missed');
      if (where === 'spot') {
        const sp = await spot();
        t.expect(new RegExp('^Missed audio call from ' + bpeer.name + ' · \\d\\d:\\d\\d').test(sp), 'the banner says ' + sp);
        t.expect(/Call back,Dismiss$/.test(sp), 'Call back and ✕: ' + sp);
        t.expect(!(await card()), 'a floating card too: ' + await card());
        await t.click('button', 'Dismiss');
        await t.until(async () => !/Missed/.test(await spot()), 'the banner goes', 5000);
        t.expect((await spot()) === ask, 'what it replaced is back: "' + await spot() + '", was "' + ask + '"');
      } else {
        await t.click('button', 'Dismiss');
        await t.until(async () => !(await card()), 'the card goes', 5000);
      }
      await t.shot('dismissed');
      t.expect(!(await t.has('button', 'Call back')), 'Call back is still there');
    },
  },

  // ---------------------------------------------------------------- themes
  ...themeTasks(PAGE),
];
