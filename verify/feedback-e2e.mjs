/**
 * 端到端验证：反馈功能（手机视口 390×844）。
 *
 * 用法：BASE=https://pindou.showai.online node verify/feedback-e2e.mjs
 *
 * 断言（F1–F7）：
 *   F1 首页有「反馈与建议」卡片与「写一条反馈」按钮
 *   F2 弹窗文案写明「不需要登录」「只有管理员能看到」，且没有任何公开列表
 *   F3 内容不足 5 字时提交按钮是禁用的
 *   F4 游客（未登录）能提交成功，显示「已收到你的反馈」
 *   F5 没留邮箱时明确告知「没法回复你」
 *   F6 手机「关于」抽屉里有反馈入口
 *   F7 全程控制台无 error
 *
 * 会真的往 D1 写一条反馈，测完请清理：
 *   npx wrangler@4 d1 execute perler --remote --command "DELETE FROM feedback WHERE content LIKE '%FEEDBACK_E2E%'"
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/feedback';
const PORT = Number(process.env.CDP_PORT || 9395);
const MARK = 'FEEDBACK_E2E';
const CONTENT = `这是自动化验收提交的反馈 ${Date.now()}，用于确认游客也能反馈。`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-e2e-'));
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
const waitFor = async (expr, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};
const clickVisible = (text) => ev(`(() => {
  const b = [...document.querySelectorAll('button,a')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0 && x.textContent.trim() === ${JSON.stringify(text)};
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(3500);

console.log(`目标站点：${BASE}\n`);
const R = {};

// ── F1 首页反馈卡片 ──
R.f1 = await ev(`(() => {
  const t = document.body.innerText;
  return {
    hasCard: t.includes('反馈与建议'),
    hasButton: !!([...document.querySelectorAll('button')].find((x) => {
      const r = x.getBoundingClientRect();
      return r.height > 0 && x.textContent.trim() === '写一条反馈';
    })),
  };
})()`);
await shot(path.join(OUTDIR, 'f1-home.png'));

// 「更多信息」在手机端是折叠的，先展开
await ev(`(() => {
  const d = [...document.querySelectorAll('details')].find((x) => /更多信息/.test(x.textContent));
  if (d) { d.open = true; return 'opened'; }
  return 'not-found';
})()`);
await sleep(500);

// 点开反馈弹窗
R.openResult = await clickVisible('写一条反馈');
await sleep(900);
await shot(path.join(OUTDIR, 'f2-modal.png'));

// ── F2 文案：不登录 + 只有管理员能看 + 没有公开列表 ──
R.f2 = await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const t = d ? d.innerText : document.body.innerText;
  return {
    dialogOpen: !!d,
    noLoginNeeded: t.includes('不需要登录'),
    adminOnly: t.includes('只有管理员能看到'),
    notPublic: t.includes('不会公开'),
    // 弹窗里不应该出现「最近反馈」「查看全部反馈」这类公开列表文案
    looksLikePublicBoard: /最新留言|全部反馈|留言列表|回复于/.test(t),
  };
})()`);

// ── F3 内容太短时按钮禁用 ──
R.f3 = await ev(`(() => {
  const btns = [...document.querySelectorAll('button[type=submit]')].filter((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0;
  });
  const submit = btns[btns.length - 1];
  if (!submit) return { found: false };
  return { found: true, disabledWhenEmpty: submit.disabled };
})()`);

// 填入正文
await ev(`(() => {
  const el = document.getElementById('fb-content');
  if (!el) return 'no-textarea';
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(CONTENT)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'set';
})()`);
await sleep(500);
R.f3after = await ev(`(() => {
  const btns = [...document.querySelectorAll('button[type=submit]')].filter((x) => x.getBoundingClientRect().height > 0);
  const submit = btns[btns.length - 1];
  return submit ? { disabled: submit.disabled, text: submit.textContent.trim() } : null;
})()`);
await shot(path.join(OUTDIR, 'f3-filled.png'));

// ── F4 提交（不填邮箱，游客身份）──
await ev(`(() => {
  const btns = [...document.querySelectorAll('button[type=submit]')].filter((x) => x.getBoundingClientRect().height > 0);
  const submit = btns[btns.length - 1];
  if (submit) submit.click();
  return !!submit;
})()`);
R.f4 = await waitFor(`document.body.innerText.includes('已收到你的反馈')`, 20000);
await sleep(600);
await shot(path.join(OUTDIR, 'f4-success.png'));

// ── F5 没留邮箱时的提醒 ──
R.f5 = await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const t = d ? d.innerText : '';
  return {
    mentionsNoReply: t.includes('没法回复你'),
    mentionsAdminOnly: t.includes('只有管理员能看到'),
  };
})()`);

// 关闭弹窗
await clickVisible('知道了');
await sleep(600);

// ── F6 另外两处入口 ──
// 6a：首页 footer 的「反馈与建议」（手机端无作品时 footer 可见）
R.f6a = await clickVisible('反馈与建议');
await sleep(900);
R.f6aOpened = await ev(`!!document.querySelector('[aria-label="反馈与建议"]')`);
await shot(path.join(OUTDIR, 'f6a-footer-entry.png'));
// 关掉
await ev(`(() => { const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='关闭'); if(b){b.click();return 'closed'} return 'none'; })()`);
await sleep(500);

// 6b：进工作台 → 底栏「关于」抽屉（手机端唯一的帮助入口）
const photoB64 = fs.readFileSync(
  process.env.PHOTO || 'C:/Users/tmy/AppData/Local/Temp/workbuddy-update-x64/photo_1025.jpg'
).toString('base64');
await ev(`(async () => {
  const input = document.querySelector('input[type=file]');
  if (!input) return 'no-file-input';
  const res = await fetch('data:image/jpeg;base64,${photoB64}');
  const blob = await res.blob();
  const file = new File([blob], 'test.jpg', { type: 'image/jpeg' });
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'uploaded';
})()`);
R.enteredWorkbench = await waitFor(
  "document.querySelectorAll('#color-card ul li button').length > 0",
  30000
);
await sleep(1500);

R.f6bClick = await ev(`(() => {
  const b = [...document.querySelectorAll('nav button')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && x.textContent.trim() === '关于';
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);
await sleep(1000);
R.f6panel = await ev(`(() => {
  const t = document.body.innerText;
  return {
    hasFeedbackLink: t.includes('反馈给管理员'),
    hasPrivacyLink: t.includes('完整隐私政策'),
  };
})()`);
await shot(path.join(OUTDIR, 'f6b-about-drawer.png'));

R.consoleErrors = consoleErrors.slice();

// ── 断言 ──
let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

console.log('══ 断言 ══');
ok('F1', '首页有「反馈与建议」卡片与入口按钮', R.f1?.hasCard && R.f1?.hasButton,
  `卡片=${R.f1?.hasCard} 按钮=${R.f1?.hasButton}`);
ok('F2', '弹窗写明「不需要登录 / 只有管理员能看到 / 不会公开」',
  R.f2?.dialogOpen && R.f2?.noLoginNeeded && R.f2?.adminOnly && R.f2?.notPublic,
  `弹窗=${R.f2?.dialogOpen} 免登录=${R.f2?.noLoginNeeded} 仅管理员=${R.f2?.adminOnly} 不公开=${R.f2?.notPublic}`);
ok('F2b', '弹窗里没有公开留言列表的痕迹', R.f2?.looksLikePublicBoard === false,
  `像公开留言板=${R.f2?.looksLikePublicBoard}`);
ok('F3', '内容不足 5 字时提交按钮禁用', R.f3?.disabledWhenEmpty === true,
  `空内容 disabled=${R.f3?.disabledWhenEmpty}`);
ok('F3b', '填够字数后按钮可用', R.f3after?.disabled === false, `disabled=${R.f3after?.disabled}`);
ok('F4', '游客（未登录）提交成功', R.f4 === true, String(R.openResult));
ok('F5', '没留邮箱时明确告知无法回复', R.f5?.mentionsNoReply === true && R.f5?.mentionsAdminOnly === true,
  `无法回复提示=${R.f5?.mentionsNoReply}`);
ok('F6a', '首页 footer 的「反馈与建议」能打开弹窗',
  R.f6a === 'clicked' && R.f6aOpened === true, `${R.f6a} / 弹窗=${R.f6aOpened}`);
ok('F6b', '工作台「关于」抽屉里有反馈入口',
  R.enteredWorkbench === true && R.f6panel?.hasFeedbackLink === true,
  `进工作台=${R.enteredWorkbench} 反馈链接=${R.f6panel?.hasFeedbackLink} 隐私链接=${R.f6panel?.hasPrivacyLink}`);
ok('F7', '全程控制台无 error', consoleErrors.length === 0,
  consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
console.log(`\n清理：npx wrangler@4 d1 execute perler --remote --command "DELETE FROM feedback WHERE content LIKE '%${MARK}%'"`);

child.kill();
process.exit(fail ? 1 : 0);
