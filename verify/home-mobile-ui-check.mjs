// 手机首页回归：独立 Chrome 渲染截图、尺寸与入口交互；不访问生产服务。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const APP = process.env.APP_BASE || 'http://127.0.0.1:3136';
const port = 9387;
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'home-mobile-'));
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--proxy-server=direct=', '--proxy-bypass-list=*', 'about:blank',
], { stdio: 'ignore' });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let sock;
let id = 0;
const pending = new Map();
const results = [];
const check = (name, pass, detail = '') => {
  results.push(Boolean(pass));
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${detail}`);
};
try {
  let target;
  for (let i = 0; i < 60; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch {}
    if (target) break;
    await pause(200);
  }
  if (!target) throw new Error('Chrome 未就绪');
  sock = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { sock.onopen = resolve; sock.onerror = reject; });
  sock.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      clearTimeout(p.timer);
      if (msg.error) p.reject(new Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const key = ++id;
    const timer = setTimeout(() => { pending.delete(key); reject(new Error(`CDP 超时 ${method}`)); }, 30000);
    pending.set(key, { resolve, reject, timer });
    sock.send(JSON.stringify({ id: key, method, params }));
  });
  const ev = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result?.value;
  };
  const until = async expression => {
    for (let i = 0; i < 120; i++) {
      if (await ev(expression)) return;
      await pause(250);
    }
    throw new Error(`页面等待超时：${expression}`);
  };
  const shot = async name => {
    // 仅屏蔽开发工具角标，不修改产品界面；正式构建本来没有该角标。
    await ev(`(() => { if (!document.getElementById('hide-dev-tools')) { const style = document.createElement('style'); style.id='hide-dev-tools'; style.textContent='nextjs-portal { visibility: hidden !important; }'; document.head.append(style); } })()`);
    const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(`verify/${name}.png`, Buffer.from(r.data, 'base64'));
  };
  const clickText = async text => {
    const label = JSON.stringify(text);
    const point = await ev(`(() => { const b = [...document.querySelectorAll('button')].find(b=>b.offsetHeight && b.innerText.includes(${label})); if (!b) return null; b.scrollIntoView({block:'center',behavior:'instant'}); const r=b.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2}; })()`);
    if (!point) return false;
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    return true;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of [320, 390, 430, 640, 1440]) {
    const height = width === 320 ? 568 : width < 640 ? 844 : 900;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
    await send('Page.navigate', { url: APP });
    await until(`!!document.querySelector('[data-home-landing]') && [...document.querySelectorAll('button')].some(b => b.innerText.includes('上传图片') && !b.disabled)`);
    await ev('document.fonts.ready');
    await pause(300);
    const probe = await ev(`(() => {
      const home=document.querySelector('[data-home-landing]');
      const umbrella=home.querySelector('[role="img"]');
      const upload=[...home.querySelectorAll('button')].find(b=>b.innerText.includes('上传图片'));
      const intro=home.querySelector('h1 > span:last-child');
      const r=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,w:b.width,h:b.height,bottom:b.bottom,right:b.right}};
      const visible=e=>e.getClientRects().length>0 && getComputedStyle(e).display!=='none';
      const quick=[...home.querySelectorAll('a,button')].filter(e=>visible(e) && ['空白画布','分享码导入','社区画廊'].some(t=>e.innerText.includes(t)));
      return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth, umbrella:r(umbrella), upload:r(upload), dots:umbrella.querySelectorAll('span').length,
      introVisible:visible(intro), quick:quick.map(e=>({text:e.innerText,rect:r(e),overflow:e.scrollWidth>e.clientWidth})),
      layout:getComputedStyle(umbrella.parentElement).display, libraryVisible:[...home.querySelectorAll('[aria-label="图纸与灵感"]')].some(visible),
      heading:r(home.querySelector('h1')), gallery:quick.find(e=>e.tagName==='A')?.getAttribute('href')};
    })()`);
    check(`${width}px 无横向溢出`, !probe.overflow);
    check(`${width}px 保留完整像素伞`, probe.dots === 272 && probe.umbrella.w > 0);
    check(`${width}px 三个快捷入口不挤字且可点击`, probe.quick.length === 3 && probe.quick.every(x=>!x.overflow && x.rect.h >= 44), JSON.stringify(probe.quick.map(x=>x.rect)));
    check(`${width}px 画廊链接保留`, probe.gallery === '/gallery');
    if (width < 640) {
      check(`${width}px 上传入口在首屏上半区`, probe.upload.bottom < 520 && probe.upload.h >= 44, JSON.stringify(probe.upload));
      check(`${width}px 启用手机专属内容`, probe.introVisible && probe.libraryVisible && probe.layout === 'block');
      check(`${width}px 伞居中展示，不遮挡标题和上传`, Math.abs(probe.umbrella.x + probe.umbrella.w / 2 - width / 2) < 1 && probe.umbrella.bottom <= probe.heading.y && probe.heading.bottom < probe.upload.y);
    } else {
      check(`${width}px 桌面/平板保持旧网格且隐藏新增内容`, probe.layout === 'grid' && !probe.introVisible && !probe.libraryVisible);
    }
    await shot(`home-mobile-refined-${width}`);
    if (width < 640) {
      await clickText('登录 / 注册');
      await until(`!!document.querySelector('header input[type="email"]')`);
      const panel = await ev(`(() => { const r=document.querySelector('header input[type="email"]').closest('form').parentElement.getBoundingClientRect(); return {left:r.left,right:r.right}; })()`);
      check(`${width}px 登录弹窗不超出屏幕`, panel.left >= 0 && panel.right <= width, JSON.stringify(panel));
      await shot(`home-mobile-refined-account-${width}`);
      await clickText('登录 / 注册');
      await ev(`document.querySelector('[aria-label="更多操作"]').click()`);
      const menu = await ev(`(() => { const r=document.querySelector('[aria-label="更多操作"]').nextElementSibling.getBoundingClientRect(); return {left:r.left,right:r.right}; })()`);
      check(`${width}px 更多菜单不超出屏幕`, menu.left >= 0 && menu.right <= width);
      await ev(`document.querySelector('[aria-label="更多操作"]').click()`);
      await clickText('我的图纸');
      await until(`!!document.querySelector('header input[type="email"]')`);
      check(`${width}px 未登录时图纸入口打开账号面板`, true);
      await clickText('登录 / 注册');
    }
    if (width === 390) {
      check('空白画布可以展开', await clickText('空白画布'));
      await until(`!!document.getElementById('home-blank-ratios')`);
      check('比例展开状态可访问', await ev(`document.querySelector('[aria-controls="home-blank-ratios"]').getAttribute('aria-expanded') === 'true'`));
      await shot('home-mobile-ui-ratios');
      await clickText('空白画布');
      await ev(`document.querySelector('input[type="file"]').click=()=>{window.__picked=true}`);
      await clickText('上传图片');
      check('上传按钮调用文件选择入口', await ev('window.__picked === true'));
      await clickText('分享码导入');
      await until(`document.body.innerText.includes('取消')`);
      check('分享码导入弹窗打开', await ev(`!!document.querySelector('input[placeholder*="分享"]') || document.body.innerText.includes('粘贴')`));
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await clickText('取消');
      await ev(`document.querySelector('[data-home-landing] details').open=true`);
      await clickText('写一条反馈');
      await until(`document.body.innerText.includes('发送给管理员')`);
      check('反馈入口正常', true);
      await shot('home-mobile-ui-feedback');
    }
  }
  // 新建图纸后首页专属内容退出，不侵入工作台。
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: APP });
  await until(`!!document.querySelector('[data-home-landing]')`);
  await pause(500);
  await clickText('空白画布');
  await until(`!!document.getElementById('home-blank-ratios')`);
  await ev(`document.querySelector('#home-blank-ratios button').click()`);
  await until(`!document.querySelector('[data-home-landing]') && !!document.querySelector('canvas')`);
  check('创建画布正常，手机首页样式不进入工作台', true);
  await shot('home-mobile-ui-workbench');
  console.log(`\n${results.filter(Boolean).length}/${results.length} 通过`);
  if (results.some(x=>!x)) process.exitCode = 1;
} catch (e) {
  console.error(e); process.exitCode = 1;
} finally {
  sock?.close();
  chrome.kill();
}
