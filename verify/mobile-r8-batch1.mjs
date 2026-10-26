/**
 * 第八轮 · 批次 1 验收：三个阻断级 bug。
 *
 * 验的是「量出来的数」，不是截图：
 *   1.1 弹窗打开时调色盘 / 放大镜必须不渲染（原来 z-[60] 压住 z-50 的弹窗，
 *       「生成图纸」的 elementFromPoint 命中的是调色盘颜色网格，按钮点不动）。
 *       桌面 1440 同样要验——z-[60] 与 isMobile 无关，桌面也中招。
 *   1.2 手机进编辑态调色盘默认收起（原来 useState(true)，320 下盖住 82% 画布）。
 *   1.3 <1024 调色盘是贴底整宽抽屉，且浮在底栏之上。
 *   1.4 关闭键命中区达标：下载设置 ≥44（36 视觉 + ::after 撑开）、调色盘 ≥44。
 *
 * 用法：
 *   node verify/mobile-r8-batch1.mjs
 *   BASE=http://127.0.0.1:5180 node verify/mobile-r8-batch1.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9353);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMG || 'verify/sample-gradient.png';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-r8b1-'));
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
  await send('Emulation.setSafeAreaInsetsOverride', {
    insets: { top: 0, left: 0, bottom: safeBottom, right: 0 },
  });
};

const waitFor = async (expr, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};
const clickText = async (text, last = false) =>
  ev(`(()=>{const all=[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()===${JSON.stringify(
    text
  )});const b=${last ? 'all[all.length-1]' : 'all[0]'};if(b){b.click();return true}return false})()`);
const clickAria = async (label) =>
  ev(`(()=>{const b=document.querySelector('button[aria-label=${JSON.stringify(label)}]');if(b){b.click();return true}return false})()`);
const setFileOn = async (selector, file) => {
  // 刚导航完时 DOM 代理的节点树可能还没就绪，querySelector 会拿到空 nodeId。
  // 实测偶发（同一脚本上一次跑通、下一次拿不到），所以重试几次再判失败。
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await send('DOM.getDocument', { depth: -1 });
    const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
    if (picked?.nodeId) {
      await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
      return true;
    }
    await sleep(300);
  }
  return false;
};

/** 命中区尺寸（含 ::after 伪元素撑开的可点区域） */
const HIT = (sel) => `(() => {
  const b = document.querySelector(${JSON.stringify(sel)});
  if (!b) return null;
  const r = b.getBoundingClientRect();
  let w = r.width, h = r.height;
  try {
    const cs = getComputedStyle(b, '::after');
    if (cs && cs.content && cs.content !== 'none' && cs.position === 'absolute') {
      const n = (v) => (Number.isNaN(v) ? 0 : v);
      const t = n(parseFloat(cs.top)), rt = n(parseFloat(cs.right));
      const bt = n(parseFloat(cs.bottom)), lf = n(parseFloat(cs.left));
      w += Math.max(0, -lf) + Math.max(0, -rt);
      h += Math.max(0, -t) + Math.max(0, -bt);
    }
  } catch (e) {}
  return { w: Math.round(w), h: Math.round(h), vw: Math.round(r.width), vh: Math.round(r.height) };
})()`;

const BOX = (sel) => `(() => {
  const b = document.querySelector(${JSON.stringify(sel)});
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left),
           right: Math.round(r.right), w: Math.round(r.width), h: Math.round(r.height),
           z: getComputedStyle(b).zIndex, pos: getComputedStyle(b).position };
})()`;

/** 上传图片 → 等工作台 → 切编辑态 */
const enterEdit = async () => {
  await send('Page.navigate', { url: BASE + '/' });
  const hydrated = await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
  await sleep(600);
  if (!(await setFileOn('input[type=file]', IMAGE))) {
    // 排查用：把页面实际状态打出来，别只留一句「没找到」
    const dbg = await ev(`JSON.stringify({
      hydrated: document.documentElement.getAttribute('data-app-hydrated'),
      inputs: document.querySelectorAll('input').length,
      files: document.querySelectorAll('input[type=file]').length,
      url: location.href,
      text: (document.body.innerText || '').replace(/\\n+/g, ' | ').slice(0, 120),
    })`);
    console.warn('⚠ 没找到文件输入框：', hydrated ? '' : '(未水合) ', dbg);
    return false;
  }
  const ok = await waitFor(
    // 不能用「横轴切割数量」：手机上那张卡默认 max-lg:hidden，innerText 读不到 display:none。
    "!!document.querySelector('canvas') && !!document.querySelector('[data-dock-drawer]')",
    120
  );
  if (!ok) return false;
  await sleep(800);
  await clickText('编辑');
  await sleep(1000);
  return true;
};

