// 线上首页截图复验：直接打开 https://pindou.showai.online/ 量点阵并截图（亮/暗）
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_BASE || 'https://pindou.showai.online/';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'lshot-'));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9361', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 60; i++) { try { const l = await (await fetch('http://127.0.0.1:9361/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws);
let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } });
const send = (m, p = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method: m, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (f) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(f, Buffer.from(s.data, 'base64')); };
await send('Page.enable'); await send('Runtime.enable');

for (const [scheme, out] of [['light', 'verify/live-home-light.png'], ['dark', 'verify/live-home-dark.png']]) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 90; i++) { if (await ev("document.body && document.body.innerText.includes('上传图片')")) break; await sleep(500); }
  await sleep(2000);
  const geo = await ev(`(() => {
    const dots = Array.from(document.querySelectorAll('span')).filter(s => s.className.includes && s.className.includes('rounded-[2px]'));
    const grid = dots[0]?.parentElement?.parentElement, card = grid?.parentElement;
    const r = (e) => e ? { w: +e.getBoundingClientRect().width.toFixed(1), h: +e.getBoundingClientRect().height.toFixed(1) } : null;
    const t = document.body.innerText;
    const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('上传图片'));
    const zone = btn?.parentElement;
    const bs = zone ? getComputedStyle(zone) : null;
    const btns = btn ? getComputedStyle(btn) : null;
    return {
      dots: dots.length, grid: r(grid), card: r(card), docH: document.documentElement.scrollHeight, winH: innerHeight,
      chipLeft: ['色标准色板', '套店家色号'].filter(s => t.includes(s)),
      cardBg: card ? getComputedStyle(card).backgroundColor : null,
      cardRadius: card ? getComputedStyle(card).borderRadius : null,
      // 玻璃质感：容器应有长模糊、无虚线；主按钮应是单色（backgroundImage: none）
      zoneBlur: bs ? bs.backdropFilter : null,
      zoneDashed: bs ? bs.borderStyle : null,
      btnBg: btns ? btns.backgroundColor : null,
      btnGradient: btns ? btns.backgroundImage : null,
    };
  })()`);
  console.log(scheme, JSON.stringify(geo));
  await shot(out);
}
console.log('DONE');
child.kill(); process.exit(0);
