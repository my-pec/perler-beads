/**
 * 端到端验证：生产引擎里的两个「全局调色板」新模式（不是测试替身）。
 *
 * 用法：BASE=http://127.0.0.1:3102 node verify/quant-global-e2e.mjs
 *
 * 断言：
 *   G0 上传后默认选中「全局中位」
 *   G1 面板里只剩 4 个主模式（实验期的 5 个算法已从 UI 撤掉）
 *   G2 全局中位真的重算了（指纹与卡通不同），且用色数明显少于「卡通」
 *   G3 全局聚类同上，且与全局中位产出不同
 *   G4 原版「卡通」「真实」仍然不同（没被改动）
 *   G5 全局模式禁用「颜色合并」，原版模式可用
 *   G6 全局模式禁用「清理孤立杂点」，原版模式可用；在原版上开启会改输出并减少用色
 *   G8 平滑渐变图上全局法不退化（用色必须远小于格数）
 *   G7 全程无未捕获异常
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:3102').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PHOTO = process.env.PHOTO || 'D:/git/my-project/zippland-perler-beads/verify/quant/src/cartoon-flat.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PORT = Number(process.env.CDP_PORT || 9411);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = /\.png$/i.test(PHOTO) ? 'image/png' : 'image/jpeg';
const photoB64 = fs.readFileSync(PHOTO).toString('base64');

// G8 探针：在页面里用 canvas 现画一张 600x600 平滑渐变（源图约 3.2 万种颜色）。
// 全局调色板必须把它压到几十色以内；一旦全局法退化成逐格映射，
// 100x100 格会有上千种颜色，这条断言立刻失败。（比"去杂点是空操作"更能说明问题）
// 故意不落成文件：verify/quant/*.png 不在版本库里，克隆后跑不了。
const G8_MAX_COLORS = 40;
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qglobal-'));
const child = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
  '--window-size=390,844', 'about:blank',
], { stdio: 'ignore' });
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
const exceptions = [];
const consoleErrors = [];
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') {
    exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  }
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
});
const send = (method, params = {}) =>
  new Promise((res) => { const i = ++id; pend.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const waitFor = async (expr, timeout = 30000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await ev(expr)) return true; await sleep(300); }
  return false;
};
const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await send('Page.navigate', { url: BASE + '/' });
await waitFor(`document.documentElement.getAttribute('data-app-hydrated')==='true'`);

await ev(`(async () => {
  const input = document.querySelector('input[type=file]');
  const res = await fetch('data:${MIME};base64,${photoB64}');
  const blob = await res.blob();
  const file = new File([blob], 'test.png', { type: '${MIME}' });
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
})()`);

if (!(await waitFor("document.querySelectorAll('#color-card ul li button').length > 0", 60000))) {
  console.error('未进入工作台'); child.kill(); process.exit(1);
}
await sleep(1500);

// 打开「调整」抽屉（手机端底栏）
await ev(`(() => { const b = [...document.querySelectorAll('nav button')].find((x) => x.textContent.trim() === '调整'); if (b) { b.click(); return 'clicked'; } return 'not-found'; })()`);
await sleep(1000);

const labels = await ev(`(() => {
  const want = ['全局中位','全局聚类','卡通','真实'];
  const out = [];
  for (const b of document.querySelectorAll('button')) {
    const t = b.textContent.trim().split('\\n')[0];
    if (b.getBoundingClientRect().height > 0) { const hit = want.find((w) => t.startsWith(w)); if (hit) out.push(hit); }
  }
  return out;
})()`);
check('G1 四个主模式按钮都在（全局中位 / 全局聚类 / 卡通 / 真实）', labels.length === 4, labels.join(' / '));

// 留一张手机端面板截图，人工确认 4 按钮 + 去杂点开关的排版
{
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) {
    fs.writeFileSync(path.join(OUTDIR, 'adjust-panel-mobile.png'), Buffer.from(shot.result.data, 'base64'));
  }
}

const isPressed = (label) => ev(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => {
    const t = x.textContent.trim().split('\\n')[0];
    return x.getBoundingClientRect().height > 0 && t.startsWith(${JSON.stringify(label)});
  });
  return b ? b.getAttribute('aria-pressed') : null;
})()`);
check('G0 上传后默认选中「全局中位」', (await isPressed('全局中位')) === 'true');

/** 面板状态：合并输入框 / 去杂点复选框 */
const panelState = () => ev(`(() => {
  const merge = document.getElementById('similarityThresholdInput');
  const sp = [...document.querySelectorAll('input[type=checkbox]')].find((b) => {
    const l = b.closest('label');
    return l && l.textContent.includes('清理孤立杂点');
  });
  return {
    mergeDisabled: merge ? merge.disabled : null,
    speckleDisabled: sp ? sp.disabled : null,
    speckleChecked: sp ? sp.checked : null,
    mergeValue: merge ? merge.value : null,
  };
})()`);

