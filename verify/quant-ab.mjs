/**
 * 算法 A/B 实验台：同一张图跑全部候选算法，并排出对比图 + 指标表。
 *
 * 用法：node verify/quant-ab.mjs
 * 产出：
 *   verify/quant/ab-<photo>.png   所有算法并排（每格下方标注算法名 + 关键指标）
 *   verify/quant/ab-<photo>-<alg>.png  单算法大图
 *   verify/quant/ab-metrics.json  指标明细
 *
 * 候选算法（与 src/utils/pixelation.ts 的实现一一对应）：
 *   original-dominant  原版·卡通（精确 RGB 众数）
 *   original-average   原版·真实（sRGB 均值）
 *   binned             分箱众数
 *   oklab-mean         Oklab 感知均值
 *   min-error          最小感知误差
 *   cluster            Oklab k-means 最大簇均值
 *   median             通道中位数
 *
 * 指标：
 *   colors        用色数（少 = 省豆 / 更卡通）
 *   isolatedPct   孤立格比例（低 = 不发花）
 *   edgeRatio     边界密度（低 = 色块平整）
 *   avgDE         与原图平均感知色差（低 = 更贴原图）
 *   detail        亮度相关性（高 = 层次保留）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PHOTOS = (process.env.PHOTOS || [
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/cartoon-flat.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/anime-portrait.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/real-portrait.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/chibi.png',
].join(',')).split(',');
const GRID = Number(process.env.GRID || 44);
const PORT = Number(process.env.CDP_PORT || 9387);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantab-'));
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=1400,1000', 'about:blank',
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
await send('Page.enable');
await send('Runtime.enable');

const mapping = JSON.parse(fs.readFileSync('D:/git/my-project/zippland-perler-beads/src/app/colorSystemMapping.json', 'utf8'));
const paletteHexes = Object.keys(mapping);
const PAGE_FN = fs.readFileSync('D:/git/my-project/zippland-perler-beads/verify/quant-impl.js', 'utf8');

// 度量自检：CIEDE2000 必须对得上 Sharma 2005 的公开测试对，否则 de00 结果不可信
{
  const { de00 } = new Function(PAGE_FN + '\nreturn { de00 };')();
  const cases = [
    [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
    [[50, 0, 0], [50, -1, 2], 2.3669],
    [[50, 2.5, 0], [73, 25, -18], 27.1492],
  ];
  const bad = cases.filter(([a, b, exp]) => Math.abs(de00(a, b) - exp) > 0.0002);
  console.log(bad.length ? '✖ CIEDE2000 自检失败' : '✔ CIEDE2000 自检通过（Sharma 测试对）');
  if (bad.length) process.exit(1);
}

const ALGS = [
  ['original-dominant', '原版·卡通', 'exactMode'],
  ['original-average', '原版·真实', 'srgbMean'],
  ['binned', '分箱众数', 'binnedMode'],
  ['oklab-mean', '感知均值', 'oklabMean'],
  ['min-error', '最小误差', 'argminDE'],
  ['cluster', '簇内均值', 'clusterMean'],
  ['median', '中位数', 'median'],
  ['edge-aware', '边缘感知', 'edgeAwareMean'],
  ['line-guard', '线条保护', 'lineGuard'],
  ['de00', 'ΔE2000 最近色', 'argminDE00'],
  ['global-kmeans', '全局·k-means++', 'globalKMeans'],
  ['median-cut', '全局·median-cut', 'medianCut'],
];

const allMetrics = {};
for (const photo of PHOTOS) {
  if (!fs.existsSync(photo)) { console.log('跳过', photo); continue; }
  const name = path.basename(photo).replace(/\.\w+$/, '');
  const b64 = fs.readFileSync(photo).toString('base64');
  const MIME = /.png$/i.test(photo) ? 'image/png' : 'image/jpeg';

  const out = await ev(`(async () => {
    const PAL = ${JSON.stringify(paletteHexes)};
    ${PAGE_FN}
    const img = new Image();
    img.src = 'data:${MIME};base64,${b64}';
    await img.decode();
    const MAXS = 2000; // 与生产 src/app/page.tsx 的 MAX_SAMPLE_SIZE 一致（1024 源图不会被放大）
    const sc = Math.min(1, MAXS / Math.max(img.width, img.height));
    const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    const N = ${GRID}, M = Math.max(1, Math.round(N * H / W));
    const res = {};
    for (const [key, , strat] of ${JSON.stringify(ALGS)}) {
      res[key] = runStrategy(data, W, H, N, M, PAL, { strat, merge: 0, despeckle: false, topK: 24 });
    }
    return { name: ${JSON.stringify(name)}, N, M, res };
  })()`);

  allMetrics[out.name] = { N: out.N, M: out.M, res: out.res };

  console.log(`\n══ ${out.name}  网格 ${out.N}×${out.M} ══`);
  console.log('  算法'.padEnd(20) + '用色'.padStart(6) + '孤立格%'.padStart(9) + '边界%'.padStart(8) + '平均色差'.padStart(9) + '细节'.padStart(8) + 'SSIM'.padStart(8) + '尾部%'.padStart(8) + '耗时'.padStart(8));
  for (const [key, label] of ALGS) {
    const r = out.res[key];
    console.log(
      '  ' + label.padEnd(18) +
      String(r.colors).padStart(6) +
      (r.isolatedPct.toFixed(1) + '%').padStart(9) +
      (r.edgeRatio.toFixed(1) + '%').padStart(8) +
      r.avgDE.toFixed(2).padStart(9) +
      r.detail.toFixed(3).padStart(8) +
      r.ssim.toFixed(3).padStart(8) +
      (r.tailPct.toFixed(1) + '%').padStart(8) +
      (Math.round(r.ms) + 'ms').padStart(8)
    );
  }

  // ── 并排对比图 ──
  const png = await ev(`(() => {
    const ALGS = ${JSON.stringify(ALGS)};
    const RES = ${JSON.stringify(out.res)};
    const N = ${out.N}, M = ${out.M};
    const SC = 5, LABEL = 46, PAD = 10, TITLE = 34;
    const cellW = N * SC, cellH = M * SC;
    const cols = 4;
    const rows = Math.ceil(ALGS.length / cols);
    const W = PAD + cols * (cellW + PAD);
    const H = TITLE + PAD + rows * (cellH + LABEL + PAD);
    const big = document.createElement('canvas');
    big.width = W; big.height = H;
    const b = big.getContext('2d');
    b.fillStyle = '#ffffff'; b.fillRect(0, 0, W, H);
    b.fillStyle = '#111827';
    b.font = 'bold 20px sans-serif';
    b.fillText(${JSON.stringify('算法对比 · ' + out.name)}, PAD, 24);
    for (let i = 0; i < ALGS.length; i++) {
      const [key, label] = ALGS[i];
      const r = RES[key];
      const cx = PAD + (i % cols) * (cellW + PAD);
      const cy = TITLE + PAD + Math.floor(i / cols) * (cellH + LABEL + PAD);
      // 缩略图
      const src = document.createElement('canvas'); src.width = N; src.height = M;
      const sctx = src.getContext('2d');
      for (let j = 0; j < M; j++) for (let k = 0; k < N; k++) {
        const col = r.grid[j][k];
        if (!col) continue;
        sctx.fillStyle = col; sctx.fillRect(k, j, 1, 1);
      }
      b.imageSmoothingEnabled = false;
      b.drawImage(src, cx, cy, cellW, cellH);
      b.strokeStyle = '#d1d5db'; b.strokeRect(cx + 0.5, cy + 0.5, cellW, cellH);
      // 标签
      b.fillStyle = '#111827';
      b.font = 'bold 14px sans-serif';
      b.fillText(label, cx, cy + cellH + 17);
      b.fillStyle = '#6b7280';
      b.font = '12px sans-serif';
      b.fillText('色' + r.colors + '  孤立' + r.isolatedPct.toFixed(0) + '%  色差' + r.avgDE.toFixed(1), cx, cy + cellH + 34);
    }
    return big.toDataURL('image/png').split(',')[1];
  })()`);
  fs.writeFileSync(path.join(OUTDIR, `ab-${out.name}-g${GRID}.png`), Buffer.from(png, 'base64'));

  // 单算法大图
  for (const [key, label] of ALGS) {
    const single = await ev(`(() => {
      const r = ${JSON.stringify(out.res[key])};
      const N = ${out.N}, M = ${out.M}, SC = 12;
      const c = document.createElement('canvas'); c.width = N; c.height = M;
      const ctx = c.getContext('2d');
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const col = r.grid[j][i]; if (!col) continue;
        ctx.fillStyle = col; ctx.fillRect(i, j, 1, 1);
      }
      const big = document.createElement('canvas'); big.width = N * SC; big.height = M * SC;
      const bctx = big.getContext('2d'); bctx.imageSmoothingEnabled = false;
      bctx.drawImage(c, 0, 0, big.width, big.height);
      return big.toDataURL('image/png').split(',')[1];
    })()`);
    fs.writeFileSync(path.join(OUTDIR, `ab-${out.name}-g${GRID}--${key}.png`), Buffer.from(single, 'base64'));
  }
}

// ── 汇总表 ──
const names = Object.keys(allMetrics);
if (names.length) {
  console.log('\n\n═══════════ 汇总：各算法在 ' + names.length + ' 张图上的平均 ═══════════');
  console.log('算法'.padEnd(20) + '用色'.padStart(8) + '孤立格%'.padStart(10) + '边界%'.padStart(9) + '平均色差'.padStart(10) + '细节'.padStart(8) + 'SSIM'.padStart(8) + '尾部%'.padStart(8));
  for (const [key, label] of ALGS) {
    const avg = (f) => names.reduce((s, n) => s + f(allMetrics[n].res[key]), 0) / names.length;
    console.log(
      label.padEnd(18) +
      avg((r) => r.colors).toFixed(1).padStart(8) +
      (avg((r) => r.isolatedPct).toFixed(1) + '%').padStart(10) +
      (avg((r) => r.edgeRatio).toFixed(1) + '%').padStart(9) +
      avg((r) => r.avgDE).toFixed(2).padStart(10) +
      avg((r) => r.detail).toFixed(3).padStart(8) +
      avg((r) => r.ssim).toFixed(3).padStart(8) +
      (avg((r) => r.tailPct).toFixed(1) + '%').padStart(8)
    );
  }
  console.log('\n提示：孤立格% 越低越不"发花"；平均色差越低越贴原图；用色数少=省豆但层次少。');
  console.log('      三个指标天然互斥，没有单一最优 —— 靠并排图看观感再定。');
}

fs.writeFileSync(path.join(OUTDIR, 'ab-metrics-g' + GRID + '.json'), JSON.stringify(allMetrics, null, 2));
child.kill();
console.log('\n✓ 输出目录：' + OUTDIR);
process.exit(0);
