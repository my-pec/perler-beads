/**
 * 拼豆模式（施工进度）实机验证（对着线上跑）。
 *
 * 覆盖：切到「拼豆」→ 面板出现 → 计时器在走 → 点画布格子能标记为已摆放
 *      → 打开分割线后画布确实变了。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9353;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'beadmode-'));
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
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
};
const clickText = async (text) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${text}');if(b){b.click();return true}return false})()`
  );
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
for (let i = 0; i < 80; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3")) break;
  await sleep(500);
}
await sleep(1500);

for (let attempt = 0; attempt < 3; attempt++) {
  if (attempt > 0) {
    await send('Page.navigate', { url: APP });
    for (let i = 0; i < 40; i++) {
      if (await ev("document.body.innerText.includes('上传图片')")) break;
      await sleep(500);
    }
    await sleep(1200);
  }
  await setFileOn('input[type=file]', IMAGE);
  let ok = false;
  for (let i = 0; i < 60; i++) {
    if (await ev("document.body.innerText.includes('横轴切割数量')")) {
      ok = true;
      break;
    }
    await sleep(500);
  }
  if (ok) break;
}
if (!(await ev("document.body.innerText.includes('横轴切割数量')"))) {
  console.error('✖ 上传后没有进入工作台');
  child.kill();
  process.exit(1);
}
await sleep(2000);

// 切到拼豆模式
console.log('切到拼豆模式：', await clickText('拼豆'));
await sleep(1500);
const panelText = await ev(
  `(()=>{const el=[...document.querySelectorAll('h3')].find(x=>x.textContent.trim()==='拼豆进度');return el?el.closest('section').innerText.replace(/\\n+/g,' | '):''})()`
);
console.log('拼豆进度面板：', panelText.slice(0, 220));
await shot(path.join(OUT_DIR, 'bead-mode-1-panel.png'));

// 计时器在走？
const timerBefore = await ev(
  `(()=>{const m=document.body.innerText.match(/\\b\\d{1,2}:\\d{2}\\b/);return m?m[0]:''})()`
);
await sleep(2600);
const timerAfter = await ev(
  `(()=>{const m=document.body.innerText.match(/\\b\\d{1,2}:\\d{2}\\b/);return m?m[0]:''})()`
);
console.log('计时器：', timerBefore, '→', timerAfter);

// 点画布格子 → 标记已摆放
// 注意：要先把画布滚进视口，否则视口坐标落在窗口外，事件不会命中 canvas
await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(cv)cv.scrollIntoView({block:'center'});return !!cv})()`
);
await sleep(600);
const canvasBox = await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return null;const r=cv.getBoundingClientRect();const vh=window.innerHeight;const y=Math.min(Math.max(r.top+30,10),vh-30);const x=Math.min(Math.max(r.left+r.width/2,10),window.innerWidth-10);return {x:Math.round(x),y:Math.round(y),w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top),vh:vh}})()`
);
console.log('画布位置：', JSON.stringify(canvasBox));
if (canvasBox) {
  // 多点几个位置，避免正好落在透明/外部格子上
  const spots = [
    [canvasBox.x, canvasBox.y],
    [canvasBox.x - Math.round(canvasBox.w * 0.25), canvasBox.y + 40],
    [canvasBox.x + Math.round(canvasBox.w * 0.25), canvasBox.y + 40],
  ];
  for (const [sx, sy] of spots) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: sx, y: sy });
    await send('Input.dispatchMouseEvent', {
      type: 'mousePressed',
      x: sx,
      y: sy,
      button: 'left',
      clickCount: 1,
    });
    await send('Input.dispatchMouseEvent', {
      type: 'mouseReleased',
      x: sx,
      y: sy,
      button: 'left',
      clickCount: 1,
    });
    await sleep(250);
  }
  await sleep(700);
}
const progressText = await ev(
  `(()=>{const m=document.body.innerText.match(/总进度 (\\d+)\\/(\\d+) 颗/);return m?m[0]:''})()`
);
console.log('点格子后的总进度：', progressText);
await shot(path.join(OUT_DIR, 'bead-mode-2-placed.png'));

// 引导模式（最近 / 大块 / 边缘优先）
const guidanceModes = await ev(
  `(()=>{const t=document.body.innerText;return {最近优先:t.includes('最近优先'),大块优先:t.includes('大块优先'),边缘优先:t.includes('边缘优先')}})()`
);
console.log('引导模式三项：', JSON.stringify(guidanceModes));
const modeChanged = await ev(
  `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='最近优先');if(!b)return false;b.click();return true})()`
);
await sleep(500);
const currentAfterMode = await ev(
  `(()=>{const h=[...document.querySelectorAll('h3')].find(x=>x.textContent.trim()==='拼豆进度');if(!h)return '';const m=h.closest('section').innerText.match(/\\n([A-Z0-9#]+)\\n/);return m?m[1]:''})()`
);
console.log('切到「最近优先」后当前色：', currentAfterMode || '（未取到）');

// 分割线开关（在「显示」页签里）
await clickText('显示');
await sleep(400);
const hash = `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return 'nocanvas';const ctx=cv.getContext('2d');const d=ctx.getImageData(0,0,cv.width,cv.height).data;let s=0;for(let i=0;i<d.length;i+=13)s=(s*31+d[i])%1000000007;return s})()`;
const hashBefore = await ev(hash);
const toggled = await ev(
  `(()=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent.includes('网格分割线'));if(!el)return false;const cb=el.querySelector('input[type=checkbox]');if(!cb)return false;cb.click();return true})()`
);
await sleep(700);
const hashAfter = await ev(hash);
console.log('分割线开关：', toggled, '画布哈希变化：', hashBefore !== hashAfter);
await shot(path.join(OUT_DIR, 'bead-mode-3-section.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const placedOk = /总进度 [1-9]/.test(progressText || '');
const timerOk = !!timerBefore && timerBefore !== timerAfter;
const guidanceOk = guidanceModes && guidanceModes.最近优先 && guidanceModes.大块优先 && guidanceModes.边缘优先 && modeChanged;
console.log('\n结论：');
console.log('  面板出现：', panelText ? '✔' : '✖');
console.log('  计时器在走：', timerOk ? '✔' : '✖');
console.log('  点格子能标记已摆放：', placedOk ? '✔' : '✖');
console.log('  引导模式三项可选：', guidanceOk ? '✔' : '✖');
console.log('  分割线生效：', hashBefore !== hashAfter ? '✔' : '✖');
console.log('  控制台无异常：', errors.length === 0 ? '✔' : '✖');

child.kill();
process.exit(panelText && timerOk && placedOk && guidanceOk && hashBefore !== hashAfter && errors.length === 0 ? 0 : 1);
