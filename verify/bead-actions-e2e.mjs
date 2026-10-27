/**
 * 端到端验证：拼豆施工的三个关键动作（390×844 手机视口）。
 *
 * 用法：BASE=https://pindou.showai.online SHOT=1 node verify/bead-actions-e2e.mjs
 *
 * 断言（B1–B6）：
 *   B1 进入拼豆模式后右下角有三颗关键钮（专注/定位/✓ 完成本色）
 *   B2 「定位」把目标格滚到屏幕正中，并闪烁 2 秒标记
 *   B3 「✓」标记当前颜色完成 → 放撒花（「这个颜色拼完了！」）并自动换色
 *   B4 「专注（清屏）」：顶栏/底栏/色板条/信息行全隐藏，只剩施工条 + 三颗钮
 *   B5 再点一次恢复界面
 *   B6 全程控制台无 error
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
const SHOT = process.env.SHOT === '1';
const PORT = Number(process.env.CDP_PORT || 9401);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bead-act-'));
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
  // 注意：这里的 send 回的是整条 CDP 消息（含 .result），不是解包后的值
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
const clickByLabel = (label) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')===${JSON.stringify(label)}&&x.getBoundingClientRect().height>0);if(!b)return false;b.click();return true})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

await send('Page.navigate', { url: BASE + '/' });
await waitFor('document.readyState === "complete" && document.body && document.body.innerText.length > 20', 25000);
// 必须等 React 水合完，否则 file input 还没挂上事件
await waitFor("!!document.documentElement.getAttribute('data-app-hydrated')", 25000);
await sleep(1500);

console.log(`目标站点：${BASE}\n`);
const R = {};

// 上传图片 → 工作台 → 拼豆模式
R.fileOk = await setFileOn('input[type=file]', IMAGE);
// 手机竖屏可能弹「横屏设备」提示，点掉
await clickVisible('完成');
R.inWork = await waitFor("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')", 30000);
await sleep(1500);
await clickVisible('拼豆');
await sleep(1800);
if (SHOT) await shot(path.join(OUTDIR, 'b0-beads.png'));

// ── B1 三颗关键钮 ──
R.b1 = await ev(`(() => {
  const pick = (label) => {
    const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === label);
    return b ? { visible: b.getBoundingClientRect().height > 0, w: b.getBoundingClientRect().width } : null;
  };
  return {
    clean: pick('专注拼豆（清屏）'),
    locate: pick('定位到当前要拼的位置'),
    done: pick('标记当前颜色拼完（完结撒花）'),
  };
})()`);

// ── B2 定位：滚动 + 闪烁标记 ──
// 先放大两档：画布不超出视口时本来就滚不动，测不出定位效果
await clickByLabel('放大画布');
await sleep(500);
await clickByLabel('放大画布');
await sleep(800);
R.beforeLocate = await ev(`(() => {
  const el = document.querySelector('[data-canvas-scroll]');
  const canvas = el ? el.querySelector('canvas') : null;
  return el ? {
    left: el.scrollLeft, top: el.scrollTop, cw: el.clientWidth, ch: el.clientHeight,
    sw: el.scrollWidth, sh: el.scrollHeight,
    canvasW: canvas ? canvas.offsetWidth : 0, canvasH: canvas ? canvas.offsetHeight : 0,
  } : null;
})()`);
R.locateClick = await clickByLabel('定位到当前要拼的位置');
await sleep(1400); // smooth 滚动要一会儿
R.afterLocate = await ev(`(() => {
  const el = document.querySelector('[data-canvas-scroll]');
  return el ? { left: el.scrollLeft, top: el.scrollTop } : null;
})()`);
R.flash = await ev(`(() => {
  const el = [...document.querySelectorAll('div.animate-pulse')].find((x) => /shadow/.test(x.className));
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  const box = document.querySelector('[data-canvas-scroll]');
  const b = box ? box.getBoundingClientRect() : { left: 0, top: 0, right: 390, bottom: 844 };
  // 居中参照 = 滚动容器在屏幕上真正可见的那一块的中心（容器可能比屏幕高）
  const cx = (Math.max(b.left, 0) + Math.min(b.right, window.innerWidth)) / 2;
  const cy = (Math.max(b.top, 0) + Math.min(b.bottom, window.innerHeight)) / 2;
  return {
    found: true,
    dx: ((r.left + r.width / 2) - cx) / (Math.min(b.right, window.innerWidth) - Math.max(b.left, 0)),
    dy: ((r.top + r.height / 2) - cy) / (Math.min(b.bottom, window.innerHeight) - Math.max(b.top, 0)),
  };
})()`);
if (SHOT) await shot(path.join(OUTDIR, 'b2-locate.png'));

// ── B3 ✓ 完成本色 → 撒花 ──
R.pillBefore = await ev(`(() => {
  const el = [...document.querySelectorAll('div')].find((d) => {
    const t = d.innerText || '';
    return /\\d+\\/\\d+ · \\d+%/.test(t) && d.getBoundingClientRect().height > 0 && d.getBoundingClientRect().height < 140;
  });
  return el ? (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 40) : '';
})()`);
R.doneClick = await clickByLabel('标记当前颜色拼完（完结撒花）');
R.celebrate = await waitFor(`document.body.innerText.includes('这个颜色拼完了！')`, 12000);
await sleep(400);
if (SHOT) await shot(path.join(OUTDIR, 'b3-done-celebrate.png'));
await sleep(3200); // 等撒花结束
R.pillAfter = await ev(`(() => {
  const el = [...document.querySelectorAll('div')].find((d) => {
    const t = d.innerText || '';
    return /\\d+\\/\\d+ · \\d+%/.test(t) && d.getBoundingClientRect().height > 0 && d.getBoundingClientRect().height < 140;
  });
  return el ? (el.innerText || '').replace(/\\s+/g, ' ').slice(0, 40) : '';
})()`);

// ── B4 专注（清屏） ──
R.cleanClick = await clickByLabel('专注拼豆（清屏）');
await sleep(900);
R.cleanState = await ev(`(() => {
  const h = document.querySelector('header');
  const dock = [...document.querySelectorAll('nav button')].some((b) => b.getBoundingClientRect().height > 0 && b.textContent.trim() === '关于');
  const palette = [...document.querySelectorAll('button')].some((b) => {
    const label = b.getAttribute('aria-label') || '';
    return label.startsWith('换到 ') && b.getBoundingClientRect().height > 0;
  });
  const pill = [...document.querySelectorAll('div')].some((d) => {
    const t = d.innerText || '';
    return /\\d+\\/\\d+ · \\d+%/.test(t) && d.getBoundingClientRect().height > 0 && d.getBoundingClientRect().height < 140;
  });
  const btns = [
    ['专注拼豆（清屏）', '退出专注拼豆，恢复界面'], // 清屏后 aria-label 会切换
    ['定位到当前要拼的位置'],
    ['标记当前颜色拼完（完结撒花）'],
  ].map((labels) => {
    const b = [...document.querySelectorAll('button')].find((x) => labels.includes(x.getAttribute('aria-label')));
    return b ? b.getBoundingClientRect().height > 0 : false;
  });
  return {
    headerHidden: !h || h.getBoundingClientRect().height === 0,
    dockHidden: !dock,
    paletteHidden: !palette,
    pillVisible: pill,
    buttonsVisible: btns.every(Boolean),
  };
})()`);
if (SHOT) await shot(path.join(OUTDIR, 'b4-clean.png'));

// ── B5 再点恢复 ──
R.restoreClick = await clickByLabel('退出专注拼豆，恢复界面');
await sleep(900);
R.restored = await ev(`(() => {
  const h = document.querySelector('header');
  const dock = [...document.querySelectorAll('nav button')].some((b) => b.getBoundingClientRect().height > 0 && b.textContent.trim() === '关于');
  const palette = [...document.querySelectorAll('button')].some((b) => {
    const label = b.getAttribute('aria-label') || '';
    return label.startsWith('换到 ') && b.getBoundingClientRect().height > 0;
  });
  return {
    headerVisible: !!h && h.getBoundingClientRect().height > 0,
    dockVisible: dock,
    paletteVisible: palette,
  };
})()`);
if (SHOT) await shot(path.join(OUTDIR, 'b5-restored.png'));

R.consoleErrors = consoleErrors.slice();

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

const scrolled = (R.afterLocate?.left !== R.beforeLocate?.left) || (R.afterLocate?.top !== R.beforeLocate?.top);
// 定位的真正标准是「目标格落在屏幕中央」：滚动量变了，或本来就在中心附近
const centered = R.flash?.found === true && Math.abs(R.flash.dx ?? 1) < 0.25 && Math.abs(R.flash.dy ?? 1) < 0.25;

console.log('\n══ 断言 ══');
ok('B0', '上传图片进入工作台并切到拼豆', R.fileOk === true && R.inWork === true, `file=${R.fileOk} inWork=${R.inWork}`);
ok('B1', '右下角有 专注 / 定位 / ✓ 三颗关键钮',
  R.b1?.clean?.visible && R.b1?.locate?.visible && R.b1?.done?.visible,
  `专注=${R.b1?.clean?.visible} 定位=${R.b1?.locate?.visible} ✓=${R.b1?.done?.visible}`);
ok('B2', '「定位」把目标格移到屏幕正中并闪烁标记',
  R.locateClick === true && R.flash?.found === true && (scrolled || centered),
  `点击=${R.locateClick} 滚动 ${JSON.stringify(R.beforeLocate)} → ${JSON.stringify(R.afterLocate)} 偏移=${R.flash?.dx?.toFixed?.(2)},${R.flash?.dy?.toFixed?.(2)}`);
ok('B3', '「✓」放撒花（这个颜色拼完了）并自动换色',
  R.doneClick === true && R.celebrate === true && R.pillBefore !== R.pillAfter,
  `撒花=${R.celebrate} 施工条「${R.pillBefore}」→「${R.pillAfter}」`);
ok('B4', '专注（清屏）只留施工条 + 三颗钮',
  R.cleanClick === true && R.cleanState?.headerHidden && R.cleanState?.dockHidden &&
    R.cleanState?.paletteHidden && R.cleanState?.pillVisible && R.cleanState?.buttonsVisible,
  JSON.stringify(R.cleanState));
ok('B5', '再点一次恢复顶栏 / 底栏 / 色板条',
  R.restoreClick === true && R.restored?.headerVisible && R.restored?.dockVisible && R.restored?.paletteVisible,
  JSON.stringify(R.restored));
ok('B6', '全程控制台无 error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
child.kill();
process.exit(fail ? 1 : 0);
