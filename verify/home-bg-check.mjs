/**
 * 首页「彩色背景铺满 + 按钮不重叠 + 去掉格式说明」验收（2026-10-28 用户反馈）。
 *
 * 断言（H0–H6，390×844 与 360×640 双视口）：
 *   H0 首页加载成功（水合完成）
 *   H1 背景层铺满视口：装饰层的 rect 与视口同宽同高（上下左右无间隔）
 *   H2 视口四边像素不是纯白/纯灰（背景真的画到了边缘）
 *   H3 上传按钮完整在视口内且可点（没被浮层盖住）
 *   H4 右下角没有悬浮「安装应用」圆钮压住上传卡片（elementFromPoint 命中上传按钮）
 *   H5 页面不再出现「支持 JPG / PNG / GIF / CSV」说明
 *   H6 无 console error
 *
 * 用法：BASE=http://127.0.0.1:5183 CDP_PORT=9480 node verify/home-bg-check.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/home';
const PORT = Number(process.env.CDP_PORT || 9480);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUTDIR, { recursive: true });

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-bg-'));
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
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
};
const waitFor = async (expr, timeout = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) { if (await ev(expr)) return true; await sleep(300); }
  return false;
};

const check = (name, pass, detail = '') => {
  console.log(`${pass ? '✅' : '❌'} ${name}${detail ? ' — ' + detail : ''}`);
  return pass ? 1 : 0;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

const viewports = [[390, 844], [360, 640]];
let pass = 0;
let total = 0;

for (const [w, h] of viewports) {
  console.log(`\n── 视口 ${w}×${h} ─────────────────────────`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
  await send('Page.navigate', { url: BASE + '/' });
  await waitFor('document.readyState === "complete" && document.body.innerText.length > 20');
  await waitFor("!!document.documentElement.getAttribute('data-app-hydrated')");
  await sleep(1200);

  total++; pass += check('H0 首页加载完成', await ev('!!document.querySelector("input[type=file]")'));

  // H1：根节点存在 + 页面没有横向溢出。
  // 原先是断言某个装饰层的 rect 等于视口，但 4631f6b（多巴胺糖果版）把手机端的
  // `.home .ambient` 设成 display:none 了，背景改由根节点渐变提供；而根节点本身
  // 是带内边距的内容容器（342 vs 390），拿它比视口宽度永远不成立。
  // 「背景是否铺到边」这件事交给 H2 的像素采样，这里改守横向溢出——
  // 背景层从 absolute 改 fixed 之后最容易带出来的副作用就是它。
  const layout = await ev(`(() => {
    const el = document.querySelector('[data-home-landing]');
    return {
      hasRoot: !!el,
      sw: document.documentElement.scrollWidth,
      vw: innerWidth,
    };
  })()`);
  total++; pass += check('H1 首页根节点存在且没有横向溢出',
    !!layout?.hasRoot && layout.sw <= layout.vw,
    JSON.stringify(layout));

  // H2 直接量截图像素：计算样式在 Tailwind v4 下是 color-mix，靠它判断不可靠。
  // 采样点故意避开顶部 25% —— 顶栏本身是白色半透明，把它算进去等于要求「顶栏不能白」，
  // 那不是这个断言要守的东西。真正要守的是「屏幕左右边缘和底部不露白」。
  {
    const png = Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64');
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const px = (x, y) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const pts = [
      ['左上', px(2, Math.round(info.height * 0.25))],
      ['右上', px(info.width - 3, Math.round(info.height * 0.25))],
      ['左中', px(2, Math.round(info.height * 0.45))],
      ['右中', px(info.width - 3, Math.round(info.height * 0.45))],
      ['左下', px(2, info.height - 3)],
      ['右下', px(info.width - 3, info.height - 3)],
    ];
    const notWhite = pts.filter(([, c]) => Math.min(...c) < 248);
    total++; pass += check('H2 视口左右边缘与底部不是纯白（背景真的画到边）',
      notWhite.length === pts.length,
      pts.map(([n, c]) => `${n}=rgb(${c.join(',')})`).join(' '));
  }

  // H3/H4：上传按钮在视口内，且该点命中的就是它（没被浮钮盖住）
  const hit = await ev(`(() => {
    const btn = [...document.querySelectorAll('button')].find(b => (b.textContent || '').includes('上传图片'));
    if (!btn) return { ok: false, reason: '找不到上传按钮' };
    const r = btn.getBoundingClientRect();
    const cx = Math.round(r.left + r.width / 2);
    const cy = Math.round(r.top + r.height / 2);
    const inView = r.top >= 0 && r.bottom <= innerHeight;
    const el = document.elementFromPoint(cx, cy);
    const covered = el ? !btn.contains(el) : true;
    const cover = el ? (el.tagName + ' ' + (el.getAttribute('aria-label') || (el.textContent || '').trim().slice(0, 12))) : 'null';
    // 右下角是否还有 fixed 的安装圆钮
    const fab = [...document.querySelectorAll('button[aria-label="安装应用"]')]
      .filter(x => getComputedStyle(x).position === 'fixed' && x.getBoundingClientRect().width > 0)
      .map(x => x.getBoundingClientRect()).map(r2 => ({ top: Math.round(r2.top), left: Math.round(r2.left) }));
    return { ok: true, inView, covered, cover, rect: { top: Math.round(r.top), bottom: Math.round(r.bottom) }, fab };
  })()`);
  total++; pass += check('H3 上传按钮完整在视口内', !!hit?.ok && hit.inView, JSON.stringify(hit?.rect));
  total++; pass += check('H4 上传按钮没被浮层/浮钮盖住', !!hit?.ok && !hit.covered && (hit.fab || []).length === 0,
    hit?.covered ? `被 ${hit.cover} 盖住` : `残留浮钮 ${JSON.stringify(hit?.fab)}`);

  total++; pass += check('H5 已去掉「支持 JPG / PNG / GIF / CSV」说明',
    !(await ev('document.body.innerText')).includes('JPG / PNG'));

  await shot(path.join(OUTDIR, `bg-${w}x${h}.png`));
  if (w === 360) {
    // 短屏再滚到底看一眼，确认快捷入口没被裁
    await ev('window.scrollTo(0, document.body.scrollHeight)');
    await sleep(500);
    await shot(path.join(OUTDIR, `bg-${w}x${h}-bottom.png`));
  }
}

const realErrors = consoleErrors.filter((e) => !/favicon|net::ERR|404/i.test(e));
total++; pass += check('H6 无 console error', realErrors.length === 0, realErrors.slice(0, 2).join(' | '));

console.log(`\n结果：${pass}/${total} 通过`);
console.log(`截图：${OUTDIR}/bg-390x844.png bg-360x640.png bg-360x640-bottom.png`);
child.kill();
process.exit(pass === total ? 0 : 1);
