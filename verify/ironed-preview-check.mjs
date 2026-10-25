/**
 * 烫豆预览图导出实机验证（对着线上跑）。
 *
 * 覆盖：上传图片 → 打开下载设置 → 找到「烫豆预览图」区块（材质 / 熨烫圆边 / 弧度 /
 *      投影角度与距离）→ 点「生成并下载预览图」→ PNG 落盘并复核尺寸。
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
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'ironed-'));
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
let stage = '启动';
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
  } else {
    events.push(m);
    if (m.method === 'Runtime.exceptionThrown') {
      const desc = m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text;
      console.log(`  ⚠ 阶段[${stage}] 出现异常：${String(desc).split('\n')[0]}`);
    }
  }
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
stage = '首屏加载';
for (let i = 0; i < 80; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3")) break;
  await sleep(500);
}
await sleep(1500);

// 1. 上传图片进工作台
for (let attempt = 0; attempt < 3; attempt++) {
  stage = `上传第 ${attempt + 1} 次`;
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

stage = '打开下载设置';
// 2. 打开下载设置 → 找到烫豆预览图区块
console.log('打开下载设置：', await clickText('下载'));
await sleep(900);
const section = await ev(
  `(()=>{const t=document.body.innerText;return {has: t.includes('烫豆预览图'), 材质: t.includes('材质'), 哑光: t.includes('哑光'), 亮片: t.includes('亮片'), 绒面: t.includes('绒面'), 磨砂: t.includes('磨砂'), 圆边: t.includes('熨烫圆边'), 弧度: t.includes('弧度'), 投影: t.includes('显示投影'), 角度: t.includes('角度'), 距离: t.includes('距离')}})()`
);
console.log('烫豆预览图区块：', JSON.stringify(section));
await shot(path.join(OUT_DIR, 'ironed-1-modal.png'));

stage = '生成并下载预览图';
// 3. 生成并下载（让浏览器把文件落到本地）
const target = path.join(OUT_DIR, 'ironed-download');
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: target });
console.log('点击生成并下载预览图：', await clickText('生成并下载预览图'));
let downloaded = null;
for (let i = 0; i < 60; i++) {
  const files = fs.readdirSync(target).filter((f) => !f.endsWith('.crdownload'));
  if (files.length) {
    downloaded = files[0];
    break;
  }
  await sleep(300);
}
let fileInfo = null;
if (downloaded) {
  const full = path.join(target, downloaded);
  const size = fs.statSync(full).size;
  const head = fs.readFileSync(full).subarray(0, 8);
  // PNG 宽高从 IHDR 里读
  const buf = fs.readFileSync(full);
  const w = buf.readUInt32BE(16);
  const h = buf.readUInt32BE(20);
  fileInfo = { name: downloaded, size, isPng: head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), w, h };
  fs.copyFileSync(full, path.join(OUT_DIR, 'ironed-preview.png'));
}
console.log('落盘文件：', JSON.stringify(fileInfo));
const phaseText = await ev(
  `(()=>{const t=document.body.innerText;const m=t.match(/(预览图已生成[^\\n]*|烫豆预览图生成失败[^\\n]*)/);return m?m[0]:''})()`
);
console.log('状态提示：', phaseText);
await shot(path.join(OUT_DIR, 'ironed-2-generated.png'));

stage = '换亮片材质再生成';
// 4. 换材质（亮片）再生成一次，文件应发生变化
const before = fileInfo ? fs.readFileSync(path.join(target, downloaded)) : null;
await clickText('亮片');
await sleep(400);
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: target });
await clickText('生成并下载预览图');
let second = null;
for (let i = 0; i < 60; i++) {
  const files = fs.readdirSync(target).filter((f) => !f.endsWith('.crdownload'));
  if (files.length) {
    second = files[0];
    break;
  }
  await sleep(300);
}
let materialDiff = false;
if (second) {
  const buf = fs.readFileSync(path.join(target, second));
  materialDiff = before ? !buf.equals(before) : false;
  fs.copyFileSync(path.join(target, second), path.join(OUT_DIR, 'ironed-preview-glitter.png'));
}
console.log('亮片材质文件与哑光不同：', materialDiff);

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const sectionOk = section && section.has && section.材质 && section.圆边 && section.投影 && section.角度 && section.距离;
const fileOk = !!fileInfo && fileInfo.isPng && fileInfo.w > 0 && fileInfo.h > 0;
console.log('\n结论：');
console.log('  区块齐全：', sectionOk ? '✔' : '✖');
console.log('  PNG 已生成并落盘：', fileOk ? `✔（${fileInfo?.w}×${fileInfo?.h}）` : '✖');
console.log('  状态提示正确：', phaseText.includes('已生成') ? '✔' : '✖');
console.log('  材质切换生效：', materialDiff ? '✔' : '✖');
console.log('  控制台无异常：', errors.length === 0 ? '✔' : '✖');

child.kill();
process.exit(sectionOk && fileOk && materialDiff && errors.length === 0 ? 0 : 1);
