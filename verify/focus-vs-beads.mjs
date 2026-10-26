/**
 * 核实「专心拼豆 /focus」与工作台「拼豆」模式是否重复：
 * 分别展开两边的全部底栏面板，导出文字与截图。
 * 产出：verify/cmp/focus-vs-beads.json + probe-*.png
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = 'https://pindou.showai.online';
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/cmp';
const PORT = 9374;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'focusprobe-'));
const chromeArgs = ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`, '--window-size=390,844', 'about:blank'];
if (proxyAlive) { chromeArgs.unshift('--proxy-bypass-list=127.0.0.1;localhost'); chromeArgs.unshift('--proxy-server=http://127.0.0.1:59656'); }
const child = spawn(CHROME, chromeArgs, { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try { const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json(); wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl; } catch {}
  if (!wsUrl) await sleep(250);
}
const sock = new WebSocket(wsUrl);
let id = 0;
const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); }
});
const send = (method, params = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => { const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(file, Buffer.from(s.data, 'base64')); };
await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

const goto = async (url) => {
  await send('Page.navigate', { url });
  for (let i = 0; i < 80; i++) { if (await ev('document.readyState==="complete" && document.body && document.body.innerText.length>20')) break; await sleep(400); }
  for (let i = 0; i < 20; i++) { if (await ev("!!document.documentElement.getAttribute('data-app-hydrated')")) break; await sleep(300); }
  await sleep(1500);
};
const clickText = (text) => ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.getBoundingClientRect().height>0&&(x.textContent||'').trim().startsWith('${text}'));if(!els.length)return false;els[0].click();return true})()`);
// 可见的弹层/抽屉/卡片文本：取屏幕上固定定位的大块 +  dialog
const panelText = () => ev(`(()=>{
  const pick=(el)=>{const r=el.getBoundingClientRect();return r.width>200&&r.height>80&&(el.innerText||'').trim().length>10};
  const els=[...document.querySelectorAll('div[role=dialog],aside,section,div')].filter(el=>{
    if(!pick(el))return false;
    const s=getComputedStyle(el);const r=el.getBoundingClientRect();
    return (s.position==='fixed'||s.position==='absolute'||el.tagName==='ASIDE'||el.getAttribute('role')==='dialog')&&r.bottom>200;
  });
  const d=els[els.length-1];
  if(d)return (d.innerText||'').replace(/\\n{2,}/g,'\\n').slice(0,900);
  return '(未找到浮层) body尾部: '+(document.body.innerText||'').slice(-400);
})()`);

const result = {};

// ── A. 工作台拼豆模式 ──
await goto(BASE + '/');
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 40; i++) { if (await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')")) break; await sleep(400); }
await clickText('完成'); await sleep(1500);
for (let i = 0; i < 60; i++) { if (await ev("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')")) break; await sleep(400); }
await sleep(1200);
await clickText('拼豆'); await sleep(1400);

result.workbench = {};
for (const tab of ['引导', '显示', '关于']) {
  const ok = await clickText(tab);
  await sleep(900);
  result.workbench[tab] = ok ? await panelText() : '(入口未找到)';
  await shot(path.join(OUTDIR, `probe-beads-${tab}.png`));
}
// 专心拼豆入口在页面什么位置
result.workbench.focusEntry = await ev(`(()=>{
  const els=[...document.querySelectorAll('button')].filter(b=>(b.textContent||'').includes('专心拼豆'));
  return els.map(b=>{const r=b.getBoundingClientRect();return {text:(b.textContent||'').trim(),visible:r.height>0,top:Math.round(r.top+scrollY)}});
})()`);

// ── B. /focus 页 ──
await goto(BASE + '/');
await ev(`(() => {
  const N = 20, M = 20;
  const A = { color: '#FF4D6D', count: 134 };
  const B = { color: '#2B2D42', count: 266 };
  const px = Array.from({ length: M }, (_, y) => Array.from({ length: N }, (_, x) => ({ color: (x + y) % 3 === 0 ? A.color : B.color })));
  localStorage.setItem('focusMode_pixelData', JSON.stringify(px));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
  localStorage.setItem('focusMode_colorCounts', JSON.stringify({ [A.color]: A, [B.color]: B }));
  localStorage.setItem('focusMode_selectedColorSystem', JSON.stringify('MARD'));
  return 'seeded';
})()`);
await goto(BASE + '/focus');
result.focus = {};
for (const tab of ['设置', '颜色', '定位']) {
  const ok = await clickText(tab);
  await sleep(900);
  result.focus[tab] = ok ? await panelText() : '(入口未找到)';
  await shot(path.join(OUTDIR, `probe-focus-${tab}.png`));
}

fs.writeFileSync(path.join(OUTDIR, 'focus-vs-beads.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
child.kill();
process.exit(0);
