/**
 * 草稿模式持久化回环：
 *   上传 → 选「卡通」→ 开「清理孤立杂点」→ 等草稿落盘 → 刷新 → 恢复
 *   期望：按钮仍选中卡通、去杂点仍勾选、画布指纹与刷新前一致。
 *
 * 用法：BASE=http://127.0.0.1:3102 node verify/quant-draft-e2e.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:3102').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PHOTO = process.env.PHOTO || 'D:/git/my-project/zippland-perler-beads/verify/quant/src/cartoon-flat.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/quant';
const PORT = Number(process.env.CDP_PORT || 9413);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = /\.png$/i.test(PHOTO) ? 'image/png' : 'image/jpeg';
const photoB64 = fs.readFileSync(PHOTO).toString('base64');
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qdraft-'));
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
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.method === 'Runtime.exceptionThrown') {
    exceptions.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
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

const goto = async () => {
  await send('Page.navigate', { url: BASE + '/' });
  if (!(await waitFor(`document.documentElement.getAttribute('data-app-hydrated')==='true'`, 30000))) {
    throw new Error('hydration timeout');
  }
};

const clickButton = (label) => ev(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => {
    const t = x.textContent.trim().split('\\n')[0];
    return x.getBoundingClientRect().height > 0 && t.startsWith(${JSON.stringify(label)});
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);

const toggleSpeckle = (on) => ev(`(() => {
  const b = [...document.querySelectorAll('input[type=checkbox]')].find((x) => {
    const l = x.closest('label');
    return l && l.textContent.includes('清理孤立杂点');
  });
  if (!b) return 'not-found';
  if (b.disabled) return 'disabled';
  if (b.checked !== ${on}) b.click();
  return 'ok';
})()`);

const state = () => ev(`(() => {
  const pressed = [...document.querySelectorAll('button')]
    .filter((b) => b.getAttribute('aria-pressed') === 'true' && b.getBoundingClientRect().height > 0)
    .map((b) => b.textContent.trim().split('\\n')[0]);
  const sp = [...document.querySelectorAll('input[type=checkbox]')].find((x) => {
    const l = x.closest('label');
    return l && l.textContent.includes('清理孤立杂点');
  });
  return { pressed, speckle: sp ? sp.checked : null, speckleDisabled: sp ? sp.disabled : null };
})()`);

const measure = () => ev(`(() => {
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
  let hash = 0;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const x = Math.min(W - 1, Math.floor(((i + 0.5) * W) / N));
    const y = Math.min(H - 1, Math.floor(((j + 0.5) * H) / M));
    const k = (y * W + x) * 4;
    if (d[k + 3] < 128) continue;
    const c = (d[k] << 16) | (d[k + 1] << 8) | d[k + 2];
    colors.add(c);
    hash = (hash * 31 + c) | 0;
  }
  return { hash, colors: colors.size, N, M };
})()`);

// ── 第一程：上传 + 选卡通 + 开去杂点 ──
await goto();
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
await waitFor("document.querySelectorAll('#color-card ul li button').length > 0", 60000);
await sleep(2000);
await ev(`(() => { const b = [...document.querySelectorAll('nav button')].find((x) => x.textContent.trim() === '调整'); if (b) b.click(); })()`);
await sleep(1000);

await clickButton('卡通');
await sleep(3500);
const t1 = await toggleSpeckle(true);
await sleep(4500);

const before = await measure();
const stateBefore = await state();
console.log('  刷新前', JSON.stringify(before), JSON.stringify(stateBefore));

// 再等一会儿，确保 1s 去抖 + IndexedDB 落盘都完成
await sleep(2000);

// ── 第二程：刷新 + 恢复 ──
await goto();
const promptAppeared = await waitFor(`(() => {
  return [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === '恢复' && b.getBoundingClientRect().height > 0);
})()`, 20000);
check('D1 刷新后出现「恢复上次作品」', promptAppeared);

if (promptAppeared) {
  await ev(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent.trim() === '恢复');
    if (b) b.click();
  })()`);
  await sleep(3000);
  // 恢复后抽屉是关的，重新打开再读按钮状态
  await ev(`(() => { const b = [...document.querySelectorAll('nav button')].find((x) => x.textContent.trim() === '调整'); if (b) b.click(); })()`);
  await sleep(1200);
}

const after = await measure();
const stateAfter = await state();
console.log('  恢复后', JSON.stringify(after), JSON.stringify(stateAfter));

check('D2 恢复后仍选中「卡通」', stateAfter.pressed.some((s) => s.startsWith('卡通')), stateAfter.pressed.join(' / '));
check('D3 恢复后去杂点仍勾选', stateAfter.speckle === true, String(stateAfter.speckle));
check('D4 恢复后的画布与刷新前一致', before && after && before.hash === after.hash,
  `${before?.hash} vs ${after?.hash}`);
check('D5 全程无未捕获异常', exceptions.length === 0, exceptions.slice(0, 2).join(' | '));

fs.writeFileSync(path.join(OUTDIR, 'quant-draft-e2e.json'), JSON.stringify({
  results, before, after, stateBefore, stateAfter, toggle: t1, exceptions,
}, null, 2));

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} 通过`);
sock.close(); child.kill();
await sleep(1200);
try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }); } catch {}
process.exit(failed.length ? 1 : 0);
