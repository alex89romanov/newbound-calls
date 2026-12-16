// A tiny Chrome DevTools Protocol driver: Node 22+ (global WebSocket and
// fetch), no npm packages. Starts a headless Chrome with a fake camera and
// microphone, and drives one tab per Browser.
//
//   const b = await Browser.launch({ name: 'a' });
//   const t = await b.tab();
//   await t.cookie('http://127.0.0.1:1234', 'sessionid', id);
//   await t.goto('http://127.0.0.1:1234/calls/index.html');
//   await t.eval('document.title');
//   await t.shot('/tmp/x.png');
//   await b.close();

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function chromePath() {
  if (process.env.CHROME) return process.env.CHROME;
  const c = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'];
  for (const p of c) if (existsSync(p)) return p;
  throw new Error('no Chrome found; set CHROME');
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function until(what, fn, ms = 20000, every = 150) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last; } catch (e) { last = e; }
    await sleep(every);
  }
  throw new Error('timed out waiting for ' + what + (last instanceof Error ? ': ' + last.message : ''));
}

class Tab {
  constructor(ws) {
    this.ws = ws; this.n = 0; this.wait = new Map(); this.handlers = []; this.logs = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(typeof e.data === 'string' ? e.data : e.data.toString());
      if (m.id && this.wait.has(m.id)) {
        const { res, rej } = this.wait.get(m.id); this.wait.delete(m.id);
        m.error ? rej(new Error(m.error.message)) : res(m.result);
      } else if (m.method) {
        if (m.method === 'Runtime.consoleAPICalled') this.logs.push(m.params.type + ': ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
        if (m.method === 'Runtime.exceptionThrown') this.logs.push('EXCEPTION: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
        for (const h of this.handlers) h(m);
      }
    };
  }
  send(method, params = {}) {
    const id = ++this.n;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((res, rej) => this.wait.set(id, { res, rej }));
  }
  async init() {
    await this.send('Page.enable'); await this.send('Runtime.enable'); await this.send('Network.enable');
  }
  async cookie(url, name, value) { await this.send('Network.setCookie', { url, name, value, path: '/' }); }
  async goto(url) {
    const loaded = new Promise((r) => { const h = (m) => { if (m.method === 'Page.loadEventFired') { this.handlers = this.handlers.filter((x) => x !== h); r(); } }; this.handlers.push(h); });
    await this.send('Page.navigate', { url });
    await Promise.race([loaded, sleep(15000)]);
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  }
  async size(width, height, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
  }
  async shot(path) {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(path, Buffer.from(r.data, 'base64'));
  }
  // A real mouse click at the centre of the first element matching sel.
  async click(sel) {
    const box = await this.eval(`(function(){var e=document.querySelector(${JSON.stringify(sel)}); if(!e) return null; e.scrollIntoView({block:'center'}); var r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width}})()`);
    if (!box || !box.w) throw new Error('nothing to click: ' + sel);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased'])
      await this.send('Input.dispatchMouseEvent', { type, x: box.x, y: box.y, button: 'left', clickCount: 1 });
  }
  async type(text) { await this.send('Input.insertText', { text }); }
  async key(key) {
    const code = key === 'Enter' ? 13 : key === 'Escape' ? 27 : 0;
    const text = key === 'Enter' ? '\r' : undefined;
    await this.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key, windowsVirtualKeyCode: code, text });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key, windowsVirtualKeyCode: code });
  }
}

