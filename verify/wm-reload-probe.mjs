/**
 * 定位「改水印设置后页面被刷新」的触发点：逐个动作单独点，看哪个会让页面重载。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const PORT = 9359;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wmprobe-'));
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

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Page.navigate', { url: APP });
await sleep(4000);
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
if (picked?.nodeId) await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(1500);

const state = async (tag) => {
  const s = await ev(
    `(()=>({marker: typeof window.__marker === 'undefined' ? null : window.__marker, nav:(performance.getEntriesByType('navigation')[0]||{}).type, modal: !![...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='生成图纸')}))()`
  );
  console.log(tag, JSON.stringify(s));
  return s;
};

const mark = () => ev("window.__marker = 'alive'");

await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='下载');if(b)b.click();return true})()");
await sleep(800);
await mark();
await state('打开弹窗后：');

// 动作 0：弹窗打开时再点一次顶栏「下载」
await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='下载');if(b)b.click();return true})()");
await sleep(1200);
await state('再点一次下载后：');

// 动作 A：只写水印文字
await ev(
  `(()=>{const el=document.getElementById('watermarkText');if(!el)return false;const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;setter.call(el,'@测试');el.dispatchEvent(new Event('input',{bubbles:true}));return true})()`
);
await sleep(1200);
await state('写文字后：');

// 动作 B：点「平铺」按钮
await ev(
  `(()=>{const list=[...document.querySelectorAll('button')];const b=list.find(x=>x.textContent.includes('平铺'));if(!b)return 'notfound';b.click();return b.outerHTML.slice(0,160)})()`
).then((r) => console.log('  平铺按钮：', r));
await sleep(1500);
await state('点平铺后：');

child.kill();
