/**
 * 真实照片上的「卡通 / 真实」两种模式方案对比（v2：完整流水线）
 *
 * 用法：node verify/quant-real-photos.mjs
 * 产出：verify/quant/<photo>-<pipeline>.png + 指标表
 *
 * 方案对比：
 *   现状·卡通   = 精确 RGB 众数（照片上退化 → 发花）
 *   现状·真实   = sRGB 均值
 *   新·真实     = Oklab 均值 + 不合并（尽可能贴近原图）
 *   新·卡通     = 分箱众数 + 强合并 + 去杂点（一块一块、色块干净）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PHOTOS = (process.env.PHOTOS || 'C:/Users/tmy/AppData/Local/Temp/workbuddy-update-x64/photo_1025.jpg,C:/Users/tmy/AppData/Local/Temp/workbuddy-update-x64/photo_1074.jpg,C:/Users/tmy/AppData/Local/Temp/workbuddy-update-x64/photo_1080.jpg').split(',');
const GRID = Number(process.env.GRID || 44);
const PORT = Number(process.env.CDP_PORT || 9377);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quant-'));
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=1200,900', 'about:blank',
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
const PAGE_FN = fs.readFileSync('D:/git/my-project/zippland-perler-beads/verify/quant-page-fn.js', 'utf8');

// 方案定义（名字 → 参数）
const PIPELINES = {
  '现状·卡通(精确众数)': { strat: 'exactMode', merge: 0, despeckle: false },
  '现状·真实(sRGB均值)': { strat: 'srgbMean', merge: 0, despeckle: false },
  '新·真实(最小误差,不去噪)': { strat: 'argminDE', merge: 0, despeckle: false, topK: 24 },
  '新·真实(最小误差)+1轮': { strat: 'argminDE', merge: 0, despeckle: 'majority', maxDE: 14, topK: 24, passes: 1 },
  '新·真实(最小误差)+2轮': { strat: 'argminDE', merge: 0, despeckle: 'majority', maxDE: 14, topK: 24, passes: 2 },
  '新·卡通(分箱)+不噪': { strat: 'binnedMode', merge: 0, despeckle: false },
  '新·卡通(分箱)+1轮': { strat: 'binnedMode', merge: 0, despeckle: 'majority', maxDE: 15, passes: 1 },
  '新·卡通(分箱)+3轮': { strat: 'binnedMode', merge: 0, despeckle: 'majority', maxDE: 15, passes: 3 },
  '新·卡通(分箱)+5轮': { strat: 'binnedMode', merge: 0, despeckle: 'majority', maxDE: 15, passes: 5 },
  '新·卡通(分箱)+合并12+1轮': { strat: 'binnedMode', merge: 12, despeckle: 'majority', maxDE: 15, passes: 1 },
};

const results = {};
for (const photo of PHOTOS) {
  if (!fs.existsSync(photo)) { console.log('跳过（缺文件）', photo); continue; }
  const name = path.basename(photo).replace(/\.\w+$/, '');
  const b64 = fs.readFileSync(photo).toString('base64');

  const out = await ev(`(async () => {
    const PAL = ${JSON.stringify(paletteHexes)};
    ${PAGE_FN}
    const img = new Image();
    img.src = 'data:image/jpeg;base64,${b64}';
    await img.decode();
    const MAXS = 900;
    const sc = Math.min(1, MAXS / Math.max(img.width, img.height));
    const W = Math.round(img.width * sc), H = Math.round(img.height * sc);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, W, H);
    const data = ctx.getImageData(0, 0, W, H).data;
    const N = ${GRID}, M = Math.max(1, Math.round(N * H / W));
    const PIPE = ${JSON.stringify(PIPELINES)};
    const res = {};
    for (const [name, opts] of Object.entries(PIPE)) {
      res[name] = runPipeline(data, W, H, N, M, PAL, opts);
    }
    return { name: ${JSON.stringify(name)}, W, H, N, M, res };
  })()`);

  console.log(`\n══ ${out.name}  ${out.W}×${out.H} → 网格 ${out.N}×${out.M} ══`);
  console.log('  方案'.padEnd(30) + '色数'.padStart(6) + '孤立格%'.padStart(9) + '边界%'.padStart(8) + '平均色差'.padStart(9) + '细节'.padStart(8));
  for (const [sname, r] of Object.entries(out.res)) {
    console.log(
      '  ' + sname.padEnd(28) +
      String(r.colors).padStart(6) +
      (r.isolatedPct.toFixed(1) + '%').padStart(9) +
      (r.edgeRatio.toFixed(1) + '%').padStart(8) +
      r.avgDE.toFixed(2).padStart(9) +
      r.detail.toFixed(3).padStart(8) +
      (Math.round(r.ms) + 'ms').padStart(8)
    );
    const png = await ev(`(() => {
      const c = document.createElement('canvas'); c.width = ${out.N}; c.height = ${out.M};
      const ctx = c.getContext('2d');
      const g = ${JSON.stringify(out.res[sname].grid)};
      for (let j = 0; j < ${out.M}; j++) for (let i = 0; i < ${out.N}; i++) {
        if (!g[j][i]) continue;
        ctx.fillStyle = g[j][i]; ctx.fillRect(i, j, 1, 1);
      }
      const big = document.createElement('canvas'); big.width = ${out.N} * 6; big.height = ${out.M} * 6;
      const bctx = big.getContext('2d'); bctx.imageSmoothingEnabled = false;
      bctx.drawImage(c, 0, 0, big.width, big.height);
      return big.toDataURL('image/png').split(',')[1];
    })()`);
    fs.writeFileSync(path.join(OUTDIR, `${out.name}--${sname.replace(/[·\s（）()]/g, '')}.png`), Buffer.from(png, 'base64'));
  }
  results[out.name] = out;
}

const names = Object.keys(results);
if (names.length) {
  const strats = Object.keys(results[names[0]].res);
  for (const [title, get] of [
    ['孤立格比例（发花度量，越低越好）', (r) => r.isolatedPct.toFixed(1) + '%'],
    ['边界密度（越低色块越平整）', (r) => r.edgeRatio.toFixed(1) + '%'],
    ['平均色差（保真度，越低越像原图）', (r) => r.avgDE.toFixed(2)],
    ['用色数（越少越省豆/越卡通）', (r) => String(r.colors)],
    ['细节保留（亮度相关性，越高越好）', (r) => r.detail.toFixed(3)],
  ]) {
    console.log(`\n══════ ${title} ══════`);
    console.log('方案'.padEnd(30) + names.map((n) => n.padStart(14)).join(''));
    for (const s of strats) {
      console.log(s.padEnd(28) + names.map((n) => get(results[n].res[s]).padStart(14)).join(''));
    }
  }
}

fs.writeFileSync(path.join(OUTDIR, 'metrics.json'), JSON.stringify(results, null, 2));
child.kill();
console.log('\n✓ 可视化输出：' + OUTDIR);
process.exit(0);