export class Browser {
  static async launch({ name = 'b', headless = true, extra = [] } = {}) {
    const b = new Browser();
    b.dir = mkdtempSync(join(tmpdir(), 'calls-chrome-' + name + '-'));
    const args = [
      headless ? '--headless=new' : '', '--remote-debugging-port=0', '--user-data-dir=' + b.dir,
      '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--window-size=1280,800', ...extra, 'about:blank',
    ].filter(Boolean);
    b.proc = spawn(chromePath(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
    b.port = await new Promise((res, rej) => {
      let buf = '';
      const t = setTimeout(() => rej(new Error('Chrome did not start: ' + buf.slice(-2000))), 20000);
      b.proc.stderr.on('data', (d) => {
        buf += d;
        const m = buf.match(/DevTools listening on ws:\/\/[^:]+:(\d+)\//);
        if (m) { clearTimeout(t); res(+m[1]); }
      });
    });
    return b;
  }
  async tab() {
    const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
    let target = list.find((t) => t.type === 'page');
    if (!target) target = await (await fetch(`http://127.0.0.1:${this.port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const t = new Tab(ws);
    await t.init();
    return t;
  }
  // Page tabs open right now: their target ids.
  async pageIds() {
    const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
    return list.filter((t) => t.type === 'page').map((t) => t.id);
  }
  // The tab a page opened itself (window.open): the first page target not in `before`.
  async opened(before, ms = 15000) {
    let target = null;
    await until('a new tab', async () => {
      const list = await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json();
      target = list.find((t) => t.type === 'page' && !before.includes(t.id));
      return !!target;
    }, ms);
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const t = new Tab(ws);
    t.targetId = target.id;
    await t.init();
    return t;
  }
  async closeTab(t) {
    try { await t.ws.close(); } catch (e) {}
    if (t.targetId) try { await fetch(`http://127.0.0.1:${this.port}/json/close/${t.targetId}`); } catch (e) {}
  }
  async newTab() {
    const target = await (await fetch(`http://127.0.0.1:${this.port}/json/new?about:blank`, { method: 'PUT' })).json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    const t = new Tab(ws);
    await t.init();
    return t;
  }
  async close() {
    try { this.proc.kill('SIGKILL'); } catch (e) {}
    await sleep(300);
    try { rmSync(this.dir, { recursive: true, force: true }); } catch (e) {}
  }
}

// A Chrome inside another network namespace (Linux), driven over
// --remote-debugging-pipe, since its DevTools port would sit on that
// namespace's own loopback. `ns` is the pid of a process in that namespace.
export class NsBrowser {
  static async launch({ name = 'b', ns, extra = [] }) {
    const b = new NsBrowser();
    b.dir = mkdtempSync(join(tmpdir(), 'calls-chrome-' + name + '-'));
    const args = ['-t', String(ns), '-n', chromePath(),
      '--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + b.dir, '--no-sandbox',
      '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns',
      '--window-size=1280,800', ...extra, 'about:blank'];
    b.proc = spawn('nsenter', args, { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    b.out = b.proc.stdio[3]; // Chrome reads commands from fd 3
    b.n = 0; b.wait = new Map(); b.sessions = new Map(); let buf = '';
    b.proc.stdio[4].on('data', (d) => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\0')) >= 0) {
        const raw = buf.slice(0, i); buf = buf.slice(i + 1);
        const m = JSON.parse(raw);
        if (m.sessionId && b.sessions.has(m.sessionId)) { b.sessions.get(m.sessionId).onmessage({ data: raw }); continue; }
        if (m.id && b.wait.has(m.id)) { const { res, rej } = b.wait.get(m.id); b.wait.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
      }
    });
    await until('Chrome over the pipe', async () => { await b.send('Browser.getVersion'); return true; }, 20000, 300);
    return b;
  }
  send(method, params = {}) {
    const id = 1000000 + (++this.n);
    this.out.write(JSON.stringify({ id, method, params }) + '\0');
    return new Promise((res, rej) => this.wait.set(id, { res, rej }));
  }
  async attach(targetId) {
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const pipe = this.out;
    const fake = { send: (s) => { const o = JSON.parse(s); o.sessionId = sessionId; pipe.write(JSON.stringify(o) + '\0'); }, onmessage: null, close: () => {} };
    this.sessions.set(sessionId, fake);
    const t = new Tab(fake); // Tab sets fake.onmessage
    await t.init();
    return t;
  }
  async tab() {
    const { targetInfos } = await this.send('Target.getTargets');
    const p = targetInfos.find((x) => x.type == 'page') || await this.send('Target.createTarget', { url: 'about:blank' });
    return this.attach(p.targetId);
  }
  async close() {
    try { this.proc.kill('SIGKILL'); } catch (e) {}
    await sleep(300);
    try { rmSync(this.dir, { recursive: true, force: true }); } catch (e) {}
  }
}