// ───────────────────────── 阶段 A：390×844 手机 ─────────────────────────
await setViewport(390, 844, true, 34);
check('A0 上传图片进入工作台并切到编辑态', await enterEdit());

// A1 默认收起
const paletteInitial = await ev("!!document.querySelector('[data-floating-palette]')");
check('1.2 手机进编辑态调色盘默认收起', paletteInitial === false, `present=${paletteInitial}`);

// A2 打开调色盘（底栏「色板」tab）
await clickText('色板');
await sleep(700);
let pbox = await ev(BOX('[data-floating-palette]'));
check('1.2 点「色板」能打开调色盘', !!pbox, pbox ? `${pbox.w}×${pbox.h} z=${pbox.z}` : '没打开');

// A3 形态：贴底整宽抽屉（<1024）
if (pbox) {
  const sheet = pbox.left <= 9 && pbox.right >= 381 && pbox.w > 300;
  check('1.3 <1024 调色盘是贴底整宽抽屉', sheet, `left=${pbox.left} right=${pbox.right} w=${pbox.w}`);
  check(
    '1.3 调色盘浮在底栏之上（底部留缝 ≥8）',
    pbox.bottom <= 844 - 34 - 64 - 8 + 2,
    `bottom=${pbox.bottom} 底栏顶边≈${844 - 34 - 64}`
  );
  check('1.3 调色盘高度 ≤55dvh', pbox.h <= Math.round(844 * 0.55) + 2, `h=${pbox.h} 上限=${Math.round(844 * 0.55)}`);
}

// A4 激活调色盘（点一下变 z-[60]）后打开下载设置 → 必须消失
const palBefore = await ev(BOX('[data-floating-palette]'));
await clickText('下载', true);
await sleep(800);
const modalOpen = await ev("!!document.querySelector('button[aria-label=\"关闭\"]')");
check('A4 下载设置打开', modalOpen === true);
const palWhileModal = await ev("!!document.querySelector('[data-floating-palette]')");
check('1.1 弹窗打开时调色盘不渲染', palWhileModal === false, `present=${palWhileModal}`);

