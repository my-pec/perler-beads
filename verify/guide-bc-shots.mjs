/**
 * 拼豆引导 B+C 对比度效果验收（2026-10-27 用户选定「试试B+C」）。
 *
 * B 当前色描边/发光加强（白色主环 + 深色外缘 + 两圈光晕）
 * C 其余区域蒙半透明遮罩（未摆格重蒙、已摆格轻蒙 + 亮色打勾）
 *
 * 用法：BASE=http://127.0.0.1:5180 node verify/guide-bc-shots.mjs
 *
 * 断言（G0–G5）：
 *   G0 进入拼豆模式成功
 *   G1 引导开启：画布平均亮度显著低于引导关闭（蒙版生效）
 *   G2 引导开启：仍有亮像素（目标豆 + 描边没被蒙死）
 *   G3 引导关闭：亮像素占比高于开启态（蒙版确实可逆、不是画布坏了）
 *   G4 放大态截图存在
 *   G5 全程控制台无 error
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMAGE || 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/beads';
const PORT = Number(process.env.CDP_PORT || 9421);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-bc-'));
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
const waitFor = async (expr, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const rootId = doc.result?.root?.nodeId || doc.root?.nodeId;
  if (!rootId) return false;
  const picked = await send('DOM.querySelector', { nodeId: rootId, selector });
  const nodeId = picked.result?.nodeId ?? picked.nodeId;
  if (!nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId });
  return true;
};
const clickVisible = (text) =>
  ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.getBoundingClientRect().height>0&&(x.textContent||'').trim().startsWith(${JSON.stringify(text)}));if(!els.length)return false;els[0].click();return true})()`);

// 画布统计：只取最大的 canvas（排除小地图），统计平均亮度 / 亮暗像素占比
const CANVAS_STATS = `(() => {
  const cs = [...document.querySelectorAll('canvas')];
  if (!cs.length) return null;
  const cvs = cs.reduce((a, b) => (a.width * a.height >= b.width * b.height ? a : b));
  const ctx = cvs.getContext('2d');
  const { width: W, height: H } = cvs;
  const img = ctx.getImageData(0, 0, W, H).data;
  let sum = 0, n = 0, bright = 0, dark = 0;
  for (let y = 0; y < H; y += 2) {
    for (let x = 0; x < W; x += 2) {
      const i = (y * W + x) * 4;
      const lum = 0.299 * img[i] + 0.587 * img[i + 1] + 0.114 * img[i + 2];
      sum += lum; n++;
      if (lum > 140) bright++;
      if (lum < 70) dark++;
    }
  }
  return { avgLum: sum / n, brightRatio: bright / n, darkRatio: dark / n, W, H };
})()`;

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

await send('Page.navigate', { url: BASE + '/' });
await waitFor('document.readyState === "complete" && document.body && document.body.innerText.length > 20', 25000);
await waitFor("!!document.documentElement.getAttribute('data-app-hydrated')", 25000);
await sleep(1500);

console.log(`目标站点：${BASE}\n`);
const R = {};

// 上传图片 → 工作台 → 拼豆模式
R.fileOk = await setFileOn('input[type=file]', IMAGE);
await clickVisible('完成');
R.inWork = await waitFor("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')", 30000);
await sleep(1500);
await clickVisible('拼豆');
await sleep(2000);
R.g0 = await ev("document.body.innerText.includes('当前')||!!document.querySelector('canvas')");
await shot(path.join(OUTDIR, 'g0-guide-on.png'));

R.onStats = await ev(CANVAS_STATS);
console.log('引导开启画布统计：', JSON.stringify(R.onStats));

// 引导开关在 BeadProgressCard（手机端 display:none 但仍挂载）：
// 隐藏 input 的 click() 会冒泡到 React 根，能正常触发 onChange。
R.toggled = await ev(`(()=>{
  const inp=[...document.querySelectorAll('input[type=checkbox]')].find(x=>{
    const lab=x.closest('label'); return lab && lab.textContent.includes('高亮当前颜色');
  });
  if(!inp) return false;
  inp.click();
  return true;
})()`);
console.log('切换引导开关：', R.toggled);
await sleep(1800);
R.offStats = await ev(CANVAS_STATS);
console.log('引导关闭画布统计：', JSON.stringify(R.offStats));
await shot(path.join(OUTDIR, 'g3-guide-off.png'));

// 放大态：点两次「+」，看目标豆描边/光晕细节
await clickVisible('+');
await sleep(600);
await clickVisible('+');
await sleep(900);
await shot(path.join(OUTDIR, 'g4-zoom-guide-off.png'));
// 重新开引导再拍放大态
await ev(`(()=>{const inp=[...document.querySelectorAll('input[type=checkbox]')].find(x=>{const lab=x.closest('label');return lab&&lab.textContent.includes('高亮当前颜色');});if(inp){inp.click();return true}return false})()`);
await sleep(1800);
await shot(path.join(OUTDIR, 'g5-zoom-guide-on.png'));

const check = (name, ok, extra = '') => {
  console.log(`${ok ? '✅' : '❌'} ${name}${extra ? ' — ' + extra : ''}`);
  return ok ? 1 : 0;
};

let pass = 0, total = 0;
total++; pass += check('G0 进入拼豆模式', !!R.g0);

if (R.onStats && R.offStats) {
  total++; pass += check('G1 蒙版生效（开导亮度 < 关导亮度 − 15）',
    R.onStats.avgLum < R.offStats.avgLum - 15,
    `on=${R.onStats.avgLum.toFixed(1)} off=${R.offStats.avgLum.toFixed(1)}`);
  total++; pass += check('G2 开导仍有亮像素（目标豆没被蒙死）',
    R.onStats.brightRatio > 0.01,
    `bright=${(R.onStats.brightRatio * 100).toFixed(1)}%`);
  total++; pass += check('G3 关导亮像素更多（蒙版可逆）',
    R.offStats.brightRatio > R.onStats.brightRatio,
    `on=${(R.onStats.brightRatio * 100).toFixed(1)}% off=${(R.offStats.brightRatio * 100).toFixed(1)}%`);
} else {
  total += 3;
  console.log('⚠️  G1–G3 跳过——画布统计缺失');
}

total++; pass += check('G4 放大态截图存在',
  fs.existsSync(path.join(OUTDIR, 'g5-zoom-guide-on.png')));

const realErrors = consoleErrors.filter((e) => !/favicon|net::ERR|404/i.test(e));
total++; pass += check('G5 无 console error', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));

console.log(`\n结果：${pass}/${total} 通过`);
console.log(`截图目录：${OUTDIR}`);
child.kill();
process.exit(pass === total ? 0 : 1);
