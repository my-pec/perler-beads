/**
 * K 阶梯图：同一张图、同一网格，把 K 从 12 拉到 64 并排，专门用来判断
 * 默认 100×100 下 K=24 会不会把渐变压成色带（指标看不出来的那种）。
 *
 * 用法：
 *   node verify/quant-k-ladder.mjs
 *   PHOTO=real-portrait GRID=100 node verify/quant-k-ladder.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PHOTO = `D:/git/my-project/zippland-perler-beads/verify/quant/src/${process.env.PHOTO || 'real-portrait'}.png`;
const PHOTO_NAME = process.env.PHOTO || 'real-portrait';
const GRID = Number(process.env.GRID || 100);
const PORT = Number(process.env.CDP_PORT || 9393);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantld-'));
const args = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=1400,1000', 'about:blank',
];
if (proxyAlive) {
  args.unshift('--proxy-bypass-list=127.0.0.1;localhost');
  args.unshift('--proxy-server=http://127.0.0.1:59656');
}
const child = spawn(CHROME, args, { stdio: 'ignore' });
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

const mapping = JSON.parse(fs.readFileSync('D:/git/my-project/zippland-perler-beads/src/app/colorSystemMapping.json', 'utf8'));
const paletteHexes = Object.keys(mapping);
const PAGE_FN = fs.readFileSync('D:/git/my-project/zippland-perler-beads/verify/quant-impl.js', 'utf8');
const b64 = fs.readFileSync(PHOTO).toString('base64');

const VARI = [
  ['orig-dominant', '原版·卡通', { strat: 'exactMode' }],
  ['orig-average', '原版·真实', { strat: 'srgbMean' }],
];
for (const k of [12, 16, 24, 32, 40, 48, 64]) VARI.push([`m${k}`, `全局中位 K=${k}`, { strat: 'medianCut', palK: k }]);
for (const k of [12, 16, 24, 32, 40, 48, 64]) VARI.push([`g${k}`, `全局聚类 K=${k}`, { strat: 'globalKMeans', palK: k }]);

const png = await ev(`(async () => {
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
  const N = ${GRID}, M = Math.max(1, Math.round(N * H / W));
  const VAR = ${JSON.stringify(VARI)};
  const res = {};
  for (const [key, , o] of VAR) res[key] = runStrategy(data, W, H, N, M, PAL, Object.assign({ merge: 0, topK: 24 }, o));
  const SC = 4, LABEL = 46, PAD = 10, TITLE = 40, cols = 4;
  const cellW = N * SC, cellH = M * SC;
  const rows = Math.ceil(VAR.length / cols);
  const bw = PAD + cols * (cellW + PAD), bh = TITLE + PAD + rows * (cellH + LABEL + PAD);
  const big = document.createElement('canvas'); big.width = bw; big.height = bh;
  const b = big.getContext('2d');
  b.fillStyle = '#fff'; b.fillRect(0, 0, bw, bh);
  b.fillStyle = '#111827'; b.font = 'bold 20px sans-serif';
  b.fillText(${JSON.stringify('K 阶梯 · ' + PHOTO_NAME)} + ' · 网格 ' + N + '×' + M, PAD, 26);
  for (let i = 0; i < VAR.length; i++) {
    const [key, label] = VAR[i];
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
    b.fillText('色' + r.colors + '  孤立' + r.isolatedPct.toFixed(1) + '%  色差' + r.avgDE.toFixed(2) + '  细节' + r.detail.toFixed(3), cx, cy + cellH + 34);
  }
  return big.toDataURL('image/png').split(',')[1];
})()`);

const outName = `k-ladder-g${GRID}-${(process.env.PHOTO || 'real-portrait')}.png`;
fs.writeFileSync(path.join(OUTDIR, outName), Buffer.from(png, 'base64'));
child.kill();
console.log('✓ ' + path.join(OUTDIR, outName));
process.exit(0);
