/**
 * 端到端验证：反馈**带截图**上传（390×844 手机视口）。
 *
 * 用法：
 *   BASE=https://pindou.showai.online ADMIN_PASSWORD=xxx node verify/feedback-images-e2e.mjs
 *
 * 断言（I1–I8）：
 *   I1 弹窗里有「截图」区块与「加图」按钮
 *   I2 选一张 550KB 的真实截图 → 出现缩略图，且**压缩后 < 220KB**
 *   I3 一次选 4 张只收 3 张（上限生效）
 *   I4 删掉一张后剩 2 张
 *   I5 提交成功，并把「附了几张截图」告诉用户
 *   I6 后台列表里该条反馈带 2 张截图元数据，且能取到二进制（尺寸/类型正确）
 *   I7 后台点「查看截图」能真的渲染出图（naturalWidth > 0）
 *   I8 全程控制台无 error
 *
 * 结束后会删掉自己造的那条反馈（连同截图），不留脏数据。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.env.BASE || 'http://127.0.0.1:5180').replace(/\/$/, '');
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUTDIR = 'D:/git/my-project/zippland-perler-beads/verify/feedback';
const PORT = Number(process.env.CDP_PORT || 9399);
const SOURCE_PNG = process.env.SHOT_PNG || 'D:/git/my-project/zippland-perler-beads/verify/cmp/after-beads.png';
const MARK = 'FEEDBACK_IMG_E2E';
const CONTENT = `${MARK} 画布上的色块边缘有锯齿，附两张截图方便比对（自动化验收提交）。`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (!ADMIN_PASSWORD) {
  console.error('缺少 ADMIN_PASSWORD');
  process.exit(1);
}
fs.mkdirSync(OUTDIR, { recursive: true });

const pngB64 = fs.readFileSync(SOURCE_PNG).toString('base64');
const srcBytes = fs.statSync(SOURCE_PNG).size;
console.log(`源截图：${path.basename(SOURCE_PNG)} ${(srcBytes / 1024).toFixed(0)}KB`);

// 管理员 token（走 API 拿，避免脚本里点登录表单）
const loginRes = await fetch(`${BASE}/api/admin/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: ADMIN_PASSWORD }),
});
if (!loginRes.ok) {
  console.error('管理员登录失败', loginRes.status, await loginRes.text());
  process.exit(1);
}
const { token: adminToken } = await loginRes.json();

const proxyAlive = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 59656 });
  s.on('connect', () => { s.destroy(); resolve(true); });
  s.on('error', () => resolve(false));
  setTimeout(() => { s.destroy(); resolve(false); }, 1200);
});
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-img-e2e-'));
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
  if (r.result?.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.text + ' ' + (r.result.exceptionDetails.exception?.description || ''));
  }
  return r.result?.result?.value;
};
const shot = async (file) => {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(file, Buffer.from(r.result.data, 'base64'));
};
const waitFor = async (expr, timeout = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await ev(expr)) return true;
    await sleep(300);
  }
  return false;
};
const clickVisible = (text) => ev(`(() => {
  const b = [...document.querySelectorAll('button,a')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && r.width > 0 && x.textContent.trim() === ${JSON.stringify(text)};
  });
  if (!b) return 'not-found';
  b.click();
  return 'clicked';
})()`);

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(3500);

console.log(`目标站点：${BASE}\n`);
const R = {};

// 展开「更多信息」→ 打开发馈弹窗
await ev(`(() => {
  const d = [...document.querySelectorAll('details')].find((x) => /更多信息/.test(x.textContent));
  if (d) d.open = true;
  return 'ok';
})()`);
await sleep(400);
await clickVisible('写一条反馈');
await sleep(900);

// ── I1 截图区块 ──
R.i1 = await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const t = d ? d.innerText : '';
  return {
    hasSection: t.includes('截图'),
    hasAddButton: [...(d ? d.querySelectorAll('button') : [])].some((b) => b.textContent.trim() === '加图'),
    mentionsLimit: /最多\\s*3\\s*张/.test(t),
    hasFileInput: !!document.querySelector('[aria-label="反馈与建议"] input[type=file]'),
  };
})()`);

/**
 * 往弹窗的文件输入塞 File。
 * 注意：React 受控 input 不能用 JS 改 value，但 input[type=file] 必须用
 * DataTransfer 才能造出 files —— 这是唯一可行的方式，且要自己 dispatch change。
 */
