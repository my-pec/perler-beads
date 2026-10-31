/**
 * 管理员登录限流验收。
 *
 * 验的是「全站唯一的单密码入口」不再允许无限次猜密码：
 *   单 IP 10 次 / 10 分钟，全站 100 次 / 10 分钟，超出返回 429 + retry-after。
 *
 * ⚠️ 这个脚本会**真的把自己这台机器的 IP 打进限流**（连发 12 次错密码）。
 *    所以它在 finally 里清掉 D1 里 kind='admin' 的记录 —— 不清的话，
 *    你接下来的 10 分钟内打不开后台登录。
 *    清理失败会明确打印出来，别忽略。
 *
 * 跑法：
 *   node verify/admin-login-ratelimit.mjs
 *   BASE=http://127.0.0.1:5180 node verify/admin-login-ratelimit.mjs   # 本地
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = (process.env.BASE || 'https://pindou.showai.online').replace(/\/$/, '');
const LIMIT = Number(process.env.LIMIT || 10);

let pass = 0;
let total = 0;
const check = (name, ok, detail = '') => {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '✅' : '❌'} ${name}${detail ? `  ← ${detail}` : ''}`);
  return ok;
};

/**
 * 用 wrangler 直接查/改线上 D1。
 *
 * 两个坑：
 *  1. 必须用 `--command` 而不是 `--file`：`--file` 走「上传 SQL 文件」那条路，
 *     `--json` 只回一段执行摘要（Total queries executed / Rows read…），拿不到结果行。
 *  2. 必须用 node 直接跑 wrangler 的 JS 入口，**不能经 shell**：Windows 的 cmd
 *     把 SQL 里的 `COUNT(*)` 括号当成语法，`--command` 会直接报 Command failed。
 */
const WRANGLER = path.join(ROOT, 'worker', 'node_modules', 'wrangler', 'bin', 'wrangler.js');

function d1(sql) {
  const out = execFileSync(
    process.execPath,
    [WRANGLER, 'd1', 'execute', 'perler', '--remote', '--json', '--command', sql],
    {
      cwd: path.join(ROOT, 'worker'),
      encoding: 'utf8',
      timeout: 180000,
      stdio: ['ignore', 'pipe', 'pipe'],
    }
  );
  const s = out.indexOf('[');
  const e = out.lastIndexOf(']');
  return s < 0 ? [] : (JSON.parse(out.slice(s, e + 1))[0]?.results ?? []);
}

async function attempt(i) {
  const t0 = Date.now();
  const res = await fetch(`${BASE}/api/admin/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: BASE,
    },
    body: JSON.stringify({ password: `zz-wrong-password-${i}-${Date.now()}` }),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* 非 JSON 就留 null */
  }
  return {
    status: res.status,
    retryAfter: res.headers.get('retry-after'),
    error: body?.error,
    message: body?.message,
    ms: Date.now() - t0,
  };
}

console.log(`目标：${BASE}/api/admin/login（阈值 ${LIMIT} 次）\n`);

let firstBlocked = null;
try {
  const results = [];
  for (let i = 1; i <= LIMIT + 3; i++) {
    const r = await attempt(i);
    results.push(r);
    if (r.status === 429 && firstBlocked === null) firstBlocked = i;
    console.log(
      `第 ${String(i).padStart(2)} 次  HTTP ${r.status}` +
        (r.retryAfter ? `  retry-after=${r.retryAfter}s` : '') +
        (r.error ? `  ${r.error}` : '')
    );
  }
  console.log('');

  const before = results.slice(0, LIMIT);
  check(
    `R1 前 ${LIMIT} 次错密码都是 401`,
    before.every((r) => r.status === 401 && r.error === 'bad_password'),
    before.map((r) => r.status).join(',')
  );

  check(
    `R2 第 ${LIMIT + 1} 次开始返回 429`,
    firstBlocked === LIMIT + 1,
    `首次 429 在第 ${firstBlocked} 次`
  );

  const blocked = results[LIMIT];
  check(
    'R3 429 带 retry-after 头且是正整数秒',
    !!blocked.retryAfter && Number(blocked.retryAfter) > 0 && Number(blocked.retryAfter) <= 600,
    `retry-after=${blocked.retryAfter}`
  );

  check(
    'R4 429 的 message 是给用户看的中文，不是错误码',
    typeof blocked.message === 'string' && /分钟后再试/.test(blocked.message),
    blocked.message
  );

  check(
    'R5 被拦后继续请求仍然 429（不是一次性的）',
    results.slice(LIMIT).every((r) => r.status === 429),
    results.slice(LIMIT).map((r) => r.status).join(',')
  );

  // 落库检查：只有「真正的失败」该计数，被拦的不写
  const rows = d1(`SELECT COUNT(*) AS n FROM auth_attempts WHERE kind = 'admin'`);
  const n = Number(rows[0]?.n ?? -1);
  check('R6 D1 里 admin 失败记录数正好等于阈值（被拦的不记账）', n === LIMIT, `记录数=${n}`);
} catch (e) {
  check('R0 请求链路可用', false, String(e).slice(0, 120));
} finally {
  // 必须清：不清就把本机 IP 锁在门外 10 分钟
  try {
    d1(`DELETE FROM auth_attempts WHERE kind = 'admin'`);
    const left = d1(`SELECT COUNT(*) AS n FROM auth_attempts WHERE kind = 'admin'`);
    const n = Number(left[0]?.n ?? -1);
    console.log(`\n🧹 已清理 admin 失败记录（剩余 ${n} 条）`);
    check('R7 清理生效，本机 IP 解锁', n === 0, `剩余=${n}`);
  } catch (e) {
    console.log(`\n⚠️ 清理失败，请手动执行：DELETE FROM auth_attempts WHERE kind='admin';`);
    console.log(String(e).slice(0, 200));
  }
}

// 清理后再打一次，确认真的解锁（这一步不写库：密码仍然错，但状态应是 401 而不是 429）
try {
  const after = await attempt(999);
  check('R8 清理后重新变为 401（未残留锁定）', after.status === 401, `HTTP ${after.status}`);
} catch (e) {
  check('R8 清理后重新变为 401', false, String(e).slice(0, 100));
}

// R8 本身是一次失败，会重新写 1 行 —— 再清一次，别把锁留给下一个人
try {
  d1(`DELETE FROM auth_attempts WHERE kind = 'admin'`);
} catch {
  console.log('⚠️ 收尾清理失败，请手动执行：DELETE FROM auth_attempts WHERE kind=\'admin\';');
}

console.log(`\n结果：${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
