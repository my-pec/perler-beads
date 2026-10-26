/**
 * 手机端弹层体检：路由都量过了，但「点开之后的那层」从来没进过审计。
 *
 * 覆盖 5 个用户真正会在手机上打开的弹层：
 *   1. 登录 / 注册（顶栏浮层，absolute 而非 fixed，容易贴边）
 *   2. 分享码导入（居中弹窗）
 *   3. 下载设置（居中弹窗，批次 1 修过 z 轴遮挡，这里回归）
 *   4. 画布尺寸（居中弹窗，手机抽屉里打开）
 *   5. 专心模式设置（右侧抽屉，pt safe-area 相关）
 *
 * 每个弹层只量四件会真正影响操作的事：
 *   A. 卡片是否整体在视口内（不贴边、不被裁）
 *   B. 卡片内容能不能滚到（溢出但不可滚 = 底部按钮永远够不到）
 *   C. 卡内触控目标 < 40（命中区计入伪元素扩展）
 *   D. 按钮是否被别的层盖住（elementFromPoint 命中自己 = 可点）
 *
 * 用法：node verify/mobile-modals-check.mjs [BASE]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9357);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seedFocus = () => {
  const N = 30, M = 20;
  const grid = [];
  for (let r = 0; r < M; r++) {
    const row = [];
    for (let c = 0; c < N; c++) {
      const red = (r + c) % 3 === 0;
      row.push({ key: red ? 'A1' : 'A2', color: red ? '#e23b3b' : '#2f7fd1' });
    }
    grid.push(row);
  }
  localStorage.setItem('focusMode_pixelData', JSON.stringify(grid));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
  localStorage.setItem(
    'focusMode_colorCounts',
    JSON.stringify({
      '#e23b3b': { color: '#e23b3b', count: Math.round((N * M) / 3) },
      '#2f7fd1': { color: '#2f7fd1', count: N * M - Math.round((N * M) / 3) },
    })
  );
  localStorage.setItem('focusMode_selectedColorSystem', 'MARD');
};

// ── Chrome ──
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-modal-'));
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
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) {
    if (process.env.DEBUG) console.log('  eval error:', r.exceptionDetails.text, expr.slice(0, 80));
    return null;
  }
  return r.result?.value ?? null;
};
const waitFor = async (expr, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844,
});
try {
  await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34, left: 0, right: 0 } });
} catch {}

const injects = [];
const addInject = async (fn) => {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${fn.toString()})();` });
  injects.push(identifier);
};
const clearInjects = async () => {
  for (const i of injects) {
    try { await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: i }); } catch {}
  }
  injects.length = 0;
};

const clickText = (text) =>
  ev(`(() => {
    const b = [...document.querySelectorAll('button,a')].find(x => x.textContent.trim() === ${JSON.stringify(text)});
    if (b) { b.click(); return true; }
    return false;
  })()`);
const clickAria = (label) =>
  ev(`(() => {
    const b = document.querySelector('[aria-label=' + ${JSON.stringify(JSON.stringify(label))} + ']');
    if (b) { b.click(); return true; }
    return false;
  })()`);
const setFile = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};

/**
 * 页面内体检。参数是「怎么找到这层弹层」的表达式，返回纯数据。
 * 不依赖组件结构：固定定位的全屏蒙层取第一个子元素当卡片；
 * popover 那种 absolute 卡片，元素自己就是卡片。
 */
