/**
 * 全站手机端盘点：把每条路由的可点区域量与横向溢出一次量完。
 *
 * 覆盖：/、/admin/login、/gallery、/gallery/detail?id=、/focus、/404.html
 * （/admin 需要登录态，由 verify/mobile-admin-check.mjs 单独覆盖）
 * 视口：390×844（iPhone 12/13/14）、320×568（iPhone SE 1 代，最窄基线）
 *
 * 每页只报三类可执行问题：
 *   1. 元素级横向溢出（doc.scrollWidth 会被 body overflow-x-hidden 掩盖，不能用来判断）
 *   2. 触控目标 < 40×40（含 button / a / input / select / [role=button]）
 *   3. 可见文字 < 12px
 * 不报「审美」类结论，只给数字和元素清单。
 *
 * /focus 需要 localStorage 里有作品快照，/gallery/detail 需要接口数据，
 * 两者都在页面脚本执行前注入 / 拦截，不依赖真实后端。
 *
 * 用法：node verify/mobile-inventory.mjs [BASE]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9356);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── /focus 的种子数据：30×20 两色网格 ──
const seedFocus = () => {
  const N = 30, M = 20;
  const grid = [];
  for (let r = 0; r < M; r++) {
    const row = [];
    for (let c = 0; c < N; c++) {
      const red = (r + c) % 3 === 0;
      row.push({ key: red ? 'A1' : 'A2', color: red ? '#e23b3b' : '#2f7fd1' });
    }
    grid.push(row);
  }
  localStorage.setItem('focusMode_pixelData', JSON.stringify(grid));
  localStorage.setItem('focusMode_gridDimensions', JSON.stringify({ N, M }));
  localStorage.setItem(
    'focusMode_colorCounts',
    JSON.stringify({
      '#e23b3b': { color: '#e23b3b', count: Math.round((N * M) / 3) },
      '#2f7fd1': { color: '#2f7fd1', count: N * M - Math.round((N * M) / 3) },
    })
  );
  localStorage.setItem('focusMode_selectedColorSystem', 'MARD');
};

// ── /gallery/detail 的接口伪造 ──
const mockGalleryWork = () => {
  const realFetch = window.fetch;
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('/api/gallery/')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            work: {
              id: 'prj_demo123456',
              name: '一只很长的作品名字用来测试标题换行是不是会把布局撑开',
              gridSize: '52 × 52',
              palette: 'MARD',
              preview: null,
              colorCount: 18,
              shareCode: 'PINDOU7K2M9QX',
              isPublic: true,
              publishedAt: Date.now(),
              createdAt: Date.now(),
              updatedAt: Date.now(),
              author: '一个名字也偏长的作者昵称',
              contact: '微信 pindou_demo888（工作日晚上在线）',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    }
    return realFetch(input, init);
  };
};

/** /gallery 列表接口伪造：8 个作品，名字长短混排，测卡片网格与标题截断 */
const mockGalleryList = () => {
  const realFetch = window.fetch;
  const names = [
    '小鸭子', '彩虹爱心', '一只名字特别长的作品用来测试标题截断会不会把卡片撑开或者换行成两行',
    '像素猫', '星星', '月亮与海', '超长名字测试第二例abcdefghijklmnop', '棋盘格',
  ];
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input?.url || '';
    if (url.includes('/api/gallery')) {
      return Promise.resolve(
        new Response(
          JSON.stringify({
            items: names.map((name, i) => ({
              id: `prj_demo${1000 + i}`,
              name,
              gridSize: '52 × 52',
              palette: 'MARD',
              preview: null,
              colorCount: 12 + i,
              shareCode: `PINDOU${i}K2M9QX`,
              isPublic: i % 2 === 0,
              publishedAt: Date.now(),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            })),
            hasMore: false,
            nextCursor: null,
            filter: 'all',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    }
    return realFetch(input, init);
  };
};

const PAGES = [
  { name: '首页落地', path: '/' },
  { name: '管理登录', path: '/admin/login' },
  { name: '社区画廊', path: '/gallery', inject: mockGalleryList },
  { name: '作品详情', path: '/gallery/detail?id=prj_demo123456', inject: mockGalleryWork },
  { name: '专心拼豆', path: '/focus', inject: seedFocus },
  { name: '404 页', path: '/404.html' },
];

// ── Chrome ──
const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-inv-'));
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
  '--window-size=390,844', 'about:blank',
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
const waitFor = async (expr, tries = 60) => {
  for (let i = 0; i < tries; i++) {
    if (await ev(expr)) return true;
    await sleep(250);
  }
  return false;
};

await send('Page.enable');
await send('Runtime.enable');

// 所有注入脚本都注册成「文档开始前执行」，navigate 前不生效、navigate 后自动带上
const injectIds = [];
const addInject = async (fn, label) => {
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(${fn.toString()})();`,
  });
  injectIds.push({ identifier, label });
};
const clearInjects = async () => {
  for (const it of injectIds) {
    try { await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: it.identifier }); } catch {}
  }
  injectIds.length = 0;
};

const setViewport = async (w, h, safeBottom) => {
  await send('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: 2, mobile: true,
    screenWidth: w, screenHeight: h,
  });
  try {
    await send('Emulation.setSafeAreaInsetsOverride', {
      insets: { top: 47, bottom: safeBottom, left: 0, right: 0 },
    });
  } catch {
    // 老版本 Chrome 没有这个命令，安全区退化为 0，不影响其它指标
  }
};

/** 一页的体检��本，全部在页面内完成，返回纯数据 */
const PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;

  // 1) 元素级横向溢出：自身盒子右边界超出视口，且不是被祖先裁掉的装饰
  const overflow = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      overflow.push({
        tag: el.tagName.toLowerCase(),
        cls: (el.className || '').toString().slice(0, 60),
        right: Math.round(r.right), left: Math.round(r.left), w: Math.round(r.width),
      });
    }
  }

  // 2) 触控目标 < 40
  // 命中区不一定等于元素盒子：项目里用 after:absolute + 负 inset 这类伪元素
  // 把可点区撑大（品牌 logo 就是），只量 getBoundingClientRect 会误报。
  const hitRect = (el) => {
    let r = el.getBoundingClientRect();
    let top = r.top, left = r.left, right = r.right, bottom = r.bottom;
    for (const which of ['::after', '::before']) {
      const cs = getComputedStyle(el, which);
      if (!cs || cs.content === 'none' || cs.position !== 'absolute') continue;
      const n = (v) => parseFloat(v) || 0;
      const t = n(cs.top), l = n(cs.left), b = n(cs.bottom), rt = n(cs.right);
      const w = cs.width !== 'auto' ? n(cs.width) : null;
      const h = cs.height !== 'auto' ? n(cs.height) : null;
      const pTop = r.top + t;
      const pLeft = r.left + l;
      const pBottom = h !== null ? pTop + h : r.bottom - b;
      const pRight = w !== null ? pLeft + w : r.right - rt;
      top = Math.min(top, pTop);
      left = Math.min(left, pLeft);
      bottom = Math.max(bottom, pBottom);
      right = Math.max(right, pRight);
    }
    return { top, left, right, bottom, width: right - left, height: bottom - top };
  };

  const interactive = document.querySelectorAll('button, a, input, select, [role="button"], textarea');
  const small = [];
  for (const el of interactive) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const hr = hitRect(el);
    if (hr.width < 40 || hr.height < 40) {
      small.push({
        tag: el.tagName.toLowerCase(),
        text: (el.textContent || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').trim().slice(0, 14),
        w: Math.round(hr.width), h: Math.round(hr.height),
      });
    }
  }

  // 3) 可见文字 < 12px
  const tiny = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!el.childElementCount && (el.textContent || '').trim()) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const fs = parseFloat(cs.fontSize);
      if (fs > 0 && fs < 12) {
        tiny.push({ text: el.textContent.trim().slice(0, 14), fs: Math.round(fs * 10) / 10 });
      }
    }
  }

  const doc = { scrollW: document.documentElement.scrollWidth, clientW: vw, scrollH: document.documentElement.scrollHeight, innerH: vh };

  return {
    doc,
    overflow: overflow.slice(0, 8),
    overflowCount: overflow.length,
    smallTargets: small.slice(0, 12),
    smallCount: small.length,
    tinyText: tiny.slice(0, 8),
    tinyCount: tiny.length,
  };
})()`;

const VIEWPORTS = [
  { label: '390×844', w: 390, h: 844, safe: 34 },
  { label: '320×568', w: 320, h: 568, safe: 0 },
];

const report = [];

for (const vp of VIEWPORTS) {
  await setViewport(vp.w, vp.h, vp.safe);
  for (const page of PAGES) {
    await clearInjects();
    if (page.inject) await addInject(page.inject, page.name);
    await send('Page.navigate', { url: BASE + page.path });
    // 等水合；/focus 与 /detail 还要等各自的数据就绪
    await waitFor("document.documentElement.getAttribute('data-app-hydrated')==='true' || document.readyState==='complete'");
    await sleep(900);

    const data = await ev(PROBE);
    report.push({ page: page.name, vp: vp.label, data });
  }
}

// ── 输出 ──
for (const { page, vp, data } of report) {
  if (!data) {
    console.log(`\n【${page}】${vp}  ✖ 页面没取到数据`);
    continue;
  }
  const bad = data.overflowCount + data.smallCount;
  console.log(`\n【${page}】${vp}  ${bad === 0 ? '— 无问题' : ''}`);
  console.log(`  文档 scrollH=${data.doc.scrollH} innerH=${data.doc.innerH}`);
  if (data.overflowCount) {
    console.log(`  横向溢出 ${data.overflowCount} 个：`);
    for (const o of data.overflow) console.log(`    <${o.tag}> left=${o.left} right=${o.right} w=${o.w}  ${o.cls}`);
  }
  if (data.smallCount) {
    console.log(`  触控 <40px ${data.smallCount} 个：`);
    for (const s of data.smallTargets) console.log(`    ${s.w}×${s.h}  <${s.tag}> "${s.text}"`);
  }
  if (data.tinyCount) {
    console.log(`  文字 <12px ${data.tinyCount} 个（列举前 8）：`);
    for (const t of data.tinyText) console.log(`    ${t.fs}px  "${t.text}"`);
  }
}

// 汇总一行
console.log('\n──── 汇总 ────');
for (const p of PAGES) {
  const rows = report.filter((r) => r.page === p.name && r.data);
  const summary = rows.map((r) => {
    const d = r.data;
    return `${r.vp}: 溢出${d.overflowCount}/触控${d.smallCount}`;
  });
  console.log(`${p.name.padEnd(6, '　')} ${summary.join('   ')}`);
}

sock.close();
child.kill();
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch {}
process.exit(0);
