// 整站固定浅色复验：用 CDP 把浏览器伪装成「系统深色偏好」，然后从真实截图里取像素判色。
// 为什么量截图而不量 computed style：Tailwind v4 的颜色是 oklab()，computed style 读出来
// 不是 rgb，且半透明玻璃层要叠在光晕上才知道最终长什么样——只有渲染后的像素是可信的。
//
//   node verify/light-lock-check.mjs
//   APP_BASE=https://example.com node verify/light-lock-check.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import sharp from 'sharp';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_BASE || 'http://127.0.0.1:3127/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = fs.mkdtempSync(os.tmpdir() + '/lightlock-');

const child = spawn(
  CHROME,
  [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    '--remote-debugging-port=9363',
    `--user-data-dir=${profile}`,
    '--proxy-server=direct=', '--proxy-bypass-list=*',
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let ws;
for (let i = 0; i < 80; i++) {
  try {
    const l = await (await fetch('http://127.0.0.1:9363/json/list')).json();
    const p = l.find((t) => t.type === 'page');
    if (p) { ws = p.webSocketDebuggerUrl; break; }
  } catch {}
  await sleep(300);
}
if (!ws) { child.kill(); throw new Error('拿不到 Chrome DevTools 端口'); }

const sock = new WebSocket(ws);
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
const shot = async (f) => {
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(f, Buffer.from(s.data, 'base64'));
  return f;
};

await send('Page.enable');
await send('Runtime.enable');

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  → ${detail}`);
};
const lum = ([r, g, b]) => Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
const fmt = (rgb) => `rgb(${rgb.slice(0, 3).join(',')})`;

/** 从截图 PNG 里取一个点的渲染色 */
async function pixelAt(png, x, y) {
  const { data } = await sharp(png).extract({ left: Math.round(x), top: Math.round(y), width: 1, height: 1 })
    .raw().toBuffer({ resolveWithObject: true });
  return [data[0], data[1], data[2]];
}

/** 把任意 CSS 颜色（oklab / color-mix / 变量）归一化成 rgba，用画布回填读取 */
const NORMALIZER = `(function(c){const cv=document.createElement('canvas');cv.width=cv.height=1;const x=cv.getContext('2d');x.fillStyle=c;x.fillRect(0,0,1,1);const d=x.getImageData(0,0,1,1).data;return [d[0],d[1],d[2],d[3]/255];})`;

async function loadHome() {
  await send('Page.navigate', { url: APP });
  for (let i = 0; i < 120; i++) {
    if (await ev("!!document.body && document.body.innerText.includes('上传图片')")) break;
    await sleep(500);
  }
  await sleep(2500);
}

const RECTS = `(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect();
    return { x: Math.round(b.left + b.width / 2), y: Math.round(b.top + b.height / 2), w: Math.round(b.width), h: Math.round(b.height) }; };
  const header = document.querySelector('div.sticky.top-0') || document.querySelector('header');
  const btn = Array.from(document.querySelectorAll('button')).find(b => b.innerText.includes('上传图片'));
  const card = Array.from(document.querySelectorAll('h3')).find(h => h.innerText.includes('云端图纸'))?.closest('div[class*="rounded-3xl"]');
  const pill = Array.from(document.querySelectorAll('div')).find(d => d.innerText.trim() === '像素画 · 拼豆 · 图纸导出' && d.offsetHeight > 0);
  return {
    prefersDark: window.matchMedia('(prefers-color-scheme: dark)').matches,
    viewport: [window.innerWidth, window.innerHeight],
    header: r(header), btn: r(btn), card: r(card), pill: r(pill),
    btnTextColor: ${NORMALIZER}(getComputedStyle(btn).color),
    cardTitleColor: ${NORMALIZER}(getComputedStyle(Array.from(document.querySelectorAll('h3')).find(h => h.innerText.includes('云端图纸'))).color),
  };
})()`;

for (const scheme of ['dark', 'light']) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await loadHome();
  const png = await shot(`verify/light-lock-home-${scheme}.png`);
  const rect = await ev(RECTS);
  console.log(`\n[${scheme}] 取样点 ${JSON.stringify(rect)}`);

  // 取样避开左下角的 Vercel 统计角标（仅 dev 模式有，深色圆点，会被误判成页面背景）
  const pageBg = await pixelAt(png, 60, 620);
  const headerPx = rect.header ? await pixelAt(png, rect.header.x + 260, rect.header.y) : null;
  const btnPx = rect.btn ? await pixelAt(png, rect.btn.x, rect.btn.y + (rect.btn.h / 2 - 8)) : null;
  const cardPx = rect.card ? await pixelAt(png, rect.card.x, rect.card.y) : null;
  const shellPx = await pixelAt(png, 720, 880);

  if (scheme === 'dark') {
    check('深色偏好确实注入（否则本测试无意义）', rect.prefersDark === true, `matchMedia=${rect.prefersDark}`);
    check('页面背景是浅色', lum(pageBg) > 230, `左下角 ${fmt(pageBg)} 亮度=${lum(pageBg)}`);
    check('顶栏是浅色', headerPx && lum(headerPx) > 225, `${fmt(headerPx)} 亮度=${lum(headerPx)}`);
    check('内容区底部是浅色', lum(shellPx) > 225, `${fmt(shellPx)} 亮度=${lum(shellPx)}`);
    check('上传按钮是浅色表面（不再是深灰实心）', btnPx && lum(btnPx) > 225, `按钮心 ${fmt(btnPx)} 亮度=${lum(btnPx)}`);
    check('按钮文字仍是深色（浅色底上够对比）', rect.btnTextColor && lum(rect.btnTextColor) < 130, `${fmt(rect.btnTextColor)} 亮度=${lum(rect.btnTextColor)}`);
    check('玻璃卡片是浅色', cardPx && lum(cardPx) > 220, `卡片心 ${fmt(cardPx)} 亮度=${lum(cardPx)}`);
    check('卡片标题文字是深色', rect.cardTitleColor && lum(rect.cardTitleColor) < 150, `${fmt(rect.cardTitleColor)} 亮度=${lum(rect.cardTitleColor)}`);
  } else {
    check('浅色偏好下无回归', lum(pageBg) > 230 && btnPx && lum(btnPx) > 225, `背景=${fmt(pageBg)} 按钮=${fmt(btnPx)}`);
  }
}

// 画布侧：系统深色偏好下建一张空白图纸，读预览画布真实像素
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
await loadHome();
const openBlank = await ev(`(() => {
  const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.includes('空白画布'));
  if (!b) return 'no-blank-btn';
  b.click(); return 'clicked';
})()`);
await sleep(1500);
const made = await ev(`(() => {
  const b = Array.from(document.querySelectorAll('button')).filter(x => x.offsetHeight > 0 && /\\d+\\s*[×xX]\\s*\\d+/.test(x.innerText));
  if (!b.length) return null;
  b[0].click();
  return b[0].innerText.replace(/\\s+/g, ' ').trim();
})()`);
await sleep(4000);
await shot('verify/light-lock-canvas-darkpref.png');

const canvasProbe = await ev(`(() => {
  const all = Array.from(document.querySelectorAll('canvas'));
  const info = all.map(c => ({ w: c.width, h: c.height, vis: c.offsetHeight > 0 }));
  const cs = all.filter(c => c.width > 50 && c.height > 50 && c.offsetHeight > 0)
    .sort((a, b) => b.width * b.height - a.width * a.height)[0];
  if (!cs) return { err: '没找到预览画布', info };
  const ctx = cs.getContext('2d');
  const d = ctx.getImageData(Math.floor(cs.width / 2), 3, 1, 1).data;
  return { rgb: [d[0], d[1], d[2]], size: cs.width + 'x' + cs.height, count: all.length };
})()`);
console.log(`\n[canvas] 空白画布入口=${openBlank} 建图=${made} 探针=${JSON.stringify(canvasProbe)}`);
check(
  '深色偏好下预览画布按浅色绘制',
  !canvasProbe.err && lum(canvasProbe.rgb) > 200,
  canvasProbe.err ? `诊断=${JSON.stringify(canvasProbe.info)}` : `底色 ${fmt(canvasProbe.rgb)} 亮度=${lum(canvasProbe.rgb)} 画布=${canvasProbe.size}`,
);

// 其余路由 + 窄屏：整站固定浅色不该只管首页
const sweeps = [
  { route: '/gallery', w: 1440, h: 1000, dsf: 1, out: 'verify/light-lock-gallery-darkpref.png', wait: '画廊' },
  { route: '/', w: 390, h: 844, dsf: 2, out: 'verify/light-lock-home-mobile-darkpref.png', wait: '上传图片' },
];
for (const s of sweeps) {
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: s.dsf, mobile: s.w < 500 });
  await send('Page.navigate', { url: new URL(s.route, APP).href });
  for (let i = 0; i < 60; i++) {
    if (await ev(`document.body && document.body.innerText.includes('${s.wait}')`)) break;
    await sleep(500);
  }
  await sleep(2500);
  // 上一步建图纸会留下本地草稿，重进首页弹「恢复上次作品」——那层遮罩会把取样压成灰，先关掉
  await ev(`(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.trim() === '忽略'); b?.click(); return !!b; })()`);
  await sleep(900);
  const png = await shot(s.out);
  // 截图是设备像素，取样点要按 dpr 换算
  const bg = await pixelAt(png, 8 * s.dsf, (s.h - 60) * s.dsf);
  const topBar = await pixelAt(png, Math.round(s.w / 2) * s.dsf, 12 * s.dsf);
  check(
    `${s.route} @${s.w}px 深色偏好下是浅色`,
    lum(bg) > 225 && lum(topBar) > 225,
    `底部 ${fmt(bg)} 亮度=${lum(bg)}；顶部 ${fmt(topBar)} 亮度=${lum(topBar)}`,
  );
}

child.kill();
try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}

const failed = results.filter((r) => !r.pass);
console.log(`\n==== ${results.length - failed.length}/${results.length} 通过 ====`);
if (failed.length) {
  console.log('未通过：');
  failed.forEach((f) => console.log(`  - ${f.name}（${f.detail}）`));
  process.exit(1);
}
console.log('全部通过：系统深色偏好下全站仍渲染为浅色。');
