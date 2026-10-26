/**
 * 专心拼豆（/focus）手机版施工条 + 色板条的验收。
 *
 * 这一轮把 /focus 往参考站拼豆模式靠：两条窄条合成一条施工条（色号 + 本色进度 +
 * 百分比 + 计时 + 暂停），画布上方不再显示「预计还需 N 分钟 / 下一块 → x,y」；
 * 底栏上方加常驻色板条，点一下直接换色。
 *
 * 断言分两档：
 *   390×844：新形态必须成立（施工条、色板条、设置入口、触控 ≥40）
 *   1440×900：桌面必须保持原样（「预计还需」还在、没有色板条、底栏仍是计时）
 *
 * 用本地静态产物跑：node verify/focus-beads-check.mjs [BASE]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BASE || 'http://127.0.0.1:5180';
const PORT = Number(process.env.CDP_PORT || 9391);
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const seed = () => {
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
      '#e23b3b': { color: '#e23b3b', count: 200 },
      '#2f7fd1': { color: '#2f7fd1', count: 400 },
    })
  );
  localStorage.setItem('focusMode_selectedColorSystem', 'MARD');
};

const USER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'doge-focus-'));
const child = spawn(
  CHROME,
  [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${USER_DATA_DIR}`,
    '--window-size=390,844', 'about:blank',
  ],
  { stdio: 'ignore' }
);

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
await send('Page.addScriptToEvaluateOnNewDocument', { source: `(${seed.toString()})();` });

let pass = 0;
let fail = 0;
const check = (label, ok, detail) => {
  if (ok) { pass++; console.log(`  ✓ ${label}${detail ? '  ' + detail : ''}`); }
  else { fail++; console.log(`  ✗ ${label}${detail ? '  ' + detail : ''}`); }
};

const setViewport = async (w, h, safe) => {
  await send('Emulation.setDeviceMetricsOverride', {
    width: w, height: h, deviceScaleFactor: 2, mobile: w < 600, screenWidth: w, screenHeight: h,
  });
  try {
    await send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: safe, left: 0, right: 0 } });
  } catch {}
};

const goto = async () => {
  await send('Page.navigate', { url: BASE + '/focus' });
  await waitFor("document.body.innerText.includes('专心拼豆')");
  await sleep(1200);
};

/** 施工条：整条内高度 40~70 且包含「/」进度的一行；返回其文本与内部可点元素尺寸 */
const BAR = `(() => {
  const txt = document.body.innerText;
  // 找到含 x/y 的那条（施工条），用它的父级当容器
  const nodes = [...document.querySelectorAll('div')].filter(d => {
    const r = d.getBoundingClientRect();
    return r.height >= 40 && r.height <= 72 && r.width > 300 && /\\d+\\/\\d+/.test(d.innerText || '');
  });
  const el = nodes[nodes.length - 1];
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const small = [...el.querySelectorAll('button,a')].map(b => {
    const br = b.getBoundingClientRect();
    return { t: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 10),
             w: Math.round(br.width), h: Math.round(br.height) };
  }).filter(x => x.w > 0 && (x.w < 40 || x.h < 40));
  return { text: (el.innerText || '').replace(/\\n+/g, ' · ').trim(), y: Math.round(r.y), h: Math.round(r.height), small };
})()`;

// ───────── 390：手机新形态 ─────────
await setViewport(390, 844, 34);
await goto();
console.log('\n【390×844 手机】');
const bar = await ev(BAR);
check('施工条存在（色号 + 本色进度 + 百分比）', !!bar && /\d+\/\d+/.test(bar.text) && /%/.test(bar.text), bar ? bar.text : '没找到');
check('色号不再是「?」', !!bar && !bar.text.startsWith('?'), bar ? bar.text.split(' · ')[0] : '');
check('施工条里有计时', !!bar && /\d+:\d{2}/.test(bar.text), bar ? (bar.text.match(/\d+:\d{2}/) || [''])[0] : '');
check('施工条触控 ≥40', !!bar && bar.small.length === 0, bar ? JSON.stringify(bar.small) : '');

