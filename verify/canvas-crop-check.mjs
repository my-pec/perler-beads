/**
 * 框选裁剪画布 实机验证。
 *
 * 覆盖：画布尺寸弹窗里有「框选裁剪画布」入口 → 进入框选模式（画布上出现选框工具条）
 *      → 在画布上拖一个框 → 显示「保留 W×H 格」→ 确定后网格尺寸变小、画布重画。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9354;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'crop-'));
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
const clickText = async (text, exact = false) =>
  ev(
    `(()=>{const list=[...document.querySelectorAll('button')];const b=list.find(x=>${exact ? `x.textContent.trim()==='${text}'` : `x.textContent.includes('${text}')`});if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );
const drag = async (from, to, steps = 10) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
      button: 'left',
      buttons: 1,
    });
    await sleep(30);
  }
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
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

const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(2000);

const before = await ev(
  `(()=>{const t=document.body.innerText;const m=t.match(/网格\\s*(\\d+)×(\\d+)/);const c=[...document.querySelectorAll('canvas')].filter(x=>x.width>200)[0];return {网格:m?m[1]+'x'+m[2]:null,画布:c?c.width+'x'+c.height:null}})()`
);
console.log('裁剪前：', JSON.stringify(before));

// 1. 打开画布尺寸 → 框选裁剪画布
console.log('点「画布尺寸…」：', await clickText('画布尺寸…'));
await sleep(900);
console.log('点「框选裁剪画布」：', await clickText('框选裁剪画布'));
await sleep(900);
const modeUi = await ev(
  `(()=>{const t=document.body.innerText;return {提示:t.includes('在画布上拖动框选'),确定:!![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='确定'),取消:!![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='取消')}})()`
);
console.log('框选模式：', JSON.stringify(modeUi));
await shot(path.join(OUT_DIR, 'canvas-crop-1-mode.png'));

// 2. 在画布上拖一个框
const canvasBox = await ev(
  `(()=>{const cs=[...document.querySelectorAll('canvas')].filter(x=>{const r=x.getBoundingClientRect();return r.width>100&&r.height>100});const c=cs[0];if(!c)return null;const r=c.getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()`
);
console.log('画布位置：', JSON.stringify(canvasBox));
if (canvasBox) {
  await drag(
    { x: canvasBox.x + canvasBox.w * 0.2, y: canvasBox.y + canvasBox.h * 0.2 },
    { x: canvasBox.x + canvasBox.w * 0.6, y: canvasBox.y + canvasBox.h * 0.6 }
  );
}
const selection = await ev(
  `(()=>{const m=document.body.innerText.match(/保留\\s*(\\d+)×(\\d+)\\s*格/);return m?m[1]+'x'+m[2]:null})()`
);
console.log('框选结果：', selection);
await shot(path.join(OUT_DIR, 'canvas-crop-2-select.png'));

// 3. 确定
console.log('点「确定」：', await clickText('确定', true));
await sleep(1500);
const after = await ev(
  `(()=>{const t=document.body.innerText;const m=t.match(/网格\\s*(\\d+)×(\\d+)/);const c=[...document.querySelectorAll('canvas')].filter(x=>x.width>200)[0];return {网格:m?m[1]+'x'+m[2]:null,画布:c?c.width+'x'+c.height:null,工具条还在:t.includes('在画布上拖动框选')}})()`
);
console.log('裁剪后：', JSON.stringify(after));
await shot(path.join(OUT_DIR, 'canvas-crop-3-result.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '画布尺寸弹窗有裁剪入口': modeUi.提示,
  '框选模式工具条出现': modeUi.确定 && modeUi.取消,
  '框选能选出区域': !!selection,
  '裁剪后网格变小': !!before.网格 && !!after.网格 && after.网格 !== before.网格,
  '裁剪后工具条消失': !after.工具条还在,
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
for (const [k, v] of Object.entries(checks)) console.log('  ' + k + '：', v ? '✔' : '✖');

child.kill();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
