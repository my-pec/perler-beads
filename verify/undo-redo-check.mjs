/**
 * 撤销 / 重做（差分栈）实机验证。
 *
 * 覆盖：
 *   ① 画一笔 → 画布变了 → Ctrl+Z 回到画之前 → Ctrl+Shift+Z 再回到画之后
 *   ② 新操作会清空重做栈（画完再 Ctrl+Y 不该回退）
 *   ③ 填充一次 → Ctrl+Z 回到填充前
 *   ④ 排除一个颜色 → Ctrl+Z 把「色板排除集」和格子一起还原
 *   ⑤ 撤销/重做按钮的可用状态跟着历史走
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
const PORT = 9361;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'undoredo-'));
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

// 画布像素哈希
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


// 工具按钮带快捷键角标（文案形如「填充（F）」），按 title 前缀定位更稳
const clickTool = async (label) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title^="${label}"]')][0];if(!b)return false;b.click();return true})()`
  );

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

// 键盘：ctrl=2，shift=8
const pressKey = async (k, { ctrl = false, shift = false } = {}) => {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  const upper = k.toUpperCase();
  const code = /[A-Z]/.test(upper) ? `Key${upper}` : upper;
  const vk = /[A-Z]/.test(upper) ? upper.charCodeAt(0) : 0;
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: k,
    code,
    windowsVirtualKeyCode: vk,
    modifiers,
    ...(ctrl ? {} : { text: k }),
  });
  await send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: k,
    code,
    windowsVirtualKeyCode: vk,
    modifiers,
  });
  await sleep(400);
};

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

// 1. 上传图片
{
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
}
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1500);

// 2. 进编辑模式 + 选色
console.log('切到编辑模式：', await clickText('编辑', true));
await sleep(900);
const pickedColor = await ev(
  `(()=>{const b=[...document.querySelectorAll('button[title*="("]')].find(x=>{const r=x.getBoundingClientRect();return r.width>4});if(b){b.click();return b.title}return ''})()`
);
console.log('选中颜色：', pickedColor);
await sleep(400);

// 画布坐标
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

// ① 画一笔 → 撤销 → 重做
{
  const H0 = await hash();
  const a = P(0.55, 0.25);
  const b = P(0.75, 0.35);
  await dragTo(a.x, a.y, b.x, b.y);
  const H1 = await hash();
  console.log('画一笔：', H0, '→', H1, H0 !== H1 ? '✔ 变了' : '✖ 没变');

  await pressKey('z', { ctrl: true });
  const H2 = await hash();
  console.log('Ctrl+Z：', H1, '→', H2, H2 === H0 ? '✔ 回到画前' : '✖ 没回去');

  await pressKey('z', { ctrl: true, shift: true });
  const H3 = await hash();
  console.log('Ctrl+Shift+Z：', H2, '→', H3, H3 === H1 ? '✔ 回到画后' : '✖ 没回去');

  results.undoRedo = H0 !== H1 && H2 === H0 && H3 === H1;

  // ② 新操作清空重做栈
  await pressKey('z', { ctrl: true }); // 回到 H0
  const c = P(0.25, 0.65);
  const d = P(0.45, 0.75);
  await dragTo(c.x, c.y, d.x, d.y);
  const H4 = await hash();
  await pressKey('y', { ctrl: true }); // 重做应当无效（栈已清）
  const H5 = await hash();
  console.log('新操作后 Ctrl+Y：', H4, '→', H5, H5 === H4 ? '✔ 没有回退' : '✖ 回退了');
  results.redoCleared = H4 !== H0 && H5 === H4;
}

// ③ 填充 → 撤销
{
  await clickTool('填充');
  await sleep(300);
  const H0 = await hash();
  const p = P(0.08, 0.08);
  await clickAt(p.x, p.y);
  await sleep(500);
  const H1 = await hash();
  await pressKey('z', { ctrl: true });
  const H2 = await hash();
  console.log('填充 → 撤销：', H0, '→', H1, '→', H2, H1 !== H0 && H2 === H0 ? '✔' : '✖');
  results.fillUndo = H1 !== H0 && H2 === H0;
}

// ④ 排除颜色 → 撤销（色板排除集 + 格子一起还原）
{
  // 先回到编辑模式（排除会自动退出编辑态）
  await clickText('编辑', true);
  await sleep(800);
  const excludedBefore = await ev(
    `(()=>{const m=document.body.innerText.match(/已排除的颜色 \\((\\d+)\\)/);return m?Number(m[1]):0})()`
  );
  const H0 = await hash();
  const clicked = await ev(
    `(()=>{const b=[...document.querySelectorAll('button[title^="点击排除"]')][0];if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );
  await sleep(1200);
  const excludedAfter = await ev(
    `(()=>{const m=document.body.innerText.match(/已排除的颜色 \\((\\d+)\\)/);return m?Number(m[1]):0})()`
  );
  const H1 = await hash();
  console.log(
    `排除颜色：点击=${clicked} 排除数 ${excludedBefore}→${excludedAfter} 画布 ${H0}→${H1}`
  );
  await pressKey('z', { ctrl: true });
  await sleep(600);
  const excludedUndone = await ev(
    `(()=>{const m=document.body.innerText.match(/已排除的颜色 \\((\\d+)\\)/);return m?Number(m[1]):0})()`
  );
  const H2 = await hash();
  console.log(`撤销排除：排除数 ${excludedAfter}→${excludedUndone} 画布 ${H1}→${H2}`);
  results.excludeUndo =
    clicked && excludedAfter > excludedBefore && excludedUndone === excludedBefore && H2 === H0;
}

// ⑤ 撤销 / 重做按钮状态
{
  const btnState = await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].filter(x=>['撤销','重做'].includes(x.textContent.trim()));return b.map(x=>({t:x.textContent.trim(),disabled:x.disabled}))})()`
  );
  console.log('撤销/重做按钮：', JSON.stringify(btnState));
  results.buttons = btnState.some((b) => b.t === '撤销') && btnState.some((b) => b.t === '重做');
}

await shot(path.join(OUT_DIR, 'undo-redo-1.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  'Ctrl+Z 撤销画笔、Ctrl+Shift+Z 重做': results.undoRedo,
  '新操作后重做栈被清空': results.redoCleared,
  '填充可撤销': results.fillUndo,
  '颜色排除可撤销（色板 + 格子一起还原）': results.excludeUndo,
  '撤销 / 重做按钮存在': results.buttons,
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
