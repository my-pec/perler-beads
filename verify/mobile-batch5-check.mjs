/**
 * 移动端对齐 · 批次 5 验收：弹层统一 + /focus 补暗色。
 *
 * 逐条量 5.1 / 5.2 的验收口径（不靠肉眼看截图）：
 *   5.1 弹层高度统一用 dvh（浏览器地址栏收起时不会算错）
 *   5.1 弹层滚动区 overscroll-contain（滚动到头不把背后的页面带着跑）
 *   5.1 弹层关闭键 ≥ 36px（手指点得中）
 *   5.1 分享码 <code> 能换行不溢出；分享码导入不自动弹键盘
 *   5.2 /focus 三个弹层 + 页面外壳在深色下都是深底浅字
 *
 * 颜色对比交给浏览器归一化：把颜色画进 1×1 canvas 再 getImageData 读 sRGB 字节。
 * 不能自己解析 oklch —— 会把 oklch(0.967 0.003 264.542) 当成 rgb(0.967,0.003,264.542)。
 *
 * 用法：
 *   node verify/mobile-batch5-check.mjs                    # 亮色
 *   DARK=1 node verify/mobile-batch5-check.mjs              # 深色（验 5.2）
 *   BASE=http://127.0.0.1:3102 node verify/mobile-batch5-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const PORT = Number(process.env.CDP_PORT || 9371);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMG || 'verify/sample-gradient.png';
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const SAFE_TOP = Number(process.env.SAFE_TOP || 34);
const SAFE_BOTTOM = Number(process.env.SAFE_BOTTOM || 34);
const DARK = process.env.DARK === '1';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1'), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

// ─────────────────────────── 静态源码断言 ───────────────────────────
const MODAL_FILES = [
  'src/components/CloudProjectsModal.tsx',
  'src/components/CheckInModal.tsx',
  'src/components/InventoryPanel.tsx',
  'src/components/InventoryCheckModal.tsx',
  'src/components/CompletionCard.tsx',
  'src/components/ColorPanel.tsx',
  'src/components/CustomPaletteEditor.tsx',
  'src/components/ShareModal.tsx',
  'src/components/ShareImportModal.tsx',
];
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const bareVh = MODAL_FILES.filter((f) => /(?<!d)\b\d+(\.\d+)?vh\b/.test(readSrc(f)));
check('5.1 弹层高度全部改用 dvh（无裸 vh）', bareVh.length === 0, bareVh.join(',') || '9 个文件全过');

const noContain = MODAL_FILES.filter(
  (f) => !/overscroll-contain/.test(readSrc(f)) && !/ColorPanel|SettingsPanel/.test(f)
);
check('5.1 弹层滚动区补 overscroll-contain', noContain.length === 0, noContain.join(',') || '全过');

check(
  '5.1 弹层宿主不再自带 max-h（避免双滚动）',
  !/max-h-\[90vh\]/.test(readSrc('src/app/page.tsx')),
  'page.tsx 宿主 max-h-[90vh] 已去掉'
);
check('5.1 分享码导入不再 autoFocus', !/autoFocus/.test(readSrc('src/components/ShareImportModal.tsx')));
check(
  '5.1 图片编辑文案改成手指缩放',
  /双指或 ＋\/－ 缩放/.test(readSrc('src/components/workbench/ImageEditModal.tsx')),
  '「滚轮缩放」→「双指或 ＋/－ 缩放」'
);
check(
  '5.1 完整分享码可换行不溢出',
  /min-w-0 flex-1 break-all/.test(readSrc('src/components/ShareModal.tsx')),
  '<code> 加 min-w-0 break-all'
);
for (const f of ['src/components/SettingsPanel.tsx', 'src/components/ColorPanel.tsx', 'src/components/CompletionCard.tsx']) {
  const n = (readSrc(f).match(/dark:/g) || []).length;
  check(`5.2 ${path.basename(f)} 有暗色样式`, n > 0, `${n} 处 dark:`);
}

// ─────────────────────────── 浏览器 ───────────────────────────
// Chrome 的临时 profile 用完要删：每个约 50MB，跑几十个验收脚本就把系统盘塞满了。
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-b5-'));
// 本机代理（clash）不一定在跑：探一下，活着才让 Chrome 走代理。
// 代理不通时 Chrome 会报 ERR_PROXY_CONNECTION_FAILED，整页都打不开——
// 这种失败会被误当成「线上挂了」，必须先探。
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
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 3, mobile: true });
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
const clickContains = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);
const clickAria = async (label) =>
  ev(`(()=>{const b=document.querySelector('button[aria-label=${JSON.stringify(label)}]');if(b){b.click();return true}return false})()`);
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};
const shot = async (name) => {
  const s = await send('Page.captureScreenshot', { format: 'png' });
  fs.mkdirSync(path.join(ROOT, 'verify'), { recursive: true });
  fs.writeFileSync(path.join(ROOT, 'verify', `batch5-${name}.png`), Buffer.from(s.data, 'base64'));
};
const closeTopModal = async () => {
  await ev(`(()=>{const b=[...document.querySelectorAll('button[aria-label*="关闭"]')].reverse()[0];if(b){b.click();return true}return false})()`);
  await sleep(500);
};

/**
 * 弹层探针：给一个「锚点元素」（标题 / 输入框），向上找到第一个不透明背景的面板，
 * 再量：底色 / 低对比文字 / 滚动区 overscroll / 关闭键尺寸 / 是否出视口。
 */