const pauseBtn = await ev(`!!document.querySelector('button[aria-label="暂停计时"], button[aria-label="继续计时"]')`);
check('暂停/继续键在施工条里（不再是底栏）', pauseBtn === true);

const legacy = await ev(`({ estimate: document.body.innerText.includes('预计还需'), next: document.body.innerText.includes('下一块 →') })`);
check('手机上不再显示「预计还需 N 分钟」', legacy?.estimate === false);
check('手机上不再显示「下一块 → x,y」', legacy?.next === false);

const strip = await ev(`(() => {
  const btns = [...document.querySelectorAll('button[aria-label^="换到"]')];
  const first = btns[0];
  if (!first) return { count: 0 };
  const r = first.getBoundingClientRect();
  return { count: btns.length, w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.y) };
})()`);
check('底部常驻色板条存在（≥2 个色点）', (strip?.count ?? 0) >= 2, `色点 ${strip?.count ?? 0} 个`);
check('色点触控 ≥40', (strip?.w ?? 0) >= 40 && (strip?.h ?? 0) >= 40, strip ? `${strip.w}×${strip.h}` : '');

// 点第二个色点换色：施工条色号必须跟着变
const beforeName = bar ? bar.text.split(' · ')[0] : '';
const switched = await ev(`(() => {
  const btns = [...document.querySelectorAll('button[aria-label^="换到"]')];
  if (btns.length < 2) return false;
  btns[1].click();
  return true;
})()`);
await sleep(800);
const afterName = await ev(`(() => {
  const nodes = [...document.querySelectorAll('div')].filter(d => {
    const r = d.getBoundingClientRect();
    return r.height >= 40 && r.height <= 72 && r.width > 300 && /\\d+\\/\\d+/.test(d.innerText || '');
  });
  const el = nodes[nodes.length - 1];
  return el ? (el.innerText || '').replace(/\\n+/g, ' · ').split(' · ')[0].trim() : '';
})()`);
check('点色点能换当前色（施工条色号随之变化）', switched === true && afterName !== beforeName, `${beforeName} → ${afterName}`);

// 设置入口
await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '设置');
  if (b) b.click();
  return !!b;
})()`);
await sleep(700);
const settingsOpen = await ev(`document.body.innerText.includes('智能引导') && /显示分割线|分割线/.test(document.body.innerText)`);
check('底栏「设置」能打开引导/显示面板', settingsOpen === true);

// ───────── 1440：桌面保持原样 ─────────
await setViewport(1440, 900, 0);
await goto();
console.log('\n【1440×900 桌面】');
const desk = await ev(`({
  estimate: document.body.innerText.includes('预计还需'),
  strip: [...document.querySelectorAll('button[aria-label^="换到"]')].filter(b => b.offsetParent !== null).length,
  next: document.body.innerText.includes('下一块 →'),
})`);
check('桌面仍显示「预计还需 N 分钟」', desk?.estimate === true);
check('桌面仍显示「下一块 →」', desk?.next === true);
check('桌面不出现手机色板条', (desk?.strip ?? 0) === 0, `色点 ${desk?.strip ?? 0} 个`);

const deskSmall = await ev(`(() => {
  const bars = [...document.querySelectorAll('div')].filter(d => {
    const r = d.getBoundingClientRect();
    return r.height >= 36 && r.height <= 100 && r.width > 600 && /预计还需|下一块/.test(d.innerText || '');
  });
  const out = [];
  for (const el of bars) {
    for (const b of el.querySelectorAll('button,a')) {
      const r = b.getBoundingClientRect();
      if (r.width > 0 && (r.width < 40 || r.height < 40)) out.push({ t: (b.textContent||'').trim().slice(0,10), w: Math.round(r.width), h: Math.round(r.height) });
    }
  }
  return out;
})()`);
check('桌面两条窄条内触控 ≥40', (deskSmall?.length ?? 0) === 0, JSON.stringify(deskSmall));

console.log(`\n──── 汇总 ────\n通过 ${pass} · 失败 ${fail}`);

sock.close();
child.kill();
try { fs.rmSync(USER_DATA_DIR, { recursive: true, force: true, maxRetries: 3, retryDelay: 150 }); } catch {}
process.exit(fail === 0 ? 0 : 1);
