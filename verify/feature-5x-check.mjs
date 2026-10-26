/**
 * 功能批次验收：5.1 色板排序 / 5.2 形状盖章预览 / 5.3 分享联系方式展示。
 *
 * 全部在桌面 1440×900 下跑（侧栏常显，色板卡与图层卡都直接可见，不用开抽屉）：
 *
 *   5.1 色板卡有「排序：色号 / 色相」开关；默认色号（与改造前一致）；
 *       切到色相后列表顺序必须变化，且切回色号能复原。
 *   5.2 用「形状」工具在画布上盖一个贴纸后，图层卡里出现 160×160 的预览画布，
 *       且画布不是全透明（真的画上了格子）。
 *   5.3 作品详情页在接口返回 contact 时渲染「联系方式：…」，为空时不渲染。
 *
 * 用法：node verify/feature-5x-check.mjs [BASE]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9358);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMG || 'verify/sample-gradient.png';
const W = 1440;
const H = 900;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

// 详情页的假数据。两个 id 返回两套数据，一次注入就够——
// 反复 add/remove 注入脚本时，第二次导航经常读到上一轮的 DOM，判定会假阳性。
// 注意必须用字符串拼出来：注入脚本在页面上下文执行，函数 toString() 带不过去闭包变量。
const mockWorkSource = `(() => {
  const realFetch = window.fetch;
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/gallery/') !== -1) {
      const without = /prj_without/.test(url);
      return Promise.resolve(new Response(JSON.stringify({
        work: {
          id: without ? 'prj_without' : 'prj_with',
          // 作品名里不能出现「联系方式」，否则会污染下面按文本判断的断言
          name: without ? '示例作品 B' : '示例作品 A',
          gridSize: '30 × 20',
          palette: 'MARD',
          preview: null,
          colorCount: 6,
          shareCode: 'PINDOU7K2M9QX',
          isPublic: true,
          publishedAt: Date.now(),
          createdAt: Date.now(),
          updatedAt: Date.now(),
          author: '测试作者',
          contact: without ? null : '微信 pindou_demo888',
        },
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    }
    return realFetch(input, init);
  };
})();`;

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-feat5-'));
const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const chromeArgs = [
  '--headless=new', '--disable-gpu', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${USER_DATA_DIR}`,
  `--window-size=${W},${H}`, 'about:blank',
];
if (proxyAlive) {
  chromeArgs.unshift('--proxy-bypass-list=127.0.0.1;localhost');
  chromeArgs.unshift('--proxy-server=http://127.0.0.1:59656');
}
const child = spawn(CHROME, chromeArgs, { stdio: 'ignore' });

let wsUrl;
for (let i = 0; i < 80 && !wsUrl; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
  } catch {}
  if (!wsUrl) await sleep(250);
}
const sock = new WebSocket(wsUrl);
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
  }
});
const send = (method, params = {}) =>
  new Promise((ok, bad) => {
    const mid = ++id;
    pend.set(mid, { ok, bad });
    sock.send(JSON.stringify({ id: mid, method, params }));
  });
const ev = async (expr) => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return null;
  return r.result?.value ?? null;
};
const waitFor = async (expr, tries = 80) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};
const setFileOn = async (selector, file) => {
  const doc = await send('DOM.getDocument', { depth: -1 });
  const picked = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector });
  if (!picked?.nodeId) return false;
  await send('DOM.setFileInputFiles', { files: [path.resolve(file)], nodeId: picked.nodeId });
  return true;
};
const clickText = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button,a')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(b){b.click();return true}return false})()`);
// 工具面板的按钮 textContent 里还带着快捷键与提示，用「包含」匹配
const clickContains = async (text) =>
  ev(`(()=>{const b=[...document.querySelectorAll('button')].find(x=>(x.textContent||'').includes(${JSON.stringify(text)}));if(b){b.click();return true}return false})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

// ───────────── 5.3 详情页联系方式 ─────────────
// 一次注入，靠 id 区分两套数据；每次导航到不同 id，React 会重新挂载。
await send('Page.addScriptToEvaluateOnNewDocument', { source: mockWorkSource });

const gotoDetail = async (id, expectName) => {
  await send('Page.navigate', { url: `${BASE}/gallery/detail?id=${id}` });
  const ok = await waitFor(`document.body.innerText.includes(${JSON.stringify(expectName)})`);
  await sleep(400);
  return ok;
};

const okWith = await gotoDetail('prj_with', '示例作品 A');
const withContact = await ev(
  "({ has: document.body.innerText.includes('联系方式'), txt: (document.body.innerText.match(/联系方式：[^\\n]*/)||[''])[0] })"
);
check('5.3 有联系方式时渲染出来', okWith && withContact?.has === true, withContact?.txt || '没找到');

const okWithout = await gotoDetail('prj_without', '示例作品 B');
const withoutContact = await ev("document.body.innerText.includes('联系方式')");
check('5.3 无联系方式时不渲染该行', okWithout && withoutContact === false,
  `页面就绪=${okWithout} present=${withoutContact}`);

