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
  const until = async (expression, tries = 120) => {
    for (let i = 0; i < tries; i++) {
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
  // 线上首屏是 SSR 先出、React 后接管：点早了等于点在一张静态标签上，什么都不会发生。
  // 本地静态服务器毫秒级完成接管，所以同一套断言在本地全绿、上线后 320px 那步超时。
  // 这里不改任何断言，只把"点一次然后死等 30 秒"换成"先探一次、没到位才补点"，最多 4 次。
  // 两个细节都是踩出来的：
  // ① 先探后点——空白画布、登录胶囊这类开关按钮，多点一次就又被关掉了；
  // ② 点完给 2 秒观察窗——公网上面板要几百毫秒才画出来，只给 250ms 会误判成没点开，
  //    接着补点一次正好把刚打开的面板又关回去，来回拉锯永远等不到。
  const clickUntil = async (text, expression, times = 4) => {
    try { await until(expression, 1); return; } catch {}
    for (let i = 0; i < times; i++) {
      if (!(await clickText(text))) { await pause(400); continue; }
      try { await until(expression, 8); return; } catch {}
      await pause(300);
    }
    await until(expression, 40);
  };
  // 同上，但点击走 JS（图标按钮没有 innerText，clickText 按文字找不到它）。
  const evalUntil = async (action, expression, times = 4) => {
    try { await until(expression, 1); return; } catch {}
    for (let i = 0; i < times; i++) {
      await ev(action);
      try { await until(expression, 8); return; } catch {}
      await pause(300);
    }
    await until(expression, 40);
  };
  const READY = `!!document.querySelector('[data-home-landing]') && [...document.querySelectorAll('button')].some(b => b.innerText.includes('上传图片') && !b.disabled)`;
  // 公网访问偶发一次导航卡住（本机走 TUN 抓 fake-IP，抖一下就 30 秒不返回）。
  // 实测同一份产物本地 46/46、线上 SEO 38/38 都过，只有这种加载会随机丢一次，
  // 所以给它最多三次重进的机会 —— 只放宽"进得去"，一条断言都没放宽。
  const gotoHome = async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      await send('Page.navigate', { url: APP });
      try { await until(READY, attempt < 3 ? 60 : 120); return; }
      catch (e) { if (attempt === 3) throw e; console.log(`  ↻ 第 ${attempt} 次首页没加载出来，重进`); }
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
  for (const width of [320, 390, 430, 640, 1440]) {
    const height = width === 320 ? 568 : width < 640 ? 844 : 900;
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 640 });
    await gotoHome();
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
      feedback:(()=>{ const b=[...home.querySelectorAll('button')].find(x=>x.innerText.includes('提个建议'));
        if(!b) return null; const rr=b.getBoundingClientRect();
        return {visible:b.getClientRects().length>0 && getComputedStyle(b).display!=='none', h:Math.round(rr.height), top:Math.round(rr.top), bottom:Math.round(rr.bottom), w:Math.round(rr.width)}; })(),
      donate:(()=>{ const b=[...home.querySelectorAll('button')].find(x=>x.innerText.includes('请喝奶茶'));
        if(!b) return null; const rr=b.getBoundingClientRect();
        return {visible:b.getClientRects().length>0 && getComputedStyle(b).display!=='none', h:Math.round(rr.height), top:Math.round(rr.top), bottom:Math.round(rr.bottom), w:Math.round(rr.width)}; })(),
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
      // 反馈是现在最想收的东西：不展开「关于」就得看得到、点得到，且不能掉出一屏
      check(`${width}px 反馈入口首屏可见可点`, !!probe.feedback && probe.feedback.visible && probe.feedback.bottom <= height && probe.feedback.h >= 44, JSON.stringify(probe.feedback));
      // 两条入口的排法也要锁住：360px 以上左右并排（整块省 60px，社区画廊提进首屏），
      // 320 这类窄屏退回上下排——并排时每张只剩 131px，文字被迫换行反而更高。
      const sameRow = !!probe.feedback && !!probe.donate && Math.abs(probe.feedback.top - probe.donate.top) < 4;
      check(`${width}px 两条入口${width >= 360 ? '左右并排' : '退回上下排'}`, width >= 360 ? sameRow : !sameRow,
        `反馈 top=${probe.feedback?.top}，赞赏 top=${probe.donate?.top}，每张宽 ${probe.feedback?.w}px`);
      // 赞赏条给 80px 容差：320×568 上退回上下排后它会低半截，滚一下就到。
      // 反馈条仍严格卡首屏——那才是现在最想收的东西。
      check(`${width}px 赞赏条可见可点`, !!probe.donate && probe.donate.visible && probe.donate.bottom <= height + 80 && probe.donate.h >= 44, JSON.stringify(probe.donate));
    } else {
      check(`${width}px 桌面/平板保持旧网格且隐藏新增内容`, probe.layout === 'grid' && !probe.introVisible && !probe.libraryVisible);
      check(`${width}px 桌面不重复出现手机反馈条（右侧信息栏本来就有反馈卡）`, !probe.feedback || !probe.feedback.visible);
      check(`${width}px 桌面不重复出现手机赞赏条（页脚那颗按钮就是入口）`, !probe.donate || !probe.donate.visible);
    }
    await shot(`home-mobile-refined-${width}`);
    if (width < 640) {
      const PANEL = `!!document.querySelector('header input[type="email"]')`;
      await clickUntil('登录 / 注册', PANEL);
      const panel = await ev(`(() => { const r=document.querySelector('header input[type="email"]').closest('form').parentElement.getBoundingClientRect(); return {left:r.left,right:r.right}; })()`);
      check(`${width}px 登录弹窗不超出屏幕`, panel.left >= 0 && panel.right <= width, JSON.stringify(panel));
      await shot(`home-mobile-refined-account-${width}`);
      await clickUntil('登录 / 注册', `!document.querySelector('header input[type="email"]')`);
      const MORE = `[aria-label="更多操作"]`;
      await evalUntil(`document.querySelector('${MORE}').click()`,
        `(() => { const b=document.querySelector('${MORE}'), s=b&&b.nextElementSibling; return !!s && s.offsetHeight>0; })()`);
      const menu = await ev(`(() => { const r=document.querySelector('${MORE}').nextElementSibling.getBoundingClientRect(); return {left:r.left,right:r.right}; })()`);
      check(`${width}px 更多菜单不超出屏幕`, menu.left >= 0 && menu.right <= width);
      await evalUntil(`document.querySelector('${MORE}').click()`,
        `(() => { const b=document.querySelector('${MORE}'), s=b&&b.nextElementSibling; return !s || s.offsetHeight===0; })()`);
      await clickUntil('我的图纸', PANEL);
      check(`${width}px 未登录时图纸入口打开账号面板`, true);
      await clickUntil('登录 / 注册', `!document.querySelector('header input[type="email"]')`);
    }
    if (width === 390) {
      check('空白画布可以展开', await clickText('空白画布'));
      await clickUntil('空白画布', `!!document.getElementById('home-blank-ratios')`);
      check('比例展开状态可访问', await ev(`document.querySelector('[aria-controls="home-blank-ratios"]').getAttribute('aria-expanded') === 'true'`));
      await shot('home-mobile-ui-ratios');
      await clickUntil('空白画布', `!document.getElementById('home-blank-ratios')`);
      await ev(`document.querySelector('input[type="file"]').click=()=>{window.__picked=true}`);
      await clickUntil('上传图片', 'window.__picked === true');
      check('上传按钮调用文件选择入口', await ev('window.__picked === true'));
      await clickUntil('分享码导入', `document.body.innerText.includes('取消')`);
      check('分享码导入弹窗打开', await ev(`!!document.querySelector('input[placeholder*="分享"]') || document.body.innerText.includes('粘贴')`));
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await clickUntil('取消', `!document.querySelector('input[placeholder*="分享"]')`);
      await ev(`document.querySelector('[data-home-landing] details').open=true`);
      await clickUntil('写一条反馈', `document.body.innerText.includes('发送给管理员')`);
      check('反馈入口正常', true);
      await shot('home-mobile-ui-feedback');

      // 赞赏码：手机上是一行低调文字入口，点开必须是真能显示的图，不能只剩一句"扫上方二维码"
      // 上一步的反馈弹层还盖着页面，先关掉再点页脚
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await until(`!document.body.innerText.includes('发送给管理员')`, 20);
      // 先测新的赞赏条，再测页脚那行文字入口，两个入口都要真能开出色
      await clickUntil('请喝奶茶', `!!document.querySelector('[role="dialog"] img[src="/donation-qr.png"]')`);
      check('手机赞赏条能开出赞赏码', true);
      await shot('home-donate-strip-390');
      await clickUntil('以后再说', `!document.querySelector('[role="dialog"]')`);
      // 分两步等：先等弹层出现（此时按钮已被遮罩盖住，再点一次会点到遮罩把它关掉，
      // 所以不能把"图加载完"塞进 clickUntil 的条件里），再单独等图片下载完。
      await clickUntil('赞赏支持', `!!document.querySelector('[role="dialog"] img[src="/donation-qr.png"]')`);
      const QR_READY = `(() => { const i=document.querySelector('[role="dialog"] img[src="/donation-qr.png"]'); return !!i && i.complete && i.naturalWidth > 0; })()`;
      await until(QR_READY, 80);
      check('手机页脚赞赏入口能开出赞赏码', await ev(`(() => {
        const img=document.querySelector('[role="dialog"] img[src="/donation-qr.png"]');
        return !!img && img.naturalWidth > 0 && (img.getAttribute('alt') || '').includes('赞赏码');
      })()`));
      await shot('home-donation-390');
      await clickUntil('以后再说', `!document.querySelector('[role="dialog"]')`);
    }
    if (width === 1440) {
      await clickUntil('请作者喝一杯奶茶', `!!document.querySelector('[role="dialog"] img[src="/donation-qr.png"]')`);
      await until(`(() => { const i=document.querySelector('[role="dialog"] img[src="/donation-qr.png"]'); return !!i && i.complete && i.naturalWidth > 0; })()`, 80);
      check('桌面页脚赞赏按钮能开出赞赏码', true);
      await shot('home-donation-1440');
      await clickUntil('以后再说', `!document.querySelector('[role="dialog"]')`);
    }
  }
  // 新建图纸后首页专属内容退出，不侵入工作台。
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await gotoHome();
  await pause(500);
  await clickUntil('空白画布', `!!document.getElementById('home-blank-ratios')`);
  await evalUntil(`document.querySelector('#home-blank-ratios button')?.click()`,
    `!document.querySelector('[data-home-landing]') && !!document.querySelector('canvas')`);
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