const PROBE = (anchorExpr) => `(() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    if (!c || c === 'transparent') return null;
    cx.clearRect(0,0,1,1);
    cx.fillStyle = '#ff00ff';
    cx.fillStyle = c;
    if (cx.fillStyle === '#ff00ff') return null;          // 解析失败
    cx.clearRect(0,0,1,1);
    cx.fillStyle = c;
    cx.fillRect(0,0,1,1);
    const d = cx.getImageData(0,0,1,1).data;
    return [d[0], d[1], d[2], d[3]/255];
  };
  const lum = ([r,g,b]) => {
    const f = (v) => { v/=255; return v<=0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055,2.4); };
    return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);
  };
  const over = (fg, bg) => fg[3] >= 1 ? fg : [
    fg[0]*fg[3] + bg[0]*(1-fg[3]),
    fg[1]*fg[3] + bg[1]*(1-fg[3]),
    fg[2]*fg[3] + bg[2]*(1-fg[3]), 1];

  const anchorEl = ${anchorExpr};
  if (!anchorEl) {
    const fixed = [...document.querySelectorAll('body *')].filter(el => getComputedStyle(el).position === 'fixed')
      .map(el => { const r = el.getBoundingClientRect();
        return (el.textContent||'').trim().slice(0,10) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)
          + ' z' + (getComputedStyle(el).zIndex || '-'); }).slice(0, 8);
    return { notFound: true, fixed };
  }
  // 向上找第一个不透明背景的容器 = 面板
  // 注意：button/input/select/textarea 有浏览器默认底色（UA 默认 field/buttonface），
  // 不能拿它们的底色当「面板底色」——会把锚点自己当成面板。
  const UA_DEFAULT = new Set(['BUTTON', 'INPUT', 'SELECT', 'TEXTAREA']);
  let root = anchorEl;
  while (root) {
    const cs = getComputedStyle(root);
    const r = root.getBoundingClientRect();
    if (!UA_DEFAULT.has(root.tagName) && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && r.width > 180) break;
    root = root.parentElement;
  }
  if (!root) root = anchorEl;

  // 有效背景色（自下往上合成）
  const effBg = (el) => {
    const layers = [];
    let n = el;
    while (n) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; }
      n = n.parentElement;
    }
    let acc = [255,255,255,1];
    for (let i = layers.length-1; i >= 0; i--) acc = over(layers[i], acc);
    return acc;
  };
  // 低对比文字（对比度 < 1.6 视为读不出来）
  const bad = [];
  for (const el of root.querySelectorAll('*')) {
    const txt = (el.textContent || '').trim();
    if (!txt || el.children.length > 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const fg = rgba(cs.color);
    if (!fg) continue;
    const bg = effBg(el);
    const c = fg[3] < 1 ? over(fg, bg) : fg;
    const l1 = lum(c), l2 = lum(bg);
    const ratio = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
    if (ratio < 1.6) bad.push({ t: txt.slice(0,16), ratio: Math.round(ratio*100)/100, color: cs.color });
  }
  // 滚动容器
  const scrollers = [...root.querySelectorAll('*')].filter(el => {
    const cs = getComputedStyle(el);
    return /auto|scroll/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2;
  });
  const contain = scrollers.length
    ? scrollers.every(el => getComputedStyle(el).overscrollBehaviorY.includes('contain'))
    : null;
  // 关闭键
  const closeBtn = root.querySelector('button[aria-label*="关闭"]')
    || [...root.querySelectorAll('button')].find(b => /关闭|取消|稍后再说/.test(b.textContent));
  const cr = closeBtn ? closeBtn.getBoundingClientRect() : null;
  const rr = root.getBoundingClientRect();
  const panelBg = rgba(getComputedStyle(root).backgroundColor);
  return {
    bg: getComputedStyle(root).backgroundColor,
    bgLum: panelBg ? lum(panelBg) : null,
    lowContrast: bad.slice(0, 6),
    lowContrastCount: bad.length,
    scrollers: scrollers.length,
    contain,
    closeW: cr ? Math.round(cr.width) : null,
    closeH: cr ? Math.round(cr.height) : null,
    top: Math.round(rr.top),
    bottom: Math.round(rr.bottom),
  };
})()`;

