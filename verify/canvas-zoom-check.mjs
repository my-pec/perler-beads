/**
 * 画布缩放与平移实机验证。
 *
 * 覆盖：
 *   ① 滚轮缩放：画布显示尺寸变大、缩放百分比变化
 *   ② 命中正确性：缩放前后同一个屏幕点悬停，提示的色号必须一致
 *   ③ 缩放限位：连续放大到 800%、连续缩小到 30%
 *   ④ 平移：平移工具 / 按住空格 拖动 → 滚动位置变化
 *   ⑤ 缩放条按钮：+/-/百分比复位都生效
 *   ⑥ 控制台无异常
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9363;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-'));
const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) {
      ws = page.webSocketDebuggerUrl;
      break;
    }
  } catch {}
  await sleep(300);
}
if (!ws) {
  console.error('连不上 Chrome 调试端口');
  child.kill();
  process.exit(1);
}

const sock = new WebSocket(ws);
const events = [];
let id = 0;
const pend = new Map();
await new Promise((res, rej) => {
  sock.addEventListener('open', res);
  sock.addEventListener('error', rej);
});
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { ok, bad } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result);
  } else events.push(m);
});
const send = (method, params = {}) =>
  new Promise((ok, bad) => {
    const mid = ++id;
    pend.set(mid, { ok, bad });
    sock.send(JSON.stringify({ id: mid, method, params }));
  });
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
};
const clickText = async (text, exact = false) =>
  ev(
    `(()=>{const list=[...document.querySelectorAll('button')];const b=list.find(x=>${exact ? `x.textContent.trim()==='${text}'` : `x.textContent.includes('${text}')`});if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );

const mouse = async (type, x, y, extra = {}) =>
  send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const clickAt = async (x, y) => {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { clickCount: 1 });
  await mouse('mouseReleased', x, y, { clickCount: 1 });
  await sleep(250);
};
const hover = async (x, y) => {
  await mouse('mouseMoved', x, y);
  await sleep(300);
};

/** 画布信息：显示尺寸、位图尺寸、缩放百分比、滚动位置 */
const canvasInfo = () =>
  ev(`(()=>{
    const cv=[...document.querySelectorAll('canvas')].find(c=>c.classList.contains('rounded'));
    if(!cv) return null;
    const r=cv.getBoundingClientRect();
    const sc=cv.closest('.overflow-auto');
    const label=[...document.querySelectorAll('button')].find(b=>/^[0-9]+%$/.test(b.textContent.trim()));
    return {
      cssW: Math.round(r.width), cssH: Math.round(r.height),
      bitmapW: cv.width, bitmapH: cv.height,
      left: Math.round(r.left), top: Math.round(r.top),
      zoom: label?label.textContent.trim():'',
      scrollLeft: sc?sc.scrollLeft:0, scrollTop: sc?sc.scrollTop:0,
      scrollW: sc?sc.scrollWidth:0, clientW: sc?sc.clientWidth:0,
    };
  })()`);

/** 滚轮（指针在画布上才拦截） */
const wheel = async (x, y, deltaY) => {
  await send('Input.dispatchMouseEvent', {
    type: 'mouseWheel',
    x,
    y,
    deltaX: 0,
    deltaY,
    pointerType: 'mouse',
  });
  await sleep(350);
};

/** 提示气泡里的色号 */
const tooltipKey = () =>
  ev(`(()=>{
    const el=[...document.querySelectorAll('div')].find(d=>d.className.includes('bg-gray-800')&&d.className.includes('pointer-events-none')&&d.textContent.trim().length>0);
    if(!el) return '';
    const spans=[...el.querySelectorAll('span')].map(s=>s.textContent.trim()).filter(Boolean);
    return spans[spans.length-1]||'';
  })()`);

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
for (let i = 0; i < 80; i++) {
  if (
    await ev(
      "document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3"
    )
  )
    break;
  await sleep(500);
}
await sleep(1500);

// 上传图片
{
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
}
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(2000);

const results = {};

// ① 滚轮缩放
const before = await canvasInfo();
console.log('缩放前：', JSON.stringify(before));
if (!before) {
  console.error('✖ 没找到画布');
  child.kill();
  process.exit(1);
}
// 取画布中心（缩放锚点）
const cx = before.left + before.cssW / 2;
const cy = before.top + before.cssH / 2;
await wheel(cx, cy, -120);
const after = await canvasInfo();
console.log('滚轮放大后：', JSON.stringify(after));
results.wheelZoom = after.cssW > before.cssW && after.zoom !== before.zoom;
await shot(path.join(OUT_DIR, 'canvas-zoom-1.png'));

// ② 命中正确性：以画布中心为锚点缩放，中心那一格的色号必须不变
{
  const info0 = await canvasInfo();
  const px = info0.left + Math.round(info0.cssW / 2);
  const py = info0.top + Math.round(info0.cssH / 2);
  await hover(px, py);
  const keyBefore = await tooltipKey();
  // 以光标（画布中心）为锚点放大：中心那一格应该还是同一格
  await wheel(px, py, -120);
  await wheel(px, py, -120);
  const info1 = await canvasInfo();
  await hover(info1.left + Math.round(info1.cssW / 2), info1.top + Math.round(info1.cssH / 2));
  const keyAfter = await tooltipKey();
  console.log(`命中一致性：缩放前=${keyBefore} / 缩放后=${keyAfter}（缩放 ${info1.zoom}）`);
  results.hitTest = !!keyBefore && keyBefore === keyAfter;
}

