/**
 * 作品打卡流程实机验证（对着线上跑）。
 *
 * 覆盖：上传图片 → 打开下载设置 → 进「作品打卡」→ 生成打卡图 → 落盘成 jpg；
 * 再加一张照片，确认海报会变高（照片区确实被画上去了）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9352;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'checkin-'));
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
await sleep(2000);

// 2. 打开下载设置 → 作品打卡
console.log('打开下载设置：', await clickText('下载'));
await sleep(800);
console.log('进入作品打卡：', await clickText('作品打卡'));
await sleep(800);
const modalOpen = await ev("document.body.innerText.includes('作品打卡') && document.body.innerText.includes('版式')");
console.log('打卡弹窗打开：', modalOpen);
await shot(path.join(OUT_DIR, 'checkin-1-modal.png'));

// 3. 生成（无照片）
console.log('生成打卡图：', await clickText('生成打卡图'));
for (let i = 0; i < 40; i++) {
  if (await ev("!!document.querySelector('img[alt=\"打卡图预览\"]')")) break;
  await sleep(300);
}
const posterInfo = await ev(
  `(()=>{const img=document.querySelector('img[alt="打卡图预览"]');if(!img)return null;return {len:img.src.length,isJpeg:img.src.startsWith('data:image/jpeg'),w:img.naturalWidth,h:img.naturalHeight}})()`
);
console.log('无照片海报：', JSON.stringify(posterInfo));
await shot(path.join(OUT_DIR, 'checkin-2-poster.png'));

// 让浏览器把海报存到本地（data URL 太大，不走 CDP 回传）
const target = path.join(OUT_DIR, 'checkin-download');
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: target });
// 「保存到设备」是链接（a.download），不是 button
const clickedSave = await ev(
  `(()=>{const a=[...document.querySelectorAll('a')].find(x=>x.textContent.trim()==='保存到设备');if(a){a.click();return true}return false})()`
);
console.log('点击保存到设备：', clickedSave);
let downloaded = null;
for (let i = 0; i < 40; i++) {
  const files = fs.readdirSync(target).filter((f) => !f.endsWith('.crdownload'));
  if (files.length) {
    downloaded = files[0];
    break;
  }
  await sleep(300);
}
if (downloaded) {
  const size = fs.statSync(path.join(target, downloaded)).size;
  console.log(`海报已下载：${downloaded}（${(size / 1024).toFixed(1)} KB）`);
  fs.copyFileSync(path.join(target, downloaded), path.join(OUT_DIR, 'checkin-poster.jpg'));
} else {
  console.log('海报未落盘');
}

// 4. 换版式（杂志）再看一次
console.log('切换杂志版式：', await clickText('杂志'));
await sleep(400);
console.log('重新生成：', await clickText('生成打卡图'));
for (let i = 0; i < 40; i++) {
  if (await ev("!!document.querySelector('img[alt=\"打卡图预览\"]')")) break;
  await sleep(300);
}
const magazineInfo = await ev(
  `(()=>{const img=document.querySelector('img[alt="打卡图预览"]');if(!img)return null;return {w:img.naturalWidth,h:img.naturalHeight}})()`
);
console.log('杂志版式海报：', JSON.stringify(magazineInfo));
await shot(path.join(OUT_DIR, 'checkin-3-magazine.png'));

// 5. 加照片后，海报应该变高
const inputs = await ev("document.querySelectorAll('input[type=file]').length");
console.log('页面 file input 数量：', inputs);
// 打卡弹窗里的照片输入是最后一个
const photoSet = await ev(
  `(()=>{const list=[...document.querySelectorAll('input[type=file]')];const el=list[list.length-1];return !!el})()`
);
if (photoSet) {
  // 通过 DOM 节点设置文件
  const doc = await send('DOM.getDocument', { depth: -1 });
  const all = await send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  const nodeIds = all.nodeIds || [];
  const last = nodeIds[nodeIds.length - 1];
  if (last) {
    await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: last });
    await sleep(1200);
    console.log('重新生成（带照片）：', await clickText('生成打卡图'));
    for (let i = 0; i < 40; i++) {
      if (await ev("!!document.querySelector('img[alt=\"打卡图预览\"]')")) break;
      await sleep(300);
    }
    const withPhoto = await ev(
      `(()=>{const img=document.querySelector('img[alt="打卡图预览"]');if(!img)return null;return {w:img.naturalWidth,h:img.naturalHeight}})()`
    );
    console.log('带照片海报：', JSON.stringify(withPhoto));
    await shot(path.join(OUT_DIR, 'checkin-4-with-photo.png'));
  }
}

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

child.kill();
process.exit(modalOpen && posterInfo && errors.length === 0 ? 0 : 1);
