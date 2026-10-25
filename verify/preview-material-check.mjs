/**
 * 预览模式「材质 / 阴影」实机验证（对着线上跑）。
 *
 * 做两件事：
 *  1. 上传一张彩色图 → 切到「预览」模式 → 逐个切换材质与阴影，
 *     对画布像素做哈希，确认每种材质画出来确实不一样（不是摆设按钮）。
 *  2. 截图存到 verify/，方便肉眼复核。
 *
 * 用法：node verify/preview-material-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9351;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!fs.existsSync(IMAGE)) {
  console.error(`缺少测试图片：${IMAGE}`);
  process.exit(1);
}

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'prevmat-'));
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
  } else { events.push(m); if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || m.params.type === 'warning')) { console.log('  [console.' + m.params.type + '] ' + m.params.args.map(a => a.value ?? a.description ?? a.type).join(' ').slice(0,400)); } }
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

await send('Page.enable');
await send('Runtime.enable');
if (process.env.BLOCK_SW) { await send('Network.enable'); await send('Network.setBlockedURLs', { urls: ['*sw.js'] }); }
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 1440,
  height: 1000,
  deviceScaleFactor: 1,
  mobile: false,
});
await send('Page.navigate', { url: APP });
for (let i = 0; i < 80; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3")) break;
  await sleep(500);
}
await sleep(1500);

// 上传图片（每次都重新取一次 DOM，页面可能刚换过节点）
async function uploadImage() {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
  return true;
}

let ready = false;
for (let attempt = 0; attempt < 3 && !ready; attempt++) {
  if (attempt > 0) {
    // 失败重来：重新加载页面再试
    await send('Page.navigate', { url: APP });
    for (let i = 0; i < 40; i++) {
      if (await ev("document.body.innerText.includes('上传图片')")) break;
      await sleep(500);
    }
    await sleep(1500);
  }
  const uploaded = await uploadImage();
  console.log(`第 ${attempt + 1} 次上传：${uploaded ? '已设置文件' : '找不到 file input'}`);
  for (let i = 0; i < 60; i++) {
    if (await ev("document.body.innerText.includes('横轴切割数量')")) {
      ready = true;
      break;
    }
    await sleep(500);
  }
}
if (!ready) {
  console.error('✖ 上传后没有进入工作台');
  await shot(path.join(OUT_DIR, 'preview-material-fail.png'));
  child.kill();
  process.exit(1);
}
await sleep(2500);

// 切到预览模式
console.log('切到预览模式：', await clickText('预览'));
await sleep(2000);

const hasPanel = await ev("document.body.innerText.includes('预览设置')");
console.log('预览设置面板出现：', hasPanel);

// 画布像素哈希（取样步长 17，够灵敏也够快）
const HASH = `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return 'nocanvas';const ctx=cv.getContext('2d');const d=ctx.getImageData(0,0,cv.width,cv.height).data;let s=0;for(let i=0;i<d.length;i+=17)s=(s*31+d[i])%1000000007;return s})()`;

const results = {};
const materials = ['哑光', '亮片', '绒面', '木纹', '磨砂', '条纹', '纯色'];
for (const m of materials) {
  const ok = await clickText(m);
  await sleep(700);
  results[m] = { clicked: ok, hash: await ev(HASH) };
  await shot(path.join(OUT_DIR, `preview-material-${m}.png`));
}

// 投影：关 → 开 → 改角度，画面哈希都要变
const projOffHash = await ev(HASH);
const toggleProj = await ev(
  `(()=>{const p=[...document.querySelectorAll('p')].find(x=>x.textContent.trim()==='显示投影');if(!p)return false;const cb=p.parentElement.querySelector('input[type=checkbox]');if(!cb)return false;cb.click();return true})()`
);
await sleep(900);
const projOnHash = await ev(HASH);
await shot(path.join(OUT_DIR, 'preview-projection-on.png'));
const setAngle = await ev(
  `(()=>{const r=[...document.querySelectorAll('input[type=range]')][0];if(!r)return false;const s=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;s.call(r,'180');r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return r.value})()`
);
await sleep(900);
const projAngleHash = await ev(HASH);
await shot(path.join(OUT_DIR, 'preview-projection-angle.png'));

console.log('\n材质哈希：');
for (const [k, v] of Object.entries(results)) console.log(`  ${k}: ${v.hash}`);
console.log('投影哈希：');
console.log(`  关闭: ${projOffHash}`);
console.log(`  开启: ${projOnHash}`);
console.log(`  开启+改角度(${setAngle}°): ${projAngleHash}`);

const matHashes = Object.values(results).map((v) => v.hash);
// 纯色与哑光都是「不画纹理」，画面必须一致；其余 5 种材质必须各不相同
const textured = ['亮片', '绒面', '木纹', '磨砂', '条纹'].map((k) => results[k].hash);
const matDistinct =
  new Set(textured).size === textured.length && !textured.includes(results['哑光'].hash);
const solidMatchesMatte = results['纯色'].hash === results['哑光'].hash;
const projectionDistinct = projOffHash !== projOnHash && projOnHash !== projAngleHash;

console.log('\n结论：');
console.log('  面板存在：', hasPanel ? '✔' : '✖');
console.log('  5 种带纹理的材质渲染各不相同：', matDistinct ? '✔' : '✖');
console.log('  纯色与哑光画面一致（都不叠纹理）：', solidMatchesMatte ? '✔' : '✖');
console.log('  投影开关与角度都会改变画面：', projectionDistinct ? '✔' : '✖');
const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('  控制台异常：', errors.length ? JSON.stringify(errors) : '无');

child.kill();
process.exit(
  hasPanel && matDistinct && solidMatchesMatte && projectionDistinct && errors.length === 0 ? 0 : 1
);
