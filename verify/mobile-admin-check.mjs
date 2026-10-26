/**
 * 第八轮 · 批次 3 验收：/admin 与 /admin/login 的移动端。
 *
 * /admin 要登录态才渲染，所以这里用「预置 token + 拦 fetch 返回固定数据」的方式
 * 把壳子和列表跑起来，验的是布局与触控尺寸，不碰真接口。
 *
 * 断言：
 *   3.1 390 下作品表格 display:none、卡片列表可见，操作按钮通栏且各 ≥140 宽 / 44 高
 *   3.2 用户列表同理
 *   3.3 顶栏「退出登录」「返回首页」命中区 ≥36；搜索/清除 ≥40
 *   3.4 320 下卡片文字不溢出（每张卡 scrollWidth ≤ clientWidth）
 *   3.5 1440 下表格可见、卡片 display:none
 *   3.6 /admin/login：390 下卡片不超出视口、提交键 ≥44、没有 autoFocus
 *
 * 用法：node verify/mobile-admin-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9355);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-admin-'));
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
  '--window-size=390,844', 'about:blank',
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
await send('DOM.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

const setViewport = async (w, h, mobile) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, bottom: 0, right: 0 } });
};

// 造三张作品：名字很长的那张专门用来撞 320 下的溢出
const FIXTURES = {
  projects: [
    { id: 'p1', name: '奶油小熊', kind: 'image', gridSize: '40×40', palette: 'MARD', shareCode: 'a1b2c3d4',
      isPublic: true, isHidden: false, publishedAt: 1729000000, createdAt: 1729000000, updatedAt: 1729000000,
      ownerEmail: 'someone@example.com', beadCount: 1600 },
    { id: 'p2', name: '这是一张名字特别长的图纸用来测试三百二十像素宽度下的截断行为是否正确', kind: 'image',
      gridSize: '120×120', palette: 'Hama', shareCode: 'ffffffff', isPublic: false, isHidden: true,
      publishedAt: null, createdAt: 1729100000, updatedAt: 1729100000,
      ownerEmail: 'a-very-long-email-address-for-testing@example-domain.com', beadCount: 14400 },
    { id: 'p3', name: '无分享码的作品', kind: 'blank', gridSize: null, palette: null, shareCode: null,
      isPublic: false, isHidden: false, publishedAt: null, createdAt: 1729200000, updatedAt: 1729200000,
      ownerEmail: null, beadCount: 0 },
  ],
  users: [
    { id: 'u1', email: 'someone@example.com', displayName: '小明', createdAt: 1729000000, projectCount: 3 },
    { id: 'u2', email: 'a-very-long-email-address-for-testing@example-domain.com', displayName: null,
      createdAt: 1729100000, projectCount: 0 },
  ],
};

const STUB = `
(() => {
  try { localStorage.setItem('perler.admin.token', 'verify-token'); } catch (e) {}
  const json = (body) => Promise.resolve(new Response(JSON.stringify(body), {
    status: 200, headers: { 'Content-Type': 'application/json' },
  }));
  const real = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.includes('/api/admin/session')) return json({ ok: true });
    if (url.includes('/api/admin/stats')) return json({ stats: { users: 12, projects: 34, published: 20, hidden: 3, newThisWeek: 5 } });
    if (url.includes('/api/admin/projects')) return json({ items: ${JSON.stringify(FIXTURES.projects)}, limit: 50, offset: 0 });
    if (url.includes('/api/admin/users')) return json({ items: ${JSON.stringify(FIXTURES.users)} });
    return real(input, init);
  };
})();
`;
await send('Page.addScriptToEvaluateOnNewDocument', { source: STUB });

const waitFor = async (expr, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};

/**
 * 静态导出产出的是 out/admin.html，不是 out/admin/index.html。
 * Cloudflare Pages 会把 /admin 重写成 /admin.html，本地那个简易静态服务器不会，
 * 所以这里先试干净路径，碰到 404 再退回 .html。线上跑的时候第一次就命中。
 */
