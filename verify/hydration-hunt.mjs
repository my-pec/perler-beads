/**
 * 追查偶发的 React #418（hydration 不一致）。
 *
 * 做法：跑线上首页 → 记录所有 console 消息与网络响应 → 走一遍上传流程 →
 *      一旦捕获到 #418，就打印当时的 console 全文 + 网络请求清单（含 SW 是否接管）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP || 'https://pindou.showai.online/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const PORT = 9357;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hydra-hunt-'));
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
const consoleMsgs = [];
const requests = [];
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
  if (m.method === 'Runtime.consoleAPICalled') {
    consoleMsgs.push({
      type: m.params.type,
      text: m.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ').slice(0, 500),
    });
  }
  if (m.method === 'Runtime.exceptionThrown') {
    consoleMsgs.push({
      type: 'exception',
      text: (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text || '').slice(0, 500),
    });
  }
  if (m.method === 'Network.responseReceived') {
    requests.push({
      url: m.params.response.url,
      status: m.params.response.status,
      fromSW: m.params.response.fromServiceWorker ?? false,
    });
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
await send('Network.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
await sleep(4000);

// 是否被 SW 接管
const swState = await ev(
  `(()=>({controlled: !!navigator.serviceWorker.controller, regs: 'serviceWorker' in navigator ? 'supported' : 'none'}))()`
);
console.log('首屏 SW 状态：', JSON.stringify(swState));

// 走一遍上传流程
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};
await setFileOn('input[type=file]', IMAGE);
for (let i = 0; i < 40; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')")) break;
  await sleep(500);
}
await sleep(2500);

const has418 = consoleMsgs.some((m) => m.text.includes('#418'));
console.log('捕获到 #418：', has418);
if (has418) {
  console.log('\n--- console 全文 ---');
  for (const m of consoleMsgs) console.log(`[${m.type}] ${m.text}`);
  console.log('\n--- 网络请求（是否 SW 提供）---');
  for (const r of requests) {
    console.log(`${r.fromSW ? 'SW ' : '   '} ${r.status} ${r.url.replace(APP, '/')}`);
  }
  console.log('\n--- 第二次导航后的 SW 状态 ---');
  console.log(
    await ev(
      `(()=>({controlled: !!navigator.serviceWorker.controller, caches: 'caches' in navigator ? 'supported':'none'}))()`
    )
  );
} else {
  console.log('console 摘要：');
  for (const m of consoleMsgs.slice(0, 10)) console.log(`[${m.type}] ${m.text.slice(0, 200)}`);
}

child.kill();
process.exit(has418 ? 0 : 2);
