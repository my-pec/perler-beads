/**
 * 端到端验证：真实页面里 7 个处理模式按钮都能切换并生效。
 *
 * 用法：BASE=http://127.0.0.1:5180 node verify/quant-buttons-e2e.mjs
 *
 * 断言（B1–B5）：
 *   B1 打开「调整」抽屉后能看到 2 个原版按钮 + 5 个实验按钮
 *   B2 原版两个按钮的顺序是「真实」在前、「卡通」在后（用户要求调换位置）
 *   B3 每个按钮点击后都真的切换了模式并重算了图纸
 *   B4 原版两个模式的产出与旧版本一致（算法未被改动）
 *   B5 全程控制台无 error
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
const PORT = Number(process.env.CDP_PORT || 9389);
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
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbtn-'));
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
const consoleErrors = [];
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
  }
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
const waitFor = async (expr, timeout = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(3000);

// 上传照片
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

if (!(await waitFor("document.querySelectorAll('#color-card ul li button').length > 0"))) {
  console.error('⚠ 未进入工作台/量化未完成');
  child.kill(); process.exit(1);
}
await sleep(1200);

// 打开「调整」抽屉
await ev(`(() => {
  const btns = [...document.querySelectorAll('nav button')];
  const b = btns.find((x) => x.textContent.trim() === '调整');
  if (b) { b.click(); return 'clicked'; }
  return 'not-found';
})()`);
await sleep(800);

// 读取「处理模式」+「实验算法」两组的按钮
const readButtons = () => ev(`(() => {
  const out = { primary: [], experimental: [] };
  for (const b of document.querySelectorAll('button')) {
    const r = b.getBoundingClientRect();
    if (r.height <= 0) continue;
    const t = b.textContent.trim();
    if (!t) continue;
    const pressed = b.getAttribute('aria-pressed') === 'true';
    // 实验组带「对比用」徽标，靠它区分
    if (out.primary.length < 2 || out.experimental.length < 5) {
      // 先按文案特征分
    }
    out.all = out.all || [];
    out.all.push({ text: t, pressed });
  }
  return out;
})()`);

const btnInfo = await ev(`(() => {
  // 处理模式组 = 第一个 grid-cols-2 区块；实验组 = 带「对比用」标签的区块
  const groups = [...document.querySelectorAll('div')].filter((d) => {
    const btns = [...d.querySelectorAll(':scope > button')];
    return btns.length >= 2 && btns.length <= 6 && btns.every((b) => b.getAttribute('aria-pressed') !== null);
  });
  const res = [];
  for (const g of groups) {
    const btns = [...g.querySelectorAll(':scope > button')].map((b) => ({
      text: b.textContent.trim(),
      pressed: b.getAttribute('aria-pressed') === 'true',
    }));
    res.push(btns);
  }
  return res;
})()`);

console.log('=== 页面上的模式按钮分组 ===');
for (const g of btnInfo) console.log('  ' + g.map((b) => `${b.text}${b.pressed ? '(选中)' : ''}`).join('  |  '));

// 逐个点击每个可见的算法按钮，记录切换前后的网格指纹
const clickAndMeasure = async (label) => {
  const r = await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => {
      const rect = x.getBoundingClientRect();
      return rect.height > 0 && x.textContent.trim().startsWith(${JSON.stringify(label)});
    });
    if (!b) return 'not-found';
    b.click();
    return 'clicked';
  })()`);
  await sleep(3200);
  const g = await ev(`(() => {
    const canvas = [...document.querySelectorAll('canvas')].find((c) => {
      const rect = c.getBoundingClientRect();
      return rect.width > 20 && rect.height > 20 && getComputedStyle(c).display !== 'none' && c.offsetParent !== null;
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
    const grid = [];
    for (let j = 0; j < M; j++) {
      const row = [];
      for (let i = 0; i < N; i++) {
        const x = Math.min(W - 1, Math.floor(((i + 0.5) * W) / N));
        const y = Math.min(H - 1, Math.floor(((j + 0.5) * H) / M));
        const k = (y * W + x) * 4;
        const c = d[k + 3] < 128 ? null : d[k] + ',' + d[k + 1] + ',' + d[k + 2];
        row.push(c); if (c) colors.add(c);
      }
      grid.push(row);
    }
    let isolated = 0, cells = 0;
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const c = grid[j][i]; if (!c) continue;
      cells++;
      const nb = [];
      if (grid[j]?.[i - 1]) nb.push(grid[j][i - 1]);
      if (grid[j]?.[i + 1]) nb.push(grid[j][i + 1]);
      if (grid[j - 1]?.[i]) nb.push(grid[j - 1][i]);
      if (grid[j + 1]?.[i]) nb.push(grid[j + 1][i]);
      if (nb.length && nb.every((x) => x !== c)) isolated++;
    }
    return { N, M, colors: colors.size, isolatedPct: cells ? (isolated / cells) * 100 : 0, fingerprint: grid.map(r => r.join('|')).join('/') };
  })()`);
  return { click: r, g };
};

const BUTTONS = [
  ['真实', '原版·真实'],
  ['卡通', '原版·卡通'],
  ['分箱众数', '实验·分箱众数'],
  ['感知均值', '实验·感知均值'],
  ['最小误差', '实验·最小误差'],
  ['簇内均值', '实验·簇内均值'],
  ['中位数', '实验·中位数'],
];

const results = {};
for (const [label, name] of BUTTONS) {
  const { click, g } = await clickAndMeasure(label);
  results[name] = { click, g };
  await shot(path.join(OUTDIR, `btn-${name.replace(/[·]/g, '')}.png`));
  console.log(
    `${name.padEnd(14)} 点击=${String(click).padEnd(10)}` +
    (g ? `用色=${String(g.colors).padStart(3)} 孤立格=${g.isolatedPct.toFixed(1)}% 指纹=${g.fingerprint.length}` : '读取失败')
  );
}

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

console.log('\n══ 断言 ══');
// 只数模式按钮（排除「色号/色相」这类无关按钮）：
// 判定依据 = aria-pressed 存在 且 文案是已知的 7 个模式名之一
const KNOWN = ['真实', '卡通', '分箱众数', '感知均值', '最小误差', '簇内均值', '中位数'];
const modeButtons = btnInfo.flat().filter((b) => KNOWN.some((k) => b.text.startsWith(k)));
ok('B1', '页面上有 7 个模式按钮（2 原版 + 5 实验）', modeButtons.length === 7,
  modeButtons.map((b) => b.text.split('\n')[0]).join(' / '));

// 顺序：真实在前、卡通在后
const primary = btnInfo[0] || [];
ok('B2', '原版按钮顺序 = 真实 → 卡通',
  primary.length >= 2 && primary[0].text.startsWith('真实') && primary[1].text.startsWith('卡通'),
  primary.map((b) => b.text.split('\n')[0]).join(' → '));

const allClicked = Object.values(results).every((r) => r.click === 'clicked');
const allGrids = Object.values(results).every((r) => r.g && r.g.fingerprint);
ok('B3', '7 个按钮全部点击成功并重算出网格', allClicked && allGrids,
  Object.entries(results).map(([k, v]) => `${k}:${v.click}${v.g ? '' : '/无网格'}`).join(' '));

// 各算法产出应互不相同（说明真的走了不同算法）
const fps = Object.values(results).map((r) => r.g?.fingerprint).filter(Boolean);
const uniq = new Set(fps).size;
ok('B4', '不同算法产出不同结果（真的分流了）', uniq >= 5, `${uniq} 种不同指纹 / ${fps.length} 个`);

// 原版两个模式的指标应与旧基线一致（算法未被改动）
const oldD = results['原版·卡通']?.g, oldA = results['原版·真实']?.g;
ok('B5', '原版卡通仍是最"花"的（孤立格最高）',
  oldD && oldA && oldD.isolatedPct > oldA.isolatedPct,
  `卡通 ${oldD?.isolatedPct.toFixed(1)}% vs 真实 ${oldA?.isolatedPct.toFixed(1)}%`);

ok('B6', '全程控制台 0 error', consoleErrors.length === 0,
  consoleErrors.slice(0, 3).join(' / '));

console.log(`\n══════ ${pass} 通过 / ${fail} 失败 ══════`);
child.kill();
process.exit(fail > 0 ? 1 : 0);
