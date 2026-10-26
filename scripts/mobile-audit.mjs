/**
 * 手机端体检（移动端对齐第二批 · 批次 0）。
 *
 * 一次跑完四个场景，把「看着还行」换成能比对的数字：
 *   ① 静态页：落地页 / 画廊 / 404
 *   ② /focus：先播种再导航（顺序反了会跳回首页，测到的全是假的）
 *   ③ 工作台：上传图片进工作台
 *   ④ 工作台编辑态：点「编辑」进手绘模式
 *
 * 输出：verify/mobile-audit.json（含每个 <32px 按钮的明细）+ 控制台摘要。
 *
 * 用法：
 *   npm run dev                                    # 另开终端
 *   node scripts/mobile-audit.mjs                  # 390×844，底部安全区 34
 *   W=320 H=640 node scripts/mobile-audit.mjs      # 窄屏
 *   SAFE_TOP=34 node scripts/mobile-audit.mjs      # 验刘海压标题
 *   DARK=1 SHOT=1 node scripts/mobile-audit.mjs    # 深色 + 存图
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:3000';
const PORT = Number(process.env.CDP_PORT || 9351);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.env.OUT || 'verify/mobile-audit.json';
const IMG = process.env.IMG || 'verify/sample-gradient.png';
const W = Number(process.env.W || 390);
const H = Number(process.env.H || 844);
const SAFE_TOP = Number(process.env.SAFE_TOP || 0);
const SAFE_BOTTOM = Number(process.env.SAFE_BOTTOM || 34);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 本机代理口在监听才带代理参数，否则 headless 连本机都会卡住 */
const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});

// Chrome 的 profile 目录必须显式清理：单次 60~75MB，跑十几轮就能吃满 C 盘。
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-audit-'));

/** 尽力删除 profile 目录。Windows 下 Chrome 退出后仍会短暂占用文件，所以要重试。 */
async function cleanupProfile() {
  for (let i = 0; i < 8; i++) {
    try {
      fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 2 });
      return;
    } catch {
      await sleep(400);
    }
  }
}

const chromeArgs = [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${profileDir}`,
  `--window-size=${W},${H}`,
  'about:blank',
];
if (proxyAlive) {
  chromeArgs.unshift('--proxy-bypass-list=127.0.0.1;localhost');
  chromeArgs.unshift('--proxy-server=http://127.0.0.1:59656');
}
const child = spawn(CHROME, chromeArgs, { stdio: 'ignore' });

// Ctrl-C 中断时也要清，否则半途退出又会留一个 70MB 的 profile
process.on('SIGINT', () => {
  try { child.kill(); } catch {}
  try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 1 }); } catch {}
  process.exit(130);
});

let wsUrl;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(250);
}
if (!wsUrl) {
  console.error('连不上 Chrome 调试端口');
  child.kill();
  await cleanupProfile();
  process.exit(1);
}

const sock = new WebSocket(wsUrl);
let id = 0;
const pend = new Map();
let errors = [];
await new Promise((res, rej) => {
  sock.addEventListener('open', res);
  sock.addEventListener('error', rej);
});
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') {
    errors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    errors.push('console.error: ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160));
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
// 不显式设成 light 的话「亮色基线」其实是暗色。
await send('Emulation.setEmulatedMedia', {
  features: [{ name: 'prefers-color-scheme', value: process.env.DARK === '1' ? 'dark' : 'light' }],
});

/** 等应用自己的水合标记，不用固定 sleep（固定 sleep 是 T-28 竞态的根因） */
const waitHydrated = async () => {
  for (let i = 0; i < 120; i++) {
    const ok = await ev(
      "document.documentElement.getAttribute('data-app-hydrated')==='true'&&document.querySelectorAll('button').length>3"
    );
    if (ok) return true;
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
const waitFor = async (expr, tries = 120) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};
const clickText = async (text) =>
  ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(
      text
    )});if(b){b.click();return true}return false})()`
  );
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};