// ③ 缩放限位
{
  let info = await canvasInfo();
  for (let i = 0; i < 40; i++) {
    info = await canvasInfo();
    if (info.zoom === '800%') break;
    await wheel(info.left + info.cssW / 2, info.top + info.cssH / 2, -120);
  }
  const max = await canvasInfo();
  for (let i = 0; i < 60; i++) {
    info = await canvasInfo();
    if (info.zoom === '30%') break;
    await wheel(info.left + info.cssW / 2, info.top + info.cssH / 2, 120);
  }
  const min = await canvasInfo();
  console.log(`限位：最大 ${max.zoom}（${max.cssW}px），最小 ${min.zoom}（${min.cssW}px）`);
  results.limits = max.zoom === '800%' && min.zoom === '30%';
  await shot(path.join(OUT_DIR, 'canvas-zoom-2-min.png'));
}

// 复位到 100%
await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>/^[0-9]+%$/.test(x.textContent.trim()));if(b){b.click();return true}return false})()`
);
await sleep(400);

// ④ 平移（平移工具 + 按住空格）
{
  await clickText('编辑', true);
  await sleep(900);
  const toolClicked = await ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title^="平移"]')][0];if(!b)return false;b.click();return true})()`
  );
  await sleep(300);
  // 先放大到明显溢出，才有可滚动的空间
  let info = await canvasInfo();
  for (let i = 0; i < 6; i++) {
    info = await canvasInfo();
    await wheel(info.left + info.cssW / 2, info.top + info.cssH / 2, -120);
  }
  const zoomed = await canvasInfo();
  const px = zoomed.left + zoomed.cssW / 2;
  const py = zoomed.top + zoomed.cssH / 2;
  await mouse('mouseMoved', px, py);
  await mouse('mousePressed', px, py, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 5; i++) {
    await mouse('mouseMoved', px - 40 * i, py, { buttons: 1 });
    await sleep(40);
  }
  await mouse('mouseReleased', px - 200, py, { clickCount: 1 });
  await sleep(400);
  const panned = await canvasInfo();
  console.log(
    `平移工具：点击=${toolClicked} 缩放=${zoomed.zoom} 滚动 ${zoomed.scrollLeft}→${panned.scrollLeft}`
  );
  results.panTool = toolClicked && panned.scrollLeft !== zoomed.scrollLeft;

  // 按住空格临时平移（先切回画笔工具）
  await ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title^="画笔"]')][0];if(!b)return false;b.click();return true})()`
  );
  await sleep(300);
  const info2 = await canvasInfo();
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: ' ',
    code: 'Space',
    windowsVirtualKeyCode: 32,
    text: ' ',
  });
  await sleep(200);
  const sx = info2.left + info2.cssW / 2;
  const sy = info2.top + info2.cssH / 2;
  await mouse('mouseMoved', sx, sy);
  await mouse('mousePressed', sx, sy, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= 5; i++) {
    await mouse('mouseMoved', sx + 40 * i, sy, { buttons: 1 });
    await sleep(40);
  }
  await mouse('mouseReleased', sx + 200, sy, { clickCount: 1 });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: ' ',
    code: 'Space',
    windowsVirtualKeyCode: 32,
  });
  await sleep(400);
  const spacePanned = await canvasInfo();
  console.log(`空格平移：滚动 ${info2.scrollLeft}→${spacePanned.scrollLeft}`);
  results.spacePan = spacePanned.scrollLeft !== info2.scrollLeft;
}

// ⑤ 缩放条按钮
{
  const before2 = await canvasInfo();
  const plus = await ev(
    `(()=>{const b=document.querySelector('button[aria-label="放大画布"]');if(!b)return false;b.click();return true})()`
  );
  await sleep(400);
  const after2 = await canvasInfo();
  const minus = await ev(
    `(()=>{const b=document.querySelector('button[aria-label="缩小画布"]');if(!b)return false;b.click();return true})()`
  );
  await sleep(400);
  const after3 = await canvasInfo();
  console.log(`缩放条：${before2.zoom} →+ ${after2.zoom} →- ${after3.zoom}`);
  results.zoomButtons = plus && minus && after2.zoom !== before2.zoom && after3.zoom !== after2.zoom;
}

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '滚轮缩放改变画布尺寸': results.wheelZoom,
  '缩放前后命中一致（同一屏幕点同一色号）': results.hitTest,
  '缩放限位 30%–800%': results.limits,
  '平移工具可拖动画布': results.panTool,
  '按住空格可临时平移': results.spacePan,
  '缩放条按钮生效': results.zoomButtons,
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
let allOk = true;
for (const [k, v] of Object.entries(checks)) {
  if (!v) allOk = false;
  console.log('  ' + k + '：' + (v ? '✔' : '✖'));
}

child.kill();
process.exit(allOk ? 0 : 1);
