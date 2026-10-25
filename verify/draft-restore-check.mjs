/**
 * 本地草稿（IndexedDB 自动保存 + 刷新恢复）实机验证。
 *
 * 覆盖：
 *   ① 上传图片后草稿真的落进 IndexedDB（meta + documents 都有）
 *   ② 刷新页面弹出「恢复上次作品」→ 恢复后画布像素哈希与刷新前一致
 *   ③ 点「忽略」→ 草稿仍在（不删），且本次会话不再弹
 *   ④ 「回到首页」确认清空 → IndexedDB 里的草稿被删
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
const PORT = 9362;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'draft-'));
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

/** 等待 React 水合完成（不能用「按钮数量」判断，那是 SSR 阶段就成立的） */
const waitHydrated = async () => {
  for (let i = 0; i < 80; i++) {
    const ok = await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'");
    if (ok) return true;
    await sleep(500);
  }
  return false;
};

const uploadSample = async () => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
  for (let i = 0; i < 60; i++) {
    if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
    await sleep(500);
  }
  await sleep(1500);
};

/** 读 IndexedDB 里的草稿状态 */
const readDraft = () =>
  ev(`(async()=>{
    try{
      const list = indexedDB.databases ? await indexedDB.databases() : [];
      if(!list.some(d=>d.name==='pindou-drafts')) return {库不存在:true,meta:null,有文档:false};
      const db = await new Promise((res,rej)=>{const r=indexedDB.open('pindou-drafts');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
      const read=(store)=>new Promise((res)=>{try{const req=db.transaction(store,'readonly').objectStore(store).get('draft');req.onsuccess=()=>res(req.result||null);req.onerror=()=>res(null)}catch(e){res(null)}});
      const meta=await read('meta');
      const doc=await read('documents');
      db.close();
      return {
        库不存在:false,
        meta: meta?{w:meta.w,h:meta.h,beadCount:meta.beadCount,colorCount:meta.colorCount,updatedAt:meta.updatedAt}:null,
        有文档: !!doc,
        文档格数: doc&&doc.grid?doc.grid.cells.length:0,
        文档版本: doc?doc.v:null,
      };
    }catch(e){return {错误:String(e)}}
  })()`);

/** 可见画布的像素哈希（判断恢复前后是否一致） */
const canvasHash = () =>
  ev(`(()=>{
    const cs=[...document.querySelectorAll('canvas')].filter(x=>{const r=x.getBoundingClientRect();return r.width>100&&r.height>100});
    const c=cs[0]; if(!c) return null;
    const ctx=c.getContext('2d'); if(!ctx) return null;
    const w=Math.min(c.width,300), h=Math.min(c.height,300);
    const d=ctx.getImageData(0,0,w,h).data;
    let h1=0; for(let i=0;i<d.length;i+=4){h1=(h1*31+d[i]+d[i+1]*3+d[i+2]*7+d[i+3])>>>0;}
    return {hash:h1,w:c.width,h:c.height};
  })()`);

const clickInDialog = async (label, text) =>
  ev(
    `(()=>{const d=document.querySelector('[role="dialog"][aria-label="${label}"]');if(!d)return false;const b=[...d.querySelectorAll('button')].find(x=>x.textContent.trim()==='${text}');if(!b)return false;b.click();return true})()`
  );

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
console.log('水合完成：', await waitHydrated());
await sleep(1000);

/* ① 上传 → 草稿落盘 */
await uploadSample();
await sleep(1500); // 等去抖写盘
const draft1 = await readDraft();
console.log('① 上传后的草稿：', JSON.stringify(draft1));
const hashBefore = await canvasHash();
console.log('恢复前画布：', JSON.stringify(hashBefore));
await shot(path.join(OUT_DIR, 'draft-1-workbench.png'));