const PROBE = (findExpr) => {
  const el = eval(findExpr);
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  if (!el) return { found: false };

  const cs0 = getComputedStyle(el);
  // 全屏蒙层取第一个子元素当卡片；抽屉面板本身就是卡片，别再往里取一层
  const isPanel = el.hasAttribute('data-dock-drawer');
  const card = cs0.position === 'fixed' && !isPanel ? el.firstElementChild || el : el;
  const cr = card.getBoundingClientRect();

  // 命中区（含伪元素负 inset 扩展）
  const hitRect = (node) => {
    const r = node.getBoundingClientRect();
    let top = r.top, left = r.left, right = r.right, bottom = r.bottom;
    for (const which of ['::after', '::before']) {
      const cs = getComputedStyle(node, which);
      if (!cs || cs.content === 'none' || cs.position !== 'absolute') continue;
      const n = (v) => parseFloat(v) || 0;
      const t = n(cs.top), l = n(cs.left), b = n(cs.bottom), rt = n(cs.right);
      const w = cs.width !== 'auto' ? n(cs.width) : null;
      const h = cs.height !== 'auto' ? n(cs.height) : null;
      const pTop = r.top + t, pLeft = r.left + l;
      const pBottom = h !== null ? pTop + h : r.bottom - b;
      const pRight = w !== null ? pLeft + w : r.right - rt;
      top = Math.min(top, pTop); left = Math.min(left, pLeft);
      bottom = Math.max(bottom, pBottom); right = Math.max(right, pRight);
    }
    return { top, left, right, bottom, width: right - left, height: bottom - top };
  };

  // 卡内横向溢出（排除被 overflow 容器裁掉的：只报右边界超出视口且宽度 > 0 的可见元素）
  const overflow = [];
  for (const node of card.querySelectorAll('*')) {
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = node.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      overflow.push({
        tag: node.tagName.toLowerCase(),
        cls: (node.className || '').toString().slice(0, 48),
        left: Math.round(r.left), right: Math.round(r.right),
      });
    }
  }

  const small = [];
  const covered = [];
  const ranges = [];
  for (const node of card.querySelectorAll('button, a, input, select, textarea, [role="button"]')) {
    const cs = getComputedStyle(node);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
    const r = node.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;

    const tag = node.tagName.toLowerCase();
    const type = (node.getAttribute('type') || '').toLowerCase();

    // 视觉隐藏的原生控件（sr-only / 1×1）不算触控目标：真正可点的是它的 label 或视觉替身
    if (r.width * r.height < 400) continue;

    // 滑块（range）是拖动目标，不是点击目标，单独统计，不混进 <40 判定
    if (type === 'range') {
      ranges.push({ w: Math.round(r.width), h: Math.round(r.height) });
      continue;
    }

    // 勾选/单选：可点区域是整个 label（原生行为就是点 label 生效）
    let target = node;
    if (type === 'checkbox' || type === 'radio') {
      const label = node.closest('label');
      if (label) target = label;
    }
    const hr = hitRect(target);
    if (hr.width < 40 || hr.height < 40) {
      small.push({
        tag,
        text: (node.textContent || node.getAttribute('aria-label') || node.getAttribute('placeholder') || target.textContent || '').trim().slice(0, 12),
        w: Math.round(hr.width), h: Math.round(hr.height),
      });
    }

    // 遮挡只对按钮类判定：输入框外面可能包着 label / 视觉替身，elementFromPoint 命中兄弟节点是正常的
    if (tag !== 'button' && tag !== 'a') continue;
    // 中心点必须在卡片可视区内才测遮挡（滚出视区的跳过，那是「能滚到」的问题）
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    if (cy < cr.top + 1 || cy > cr.bottom - 1 || cx < cr.left + 1 || cx > cr.right - 1) continue;
    const hit = document.elementFromPoint(cx, cy);
    if (hit && !(node.contains(hit) || hit.contains(node))) {
      covered.push({
        text: (node.textContent || node.getAttribute('aria-label') || '').trim().slice(0, 12),
        by: hit.tagName.toLowerCase() + '.' + String(hit.className || '').slice(0, 40),
      });
    }
  }

  const scrollable = card.scrollHeight > card.clientHeight + 1;
  const overflowY = getComputedStyle(card).overflowY;
  // 内容比卡片高，但卡片本身不能滚 → 底部内容永远够不到
  const unreachable = scrollable && !/auto|scroll/.test(overflowY);

  return {
    found: true,
    card: {
      left: Math.round(cr.left), top: Math.round(cr.top),
      right: Math.round(cr.right), bottom: Math.round(cr.bottom),
      w: Math.round(cr.width), h: Math.round(cr.height),
    },
    vw, vh,
    inViewport: cr.left >= -1 && cr.right <= vw + 1 && cr.top >= -1,
    clippedBottom: Math.round(cr.bottom) > vh + 1,
    scrollable, overflowY, unreachable,
    overflow: overflow.slice(0, 6),
    overflowCount: overflow.length,
    small: small.slice(0, 10),
    smallCount: small.length,
    covered: covered.slice(0, 6),
    coveredCount: covered.length,
    ranges,
  };
};

let pass = 0;
let fail = 0;
const check = (label, ok, detail) => {
  if (ok) { pass++; console.log(`  ✓ ${label}${detail ? '  ' + detail : ''}`); }
  else { fail++; console.log(`  ✗ ${label}${detail ? '  ' + detail : ''}`); }
};

const report = async (title, findExpr) => {
  const d = await ev(`(${PROBE.toString()})(${JSON.stringify(findExpr)})`);
  console.log(`\n【${title}】`);
  if (!d || !d.found) {
    fail++;
    console.log('  ✗ 弹层没打开（找不到容器）');
    return null;
  }
  console.log(`  卡片 ${d.card.w}×${d.card.h}  位置 left=${d.card.left} right=${d.card.right} bottom=${d.card.bottom}（视口 ${d.vw}×${d.vh}）`);
  check('容器在视口内（左右不贴边、顶部不被裁）', d.inViewport, `left=${d.card.left} right=${d.card.right}/${d.vw}`);
  check('底部没被裁掉', !d.clippedBottom, `bottom=${d.card.bottom}/${d.vh}`);
  check('内容可滚到（溢出时必须可滚）', !d.unreachable, d.scrollable ? `scrollable, overflowY=${d.overflowY}` : '内容未溢出');
  check('卡内无横向溢出', d.overflowCount === 0, d.overflowCount ? JSON.stringify(d.overflow) : '0');
  check('卡内触控目标均 ≥40', d.smallCount === 0, d.smallCount ? JSON.stringify(d.small) : '0');
  check('卡内按钮没被遮挡', d.coveredCount === 0, d.coveredCount ? JSON.stringify(d.covered) : '0');
  if (d.ranges.length) console.log(`  · 滑块 ${d.ranges.length} 个（拖动目标，不计入 <40 判定）：${d.ranges.map(r => r.w + '×' + r.h).join(' ')}`);
  return d;
};