// ───────────── 进工作台 → 编辑态 ─────────────
await send('Page.navigate', { url: BASE + '/' });
await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true'");
await sleep(600);
if (!(await setFileOn('input[type=file]', IMAGE))) {
  console.error('没找到文件输入框，后续跳过');
}
await waitFor("document.body.innerText.includes('横轴切割数量')", 120);
await sleep(900);
await clickText('编辑');
await sleep(1200);

// ───────────── 5.1 色板排序 ─────────────
const colorCardVisible = await ev("!!document.getElementById('color-card')");
check('5.1 色板卡在桌面可见', colorCardVisible === true);

const sortUi = await ev(`(() => {
  const card = document.getElementById('color-card');
  if (!card) return null;
  const btns = [...card.querySelectorAll('button')].filter(b => ['色号','色相'].includes(b.textContent.trim()));
  return {
    found: btns.length,
    labels: btns.map(b => b.textContent.trim()),
    pressed: btns.map(b => b.getAttribute('aria-pressed')),
  };
})()`);
check('5.1 排序开关存在（色号 / 色相）', sortUi?.found === 2, JSON.stringify(sortUi?.labels));
check('5.1 默认选中「色号」', sortUi?.pressed?.[0] === 'true' && sortUi?.pressed?.[1] === 'false', JSON.stringify(sortUi?.pressed));

const readKeys = () =>
  ev(`(() => {
    const card = document.getElementById('color-card');
    if (!card) return [];
    return [...card.querySelectorAll('li .font-mono')].slice(0, 6).map(e => e.textContent.trim());
  })()`);

const keysByNumber = await readKeys();
await clickText('色相');
await sleep(600);
const keysByHue = await readKeys();
await clickText('色号');
await sleep(600);
const keysBack = await readKeys();

check('5.1 切到色相后顺序改变', Array.isArray(keysByHue) && keysByHue.join() !== keysByNumber.join(),
  `色号=${JSON.stringify(keysByNumber)} 色相=${JSON.stringify(keysByHue)}`);
check('5.1 切回色号能复原', keysBack.join() === keysByNumber.join(), JSON.stringify(keysBack));

// ───────────── 5.2 形状盖章预览 ─────────────
await clickContains('形状');
await sleep(400);
// 盖章要求 selectedColor 非空，而进编辑态时它是 null；先从调色盘选一个颜色。
// 颜色按钮的 title 形如「C05 (#E23B3B)」，用它精确挑出颜色格（不含透明格）。
const pickedColor = await ev(`(() => {
  const btn = [...document.querySelectorAll('button[title]')].find((b) => /\\(#[0-9a-f]{6}\\)/i.test(b.title));
  if (!btn) return null;
  btn.click();
  return btn.title;
})()`);
check('5.2 能在调色盘选到颜色（盖章前置条件）', !!pickedColor, pickedColor || '没找到颜色格');
await sleep(400);
const canvasRect = await ev(`(() => {
  const c = document.querySelector('canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
})()`);
if (canvasRect) {
  // 画布用的是 onMouseDown/onMouseUp，CDP 的 Input 事件在无头模式下偶尔丢，
  // 改成在页面里直接派发；顺便报一下 elementFromPoint，确认没被覆盖层挡住。
  const stamp = await ev(`(() => {
    const cs = [...document.querySelectorAll('canvas')].filter((c) => c.getBoundingClientRect().width > 200);
    const c = cs[0];
    if (!c) return { err: 'no main canvas' };
    const r = c.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const y = r.y + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    const base = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, view: window };
    c.dispatchEvent(new MouseEvent('mousedown', { ...base, buttons: 1 }));
    c.dispatchEvent(new MouseEvent('mouseup', { ...base, buttons: 0 }));
    c.dispatchEvent(new MouseEvent('click', { ...base, buttons: 0 }));
    return { hit: hit ? hit.tagName + '.' + String(hit.className).slice(0, 50) : null, x, y };
  })()`);
  console.log('    盖章派发：', JSON.stringify(stamp));
  await sleep(1500);
}

const preview = await ev(`(() => {
  const c = document.querySelector('canvas[aria-label="形状盖章预览"]');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  const ctx = c.getContext('2d');
  const data = ctx.getImageData(0, 0, c.width, c.height).data;
  let filled = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 0) filled++;
  return { w: Math.round(r.width), h: Math.round(r.height), filled, total: data.length / 4 };
})()`);
check('5.2 盖章后出现形状预览', !!preview, preview ? `${preview.w}×${preview.h}` : '没找到 canvas[aria-label]');
check('5.2 预览尺寸 160×160', preview?.w === 160 && preview?.h === 160, preview ? `${preview.w}×${preview.h}` : '—');
check('5.2 预览真的画了内容（非空白）', (preview?.filled || 0) > 0,
  preview ? `填充像素 ${preview.filled}/${preview.total}` : '—');

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} 通过`);

sock.close();
child.kill();
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch {}
process.exit(passed === results.length ? 0 : 1);