const attachFiles = (count) => ev(`(async () => {
  const input = document.querySelector('[aria-label="反馈与建议"] input[type=file]');
  if (!input) return 'no-input';
  const res = await fetch('data:image/png;base64,${pngB64}');
  const blob = await res.blob();
  const dt = new DataTransfer();
  for (let i = 0; i < ${count}; i++) {
    dt.items.add(new File([blob], 'shot-' + i + '.png', { type: 'image/png' }));
  }
  input.files = dt.files;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return 'attached:' + dt.files.length;
})()`);

const thumbStats = () => ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const imgs = [...(d ? d.querySelectorAll('img') : [])];
  return imgs.map((i) => {
    const comma = i.src.indexOf(',');
    const b64 = i.src.slice(comma + 1);
    const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
    return {
      mime: i.src.slice(5, i.src.indexOf(';')),
      bytes: Math.floor((b64.length * 3) / 4) - pad,
      loaded: i.naturalWidth > 0,
    };
  });
})()`);

// ── I2 选 1 张 → 压缩 ──
R.attach1 = await attachFiles(1);
await waitFor(`document.querySelectorAll('[aria-label="反馈与建议"] img').length === 1`, 30000);
await sleep(600);
R.i2 = await thumbStats();
await shot(path.join(OUTDIR, 'i2-one-shot.png'));

// 删掉这张，重来一次 4 张验证上限
await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const b = [...d.querySelectorAll('button')].find((x) => /删除截图/.test(x.getAttribute('aria-label') || ''));
  if (b) { b.click(); return 'removed'; }
  return 'none';
})()`);
await sleep(400);
R.afterRemoveAll = await ev(`document.querySelectorAll('[aria-label="反馈与建议"] img').length`);

// ── I3 一次选 4 张，只收 3 张 ──
R.attach4 = await attachFiles(4);
await waitFor(`document.querySelectorAll('[aria-label="反馈与建议"] img').length === 3`, 40000);
await sleep(500);
R.i3 = await ev(`document.querySelectorAll('[aria-label="反馈与建议"] img').length`);
R.i3stats = await thumbStats();

// ── I4 删一张 → 剩 2 张 ──
await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  const b = [...d.querySelectorAll('button')].find((x) => /删除截图/.test(x.getAttribute('aria-label') || ''));
  if (b) { b.click(); return 'removed'; }
  return 'none';
})()`);
await sleep(500);
R.i4 = await ev(`document.querySelectorAll('[aria-label="反馈与建议"] img').length`);
await shot(path.join(OUTDIR, 'i4-two-shots.png'));

// ── I5 填内容并提交 ──
await ev(`(() => {
  const el = document.getElementById('fb-content');
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
  setter.call(el, ${JSON.stringify(CONTENT)});
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return 'set';
})()`);
await sleep(400);
await ev(`(() => {
  const btns = [...document.querySelectorAll('button[type=submit]')].filter((x) => x.getBoundingClientRect().height > 0);
  const submit = btns[btns.length - 1];
  if (submit) submit.click();
  return !!submit;
})()`);
R.i5 = await waitFor(`document.body.innerText.includes('已收到你的反馈')`, 30000);
await sleep(600);
R.i5text = await ev(`(() => {
  const d = document.querySelector('[aria-label="反馈与建议"]');
  return d ? d.innerText.replace(/\\n+/g, ' ').slice(0, 200) : '';
})()`);
await shot(path.join(OUTDIR, 'i5-success.png'));

// 从后台接口确认落库（这条反馈是列表里最新的一条）
const listRes = await fetch(`${BASE}/api/admin/feedback?limit=5`, {
  headers: { Authorization: `Bearer ${adminToken}` },
});
const listJson = await listRes.json();
const target = (listJson.feedback || []).find((f) => (f.content || '').includes(MARK));
R.i6meta = target
  ? { id: target.id, images: target.images.map((i) => ({ mime: i.mime, byteSize: i.byteSize })) }
  : null;

// 取第一张图，确认二进制能取回且是图片
R.i6binary = null;
if (target && target.images.length) {
  const imgRes = await fetch(
    `${BASE}/api/admin/feedback/${target.id}/images/${target.images[0].id}`,
    { headers: { Authorization: `Bearer ${adminToken}` } }
  );
  const buf = Buffer.from(await imgRes.arrayBuffer());
  R.i6binary = {
    status: imgRes.status,
    type: imgRes.headers.get('content-type'),
    bytes: buf.length,
    // webp 的 RIFF....WEBP 魔数
    isWebp: buf.slice(8, 12).toString('ascii') === 'WEBP',
  };
}

// ── I7 后台渲染截图 ──
await ev(`localStorage.setItem('perler.admin.token', ${JSON.stringify(adminToken)})`);
await send('Emulation.setDeviceMetricsOverride', { width: 430, height: 1000, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: BASE + '/admin' });
await sleep(4500);
R.adminReady = await waitFor(`document.body.innerText.includes('用户反馈')`, 25000);
await sleep(1200);

// 列表按时间倒序，刚提交的排第一
R.viewBtn = await ev(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => {
    const r = x.getBoundingClientRect();
    return r.height > 0 && /^查看截图（\\d+）$/.test(x.textContent.trim());
  });
  if (!b) return 'not-found';
  const label = b.textContent.trim();
  b.click();
  return label;
})()`);
R.i7loaded = await waitFor(
  `[...document.querySelectorAll('img')].some((i) => i.src.startsWith('blob:') && i.naturalWidth > 0)`,
  20000
);
await sleep(500);
R.i7imgs = await ev(`(() => {
  const imgs = [...document.querySelectorAll('img')].filter((i) => i.src.startsWith('blob:'));
  return imgs.map((i) => ({ w: i.naturalWidth, h: i.naturalHeight }));
})()`);
await shot(path.join(OUTDIR, 'i7-admin-shots.png'));

