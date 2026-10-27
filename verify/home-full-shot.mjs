// 首页改版：整页截图（captureBeyondViewport），桌面 / 移动 / 暗色
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_BASE || 'http://127.0.0.1:3121/';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hfull-'));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9401', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 60; i++) { try { const l = await (await fetch('http://127.0.0.1:9401/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws);
let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } });
const send = (m, p = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method: m, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (f, full) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full }); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); };

await send('Page.enable'); await send('Runtime.enable');

async function visit(w, h, out, scheme, full) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme || 'light' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 500 ? 2 : 1, mobile: w < 500 });
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 60; i++) { if (await ev("document.body && document.body.innerText.includes('上传图片')")) break; await sleep(400); }
  await sleep(1400);
  const geo = await ev(`(() => ({
    docH: document.documentElement.scrollHeight, winH: innerHeight,
    overflowX: document.documentElement.scrollWidth > innerWidth,
    mainOverflow: (() => { const m = document.querySelector('main'); return m ? { sh: m.scrollHeight, ch: m.clientHeight, clipped: m.scrollHeight > m.clientHeight + 1 } : null; })(),
    strip: (() => { const els = [...document.querySelectorAll('h3')].filter(e => ['智能色板','同色合并','图纸导出','本地处理'].includes(e.textContent.trim())); const r = els[0]?.getBoundingClientRect(); return r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), n: els.length } : null; })(),
  }))()`);
  console.log(`${w}x${h} ${scheme || 'light'}:`, JSON.stringify(geo));
  await shot(out, full);
}

await visit(1440, 1000, 'verify/home-full-desktop.png', 'light', true);
await visit(390, 844, 'verify/home-full-mobile.png', 'light', true);
await visit(1440, 1000, 'verify/home-full-dark.png', 'dark', true);
console.log('DONE');
child.kill(); process.exit(0);
