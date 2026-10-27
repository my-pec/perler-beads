/**
 * 采样密度实验：验证「每格像素越多，原版·卡通的精确 RGB 众数越不稳定」。
 *
 * Cursor 的预测：生产 2000px / 100 网格（20px/格）下，原版卡通应接近
 * 44 网格那一行的 34.5 色 / 8.7% 孤立，而不是 1024px / 100 网格的 49 色 / 6.4%。
 *
 * 做法：同一张图分别缩到 512 / 1024 / 2048（2048 为双线性放大，模拟高分辨率源），
 * 都在 100×100 网格上跑，看孤立格与用色随采样密度的变化。
 *
 * 用法：node verify/quant-density.mjs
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
  'D:/git/my-project/zippland-perler-beads/verify/quant/src/real-portrait.png',
];
const SIZES = [512, 1024, 2048];
const GRID = 100;
const PORT = Number(process.env.CDP_PORT || 9395);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantdensity-'));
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
await send('Runtime.enable');

const mapping = JSON.parse(fs.readFileSync('D:/git/my-project/zippland-perler-beads/src/app/colorSystemMapping.json', 'utf8'));
const paletteHexes = Object.keys(mapping);
const PAGE_FN = fs.readFileSync('D:/git/my-project/zippland-perler-beads/verify/quant-impl.js', 'utf8');

const VARIANTS = [
  ['orig-dominant', '原版·卡通', { strat: 'exactMode' }],
  ['orig-average', '原版·真实', { strat: 'srgbMean' }],
  ['median-cut', '全局中位·自适应', { strat: 'medianCut' }],
  ['global-kmeans', '全局聚类·自适应', { strat: 'globalKMeans' }],
];

const out = {};
for (const photo of PHOTOS) {
  const name = path.basename(photo).replace(/\.\w+$/, '');
  const b64 = fs.readFileSync(photo).toString('base64');
  out[name] = {};
  console.log(`\n══ ${name} ══`);
  console.log('  源尺寸'.padEnd(10) + 'px/格'.padStart(8) + '算法'.padStart(22) + '用色'.padStart(7) + '孤立%'.padStart(8) + '色差'.padStart(8) + 'SSIM'.padStart(8));
  for (const S of SIZES) {
    const res = await ev(`(async () => {
      const PAL = ${JSON.stringify(paletteHexes)};
      ${PAGE_FN}
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const S = ${S};
      const c = document.createElement('canvas'); c.width = S; c.height = S;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, S, S);
      const data = ctx.getImageData(0, 0, S, S).data;
      const N = ${GRID}, M = ${GRID};
      const res = {};
      for (const [key, , o] of ${JSON.stringify(VARIANTS)}) {
        const r = runStrategy(data, S, S, N, M, PAL, Object.assign({ merge: 0, topK: 24 }, o));
        delete r.grid;
        res[key] = r;
      }
      return res;
    })()`);
    out[name][S] = res;
    for (const [key, label] of VARIANTS) {
      const r = res[key];
      console.log('  ' + String(S).padEnd(8) + r.pxPerCell.toFixed(1).padStart(8) + label.padStart(22) +
        String(r.colors).padStart(7) + (r.isolatedPct.toFixed(1) + '%').padStart(8) +
        r.avgDE.toFixed(2).padStart(8) + r.ssim.toFixed(3).padStart(8));
    }
  }
}

fs.writeFileSync(path.join(OUTDIR, 'quant-density.json'), JSON.stringify(out, null, 2));
child.kill();
console.log('\n✓ ' + path.join(OUTDIR, 'quant-density.json'));
process.exit(0);
