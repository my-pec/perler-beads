// 首页改版截图：桌面 / 移动 / 暗色，各量一次布局（是否溢出、点阵卡片尺寸）
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_BASE || 'http://127.0.0.1:3121/';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hbeauty-'));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9381', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 60; i++) { try { const l = await (await fetch('http://127.0.0.1:9381/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws);
let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } });
const send = (m, p = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method: m, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (f) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); };

await send('Page.enable'); await send('Runtime.enable');

async function visit(w, h, out, scheme) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme || 'light' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 500 ? 2 : 1, mobile: w < 500 });
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 60; i++) { if (await ev("document.body && document.body.innerText.includes('上传图片')")) break; await sleep(400); }
  await sleep(1400);
  const geo = await ev(`(() => {
    const dots = Array.from(document.querySelectorAll('span')).filter(s => s.className.includes && s.className.includes('rounded-[2px]'));
    const grid = dots[0]?.parentElement?.parentElement;
    const card = grid?.parentElement;
    const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return {w:+b.width.toFixed(1), h:+b.height.toFixed(1), x:+b.x.toFixed(1), y:+b.y.toFixed(1)}; };
    const small = [...document.querySelectorAll('button,a,[role=button]')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.width < 40 || b.height < 32); })
      .map(e => ((e.textContent.trim() || e.getAttribute('aria-label') || '?').slice(0,10)) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
    return { dots: dots.length, grid: r(grid), card: r(card),
      docH: document.documentElement.scrollHeight, winH: innerHeight,
      overflowX: document.documentElement.scrollWidth > innerWidth,
      scrollW: document.documentElement.scrollWidth, innerW: innerWidth,
      smallTargets: small };
  })()`);
  console.log(`${w}x${h} ${scheme||'light'}:`, JSON.stringify(geo));
  await shot(out);
}

await visit(1440, 1000, 'verify/home-beauty-desktop.png');
await visit(390, 844, 'verify/home-beauty-mobile.png');
await visit(1440, 1000, 'verify/home-beauty-dark.png', 'dark');
await visit(768, 1024, 'verify/home-beauty-tablet.png');
console.log('DONE');
child.kill(); process.exit(0);
