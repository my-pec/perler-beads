/**
 * 对齐验收脚本（ALIGNMENT-PLAN-2026-10-26.md 的 A1–A8 断言）。
 *
 * 用法：
 *   node verify/alignment-acceptance.mjs                     # 本地 http://127.0.0.1:3000
 *   BASE=https://pindou.showai.online node verify/alignment-acceptance.mjs
 *   SHOT=1 node verify/alignment-acceptance.mjs               # 顺便存截图到 verify/cmp/after-*.png
 *
 * 断言：
 *   A1 ⋮ 菜单点外部关闭 / Esc 关闭（W5）
 *   A2 拼豆施工条显示色号而不是 hex（W2）
 *   A3 全站没有「专心拼豆」，/focus 走 404（W1）
 *   A4 编辑模式没有「推荐电脑操作」，有手机小地图开关（W4）
 *   A5 预览模式底栏是 材质/阴影/画面/关于 + 悬浮缩放胶囊（W3）
 *   A6 上传→四模式→下载流程无异常，console 0 error（回归）
 *   A7 首页/画廊/404 有内容（回归）
 *   A8 桌面 1280 下四模式正常（回归）
 *
 * 退出码：0 = 全过；1 = 有失败项。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:3000').replace(/\/+$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/cmp';
const SHOT = process.env.SHOT === '1';
const PORT = Number(process.env.CDP_PORT || 9376);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const ok = (id, name, pass, detail = '') => {
  results.push({ id, name, pass, detail });
  console.log(`${pass ? '✅' : '❌'} ${id} ${name}${detail ? ` — ${detail}` : ''}`);
};

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'align-acc-'));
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
  if (m.method === 'Runtime.exceptionThrown') {
    consoleErrors.push(m.params.exceptionDetails?.exception?.description || m.params.exceptionDetails?.text || 'exception');
  }
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
    consoleErrors.push('console.error: ' + (m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160));
  }
  if (m.id && pend.has(m.id)) {
    const { ok: o, bad } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? bad(new Error(JSON.stringify(m.error))) : o(m.result);
  }
});
const send = (method, params = {}) =>
  new Promise((o, bad) => { const mid = ++id; pend.set(mid, { ok: o, bad }); sock.send(JSON.stringify({ id: mid, method, params })); });
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => {
  if (!SHOT) return;
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

const setViewport = (width, height, mobile = true) =>
  send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile, screenWidth: width, screenHeight: height });

const goto = async (url) => {
  await send('Page.navigate', { url });
  for (let i = 0; i < 80; i++) {
    if (await ev('document.readyState==="complete" && document.body && document.body.innerText.length>20')) break;
    await sleep(400);
  }
  for (let i = 0; i < 25; i++) {
    if (await ev("!!document.documentElement.getAttribute('data-app-hydrated')")) break;
    await sleep(300);
  }
  await sleep(1500);
};

// 点可见按钮（必须过滤掉 display:none 的桌面副本）
const clickVisible = (text) =>
  ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.getBoundingClientRect().height>0&&(x.textContent||'').trim().startsWith('${text}'));if(!els.length)return false;els[0].click();return true})()`);

const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};

const bodyText = () => ev('(document.body.innerText||"").replace(/\\s+/g," ")');

// ══════════ 手机视口 390×844 ══════════
await setViewport(390, 844, true);

// ── A7 回归：首页 / 画廊 / 404 ──
await goto(BASE + '/');
const homeText = await bodyText();
ok('A7', '首页有内容（上传入口/定位语/社区画廊入口）',
  // 2026-10-27 首页改版成玻璃质感后去掉了色板条与 MARD 文案，
  // 断言跟着改成新首页实际有的标记，别再拿旧文案当失败项。
  /上传图片|导入底稿/.test(homeText) && /社区画廊/.test(homeText) && /像素画|拼豆/.test(homeText),
  homeText.slice(0, 60));
await shot(path.join(OUTDIR, 'after-home.png'));

await goto(BASE + '/gallery');
const galleryText = await bodyText();
ok('A7b', '画廊页有内容', galleryText.length > 20 && /画廊|全部|公开|导入/.test(galleryText), galleryText.slice(0, 50));
await shot(path.join(OUTDIR, 'after-gallery.png'));

await goto(BASE + '/__no_such_page__');
const notFoundText = await bodyText();
ok('A7c', '404 页有内容且不是空白', notFoundText.length > 10, notFoundText.slice(0, 50));
await shot(path.join(OUTDIR, 'after-404.png'));

// ── A3 专注拼豆已下线 ──
// 线上 /focus 由 _redirects 302 回首页；本地静态服务走 404.html。
// 两种都算对：只要页面里没有「专心拼豆」，且最终落在首页或 404 页。
await goto(BASE + '/focus');
const focusText = await bodyText();
const focusPath = await ev('location.pathname');
const focusGone = !/专心拼豆/.test(focusText) && (focusPath === '/' || /404|不存在|回到首页|没找到|拼不出来/.test(focusText) || focusText.length < 40);
ok('A3', '/focus 已下线（回首页或 404，无「专心拼豆」）', focusGone, `${focusPath} | ${focusText.slice(0, 40)}`);

await goto(BASE + '/');
const homeHasFocus = /专心拼豆/.test(await bodyText());
ok('A3b', '首页没有「专心拼豆」入口', !homeHasFocus);

// ── A1 ⋮ 菜单关闭 ──
const opened = await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>{const r=x.getBoundingClientRect();return r.top<70&&r.right>340&&r.width<60&&r.height>0});if(b){b.click();return true}return false})()`);
await sleep(800);
const menuVisible = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>{const r=x.getBoundingClientRect();return r.width>150&&r.height>25&&/色板设置/.test((x.textContent||'').trim())&&r.height>0});return !!b})()`);
let a1 = opened && menuVisible;
if (a1) {
  // 真实点击页面空白处（不是 evaluate click，React 的 pointerdown 才会触发）
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 30, y: 700, button: 'left', clickCount: 1 });
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 30, y: 700, button: 'left', clickCount: 1 });
  await sleep(700);
  const closedByOutside = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>{const r=x.getBoundingClientRect();return r.width>150&&r.height>25&&/色板设置/.test((x.textContent||'').trim())&&r.height>0});return !b})()`);
  ok('A1', '⋮ 菜单点外部关闭', closedByOutside);

  // 再开一次，用 Esc 关
  await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>{const r=x.getBoundingClientRect();return r.top<70&&r.right>340&&r.width<60&&r.height>0});if(b){b.click();return true}return false})()`);
  await sleep(700);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(700);
  const closedByEsc = await ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>{const r=x.getBoundingClientRect();return r.width>150&&r.height>25&&/色板设置/.test((x.textContent||'').trim())&&r.height>0});return !b})()`);
  ok('A1b', '⋮ 菜单 Esc 关闭', closedByEsc);
} else {
  ok('A1', '⋮ 菜单点外部关闭', false, '菜单没打开');
  ok('A1b', '⋮ 菜单 Esc 关闭', false, '菜单没打开');
}

// ── 进入工作台 ──
await goto(BASE + '/');
const fileOk = await setFileOn('input[type=file]', IMAGE);
let inWork = false;
for (let i = 0; i < 50; i++) {
  if (await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')")) break;
  await sleep(400);
}
if (await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')")) {
  await clickVisible('完成');
  await sleep(1500);
}
for (let i = 0; i < 60; i++) {
  inWork = await ev("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')");
  if (inWork) break;
  await sleep(400);
}
await sleep(1200);
ok('A6', '上传图片进入工作台', fileOk && inWork);

// ── A2 拼豆施工条显示色号 ──
await clickVisible('拼豆');
await sleep(1500);
const pillText = await ev(`(()=>{
  const el=[...document.querySelectorAll('div')].find(d=>{const t=(d.innerText||'');return /\\d+\\/\\d+ · \\d+%/.test(t)&&d.getBoundingClientRect().height>0&&d.getBoundingClientRect().height<120&&d.className.includes('rounded-2xl')});
  return el?(el.innerText||'').replace(/\\s+/g,' '):'';
})()`);
// 色号形如 C09 / D15 / A3（字母+数字），不是 #RRGGBB
const hasCode = /[A-Za-z]{1,3}\s?-?\d{1,3}/.test(pillText) && !/^#/.test((pillText.split(' ')[0] || '').trim());
ok('A2', '拼豆施工条显示色号（不是 hex）', !!pillText && hasCode, pillText.slice(0, 60));
await shot(path.join(OUTDIR, 'after-beads.png'));

// ── A5 预览模式底栏 + 悬浮缩放胶囊 ──
await clickVisible('预览');
await sleep(1500);
const dockLabels = await ev(`(()=>{
  const nav=document.querySelector('nav[aria-label="工作台面板"]');
  if(!nav)return '';
  return [...nav.querySelectorAll('button')].map(b=>(b.textContent||'').trim()).filter(Boolean).join('/');
})()`);
const dockOk = /材质/.test(dockLabels) && /阴影/.test(dockLabels) && /画面/.test(dockLabels) && /关于/.test(dockLabels);
ok('A5', '预览模式底栏 = 材质/阴影/画面/关于', dockOk, dockLabels);
const capsuleOk = await ev(`!![...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='恢复适应视口'&&b.getBoundingClientRect().height>0)`);
ok('A5b', '预览模式有悬浮「适应」缩放胶囊', capsuleOk);
if (capsuleOk) {
  await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='恢复适应视口'&&x.getBoundingClientRect().height>0);if(b){b.click();return true}return false})()`);
  await sleep(800);
}
await shot(path.join(OUTDIR, 'after-preview.png'));

// 点开「材质」页签，看得到材质选项
const materialOk = await ev(`(()=>{
  const nav=document.querySelector('nav[aria-label="工作台面板"]');
  const btn=nav&&[...nav.querySelectorAll('button')].find(b=>(b.textContent||'').trim()==='材质'&&b.getBoundingClientRect().height>0);
  if(!btn)return false;btn.click();return true})()`);
await sleep(900);
const materialVisible = await ev(`(()=>{const t=document.body.innerText||'';return /材质/.test(t)&&/哑光|磨砂|光泽|塑料/.test(t)})()`);
ok('A5c', '预览「材质」页签能打开设置', materialOk && materialVisible);
await shot(path.join(OUTDIR, 'after-preview-material.png'));

// ── A4 编辑模式 ──
await clickVisible('编辑');
await sleep(1500);
const editText = await bodyText();
ok('A4', '编辑模式没有「推荐电脑操作」', !/推荐电脑操作/.test(editText));
const minimapBtn = await ev(`!![...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='显示小地图'||b.getAttribute('aria-label')==='隐藏小地图')`);
ok('A4b', '编辑模式有小地图开关', minimapBtn);
await shot(path.join(OUTDIR, 'after-edit.png'));

// ── A6 回归：四模式切换 + 下载 ──
for (const mode of ['优化', '预览', '拼豆', '编辑']) {
  await clickVisible(mode);
  await sleep(900);
}
const downloadBtn = await ev(`!![...document.querySelectorAll('button')].find(b=>b.getAttribute('aria-label')==='下载图纸'&&b.getBoundingClientRect().height>0)`);
ok('A6b', '下载按钮存在', downloadBtn);
const errCount = consoleErrors.length;
ok('A6c', '控制台无 error', errCount === 0, errCount ? consoleErrors.slice(0, 2).join(' ; ') : '');

// ══════════ 桌面 1280×900 回归 ══════════
await setViewport(1280, 900, false);
await goto(BASE + '/');
await setFileOn('input[type=file]', IMAGE);
for (let i = 0; i < 50; i++) {
  if (await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')")) break;
  await sleep(400);
}
if (await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')")) {
  await clickVisible('完成');
  await sleep(1500);
}
for (let i = 0; i < 60; i++) {
  if (await ev("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')")) break;
  await sleep(400);
}
await sleep(1200);
let desktopOk = true;
for (const mode of ['优化', '编辑', '预览', '拼豆']) {
  const clicked = await clickVisible(mode);
  await sleep(1000);
  if (!clicked) desktopOk = false;
}
const desktopRightCol = await ev(`document.body.innerText.includes('预览设置')||document.body.innerText.includes('拼豆进度')||document.body.innerText.includes('出图参数')||document.body.innerText.includes('图层')`);
ok('A8', '桌面 1280 四模式可切换、右栏正常', desktopOk && desktopRightCol);
await shot(path.join(OUTDIR, 'after-desktop.png'));

const finalErr = consoleErrors.length;
ok('A6d', '全程控制台 0 error（含桌面）', finalErr === 0, finalErr ? consoleErrors.slice(0, 3).join(' ; ') : '');

child.kill();
await (async () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 2 }); return; } catch { await sleep(400); } } })();

const failed = results.filter((r) => !r.pass);
console.log(`\n===== 结果：${results.length - failed.length}/${results.length} 通过 =====`);
if (failed.length) {
  console.log('失败项：');
  for (const f of failed) console.log(`  ❌ ${f.id} ${f.name} ${f.detail}`);
}
fs.writeFileSync(path.join(OUTDIR, 'acceptance.json'), JSON.stringify({ base: BASE, results }, null, 2));
process.exit(failed.length ? 1 : 0);
