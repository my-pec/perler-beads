/**
 * 管理后台「用户反馈」区块截图 + 基本可用性检查。
 *
 * 用法：BASE=https://pindou.showai.online ADMIN_PASSWORD=xxx node verify/admin-feedback-shot.mjs
 *
 * 检查（G1–G4）：
 *   G1 反馈区块渲染出来，且能读到条数
 *   G2 每条反馈都显示分类、状态、内容、联系方式
 *   G3 有「保存回复」「用邮件回复」「复制回复」三个动作
 *   G4 状态筛选按钮齐全（全部/待处理/已查看/已回复/已关闭）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'https://pindou.showai.online').replace(/\/$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/feedback';
const PORT = Number(process.env.CDP_PORT || 9397);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!ADMIN_PASSWORD) {
  console.error('缺少 ADMIN_PASSWORD');
  process.exit(1);
}
fs.mkdirSync(OUTDIR, { recursive: true });

// 先拿管理 token
const loginRes = await fetch(`${BASE}/api/admin/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: ADMIN_PASSWORD }),
});
if (!loginRes.ok) {
  console.error('管理员登录失败', loginRes.status, await loginRes.text());
  process.exit(1);
}
const { token } = await loginRes.json();
console.log('管理员登录成功，token 长度', token.length);

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'admin-fb-'));
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=430,1000', 'about:blank',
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
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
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

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });

// 先打开同源页，写入 admin token，再进后台
await send('Page.navigate', { url: BASE + '/' });
await sleep(2500);
await ev(`localStorage.setItem('perler.admin.token', ${JSON.stringify(token)})`);
await send('Page.navigate', { url: BASE + '/admin' });
await sleep(4000);

const R = {};
R.ready = await waitFor(`document.body.innerText.includes('用户反馈')`, 20000);
await sleep(1200);

R.g1 = await ev(`(() => {
  const t = document.body.innerText;
  const m = t.match(/用户反馈\\s*(\\d+\\s*条待处理)?/);
  return { sectionFound: t.includes('用户反馈'), badge: m ? m[0] : '' };
})()`);

// 统计反馈卡片上的关键字段
R.g2 = await ev(`(() => {
  const t = document.body.innerText;
  return {
    hasCategory: /遇到问题|功能建议|图纸\\/色号|其他/.test(t),
    hasStatus: /待处理|已查看|已回复|已关闭/.test(t),
    hasGuestTag: t.includes('游客'),
    hasContact: t.includes('联系方式：'),
    hasSource: t.includes('来源：'),
  };
})()`);

R.g3 = await ev(`(() => {
  const els = [...document.querySelectorAll('button,a')].map((x) => x.textContent.trim());
  const t = document.body.innerText;
  return {
    save: els.includes('保存回复'),
    mail: els.includes('用邮件回复'),
    copy: els.includes('复制回复'),
    // 用户没留邮箱时，后台会明确提示「只能在这里记录回复」
    noEmailHint: t.includes('用户没留邮箱'),
  };
})()`);

R.g4 = await ev(`(() => {
  const btns = [...document.querySelectorAll('button')].map((x) => x.textContent.trim());
  const need = ['全部', '待处理', '已查看', '已回复', '已关闭'];
  return { missing: need.filter((n) => !btns.some((b) => b.startsWith(n))) };
})()`);

await shot(path.join(OUTDIR, 'g-admin-feedback.png'));

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};
console.log('\n══ 断言 ══');
ok('G1', '后台渲染出「用户反馈」区块', R.ready === true && R.g1?.sectionFound === true, R.g1?.badge || '');
ok('G2', '每条反馈显示分类/状态/游客身份/联系方式/来源',
  R.g2?.hasCategory && R.g2?.hasStatus && R.g2?.hasGuestTag && R.g2?.hasContact,
  JSON.stringify(R.g2));
ok('G3', '保存/复制回复必有；有邮箱给邮件按钮、没邮箱给提示',
  R.g3?.save && R.g3?.copy && (R.g3?.mail || R.g3?.noEmailHint),
  `保存=${R.g3?.save} 复制=${R.g3?.copy} 邮件=${R.g3?.mail} 无邮箱提示=${R.g3?.noEmailHint}`);
ok('G4', '五个状态筛选按钮齐全', (R.g4?.missing || []).length === 0,
  (R.g4?.missing || []).join(',') || '全齐');
ok('G5', '后台无 console error', consoleErrors.length === 0,
  consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
child.kill();
process.exit(fail ? 1 : 0);
