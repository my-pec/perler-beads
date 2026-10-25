/**
 * 全局键盘快捷键实机验证。
 *
 * 覆盖：
 *   ① 字母键切工具（B/E/I/F/L/R/S/G）
 *   ② 焦点在输入框里时不响应
 *   ③ 弹窗打开时不响应；弹窗关闭后恢复
 *   ④ Esc 清掉选区
 *   ⑤ Ctrl+C / Ctrl+V：有内部剪贴板才接管，粘贴进入粘贴态
 *   ⑥ Delete 删掉选区内容
 *   ⑦ 控制台无异常
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9362;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'shortcuts-'));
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

const pressKey = async (k, { ctrl = false, shift = false } = {}) => {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  const upper = k.toUpperCase();
  const isLetter = /^[A-Z]$/.test(upper);
  const code = isLetter ? `Key${upper}` : k;
  const SPECIAL_VK = { Escape: 27, Delete: 46, Backspace: 8 };
  const vk = isLetter ? upper.charCodeAt(0) : SPECIAL_VK[k] || 0;
  const base = { key: k, code, windowsVirtualKeyCode: vk, modifiers };
  await send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    ...base,
    // text 只能是单个可打印字符，Escape / Delete 这类键不能带
    ...(!ctrl && k.length === 1 ? { text: k } : {}),
  });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await sleep(400);
};

/** 当前激活的工具（工具按钮的 title 形如「橡皮（E）」，激活时带 bg-blue-600） */
const activeTool = () =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title]')].find(x=>x.className.includes('bg-blue-600'));if(!b)return '';const m=b.title.match(/^(.+?)（/);return m?m[1]:b.title})()`
  );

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

// 2. 进编辑模式
console.log('切到编辑模式：', await clickText('编辑', true));
await sleep(900);
await ev(
  `(()=>{const b=[...document.querySelectorAll('button[title*="("]')].find(x=>{const r=x.getBoundingClientRect();return r.width>4});if(b)b.click();return true})()`
);
await sleep(300);

const results = {};

// ① 字母键切工具
{
  const map = [
    ['e', '橡皮'],
    ['i', '取色'],
    ['f', '填充'],
    ['l', '直线'],
    ['r', '矩形'],
    ['s', '选区'],
    ['g', '形状'],
    ['b', '画笔'],
  ];
  const got = [];
  for (const [k, label] of map) {
    await pressKey(k);
    const t = await activeTool();
    got.push(`${k}→${t}`);
    if (t !== label) break;
  }
  console.log('字母键切工具：', got.join(' '));
  results.toolKeys = got.length === map.length && got.every((_, i) => got[i].endsWith(map[i][1]));
}

// ② 输入框聚焦时不响应
{
  await pressKey('e');
  const before = await activeTool();
  const focused = await ev(
    `(()=>{const i=document.querySelector('#edit-tool-card input[type=range]');if(!i)return false;i.focus();return document.activeElement===i})()`
  );
  await pressKey('f');
  const after = await activeTool();
  await ev("document.activeElement&&document.activeElement.blur()");
  console.log(`输入框聚焦：focused=${focused} 工具 ${before}→${after}`);
  results.ignoreInInput = focused && before === '橡皮' && after === '橡皮';
}

