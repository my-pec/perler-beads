/**
 * 第八轮 · 批次 4 验收：/pwa-debug 移动端。
 *
 *   4.1 <pre> 里 UA 是两百多字符的串：必须折行（scrollWidth === clientWidth），
 *       且 overscroll-contain（滚到边界不带动整页）
 *   4.2 六个按钮命中区：顶栏「刷新诊断」/确认两键 ≥36，操作区三个 ≥40
 *   4.4 无元素级横向溢出
 *
 * 用法：node verify/mobile-pwa-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9356);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-pwa-'));
const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${USER_DATA_DIR}`,
  '--window-size=320,568', 'about:blank',
];
if (proxyAlive) {
  chromeArgs.unshift('--proxy-bypass-list=127.0.0.1;localhost');
  chromeArgs.unshift('--proxy-server=http://127.0.0.1:59656');
}
const child = spawn(CHROME, chromeArgs, { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(250);
}
const sock = new WebSocket(wsUrl);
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
const ev = async (expr) =>
  (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
const setViewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, bottom: 0, right: 0 } });
};

// 静态导出是 out/pwa-debug.html，本地简易服务器不会做无扩展名重写，线上会
const goto = async (cleanPath) => {
  await send('Page.navigate', { url: BASE + cleanPath });
  await sleep(1200);
  if (await ev("(document.body.innerText || '').trim() === 'not found'")) {
    await send('Page.navigate', { url: BASE + cleanPath + '.html' });
    await sleep(1200);
  }
};

await setViewport(320, 568, true);
await goto('/pwa-debug');
for (let i = 0; i < 40; i++) {
  if (await ev("!!document.querySelector('pre')")) break;
  await sleep(300);
}
await sleep(900);

// 展开 <details> 才看得到 pre 的内容
await ev(`(()=>{const d=document.querySelector('details');if(d)d.open=true;return true})()`);
await sleep(400);

const pre = await ev(`(() => {
  const el = document.querySelector('pre');
  if (!el) return null;
  const cs = getComputedStyle(el);
  return { scrollW: el.scrollWidth, clientW: el.clientWidth,
           wrap: cs.overflowWrap, white: cs.whiteSpace, overscroll: cs.overscrollBehaviorY,
           chars: (el.textContent || '').length };
})()`);
check('4.1 诊断 JSON 的 pre 存在', !!pre, pre ? `${pre.chars} 字符` : '没找到');
if (pre) {
  check('4.1 pre 已折行（scrollWidth === clientWidth）', pre.scrollW <= pre.clientW + 1,
    `scrollW=${pre.scrollW} clientW=${pre.clientW} white-space=${pre.white}`);
  check('4.1 pre 有 overscroll-contain', pre.overscroll === 'contain', `overscroll-y=${pre.overscroll}`);
}

const btns = await ev(`[...document.querySelectorAll('button')]
  .filter(b => b.getBoundingClientRect().width > 0)
  .map(b => { const r = b.getBoundingClientRect();
    return { t: (b.textContent || '').trim().slice(0, 12), w: Math.round(r.width), h: Math.round(r.height) }; })`);
check('4.2 至少 4 个可见按钮', btns.length >= 4, JSON.stringify(btns));
check('4.2 所有按钮命中区 ≥36 高', btns.every((b) => b.h >= 36), btns.map((b) => `${b.t}:${b.h}`).join(' '));
const ops = btns.filter((b) => ['刷新诊断', '一键复制诊断 JSON', '清除站点旧缓存并刷新'].includes(b.t));
// 页面上有两个「刷新诊断」（顶栏一个、操作区一个），不能断言恰好 3 个
check('4.2 操作区按钮 ≥40 高', ops.length >= 3 && ops.every((b) => b.h >= 40),
  ops.map((b) => `${b.t}:${b.h}`).join(' '));

const overflow = await ev(`(() => {
  const cw = document.documentElement.clientWidth;
  const bad = [...document.querySelectorAll('body *')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.right > cw + 1;
  }).slice(0, 6).map((e) => e.tagName.toLowerCase() + '.' + String(e.className).slice(0, 40));
  return { doc: document.documentElement.scrollWidth - cw, bad };
})()`);
check('4.4 320 下无元素级横向溢出', overflow.bad.length === 0 && overflow.doc <= 0,
  JSON.stringify(overflow));

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
fs.writeFileSync('verify/mobile-pwa-check.json', JSON.stringify(results, null, 2));

try { sock.close(); } catch {}
child.kill();
await sleep(1200);
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); break; } catch { await sleep(400); }
}
process.exit(failed.length ? 1 : 0);
