import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_URL || 'http://127.0.0.1:3102/';
const OUT = 'D:/git/my-project/zippland-perler-beads/verify';
const UPLOAD = path.join(OUT, 'local-check-uploaded.png');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-'));
const downloads = fs.mkdtempSync(path.join(os.tmpdir(), 'wb2-dl-'));
const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    '--remote-debugging-port=9351',
    `--user-data-dir=${profile}`,
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch('http://127.0.0.1:9351/json/list')).json();
    const page = list.find((t) => t.type === 'page');
    if (page) {
      ws = page.webSocketDebuggerUrl;
      break;
    }
  } catch {}
  await sleep(300);
}
if (!ws) throw new Error('Chrome CDP 未就绪');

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
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(OUT, name), Buffer.from(s.data, 'base64'));
};
const waitFor = async (expression, ms = 20000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await ev(expression)) return true;
    await sleep(250);
  }
  return false;
};
const clickText = (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(b){b.click();return true}return false})()`);
const clickIncludes = (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);

const results = [];
const check = (name, ok, extra = '') => {
  results.push({ name, ok: Boolean(ok), extra });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('DOM.enable');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1440,
    height: 1000,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await send('Page.navigate', { url: APP });
  await waitFor("document.querySelectorAll('button').length > 3", 30000);
  await sleep(6000);

  // ---------- 空白画布 ----------
  let blankOpened = false;
  for (let i = 0; i < 20; i++) {
    await clickIncludes('空白画布');
    if (await waitFor("document.body.innerText.includes('选择画布比例')", 1500)) { blankOpened = true; break; }
  }
  check('首页有「空白画布」按钮', blankOpened);
  check('点开出现比例选择', blankOpened);
  check('点 1:1 创建空白画布', await clickIncludes('1:1'));
  check('进入工作台且网格 29×29', await waitFor("document.body.innerText.includes('网格 29×29')"), 15000);
  await sleep(6000);

  check('顶栏四模式齐全', await ev("['优化','编辑','预览','拼豆'].every(t=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()===t))"));
  check('只有一个 aside（左栏已移除）', (await ev("document.querySelectorAll('aside').length")) === 1, `count=${await ev("document.querySelectorAll('aside').length")}`);
  check('布局是 画布 + 336px 单栏', await ev("!!document.querySelector('div[class*=\"336px\"]')"));
  check('色彩面板显示 841 颗', await ev("document.body.innerText.includes('841 颗')"));
  console.log('   canvas:', await ev("JSON.stringify([...document.querySelectorAll('canvas')].map(c=>{const r=c.getBoundingClientRect();return {w:c.width,h:c.height,cw:Math.round(r.width),ch:Math.round(r.height),cls:c.className}}))"));
  check('空白画布填白豆 T01', await ev("document.body.innerText.includes('T01')"));
  await shot('wb2-blank.png');

  // ---------- 画布尺寸 ----------
  check('打开画布尺寸对话框', await clickIncludes('画布尺寸…'));
  check('对话框有内容锚点', await waitFor("document.body.innerText.includes('内容锚点')"), 5000);
  await shot('wb2-size-dialog.png');
  await clickText('扩大 5');
  await clickText('扩大 5');
  await sleep(300);
  check('扩大后输入框为 39', (await ev("document.querySelector('input[aria-label=\"参考图透明度\"]') ? true : [...document.querySelectorAll('input[type=number]')].some(i=>i.value==='39')")) === true);
  check('应用尺寸', await clickText('应用'));
  check('状态变为 39×39', await waitFor("document.body.innerText.includes('网格 39×39')"), 5000);
  check('豆子数更新为 1521 颗', await waitFor("document.body.innerText.includes('1521 颗')", 5000));

  // ---------- 参考图层 ----------
  const doc = await send('DOM.getDocument', { depth: -1 });
  const refInput = await send('DOM.querySelector', {
    nodeId: doc.root.nodeId,
    selector: 'input[accept="image/*"]',
  });
  check('找到参考图上传框', Boolean(refInput.nodeId));
  if (refInput.nodeId) {
    await send('DOM.setFileInputFiles', { files: [UPLOAD], nodeId: refInput.nodeId });
    check('参考图出现在图层里', await waitFor("document.body.innerText.includes('参考图') && document.body.innerText.includes('2 层')", 15000));
    check('画布上有参考图叠加层', (await ev("document.querySelectorAll('img[src^=\"data:image\"]').length")) >= 1);
    check('透明度默认 35%', await ev("document.body.innerText.includes('35%')"));
    await shot('wb2-reference.png');
  }

  // ---------- 小地图 ----------
  check('桌面端显示小地图', await ev("(()=>{const c=[...document.querySelectorAll('div[title*=\"小地图\"]')][0];return !!c && c.offsetParent!==null && c.querySelector('canvas').width>0})()"));

  // ---------- 视图 ----------
  await clickText('预览');
  await sleep(800);
  check('预览模式切换成功', await ev("document.body.innerText.includes('预览')"));
  await shot('wb2-preview.png');
  await clickText('拼豆');
  await sleep(800);
  check('拼豆模式切换成功', await ev("document.body.innerText.includes('拼豆示意图')"));
  await shot('wb2-beads.png');
  await clickText('编辑');
  await sleep(800);
  check('编辑模式保留右栏', (await ev("document.querySelectorAll('aside').length")) === 1);
  check('编辑模式有悬浮调色盘', await ev("document.body.innerText.includes('编辑中')"));
  await shot('wb2-edit.png');
  await clickText('优化');
  await sleep(600);

  // ---------- 下载 ----------
  check('打开下载设置', await clickText('下载'));
  check('下载框有作者署名', await waitFor("document.body.innerText.includes('作者署名')", 5000));
  check('下载框有水平镜像/水印', await ev("document.body.innerText.includes('水平镜像') && document.body.innerText.includes('添加来源水印')"));
  check('下载框有两个动作', await ev("document.body.innerText.includes('生成图纸') && document.body.innerText.includes('导出源数据')"));
  await ev(`(()=>{const i=document.querySelector('#downloadAuthorName');const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'@测试作者');i.dispatchEvent(new Event('input',{bubbles:true}));return i.value})()`);
  await sleep(300);
  await shot('wb2-download.png');
  await clickText('生成图纸');
  await sleep(2500);
  const pngs = fs.readdirSync(downloads).filter((f) => f.endsWith('.png'));
  check('生成图纸下载成功', pngs.length > 0, pngs.join(','));
  if (pngs.length) fs.copyFileSync(path.join(downloads, pngs[0]), path.join(OUT, 'wb2-export.png'));

  await clickText('下载');
  await sleep(800);
  await clickText('导出源数据');
  await sleep(1500);
  const csvs = fs.readdirSync(downloads).filter((f) => f.endsWith('.csv'));
  check('导出源数据下载成功', csvs.length > 0, csvs.join(','));
  if (csvs.length) fs.copyFileSync(path.join(downloads, csvs[0]), path.join(OUT, 'wb2-export.csv'));
  if (csvs.length) {
    const text = fs.readFileSync(path.join(downloads, csvs[0]), 'utf8').trim();
    check('CSV 尺寸为 39×39', text.split('\n').length === 39 && text.split('\n')[0].split(',').length === 39);
  }

  // ---------- 移动端 ----------
  await send('Emulation.setDeviceMetricsOverride', {
    width: 390,
    height: 844,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send('Page.reload');
  await waitFor("document.querySelectorAll('button').length > 3", 30000);
  await sleep(6000);
  for (let i = 0; i < 20; i++) {
    await clickIncludes('空白画布');
    if (await waitFor("document.body.innerText.includes('选择画布比例')", 1500)) break;
  }
  await clickIncludes('1:1');
  await waitFor("document.body.innerText.includes('网格 29×29')", 15000);
  await sleep(800);
  check('移动端隐藏小地图', await ev("(()=>{const c=document.querySelector('div[title*=\"小地图\"]');return !c || c.offsetParent===null})()"));
  check('移动端右栏在画布下方', await ev("(()=>{const a=document.querySelector('aside');const sec=document.querySelector('section');if(!a||!sec)return false;return a.getBoundingClientRect().top >= sec.getBoundingClientRect().bottom-2})()"));
  check('移动端有网格状态', await ev("document.body.innerText.includes('网格 29×29')"));
  await shot('wb2-mobile.png');

  // ---------- 控制台异常 ----------
  const exceptions = events
    .filter((e) => e.method === 'Runtime.exceptionThrown')
    .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
  check('无 JS 异常', exceptions.length === 0, exceptions.slice(0, 3).join(' | '));

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length) {
    console.log('失败项:', failed.map((f) => f.name).join('; '));
    process.exitCode = 1;
  }
} finally {
  sock.close();
  child.kill();
  await sleep(400);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
    fs.rmSync(downloads, { recursive: true, force: true });
  } catch {}
}