const ANCHORS = {
  settings: `[...document.querySelectorAll('h2')].find(h=>h.textContent.trim()==='设置')`,
  colorPanel: `document.querySelector('input[placeholder*="搜索颜色"]')`,
  completion: `[...document.querySelectorAll('h2')].find(h=>h.textContent.includes('作品完成'))`,
  paletteEditor: `[...document.querySelectorAll('h2')].find(h=>h.textContent.includes('色板管理中心'))`,
  inventory: `[...document.querySelectorAll('h3')].find(h=>h.textContent.trim()==='豆库')`,
  shareImport: `[...document.querySelectorAll('h2')].find(h=>h.textContent.trim()==='分享码导入')`,
};

// ─────────────────────────── ① 落地页：分享码导入 ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await sleep(500);
console.log('   [dbg] click 分享码导入 =', await clickContains('分享码导入'));
await sleep(900);
const importModal = await ev(PROBE(ANCHORS.shareImport));
check('5.1 分享码导入弹窗打开', !!importModal && !importModal.notFound, importModal?.notFound ? JSON.stringify(importModal.fixed) : `bg=${importModal.bg}`);
if (importModal && !importModal.notFound) {
  check('5.1 分享码导入关闭键 ≥36px', importModal.closeH >= 36 && importModal.closeW >= 36, `${importModal.closeW}x${importModal.closeH}`);
  check('5.1 分享码导入不超出视口', importModal.bottom <= H + 1 && importModal.top >= -1, `top=${importModal.top} bottom=${importModal.bottom}`);
  const focused = await ev(`(()=>{const a=document.activeElement;return a?a.tagName+'|'+(a.getAttribute('aria-label')||''):'none'})()`);
  check('5.1 分享码导入不自动弹键盘', !/INPUT|TEXTAREA/.test(focused), `焦点=${focused}`);
  if (DARK) check('5.2 分享码导入深色：无低对比文字', importModal.lowContrastCount === 0, JSON.stringify(importModal.lowContrast));
  await shot('share-import');
}
await closeTopModal();