// A5 弹窗内滚到底，「生成图纸」必须真的点得到
const gen = await ev(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '生成图纸');
  if (!btn) return { found: false };
  btn.scrollIntoView({ block: 'center' });
  const r = btn.getBoundingClientRect();
  const cx = Math.round(r.left + r.width / 2), cy = Math.round(r.top + r.height / 2);
  const hit = document.elementFromPoint(cx, cy);
  return {
    found: true,
    rect: { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) },
    inViewport: r.top >= 0 && r.bottom <= innerHeight + 1,
    hitsSelf: !!hit && (hit === btn || btn.contains(hit)),
    hitTag: hit ? hit.tagName.toLowerCase() + '.' + String(hit.className).slice(0, 40) : null,
  };
})()`);
check('1.1 弹窗里找到「生成图纸」', gen?.found === true, gen?.found ? JSON.stringify(gen.rect) : '没找到');
if (gen?.found) {
  check('1.1 「生成图纸」中心点命中按钮自身', gen.hitsSelf === true, `命中 ${gen.hitTag}`);
  check('1.1 「生成图纸」在视口内', gen.inViewport === true, `${gen.rect.top}..${gen.rect.bottom}`);
}

// A6 关闭键命中区
const closeHit = await ev(HIT('button[aria-label="关闭"]'));
check('1.4 下载设置关闭键命中区 ≥44', closeHit && closeHit.w >= 44 && closeHit.h >= 44, closeHit ? `${closeHit.w}×${closeHit.h}（视觉 ${closeHit.vw}×${closeHit.vh}）` : '没找到');

// A7 关掉弹窗，调色盘恢复
await clickAria('关闭');
await sleep(700);
const palBack = await ev("!!document.querySelector('[data-floating-palette]')");
check('1.1 弹窗关闭后调色盘恢复', palBack === true, `present=${palBack}`);

// 注意：`aria-label="关闭调色盘"` 有两个——EditToolPanel 里那个是「打开/关闭调色盘」开关（本来就 44），
// 要验的是调色盘标题栏里的那个，必须限定在 [data-floating-palette] 内。
const palClose = await ev(HIT('[data-floating-palette] button[aria-label="关闭调色盘"]'));
check('1.4 调色盘关闭键命中区 ≥44', palClose && palClose.w >= 44 && palClose.h >= 44, palClose ? `${palClose.w}×${palClose.h}（视觉 ${palClose.vw}×${palClose.vh}）` : '没找到');
if (process.env.DEBUG) {
  console.log('  debug:', await ev(`(() => {
    const b = document.querySelector('[data-floating-palette] button[aria-label="关闭调色盘"]');
    const r = b.getBoundingClientRect();
    const cs = getComputedStyle(b);
    return JSON.stringify({ cls: b.className, w: r.width, h: r.height, cw: cs.width, ch: cs.height,
      after: getComputedStyle(b, '::after').content });
  })()`));
}

// ───────────────────────── 阶段 B：320×568 窄屏 ─────────────────────────
await setViewport(320, 568, true, 0);
check('B0 320 下重新进入编辑态', await enterEdit());
const paletteAt320 = await ev("!!document.querySelector('[data-floating-palette]')");
check('1.2 320 下进编辑态调色盘默认收起', paletteAt320 === false, `present=${paletteAt320}`);
const canvasAt320 = await ev(`(() => {
  // 页面上不止一个 canvas（小地图也有），取面积最大的那个＝主画布
  const all = [...document.querySelectorAll('canvas')].map((el) => {
    const r = el.getBoundingClientRect();
    return { el, w: Math.round(r.width), h: Math.round(r.height), area: r.width * r.height };
  }).filter((c) => c.area > 0).sort((a, b) => b.area - a.area);
  if (!all.length) return null;
  const main = all[0];
  const scroll = main.el.closest('div');
  return {
    canvasH: main.h,
    canvasW: main.w,
    canvases: all.length,
    scrollH: scroll ? Math.round(scroll.getBoundingClientRect().height) : null,
  };
})()`);
check('1.2 320 下画布可见高度 ≥288', canvasAt320 && canvasAt320.canvasH >= 288, JSON.stringify(canvasAt320));

// ───────────────────────── 阶段 C：1440×900 桌面 ─────────────────────────
await setViewport(1440, 900, false, 0);
check('C0 1440 下重新进入编辑态', await enterEdit());
const deskPalette = await ev(BOX('[data-floating-palette]'));
check('C1 桌面进编辑态调色盘仍默认展开', !!deskPalette, deskPalette ? `${deskPalette.w}×${deskPalette.h}` : '没打开');
if (deskPalette) {
  check('C1 桌面调色盘仍是可拖动的 280px 浮窗', deskPalette.w === 280 && deskPalette.pos === 'fixed', `w=${deskPalette.w} pos=${deskPalette.pos}`);
}
// 点一下让它变 z-[60]，再开弹窗
await ev(`(()=>{const p=document.querySelector('[data-floating-palette]');if(p){p.click();return true}return false})()`);
await sleep(400);
const zAfter = await ev("getComputedStyle(document.querySelector('[data-floating-palette]')).zIndex");
await ev(`(()=>{const b=[...[...document.querySelectorAll('button')].filter(x=>x.textContent.trim()==='下载')].pop();if(b){b.click();return true}return false})()`);
await sleep(900);
const deskPalWhileModal = await ev("!!document.querySelector('[data-floating-palette]')");
check('1.1 桌面弹窗打开时调色盘同样不渲染', deskPalWhileModal === false, `z 激活后=${zAfter} present=${deskPalWhileModal}`);

const deskGen = await ev(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === '生成图纸');
  if (!btn) return { found: false };
  btn.scrollIntoView({ block: 'center' });
  const r = btn.getBoundingClientRect();
  const hit = document.elementFromPoint(Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2));
  return { found: true, hitsSelf: !!hit && (hit === btn || btn.contains(hit)), hitTag: hit ? hit.tagName.toLowerCase() : null };
})()`);
check('1.1 桌面「生成图纸」中心点命中按钮自身', deskGen?.hitsSelf === true, `命中 ${deskGen?.hitTag}`);

// ───────────────────────── 汇总 ─────────────────────────
if (errors.length) console.log('\n⚠ 页面异常：', errors.slice(0, 5).join('\n'));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
fs.writeFileSync('verify/mobile-r8-batch1.json', JSON.stringify(results, null, 2));

// 收尾：先关连接再杀进程，最后删临时 profile（每个约 50MB）
try { sock.close(); } catch {}
child.kill();
await sleep(1200);
for (let i = 0; i < 10; i++) {
  try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true }); break; } catch { await sleep(400); }
}
process.exit(failed.length ? 1 : 0);
