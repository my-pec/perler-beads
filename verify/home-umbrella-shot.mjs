// 首页伞形点阵截图：起静态服务 -> 亮色模式 -> 桌面/移动截图 + 量一下卡片是否溢出 300px 列
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const ROOT = path.resolve(process.cwd(), 'out');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  let f = path.join(ROOT, p);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) {
    const alt = p.endsWith('/') ? path.join(p, 'index.html') : p + '.html';
    f = path.join(ROOT, alt);
  }
  if (!fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  res.end(fs.readFileSync(f));
});
await new Promise((r) => server.listen(3101, '127.0.0.1', r));

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hshot-'));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9351', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 60; i++) { try { const l = await (await fetch('http://127.0.0.1:9351/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws);
let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } });
const send = (m, p = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method: m, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (f) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); };

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

async function visit(w, h, out, scheme) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme || 'light' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: w < 500 ? 2 : 1, mobile: w < 500 });
  await send('Page.navigate', { url: 'http://127.0.0.1:3101/' });
  for (let i = 0; i < 60; i++) { if (await ev("document.body && document.body.innerText.includes('上传图片')")) break; await sleep(400); }
  await sleep(1200);
  const geo = await ev(`(() => {
    const dots = Array.from(document.querySelectorAll('span')).filter(s => s.className.includes && s.className.includes('rounded-[2px]'));
    const grid = dots[0]?.parentElement?.parentElement;
    const card = grid?.parentElement;
    const col = card?.parentElement;
    const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return {w:+b.width.toFixed(1), h:+b.height.toFixed(1), x:+b.x.toFixed(1)}; };
    return { dots: dots.length, grid: r(grid), card: r(card), col: r(col),
      docH: document.documentElement.scrollHeight, winH: innerHeight,
      overflowX: document.documentElement.scrollWidth > innerWidth };
  })()`);
  console.log(`${w}x${h}:`, JSON.stringify(geo));
  await shot(out);
}
await visit(1440, 1000, 'verify/home-landing-new.png');
await visit(390, 844, 'verify/home-landing-new-mobile.png');
await visit(1440, 1000, 'verify/home-landing-new-dark.png', 'dark');
console.log('DONE');
child.kill(); server.close(); process.exit(0);