// ─────────────────────────── ② /focus 外壳 + 设置面板 + 颜色面板 ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await ev(`(() => {
  // 30 个不同颜色：让颜色面板的列表真的能滚，才能验 overscroll-contain
  const cols = Array.from({length:30},(_,i)=>'#'+((i*8675309)%0xffffff).toString(16).padStart(6,'0'));
  const N = 20, M = 20;
  const px = Array.from({length:M},(_,y)=>Array.from({length:N},(_,x)=>({color: cols[(x+y)%cols.length]})));
  const counts = {};
  for (const c of cols) counts[c] = { color: c, count: 13 };
  localStorage.setItem('focusMode_pixelData', JSON.stringify(px));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
  localStorage.setItem('focusMode_colorCounts', JSON.stringify(counts));
  localStorage.setItem('focusMode_selectedColorSystem', JSON.stringify('MARD'));
})()`);
await send('Page.navigate', { url: BASE + '/focus' });
await waitFor("!!document.querySelector('canvas')");
await sleep(800);

const shell = await ev(`(() => {
  const cv=document.createElement('canvas');cv.width=cv.height=1;const cx=cv.getContext('2d',{willReadFrequently:true});
  const rgba=(c)=>{if(!c||c==='transparent')return null;cx.clearRect(0,0,1,1);cx.fillStyle='#ff00ff';cx.fillStyle=c;
    if(cx.fillStyle==='#ff00ff')return null;cx.clearRect(0,0,1,1);cx.fillStyle=c;cx.fillRect(0,0,1,1);
    const d=cx.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255];};
  const lum=(c)=>{const f=(v)=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4);};
    return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]);};
  const header=document.querySelector('header');
  const canvas=document.querySelector('canvas');
  const wrap=canvas?canvas.parentElement:null;
  const pick=(el)=>{const c=el?rgba(getComputedStyle(el).backgroundColor):null;return c?lum(c):null;};
  return { body:pick(document.body), header:pick(header), canvasWrap:pick(wrap) };
})()`);
check('5.2 /focus 页面外壳渲染出来', !!shell, shell ? `body=${shell.body?.toFixed(3)}` : '没找到');
if (shell) {
  if (DARK) {
    check(
      '5.2 /focus 外壳（页面/顶栏/画布底）在深色下都是深底',
      shell.body < 0.3 && shell.header < 0.3 && shell.canvasWrap < 0.3,
      `body=${shell.body?.toFixed(3)} header=${shell.header?.toFixed(3)} canvas=${shell.canvasWrap?.toFixed(3)}`
    );
  } else {
    check('5.2 /focus 外壳亮色下是浅底', shell.body > 0.6 && shell.header > 0.6, `body=${shell.body?.toFixed(3)} header=${shell.header?.toFixed(3)}`);
  }
}

// 设置面板
await clickAria('设置');
await sleep(800);
const setPanel = await ev(PROBE(ANCHORS.settings));
check('5.2 设置面板打开', !!setPanel && !setPanel.notFound, setPanel?.notFound ? JSON.stringify(setPanel.fixed) : `bg=${setPanel.bg}`);
if (setPanel && !setPanel.notFound) {
  check('5.1 设置面板关闭键 ≥36px', setPanel.closeH >= 36 && setPanel.closeW >= 36, `${setPanel.closeW}x${setPanel.closeH}`);
  check('5.1 设置面板不超出视口', setPanel.bottom <= H + 1 && setPanel.top >= -1, `top=${setPanel.top} bottom=${setPanel.bottom}`);
  if (DARK) {
    check('5.2 设置面板深色：底色深', setPanel.bgLum !== null && setPanel.bgLum < 0.3, `bg=${setPanel.bg}`);
    check('5.2 设置面板深色：无低对比文字', setPanel.lowContrastCount === 0, JSON.stringify(setPanel.lowContrast));
  }
  await shot('focus-settings');
}
await closeTopModal();

// 颜色面板
await clickText('颜色');
await sleep(800);
const colorPanel = await ev(PROBE(ANCHORS.colorPanel));
check('5.2 颜色面板打开', !!colorPanel && !colorPanel.notFound, colorPanel?.notFound ? JSON.stringify(colorPanel.fixed) : `bg=${colorPanel.bg}`);
if (colorPanel && !colorPanel.notFound) {
  check('5.1 颜色面板关闭键 ≥32px', colorPanel.closeH >= 32, `h=${colorPanel.closeH}`);
  check('5.1 颜色面板不超出视口', colorPanel.bottom <= H + 1, `bottom=${colorPanel.bottom}`);
  check('5.1 颜色面板列表 overscroll-contain', colorPanel.contain === true, `scrollers=${colorPanel.scrollers} contain=${colorPanel.contain}`);
  if (DARK) {
    check('5.2 颜色面板深色：底色深', colorPanel.bgLum !== null && colorPanel.bgLum < 0.3, `bg=${colorPanel.bg}`);
    check('5.2 颜色面板深色：无低对比文字', colorPanel.lowContrastCount === 0, JSON.stringify(colorPanel.lowContrast));
  }
  await shot('focus-colorpanel');
}
await closeTopModal();

// ─────────────────────────── ③ 完成打卡卡片（单格图 → 点一下即完成） ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await ev(`(() => {
  const A = { color: '#FF4D6D', count: 1 };
  localStorage.setItem('focusMode_pixelData', JSON.stringify([[{ color: A.color }]]));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N: 1, M: 1 }));
  localStorage.setItem('focusMode_colorCounts', JSON.stringify({ [A.color]: A }));
  localStorage.setItem('focusMode_selectedColorSystem', JSON.stringify('MARD'));
})()`);
await send('Page.navigate', { url: BASE + '/focus' });
await waitFor("!!document.querySelector('canvas')");
await sleep(800);
const canvasRect = await ev(`(()=>{const c=document.querySelector('canvas');if(!c)return null;const r=c.getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}})()`);
check('5.2 主画布可点', !!canvasRect, canvasRect ? `${canvasRect.x},${canvasRect.y}` : '没找到');
if (canvasRect) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: canvasRect.x, y: canvasRect.y, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: canvasRect.x, y: canvasRect.y, button: 'left', clickCount: 1 });
  await sleep(2800);
}
const card = await ev(PROBE(ANCHORS.completion));
check('5.2 完成打卡卡片出现', !!card && !card.notFound, card?.notFound ? JSON.stringify(card.fixed) : `bg=${card.bg}`);
if (card && !card.notFound) {
  check('5.1 完成卡片不超出视口', card.bottom <= H + 1, `bottom=${card.bottom}`);
  if (DARK) {
    check('5.2 完成卡片深色：底色深', card.bgLum !== null && card.bgLum < 0.3, `bg=${card.bg}`);
    check('5.2 完成卡片深色：无低对比文字', card.lowContrastCount === 0, JSON.stringify(card.lowContrast));
  }
  await shot('focus-completion');
}

// ─────────────────────────── ④ 工作台弹层 ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
if (!(await setFileOn('input[type=file]', IMAGE))) console.warn('⚠ 没找到文件输入框');
if (!(await waitText('横轴切割数量'))) console.warn('⚠ 上传后未进入工作台');
if (!(await waitFor("document.querySelectorAll('#color-card ul li button').length > 0"))) {
  console.warn('⚠ 色卡未渲染，工作台弹层不可比');
}

console.log('   [dbg] click 管理色板 =', await clickContains('管理色板'));
await sleep(900);
const editor = await ev(PROBE(ANCHORS.paletteEditor));
check('5.1 色板编辑器打开', !!editor && !editor.notFound, editor?.notFound ? JSON.stringify(editor.fixed) : `bg=${editor.bg}`);
if (editor && !editor.notFound) {
  check('5.1 色板编辑器关闭键 ≥36px', editor.closeH >= 36, `h=${editor.closeH}`);
  check('5.1 色板编辑器列表 overscroll-contain', editor.contain === true, `scrollers=${editor.scrollers} contain=${editor.contain}`);
  check('5.1 色板编辑器不超出视口', editor.bottom <= H + 1 && editor.top >= -1, `top=${editor.top} bottom=${editor.bottom}`);
  if (DARK) check('5.2 色板编辑器深色：无低对比文字', editor.lowContrastCount === 0, JSON.stringify(editor.lowContrast));
  await shot('workbench-palette-editor');
}
await closeTopModal();

console.log('   [dbg] click 豆库 =', await clickContains('豆库'));
await sleep(900);
const inv = await ev(PROBE(ANCHORS.inventory));
check('5.1 豆库面板打开', !!inv && !inv.notFound, inv?.notFound ? JSON.stringify(inv.fixed) : `bg=${inv.bg}`);
if (inv && !inv.notFound) {
  check('5.1 豆库关闭键 ≥36px', inv.closeH >= 36 && inv.closeW >= 36, `${inv.closeW}x${inv.closeH}`);
  check('5.1 豆库列表 overscroll-contain', inv.contain === true, `scrollers=${inv.scrollers} contain=${inv.contain}`);
  check('5.1 豆库面板不超出视口', inv.bottom <= H + 1, `bottom=${inv.bottom}`);
  if (DARK) check('5.2 豆库面板深色：无低对比文字', inv.lowContrastCount === 0, JSON.stringify(inv.lowContrast));
  await shot('workbench-inventory');
}
await closeTopModal();

// ─────────────────────────── 汇总 ───────────────────────────
check('全程无运行时异常', errors.length === 0, errors.slice(0, 3).join(' | ') || '0 条');

const failed = results.filter((r) => !r.pass);
console.log(`\n合计 ${results.length} 条，通过 ${results.length - failed.length}，失败 ${failed.length}`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  - ${f.name}${f.detail ? '  → ' + f.detail : ''}`);
}
sock.close();
child.kill();
// 清掉临时 profile
await sleep(300);
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); } catch {}
process.exit(failed.length ? 1 : 0);