const PROBE = `(() => {
  const box = (el) => { if (!el) return null; const b = el.getBoundingClientRect();
    return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left),
             right: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
  const de = document.documentElement;
  const sw = de.scrollWidth, cw = de.clientWidth;
  const offenders = sw > cw ? [...document.querySelectorAll('body *')]
    .filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > cw + 1 || b.left < -1); })
    .slice(0, 10).map((e) => e.tagName.toLowerCase() + '|' + String(e.className).slice(0, 70)) : [];
  // 触控尺寸：只统计可见且未禁用的按钮，命中的把文案带出来。
  // 命中区要算上 ::after 伪元素：有些按钮用 after:-inset-* 把可点区域撑大
  // （「回到首页」四色圆点只有 19×19，但伪元素把命中区扩到 35×43），
  // 只量 getBoundingClientRect 会把它误报成小按钮。
  const hitBox = (b) => {
    const r = b.getBoundingClientRect();
    let h = r.height, w = r.width;
    try {
      const cs = getComputedStyle(b, '::after');
      if (cs && cs.content && cs.content !== 'none' && cs.position === 'absolute') {
        const t = parseFloat(cs.top), rt = parseFloat(cs.right);
        const bt = parseFloat(cs.bottom), lf = parseFloat(cs.left);
        const neg = [t, rt, bt, lf].filter((v) => !Number.isNaN(v) && v < 0);
        if (neg.length) {
          const growX = Math.max(0, -Math.min(...neg.filter((v) => v === lf || v === rt)), 0);
          const growY = Math.max(0, -Math.min(...neg.filter((v) => v === t || v === bt)), 0);
          w = r.width + growX * 2;
          h = r.height + growY * 2;
        }
      }
    } catch {}
    return { w: Math.round(w), h: Math.round(h) };
  };
  const small = [...document.querySelectorAll('button')]
    .filter((b) => !b.disabled && b.getBoundingClientRect().width > 0)
    .map((b) => {
      const r = b.getBoundingClientRect();
      const hit = hitBox(b);
      return { h: Math.round(r.height), w: Math.round(r.width), hitH: hit.h, hitW: hit.w,
               t: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 14) };
    })
    .filter((x) => x.hitH < 32 || x.hitW < 32);
  // 按所属卡片分组：总数会被「色号行」这类有意保留的组件淹没，分解后才看得出逐批下降
  const sectionOf = (b) => {
    let n = b;
    while (n && n !== document.body) {
      if (n.id) return n.id;
      n = n.parentElement;
    }
    return 'other';
  };
  const smallBySection = {};
  for (const b of [...document.querySelectorAll('button')]) {
    if (b.disabled) continue;
    const r = b.getBoundingClientRect();
    if (r.width <= 0) continue;
    const hit = hitBox(b);
    if (hit.h >= 32 && hit.w >= 32) continue;
    const k = sectionOf(b);
    smallBySection[k] = (smallBySection[k] || 0) + 1;
  }
  // 主画布：取面积最大的可见 canvas（页面上可能有缩略图/隐藏画布排在前面）
  const canvases = [...document.querySelectorAll('canvas')]
    .map((c) => ({ c, r: c.getBoundingClientRect() }))
    .filter((x) => x.r.width > 0 && x.r.height > 0)
    .sort((a, b) => b.r.width * b.r.height - a.r.width * a.r.height);
  const mainCanvas = canvases.length ? box(canvases[0].c) : null;
  return { url: location.pathname, docH: de.scrollHeight, sw, cw,
    header: box(document.querySelector('header')),
    footer: box(document.querySelector('footer')),
    dock: box(document.querySelector('nav[aria-label="工作台操作"]')),
    mainCanvas,
    offenders, small, smallBySection };
})()`;

const results = [];
const snap = async (route) => {
  const data = await ev(PROBE);
  results.push({ route, ...data, errors: [...errors] });
  if (process.env.SHOT) {
    fs.mkdirSync('verify', { recursive: true });
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`verify/audit${route.replace(/\//g, '-') || '-home'}.png`, Buffer.from(shot.data, 'base64'));
  }
};

// ① 静态页
for (const route of ['/', '/gallery', '/not-found']) {
  errors = [];
  await send('Page.navigate', { url: BASE + route });
  await waitHydrated();
  await snap(route);
}

// ② /focus：必须先在同源页播种再导航。
//    focus/page.tsx:169,173 在无数据/解析失败时 window.location.href='/'，
//    而 colorCounts 形状必须是 { [hex]: { color, count } }，否则 getColorKeyByHex(undefined) 抛错。
errors = [];
await send('Page.navigate', { url: BASE + '/' });
await waitHydrated();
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
  return 'seeded';
})()`);
await send('Page.navigate', { url: BASE + '/focus' });
await waitHydrated();
if (!(await ev("!!document.querySelector('canvas')"))) {
  console.warn('⚠ /focus 没渲染出画布，结果不可信（检查 colorCounts 形状）');
}
await snap('/focus');

// ③ 工作台：上传图片 → 等「横轴切割数量」出现
errors = [];
await send('Page.navigate', { url: BASE + '/' });
await waitHydrated();
if (!(await setFileOn('input[type=file]', IMG))) console.warn('⚠ 没找到文件输入框');
if (!(await waitText('横轴切割数量'))) console.warn('⚠ 上传后未进入工作台，请确认 verify/sample-gradient.png 存在');
// 色卡色号行是量化完成后才渲染的。不等它就采样，docH / 画布尺寸 / 小按钮数都会随机漂
// （批次 5 复核时发现：同一份代码两次采样差 630px，原因是采样点落在量化完成前后）。
if (!(await waitFor("document.querySelectorAll('#color-card ul li button').length > 0"))) {
  console.warn('⚠ 色卡色号未渲染，本次工作台数据不可比');
}
await snap('workbench');

// ④ 工作台编辑态：点「编辑」→ 等工具卡出现
errors = [];
await clickText('编辑');
await waitFor("!!document.getElementById('edit-tool-card')");
await snap('workbench/edit');

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(results, null, 2));
console.log(
  JSON.stringify(
    results.map((r) => ({
      route: r.route,
      url: r.url,
      docH: r.docH,
      hOverflow: r.sw > r.cw,
      header: r.header?.h,
      dockTop: r.dock?.top,
      footer: r.footer?.bottom,
      canvas: r.mainCanvas ? `${r.mainCanvas.w}x${r.mainCanvas.h}` : null,
      small: r.small.length,
      err: r.errors.length,
    })),
    null,
    2
  )
);
const edit = results.find((r) => r.route === 'workbench/edit');
if (edit) {
  console.log('\n[编辑态] 小于 32px 的按钮按卡片分组：');
  for (const [k, n] of Object.entries(edit.smallBySection).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${String(n).padStart(4)}  ${k}`);
  }
  console.log('\n[编辑态] 分组明细（非色号行部分）：');
  const noise = /^[A-Z]\d/;
  for (const s of edit.small.filter((x) => !noise.test(x.t))) {
    const hit = s.hitW !== s.w || s.hitH !== s.h ? `（命中区 ${s.hitW}x${s.hitH}）` : '';
    console.log(`  ${s.w}x${s.h}  ${s.t}${hit}`);
  }
}
sock.close();
child.kill();
// 等 Chrome 真正退出再删，否则 Windows 会以文件占用拒绝删除。
await new Promise((resolve) => {
  const timer = setTimeout(resolve, 3000);
  child.once('exit', () => {
    clearTimeout(timer);
    resolve();
  });
});
await cleanupProfile();
