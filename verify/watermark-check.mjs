/**
 * 图纸水印（平铺 / 浮雕）实机验证（对着线上跑）。
 *
 * 覆盖：下载设置里出现「添加水印 + 水印样式（平铺/浮雕）+ 水印文字」→
 *      开着水印导出 PNG（平铺）→ 关掉水印再导出 → 两者必须不同 →
 *      换成浮雕再导出 → 又必须与平铺不同。
 *
 * 同时挂上导航诊断：只要页面发生整页刷新/跳转，立刻打印
 * Network.requestWillBeSent 的 initiator 栈，方便定位是谁触发的。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = 9357;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'watermark-'));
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
  const p = m.params || {};
  if (m.method === 'Page.frameNavigated') console.log('  ⇥ frameNavigated:', p.frame.url);
  if (m.method === 'Inspector.targetCrashed') console.log('  💥 渲染进程崩溃！');
  if (m.method === 'Runtime.executionContextsCleared') console.log('  ⛔ JS 上下文被清空');
  if (m.method === 'Page.loadEventFired') console.log('  ⬇ load 事件');
  if (m.method === 'Log.entryAdded') {
    const e2 = p.entry || {};
    console.log('  [browser.' + e2.level + ']', (e2.text || '').slice(0, 300), e2.url || '');
  }
  if (
    m.method === 'Network.requestWillBeSent' &&
    p.type === 'Document'
  ) {
    const init = p.initiator || {};
    console.log('  🌐 文档请求：', p.request.url, '| initiator:', init.type || '-');
    const st = init.stack;
    if (st && st.callFrames && st.callFrames.length) {
      console.log(
        '     调用栈：',
        st.callFrames
          .slice(0, 6)
          .map((f) => `${f.functionName || '(anon)'}@${(f.url || '').split('/').pop()}:${f.lineNumber}`)
          .join(' <- ')
      );
    }
  }
  if (
    m.method === 'Runtime.consoleAPICalled' &&
    (p.type === 'error' || p.type === 'warning')
  ) {
    console.log(
      '  [console.' + p.type + ']',
      p.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 400)
    );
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
const clickContains = async (text) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes('${text}'));if(b){b.click();return true}return false})()`
  );
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};

/** 当前页面是否还活着（没被整页刷新掉） */
const alive = async () =>
  ev(
    `(()=>{const nav=performance.getEntriesByType('navigation')[0]||{};return {nav:nav.type||'?',marker:typeof window.__marker==='undefined'?'GONE':window.__marker}})()`
  );

/** 水印开关（在「添加水印」那个区块里的 checkbox，不是「添加来源水印」） */
const toggleWatermark = async () =>
  ev(
    `(()=>{const labels=[...document.querySelectorAll('label')];const el=labels.find(x=>x.textContent.trim()==='添加水印');if(!el)return 'no-label';const block=el.parentElement&&el.parentElement.parentElement;if(!block)return 'no-block';const cb=block.querySelector('input[type=checkbox]');if(!cb)return 'no-checkbox';cb.click();return cb.checked})()`
  );

/** 写入水印文字 */
const setWatermarkText = async (text) =>
  ev(
    `(()=>{const el=document.getElementById('watermarkText');if(!el)return false;const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;setter.call(el,'${text}');el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`
  );

/** 打开下载设置（如果还没开），执行动作，然后导出一份图纸 */
async function exportPattern(folderName, beforeExport) {
  const dir = path.join(OUT_DIR, folderName);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir });
  // 弹窗可能被上一步的「生成图纸」关掉了，需要重新打开
  let isOpen = await ev("!![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='生成图纸')");
  if (!isOpen) {
    const opened = await clickText('下载');
    console.log('   重新打开下载设置：', opened);
    await sleep(1200);
    isOpen = await ev("!![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='生成图纸')");
  }
  if (!isOpen) {
    console.log('   ✖ 下载设置弹窗打不开');
    return null;
  }
  if (beforeExport) {
    await beforeExport();
    await sleep(700);
  }
  const clicked = await clickText('生成图纸');
  if (!clicked) {
    console.log('   ✖ 找不到「生成图纸」按钮');
    return null;
  }
  for (let i = 0; i < 240; i++) {
    const files = fs.readdirSync(dir).filter((f) => !f.endsWith('.crdownload'));
    if (files.length) {
      await sleep(600);
      return path.join(dir, files[0]);
    }
    await sleep(400);
  }
  return null;
}

await send('Page.enable');
await send('Network.enable');
await send('Inspector.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Log.enable');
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

await ev("window.__marker='alive'");
const mark = async (tag) => console.log('  标记[' + tag + ']：', JSON.stringify(await alive()));
await mark('上传后');

// 2. 打开下载设置，检查水印区块
console.log('打开下载设置：', await clickText('下载'));
await sleep(1200);
const ui = await ev(
  `(()=>{const t=document.body.innerText;return {添加水印:t.includes('添加水印'),水印样式:t.includes('水印样式'),平铺:t.includes('平铺'),浮雕:t.includes('浮雕'),水印文字:t.includes('水印文字')}})()`
);
console.log('水印区块：', JSON.stringify(ui));
await shot(path.join(OUT_DIR, 'watermark-1-settings.png'));

