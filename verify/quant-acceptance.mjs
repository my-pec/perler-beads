/**
 * 量化算法验收：断言「卡通」与「真实」两种模式确实产生预期差异。
 *
 * 用法：node verify/quant-acceptance.mjs
 *
 * 断言（Q1–Q6）：
 *   Q1 卡通模式用色数明显少于真实模式（色块干净 = 少色）
 *   Q2 卡通模式孤立格比例明显低于真实模式（不再发花）
 *   Q3 真实模式平均色差 ≤ 卡通模式（更贴近原图）
 *   Q4 真实模式细节保留 ≥ 卡通模式（保留层次）
 *   Q5 卡通模式无孤立格爆炸（旧实现照片上 40%+）
 *   Q6 两种模式都必须在有限时间内完成（不卡死）
 *
 * 参考基准（verify/quant-real-photos.mjs 在 3 张真实照片上的实测）：
 *   现状·卡通(精确众数)  孤立格 40.4% / 17.1% / 42.8%   ← 发花
 *   现状·真实(sRGB均值)  色差 7.49 / 5.06 / 8.29
 *   新·卡通(分箱+合并+去噪) 孤立格 3.6% / 2.1% / 8.1%    ← 干净
 *   新·真实(最小误差)     色差 7.37 / 5.00 / 8.17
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
const PORT = Number(process.env.CDP_PORT || 9379);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

// ── CDP 连接 ──
const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quantacc-'));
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

// 直接跑**线上构建产物里用到的同一套算法**（从 pixelation.ts 的实现同步过来的测试版）
const PAGE_FN = fs.readFileSync('D:/git/my-project/zippland-perler-beads/verify/quant-impl.js', 'utf8');

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

const allResults = [];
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
    return { name: ${JSON.stringify(name)}, cartoon: runMode(data, W, H, N, M, PAL, 'cartoon'), real: runMode(data, W, H, N, M, PAL, 'real') };
  })()`);

  allResults.push(out);
  console.log(`\n══ ${out.name} ══`);
  console.log(`  卡通: 色数=${out.cartoon.colors} 孤立格=${out.cartoon.isolatedPct.toFixed(1)}% 色差=${out.cartoon.avgDE.toFixed(2)} 细节=${out.cartoon.detail.toFixed(3)} ${Math.round(out.cartoon.ms)}ms`);
  console.log(`  真实: 色数=${out.real.colors} 孤立格=${out.real.isolatedPct.toFixed(1)}% 色差=${out.real.avgDE.toFixed(2)} 细节=${out.real.detail.toFixed(3)} ${Math.round(out.real.ms)}ms`);

  ok('Q1', '卡通用色数少于真实', out.cartoon.colors < out.real.colors,
    `${out.cartoon.colors} < ${out.real.colors}`);
  ok('Q2', '卡通孤立格明显少于真实', out.cartoon.isolatedPct < out.real.isolatedPct - 5,
    `${out.cartoon.isolatedPct.toFixed(1)}% < ${out.real.isolatedPct.toFixed(1)}%`);
  ok('Q3', '真实平均色差 ≤ 卡通', out.real.avgDE <= out.cartoon.avgDE,
    `${out.real.avgDE.toFixed(2)} ≤ ${out.cartoon.avgDE.toFixed(2)}`);
  ok('Q4', '真实细节保留 ≥ 卡通', out.real.detail >= out.cartoon.detail,
    `${out.real.detail.toFixed(3)} ≥ ${out.cartoon.detail.toFixed(3)}`);
  ok('Q5', '卡通孤立格 < 15%（旧实现照片上 40%+）', out.cartoon.isolatedPct < 15,
    `${out.cartoon.isolatedPct.toFixed(1)}%`);
  ok('Q6', '两种模式都在 8 秒内完成', out.cartoon.ms < 8000 && out.real.ms < 8000,
    `${Math.round(out.cartoon.ms)}ms / ${Math.round(out.real.ms)}ms`);
}

console.log(`\n══════ 汇总：${pass} 通过 / ${fail} 失败 ══════`);
if (allResults.length) {
  const avg = (k) => allResults.reduce((s, r) => s + r[k].isolatedPct, 0) / allResults.length;
  console.log(`卡通平均孤立格 ${avg('cartoon').toFixed(1)}%  ｜ 真实平均孤立格 ${avg('real').toFixed(1)}%`);
}
child.kill();
process.exit(fail > 0 ? 1 : 0);
