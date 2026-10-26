/**
 * 两站逐页截图对比（手机 390×844，浅色）。
 *
 * 用法：node verify/ui-compare-shots.mjs
 * 产出：verify/cmp/<target>-<page>.png + verify/cmp/<target>-controls.json
 *
 * 页面清单：home / menu / workbench(优化) / 编辑 / 预览 / 拼豆 / gallery / 404
 * 补充（各自特有页）：ours /focus、ours /admin/login、ref /admin
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = 'D:/git/my-project/zippland-perler-beads/verify/sample-gradient.png';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/cmp';
const PORT = Number(process.env.CDP_PORT || 9372);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});

const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uishot-'));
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
await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
sock.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) {
    const { ok, bad } = pend.get(m.id);
    pend.delete(m.id);
    m.error ? bad(new Error(JSON.stringify(m.error))) : ok(m.result);
  }
});
const send = (method, params = {}) =>
  new Promise((ok, bad) => { const mid = ++id; pend.set(mid, { ok, bad }); sock.send(JSON.stringify({ id: mid, method, params })); });
const ev = async (expression) =>
  (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const shot = async (file) => {
  const s = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(file, Buffer.from(s.data, 'base64'));
  console.log('  📸', path.basename(file));
};

await send('Page.enable');
await send('Runtime.enable');
await send('DOM.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844 });
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

const goto = async (url) => {
  await send('Page.navigate', { url });
  for (let i = 0; i < 80; i++) {
    if (await ev('document.readyState==="complete" && document.body && document.body.innerText.length>20')) break;
    await sleep(400);
  }
  // 等 hydration 标记（我们有；参考站没有就多等一会）
  for (let i = 0; i < 20; i++) {
    if (await ev("!!document.documentElement.getAttribute('data-app-hydrated') || document.readyState==='complete'")) break;
    await sleep(300);
  }
  await sleep(1800);
};

const dumpControls = () =>
  ev(`(()=>{const seen=new Set();const out=[];for(const el of document.querySelectorAll('button,a,[role=button],summary,input,select')){const r=el.getBoundingClientRect();if(r.width<10||r.height<10)continue;if(el.tagName==='INPUT'&&el.type!=='file'&&el.type!=='text'&&el.type!=='email'&&el.type!=='password'&&el.type!=='search')continue;const t=(((el.innerText||'')+' '+(el.getAttribute('aria-label')||'')+' '+(el.placeholder||'')).trim()).replace(/\\s+/g,' ').slice(0,30);if(!t)continue;const key=t+'@'+Math.round(r.top);if(seen.has(key))continue;seen.add(key);out.push(t)}return out})()`);

const clickText = (text) =>
  ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.getBoundingClientRect().height>0&&(x.textContent||'').trim().startsWith('${text}'));if(!els.length)return false;els[0].click();return true})()`);

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'");

async function runTarget(target, BASE) {
  console.log(`\n================ ${target} (${BASE}) ================`);
  const name = (p) => path.join(OUTDIR, `${target}-${p}.png`);
  const controls = {};

  // 1. 首页落地
  await goto(BASE + '/');
  controls['home'] = await dumpControls();
  await shot(name('home'));

  // 2. ⋮ 菜单（顶栏右侧小按钮）
  const menuOpened = await ev(
    `(()=>{const b=[...document.querySelectorAll('button')].find(x=>{const r=x.getBoundingClientRect();return r.top<60&&r.right>340&&r.width<60&&r.height>0});if(b){b.click();return true}return false})()`
  );
  await sleep(900);
  if (menuOpened) {
    controls['menu'] = await dumpControls();
    await shot(name('menu'));
    // 用真实鼠标点击左上角空白处关闭菜单（Esc 对两边都不生效）
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 30, y: 640, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 30, y: 640, button: 'left', clickCount: 1 });
    await sleep(700);
    const stillOpen = await ev(
      `(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>{const r=x.getBoundingClientRect();return r.width>150&&r.height>30&&/色板设置|社区画廊/.test((x.textContent||'').trim())&&r.top<300});return !!b})()`
    );
    if (stillOpen) {
      // 我们的下拉菜单对背景点击 / Esc 都不关，只能再点一次 ⋮ 切换
      await ev(
        `(()=>{const b=[...document.querySelectorAll('button')].find(x=>{const r=x.getBoundingClientRect();return r.top<60&&r.right>340&&r.width<60&&r.height>0});if(b){b.click();return true}return false})()`
      );
      await sleep(600);
    }
    console.log('  菜单已关闭:', !(await ev(
      `(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>{const r=x.getBoundingClientRect();return r.width>150&&r.height>30&&/色板设置/.test((x.textContent||'').trim())&&r.top<300});return !!b})()`
    )));
  }

  // 3. 上传进工作台
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (picked?.nodeId) {
    await send('DOM.setFileInputFiles', { files: [IMAGE], nodeId: picked.nodeId });
    let inEditor = false;
    for (let i = 0; i < 40; i++) {
      inEditor = await ev("document.body.innerText.includes('编辑图片')||document.body.innerText.includes('拖动四角')");
      if (inEditor) break;
      await sleep(400);
    }
    if (inEditor) { await clickText('完成'); await sleep(1500); }
    let inWork = false;
    for (let i = 0; i < 60; i++) {
      inWork = await ev("document.body.innerText.includes('横轴切割数量')||document.body.innerText.includes('拼豆')");
      if (inWork) break;
      await sleep(400);
    }
    await sleep(1500);
    console.log('  进工作台:', inWork);
    controls['workbench'] = await dumpControls();
    await shot(name('workbench'));

    for (const mode of ['编辑', '预览', '拼豆']) {
      const ok = await clickText(mode);
      await sleep(1400);
      if (!ok) { console.log(`  模式 ${mode}: 入口没找到`); continue; }
      controls[`mode-${mode}`] = await dumpControls();
      await shot(name(`mode-${mode}`));
    }
  } else {
    console.log('  没找到 input[type=file]');
  }

  // 4. 画廊
  await goto(BASE + '/gallery');
  controls['gallery'] = await dumpControls();
  await shot(name('gallery'));

  // 5. 404
  await goto(BASE + '/__no_such_page__');
  controls['404'] = await dumpControls();
  await shot(name('404'));

  // 6. 各自特有页
  if (target === 'ours') {
    await goto(BASE + '/admin/login');
    controls['admin-login'] = await dumpControls();
    await shot(name('admin-login'));

    await goto(BASE + '/');
    await ev(`(() => {
      const N = 20, M = 20;
      const A = { color: '#FF4D6D', count: 134 };
      const B = { color: '#2B2D42', count: 266 };
      const px = Array.from({ length: M }, (_, y) =>
        Array.from({ length: N }, (_, x) => ({ color: (x + y) % 3 === 0 ? A.color : B.color })));
      localStorage.setItem('focusMode_pixelData', JSON.stringify(px));
      localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
      localStorage.setItem('focusMode_colorCounts', JSON.stringify({ [A.color]: A, [B.color]: B }));
      localStorage.setItem('focusMode_selectedColorSystem', JSON.stringify('MARD'));
      return 'seeded';
    })()`);
    await goto(BASE + '/focus');
    controls['focus'] = await dumpControls();
    await shot(name('focus'));
  } else {
    // 参考站 /admin（无独立 login 路由）
    await goto(BASE + '/admin');
    controls['admin'] = await dumpControls();
    await shot(name('admin'));
  }

  fs.writeFileSync(path.join(OUTDIR, `${target}-controls.json`), JSON.stringify(controls, null, 2));
}

await runTarget('ours', 'https://pindou.showai.online');
await runTarget('ref', 'https://perlerbeads.zippland.com');

child.kill();
await (async () => { for (let i = 0; i < 8; i++) { try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 2 }); return; } catch { await sleep(400); } } })();
console.log('\n完成');
process.exit(0);