const toggleSpeckle = async (on) => {
  const r = await ev(`(() => {
    const b = [...document.querySelectorAll('input[type=checkbox]')].find((x) => {
      const l = x.closest('label');
      return l && l.textContent.includes('清理孤立杂点');
    });
    if (!b) return 'not-found';
    if (b.disabled) return 'disabled';
    if (b.checked !== ${on}) b.click();
    return 'ok';
  })()`);
  await sleep(4000);
  return r;
};

/** 点按钮 + 量画布指纹（含唯一色数） */
const measure = async (label) => {
  await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => {
      const t = x.textContent.trim().split('\\n')[0];
      return x.getBoundingClientRect().height > 0 && t.startsWith(${JSON.stringify(label)});
    });
    if (!b) return 'not-found';
    b.click();
    return 'clicked';
  })()`);
  await sleep(3500);
  return ev(`(() => {
    const canvas = [...document.querySelectorAll('canvas')].find((c) => {
      const r = c.getBoundingClientRect();
      return r.width > 20 && r.height > 20 && c.offsetParent !== null;
    });
    if (!canvas) return null;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const W = canvas.width, H = canvas.height;
    const d = ctx.getImageData(0, 0, W, H).data;
    const gi = document.getElementById('granularityInput');
    const N = gi ? parseInt(gi.value, 10) : 0;
    if (!N) return null;
    const M = Math.max(1, Math.round((N * H) / W));
    const colors = new Set();
    let hash = 0, cells = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const x = Math.min(W - 1, Math.floor(((i + 0.5) * W) / N));
      const y = Math.min(H - 1, Math.floor(((j + 0.5) * H) / M));
      const k = (y * W + x) * 4;
      if (d[k + 3] < 128) continue;
      const c = (d[k] << 16) | (d[k + 1] << 8) | d[k + 2];
      colors.add(c); cells++;
      hash = (hash * 31 + c) | 0;
    }
    return { hash, colors: colors.size, cells, N, M };
  })()`);
};

const mDefault = await measure('全局中位');
const sGlobalDefault = await panelState();
const mCartoon = await measure('卡通');
const sCartoon = await panelState();
await toggleSpeckle(true);
const mCartoonSpeckle = await measure('卡通');
const sCartoonSpeckle = await panelState();
await toggleSpeckle(false);
const mReal = await measure('真实');
const mCut = await measure('全局中位');
const sGlobal = await panelState();
const mKmeans = await measure('全局聚类');
const sGlobalKmeans = await panelState();

console.log('  默认(全局中位)', JSON.stringify(mDefault), JSON.stringify(sGlobalDefault));
console.log('  卡通     ', JSON.stringify(mCartoon), JSON.stringify(sCartoon));
console.log('  卡通+去杂 ', JSON.stringify(mCartoonSpeckle), JSON.stringify(sCartoonSpeckle));
console.log('  真实     ', JSON.stringify(mReal));
console.log('  全局中位 ', JSON.stringify(mCut), JSON.stringify(sGlobal));
console.log('  全局聚类 ', JSON.stringify(mKmeans), JSON.stringify(sGlobalKmeans));

check('G2 全局中位真的重算了（指纹与卡通不同）', mCut && mCartoon && mCut.hash !== mCartoon.hash);
check('G2b 全局中位用色明显少于卡通', mCut && mCartoon && mCut.colors < mCartoon.colors, `${mCut?.colors} < ${mCartoon?.colors}`);
check('G2c 默认产出与手动选全局中位一致', mCut && mDefault && mCut.hash === mDefault.hash);
check('G3 全局聚类真的重算了且与全局中位不同', mKmeans && mCut && mKmeans.hash !== mCut.hash);
check('G3b 全局聚类用色少于原版真实', mKmeans && mReal && mKmeans.colors < mReal.colors, `${mKmeans?.colors} < ${mReal?.colors}`);
check('G4 原版两模式仍然不同（没被改动）', mCartoon && mReal && mCartoon.hash !== mReal.hash);
check('G5 全局模式禁用颜色合并（值为 0），原版可用',
  sGlobal.mergeDisabled === true && sGlobal.mergeValue === '0' && sCartoon.mergeDisabled === false,
  `全局 disabled=${sGlobal.mergeDisabled}/value=${sGlobal.mergeValue}，卡通 disabled=${sCartoon.mergeDisabled}`);
check('G6 去杂点只对原版开放，且开启后输出变化、用色不增',
  sGlobal.speckleDisabled === true && sCartoon.speckleDisabled === false &&
  mCartoonSpeckle && mCartoon && mCartoonSpeckle.hash !== mCartoon.hash &&
  mCartoonSpeckle.colors <= mCartoon.colors,
  `全局 disabled=${sGlobal.speckleDisabled}，卡通 disabled=${sCartoon.speckleDisabled}，` +
  `用色 ${mCartoon?.colors} → ${mCartoonSpeckle?.colors}`);
// G8：算法层回归保护 —— 换一张平滑渐变图当探针，全局法不能退化成逐格映射
{
  await ev(`(async () => {
    const W = 600, H = 600;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / (W - 1), v = y / (H - 1);
      const i = (y * W + x) * 4;
      img.data[i] = 30 + u * 200;
      img.data[i + 1] = 58 + u * 60 + v * 90;
      img.data[i + 2] = 138 * u + 20 + v * 40;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
    const input = document.querySelector('input[type=file]');
    const dt = new DataTransfer();
    dt.items.add(new File([blob], 'gradient.png', { type: 'image/png' }));
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    return 'ok';
  })()`);
  await waitFor("document.querySelectorAll('#color-card ul li button').length > 0", 60000);
  await sleep(2500);
  await ev(`(() => { const b = [...document.querySelectorAll('nav button')].find((x) => x.textContent.trim() === '调整'); if (b) b.click(); })()`);
  await sleep(900);
  const g = await measure('全局中位');
  check(`G8 渐变图上全局中位没退化成逐格映射（用色 ≤ ${G8_MAX_COLORS}）`,
    g && g.colors > 0 && g.colors <= G8_MAX_COLORS,
    `用色=${g?.colors}`);
}

check('G7 无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));

if (consoleErrors.length) console.log('  console.error:', consoleErrors.slice(0, 3).join(' | '));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
fs.writeFileSync(path.join(OUTDIR, 'quant-global-e2e.json'), JSON.stringify({
  results,
  measures: { mDefault, mCartoon, mCartoonSpeckle, mReal, mCut, mKmeans },
  states: { sGlobalDefault, sCartoon, sCartoonSpeckle, sGlobal, sGlobalKmeans },
  consoleErrors,
}, null, 2));

sock.close(); child.kill();
await sleep(1200);
try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
process.exit(failed.length ? 1 : 0);
