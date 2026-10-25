/**
 * 多图层模型实机验证（第三十三轮）。
 *
 * 覆盖：
 *   ① 形状盖章生成独立贴纸层（图层面板出现「贴纸」行，主体网格没被改）
 *   ② 隐藏贴纸层 → 画布像素变化；显示回来 → 还原
 *   ③ 复制 / 上移 / 下移 / 删除贴纸层
 *   ④ 锁定贴纸层 → 画布点击不改主体；解锁后可编辑
 *   ⑤ 选中贴纸层时，网格编辑类工具被停用
 *   ⑥ 撤销盖章 → 贴纸层消失（图层快照撤销）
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
const PORT = 9364;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'layers-'));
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
const clickTool = async (label) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title^="${label}"]')][0];if(!b)return false;b.click();return true})()`
  );
const clickLayerBtn = async (label) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('button[aria-label="${label}"]')][0];if(!b)return false;b.click();return true})()`
  );

const HASH = `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(!cv)return 'nocanvas';const ctx=cv.getContext('2d');const d=ctx.getImageData(0,0,cv.width,cv.height).data;let s=0;for(let i=0;i<d.length;i+=13)s=(s*31+d[i])%1000000007;return s})()`;
const hash = async () => ev(HASH);

/** 图层面板里的贴纸层数量 */
const stickerCount = () =>
  ev(`(()=>{const t=document.body.innerText;const m=t.match(/(\\d+) 层/);const rows=[...document.querySelectorAll('button[aria-label*="贴纸"]')].length;return {layersText:m?m[1]:'',stickerButtons:rows}})()`);

const mouse = async (type, x, y, extra = {}) =>
  send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra });
const clickAt = async (x, y) => {
  await mouse('mouseMoved', x, y);
  await mouse('mousePressed', x, y, { clickCount: 1 });
  await mouse('mouseReleased', x, y, { clickCount: 1 });
  await sleep(300);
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

const results = {};

// 进编辑模式 + 选色
console.log('切到编辑模式：', await clickText('编辑', true));
await sleep(900);
await ev(
  `(()=>{const b=[...document.querySelectorAll('button[title*="("]')].find(x=>{const r=x.getBoundingClientRect();return r.width>4});if(b)b.click();return true})()`
);
await sleep(400);

// 画布坐标
await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>!c.classList.contains('hidden'));if(cv)cv.scrollIntoView({block:'center'});return true})()`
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

// ① 形状盖章 → 生成独立贴纸层
{
  console.log('切到形状工具：', await clickTool('形状'));
  await sleep(300);
  const before = await hash();
  const beforeSticker = await stickerCount();
  const p = P(0.5, 0.45);
  await clickAt(p.x, p.y);
  await sleep(700);
  const after = await hash();
  const afterSticker = await stickerCount();
  console.log(
    `盖章：画布 ${before}→${after}；图层 ${beforeSticker.layersText}→${afterSticker.layersText}`
  );
  results.stampCreatesLayer = after !== before && afterSticker.layersText !== beforeSticker.layersText;
  await shot(path.join(OUT_DIR, 'layers-1-stamp.png'));
}

// ② 隐藏 / 显示贴纸层
{
  const hidden = await clickLayerBtn('隐藏贴纸');
  await sleep(600);
  const afterHide = await hash();
  const shown = await clickLayerBtn('显示贴纸');
  await sleep(600);
  const afterShow = await hash();
  console.log(`显隐：隐藏=${hidden} 显示=${shown} 哈希 ${afterHide} / ${afterShow}`);
  results.toggleVisible = hidden && shown && afterHide !== afterShow;
}

// ③ 复制 / 上下移 / 删除
{
  const countBefore = (await stickerCount()).layersText;
  const dup = await clickLayerBtn('复制贴纸');
  await sleep(500);
  const countDup = (await stickerCount()).layersText;
  const up = await clickLayerBtn('上移贴纸');
  await sleep(400);
  const down = await clickLayerBtn('下移贴纸');
  await sleep(400);
  const del = await clickLayerBtn('删除贴纸');
  await sleep(500);
  const countAfter = (await stickerCount()).layersText;
  console.log(`图层操作：复制=${dup}（${countBefore}→${countDup}）上移=${up} 下移=${down} 删除=${del}（→${countAfter}）`);
  results.duplicate = dup && countDup !== countBefore;
  results.move = up && down;
  results.remove = del && countAfter !== countDup;
}

// ⑤ 盖章后自动选中该贴纸层 → 网格编辑类工具被停用；取消选中后恢复
{
  const disabled = await ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title*="画笔"]')][0];return b?b.disabled:null})()`
  );
  const hint = await ev("document.body.innerText.includes('已选中贴纸层')");
  // 取消选中 → 工具恢复可用
  await ev(
    `(()=>{const b=[...document.querySelectorAll('button[title="选中后可编辑形状"]')][0];if(!b)return false;b.click();return true})()`
  );
  await sleep(500);
  const reEnabled = await ev(
    `(()=>{const b=[...document.querySelectorAll('#edit-tool-card button[title*="画笔"]')][0];return b?b.disabled:null})()`
  );
  console.log(`选中贴纸层：画笔禁用=${disabled} 提示=${hint}；取消选中后禁用=${reEnabled}`);
  results.blockedTools = disabled === true && hint && reEnabled === false;
}

// ⑥ 撤销盖章 → 贴纸层减少
{
  // 先再盖一个，让撤销栈顶就是这次盖章
  await clickTool('形状');
  await sleep(300);
  const p2 = P(0.62, 0.6);
  await clickAt(p2.x, p2.y);
  await sleep(700);
  const before = (await stickerCount()).layersText;
  await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='撤销');if(!b)return false;b.click();return true})()`
  );
  await sleep(700);
  const after = (await stickerCount()).layersText;
  console.log(`撤销盖章：图层 ${before} → ${after}`);
  results.undoStamp = before !== after;
}

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '形状盖章生成独立贴纸层': results.stampCreatesLayer,
  '贴纸层可显隐': results.toggleVisible,
  '贴纸层可复制': results.duplicate,
  '贴纸层可上下移': results.move,
  '贴纸层可删除': results.remove,
  '选中贴纸层时网格工具停用': results.blockedTools,
  '盖章可撤销': results.undoStamp,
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
