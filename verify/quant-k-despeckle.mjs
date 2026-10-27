/**
 * 补两组缺口实验（针对 Cursor 意见里的 P0 #1 / P0 #2）：
 *
 *  A. K 扫描：全局调色板的 K 写死 24，在默认 100×100 网格下够不够？
 *     在 GRID=100 与 GRID=44 上跑 K=12/16/24/32/40/48/64。
 *  B. 去杂点：把 despeckle 挂到主流算法后面，看它能不能拿到全局法省下的色数。
 *     mode = islandLowFreq(≤3次) / island / majority
 *
 * 产出：
 *   verify/quant/k-despeckle.json
 *   verify/quant/k-select-g{100,44}.png   选定变体的并排图
 *   verify/quant/k-sweep-g{100,44}.png    K 扫描曲线图（用 CSS 画，见 html）
 *
 * 用法：node verify/quant-k-despeckle.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PHOTOS = [
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/cartoon-flat.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/anime-portrait.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/real-portrait.png',
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/chibi.png',
];
const GRIDS = (process.env.GRIDS || '100,44').split(',').map(Number);
const PORT = Number(process.env.CDP_PORT || 9391);
const SWEEP_K = [12, 16, 24, 32, 40, 48, 64];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantkd-'));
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

// 度量自检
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

const BASE = [
  ['orig-dominant', '原版·卡通', { strat: 'exactMode' }],
  ['orig-average', '原版·真实', { strat: 'srgbMean' }],
  ['binned', '分箱众数', { strat: 'binnedMode' }],
];
const sweepVariants = () => {
  const v = BASE.map((x) => [...x]);
  v.push(['median-cut-adaptive', '全局中位·自适应', { strat: 'medianCut' }]);
  v.push(['global-kmeans-adaptive', '全局聚类·自适应', { strat: 'globalKMeans' }]);
  for (const k of SWEEP_K) v.push([`median-cut-k${k}`, `全局中位 固定K=${k}`, { strat: 'medianCut', palK: k }]);
  for (const k of SWEEP_K) v.push([`global-kmeans-k${k}`, `全局聚类 固定K=${k}`, { strat: 'globalKMeans', palK: k }]);
  return v;
};

const report = { grid: {}, despeckle: {}, knee: {} };
const kneePick = (rows) => {
  // 取「色差最优点 +0.08 以内」的最小 K：再大的 K 换来的保真度提升不值得多花的豆子
  const best = Math.min(...rows.map((r) => r.avgDE));
  const ok = rows.filter((r) => r.avgDE <= best + 0.08).sort((a, b) => a.K - b.K);
  return ok.length ? ok[0].K : rows[rows.length - 1].K;
};

for (const grid of GRIDS) {
  const perPhoto = {};
  for (const photo of PHOTOS) {
    if (!fs.existsSync(photo)) continue;
    const name = path.basename(photo).replace(/\.\w+$/, '');
    const b64 = fs.readFileSync(photo).toString('base64');
    const VAR = sweepVariants();
    const out = await ev(`(async () => {
      const PAL = ${JSON.stringify(paletteHexes)};
      ${PAGE_FN}
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const MAXS = 2000; // 与生产 MAX_SAMPLE_SIZE 一致（1024 源图不会被放大）
      const sc = Math.min(1, MAXS / Math.max(img.width, img.height));
      const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      const N = ${grid}, M = Math.max(1, Math.round(N * H / W));
      const res = {};
      for (const [key, , o] of ${JSON.stringify(VAR)}) {
        const r = runStrategy(data, W, H, N, M, PAL, Object.assign({ merge: 0, topK: 24 }, o));
        delete r.grid;
        res[key] = r;
      }
      return { name: ${JSON.stringify(name)}, N, M, res };
    })()`);
    perPhoto[out.name] = out;
  }
  report.grid[grid] = perPhoto;

  const names = Object.keys(perPhoto);
  const sample = perPhoto[names[0]];
  console.log(`\n══════════ GRID=${grid}  每格≈${sample.res['orig-dominant'].pxPerCell.toFixed(1)}px ══════════`);
  console.log('算法'.padEnd(22) + '用色'.padStart(7) + '孤立%'.padStart(8) + '色差'.padStart(8) + '细节'.padStart(8) + 'SSIM'.padStart(8) + '尾部%'.padStart(8) + '耗时'.padStart(8));
  for (const [key, label] of sweepVariants()) {
    const avg = (f) => names.reduce((s, n) => s + f(perPhoto[n].res[key]), 0) / names.length;
    console.log('  ' + label.padEnd(20) +
      avg((r) => r.colors).toFixed(1).padStart(7) +
      (avg((r) => r.isolatedPct).toFixed(1) + '%').padStart(8) +
      avg((r) => r.avgDE).toFixed(2).padStart(8) +
      avg((r) => r.detail).toFixed(3).padStart(8) +
      avg((r) => r.ssim).toFixed(3).padStart(8) +
      (avg((r) => r.tailPct).toFixed(1) + '%').padStart(8) +
      (Math.round(avg((r) => r.ms)) + 'ms').padStart(8));
  }

  for (const method of ['median-cut', 'global-kmeans']) {
    const rows = SWEEP_K.map((K) => {
      const key = `${method}-k${K}`;
      const avg = (f) => names.reduce((s, n) => s + f(perPhoto[n].res[key]), 0) / names.length;
      return { K, colors: +avg((r) => r.colors).toFixed(1), avgDE: +avg((r) => r.avgDE).toFixed(3), isolatedPct: +avg((r) => r.isolatedPct).toFixed(1) };
    });
    report.knee[`${grid}-${method}`] = { rows, pick: kneePick(rows) };
    console.log(`  → ${method} 拐点 K=${report.knee[`${grid}-${method}`].pick}  (${rows.map((r) => `K${r.K}:${r.avgDE.toFixed(2)}/${r.colors}色`).join('  ')})`);
  }

  // ── B. 去杂点（全局模式改用自适应 K） ──
  const DSP = [
    ['orig-dominant', '原版·卡通', { strat: 'exactMode' }],
    ['orig-dominant+ilf', '原版卡通+清孤岛(≤3)', { strat: 'exactMode', despeckle: 'islandLowFreq' }],
    ['orig-dominant+isl', '原版卡通+清孤岛', { strat: 'exactMode', despeckle: 'island' }],
    ['orig-dominant+maj', '原版卡通+3/4众数', { strat: 'exactMode', despeckle: 'majority' }],
    ['orig-average', '原版·真实', { strat: 'srgbMean' }],
    ['orig-average+ilf', '原版真实+清孤岛(≤3)', { strat: 'srgbMean', despeckle: 'islandLowFreq' }],
    ['median-cut', '全局中位·自适应', { strat: 'medianCut' }],
    ['median-cut+ilf', '全局中位+清孤岛(≤3)', { strat: 'medianCut', despeckle: 'islandLowFreq' }],
    ['median-cut+maj', '全局中位+3/4众数', { strat: 'medianCut', despeckle: 'majority' }],
    ['global-kmeans', '全局聚类·自适应', { strat: 'globalKMeans' }],
    ['global-kmeans+ilf', '全局聚类+清孤岛(≤3)', { strat: 'globalKMeans', despeckle: 'islandLowFreq' }],
    ['global-kmeans+maj', '全局聚类+3/4众数', { strat: 'globalKMeans', despeckle: 'majority' }],
  ];
  const dp = {};
  for (const photo of PHOTOS) {
    if (!fs.existsSync(photo)) continue;
    const name = path.basename(photo).replace(/\.\w+$/, '');
    const b64 = fs.readFileSync(photo).toString('base64');
    const out = await ev(`(async () => {
      const PAL = ${JSON.stringify(paletteHexes)};
      ${PAGE_FN}
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const MAXS = 2000; // 与生产 MAX_SAMPLE_SIZE 一致（1024 源图不会被放大）
      const sc = Math.min(1, MAXS / Math.max(img.width, img.height));
      const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      const N = ${grid}, M = Math.max(1, Math.round(N * H / W));
      const res = {};
      for (const [key, , o] of ${JSON.stringify(DSP)}) {
        const r = runStrategy(data, W, H, N, M, PAL, Object.assign({ merge: 0, topK: 24 }, o));
        delete r.grid;
        res[key] = r;
      }
      return { name: ${JSON.stringify(name)}, N, M, res };
    })()`);
    dp[out.name] = out;
  }
  report.despeckle[grid] = dp;

  const dn = Object.keys(dp);
  console.log('\n  ── 去杂点 ──');
  console.log('  变体'.padEnd(30) + '用色'.padStart(7) + '孤立%'.padStart(8) + '色差'.padStart(8) + '细节'.padStart(8) + 'SSIM'.padStart(8) + '尾部%'.padStart(8));
  for (const [key, label] of DSP) {
    const avg = (f) => dn.reduce((s, n) => s + f(dp[n].res[key]), 0) / dn.length;
    console.log('  ' + label.padEnd(28) +
      avg((r) => r.colors).toFixed(1).padStart(7) +
      (avg((r) => r.isolatedPct).toFixed(1) + '%').padStart(8) +
      avg((r) => r.avgDE).toFixed(2).padStart(8) +
      avg((r) => r.detail).toFixed(3).padStart(8) +
      avg((r) => r.ssim).toFixed(3).padStart(8) +
      (avg((r) => r.tailPct).toFixed(1) + '%').padStart(8));
  }

  // ── 选定变体的并排图（每张原图一张） ──
  const SHOW = DSP.filter(([k]) => !k.endsWith('+isl') && !k.endsWith('+maj')) ;
  for (const photo of PHOTOS) {
    if (!fs.existsSync(photo)) continue;
    const name = path.basename(photo).replace(/\.\w+$/, '');
    const b64 = fs.readFileSync(photo).toString('base64');
    const out = await ev(`(async () => {
      const PAL = ${JSON.stringify(paletteHexes)};
      ${PAGE_FN}
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const MAXS = 2000; // 与生产 MAX_SAMPLE_SIZE 一致（1024 源图不会被放大）
      const sc = Math.min(1, MAXS / Math.max(img.width, img.height));
      const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, W, H);
      const data = ctx.getImageData(0, 0, W, H).data;
      const N = ${grid}, M = Math.max(1, Math.round(N * H / W));
      const VAR = ${JSON.stringify(SHOW)};
      const res = {};
      for (const [key, , o] of VAR) res[key] = runStrategy(data, W, H, N, M, PAL, Object.assign({ merge: 0, topK: 24 }, o));
      const ALGS = VAR.map(([k, l]) => [k, l]);
      const SC = 5, LABEL = 46, PAD = 10, TITLE = 34, cols = 3;
      const cellW = N * SC, cellH = M * SC;
      const rows = Math.ceil(ALGS.length / cols);
      const bw = PAD + cols * (cellW + PAD), bh = TITLE + PAD + rows * (cellH + LABEL + PAD);
      const big = document.createElement('canvas'); big.width = bw; big.height = bh;
      const b = big.getContext('2d');
      b.fillStyle = '#fff'; b.fillRect(0, 0, bw, bh);
      b.fillStyle = '#111827'; b.font = 'bold 20px sans-serif';
      b.fillText(${JSON.stringify('K/去杂点 · ' + name + ' · 网格 ')} + N + '×' + M, PAD, 24);
      for (let i = 0; i < ALGS.length; i++) {
        const [key, label] = ALGS[i];
        const r = res[key];
        const cx = PAD + (i % cols) * (cellW + PAD);
        const cy = TITLE + PAD + Math.floor(i / cols) * (cellH + LABEL + PAD);
        const src = document.createElement('canvas'); src.width = N; src.height = M;
        const sctx = src.getContext('2d');
        for (let j = 0; j < M; j++) for (let k = 0; k < N; k++) {
          const col = r.grid[j][k]; if (!col) continue;
          sctx.fillStyle = col; sctx.fillRect(k, j, 1, 1);
        }
        b.imageSmoothingEnabled = false;
        b.drawImage(src, cx, cy, cellW, cellH);
        b.strokeStyle = '#d1d5db'; b.strokeRect(cx + 0.5, cy + 0.5, cellW, cellH);
        b.fillStyle = '#111827'; b.font = 'bold 14px sans-serif';
        b.fillText(label, cx, cy + cellH + 17);
        b.fillStyle = '#6b7280'; b.font = '12px sans-serif';
        b.fillText('色' + r.colors + '  孤立' + r.isolatedPct.toFixed(1) + '%  色差' + r.avgDE.toFixed(2), cx, cy + cellH + 34);
      }
      return big.toDataURL('image/png').split(',')[1];
    })()`);
    fs.writeFileSync(path.join(OUTDIR, `k-select-g${grid}-${name}.png`), Buffer.from(out, 'base64'));
  }
}

fs.writeFileSync(path.join(OUTDIR, 'k-despeckle.json'), JSON.stringify(report, null, 2));
child.kill();
console.log('\n✓ 输出：' + OUTDIR + '/k-select-g*.png + k-despeckle.json');
process.exit(0);
