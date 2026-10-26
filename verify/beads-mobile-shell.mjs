/**
 * 工作台「拼豆」手机版外壳验收（对齐参考站）。
 *
 * 覆盖：底栏四项 / 画布悬浮施工条 / 常驻色板条 / 引导浮卡三档 /
 *      显示浮卡四项（分割线·间隔·线色·撒花）/ 点格子计数 / 关闭浮卡 /
 *      桌面右栏进度卡仍在。
 *
 * 用法：BASE=http://127.0.0.1:3000 node verify/beads-mobile-shell.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const APP = process.env.BASE || 'http://127.0.0.1:3000/';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUT_DIR = 'D:/git/my-project/zippland-perler-beads/verify';
const PORT = Number(process.env.PORT) || 9365;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'beadshell-'));
const child = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' }
);

let ws;
for (let i = 0; i < 80; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const page = list.find((t) => t.type === 'page');
    if (page) {
      ws = page.webSocketDebuggerUrl;
      break;
    }
  } catch {}
  await sleep(300);
}
if (!ws) {
  console.error('连不上 Chrome 调试端口');
  child.kill();
  process.exit(1);
}

const sock = new WebSocket(ws);
const events = [];
let id = 0;
const pend = new Map();
await new Promise((res, rej) => {
  sock.addEventListener('open', res);
  sock.addEventListener('error', rej);
});
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { ok, bad } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result);
  } else events.push(m);
});
const send = (method, params = {}) =>
  new Promise((ok, bad) => {
    const mid = ++id;
    pend.set(mid, { ok, bad });
    sock.send(JSON.stringify({ id: mid, method, params }));
  });
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => {
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
};
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [file], nodeId: picked.nodeId });
  return true;
};
const clickMode = (label) =>
  ev(`(()=>{const n=[...document.querySelectorAll('nav')].find(n=>n.textContent.includes('拼豆')&&n.querySelectorAll('button').length<=6);if(!n)return false;const b=[...n.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='${label}');if(!b)return false;b.click();return true})()`);
const clickDock = (label) =>
  ev(`(()=>{const n=document.querySelector('nav[aria-label="工作台面板"]');if(!n)return false;const b=[...n.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='${label}');if(!b)return false;b.click();return true})()`);

const canvasHash = `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>c.getBoundingClientRect().height>100);if(!cv)return 'nocanvas';const ctx=cv.getContext('2d');const d=ctx.getImageData(0,0,cv.width,cv.height).data;let s=0;for(let i=0;i<d.length;i+=17)s=(s*31+d[i])%1000000007;return s})()`;

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ' — ' + detail : ''}`);
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');

// ───────────── 手机 390 ─────────────
await send('Emulation.setDeviceMetricsOverride', {
  width: 390,
  height: 844,
  deviceScaleFactor: 2,
  mobile: true,
  screenWidth: 390,
  screenHeight: 844,
});
await send('Page.navigate', { url: APP });
for (let i = 0; i < 120; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'")) break;
  await sleep(500);
}
await sleep(1000);
await setFileOn('input[type=file]', IMAGE);
let ready = false;
for (let i = 0; i < 80; i++) {
  ready = await ev("!!document.querySelector('nav[aria-label=\"工作台面板\"]')");
  if (ready) break;
  await sleep(500);
}
check('上传后进入工作台（手机）', ready);
await sleep(1000);
check('切到拼豆模式', await clickMode('拼豆'));
await sleep(1200);
await shot(path.join(OUT_DIR, 'shell-1-beads.png'));

// 1) 底栏四项
const dock = await ev(
  `(()=>{const n=document.querySelector('nav[aria-label="工作台面板"]');if(!n)return null;const r=n.getBoundingClientRect();return {box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],tabs:[...n.querySelectorAll('button')].map(b=>{const q=b.getBoundingClientRect();return {t:(b.textContent||'').trim(),h:Math.round(q.height),w:Math.round(q.width)}})}})()`
);
check(
  '底栏 = 引导/显示/关于/下载',
  dock && JSON.stringify(dock.tabs.map((t) => t.t)) === JSON.stringify(['引导', '显示', '关于', '下载']),
  dock ? dock.tabs.map((t) => t.t).join(',') : 'no dock'
);
check('底栏各项高度 ≥44', dock && dock.tabs.every((t) => t.h >= 44), dock ? dock.tabs.map((t) => t.h).join('/') : '');
check('底栏在视口内', dock && dock.box[1] + dock.box[3] <= 844 && dock.box[0] >= 0 && dock.box[0] + dock.box[2] <= 390);

// 2) 悬浮施工条
const pill = await ev(
  `(()=>{const el=[...document.querySelectorAll('div')].find(d=>{const t=d.innerText||'';const r=d.getBoundingClientRect();return r.height>50&&r.height<90&&/\\d+\\/\\d+/.test(t)&&/%/.test(t)&&r.width>250});if(!el)return null;const r=el.getBoundingClientRect();return {box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],text:t=>0,raw:(el.innerText||'').replace(/\\n+/g,' | ')}})()`
);
check('画布上方有施工条', !!pill, pill ? pill.raw : 'missing');
check(
  '施工条含 色号 + 已摆/总数 + 百分比 + 计时',
  !!pill && /#[0-9A-F]{6}/i.test(pill.raw) && /\d+\/\d+/.test(pill.raw) && /%/.test(pill.raw) && /\d+:\d{2}/.test(pill.raw),
  pill ? pill.raw : ''
);
check('施工条贴在画布顶部（不压 header）', !!pill && pill.box[1] >= 48 && pill.box[1] < 200, pill ? String(pill.box[1]) : '');

// 3) 常驻色板条
const strip = await ev(
  `(()=>{const els=[...document.querySelectorAll('div')].filter(d=>{const s=getComputedStyle(d);if(s.position!=='fixed')return false;const r=d.getBoundingClientRect();return r.width>300&&r.height>40&&r.height<90&&r.top>600&&r.top<820&&d.querySelectorAll('button').length>1});const el=els[0];if(!el)return null;const r=el.getBoundingClientRect();const dots=[...el.querySelectorAll('button')];return {box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],count:dots.length,sizes:dots.slice(0,3).map(b=>Math.round(b.getBoundingClientRect().height))}})()`
);
check('底栏上方有常驻色板条', !!strip, strip ? `${strip.count} 个色点` : 'missing');
check('色点尺寸 ≥40', !!strip && strip.sizes.every((h) => h >= 40), strip ? strip.sizes.join('/') : '');

// 4) 引导浮卡
check('点底栏「引导」打开浮卡', await clickDock('引导'));
await sleep(700);
await shot(path.join(OUT_DIR, 'shell-2-guide.png'));
const guide = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');if(!d)return null;const r=d.getBoundingClientRect();const btns=[...d.querySelectorAll('button')].filter(b=>['最近优先','大块优先','边缘优先'].includes((b.textContent||'').trim())&&b.getBoundingClientRect().height>0).map(b=>({t:b.textContent.trim(),h:Math.round(b.getBoundingClientRect().height),pressed:b.getAttribute('aria-pressed')}));return {box:[Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)],text:(d.innerText||'').replace(/\\n+/g,' | '),btns}})()`
);
check('引导浮卡已展开且在视口内', !!guide && guide.box[2] > 300 && guide.box[1] > 300, guide ? `y=${guide.box[1]} h=${guide.box[3]}` : '');
check(
  '引导浮卡恰好三档（最近/大块/边缘）',
  !!guide && guide.btns.length === 3 && JSON.stringify(guide.btns.map((b) => b.t)) === JSON.stringify(['最近优先', '大块优先', '边缘优先']),
  guide ? guide.btns.map((b) => b.t).join(',') : ''
);
check('三档按钮高度 ≥44', !!guide && guide.btns.every((b) => b.h >= 44), guide ? guide.btns.map((b) => b.h).join('/') : '');
check(
  '引导浮卡里没有混进其它卡片（云端图纸/专心入口）',
  !!guide && !/云端图纸/.test(guide.text) && !/进入专心拼豆/.test(guide.text) && !/画布尺寸/.test(guide.text)
);
const guideChanged = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const b=[...d.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='最近优先'&&x.getBoundingClientRect().height>0);if(!b)return false;b.click();return true})()`
);
await sleep(400);
const guidePressed = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const b=[...d.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='最近优先'&&x.getBoundingClientRect().height>0);return b?b.getAttribute('aria-pressed'):null})()`
);
check('切换引导模式生效（选中态转移）', guideChanged && guidePressed === 'true', String(guidePressed));

// 5) 显示浮卡
check('点底栏「显示」打开浮卡', await clickDock('显示'));
await sleep(700);
await shot(path.join(OUT_DIR, 'shell-3-display.png'));
const display = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');if(!d)return null;const t=(d.innerText||'').replace(/\\n+/g,' | ');const r=d.querySelector('input[type=range]');return {text:t,range:r?{min:r.min,max:r.max,step:r.step,value:r.value}:null,switches:[...d.querySelectorAll('[role=switch]')].map(s=>s.getAttribute('aria-checked'))}})()`
);
check(
  '显示浮卡四行齐全（分割线/间隔/颜色/完成撒花）',
  !!display && /网格分割线/.test(display.text) && /间隔/.test(display.text) && /颜色/.test(display.text) && /完成撒花/.test(display.text)
);
check(
  '间隔滑杆范围 2–20、当前 10',
  !!display && display.range && display.range.min === '2' && display.range.max === '20' && display.range.value === '10',
  display && display.range ? `${display.range.min}-${display.range.max}=${display.range.value}` : ''
);

const hash0 = await ev(canvasHash);
const toggled = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const s=[...d.querySelectorAll('[role=switch]')][0];if(!s)return false;s.click();return true})()`
);
await sleep(600);
const hash1 = await ev(canvasHash);
check('打开网格分割线 → 画布变化', toggled && hash0 !== hash1, `${hash0} → ${hash1}`);

const setRange = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const r=d.querySelector('input[type=range]');if(!r)return false;const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;setter.call(r,'4');r.dispatchEvent(new Event('input',{bubbles:true}));r.dispatchEvent(new Event('change',{bubbles:true}));return true})()`
);
await sleep(500);
const hash2 = await ev(canvasHash);
const rangeLabel = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const m=(d.innerText||'').match(/(\\d+)\\s*格/);return m?m[1]:''})()`
);
check('拖间隔到 4 格 → 画布变化且标签跟上', setRange && hash1 !== hash2 && rangeLabel === '4', `label=${rangeLabel}`);

const colorPicked = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const b=[...d.querySelectorAll('button')].find(x=>x.getAttribute('aria-label')==='绿色');if(!b)return false;b.click();return true})()`
);
await sleep(500);
const hash3 = await ev(canvasHash);
check('点「颜色」里的绿色 → 分割线换色', colorPicked && hash2 !== hash3, `${hash2} → ${hash3}`);
await shot(path.join(OUT_DIR, 'shell-4-lines.png'));

const cele = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const s=[...d.querySelectorAll('[role=switch]')][1];if(!s)return null;const before=s.getAttribute('aria-checked');s.click();return {before}})()`
);
await sleep(300);
const celeAfter = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');return [...d.querySelectorAll('[role=switch]')][1].getAttribute('aria-checked')})()`
);
check('完成撒花开关可关', !!cele && cele.before === 'true' && celeAfter === 'false', `${cele && cele.before} → ${celeAfter}`);

// 6) 关闭浮卡 → 色板条回来
const closeOk = await ev(
  `(()=>{const d=document.querySelector('#workbench-drawer');const b=d.querySelector('button[aria-label="关闭面板"]');if(!b)return false;b.click();return true})()`
);
await sleep(500);
const drawerClosed = await ev(`(()=>{const d=document.querySelector('#workbench-drawer');return getComputedStyle(d).display==='none'})()`);
check('点 X 关掉浮卡', closeOk && drawerClosed);

// 7) 点画布格子 → 施工条计数 +1
const cv = await ev(
  `(()=>{const cv=[...document.querySelectorAll('canvas')].find(c=>c.getBoundingClientRect().height>100);if(!cv)return null;cv.scrollIntoView({block:'center'});const r=cv.getBoundingClientRect();return {x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2),w:Math.round(r.width)}})()`
);
const beforeText = await ev(
  `(()=>{const el=[...document.querySelectorAll('div')].find(d=>{const t=d.innerText||'';const r=d.getBoundingClientRect();return r.height>50&&r.height<90&&/\\d+\\/\\d+/.test(t)&&r.width>250});return el?(el.innerText||'').replace(/\\n+/g,' | '):''})()`
);
if (cv) {
  for (const dx of [0, -40, 40]) {
    const x = cv.x + dx;
    const y = cv.y + 30;
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(250);
  }
  await sleep(600);
}
const afterText = await ev(
  `(()=>{const el=[...document.querySelectorAll('div')].find(d=>{const t=d.innerText||'';const r=d.getBoundingClientRect();return r.height>50&&r.height<90&&/\\d+\\/\\d+/.test(t)&&r.width>250});return el?(el.innerText||'').replace(/\\n+/g,' | '):''})()`
);
const num = (t) => Number((t.match(/(\d+)\/(\d+)/) || [0, 0])[1]);
check('点画布格子 → 施工条已摆数增加', num(afterText) > num(beforeText), `${beforeText} → ${afterText}`);
await shot(path.join(OUT_DIR, 'shell-5-placed.png'));

// 窗口内无横向溢出
const overflow = await ev(`document.documentElement.scrollWidth - window.innerWidth`);
check('无横向溢出', overflow <= 0, String(overflow));

// ───────────── 桌面 1440 ─────────────
await send('Emulation.setDeviceMetricsOverride', {
  width: 1440,
  height: 900,
  deviceScaleFactor: 1,
  mobile: false,
  screenWidth: 1440,
  screenHeight: 900,
});
await send('Page.navigate', { url: APP });
for (let i = 0; i < 80; i++) {
  if (await ev("document.documentElement.getAttribute('data-app-hydrated')==='true'")) break;
  await sleep(400);
}
await sleep(1800);
// 桌面：可能弹出「恢复上次作品」——先恢复，恢复不了再重新上传
if (await ev("document.body.innerText.includes('恢复上次作品')")) {
  await ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').trim()==='恢复');if(b){b.click();return true}return false})()`);
  await sleep(2500);
}
if (!(await ev("document.body.innerText.includes('横轴切割数量')"))) {
  await setFileOn('input[type=file]', IMAGE);
  await sleep(3000);
}
await clickMode('拼豆');
await sleep(1200);
const desktop = await ev(
  `(()=>{const card=[...document.querySelectorAll('h3')].find(h=>(h.textContent||'').trim()==='拼豆进度');const dock=document.querySelector('nav[aria-label="工作台面板"]');return {card:!!card,dockVisible:dock?getComputedStyle(dock).display!=='none':false,cardRect:card?(()=>{const r=card.closest('section').getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]})():null}})()`
);
check('桌面右栏「拼豆进度」卡仍在（功能不退化）', desktop && desktop.card, desktop ? JSON.stringify(desktop.cardRect) : '');
check('桌面不出现手机底栏', desktop && desktop.dockVisible === false);
await shot(path.join(OUT_DIR, 'shell-6-desktop.png'));

const errors = events
  .filter((e) => e.method === 'Runtime.exceptionThrown')
  .map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text)
  .slice(0, 3);
check('控制台无异常', errors.length === 0, errors.join(' | '));

const failed = results.filter((r) => !r.ok);
console.log(`\n结论：${results.length - failed.length}/${results.length} 通过`);
if (failed.length) console.log('未通过：', failed.map((f) => f.name).join('；'));
child.kill();
process.exit(failed.length ? 1 : 0);
