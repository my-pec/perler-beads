/**
 * 编辑工具实机验证（对着线上跑）。
 *
 * 覆盖：进入编辑模式 → 编辑工具面板出现 → 选颜色 →
 *      画笔拖动 / 直线 / 矩形（含实心与描边）/ 橡皮 / 取色 / 填充 / 选区（复制粘贴）
 *      每次操作都用画布像素哈希证明「画布真的变了」。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9355;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'edittools-'));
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
const clickText = async (text, scope = 'button') =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('${scope}')].find(x=>x.textContent.trim()==='${text}');if(b){b.click();return true}return false})()`
  );
// 工具按钮带快捷键角标（文案形如「直线（L）」），按 title 前缀定位更稳
const clickTool = async (label) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title^="${label}"]')][0];if(!b)return false;b.click();return true})()`
  );
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};

// 画布像素哈希：证明「画布真的变了」
const HASH = `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return 'nocanvas';const ctx=cv.getContext('2d');const d=ctx.getImageData(0,0,cv.width,cv.height).data;let s=0;for(let i=0;i<d.length;i+=13)s=(s*31+d[i])%1000000007;return s})()`;
const hash = async () => ev(HASH);

const mouse = async (type, x, y, extra = {}) =>
  send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });

const clickAt = async (x, y) => {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { clickCount: 1 });
  await mouse('mouseReleased', x, y, { clickCount: 1 });
  await sleep(250);
};

const dragTo = async (x1, y1, x2, y2, steps = 6) => {
  await mouse('mouseMoved', x1, y1);
  await mouse('mousePressed', x1, y1, { clickCount: 1, buttons: 1 });
  for (let i = 1; i <= steps; i++) {
    const x = Math.round(x1 + ((x2 - x1) * i) / steps);
    const y = Math.round(y1 + ((y2 - y1) * i) / steps);
    await mouse('mouseMoved', x, y, { buttons: 1 });
    await sleep(40);
  }
  await mouse('mouseReleased', x2, y2, { clickCount: 1 });
  await sleep(300);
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

// 1. 上传图片进工作台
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
await sleep(1500);

// 2. 进入编辑模式
console.log('切到编辑模式：', await clickText('编辑'));
await sleep(900);
const panelText = await ev(
  `(()=>{const h=[...document.querySelectorAll('h2')].find(x=>x.textContent.trim()==='编辑工具');return h?h.closest('section').innerText.replace(/\\n+/g,' | '):''})()`
);
console.log('编辑工具面板：', panelText.slice(0, 200));
const hasAllTools = await ev(
  `(()=>{const t=document.body.innerText;return ['画笔','橡皮','取色','填充','直线','矩形','选区'].every(k=>t.includes(k))})()`
);
console.log('七个工具齐全：', hasAllTools);
await shot(path.join(OUT_DIR, 'edit-tools-1-panel.png'));

// 3. 选一个颜色（悬浮调色盘里的色块）
const picked = await ev(
  `(()=>{const b=[...document.querySelectorAll('button[title*="("]')].find(x=>{const r=x.getBoundingClientRect();return r.width>4});if(b){b.click();return b.title}return ''})()`
);
console.log('选中颜色：', picked);
await sleep(400);

// 4. 画布坐标（滚进视口 + 取右侧区域，避开左侧悬浮调色盘）
await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(cv)cv.scrollIntoView({block:'center'});return !!cv})()`
);
await sleep(500);
const box = await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return null;const r=cv.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),vh:window.innerHeight}})()`
);
if (!box) {
  console.error('✖ 没找到画布');
  child.kill();
  process.exit(1);
}
const P = (fx, fy) => ({
  x: Math.round(box.l + box.w * fx),
  y: Math.round(Math.min(Math.max(box.t + box.h * fy, 12), box.vh - 12)),
});
const results = {};

// 画笔
{
  const a = P(0.6, 0.3);
  const b = P(0.8, 0.4);
  const before = await hash();
  await dragTo(a.x, a.y, b.x, b.y);
  const after = await hash();
  results.brush = before !== after;
  console.log('画笔拖动：', before !== after ? '✔ 画布变了' : '✖ 没变化');
}

// 直线
{
  await clickTool('直线');
  await sleep(300);
  const a = P(0.2, 0.6);
  const b = P(0.45, 0.75);
  const before = await hash();
  await dragTo(a.x, a.y, b.x, b.y);
  const after = await hash();
  results.line = before !== after;
  console.log('直线：', before !== after ? '✔ 画布变了' : '✖ 没变化');
}

// 矩形（实心 → 描边）
{
  await clickTool('矩形');
  await sleep(300);
  const a = P(0.55, 0.55);
  const b = P(0.75, 0.72);
  const before = await hash();
  await dragTo(a.x, a.y, b.x, b.y);
  const afterFilled = await hash();
  results.rect = before !== afterFilled;
  console.log('矩形（实心）：', before !== afterFilled ? '✔ 画布变了' : '✖ 没变化');

  // 关掉实心填充 → 只描边；换一块新区域画，否则原来那块实心的会被覆盖成同色、看不出变化
  const toggled = await ev(
    `(()=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent.includes('实心填充'));if(!el)return false;const cb=el.querySelector('input[type=checkbox]');if(!cb)return false;cb.click();return true})()`
  );
  await sleep(300);
  const c = P(0.8, 0.12);
  const d = P(0.92, 0.26);
  const beforeOutline = await hash();
  await dragTo(c.x, c.y, d.x, d.y);
  const afterOutline = await hash();
  results.rectOutline = toggled && beforeOutline !== afterOutline;
  console.log('矩形（描边）：', toggled && beforeOutline !== afterOutline ? '✔' : '✖');
  // 恢复实心
  await ev(
    `(()=>{const el=[...document.querySelectorAll('label')].find(x=>x.textContent.includes('实心填充'));const cb=el&&el.querySelector('input[type=checkbox]');if(cb)cb.click();return true})()`
  );
}

// 橡皮
{
  await clickTool('橡皮');
  await sleep(300);
  const a = P(0.3, 0.2);
  const before = await hash();
  await clickAt(a.x, a.y);
  const after = await hash();
  results.eraser = before !== after;
  console.log('橡皮：', before !== after ? '✔ 画布变了' : '✖ 没变化');
}

// 取色
{
  await clickTool('取色');
  await sleep(300);
  const currentBefore = await ev(
    `(()=>{const el=[...document.querySelectorAll('p')].find(x=>x.textContent.includes('未选择颜色')||x.textContent.includes('·'));return el?el.textContent:document.body.innerText.match(/当前[：:][^\\n]*/)?.[0]||''})()`
  );
  const a = P(0.5, 0.2);
  await clickAt(a.x, a.y);
  await sleep(400);
  const currentAfter = await ev(
    `(()=>{const m=document.body.innerText.match(/当前[：:]\\s*([^\\n]*)/);return m?m[1].trim():''})()`
  );
  results.picker = !!currentAfter && currentAfter !== '未选择颜色';
  console.log('取色前：', currentBefore, '→ 取色后：', currentAfter || '（空）');
}

// 填充
{
  await clickTool('填充');
  await sleep(300);
  // 点左上角的一整条色带（连通区域大一些，才看得出变化）
  const a = P(0.06, 0.06);
  const before = await hash();
  await clickAt(a.x, a.y);
  await sleep(400);
  const after = await hash();
  const toast = await ev(
    `(()=>{const m=document.body.innerText.match(/已填充 (\\d+) 格/);return m?Number(m[1]):0})()`
  );
  results.fill = toast > 0;
  console.log(
    '填充：',
    toast > 0 ? `✔ 填充了 ${toast} 格（画布变化 ${before !== after}）` : '✖ 没有出现填充提示'
  );
}

// 选区 + 复制 + 粘贴
{
  await clickTool('选区');
  await sleep(300);
  const a = P(0.25, 0.25);
  const b = P(0.4, 0.4);
  await dragTo(a.x, a.y, b.x, b.y);
  const selText = await ev(
    `(()=>{const m=document.body.innerText.match(/选区尺寸[\\s\\S]{0,12}?(\\d+×\\d+)/);return m?m[1]:''})()`
  );
  console.log('选区尺寸：', selText);
  results.select = /\d+×\d+/.test(selText || '');

  const copied = await clickText('复制');
  await sleep(400);
  results.copy = copied;

  const pasted = await clickText('粘贴');
  await sleep(400);
  const pasteModeText = await ev("document.body.innerText.includes('点画布放置粘贴内容')");
  console.log('复制/粘贴按钮：', copied, pasted, '粘贴提示：', pasteModeText);
  results.pasteMode = pasteModeText;

  // 点画布放置
  const before = await hash();
  const t = P(0.7, 0.8);
  await clickAt(t.x, t.y);
  const after = await hash();
  results.paste = before !== after;
  console.log('粘贴落点：', before !== after ? '✔ 画布变了' : '✖ 没变化');
}

// 形状盖章
{
  await clickTool('形状');
  await sleep(300);
  const shapeUi = await ev(
    `(()=>{const t=document.body.innerText;return {爱心:t.includes('爱心'),星星:t.includes('星星'),圆形:t.includes('圆形'),菱形:t.includes('菱形'),纯色:t.includes('纯色'),镂空:t.includes('镂空'),条纹:t.includes('条纹')}})()`
  );
  const a = P(0.5, 0.55);
  const before = await hash();
  await clickAt(a.x, a.y);
  const after = await hash();
  results.shape = shapeUi.爱心 && shapeUi.纯色 && before !== after;
  console.log('形状盖章：', JSON.stringify(shapeUi), before !== after ? '✔ 画布变了' : '✖ 没变化');

  // 换成「镂空」再盖一次，颜色格子数应不同（画布再次变化）
  const lace = await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='镂空');if(!b)return false;b.click();return true})()`
  );
  await sleep(300);
  const before2 = await hash();
  const b2 = P(0.2, 0.75);
  await clickAt(b2.x, b2.y);
  const after2 = await hash();
  results.shapeStyle = lace && before2 !== after2;
  console.log('镂空风格：', lace && before2 !== after2 ? '✔' : '✖');
  await shot(path.join(OUT_DIR, 'edit-tools-3-shape.png'));
}

await shot(path.join(OUT_DIR, 'edit-tools-2-result.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

console.log('\n结论：');
const checks = [
  ['工具面板出现且七个工具齐全', hasAllTools],
  ['画笔可拖动上色', results.brush],
  ['直线可拖出', results.line],
  ['矩形可拖出（实心）', results.rect],
  ['矩形可只描边', results.rectOutline],
  ['橡皮可擦除', results.eraser],
  ['取色能拾取颜色', results.picker],
  ['填充能替换连通区域', results.fill],
  ['选区能框选', results.select],
  ['复制 / 粘贴可用', results.copy && results.pasteMode && results.paste],
  ['形状盖章（形状 / 风格）', results.shape && results.shapeStyle],
  ['控制台无异常', errors.length === 0],
];
let allOk = true;
for (const [name, ok] of checks) {
  if (!ok) allOk = false;
  console.log(`  ${name}：${ok ? '✔' : '✖'}`);
}

child.kill();
process.exit(allOk ? 0 : 1);
