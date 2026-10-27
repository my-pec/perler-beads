/**
 * 端到端验证：已登录状态下的账号管理（手机视口 390×844）。
 *
 * 用法：BASE=https://pindou.showai.online node verify/auth-manage-e2e.mjs
 *
 * 断言（M1–M8）：
 *   M1 面板关闭再打开时回到「登录」标签（tab 不残留上次的「注册」）
 *   M2 账号菜单里有 修改密码 / 隐私政策 / 退出登录 / 注销账号
 *   M3 修改密码成功并给出提示
 *   M4 改密真实生效：旧密码登录失败、新密码登录成功
 *   M5 注销账号成功并回到未登录态
 *   M6 注销后该邮箱无法再登录（数据真删了）
 *   M7 /privacy 可访问且写明注销途径
 *   M8 全程控制台无 error
 *
 * 脚本自带收尾：账号在 M5 已被注销，不会在 D1 里留测试数据。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/auth';
const PORT = Number(process.env.CDP_PORT || 9393);
const EMAIL = process.env.EMAIL || `auth-mgmt-${Date.now()}@example.com`;
const OLD_PW = 'ManageOld123456';
const NEW_PW = 'ManageNew654321';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'auth-mgmt-'));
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
/** 只找可见且文案完全一致的按钮 */
const clickVisible = (text) => ev(`(() => {
  const b = [...document.querySelectorAll('button,a')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0 && x.textContent.trim() === ${JSON.stringify(text)};
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);
const clickSubmit = () => ev(`(() => {
  const b = [...document.querySelectorAll('button[type=submit]')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0;
  });
  if (!b) return 'not-found';
  b.click();
  return b.textContent.trim();
})()`);
/** React 受控 input：必须用原生 setter */
const setInput = (placeholder, value) => ev(`(() => {
  const el = [...document.querySelectorAll('input')].find((x) =>
    x.placeholder && x.placeholder.includes(${JSON.stringify(placeholder)})
  );
  if (!el) return 'no-input';
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'set';
})()`);
const loginEntryVisible = () => ev(`!!([...document.querySelectorAll('button')].find((x) => {
  const r = x.getBoundingClientRect();
  return r.height > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
}))`);
void loginEntryVisible; // 保留给手工调试用

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(3500);

console.log(`测试账号：${EMAIL}`);
console.log(`目标站点：${BASE}\n`);

const R = {};

// ── 注册一个新账号 ──
await clickVisible('登录 / 注册');
await sleep(800);
await clickVisible('注册');
await sleep(500);
await setInput('邮箱', EMAIL);
await setInput('密码', OLD_PW);
await sleep(300);
await clickSubmit();
R.registered = await waitFor(`!!([...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单'))`, 20000);
await sleep(600);

// ── M1 退出登录 → 重开面板应停在「登录」标签 ──
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='账号菜单'); if(b) b.click(); return !!b; })()`);
await sleep(600);
await clickVisible('退出登录');
R.loggedOut = await waitFor(`(() => { const b=[...document.querySelectorAll('button')].find((x) => {
  const r = x.getBoundingClientRect();
  return r.height > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
}); return !!b; })()`, 20000);
await sleep(500);

await clickVisible('登录 / 注册');
await sleep(900);
// tab 是否停在「登录」：读两个 tab 的样式/aria，看「登录」是否高亮
R.m1 = await ev(`(() => {
  const tabs = [...document.querySelectorAll('button')].filter((x) => {
    const r = x.getBoundingClientRect();
    const t = x.textContent.trim();
    return r.height > 0 && (t === '登录' || t === '注册');
  });
  // 高亮的那个带 bg-white / font-medium；把可见 tab 及其 class 一并回传便于判断
  return tabs.map((t) => ({ text: t.textContent.trim(), active: /bg-white|font-medium/.test(t.className) }));
})()`);
await shot(path.join(OUTDIR, 'm1-reopen-login-tab.png'));

// ── 登录回去 ──
await setInput('邮箱', EMAIL);
await setInput('密码', OLD_PW);
await sleep(300);
await clickSubmit();
R.relogin = await waitFor(`!!([...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单'))`, 20000);
await sleep(600);

// ── M2 账号菜单的四个入口 ──
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='账号菜单'); if(b) b.click(); return !!b; })()`);
await sleep(700);
R.m2 = await ev(`(() => {
  const items = [...document.querySelectorAll('button,a')].filter((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0;
  }).map((x) => x.textContent.trim());
  const need = ['修改密码', '隐私政策', '退出登录', '注销账号'];
  return { found: need.filter((n) => items.includes(n)), missing: need.filter((n) => !items.includes(n)) };
})()`);
await shot(path.join(OUTDIR, 'm2-account-menu.png'));

// ── M3 修改密码 ──
await clickVisible('修改密码');
await sleep(700);
await setInput('当前密码', OLD_PW);
await setInput('新密码', NEW_PW);
await setInput('再输一次', NEW_PW);
await sleep(300);
await shot(path.join(OUTDIR, 'm3-password-form.png'));
R.m3click = await clickSubmit();
R.m3 = await waitFor(`document.body.innerText.includes('密码已更新')`, 20000);
await sleep(400);
await shot(path.join(OUTDIR, 'm3-password-done.png'));

// ── M4 改密生效：退出后用旧密码登录应失败，新密码成功 ──
// 先退出（此时菜单可能已回到 menu 视图）
const backToMenu = await clickVisible('退出登录');
if (backToMenu !== 'clicked') {
  // 若提示条还挡着，等一会儿再点
  await sleep(800);
  await clickVisible('退出登录');
}
R.loggedOut2 = await waitFor(`(() => { const b=[...document.querySelectorAll('button')].find((x) => {
  const r = x.getBoundingClientRect();
  return r.height > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
}); return !!b; })()`, 20000);
await sleep(500);

await clickVisible('登录 / 注册');
await sleep(800);
await clickVisible('登录');
await sleep(400);
await setInput('邮箱', EMAIL);
await setInput('密码', OLD_PW);
await sleep(300);
await clickSubmit();
R.oldPwFails = await waitFor(`/邮箱或密码不正确/.test(document.body.innerText)`, 15000);
await sleep(400);
await shot(path.join(OUTDIR, 'm4-old-password-rejected.png'));

// 旧密码失败后表单还在，改填新密码
await setInput('密码', NEW_PW);
await sleep(300);
await clickSubmit();
R.newPwWorks = await waitFor(`!!([...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === '账号菜单'))`, 20000);
await sleep(600);

// ── M5 注销账号 ──
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='账号菜单'); if(b) b.click(); return !!b; })()`);
await sleep(700);
await clickVisible('注销账号');
await sleep(700);
await setInput('输入当前密码', NEW_PW);
await sleep(300);
await shot(path.join(OUTDIR, 'm5-delete-form.png'));
R.m5click = await clickSubmit();
R.m5 = await waitFor(`(() => { const b=[...document.querySelectorAll('button')].find((x) => {
  const r = x.getBoundingClientRect();
  return r.height > 0 && /登录\\s*\\/\\s*注册/.test(x.textContent);
}); return !!b; })()`, 20000);
await sleep(500);
await shot(path.join(OUTDIR, 'm5-after-delete.png'));

