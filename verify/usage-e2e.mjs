/**
 * 匿名使用统计的端到端验收。
 *
 * 用法：
 *   node verify/usage-e2e.mjs                                  # 线上全量（接口 + 浏览器）
 *   BASE=https://pindou.showai.online node verify/usage-e2e.mjs
 *   SKIP_BROWSER=1 node verify/usage-e2e.mjs                    # 只跑接口与数据断言
 *
 * 断言分三段：
 *   A 接口契约：正常写入 / 幂等覆盖 / 字段截断 / 爬虫跳过 / 非法输入拒绝 / 后台鉴权
 *   B 数据落库：直接查 D1，确认存进去的确实是截断后的值、日期分区对、没有重复行
 *   C 真实浏览器：上传图片 → 切到拼豆 → 确认页面自己发出了 /api/e 且带了拼豆时长
 *
 * 为什么要有 C：A/B 只能证明「接口能用」，证明不了「前端真的在发」。
 * 埋点最常见的失败形态不是接口挂，而是前端根本没触发 —— 只有真实浏览器能抓到。
 *
 * 会往生产 D1 写测试数据，结尾按 session_id 前缀删干净（`zztestusage`）。
 */
import { execSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ROOT = 'D:/git/my-project/zippland-perler-beads';
const WORKER_DIR = path.join(ROOT, 'worker');

// ── 环境 ────────────────────────────────────────────────────────────────
// 自己读 .env：脚本经常被单独调用，不该要求调用方先 set -a。
if (fs.existsSync(path.join(ROOT, '.env'))) {
  for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const BASE = (process.env.BASE || 'https://pindou.showai.online').replace(/\/$/, '');
const SKIP_BROWSER = process.env.SKIP_BROWSER === '1';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const IMAGE = process.env.IMAGE || path.join(ROOT, 'verify/sample-gradient.png');
const PORT = Number(process.env.CDP_PORT || 9495);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SID = 'zztestusage' + Math.random().toString(36).slice(2, 8);
const VID = 'zztestvisitor' + Math.random().toString(36).slice(2, 8);

let pass = 0;
let total = 0;
let skipped = 0;
function check(name, ok, detail = '') {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
  return ok;
}
function skip(name, why) {
  skipped++;
  console.log(`- ${name} — 跳过（${why}）`);
}

/** UTC+8 日期，与 Worker 里的 dayKey 一致 */
function dayKey(ts) {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 直接查远端 D1（wrangler --json），返回 results 数组 */
function d1(sql) {
  const out = execSync(
    `npx wrangler@4 d1 execute perler --remote --json --command "${sql.replace(/"/g, '\\"')}"`,
    { cwd: WORKER_DIR, encoding: 'utf8', timeout: 180000, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  const start = out.indexOf('[');
  const end = out.lastIndexOf(']');
  if (start < 0 || end < 0) throw new Error(`D1 输出无法解析：${out.slice(0, 200)}`);
  const parsed = JSON.parse(out.slice(start, end + 1));
  return parsed[0]?.results ?? [];
}

function post(pathname, body, extraHeaders = {}) {
  return fetch(BASE + pathname, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8', ...extraHeaders },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** 一条正常的上报体（字段名与 src/lib/usageTracker.ts 的 buildPayload 对齐） */
function payload(over = {}) {
  return {
    s: SID,
    v: VID,
    t: Date.now() - 60_000,
    u: Date.now(),
    d: { o: 45_000, p: 12_000, b: 0, e: 0, g: 0, dt: 0 },
    c: { o: 2, p: 1, b: 0, e: 0, g: 0, dt: 0 },
    a: { up: 1, dl: 0, sh: 0, cl: 0 },
    li: 0,
    dv: 'mobile',
    ...over,
  };
}

console.log(`目标：${BASE}`);
console.log(`测试会话：${SID}\n`);

// ── 前置 ────────────────────────────────────────────────────────────────
let adminToken = '';
try {
  const r = await fetch(BASE + '/api/health').catch(() => null);
  check('Z1 站点可达', !!r && r.ok, r ? `health=${r.status}` : '连不上');
} catch (e) {
  check('Z1 站点可达', false, String(e).slice(0, 80));
}

{
  const r = await post('/api/e', '{}');
  check('Z2 /api/e 已部署（不是 404）', r.status !== 404, `status=${r.status}`);
}

if (process.env.ADMIN_PASSWORD) {
  const r = await fetch(BASE + '/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  });
  const j = await r.json().catch(() => ({}));
  adminToken = j.token || '';
  check('Z3 管理员可登录（用于读聚合）', !!adminToken, `status=${r.status}`);
} else {
  skip('Z3 管理员可登录', '未提供 ADMIN_PASSWORD');
}

const getUsage = async (days = 30) => {
  const r = await fetch(`${BASE}/api/admin/usage?days=${days}`, {
    headers: { authorization: `Bearer ${adminToken}` },
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

// ── A. 接口契约 ─────────────────────────────────────────────────────────
const before = adminToken ? (await getUsage()).body?.totals?.sessions ?? 0 : 0;

const ok1 = await post('/api/e', payload());
const j1 = await ok1.json().catch(() => ({}));
check('A1 正常上报返回 200 + ok', ok1.status === 200 && j1.ok === true, `status=${ok1.status} ${JSON.stringify(j1)}`);

// 同一会话再报一次（模拟 30 秒节流后的第二次上报），值应是覆盖不是叠加
const ok2 = await post('/api/e', payload({ d: { o: 90_000, p: 12_000, b: 0, e: 0 }, a: { up: 1, dl: 1, sh: 0, cl: 0, ga: 0 } }));
check('A2 重复上报同会话仍返回 200', ok2.status === 200);

const bad = await post('/api/e', payload({ s: 'x' }));
check('A3 非法会话 ID 返回 400', bad.status === 400, `status=${bad.status}`);

const empty = await post('/api/e', '');
check('A4 空 body 返回 400', empty.status === 400, `status=${empty.status}`);

const huge = await post('/api/e', 'x'.repeat(9000));
check('A5 超过 8KB 的 body 返回 413', huge.status === 413, `status=${huge.status}`);

const bot = await post('/api/e', payload(), { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' });
const jbot = await bot.json().catch(() => ({}));
check('A6 爬虫 UA 被跳过（200 + skipped）', bot.status === 200 && jbot.skipped === 'bot', JSON.stringify(jbot));

const unauth = await fetch(`${BASE}/api/admin/usage?days=7`);
check('A7 未鉴权读聚合返回 401', unauth.status === 401, `status=${unauth.status}`);

// A7b：普通登录用户的 token 也必须被挡。
// requireAdmin 要求 JWT 带 scope='admin'，普通账号签发的 token 没有这个域。
// 这条是用户明确问过的「是不是没登录也能拿到使用情况」，端到端验一遍比读代码可靠。
{
  const email = `zztestusage${Date.now().toString(36)}@example.com`;
  const password = 'zztest12345';
  let userToken = '';
  try {
    const reg = await fetch(BASE + '/api/auth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const rj = await reg.json().catch(() => ({}));
    userToken = rj.token || '';
    const r = await fetch(`${BASE}/api/admin/usage?days=7`, {
      headers: { authorization: `Bearer ${userToken}` },
    });
    check('A7b 普通用户 token 读使用统计被拒（401）', r.status === 401, `status=${r.status}`);
  } catch (e) {
    check('A7b 普通用户 token 读使用统计被拒（401）', false, String(e).slice(0, 80));
  } finally {
    // 一定要注销：这是真实写进 users 表的账号
    if (userToken) {
      await fetch(BASE + '/api/auth/account', {
        method: 'DELETE',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${userToken}` },
        body: JSON.stringify({ password }),
      }).catch(() => {});
    }
  }
}

// 超限值：客户端时钟错乱时，毫秒不能原样写进库
// 注意这里也要带 dl:1 —— 上报是整行覆盖，任何一次漏带都会把上一轮的值清零，
// 后面 B6 断言的「覆盖生效」就无从验证了（第一版脚本就栽在这）。
await post('/api/e', payload({ d: { o: 999_999_999, p: 0, b: 0, e: 0, g: 12_345, dt: 6_789 }, c: { o: 99_999, p: 0, b: 0, e: 0, g: 1, dt: 1 }, a: { up: 1, dl: 1, sh: 0, cl: 0 } }));

// ── B. 数据落库 ─────────────────────────────────────────────────────────
try {
  const rows = d1(`SELECT session_id, day, ms_optimize, n_optimize, n_download, visitor_id, ms_gallery, ms_detail, n_detail FROM usage_sessions WHERE session_id = '${SID}'`);
  const row = rows[0];
  check('B1 该会话在 D1 里只有 1 行（幂等覆盖生效）', rows.length === 1, `行数=${rows.length}`);
  check('B2 毫秒被截断到 6 小时上限', Number(row?.ms_optimize) === 21_600_000, `ms_optimize=${row?.ms_optimize}`);
  check('B3 次数被截断到 2000 上限', Number(row?.n_optimize) === 2000, `n_optimize=${row?.n_optimize}`);
  check('B4 日期分区是今天（UTC+8）', row?.day === dayKey(Date.now()), `day=${row?.day}`);
  check('B5 visitor_id 原样落库', row?.visitor_id === VID, `visitor_id=${row?.visitor_id}`);
  check('B6 最新一次上报覆盖了前一次（下载次数=1）', Number(row?.n_download) === 1, `n_download=${row?.n_download}`);
  check('B8 画廊页停留可写入并原样读出', Number(row?.ms_gallery) === 12_345, `ms_gallery=${row?.ms_gallery}`);
  check('B9 详情页停留与进入次数可写入', Number(row?.ms_detail) === 6789 && Number(row?.n_detail) === 1, `ms_detail=${row?.ms_detail} n_detail=${row?.n_detail}`);
} catch (e) {
  check('B1 查 D1 校验落库内容', false, String(e).slice(0, 120));
}

// 爬虫那次不该留下任何行
try {
  const botRows = d1(`SELECT session_id FROM usage_sessions WHERE session_id = '${SID}' AND device = 'desktop'`);
  check('B7 爬虫上报没有写库', botRows.length === 0, `命中=${botRows.length}`);
} catch {
  check('B7 爬虫上报没有写库', false, '查询失败');
}

// ── A8/A9 聚合结果 ──────────────────────────────────────────────────────
if (adminToken) {
  const { status, body } = await getUsage(30);
  check('A8 聚合接口返回 200', status === 200, `status=${status}`);
  check(
    'A9 聚合结构完整（daily/modules/actions/totals）',
    Array.isArray(body.daily) && Array.isArray(body.modules) && Array.isArray(body.actions) && !!body.totals,
    Object.keys(body).join(',')
  );
  check(
    'A10 新会话被计入 sessions',
    (body?.totals?.sessions ?? 0) >= before + 1,
    `before=${before} after=${body?.totals?.sessions}`
  );
  const shareSum = (body.modules || []).reduce((a, m) => a + (m.share || 0), 0);
  check('A11 模块占比之和约等于 1', Math.abs(shareSum - 1) < 0.02, `sum=${shareSum.toFixed(3)}`);
  check(
    'A12 模块列表含调整/预览/拼豆/编辑上色/画廊/详情',
    ['optimize', 'preview', 'beads', 'edit', 'gallery', 'detail'].every((k) => (body.modules || []).some((m) => m.key === k)),
    (body.modules || []).map((m) => m.key).join(',')
  );
} else {
  skip('A8–A12 聚合断言', '未登录管理员');
}

// ── C. 真实浏览器 ───────────────────────────────────────────────────────
if (SKIP_BROWSER) {
  skip('C1–C4 浏览器端上报', 'SKIP_BROWSER=1');
} else if (!fs.existsSync(CHROME)) {
  skip('C1–C4 浏览器端上报', '找不到 Chrome');
} else {
  const proxyAlive = await new Promise((resolve) => {
    const s = net.connect({ host: '127.0.0.1', port: 59656 });
    s.on('connect', () => { s.destroy(); resolve(true); });
    s.on('error', () => resolve(false));
    setTimeout(() => { s.destroy(); resolve(false); }, 1200);
  });
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-e2e-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars',
    `--remote-debugging-port=${PORT}`, `--user-data-dir=${profileDir}`,
    '--window-size=390,844', 'about:blank',
  ];
  if (proxyAlive) {
    args.unshift('--proxy-bypass-list=127.0.0.1;localhost');
    args.unshift('--proxy-server=http://127.0.0.1:59656');
  }
  const child = spawn(CHROME, args, { stdio: 'ignore' });
  const kill = () => { try { child.kill(); } catch { /* 已退出 */ } };
  process.on('SIGINT', () => { kill(); process.exit(130); });

  let wsUrl;
  for (let i = 0; i < 80 && !wsUrl; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      wsUrl = list.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    if (!wsUrl) await sleep(250);
  }

  if (!wsUrl) {
    check('C1 浏览器启动', false, '连不上 Chrome');
  } else {
    const sock = new WebSocket(wsUrl);
    let id = 0;
    const pend = new Map();
    /** 页面自己发出的 /api/e 请求体 */
    const sent = [];
    const consoleErrors = [];
    await new Promise((res, rej) => { sock.addEventListener('open', res); sock.addEventListener('error', rej); });
    sock.addEventListener('message', (e) => {
      const m = JSON.parse(e.data);
      if (m.method === 'Network.requestWillBeSent') {
        const req = m.params.request;
        if (req.url.includes('/api/e') && req.method === 'POST') {
          sent.push(typeof req.postData === 'string' ? req.postData : '');
        }
      }
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        consoleErrors.push(m.params.args.map((a) => a.value || a.description || '').join(' '));
      }
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    });
    const send = (method, params = {}) =>
      new Promise((res) => { const i = ++id; pend.set(i, res); sock.send(JSON.stringify({ id: i, method, params })); });
    const ev = async (expr) => {
      const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
      return r.result?.result?.value;
    };
    const waitFor = async (expr, timeout = 25000) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        if (await ev(expr)) return true;
        await sleep(300);
      }
      return false;
    };
    const setFileOn = async (selector, file) => {
      const doc = await send('DOM.getDocument', { depth: -1 });
      const rootId = doc.result?.root?.nodeId;
      if (!rootId) return false;
      const picked = await send('DOM.querySelector', { nodeId: rootId, selector });
      const nodeId = picked.result?.nodeId;
      if (!nodeId) return false;
      await send('DOM.setFileInputFiles', { files: [file], nodeId });
      return true;
    };
    const clickVisible = (text) =>
      ev(`(()=>{const els=[...document.querySelectorAll('button,a,[role=button]')].filter(x=>x.getBoundingClientRect().height>0&&(x.textContent||'').trim().startsWith(${JSON.stringify(text)}));if(!els.length)return false;els[0].click();return true})()`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('DOM.enable');
    await send('Network.enable');

    // sendBeacon 发的是 Blob，CDP 的 requestWillBeSent 拿不到 postData（只有 hasPostData:true）。
    // 所以在文档创建前就挂钩子，把真正的 body 抄一份到 window.__usageSent。
    // 同时兜住 fetch 分支（sendBeacon 队列满时的退路）。
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => {
        window.__usageSent = [];
        const origBeacon = navigator.sendBeacon && navigator.sendBeacon.bind(navigator);
        if (origBeacon) {
          navigator.sendBeacon = function (url, data) {
            try {
              if (typeof url === 'string' && url.indexOf('/api/e') >= 0) {
                if (data instanceof Blob) data.text().then((t) => window.__usageSent.push(t)).catch(() => {});
                else window.__usageSent.push(String(data));
              }
            } catch (e) {}
            return origBeacon(url, data);
          };
        }
        const origFetch = window.fetch;
        window.fetch = function (input, init) {
          try {
            const u = typeof input === 'string' ? input : (input && input.url) || '';
            if (u.indexOf('/api/e') >= 0) {
              const b = init && init.body;
              if (typeof b === 'string') window.__usageSent.push(b);
            }
          } catch (e) {}
          return origFetch.apply(this, arguments);
        };
      })();`,
    });

    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });

    await send('Page.navigate', { url: BASE + '/' });
    await waitFor('document.readyState === "complete" && !!document.body && document.body.innerText.length > 20');
    await waitFor("!!document.documentElement.getAttribute('data-app-hydrated')");
    await sleep(1200);

    const fileOk = await setFileOn('input[type=file]', IMAGE);
    await clickVisible('完成');
    const inWork = await waitFor("document.body.innerText.includes('横轴切割数量') || document.body.innerText.includes('拼豆')", 30000);
    check('C1 上传图片后进入工作台', fileOk && inWork, `file=${fileOk} work=${inWork}`);

    await sleep(1200);
    await clickVisible('拼豆');
    await sleep(2500);

    // 主动触发一次「切后台」：埋点会在 visibilitychange 时补报
    await ev(`(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      return true;
    })()`);
    await sleep(1800);

    // 两条证据互相印证：CDP 侧证明请求真的出了浏览器，页面内 hook 证明发的是什么
    const bodies = (await ev('(window.__usageSent || []).slice()')) || [];
    check(
      'C2 页面自己发出了 /api/e 上报',
      sent.length > 0 && bodies.length > 0,
      `网络层=${sent.length} 页面内=${bodies.length}`
    );

    let parsed = null;
    for (const raw of bodies) {
      try {
        const j = JSON.parse(raw);
        if (!parsed || (j.d?.b || 0) >= (parsed.d?.b || 0)) parsed = j;
      } catch { /* 不是 JSON 就跳过 */ }
    }
    check(
      'C3 上报体里带拼豆模块时长（说明切模块真的被计到）',
      !!parsed && (parsed.d?.b || 0) > 0,
      parsed ? `d=${JSON.stringify(parsed.d)} c=${JSON.stringify(parsed.c)}` : '无有效 JSON'
    );
    check(
      'C4 上报体结构完整（s/v/t/d/c/a/dv）',
      !!parsed && !!parsed.s && !!parsed.v && !!parsed.t && !!parsed.d && !!parsed.c && !!parsed.a && !!parsed.dv,
      parsed ? Object.keys(parsed).join(',') : ''
    );
    check('C5 浏览器控制台无 error', consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

    // ── D. 跨页面会话接续（首页 → 画廊）────────────────────────────────
    // 验两件事：画廊页确实被统计到；以及跳路由不拆会话。
    // 不接续的话「首页 → 画廊 → 详情」会被记成 3 笔独立会话，
    // 会话数虚高、平均时长被砍成 1/3 —— 数据看着有其实没法用。
    const firstSid = parsed?.s || '';
    await send('Page.navigate', { url: BASE + '/gallery' });
    await waitFor('document.readyState === "complete"');
    await sleep(2600);
    await ev(`(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      return true;
    })()`);
    await sleep(1800);

    const galleryBodies = (await ev('(window.__usageSent || []).slice()')) || [];
    let g = null;
    for (const raw of galleryBodies) {
      try {
        const j = JSON.parse(raw);
        if (!g || (j.d?.g || 0) >= (g.d?.g || 0)) g = j;
      } catch { /* 跳过非 JSON */ }
    }
    check('D1 画廊页停留被统计', !!g && (g.d?.g || 0) > 0, g ? `d.g=${g.d?.g} c.g=${g.c?.g}` : '没抓到上报');
    check(
      'D2 首页 → 画廊 是同一个会话（sessionStorage 接续生效）',
      !!g && !!firstSid && g.s === firstSid,
      `首页 sid=${firstSid || '-'} / 画廊 sid=${g?.s || '-'}`
    );
    check(
      'D3 画廊页上报带着上一页的累计值（不是从 0 重开）',
      !!g && (g.d?.o || 0) > 0,
      g ? `d.o=${g.d?.o} d.b=${g.d?.b}` : ''
    );

    kill();
  }
}

// ── 清理 ────────────────────────────────────────────────────────────────
try {
  d1(`DELETE FROM usage_sessions WHERE session_id LIKE 'zztestusage%' OR visitor_id LIKE 'zztestvisitor%'`);
  const left = d1(`SELECT COUNT(*) AS n FROM usage_sessions WHERE session_id LIKE 'zztestusage%'`);
  check('D1 测试数据已清理', Number(left[0]?.n) === 0, `剩余=${left[0]?.n}`);
} catch (e) {
  check('D1 测试数据已清理', false, String(e).slice(0, 120));
}

console.log(`\n结果：${pass}/${total} 通过${skipped ? `，${skipped} 项跳过` : ''}`);
if (pass !== total) process.exit(1);