R.consoleErrors = consoleErrors.slice();

// ── 清理：删掉自己造的那条反馈（以及它的截图）──
if (target) {
  await fetch(`${BASE}/api/admin/feedback/${target.id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
}

let pass = 0, fail = 0;
const ok = (id, desc, cond, detail) => {
  if (cond) { pass++; console.log(`  ✓ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
  else { fail++; console.log(`  ✗ ${id} ${desc}${detail ? '  (' + detail + ')' : ''}`); }
};

const compressed = R.i2?.[0]?.bytes || 0;
const maxOf3 = Math.max(0, ...(R.i3stats || []).map((x) => x.bytes));

console.log('\n══ 断言 ══');
ok('I1', '弹窗有截图区块 / 加图按钮 / 3 张上限提示 / 文件输入',
  R.i1?.hasSection && R.i1?.hasAddButton && R.i1?.mentionsLimit && R.i1?.hasFileInput,
  JSON.stringify(R.i1));
ok('I2', `真实截图（${(srcBytes / 1024).toFixed(0)}KB）上传前被压缩到 ≤220KB`,
  R.i2?.length === 1 && compressed > 0 && compressed <= 220 * 1024 && R.i2[0].loaded,
  `${(compressed / 1024).toFixed(0)}KB / ${R.i2?.[0]?.mime}`);
ok('I3', '一次选 4 张只收 3 张（上限生效）',
  R.i3 === 3, `${R.attach4} → 缩略图 ${R.i3} 张，最大 ${(maxOf3 / 1024).toFixed(0)}KB`);
ok('I4', '删掉一张后剩 2 张', R.afterRemoveAll === 0 && R.i4 === 2, `清空后=${R.afterRemoveAll} 删一张后=${R.i4}`);
ok('I5', '提交成功且告知用户附了几张截图',
  R.i5 === true && /2 张截图也收到了/.test(R.i5text || ''), (R.i5text || '').slice(0, 80));
ok('I6', '后台列表带 2 张截图元数据，二进制可取且是 webp',
  (R.i6meta?.images?.length || 0) === 2 && R.i6binary?.status === 200 &&
    R.i6binary?.type === 'image/webp' && (R.i6binary?.bytes || 0) > 1000,
  `${R.i6meta?.images?.map((i) => i.mime + ' ' + (i.byteSize / 1024).toFixed(0) + 'KB').join(', ')} | 取回 ${R.i6binary?.bytes}B ${R.i6binary?.isWebp ? 'webp' : '非webp'}`);
ok('I7', '后台点「查看截图」能渲染出 2 张图',
  /^查看截图（2）$/.test(R.viewBtn || '') && R.i7loaded === true && (R.i7imgs?.length || 0) === 2,
  `${R.viewBtn} | 渲染 ${JSON.stringify(R.i7imgs)}`);
ok('I8', '全程控制台无 error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | ') || '0 error');

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
console.log(target ? `已清理测试反馈 ${target.id}` : '⚠ 没找到测试反馈，可能提交失败');

child.kill();
process.exit(fail ? 1 : 0);
