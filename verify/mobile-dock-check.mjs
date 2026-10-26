/**
 * 第八轮 · 批次 2 验收：锁视口 + 贴底浮卡抽屉。
 *
 * 全部是量出来的数：
 *   2.1 底栏胶囊 64 高、5 个元素单行且命中区 ≥44
 *   2.2 抽屉 maxHeight ≤55dvh、与胶囊留缝 ≥8、z 在 30 与 40 之间
 *   2.3 锁视口成立：documentElement.scrollHeight ≤ innerHeight+1，画布高度 ≥300
 *   2.4 tab 随模式重排（编辑/优化/预览/施工 四种组合）
 *   2.5 抽屉与调色盘互斥；进裁剪模式两者都收
 *   2.6 桌面 1440 零变化：nav display:none、aside 仍 sticky、四张卡可见、id 唯一
 *
 * 用法：node verify/mobile-dock-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9354);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMG || 'verify/sample-gradient.png';
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const SAFE_BOTTOM = Number(process.env.SAFE_BOTTOM || 34);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-dock-'));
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
  `--window-size=${W},${H}`, 'about:blank',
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
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
const setViewport = async (w, h, mobile, safeBottom) => {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile });
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 0, bottom: safeBottom, right: 0 } });
};
const waitFor = async (expr, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};
const clickText = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(b){b.click();return true}return false})()`);
const clickContains = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};

const enterWork = async () => {
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
  await sleep(500);
  if (!(await setFileOn('input[type=file]', IMAGE))) return false;
  // 不能用「横轴切割数量」判断：那张卡在手机上默认 max-lg:hidden，
  // innerText 读不到 display:none 的内容，会永远等不到。改判画布 + 底栏。
  const ok = await waitFor(
    "!!document.querySelector('canvas') && !!document.querySelector('nav[aria-label=\"工作台面板\"]')",
    120
  );
  await sleep(800);
  return ok;
};

const DOCK = `(() => {
  const nav = document.querySelector('nav[aria-label="工作台面板"]');
  if (!nav) return null;
  const r = nav.getBoundingClientRect();
  const btns = [...nav.querySelectorAll('button')].map((b) => {
    const x = b.getBoundingClientRect();
    return { label: (b.textContent || b.getAttribute('aria-label') || '').trim(),
             w: Math.round(x.width), h: Math.round(x.height),
             top: Math.round(x.top), bottom: Math.round(x.bottom),
             pressed: b.getAttribute('aria-pressed') };
  });
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
           w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right),
           z: getComputedStyle(nav).zIndex, btns };
})()`;

const DRAWER = `(() => {
  const d = document.querySelector('[data-dock-drawer]');
  if (!d) return null;
  const r = d.getBoundingClientRect();
  const cs = getComputedStyle(d);
  if (cs.display === 'none' || r.height === 0) return { hidden: true };
  return { hidden: false, panel: d.getAttribute('data-dock-panel'),
           top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height),
           left: Math.round(r.left), right: Math.round(r.right),
           z: cs.zIndex, maxH: cs.maxHeight,
           text: (d.innerText || '').replace(/\\n+/g, ' | ').slice(0, 80) };
})()`;

// ───────────────── 阶段 A：390×844 工作台（优化模式） ─────────────────
await setViewport(W, H, true, SAFE_BOTTOM);
check('A0 上传图片进入工作台', await enterWork());

const dock = await ev(DOCK);
check('2.1 底栏胶囊渲染', !!dock, dock ? `${dock.w}×${dock.h} z=${dock.z}` : '没找到');
if (dock) {
  check('2.1 胶囊高 64', dock.h === 64, `h=${dock.h}`);
  check('2.1 5 个元素（4 tab + 下载）', dock.btns.length === 5, dock.btns.map((b) => b.label).join('/'));
  check('2.1 单行：5 个元素垂直居中一致（±3）', (() => {
    const centers = dock.btns.map((b) => (b.top + b.bottom) / 2);
    const mid = dock.top + dock.h / 2;
    return centers.every((c) => Math.abs(c - mid) <= 3);
  })(), `中心=${dock.btns.map((b) => Math.round((b.top + b.bottom) / 2)).join('/')} 胶囊中心=${Math.round(dock.top + dock.h / 2)}`);
  check('2.1 每个元素命中区 ≥44', dock.btns.every((b) => b.w >= 44 && b.h >= 44),
    dock.btns.map((b) => `${b.label}:${b.w}×${b.h}`).join(' '));
  check('2.1 胶囊贴底 + 安全区', dock.bottom <= H - SAFE_BOTTOM + 1, `bottom=${dock.bottom} 上限=${H - SAFE_BOTTOM}`);
  check('2.1 tab 文案随优化模式：调整/色彩/图层/关于', dock.btns.slice(0, 4).map((b) => b.label).join('') === '调整色彩图层关于',
    dock.btns.slice(0, 4).map((b) => b.label).join('/'));
}

// 初始抽屉应收起
const drawer0 = await ev(DRAWER);
check('2.2 初始抽屉收起', drawer0?.hidden === true, JSON.stringify(drawer0));

// 锁视口
const vp = await ev(`({ scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight,
  bodyH: Math.round(document.body.getBoundingClientRect().height) })`);
check('2.3 锁视口：scrollHeight ≤ innerHeight+1', vp.scrollHeight <= vp.innerHeight + 1, JSON.stringify(vp));

const canvas = await ev(`(() => {
  const all = [...document.querySelectorAll('canvas')].map((el) => {
    const r = el.getBoundingClientRect();
    return { w: Math.round(r.width), h: Math.round(r.height), area: r.width * r.height };
  }).filter((c) => c.area > 0).sort((a, b) => b.area - a.area);
  return all[0] || null;
})()`);
check('2.3 画布高度 ≥300', canvas && canvas.h >= 300, JSON.stringify(canvas));

// ───────────────── 打开「色彩」抽屉 ─────────────────
await clickText('色彩');
await sleep(600);
const drawer1 = await ev(DRAWER);
check('2.2 点「色彩」打开抽屉', drawer1 && !drawer1.hidden, drawer1 ? `panel=${drawer1.panel} h=${drawer1.h}` : '没打开');
if (drawer1 && !drawer1.hidden) {
  check('2.2 抽屉高度 ≤55dvh', drawer1.h <= Math.round(H * 0.55) + 2, `h=${drawer1.h} 上限=${Math.round(H * 0.55)}`);
  check('2.2 抽屉与胶囊留缝 ≥8', dock.top - drawer1.bottom >= 8, `drawer.bottom=${drawer1.bottom} dock.top=${dock.top}`);
  check('2.2 抽屉 z 在 30 与 40 之间', Number(drawer1.z) > 30 && Number(drawer1.z) < 40, `z=${drawer1.z}`);
  check('2.2 抽屉里出现了色板卡', /色号系统|色板/.test(drawer1.text), drawer1.text);
  const dockActive = await ev(`(()=>{const b=[...document.querySelectorAll('nav[aria-label="工作台面板"] button')].find(x=>x.textContent.trim()==='色彩');return b?.getAttribute('aria-pressed')})()`);
  check('2.2 当前 tab 高亮（aria-pressed）', dockActive === 'true', `pressed=${dockActive}`);
}

// 再点一次收起
await clickText('色彩');
await sleep(500);
const drawerClosed = await ev(DRAWER);
check('2.2 再点一次收起', drawerClosed?.hidden === true, JSON.stringify(drawerClosed));

// ───────────────── tab 随模式重排 ─────────────────
const modeTabs = async (modeLabel) => {
  await clickText(modeLabel);
  await sleep(700);
  const labels = await ev(`[...document.querySelectorAll('nav[aria-label="工作台面板"] button')].map(b=>(b.textContent||b.getAttribute('aria-label')).trim())`);
  return (labels || []).slice(0, 4).join('/');
};
const editTabs = await modeTabs('编辑');
check('2.4 编辑态 tab = 工具/色板/图层/关于', editTabs === '工具/色板/图层/关于', editTabs);
// 编辑态点「色板」应开调色盘且抽屉保持收起
await clickText('色板');
await sleep(600);
const palOpen = await ev("!!document.querySelector('[data-floating-palette]')");
const drawerAfterPalette = await ev(DRAWER);
check('2.5 编辑态「色板」开调色盘', palOpen === true);
check('2.5 开调色盘时抽屉保持收起', drawerAfterPalette?.hidden === true, JSON.stringify(drawerAfterPalette));
// 编辑态「工具」tab 打开的是 EditToolPanel
await clickText('工具');
await sleep(600);
const editDrawer = await ev(DRAWER);
check('2.5 编辑态「工具」打开抽屉', editDrawer && !editDrawer.hidden && editDrawer.panel === 'edit',
  editDrawer ? `panel=${editDrawer.panel} text=${(editDrawer.text || '').slice(0, 30)}` : '没打开');
await clickText('工具');
await sleep(400);

const previewTabs = await modeTabs('预览');
check('2.4 预览态 tab = 预览/色彩/图层/关于', previewTabs === '预览/色彩/图层/关于', previewTabs);
const beadsTabs = await modeTabs('拼豆');
// 对齐参考站后：拼豆态底栏是 引导/显示/关于/下载（进度与计时改到画布悬浮条上）
check('2.4 拼豆态 tab = 引导/显示/关于/下载', beadsTabs === '引导/显示/关于/下载', beadsTabs);

// 拼豆态点「引导」开抽屉（三档引导模式）。
// 注意：桌面那张 BeadProgressCard 里也有「引导」页签，手机上是 display:none，
// 直接按文案点会点到隐藏的那个，所以必须限定在底栏里点。
await ev(`(()=>{const n=document.querySelector('nav[aria-label="工作台面板"]');const b=n&&[...n.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='引导');if(b){b.click();return true}return false})()`);
await sleep(600);
const beadsDrawer = await ev(DRAWER);
check('2.2 引导抽屉打开且是 guide 卡', beadsDrawer && !beadsDrawer.hidden && beadsDrawer.panel === 'guide',
  beadsDrawer ? `panel=${beadsDrawer.panel} text=${(beadsDrawer.text || '').slice(0, 40)}` : '没打开');

// 切到优化：抽屉必须自动收起（模式专属 tab 不存在）
await clickText('优化');
await sleep(700);
const afterModeSwitch = await ev(DRAWER);
check('2.5 换模式后抽屉自动收起', afterModeSwitch?.hidden === true, JSON.stringify(afterModeSwitch));

// ───────────────── 裁剪模式：抽屉与调色盘都让位 ─────────────────
// 裁剪入口在「画布尺寸…」弹窗里，而那个按钮只在非编辑态渲染（!isManualColoringMode），
// 所以这里先回到优化模式，再打开一个抽屉，然后从抽屉里的「画布尺寸…」进裁剪。
await clickText('优化');
await sleep(700);
await clickText('色彩');
await sleep(600);
const drawerBeforeCrop = await ev(DRAWER);
check('2.5 优化态「色彩」抽屉已打开', drawerBeforeCrop && !drawerBeforeCrop.hidden, drawerBeforeCrop ? `panel=${drawerBeforeCrop.panel}` : '没打开');
await clickText('画布尺寸…');
await sleep(600);
const sizeDialog = await ev("document.body.innerText.includes('框选裁剪画布')");
check('2.5 画布尺寸弹窗打开', sizeDialog === true);
await clickContains('框选裁剪画布');
await sleep(900);
const cropState = await ev(`(() => {
  const drawer = document.querySelector('[data-dock-drawer]');
  const d = drawer ? drawer.getBoundingClientRect() : null;
  return { drawerVisible: !!d && d.height > 0,
           palette: !!document.querySelector('[data-floating-palette]'),
           cropBar: [...document.querySelectorAll('button')].some(b => /取消/.test(b.textContent)) };
})()`);
check('2.5 裁剪模式已进入（工具条出现「取消」）', cropState.cropBar === true, JSON.stringify(cropState));
check('2.5 进裁剪模式后抽屉收起', cropState.drawerVisible === false, `drawerVisible=${cropState.drawerVisible}`);
check('2.5 进裁剪模式后调色盘收起', cropState.palette === false, `palette=${cropState.palette}`);

// ───────────────── 阶段 B：1440×900 桌面零变化 ─────────────────
await setViewport(1440, 900, false, 0);
check('B0 1440 下重新进入工作台', await enterWork());
const desk = await ev(`(() => {
  const nav = document.querySelector('nav[aria-label="工作台面板"]');
  const aside = document.querySelector('[data-dock-drawer]');
  const cards = ['adjust-card', 'color-card', 'layers-card'].map((id) => {
    const el = document.getElementById(id);
    return { id, visible: !!el && el.getBoundingClientRect().height > 0 };
  });
  const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
  const dupes = ids.filter((v, i) => ids.indexOf(v) !== i);
  return {
    navDisplay: nav ? getComputedStyle(nav).display : 'absent',
    asidePos: aside ? getComputedStyle(aside).position : 'absent',
    asideTop: aside ? getComputedStyle(aside).top : null,
    cards,
    dupes: [...new Set(dupes)],
    scrollable: document.documentElement.scrollHeight > window.innerHeight,
  };
})()`);
check('2.6 桌面 nav 不显示', desk.navDisplay === 'none', `display=${desk.navDisplay}`);
check('2.6 桌面 aside 仍 sticky', desk.asidePos === 'sticky', `position=${desk.asidePos} top=${desk.asideTop}`);
check('2.6 桌面三张卡都可见', desk.cards.every((c) => c.visible), JSON.stringify(desk.cards));
check('2.6 无重复 id', desk.dupes.length === 0, JSON.stringify(desk.dupes));

// ───────────────── 汇总 ─────────────────
if (errors.length) console.log('\n⚠ 页面异常：', errors.slice(0, 5).join('\n'));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
fs.writeFileSync('verify/mobile-dock-check.json', JSON.stringify(results, null, 2));

try { sock.close(); } catch {}
child.kill();
await sleep(1200);
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); break; } catch { await sleep(400); }
}
process.exit(failed.length ? 1 : 0);