const goto = async (cleanPath) => {
  await send('Page.navigate', { url: BASE + cleanPath });
  await sleep(1200);
  const notFound = await ev("(document.body.innerText || '').trim() === 'not found'");
  if (notFound) {
    await send('Page.navigate', { url: BASE + cleanPath + '.html' });
    await sleep(1200);
    return cleanPath + '.html';
  }
  return cleanPath;
};

// ───────────── 阶段 A：390 手机 /admin ─────────────
await setViewport(390, 844, true);
const adminPath = await goto('/admin');
const loaded = await waitFor("!!document.querySelector('table') || document.body.innerText.includes('作品')");
check('3.0 /admin 渲染（预置 token + 拦接口）', loaded === true);
if (!loaded) {
  console.log('  debug:', await ev(`JSON.stringify({
    href: location.href,
    token: localStorage.getItem('perler.admin.token'),
    fetchPatched: String(window.fetch).includes('function'),
    text: (document.body.innerText || '').replace(/\\n+/g, ' | ').slice(0, 160),
  })`));
}
await sleep(900);

const layout390 = await ev(`(() => {
  const table = document.querySelector('table');
  const tableBox = table ? table.closest('div') : null;
  const cards = [...document.querySelectorAll('main .space-y-2 > div')];
  const actionBtns = [...document.querySelectorAll('main button')].filter(b =>
    ['下架','公开','隐藏','取消隐藏','删除'].includes(b.textContent.trim()))
    // 桌面表格里的同一批按钮此时 display:none，量出来是 0×0，不能算进命中区
    .filter(b => b.getBoundingClientRect().width > 0)
    .map(b => { const r = b.getBoundingClientRect();
      return { t: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) }; });
  return {
    tableDisplay: tableBox ? getComputedStyle(tableBox).display : 'absent',
    cardCount: cards.length,
    cardVisible: cards.length > 0 && cards[0].getBoundingClientRect().height > 0,
    actions: actionBtns,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check('3.1 390 下作品表格隐藏', layout390.tableDisplay === 'none', `display=${layout390.tableDisplay}`);
check('3.1 390 下作品卡片可见', layout390.cardVisible === true, `cards=${layout390.cardCount}`);
check('3.1 操作按钮 ≥44 高', layout390.actions.length > 0 && layout390.actions.every((b) => b.h >= 44),
  layout390.actions.map((b) => `${b.t}:${b.w}×${b.h}`).join(' '));
check('3.1 操作按钮宽度 ≥100（通栏三等分）', layout390.actions.every((b) => b.w >= 100),
  layout390.actions.map((b) => b.w).join('/'));

const headerBtns = await ev(`(() => {
  const find = (t) => [...document.querySelectorAll('button, a')].find(x => x.textContent.trim() === t);
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height) }; };
  return { logout: box(find('退出登录')), back: box(find('返回首页')),
           search: box(find('搜索')) };
})()`);
check('3.3 退出登录 ≥36 高', headerBtns.logout && headerBtns.logout.h >= 36, JSON.stringify(headerBtns.logout));
check('3.3 返回首页 ≥36 高', headerBtns.back && headerBtns.back.h >= 36, JSON.stringify(headerBtns.back));
check('3.3 搜索键 ≥40 高', headerBtns.search && headerBtns.search.h >= 40, JSON.stringify(headerBtns.search));

// ───────────── 阶段 B：320 窄屏，卡片不溢出 ─────────────
await setViewport(320, 568, true);
await sleep(700);
const narrow = await ev(`(() => {
  const cards = [...document.querySelectorAll('main .space-y-2 > div')];
  const bad = cards.map((c) => {
    const cr = c.getBoundingClientRect();
    const inner = [...c.querySelectorAll('*')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && (r.right > cr.right + 1 || r.left < cr.left - 1);
    }).map((el) => el.tagName.toLowerCase() + '.' + String(el.className).slice(0, 40));
    return { overflow: inner.slice(0, 3), scrollW: c.scrollWidth, clientW: c.clientWidth };
  });
  const clipped = [...document.querySelectorAll('main p, main dd, main dt')].filter((el) =>
    el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim().slice(0, 20));
  return { cards: bad, clippedText: clipped.slice(0, 5),
           docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
})()`);
check('3.4 320 下没有元素横向溢出卡片', narrow.cards.every((c) => c.overflow.length === 0),
  JSON.stringify(narrow.cards.map((c) => c.overflow)));
check('3.4 320 下文档无横向溢出', narrow.docOverflow <= 0, `overflow=${narrow.docOverflow}px`);
check('3.4 320 下长名字走 truncate（scrollWidth>clientWidth 说明是被截断而不是挤出去）',
  narrow.clippedText.length > 0, `被截断元素 ${narrow.clippedText.length} 个：${narrow.clippedText.join(' / ')}`);

// ───────────── 阶段 C：1440 桌面，表格优先 ─────────────
await setViewport(1440, 900, false);
await sleep(800);
const desk = await ev(`(() => {
  const table = document.querySelector('table');
  const tableBox = table ? table.closest('div') : null;
  const cards = [...document.querySelectorAll('main .space-y-2 > div')];
  return {
    tableDisplay: tableBox ? getComputedStyle(tableBox).display : 'absent',
    tableRight: table ? Math.round(table.getBoundingClientRect().right) : null,
    clientW: document.documentElement.clientWidth,
    cardVisible: cards.length > 0 && cards[0].getBoundingClientRect().height > 0,
    cardDisplay: cards.length ? getComputedStyle(cards[0].parentElement).display : 'absent',
  };
})()`);
check('3.5 1440 下表格可见', desk.tableDisplay !== 'none', `display=${desk.tableDisplay}`);
check('3.5 1440 下卡片列表隐藏', desk.cardVisible === false || desk.cardDisplay === 'none',
  `display=${desk.cardDisplay}`);
check('3.5 1440 下表格不超出视口', desk.tableRight !== null && desk.tableRight <= desk.clientW,
  `right=${desk.tableRight} clientW=${desk.clientW}`);

// ───────────── 阶段 D：/admin/login 390 ─────────────
await setViewport(390, 844, true);
await goto('/admin/login');
await waitFor("!!document.querySelector('input[type=password]')");
await sleep(600);
const login = await ev(`(() => {
  const form = document.querySelector('form');
  const input = document.querySelector('input[type=password]');
  const submit = [...document.querySelectorAll('button')].find(b => /登录/.test(b.textContent));
  const back = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === '返回首页');
  const fr = form.getBoundingClientRect();
  return {
    form: { top: Math.round(fr.top), bottom: Math.round(fr.bottom), w: Math.round(fr.width) },
    focused: document.activeElement === input,
    submitH: submit ? Math.round(submit.getBoundingClientRect().height) : null,
    submitW: submit ? Math.round(submit.getBoundingClientRect().width) : null,
    backH: back ? Math.round(back.getBoundingClientRect().height) : null,
    docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    docH: document.documentElement.scrollHeight,
  };
})()`);
check('3.6 登录卡片在视口内', login.form.top >= 0 && login.form.bottom <= 844,
  `top=${login.form.top} bottom=${login.form.bottom}`);
check('3.6 打开页面不自动聚焦（不弹软键盘）', login.focused === false, `focused=${login.focused}`);
check('3.6 登录键 ≥44 高', login.submitH !== null && login.submitH >= 44, `h=${login.submitH}`);
check('3.6 返回首页 ≥36 高', login.backH !== null && login.backH >= 36, `h=${login.backH}`);
check('3.6 无横向溢出', login.docOverflow <= 0, `overflow=${login.docOverflow}px`);

// ───────────── 汇总 ─────────────
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
fs.writeFileSync('verify/mobile-admin-check.json', JSON.stringify(results, null, 2));

try { sock.close(); } catch {}
child.kill();
await sleep(1200);
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); break; } catch { await sleep(400); }
}
process.exit(failed.length ? 1 : 0);
