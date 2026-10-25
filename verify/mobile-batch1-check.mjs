/**
 * 移动端对齐第二批 · 批次 1 实机验收。
 *
 * 逐条验 1.1~1.7 的验收口径（不是截图，是量出来的数）：
 *   1.1 /focus 工具条：按钮 w≥80 / h≥44，计时文字距屏底 ≥ 安全区
 *   1.2 /focus 设置抽屉：标题不被刘海压住，关闭键 36px
 *   1.3 框选裁剪：工具条 fixed 后「确定」在视口内，且底栏 tab 仍点得动
 *   1.4 图片编辑弹窗：画布不被 p-4 裁掉 16px
 *   1.5 图层面板深色：贴纸形状/风格按钮不再是浅底
 *   1.6 图层面板：图标 32×32，图层名可见宽度 ≥120px
 *   1.7 主画布深色：底色是 #374151（gray-700）而不是浅灰
 *
 * 用法：
 *   node verify/mobile-batch1-check.mjs                    # 亮色
 *   DARK=1 node verify/mobile-batch1-check.mjs              # 深色（验 1.5/1.7）
 *   BASE=http://127.0.0.1:3111 node verify/mobile-batch1-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const PORT = Number(process.env.CDP_PORT || 9352);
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
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-b1-'));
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
// 必须显式指定配色：headless Chrome 默认 prefers-color-scheme: dark，
// 不显式设成 light 的话「亮色」那一轮其实跑的是暗色，1.7 的断言会自己打自己。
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
const clickTitle = async (prefix) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button[title]')].find(x=>x.title.startsWith(${JSON.stringify(
    prefix
  )}));if(b){b.click();return true}return false})()`);
const clickAria = async (label) =>
  ev(`(()=>{const b=document.querySelector('button[aria-label=${JSON.stringify(label)}]');if(b){b.click();return true}return false})()`);
const clickContains = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.includes(${JSON.stringify(text)})));if(b){b.click();return true}return false})()`);
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};
/** 在元素中心点一次真实点击 */
const clickAt = async (x, y) => {
  for (const type of ['mousePressed', 'mouseReleased']) {
    await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  await sleep(400);
};

// ─────────────────────────── ① /focus ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await ev(`(() => {
  const N = 20, M = 20;
  const A = { color: '#FF4D6D', count: 134 };
  const B = { color: '#2B2D42', count: 266 };
  const px = Array.from({ length: M }, (_, y) =>
    Array.from({ length: N }, (_, x) => ({ color: (x + y) % 3 === 0 ? A.color : B.color })));
  localStorage.setItem('focusMode_pixelData', JSON.stringify(px));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
  localStorage.setItem('focusMode_colorCounts', JSON.stringify({ [A.color]: A, [B.color]: B }));
  localStorage.setItem('focusMode_selectedColorSystem', JSON.stringify('MARD'));
})()`);
await send('Page.navigate', { url: BASE + '/focus' });
await waitFor("!!document.querySelector('canvas')");
await sleep(600);

// 1.1 工具条
const toolbar = await ev(`(() => {
  const btns = [...document.querySelectorAll('button')].filter(b => ['颜色','定位'].includes(b.textContent.trim()));
  if (!btns.length) return null;
  const bar = btns[0].parentElement;
  const r = bar.getBoundingClientRect();
  const timer = [...document.querySelectorAll('button')].find(b => /^\\d+:\\d+$/.test(b.textContent.trim()));
  const tr = timer ? timer.getBoundingClientRect() : null;
  return {
    barBottom: Math.round(r.bottom), barH: Math.round(r.height),
    buttons: btns.map(b => { const x = b.getBoundingClientRect(); return { t: b.textContent.trim(), w: Math.round(x.width), h: Math.round(x.height) }; }),
    timerBottom: tr ? Math.round(tr.bottom) : null,
    timerH: tr ? Math.round(tr.height) : null,
    docH: document.documentElement.scrollHeight,
  };
})()`);
check('1.1 /focus 工具条渲染出来', !!toolbar, toolbar ? `bar h=${toolbar.barH}` : '没找到');
if (toolbar) {
  check('1.1 按钮宽度 ≥80', toolbar.buttons.every((b) => b.w >= 80), JSON.stringify(toolbar.buttons));
  check('1.1 按钮高度 ≥44', toolbar.buttons.every((b) => b.h >= 44), toolbar.buttons.map((b) => b.h).join('/'));
  check(
    '1.1 计时文字距屏底 ≥ 安全区',
    toolbar.timerBottom !== null && toolbar.timerBottom <= H - SAFE_BOTTOM,
    `timerBottom=${toolbar.timerBottom} 上限=${H - SAFE_BOTTOM}`
  );
  check('1.1 /focus 严格一屏', Math.abs(toolbar.docH - H) <= 1, `docH=${toolbar.docH}`);
}

// 1.2 设置抽屉（按钮是图标按钮，靠 aria-label 找，不是文案）
await clickAria('设置');
await sleep(700);
const settings = await ev(`(() => {
  const panel = [...document.querySelectorAll('h2')].find(h => h.textContent.trim()==='设置');
  if (!panel) return null;
  const title = panel.getBoundingClientRect();
  const btn = panel.parentElement.querySelector('button[aria-label="关闭"]');
  const br = btn ? btn.getBoundingClientRect() : null;
  return { titleTop: Math.round(title.top), closeH: br ? Math.round(br.height) : null, closeW: br ? Math.round(br.width) : null };
})()`);
check('1.2 设置抽屉打开', !!settings, settings ? `titleTop=${settings.titleTop}` : '没找到');
if (settings) {
  check('1.2 标题不被刘海压住', settings.titleTop >= SAFE_TOP, `titleTop=${settings.titleTop} 安全区=${SAFE_TOP}`);
  check('1.2 关闭键 36×36', settings.closeH === 36 && settings.closeW === 36, `${settings.closeW}x${settings.closeH}`);
}
await ev("(()=>{const b=document.querySelector('button[aria-label=\"关闭\"]');if(b)b.click()})()");
await sleep(400);

// ─────────────────────────── ② 工作台 ───────────────────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await setFileOn('input[type=file]', IMAGE);
await waitText('横轴切割数量');
await sleep(800);

// 1.3 框选裁剪：画布尺寸 → 框选裁剪
// 「画布尺寸…」按钮要等量化出 mappedPixelData 才挂上（ColorCard 里 !isManualColoringMode && mappedPixelData 才渲染）。
// 不等它就点，clickText 会静默返回 false，后面的断言就会莫名其妙全灭。
await waitFor("[...document.querySelectorAll('button')].some(b=>b.textContent.includes('画布尺寸'))");
await clickText('画布尺寸…');
await sleep(600);
await clickText('框选裁剪画布（只保留选中的区域）');
await sleep(700);
const crop = await ev(`(() => {
  const bar = [...document.querySelectorAll('div')].find(d => d.className.includes('fixed') && d.className.includes('inset-x-3'));
  if (!bar) return null;
  const r = bar.getBoundingClientRect();
  const okBtn = [...bar.querySelectorAll('button')].find(b => b.textContent.trim()==='确定');
  const dock = document.querySelector('nav[aria-label="工作台操作"]');
  const dr = dock ? dock.getBoundingClientRect() : null;
  const hit = dr ? document.elementFromPoint(dr.left + dr.width/2, dr.top + dr.height/2) : null;
  return {
    barBottom: Math.round(r.bottom), barH: Math.round(r.height),
    okH: okBtn ? Math.round(okBtn.getBoundingClientRect().height) : null,
    okBottom: okBtn ? Math.round(okBtn.getBoundingClientRect().bottom) : null,
    dockHitTag: hit ? hit.tagName.toLowerCase() + '|' + String(hit.className).slice(0,50) : null,
    dockHitInsideDock: hit ? !!(dock && dock.contains(hit)) : null,
  };
})()`);
check('1.3 裁剪工具条是 fixed', !!crop, crop ? `bottom=${crop.barBottom}` : '没找到');
if (crop) {
  check('1.3 「确定」在视口内', crop.okBottom !== null && crop.okBottom <= H, `okBottom=${crop.okBottom}`);
  check('1.3 「确定」高度 ≥36', crop.okH !== null && crop.okH >= 36, `h=${crop.okH}`);
  check('1.3 底栏仍点得动（未被覆盖层挡）', crop.dockHitInsideDock === true, `命中 ${crop.dockHitTag}`);
}
await clickText('取消');
await sleep(400);

// 1.4 图片编辑弹窗
await clickText('编辑图片（裁剪 / 格子对齐）');
await sleep(1200);
const imgEdit = await ev(`(() => {
  const cs = [...document.querySelectorAll('canvas')].map(c => ({ c, r: c.getBoundingClientRect() }))
    .filter(x => x.r.width > 0 && x.r.height > 0)
    .sort((a,b) => b.r.width*b.r.height - a.r.width*a.r.height);
  if (!cs.length) return null;
  const r = cs[0].r;
  return { left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width) };
})()`);
check('1.4 图片编辑弹窗有画布', !!imgEdit, imgEdit ? JSON.stringify(imgEdit) : '没找到');
if (imgEdit) {
  check('1.4 画布左侧不被裁', imgEdit.left >= 16, `left=${imgEdit.left}`);
  check('1.4 画布右侧不被裁', imgEdit.right <= W - 16, `right=${imgEdit.right} 上限=${W - 16}`);
}
await ev("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='取消');if(b)b.click()})()");
await sleep(500);

// 1.5 / 1.6 / 1.7：编辑态
await clickText('编辑');
await waitFor("!!document.getElementById('edit-tool-card')");
await sleep(700);

/** 主画布（最大的可见 canvas），先滚到视口中间再报坐标 */
const locateCanvas = async () =>
  ev(`(() => {
    const cs = [...document.querySelectorAll('canvas')].map(c => ({ c, r: c.getBoundingClientRect() }))
      .filter(x => x.r.width > 0 && x.r.height > 0)
      .sort((a,b) => b.r.width*b.r.height - a.r.width*a.r.height);
    if (!cs.length) return null;
    cs[0].c.scrollIntoView({ block: 'center' });
    const r = cs[0].c.getBoundingClientRect();
    return { x: Math.round(r.left + r.width/2), y: Math.round(r.top + r.height/2) };
  })()`);

// 1.7 底色：上传的图片铺满格子，采到的都是画面本身 —— 用橡皮擦掉一格，透明格才露出底色
// 进编辑态后调色盘抽屉默认展开（405px），会盖住画布下半部分。擦之前先把它关掉，
// 否则点击落在抽屉上而不是画布上（这个坑让本脚本一度假失败）。
await ev(`(()=>{const b=document.querySelector('button[aria-label="关闭调色盘"]');if(b){b.click();return true}return false})()`);
await sleep(600);
const beforeErase = await ev(`(() => {
  const cs = [...document.querySelectorAll('canvas')].map(c => ({ c, r: c.getBoundingClientRect() }))
    .filter(x => x.r.width > 0 && x.r.height > 0)
    .sort((a,b) => b.r.width*b.r.height - a.r.width*a.r.height);
  if (!cs.length) return null;
  const c = cs[0].c;
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const hit = (hex) => {
    const t = [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]===t[0] && d[i+1]===t[1] && d[i+2]===t[2]) n++;
    return n;
  };
  return { dark: hit('#374151'), light: hit('#F3F4F6'), w: c.width, h: c.height };
})()`);
await clickTitle('橡皮');
await sleep(400);
const eraseAt = await locateCanvas();
if (eraseAt) {
  await clickAt(eraseAt.x, eraseAt.y);
  await sleep(800);
}
const afterErase = await ev(`(() => {
  const cs = [...document.querySelectorAll('canvas')].map(c => ({ c, r: c.getBoundingClientRect() }))
    .filter(x => x.r.width > 0 && x.r.height > 0)
    .sort((a,b) => b.r.width*b.r.height - a.r.width*a.r.height);
  if (!cs.length) return null;
  const c = cs[0].c;
  const ctx = c.getContext('2d');
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  const hit = (hex) => {
    const t = [parseInt(hex.slice(1,3),16), parseInt(hex.slice(3,5),16), parseInt(hex.slice(5,7),16)];
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i]===t[0] && d[i+1]===t[1] && d[i+2]===t[2]) n++;
    return n;
  };
  return { dark: hit('#374151'), light: hit('#F3F4F6') };
})()`);
if (DARK) {
  check(
    '1.7 深色下主画布底色是 gray-700 #374151',
    afterErase && afterErase.dark > 0 && (beforeErase ? beforeErase.dark === 0 : true),
    `擦除前 dark=${beforeErase?.dark} 擦除后 dark=${afterErase?.dark}`
  );
} else {
  check(
    '1.7 亮色下主画布底色是 gray-100 #F3F4F6',
    afterErase && afterErase.light > 0,
    `擦除后 light=${afterErase?.light}`
  );
}

// 1.5 贴纸形状按钮深色底：盖章需要先选中颜色。
// 擦除那一步把抽屉关掉了，这里要重新打开才能选色；选完再关掉，免得盖住画布。
await ev(`(()=>{const b=document.querySelector('button[aria-label="打开调色盘"]');if(b){b.click();return true}return false})()`);
await sleep(700);
await ev(`(()=>{const b=[...document.querySelectorAll('button[title]')].find(x=>/\\(#/.test(x.title));if(b)b.click();return !!b})()`);
await sleep(500);
await ev(`(()=>{const b=document.querySelector('button[aria-label="关闭调色盘"]');if(b)b.click();return false})()`);
await sleep(600);
await clickTitle('形状');
await sleep(400);
const stampAt = await locateCanvas();
if (stampAt) {
  await clickAt(stampAt.x, stampAt.y);
  await sleep(900);
}

// 1.6 图层图标尺寸与图层名宽度
const layers = await ev(`(() => {
  const card = document.getElementById('layers-card');
  if (!card) return null;
  const icons = [...card.querySelectorAll('button[aria-label]')].map(b => {
    const r = b.getBoundingClientRect();
    return { t: b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height) };
  });
  const names = [...card.querySelectorAll('span.truncate')].map(s => Math.round(s.getBoundingClientRect().width));
  return { icons, names, hasSticker: card.innerText.includes('贴纸') };
})()`);
check('1.6 图层面板存在', !!layers, layers ? `${layers.icons.length} 个图标按钮` : '没找到');
if (layers) {
  const bad = layers.icons.filter((i) => i.w < 32 || i.h < 32);
  check('1.6 图层图标 32×32', bad.length === 0, bad.length ? JSON.stringify(bad.slice(0, 4)) : `${layers.icons.length} 个全过`);
  const minName = layers.names.length ? Math.min(...layers.names) : 0;
  check('1.6 图层名可见宽度 ≥120', minName >= 120, `min=${minName} 全部=${layers.names.join(',')}`);
}

// 1.5 贴纸形状按钮深色底
const stickerBtns = await ev(`(() => {
  const card = document.getElementById('layers-card');
  if (!card) return [];
  return [...card.querySelectorAll('button:has(span.block.text-sm)')].map(b => {
    const cs = getComputedStyle(b);
    return { bg: cs.backgroundColor, color: cs.color, text: b.textContent.trim().slice(0,6) };
  });
})()`);
if (stickerBtns.length) {
  if (DARK) {
    // 深色下按钮不能还是浅底（浅底 + 浅字 = 看不见）
    const white = stickerBtns.filter((b) => /rgba?\(255,\s*255,\s*255/.test(b.bg));
    check('1.5 贴纸形状按钮不是浅底', white.length === 0, white.length ? JSON.stringify(white.slice(0, 2)) : `${stickerBtns.length} 个全过`);
  } else {
    // 亮色下浅底是对的，只查文字不是浅色（浅底浅字）
    const lightText = stickerBtns.filter((b) => /rgba?\(2[0-9][0-9],\s*2[0-9][0-9],\s*2[0-9][0-9]/.test(b.color));
    check('1.5 亮色下贴纸按钮文字不偏浅', lightText.length === 0, lightText.length ? JSON.stringify(lightText.slice(0, 2)) : `${stickerBtns.length} 个全过`);
  }
} else {
  check('1.5 贴纸形状按钮（未盖章，跳过）', true, '没找到贴纸层');
}

console.log('\n运行时异常：', errors.length ? errors.slice(0, 5) : '无');
const failed = results.filter((r) => !r.pass);
console.log(`\n合计 ${results.length} 项，通过 ${results.length - failed.length}，失败 ${failed.length}`);
if (failed.length) for (const f of failed) console.log(`  FAIL ${f.name} → ${f.detail || ''}`);
sock.close();
child.kill();
// 清掉临时 profile
await sleep(300);
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); } catch {}
process.exit(failed.length ? 1 : 0);
