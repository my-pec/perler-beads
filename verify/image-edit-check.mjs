/**
 * 「编辑图片」弹窗（裁剪 + 格子对齐）实机验证。
 *
 * 覆盖：
 *   ① 调整卡片里有「编辑图片（裁剪 / 格子对齐）」入口
 *   ② 弹窗打开：顶栏 取消/编辑图片/完成、模式切换 裁剪|格子对齐、画布已画出照片
 *   ③ 格子对齐模式：显示「横向约 N 格」，拖小取景框 → N 变大（格子变小 → 豆子变多）
 *   ④ 裁剪模式：拖动右下角把手缩小裁剪框 → 完成后工作台重新出图（画布像素变化）
 *   ⑤ 控制台无异常
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const NAT_W = 240;
const NAT_H = 240;
const PORT = 9356;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'imgedit-'));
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
const clickByText = async (text, exact = false) =>
  ev(
    `(()=>{const list=[...document.querySelectorAll('button')];const b=list.find(x=>${exact ? `x.textContent.trim()==='${text}'` : `x.textContent.includes('${text}')`});if(!b)return false;b.scrollIntoView({block:'center'});b.click();return true})()`
  );

/** 画布签名：稀疏取样做哈希，用来证明画布内容变了 */
const canvasSignature = async (selector) =>
  ev(
    `(()=>{const c=document.querySelector(${JSON.stringify(selector)});if(!c)return null;const ctx=c.getContext('2d');if(!ctx)return null;const d=ctx.getImageData(0,0,c.width,c.height).data;let h=0,n=0;for(let y=0;y<c.height;y+=17){for(let x=0;x<c.width;x+=17){const i=(y*c.width+x)*4;h=(h*31+d[i]+d[i+1]*3+d[i+2]*7)>>>0;n++;}}return {h,n,w:c.width,hh:c.height};})()`
  );

/** 用 CDP 真实鼠标事件拖拽（会触发 React 的 pointer 事件） */
const drag = async (from, to, steps = 8) => {
  await send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: from.x,
    y: from.y,
    button: 'left',
    buttons: 1,
    clickCount: 1,
  });
  for (let i = 1; i <= steps; i++) {
    await send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
      button: 'left',
      buttons: 1,
    });
    await sleep(40);
  }
  await send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: to.x,
    y: to.y,
    button: 'left',
    buttons: 0,
    clickCount: 1,
  });
  await sleep(250);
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

// 1. 上传图片
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1500);

const workbenchSig = await canvasSignature('canvas');
console.log('工作台画布签名：', JSON.stringify(workbenchSig));

// 2. 打开「编辑图片」
console.log('点「编辑图片」：', await clickByText('编辑图片'));
await sleep(900);
const modalUi = await ev(
  `(()=>{const t=document.body.innerText;const cs=[...document.querySelectorAll('canvas')];const big=cs.map(c=>c.getBoundingClientRect()).filter(r=>r.width>600&&r.height>300);return {取消:t.includes('取消'),完成:t.includes('完成'),裁剪:t.includes('裁剪'),格子对齐:t.includes('格子对齐'),大画布:big.length,标题:t.includes('编辑图片')}})()`
);
console.log('弹窗结构：', JSON.stringify(modalUi));
await shot(path.join(OUT_DIR, 'image-edit-1-crop.png'));

// 3. 切到格子对齐
console.log('切「格子对齐」：', await clickByText('格子对齐', true));
await sleep(700);
const gridInfo = await ev(
  `(()=>{const t=document.body.innerText;const m=t.match(/横向约\\s*(\\d+)\\s*格/);return {有横向提示:!!m,格数:m?Number(m[1]):0,文字:t.slice(0,0)}})()`
);
console.log('格子对齐：', JSON.stringify(gridInfo));
await shot(path.join(OUT_DIR, 'image-edit-2-grid.png'));

// 4. 拖小取景框 → 格数应变大（格子变小 → 豆子更多）
const framePos = await ev(
  `(()=>{const cs=[...document.querySelectorAll('canvas')];const c=cs.find(x=>{const r=x.getBoundingClientRect();return r.width>600&&r.height>300;});if(!c)return null;const r=c.getBoundingClientRect();const natW=${NAT_W},natH=${NAT_H};const sc=Math.min((r.width-32)/natW,(r.height-32)/natH,1);const dw=natW*sc,dh=natH*sc;const dx=(r.width-dw)/2,dy=(r.height-dh)/2;const fx=dx+dw/3,fy=dy+dh/3,fw=dw/3,fh=dh/3;return {se:{x:r.left+fx+fw,y:r.top+fy+fh},mid:{x:r.left+fx+fw/2,y:r.top+fy+fh/2},rect:{l:r.left,t:r.top,w:r.width,h:r.height}}})()`
);
console.log('取景框坐标：', JSON.stringify(framePos));
if (framePos) {
  await drag(framePos.se, { x: framePos.mid.x, y: framePos.mid.y });
  const after = await ev(
    `(()=>{const m=document.body.innerText.match(/横向约\\s*(\\d+)\\s*格/);return m?Number(m[1]):0})()`
  );
  console.log('拖小取景框后格数：', after, '（原来', gridInfo.格数, '）');
  gridInfo.拖后格数 = after;
}
await shot(path.join(OUT_DIR, 'image-edit-3-frame-small.png'));

// 5. 切回裁剪模式，拖右下角把手缩小裁剪框，然后完成
console.log('切「裁剪」：', await clickByText('裁剪', true));
await sleep(700);
const cropPos = await ev(
  `(()=>{const cs=[...document.querySelectorAll('canvas')];const c=cs.find(x=>{const r=x.getBoundingClientRect();return r.width>600&&r.height>300;});if(!c)return null;const r=c.getBoundingClientRect();const natW=${NAT_W},natH=${NAT_H};const sc=Math.min((r.width-32)/natW,(r.height-32)/natH,1);const dw=natW*sc,dh=natH*sc;const dx=(r.width-dw)/2,dy=(r.height-dh)/2;return {se:{x:r.left+dx+dw,y:r.top+dy+dh},mid:{x:r.left+dx+dw/2,y:r.top+dy+dh/2}}})()`
);
if (cropPos) {
  await drag(cropPos.se, cropPos.mid);
}
await shot(path.join(OUT_DIR, 'image-edit-4-crop-drag.png'));
console.log('点「完成」：', await clickByText('完成', true));
await sleep(2500);
const modalClosed = await ev("!document.body.innerText.includes('拖动四角或边缘裁剪图片')");
const afterSig = await canvasSignature('canvas');
console.log('弹窗已关：', modalClosed);
console.log('完成后的工作台画布签名：', JSON.stringify(afterSig));
await shot(path.join(OUT_DIR, 'image-edit-5-result.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '入口存在并能打开弹窗': modalUi.取消 && modalUi.完成 && modalUi.裁剪 && modalUi.格子对齐 && modalUi.大画布 > 0,
  '格子对齐显示横向格数': gridInfo.有横向提示 && gridInfo.格数 >= 3,
  '拖小取景框后格数变大': (gridInfo.拖后格数 || 0) > (gridInfo.格数 || 0),
  '裁剪后重新出图（画布变化）':
    !!workbenchSig && !!afterSig && workbenchSig.h !== afterSig.h,
  '弹窗已关闭': modalClosed,
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
for (const [k, v] of Object.entries(checks)) console.log('  ' + k + '：', v ? '✔' : '✖');

child.kill();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
