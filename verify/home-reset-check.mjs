/**
 * 「回到首页」清空工作流 实机验证。
 *
 * 覆盖：顶栏左上角四色圆点按钮（aria-label=回到首页）→ 有作品时弹确认框
 *      （标题「回到首页」/ 后果提示 / 取消 + 回到首页两个按钮）
 *      → 取消 → 作品还在 → 再点 → 确认 → 作品被清空、回到欢迎页。
 * 另外顺带核对预览背景的六档命名（纯白 / 暖白 / 米色 / 木纹 / 深色 / 黑色）。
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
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
    return;
  }
  events.push(m);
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
/** 点一个文字完全相同的按钮 */
const clickExact = async (text) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='${text}');if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );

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

// ---- 上传图片，进入工作台 ----
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1500);

const workState = async () =>
  ev(
    `(()=>{const t=document.body.innerText;const c=[...document.querySelectorAll('canvas')].filter(x=>{const r=x.getBoundingClientRect();return r.width>100&&r.height>100})[0];let painted=false;if(c){const ctx=c.getContext('2d');if(ctx){const d=ctx.getImageData(0,0,Math.min(c.width,200),Math.min(c.height,200)).data;for(let i=3;i<d.length;i+=4){if(d[i]!==0){painted=true;break}}}}return {有工作:t.includes('横轴切割数量'),欢迎页:t.includes('上传图片 / 导入底稿'),画布有像素:painted}})()`
  );

const before = await workState();
console.log('清空前：', JSON.stringify(before));

// ---- 1. 顶栏首页按钮 + 确认框 ----
const homeBtn = await ev(
  `(()=>{const b=document.querySelector('button[aria-label="回到首页"]');if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
);
await sleep(800);
const dialog = await ev(
  `(()=>{const d=document.querySelector('[role="dialog"][aria-label="回到首页"]');if(!d)return null;const btns=[...d.querySelectorAll('button')].map(b=>b.textContent.trim());return {文案:d.innerText,按钮:btns}})()`
);
console.log('确认框：', JSON.stringify(dialog));
await shot(path.join(OUT_DIR, 'home-reset-1-confirm.png'));

// ---- 2. 取消：作品必须还在 ----
await ev(
  `(()=>{const d=document.querySelector('[role="dialog"][aria-label="回到首页"]');if(!d)return false;const b=[...d.querySelectorAll('button')].find(x=>x.textContent.trim()==='取消');if(!b)return false;b.click();return true})()`
);
await sleep(800);
const afterCancel = await workState();
console.log('取消后：', JSON.stringify(afterCancel));

// ---- 3. 再点一次并确认：作品必须被清空 ----
await ev(`document.querySelector('button[aria-label="回到首页"]').click()`);
await sleep(700);
await ev(
  `(()=>{const d=document.querySelector('[role="dialog"][aria-label="回到首页"]');if(!d)return false;const b=[...d.querySelectorAll('button')].find(x=>x.textContent.trim()==='回到首页');if(!b)return false;b.click();return true})()`
);
await sleep(1200);
const afterConfirm = await workState();
const toast = await ev("document.body.innerText.includes('已回到首页，当前作品已清除')");
console.log('确认后：', JSON.stringify(afterConfirm), '提示：', toast);
await shot(path.join(OUT_DIR, 'home-reset-2-cleared.png'));

// ---- 4. 背景档位命名（重新上传后看预览面板） ----
await send('DOM.getDocument', { depth: -1 });
const doc2 = await send('DOM.getDocument', { depth: -1 });
const picked2 = await send('DOM.querySelector', { nodeId: doc2.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked2.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1200);
await clickExact('预览');
await sleep(1200);
const backdrops = await ev(
  `(()=>{const t=document.body.innerText;const names=['纯白','暖白','米色','木纹','深色','黑色','棋盘格'];const btns=[...document.querySelectorAll('button')].map(b=>b.textContent.trim());return names.map(n=>n+':'+(btns.includes(n)?'有':'无')).join(' ')})()`
);
console.log('背景档位：', backdrops);
await shot(path.join(OUT_DIR, 'home-reset-3-backdrops.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '顶栏有「回到首页」按钮': homeBtn,
  '点开是确认框并说明后果': !!dialog && dialog.文案.includes('当前作品将被清除，未导出的修改将丢失。'),
  '确认框有取消/回到首页': !!dialog && dialog.按钮.includes('取消') && dialog.按钮.includes('回到首页'),
  '取消后作品还在': afterCancel.有工作 && !afterCancel.欢迎页,
  '确认后回到欢迎页': !afterConfirm.有工作 && afterConfirm.欢迎页,
  '确认后画布已清空': !afterConfirm.画布有像素,
  '清空后有提示': toast,
  '背景六档命名对齐':
    backdrops.includes('纯白:有') &&
    backdrops.includes('暖白:有') &&
    backdrops.includes('米色:有') &&
    backdrops.includes('木纹:有') &&
    backdrops.includes('深色:有') &&
    backdrops.includes('黑色:有'),
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
for (const [k, v] of Object.entries(checks)) console.log('  ' + k + '：', v ? '✔' : '✖');

child.kill();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