/* ② 刷新 → 恢复 → 画布一致 */
await send('Page.reload');
await waitHydrated();
await sleep(1200);
const promptShown = await ev(
  "!!document.querySelector('[role=\"dialog\"][aria-label=\"恢复上次作品\"]')"
);
console.log('② 刷新后出现恢复提示：', promptShown);
await shot(path.join(OUT_DIR, 'draft-2-restore-prompt.png'));
await clickInDialog('恢复上次作品', '恢复');
await sleep(2000);
const hashAfter = await canvasHash();
const restored = await ev("document.body.innerText.includes('横轴切割数量')");
console.log('恢复后画布：', JSON.stringify(hashAfter), '进入工作台：', restored);
await shot(path.join(OUT_DIR, 'draft-3-restored.png'));

/* ③ 刷新 → 忽略 → 草稿仍在 → 再刷新不再弹 */
await send('Page.reload');
await waitHydrated();
await sleep(1200);
const promptAgain = await ev(
  "!!document.querySelector('[role=\"dialog\"][aria-label=\"恢复上次作品\"]')"
);
console.log('③ 再次刷新出现提示：', promptAgain);
await clickInDialog('恢复上次作品', '忽略');
await sleep(800);
const draftAfterDecline = await readDraft();
console.log('忽略后的草稿：', JSON.stringify(draftAfterDecline));
await send('Page.reload');
await waitHydrated();
await sleep(1500);
const promptThird = await ev(
  "!!document.querySelector('[role=\"dialog\"][aria-label=\"恢复上次作品\"]')"
);
console.log('③ 忽略后再次刷新仍弹：', promptThird);
const draftAfterReload = await readDraft();
console.log('再次刷新后的草稿：', JSON.stringify(draftAfterReload));

/* ④ 回到首页 → 草稿被删 */
await uploadSample();
await sleep(1500);
const draftBeforeHome = await readDraft();
const homeClicked = await ev(
  `(()=>{const b=document.querySelector('button[aria-label="回到首页"]');if(!b)return false;b.click();return true})()`
);
await sleep(700);
const homeDialog = await ev(
  "!!document.querySelector('[role=\"dialog\"][aria-label=\"回到首页\"]')"
);
console.log('④ 回到首页按钮：', homeClicked, '确认框：', homeDialog);
await clickInDialog('回到首页', '回到首页');
await sleep(1200);
const draftAfterHome = await readDraft();
console.log('回首页前草稿：', JSON.stringify(draftBeforeHome));
console.log('④ 回首页后草稿：', JSON.stringify(draftAfterHome));
await shot(path.join(OUT_DIR, 'draft-4-cleared.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
console.log('控制台异常：', errors.length ? JSON.stringify(errors) : '无');

const checks = {
  '上传后草稿落盘': !!draft1.meta && draft1.meta.beadCount > 0 && draft1.有文档 && draft1.文档格数 > 0,
  '刷新后弹恢复提示': promptShown,
  '恢复后回到工作台': restored,
  '恢复后画布像素一致':
    !!hashBefore && !!hashAfter && hashBefore.hash === hashAfter.hash && hashBefore.w === hashAfter.w,
  '忽略后草稿仍在': !!draftAfterDecline.meta && draftAfterDecline.有文档,
  '忽略后本次会话不再弹': promptAgain && !promptThird,
  // 内容没变就不重写草稿：时间戳保持不变，抑制标记才不会失效
  '刷新不改草稿时间戳':
    !!draftAfterDecline.meta &&
    !!draftAfterReload.meta &&
    draftAfterDecline.meta.updatedAt === draftAfterReload.meta.updatedAt,
  '回到首页有确认框': homeClicked && homeDialog,
  '回到首页后草稿被删': !draftAfterHome.meta && !draftAfterHome.有文档,
  '控制台无异常': errors.length === 0,
};
console.log('\n结论：');
for (const [k, v] of Object.entries(checks)) console.log('  ' + k + '：', v ? '✔' : '✖');

child.kill();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);
