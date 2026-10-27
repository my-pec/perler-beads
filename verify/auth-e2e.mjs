/**
 * 端到端验证：真实页面（手机视口 390×844）里的登录 / 注册 / 退出 全流程。
 *
 * 用法：BASE=https://pindou.showai.online node verify/auth-e2e.mjs
 *
 * 断言（C1–C7）：
 *   C1 顶栏能看到「登录 / 注册」入口
 *   C2 点开后弹层里能切到「注册」标签
 *   C3 注册能成功（后端返回 token，页面切到已登录态）
 *   C4 已登录态显示账号菜单（邮箱 + 权益徽章）
 *   C5 退出登录后回到未登录态
 *   C6 用刚注册的账号能再登录回来
 *   C7 全程控制台无 error
 *
 * 注意：会在 D1 里留下一条真实用户记录，跑完请用
 *   npx wrangler@4 d1 execute perler --remote --command "DELETE FROM users WHERE email='...'"
 * 清掉（EMAIL 环境变量可指定）。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/auth';
const PORT = Number(process.env.CDP_PORT || 9391);
const EMAIL = process.env.EMAIL || `auth-e2e-${Date.now()}@example.com`;
const PASSWORD = 'AuthE2E123456';
const NICK = '端到端探针';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-e2e-'));
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=390,844', 'about:blank',
];
if (proxyAlive) {
  chromeArgs.unshift('--proxy-bypass-list=127.0.0.1;localhost');
  chromeArgs.unshift('--proxy-server=http://127.0.0.1:59656');
}
const child = spawn(CHROME, chromeArgs, { stdio: 'ignore' });
process.on('SIGINT', () => { try { child.kill(); } catch {} process.exit(130); });

let wsUrl;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(250);
}
if (!wsUrl) { console.error('连不上 Chrome'); child.kill(); process.exit(1); }

const sock = new WebSocket(wsUrl);
let id = 0;
const pend = new Map();
const consoleErrors = [];
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  }
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
});
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++id; pend.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || ''));
  return r.result?.result?.value;
};
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
};
const waitFor = async (expr, timeout = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};
/** 只找「可见」的按钮：手机 DOM 里桌面卡片是 display:none，按文案点会命中隐藏的那个 */
const clickVisibleButton = (text) => ev(`(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0 && x.textContent.trim() === ${JSON.stringify(text)};
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);
/** React 受控 input：用原生 setter 改 value 再 dispatch input 才生效 */
const setInput = (placeholder, value) => ev(`(() => {
  const inputs = [...document.querySelectorAll('input')];
  const el = inputs.find((x) => x.placeholder && x.placeholder.includes(${JSON.stringify(placeholder)}));
  if (!el) return 'no-input';
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'set';
})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(3500);

console.log(`测试账号：${EMAIL}`);
console.log(`目标站点：${BASE}\n`);

const results = {};

// C1 登录入口
results.c1 = await ev(`(() => {
  const btns = [...document.querySelectorAll('button')];
  const b = btns.find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
  });
  if (!b) return { found: false, buttons: btns.filter(x => x.getBoundingClientRect().height > 0).map(x => x.textContent.trim().slice(0, 12)) };
  return { found: true, text: b.textContent.trim() };
})()`);
await shot(path.join(OUTDIR, '01-entry.png'));

// 打开面板
await clickVisibleButton('登录 / 注册');
await sleep(900);
await shot(path.join(OUTDIR, '02-panel-login.png'));

// C2 切到「注册」
results.c2 = await clickVisibleButton('注册');
await sleep(600);

// C3 填表 + 提交注册
await setInput('昵称', NICK);
await setInput('邮箱', EMAIL);
await setInput('密码', PASSWORD);
await sleep(300);
await shot(path.join(OUTDIR, '03-register-filled.png'));

await clickVisibleButton('注册并登录');
results.c3 = await waitFor(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && (x.getAttribute('aria-label') === '账号菜单' || /免费版|专业版|永久版/.test(x.textContent));
  });
  return !!b;
})()`, 20000);
await sleep(800);
await shot(path.join(OUTDIR, '04-logged-in.png'));

// C4 已登录态
results.c4 = await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单');
  return b ? { text: b.textContent.trim(), hasPlan: /免费版|专业版|永久版/.test(b.textContent) } : { found: false };
})()`);

// C5 退出登录
await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单');
  if (b) b.click();
  return !!b;
})()`);
await sleep(700);
results.c5 = await clickVisibleButton('退出登录');
// 退出要等后端 /api/auth/logout 往返（实测 0.8~1.9s），固定 sleep 会误判 → 用条件等待
results.c5state = await waitFor(`!!([...document.querySelectorAll('button')].find((x) => {
  const r = x.getBoundingClientRect();
  return r.height > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
}))`, 20000);
await sleep(400);
await shot(path.join(OUTDIR, '05-after-logout.png'));

// C6 再登录回来
await clickVisibleButton('登录 / 注册');
await sleep(800);
// 面板的「登录/注册」标签是组件内部 state，关闭再打开不会重置 → 这里显式切回「登录」
await clickVisibleButton('登录');
await sleep(500);
await setInput('邮箱', EMAIL);
await setInput('密码', PASSWORD);
await sleep(300);
// 注意：弹层里 tab 的文案也是「登录」，必须用 type=submit 精确选提交按钮
results.c6click = await ev(`(() => {
  const b = [...document.querySelectorAll('button[type=submit]')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0;
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);
results.c6 = await waitFor(`!!([...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单'))`, 20000);
await sleep(600);
await shot(path.join(OUTDIR, '6-relogin.png'));

// C7 console error
results.c7 = consoleErrors.slice();

// ── 断言 ──
let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

console.log('══ 断言 ══');
ok('C1', '顶栏可见「登录 / 注册」入口', results.c1?.found === true,
  results.c1?.found ? results.c1.text : '可见按钮: ' + (results.c1?.buttons || []).join('/'));
ok('C2', '弹层能切到「注册」标签', results.c2 === 'clicked', results.c2);
ok('C3', '注册成功并切到已登录态', results.c3 === true, String(results.c3));
ok('C4', '已登录显示账号菜单 + 权益徽章', results.c4?.found !== false && results.c4?.hasPlan === true,
  results.c4?.text || '');
ok('C5', '退出登录后回到未登录态', results.c5 === 'clicked' && results.c5state === true,
  `点击=${results.c5} 未登录态=${results.c5state}`);
ok('C6', '用同一账号能再登录回来', results.c6 === true, String(results.c6));
ok('C7', '全程控制台无 error', consoleErrors.length === 0,
  consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
console.log(`\n清理：npx wrangler@4 d1 execute perler --remote --command "DELETE FROM users WHERE email='${EMAIL}'"`);

child.kill();
process.exit(fail ? 1 : 0);
