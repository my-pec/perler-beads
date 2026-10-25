import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_URL || 'http://127.0.0.1:3102/';
const OUT = 'D:/git/my-project/zippland-perler-beads/verify';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const email = `share_${Date.now()}@example.com`;
const reg = await fetch(APP + 'api/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: 'share-test-123456', displayName: '分享测试' }),
});
const rb = await reg.json();
if (!rb.token) throw new Error('注册失败: ' + JSON.stringify(rb));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'share-'));
const child = spawn(
  CHROME,
  ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9355', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'],
  { stdio: 'ignore' }
);
let ws;
for (let i = 0; i < 60; i++) {
  try {
    const list = await (await fetch('http://127.0.0.1:9355/json/list')).json();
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
const clickLastText = (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()===${JSON.stringify(text)});if(b.length){b[b.length-1].click();return true}return false})()`);
const clickIncludes = (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);

let code = '';
let ok = true;
const check = (name, pass, extra = '') => {
  ok = ok && Boolean(pass);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
};

try {
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: APP });
  await waitFor("document.querySelectorAll('button').length > 3", 30000);
  await sleep(5000);
  await ev(`localStorage.setItem('perler.auth.token', ${JSON.stringify(rb.token)})`);
  await send('Page.reload');
  await waitFor("document.querySelectorAll('button').length > 3", 30000);
  await sleep(5000);

  // 空白画布
  let opened = false;
  for (let i = 0; i < 20; i++) {
    await clickIncludes('空白画布');
    if (await waitFor("document.body.innerText.includes('选择画布比例')", 1500)) {
      opened = true;
      break;
    }
  }
  check('打开空白画布比例', opened);
  await clickIncludes('1:1');
  check('进入 29×29 工作台', await waitFor("document.body.innerText.includes('网格 29×29')", 15000));
  await sleep(1500);

  check('打开分享弹窗', await clickText('分享'));
  check('弹窗出现「分享到画廊」', await waitFor("document.body.innerText.includes('分享到画廊')", 8000));
  await ev(`(()=>{const i=[...document.querySelectorAll('input')].find(x=>x.maxLength===100);if(!i)return false;const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;set.call(i,'分享测试作品');i.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
  check('发布公开作品', await clickLastText('分享'));
  check('发布成功', await waitFor("document.body.innerText.includes('已公开分享')", 15000));
  await sleep(800);
  code = await ev(`(()=>{const m=document.body.innerText.match(/\\b[A-Z0-9]{8}\\b/g)||[];return m.find(x=>/[A-Z]/.test(x)&&/[0-9]/.test(x))||''})()`);
  check('拿到 8 位分享码', code.length === 8, code);
  await shot('share-result.png');

  // 画廊
  await send('Page.navigate', { url: APP + 'gallery' });
  await waitFor("document.body.innerText.includes('社区画廊')", 30000);
  check('画廊显示作品', await waitFor("document.body.innerText.includes('分享测试作品')", 15000));
  check('画廊卡片可导入', await ev("document.body.innerText.includes('导入到画布')"));
  await shot('share-gallery.png');

  // 分享码导入
  if (code) {
    await send('Page.navigate', { url: APP + '?code=' + encodeURIComponent(code) });
    check('分享码链接导入成功', await waitFor("document.body.innerText.includes('网格 29×29')", 20000));
    await shot('share-import.png');
  }

  const exceptions = events
    .filter((e) => e.method === 'Runtime.exceptionThrown')
    .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text);
  check('无 JS 异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));
  console.log(ok ? '\nALL PASS' : '\nHAS FAILURES');
  if (!ok) process.exitCode = 1;
} finally {
  sock.close();
  child.kill();
  await sleep(400);
  try {
    fs.rmSync(profile, { recursive: true, force: true });
  } catch {}
}
