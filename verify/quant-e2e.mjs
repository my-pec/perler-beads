/**
 * 端到端验证：在**真实页面**里上传照片 → 分别切「卡通」「真实」→ 截图 + 统计结果。
 *
 * 用法：BASE=http://127.0.0.1:5180 node verify/quant-e2e.mjs
 * 产出：verify/quant/e2e-<mode>.png + 指标输出
 *
 * 断言（E1–E3）：
 *   E1 两种模式都能出图，且格数一致
 *   E2 卡通用色数 < 真实
 *   E3 卡通孤立格比例 < 真实
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PHOTO = process.env.PHOTO || 'C:/Users/tmy/AppData/Local/Temp/workbuddy-update-x64/photo_1025.jpg';
const PORT = Number(process.env.CDP_PORT || 9381);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });
if (!fs.existsSync(PHOTO)) { console.error('缺少测试照片：' + PHOTO); process.exit(1); }
const photoB64 = fs.readFileSync(PHOTO).toString('base64');

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qe2e-'));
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
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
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

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

await send('Page.navigate', { url: BASE + '/' });
await sleep(3000);

// 上传图片（用 DataTransfer 触发 file input）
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

// 等进入工作台：出现可见的顶栏模式按钮（优化/编辑/预览/拼豆）
const waitText = async (t, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(`document.body.innerText.includes(${JSON.stringify(t)})`)) return true;
    await sleep(300);
  }
  return false;
};
const waitFor = async (expr, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};

// 注意：「横轴切割数量」在手机端是 display:none（底栏未展开），innerText 读不到，
// 所以改等可见的色卡色号渲染出来（量化完成的标志）。
if (!(await waitText('拼豆'))) { console.error('⚠ 上传后未进入工作台'); child.kill(); process.exit(1); }
if (!(await waitFor("document.querySelectorAll('#color-card ul li button').length > 0"))) {
  console.warn('⚠ 色卡色号未渲染，量化可能未完成');
}
await sleep(1500);

// 打开底栏「调整」，让处理模式按钮可见
await ev(`(() => {
  const btns = [...document.querySelectorAll('nav[aria-label="工作台面板"] button, nav button')];
  const b = btns.find((x) => x.textContent.trim() === '调整');
  if (b) { b.click(); return 'clicked'; }
  return 'not-found';
})()`);
await sleep(800);

/**
 * 从可见的像素画布重建 N×M 珠子网格，统计用色数与孤立格比例。
 * 画布上每格铺满一整块，所以取每格中心像素即可。
 */
const readGrid = async () => ev(`(() => {
  const canvas = [...document.querySelectorAll('canvas')].find((c) => {
    const r = c.getBoundingClientRect();
    return r.width > 20 && r.height > 20 && getComputedStyle(c).display !== 'none' && c.offsetParent !== null;
  });
  if (!canvas) return null;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const W = canvas.width, H = canvas.height;

  // 格数：优先从 DOM 输入框读 N（横轴切割数量），M 按画布宽高比推
  const gi = document.getElementById('granularityInput');
  const N = gi ? parseInt(gi.value, 10) : 0;
  if (!N || isNaN(N)) return { error: 'no-granularity-input' };
  const M = Math.max(1, Math.round((N * H) / W));

  const d = ctx.getImageData(0, 0, W, H).data;
  const grid = [];
  for (let j = 0; j < M; j++) {
    const row = [];
    for (let i = 0; i < N; i++) {
      const x = Math.min(W - 1, Math.floor(((i + 0.5) * W) / N));
      const y = Math.min(H - 1, Math.floor(((j + 0.5) * H) / M));
      const k = (y * W + x) * 4;
      row.push(d[k + 3] < 128 ? null : d[k] + ',' + d[k + 1] + ',' + d[k + 2]);
    }
    grid.push(row);
  }

  const colors = new Set(grid.flat().filter(Boolean));
  let isolated = 0, cells = 0, edges = 0, edgePairs = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const c = grid[j][i]; if (!c) continue;
    cells++;
    const nb = [];
    if (grid[j]?.[i - 1]) nb.push(grid[j][i - 1]);
    if (grid[j]?.[i + 1]) nb.push(grid[j][i + 1]);
    if (grid[j - 1]?.[i]) nb.push(grid[j - 1][i]);
    if (grid[j + 1]?.[i]) nb.push(grid[j + 1][i]);
    if (nb.length && nb.every((x) => x !== c)) isolated++;
    if (i < N - 1 && grid[j][i + 1]) { edgePairs++; if (grid[j][i + 1] !== c) edges++; }
    if (j < M - 1 && grid[j + 1][i]) { edgePairs++; if (grid[j + 1][i] !== c) edges++; }
  }
  return {
    w: W, h: H, N, M, cells,
    colors: colors.size,
    isolated,
    isolatedPct: cells ? (isolated / cells) * 100 : 0,
    edgeRatio: edgePairs ? (edges / edgePairs) * 100 : 0,
  };
})()`);

const switchMode = async (label) => {
  // 模式按钮在「调整」抽屉里，桌面卡片在手机端是 display:none，必须按可见性挑
  const r = await ev(`(() => {
    const btns = [...document.querySelectorAll('button')];
    const b = btns.find((x) => {
      const t = x.textContent.trim();
      const rect = x.getBoundingClientRect();
      return rect.height > 0 && t.startsWith('${label}');
    });
    if (b) { b.click(); return 'clicked'; }
    return 'not-found';
  })()`);
  await sleep(4000);
  return r;
};

const results = {};
for (const mode of ['卡通', '真实']) {
  const r = await switchMode(mode);
  const g = await readGrid();
  results[mode] = g;
  await shot(path.join(OUTDIR, `e2e-${mode}.png`));
  if (!g || g.error) {
    console.log(`${mode}: 点击=${r} 读取失败=${g ? g.error : 'null'}`);
  } else {
    console.log(`${mode}: 点击=${r} 网格=${g.N}×${g.M} 用色数=${g.colors} 孤立格=${g.isolatedPct.toFixed(1)}% 边界=${g.edgeRatio.toFixed(1)}%`);
  }
}

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

console.log('\n══ 断言 ══');
ok('E1', '两种模式都出了图', !!results['卡通'] && !!results['真实'] && !results['卡通']?.error && !results['真实']?.error,
  `卡通=${results['卡通']?.cells}格 真实=${results['真实']?.cells}格`);
ok('E2', '两模式网格尺寸一致', results['卡通']?.N === results['真实']?.N && results['卡通']?.M === results['真实']?.M,
  `${results['卡通']?.N}×${results['卡通']?.M} vs ${results['真实']?.N}×${results['真实']?.M}`);
ok('E3', '卡通用色数明显少于真实', (results['卡通']?.colors ?? 0) < (results['真实']?.colors ?? 0),
  `${results['卡通']?.colors} < ${results['真实']?.colors}`);
ok('E4', '卡通孤立格明显少于真实（不再发花）',
  (results['卡通']?.isolatedPct ?? 100) < (results['真实']?.isolatedPct ?? 0) - 5,
  `${results['卡通']?.isolatedPct?.toFixed(1)}% < ${results['真实']?.isolatedPct?.toFixed(1)}%`);
ok('E5', '卡通孤立格 < 15%（旧实现照片上 40%+）', (results['卡通']?.isolatedPct ?? 100) < 15,
  `${results['卡通']?.isolatedPct?.toFixed(1)}%`);

console.log(`\n══════ ${pass} 通过 / ${fail} 失败 ══════`);
child.kill();
process.exit(fail > 0 ? 1 : 0);