// ③ 弹窗打开时不响应，关闭后恢复
{
  // 先切到「画笔」，弹窗里按 E 不应该变成橡皮
  await pressKey('b');
  const beforeOpen = await activeTool();
  const opened = await clickText('豆库');
  await sleep(900);
  const panelOpen = await ev("document.body.innerText.includes('豆库')");
  await pressKey('e');
  const inModal = await activeTool();
  // 关闭豆库
  await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='完成');if(b){b.click();return true}return false})()`
  );
  await sleep(700);
  await pressKey('e');
  const afterClose = await activeTool();
  console.log(
    `弹窗中：打开前=${beforeOpen} opened=${opened} 面板=${panelOpen} 弹窗内=${inModal}；关闭后=${afterClose}`
  );
  results.modalBlocks =
    opened && panelOpen && beforeOpen === '画笔' && inModal === '画笔' && afterClose === '橡皮';
}

// ④ Esc 清选区
{
  await pressKey('s');
  await sleep(300);
  await ev(
    `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(cv)cv.scrollIntoView({block:'center'});return true})()`
  );
  await sleep(400);
  const box = await ev(
    `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return null;const r=cv.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),vh:window.innerHeight}})()`
  );
  const P = (fx, fy) => ({
    x: Math.round(box.l + box.w * fx),
    y: Math.round(Math.min(Math.max(box.t + box.h * fy, 12), box.vh - 12)),
  });
  const a = P(0.3, 0.3);
  const b = P(0.45, 0.45);
  await dragTo(a.x, a.y, b.x, b.y);
  const selBefore = await ev(
    `(()=>{const m=document.body.innerText.match(/选区尺寸[\\s\\S]{0,12}?(\\d+×\\d+)/);return m?m[1]:''})()`
  );
  await pressKey('Escape');
  const selAfter = await ev(
    `(()=>{const m=document.body.innerText.match(/选区尺寸[\\s\\S]{0,12}?(\\d+×\\d+)/);return m?m[1]:''})()`
  );
  console.log(`Esc 清选区：${selBefore} → ${selAfter || '（已清空）'}`);
  results.escape = /\d+×\d+/.test(selBefore || '') && !/\d+×\d+/.test(selAfter || '');
}

// ⑤ Ctrl+C / Ctrl+V
{
  await pressKey('s');
  await sleep(300);
  const box = await ev(
    `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));const r=cv.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),vh:window.innerHeight}})()`
  );
  const P = (fx, fy) => ({
    x: Math.round(box.l + box.w * fx),
    y: Math.round(Math.min(Math.max(box.t + box.h * fy, 12), box.vh - 12)),
  });
  const a = P(0.55, 0.2);
  const b = P(0.68, 0.33);
  await dragTo(a.x, a.y, b.x, b.y);
  await pressKey('c', { ctrl: true });
  const copiedToast = await ev("document.body.innerText.includes('已复制选区')");
  await pressKey('v', { ctrl: true });
  const pasteMode = await ev("document.body.innerText.includes('点画布放置粘贴内容')");
  console.log(`Ctrl+C：${copiedToast ? '✔ 已复制' : '✖'}；Ctrl+V：${pasteMode ? '✔ 进入粘贴态' : '✖'}`);
  results.clipboard = copiedToast && pasteMode;

  // 落点粘贴 → 画布变化
  const H0 = await hash();
  const t = P(0.7, 0.75);
  await clickAt(t.x, t.y);
  const H1 = await hash();
  results.pasteApplied = H0 !== H1;
  console.log('粘贴落点：', H0 !== H1 ? '✔ 画布变了' : '✖ 没变');
}

// ⑥ Delete 删选区
{
  await pressKey('s');
  await sleep(300);
  const box = await ev(
    `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));const r=cv.getBoundingClientRect();return {l:Math.round(r.left),t:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),vh:window.innerHeight}})()`
  );
  const P = (fx, fy) => ({
    x: Math.round(box.l + box.w * fx),
    y: Math.round(Math.min(Math.max(box.t + box.h * fy, 12), box.vh - 12)),
  });
  const a = P(0.2, 0.6);
  const b = P(0.35, 0.72);
  await dragTo(a.x, a.y, b.x, b.y);
  const H0 = await hash();
  await pressKey('Delete');
  const H1 = await hash();
  results.deleteKey = H0 !== H1;
  console.log('Delete 删选区：', H0 !== H1 ? '✔ 画布变了' : '✖ 没变');
}

await shot(path.join(OUT_DIR, 'shortcuts-1.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '字母键切换工具': results.toolKeys,
  '输入框聚焦时不响应': results.ignoreInInput,
  '弹窗打开时不响应、关闭后恢复': results.modalBlocks,
  'Esc 清掉选区': results.escape,
  'Ctrl+C / Ctrl+V 复制粘贴': results.clipboard,
  'Ctrl+V 粘贴落点生效': results.pasteApplied,
  'Delete 删除选区内容': results.deleteKey,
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