// 3. 写水印文字 + 选平铺 → 导出
const tileFile = await exportPattern('wm-tile', async () => {
  console.log('  写入水印文字：', await setWatermarkText('@拼豆小铺'));
  console.log('  切到平铺：', await clickContains('平铺'));
});
console.log('平铺导出：', tileFile ? path.basename(tileFile) : '未落盘');
console.log('  页面状态：', JSON.stringify(await alive()));

// 4. 关掉水印 → 导出（应与平铺不同）
const noWmFile = await exportPattern('wm-none', async () => {
  console.log('  关掉水印（新的 checked）：', await toggleWatermark());
});
console.log('无水印导出：', noWmFile ? path.basename(noWmFile) : '未落盘');
console.log('  页面状态：', JSON.stringify(await alive()));

// 5. 打开水印 + 浮雕 → 导出（应与平铺不同）
const embossFile = await exportPattern('wm-emboss', async () => {
  console.log('  重新打开水印（新的 checked）：', await toggleWatermark());
  console.log('  切到浮雕：', await clickContains('浮雕'));
});
console.log('浮雕导出：', embossFile ? path.basename(embossFile) : '未落盘');
console.log('  页面状态：', JSON.stringify(await alive()));

const size = (f) => (f ? fs.statSync(f).size : 0);
const buf = (f) => (f ? fs.readFileSync(f) : null);
const tileBuf = buf(tileFile);
const noneBuf = buf(noWmFile);
const embossBuf = buf(embossFile);

const tileVsNone = !!tileBuf && !!noneBuf && !tileBuf.equals(noneBuf);
const tileVsEmboss = !!tileBuf && !!embossBuf && !tileBuf.equals(embossBuf);

/** 逐像素对比：确认水印真的画在了图上，而不是文件里某个无关字节不同 */
async function pixelDiff(f1, f2) {
  if (!f1 || !f2) return null;
  const sharp = (await import('sharp')).default;
  const [a, b] = await Promise.all([
    sharp(f1).greyscale().raw().toBuffer({ resolveWithObject: true }),
    sharp(f2).greyscale().raw().toBuffer({ resolveWithObject: true }),
  ]);
  const W = a.info.width;
  let n = 0;
  let maxd = 0;
  let minX = Infinity;
  let maxX = -1;
  let minY = Infinity;
  let maxY = -1;
  for (let i = 0; i < a.data.length; i++) {
    const d = Math.abs(a.data[i] - b.data[i]);
    if (d > 2) {
      n++;
      if (d > maxd) maxd = d;
      const px = i % W;
      const py = (i / W) | 0;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  return { n, maxd, bbox: [minX, minY, maxX, maxY], width: W, height: a.info.height };
}

const diffTileNone = await pixelDiff(tileFile, noWmFile);
const diffNoneEmboss = await pixelDiff(noWmFile, embossFile);
console.log('平铺 vs 无水印 像素差：', JSON.stringify(diffTileNone));
console.log('无水印 vs 浮雕 像素差：', JSON.stringify(diffNoneEmboss));

// 平铺：整块网格都要被覆盖（差异像素要足够多）
const tileCovered = !!diffTileNone && diffTileNone.n > 100000;
// 浮雕：只在图纸中间一条（用平铺的覆盖范围当图纸区域来算中心）
const gridBox = diffTileNone ? diffTileNone.bbox : null;
const embossCentered =
  !!diffNoneEmboss &&
  !!gridBox &&
  diffNoneEmboss.n > 10000 &&
  Math.abs(
    (diffNoneEmboss.bbox[1] + diffNoneEmboss.bbox[3]) / 2 - (gridBox[1] + gridBox[3]) / 2
  ) < (gridBox[3] - gridBox[1]) * 0.08 &&
  diffNoneEmboss.bbox[3] - diffNoneEmboss.bbox[1] < (gridBox[3] - gridBox[1]) * 0.2;

if (tileFile) fs.copyFileSync(tileFile, path.join(OUT_DIR, 'watermark-tile.png'));
if (embossFile) fs.copyFileSync(embossFile, path.join(OUT_DIR, 'watermark-emboss.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const uiOk = ui.添加水印 && ui.水印样式 && ui.平铺 && ui.浮雕 && ui.水印文字;
console.log('\n结论：');
console.log('  水印区块齐全：', uiOk ? '✔' : '✖');
console.log('  平铺导出成功：', tileFile ? `✔（${(size(tileFile) / 1024).toFixed(0)} KB）` : '✖');
console.log('  关掉水印后导出内容不同：', tileVsNone ? '✔' : '✖');
console.log('  平铺与浮雕导出内容不同：', tileVsEmboss ? '✔' : '✖');
console.log('  平铺水印铺满整块图纸：', tileCovered ? '✔' : '✖');
console.log('  浮雕水印居中显示：', embossCentered ? '✔' : '✖');
console.log('  控制台无异常：', errors.length === 0 ? '✔' : '✖');

child.kill();
process.exit(
  uiOk && tileFile && tileVsNone && tileVsEmboss && tileCovered && embossCentered && errors.length === 0 ? 0 : 1
);
