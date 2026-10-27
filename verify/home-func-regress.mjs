// 首页改版功能回归：确认所有入口还在原来的行为上（不改功能，只改皮）
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.APP_BASE || 'http://127.0.0.1:3121/';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hfunc-'));
const child = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9412', `--user-data-dir=${profile}`, '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws;
for (let i = 0; i < 60; i++) { try { const l = await (await fetch('http://127.0.0.1:9412/json/list')).json(); const p = l.find(t => t.type === 'page'); if (p) { ws = p.webSocketDebuggerUrl; break; } } catch {} await sleep(300); }
const sock = new WebSocket(ws);
let id = 0; const pend = new Map();
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', e => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { const { ok, bad } = pend.get(m.id); pend.delete(m.id); m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result); } });
const send = (m, p = {}) => new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method: m, params: p })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
const clickText = (t) => ev(`(() => { const b = [...document.querySelectorAll('button,a')].find(x => x.textContent.trim().startsWith('${t}')); if (!b) return false; b.click(); return true; })()`);

await send('Page.enable'); await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: APP });
for (let i = 0; i < 60; i++) { if (await ev("document.body && document.body.innerText.includes('上传图片')")) break; await sleep(400); }
await sleep(1200);

const report = {};

// 1) 所有入口文案都在
report.entries = await ev(`(() => {
  const t = document.body.innerText;
  const want = ['上传图片 / 导入底稿','空白画布','分享码导入','社区画廊','云端图纸','素材隐私','反馈与建议','我的图纸','登录 / 注册','写一条反馈'];
  return { missing: want.filter(w => !t.includes(w)) };
})()`);

// 2) 画廊是站内链接
report.galleryHref = await ev(`(() => { const a = [...document.querySelectorAll('a')].find(x => x.textContent.includes('社区画廊')); return a ? a.getAttribute('href') : null; })()`);

// 3) 拖放区仍绑定了 drop（button 的直接父级就是玻璃容器；改版后不再有虚线框，
//    所以直接查 React fiber 上的 onDrop/onDragOver，比看 className 更实在）
report.dropZone = await ev(`(() => {
  const btn = [...document.querySelectorAll('button')].find(b => b.textContent.includes('上传图片'));
  const zone = btn?.parentElement;
  if (!zone) return null;
  const fk = Object.keys(zone).find(k => k.startsWith('__reactFiber$'));
  const p = fk ? zone[fk].memoizedProps : null;
  return {
    tag: zone.tagName,
    hasDrop: typeof p?.onDrop === 'function',
    hasDragOver: typeof p?.onDragOver === 'function',
    glass: zone.className.includes('backdrop-blur-xl'),
    dashed: zone.className.includes('border-dashed'),
  };
})()`);

// 4) 「空白画布」点击后展开比例选择，再点一次收起（等 React 状态落地）
report.blankBefore = await ev(`document.body.innerText.includes('选择画布比例')`);
await clickText('空白画布');
await sleep(500);
report.blankAfterOpen = await ev(`document.body.innerText.includes('选择画布比例')`);
await clickText('空白画布');
await sleep(500);
report.blankAfterClose = await ev(`document.body.innerText.includes('选择画布比例')`);

// 5) 「分享码导入」打开弹窗
await clickText('分享码导入');
await sleep(600);
report.shareModal = await ev(`(() => { const t = document.body.innerText; return { open: /分享码|导入图纸|输入分享码/.test(t) }; })()`);
// 关掉弹窗（ESC）
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await sleep(500);

// 6) 「写一条反馈」打开反馈弹窗
await clickText('写一条反馈');
await sleep(700);
report.feedbackModal = await ev(`(() => { const t = document.body.innerText; return { open: /反馈|建议/.test(t) }; })()`);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await sleep(500);

// 7) 「登录 / 注册」打开账号弹窗
await clickText('登录 / 注册');
await sleep(700);
report.accountModal = await ev(`(() => { const t = document.body.innerText; return { open: /登录|注册|账号/.test(t) }; })()`);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await sleep(500);

// 8) 「我的图纸」打开云端列表弹窗
await clickText('我的图纸');
await sleep(900);
report.cloudModal = await ev(`(() => { const t = document.body.innerText; return { open: /我的图纸|云端|登录后/.test(t) }; })()`);
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
await sleep(500);

// 9) 比例按钮能建画布 → 切到工作台
await clickText('空白画布');
await sleep(400);
await clickText('1:1');
await sleep(1800);
report.afterPreset = await ev(`(() => ({
  homeGone: !document.body.innerText.includes('上传图片 / 导入底稿'),
  hasWorkbench: /网格|色板/.test(document.body.innerText),
}))()`);

// 10) 回到首页（有作品时先弹确认）
await ev(`(() => { const b = document.querySelector('button[aria-label="回到首页"]'); if (b) b.click(); })()`);
await sleep(700);
report.confirmShown = await ev(`(() => {
  const btns = [...document.querySelectorAll('button')].map(b => b.textContent.trim());
  return btns.filter(t => /清空|确定|确认|取消/.test(t));
})()`);
// 点确认（弹窗里的确认按钮文案是「回到首页」）
await ev(`(() => { const b = [...document.querySelectorAll('button')].find(x => /^回到首页$/.test(x.textContent.trim())); if (b) b.click(); })()`);
await sleep(1500);
report.afterGoHome = await ev(`(() => ({ homeVisible: document.body.innerText.includes('上传图片 / 导入底稿') }))()`);

console.log(JSON.stringify(report, null, 2));
child.kill(); process.exit(0);