const goto = async (pathname, { inject } = {}) => {
  await clearInjects();
  if (inject) await addInject(inject);
  await send('Page.navigate', { url: BASE + pathname });
  await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true' || document.readyState==='complete'");
  await sleep(900);
};

// ───────── 1. 登录 / 注册 浮层 ─────────
await goto('/');
const accOpened = await clickText('登录 / 注册');
await sleep(600);
await report(
  '登录 / 注册 浮层',
  `document.querySelector('[class*="max-w-[calc(100vw-1.5rem)]"]')`
);
if (!accOpened) console.log('  (提示：顶栏没找到「登录 / 注册」，可能是已登录态)');

// ───────── 2. 分享码导入 ─────────
await goto('/');
await clickText('分享码导入');
await sleep(700);
await report(
  '分享码导入',
  `(() => {
    const h = [...document.querySelectorAll('h2,h3')].find(n => n.textContent.trim() === '分享码导入');
    let p = h; while (p && getComputedStyle(p).position !== 'fixed' && p !== document.body) p = p.parentElement;
    return p && p !== document.body ? p : null;
  })()`
);

// ───────── 3. 下载设置（先上传进工作台） ─────────
await goto('/');
await setFile('input[type=file]', 'verify/sample-gradient.png');
await waitFor("document.body.innerText.includes('横轴切割数量')", 120);
await sleep(900);
await clickText('下载');
await sleep(800);
await report(
  '下载设置',
  `(() => {
    const h = [...document.querySelectorAll('h3,h2')].find(n => n.textContent.includes('下载图纸设置'));
    let p = h; while (p && getComputedStyle(p).position !== 'fixed' && p !== document.body) p = p.parentElement;
    return p && p !== document.body ? p : null;
  })()`
);

// ───────── 4. 画布尺寸（下载设置关掉后，从 dock 工具抽屉进） ─────────
await ev(`(() => {
  const btns = [...document.querySelectorAll('button')];
  const close = btns.find(b => b.getAttribute('aria-label') === '关闭');
  if (close) close.click();
  return true;
})()`);
await sleep(500);
await clickText('工具');
await sleep(600);
const sizeOpened = await clickText('画布尺寸…');
await sleep(700);
await report(
  '画布尺寸',
  `(() => {
    const t = [...document.querySelectorAll('h2,h3,div')].find(n => n.childElementCount === 0 && /画布尺寸/.test(n.textContent));
    let p = t; while (p && getComputedStyle(p).position !== 'fixed' && p !== document.body) p = p.parentElement;
    return p && p !== document.body ? p : null;
  })()`
);
if (!sizeOpened) console.log('  (提示：没找到「画布尺寸…」按钮)');

// ───────── 5. 专心模式设置抽屉 ─────────
await goto('/focus', { inject: seedFocus });
await sleep(1200);
await clickAria('设置');
await sleep(700);
await report(
  '专心模式设置抽屉',
  `(() => {
    const t = [...document.querySelectorAll('h3')].find(n => n.textContent.trim() === '关于');
    let p = t; while (p && getComputedStyle(p).position !== 'fixed' && p !== document.body) p = p.parentElement;
    return p && p !== document.body ? p : null;
  })()`
);

// ───────── 6~8. 手机底栏的三个抽屉（真实操作就发生在这里） ─────────
await goto('/');
await setFile('input[type=file]', 'verify/sample-gradient.png');
await waitFor("document.body.innerText.includes('横轴切割数量')", 120);
await sleep(900);

const openDrawer = async (candidates) => {
  for (const label of candidates) {
    if (await clickText(label)) { await sleep(600); return label; }
  }
  return null;
};
const DRAWER = `document.querySelector('[data-dock-drawer]')`;

const opened1 = await openDrawer(['出图参数', '调整', '工具']);
if (opened1) {
  await report(`抽屉 · ${opened1}`, DRAWER);
} else {
  fail++; console.log('\n【抽屉 · 出图参数】\n  ✗ 没找到入口 tab');
}

const opened2 = await openDrawer(['色彩', '色板']);
if (opened2) {
  await report('抽屉 · 色板', DRAWER);
} else {
  fail++; console.log('\n【抽屉 · 色板】\n  ✗ 没找到入口 tab');
}

const opened3 = await openDrawer(['图层']);
if (opened3) {
  await report('抽屉 · 图层', DRAWER);
} else {
  fail++; console.log('\n【抽屉 · 图层】\n  ✗ 没找到入口 tab');
}

console.log(`\n──── 汇总 ────\n通过 ${pass} · 失败 ${fail}`);

sock.close();
child.kill();
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch {}
process.exit(fail === 0 ? 0 : 1);