// ── M6 注销后该邮箱不能再登录 ──
R.m6 = await ev(`(async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ${JSON.stringify(EMAIL)}, password: ${JSON.stringify(NEW_PW)} }),
  });
  return { status: res.status, body: await res.text() };
})()`);

// ── M7 隐私政策页 ──
await send('Page.navigate', { url: BASE + '/privacy' });
await sleep(2500);
R.m7 = await ev(`(() => {
  const t = document.body.innerText;
  return {
    hasTitle: t.includes('隐私政策'),
    hasDeletion: t.includes('注销账号') && t.includes('不可撤销'),
    hasContact: /@/.test(t),
    hasPbkdf2: t.includes('PBKDF2'),
    length: t.length,
  };
})()`);
await shot(path.join(OUTDIR, 'm7-privacy-page.png'));

R.consoleErrors = consoleErrors.slice();

// ── 断言 ──
let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

console.log('══ 断言 ══');
const tabs = Array.isArray(R.m1) ? R.m1 : [];
const loginTab = tabs.find((t) => t.text === '登录');
const regTab = tabs.find((t) => t.text === '注册');
ok('M1', '面板重开后停在「登录」标签（不残留注册）',
  !!loginTab?.active && !regTab?.active,
  tabs.map((t) => `${t.text}:${t.active ? '高亮' : '暗'}`).join(' '));
ok('M2', '账号菜单含 修改密码/隐私政策/退出登录/注销账号',
  (R.m2?.missing || ['全部缺失']).length === 0,
  R.m2?.missing?.length ? '缺: ' + R.m2.missing.join(',') : R.m2?.found?.join(' '));
ok('M3', '修改密码成功并提示', R.m3 === true, String(R.m3click));
ok('M4', '改密真实生效（旧密码被拒 + 新密码可用）',
  R.oldPwFails === true && R.newPwWorks === true,
  `旧密码被拒=${R.oldPwFails} 新密码可用=${R.newPwWorks}`);
ok('M5', '注销账号成功并回到未登录态', R.m5 === true, String(R.m5click));
ok('M6', '注销后该邮箱无法登录（数据真删）', R.m6?.status === 401,
  `status=${R.m6?.status}`);
ok('M7', '/privacy 可访问且写明注销途径与联系方式',
  R.m7?.hasTitle && R.m7?.hasDeletion && R.m7?.hasContact && R.m7?.hasPbkdf2,
  `标题=${R.m7?.hasTitle} 注销=${R.m7?.hasDeletion} 联系方式=${R.m7?.hasContact} 哈希说明=${R.m7?.hasPbkdf2}`);
ok('M8', '全程控制台无 error', consoleErrors.length === 0,
  consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
console.log('（账号已在 M5 注销，无需清理）');

child.kill();
process.exit(fail ? 1 : 0);
