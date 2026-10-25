/**
 * 移动端对齐第二批 · 批次 2 实机验收。
 *
 * 覆盖「删除右下角浮动工具栏，三个动作归位」：
 *   1 浮动按钮列已消失
 *   2 工具卡三个按钮存在且够大（44px）
 *   3 三个按钮在视口内、不被调色盘抽屉盖住
 *   4 底栏「色板」是开关（aria-expanded 与抽屉 DOM 同步）
 *   5 抽屉不压底栏
 *   6 抽屉开着时底栏仍然点得动（1.3 抬层级的教训回归）
 *   7 桌面端入口没丢（底栏 lg:hidden，但工具卡按钮可用）
 *   8 无运行时异常 + 无横向溢出
 *
 * 用法：
 *   node verify/mobile-batch2-check.mjs
 *   DARK=1 node verify/mobile-batch2-check.mjs
 *   BASE=http://127.0.0.1:3111 node verify/mobile-batch2-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const PORT = Number(process.env.CDP_PORT || 9354);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMG || 'verify/sample-gradient.png';
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const SAFE_TOP = Number(process.env.SAFE_TOP || 34);
const SAFE_BOTTOM = Number(process.env.SAFE_BOTTOM || 34);
const DARK = process.env.DARK === '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

// Chrome 的临时 profile 用完要删：每个约 50MB，跑几十个验收脚本就把系统盘塞满了。
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-b2-'));
const child = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${USER_DATA_DIR}`,
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: 'ignore' });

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
const errors = [];
await new Promise((res, rej) => {
  sock.addEventListener('open', res);
  sock.addEventListener('error', rej);
});
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') {
    errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  }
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
const setViewport = async (w, h) =>
  send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: w < 900 });
await setViewport(W, H);
await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: SAFE_TOP, left: 0, bottom: SAFE_BOTTOM, right: 0 } });
await send('Emulation.setEmulatedMedia', {
  features: [{ name: 'prefers-color-scheme', value: DARK ? 'dark' : 'light' }],
});

const waitFor = async (expr, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};
const waitText = async (text, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(`document.body.innerText.includes(${JSON.stringify(text)})`)) return true;
    await sleep(250);
  }
  return false;
};
const clickText = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(
    text
  )});if(b){b.click();return true}return false})()`);

// 调色盘抽屉的识别：根节点是 fixed + z-[50]/z-[60]，里面装着色块按钮（title 形如 "A01 (#FFFFFF)"）
const FIND_PALETTE = `(() => {
  const el = [...document.querySelectorAll('div')].find(d => {
    const c = String(d.className);
    return c.includes('fixed') && (c.includes('z-[60]') || c.includes('z-[50]')) && d.querySelector('button[title*="(#"]');
  });
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) };
})()`;

await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
const doc = await send('DOM.getDocument', { depth: -1 });
const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
await send('DOM.setFileInputFiles', { files: [path.resolve(IMAGE)], nodeId: picked.nodeId });
await waitText('横轴切割数量');
await sleep(800);
await clickText('编辑');
await waitFor("!!document.getElementById('edit-tool-card')");
await sleep(900);

// 1 旧浮动栏消失
const legacy = await ev(`document.querySelectorAll('button[title="退出手动编辑模式"]').length`);
check('1 旧浮动按钮列已消失', legacy === 0, `button[title="退出手动编辑模式"] 命中 ${legacy} 个`);

// 2 工具卡三个按钮
const buttons = await ev(`(() => {
  const pick = (sel) => document.querySelector(sel);
  const p = pick('[aria-label="打开调色盘"]') || pick('[aria-label="关闭调色盘"]');
  const m = pick('[aria-label="打开放大镜"]') || pick('[aria-label="关闭放大镜"]');
  const e = pick('[aria-label="退出编辑模式"]');
  const info = (b) => b ? { w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height) } : null;
  return { palette: info(p), magnifier: info(m), exit: info(e),
    count: document.querySelectorAll('[aria-label="打开调色盘"],[aria-label="关闭调色盘"],[aria-label="打开放大镜"],[aria-label="关闭放大镜"],[aria-label="退出编辑模式"]').length };
})()`);
check('2 工具卡三个按钮都在', !!(buttons.palette && buttons.magnifier && buttons.exit), JSON.stringify(buttons));
check(
  '2 三个按钮高度 ≥44',
  buttons.palette?.h >= 44 && buttons.magnifier?.h >= 44 && buttons.exit?.h >= 44,
  `调色盘 ${buttons.palette?.h} / 放大镜 ${buttons.magnifier?.h} / 退出 ${buttons.exit?.h}`
);

// 3 不被抽屉盖住
await ev("document.getElementById('edit-tool-card').scrollIntoView({block:'start'})");
await sleep(700);
const cover = await ev(`(() => {
  const pal = ${FIND_PALETTE};
  const palTop = pal ? pal.top : Infinity;
  const pick = (sel) => document.querySelector(sel);
  const p = pick('[aria-label="打开调色盘"]') || pick('[aria-label="关闭调色盘"]');
  const m = pick('[aria-label="打开放大镜"]') || pick('[aria-label="关闭放大镜"]');
  const e = pick('[aria-label="退出编辑模式"]');
  const rect = (b) => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom) }; };
  return { palTop, pal, p: rect(p), m: rect(m), e: rect(e), vh: window.innerHeight };
})()`);
check(
  '3 三个按钮都在抽屉上方（不被盖住）',
  cover.p.bottom <= cover.palTop && cover.m.bottom <= cover.palTop && cover.e.bottom <= cover.palTop,
  `抽屉顶=${cover.palTop} 按钮底=${cover.p.bottom}/${cover.m.bottom}/${cover.e.bottom}`
);
check(
  '3 三个按钮在视口内且避开刘海',
  cover.p.top >= SAFE_TOP && cover.e.bottom <= cover.vh,
  `按钮顶=${cover.p.top}（安全区 ${SAFE_TOP}）底=${cover.e.bottom}（视口 ${cover.vh}）`
);

// 4 底栏「色板」是开关
const tabState = await ev(`(() => {
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  const tab = [...(dock ? dock.querySelectorAll('button') : [])].find(b => b.textContent.trim() === '色板');
  return { found: !!tab, expanded: tab ? tab.getAttribute('aria-expanded') : null };
})()`);
check('4 底栏「色板」tab 带 aria-expanded', tabState.found && tabState.expanded !== null, JSON.stringify(tabState));
const beforeClose = await ev(FIND_PALETTE);
await clickText('色板');
await sleep(700);
const afterClose = await ev(FIND_PALETTE);
const tabState2 = await ev(`(() => {
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  const tab = [...(dock ? dock.querySelectorAll('button') : [])].find(b => b.textContent.trim() === '色板');
  return tab ? tab.getAttribute('aria-expanded') : null;
})()`);
check('4 点一次「色板」→ 抽屉关闭', !!beforeClose && !afterClose, `关前=${beforeClose ? '有' : '无'} 关后=${afterClose ? '有' : '无'}`);
check('4 aria-expanded 跟着翻转', tabState.expanded !== tabState2, `${tabState.expanded} → ${tabState2}`);
await clickText('色板');
await sleep(700);
const reopened = await ev(FIND_PALETTE);
check('4 再点一次「色板」→ 抽屉重开', !!reopened, reopened ? `抽屉底=${reopened.bottom}` : '没回来');

// 5 抽屉不压底栏
const dockRect = await ev(`(() => {
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  if (!dock) return null;
  const r = dock.getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height), left: Math.round(r.left), w: Math.round(r.width) };
})()`);
const palNow = await ev(FIND_PALETTE);
check(
  '5 抽屉不压底栏（留 ≥8px）',
  !!palNow && !!dockRect && palNow.bottom <= dockRect.top - 8,
  `抽屉底=${palNow?.bottom} 底栏顶=${dockRect?.top} 上限=${dockRect ? dockRect.top - 8 : '?'}`
);

// 6 抽屉开着时底栏仍然点得动
const hit = await ev(`(() => {
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  if (!dock) return null;
  const r = dock.getBoundingClientRect();
  const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return { tag: el ? el.tagName.toLowerCase() : null, cls: el ? String(el.className).slice(0, 60) : null, inside: el ? dock.contains(el) : false };
})()`);
check('6 抽屉开着时底栏仍点得动', hit?.inside === true, `命中 ${hit?.tag}|${hit?.cls}`);

// 8 运行时异常 + 横向溢出
const overflow = await ev('document.documentElement.scrollWidth > document.documentElement.clientWidth');
check('8 无横向溢出', overflow === false, `scrollWidth>clientWidth = ${overflow}`);
check('8 无运行时异常', errors.length === 0, errors.slice(0, 3).join(' | ') || '无');

// 7 桌面端入口没丢
await setViewport(1440, 900);
await sleep(900);
const desktop = await ev(`(() => {
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  const dockHidden = dock ? getComputedStyle(dock).display === 'none' : null;
  const pick = (sel) => document.querySelector(sel);
  const p = pick('[aria-label="打开调色盘"]') || pick('[aria-label="关闭调色盘"]');
  const m = pick('[aria-label="打开放大镜"]') || pick('[aria-label="关闭放大镜"]');
  const e = pick('[aria-label="退出编辑模式"]');
  const h = (b) => (b ? Math.round(b.getBoundingClientRect().height) : null);
  return { dockHidden, palette: h(p), magnifier: h(m), exit: h(e) };
})()`);
check('7 桌面端底栏隐藏', desktop.dockHidden === true, `dock display none = ${desktop.dockHidden}`);
check(
  '7 桌面端工具卡三按钮仍在且够大',
  desktop.palette >= 44 && desktop.magnifier >= 44 && desktop.exit >= 44,
  `调色盘 ${desktop.palette} / 放大镜 ${desktop.magnifier} / 退出 ${desktop.exit}`
);
// 桌面端点「调色盘」→ 抽屉（桌面是 280px 浮动面板，不是贴底抽屉）应出现
const deskPalBefore = await ev(FIND_PALETTE);
await ev("(()=>{const b=[...document.querySelectorAll('button[aria-label=\"打开调色盘\"],[aria-label=\"关闭调色盘\"]')][0];if(b)b.click();return !!b})()");
await sleep(700);
const deskPalAfter = await ev(FIND_PALETTE);
check(
  '7 桌面端点「调色盘」能开关面板',
  !!deskPalBefore !== !!deskPalAfter,
  `点前=${deskPalBefore ? '有' : '无'} 点后=${deskPalAfter ? '有' : '无'}`
);

console.log('\n运行时异常：', errors.length ? errors.slice(0, 5) : '无');
const failed = results.filter((r) => !r.pass);
console.log(`\n合计 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}`);
if (failed.length) for (const f of failed) console.log(`  FAIL ${f.name} → ${f.detail || ''}`);
sock.close();
child.kill();
process.exit(failed.length ? 1 : 0);
