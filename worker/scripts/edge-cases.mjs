#!/usr/bin/env node
/**
 * 对抗性测试：专门测「冒烟测试没覆盖、但真会出事」的边界。
 *
 *   node scripts/edge-cases.mjs [BASE_URL]
 *
 * 需要 JWT_SECRET（从项目根 .env 读），用来伪造过期/篡改的 token。
 * [PASS] = 防御生效；[FAIL] = 真的漏了；[RISK] = 能跑但存在风险，需要你判断是否接受。
 */
import crypto from 'node:crypto';
import { ensureReachable } from './_net.mjs';

const BASE = (process.argv[2] || 'https://perler-api.perlerapi.workers.dev').replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET || '';
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';

let pass = 0;
let failCount = 0;
const failures = [];
const risks = [];

function check(name, cond, detail = '') {
  if (cond) {
    pass++;
    console.log(`  [PASS] ${name}${detail ? '  ' + detail : ''}`);
  } else {
    failCount++;
    failures.push(name);
    console.log(`  [FAIL] ${name}  ${detail}`);
  }
}

function risk(name, detail) {
  risks.push(name);
  console.log(`  [RISK] ${name}  ${detail}`);
}

function section(t) {
  console.log(`\n=== ${t} ===`);
}

async function api(path, { method = 'GET', body, token, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 非 JSON */
  }
  return { status: res.status, json, text, headers: res.headers };
}

// ---- 自己签一个 JWT（HS256），用于测过期/篡改 ----
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function signJwt(payload, secret) {
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const data = `${header}.${body}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest();
  return `${data}.${b64url(sig)}`;
}

function b64urlDecode(s) {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return JSON.parse(Buffer.from(s.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8'));
}

const stamp = Date.now();
const emailA = `edge_a_${stamp}@example.com`;
const emailB = `edge_b_${stamp}@example.com`;
const password = 'edge-case-123456';

async function main() {
  console.log(`目标：${BASE}`);
  try {
    const net = await ensureReachable(BASE);
    if (net.pinned) console.log(`网络：${net.reason}（${net.ip}），代理绕行生效`);
  } catch (e) {
    console.error(`网络不通：${e.message}`);
    process.exit(2);
  }
  if (!JWT_SECRET) console.log('⚠️  未提供 JWT_SECRET，跳过伪造 token 相关用例');
  if (!WEBHOOK_SECRET) console.log('⚠️  未提供 WEBHOOK_SECRET，跳过 webhook 相关用例');

  const regA = await api('/api/auth/register', { method: 'POST', body: { email: emailA, password } });
  const regB = await api('/api/auth/register', { method: 'POST', body: { email: emailB, password } });
  const tokenA = regA.json?.token || '';
  const tokenB = regB.json?.token || '';
  const userA = regA.json?.user?.id || '';
  const userB = regB.json?.user?.id || '';

  section('0. 前置：两个测试账号');
  check('账号 A 注册成功', regA.status === 201, `status=${regA.status}`);
  check('账号 B 注册成功', regB.status === 201, `status=${regB.status}`);
  check('两个账号 id 不同', !!userA && !!userB && userA !== userB);

  section('1. 跨用户越权（最关键的一项）');
  {
    const created = await api('/api/projects', {
      method: 'POST',
      token: tokenA,
      body: { name: 'A 的私有图纸', gridSize: '20x20', data: { secret: true } },
    });
    const pid = created.json?.project?.id || '';
    check('A 创建项目成功', created.status === 201, `status=${created.status}`);

    const readByB = await api(`/api/projects/${pid}`, { token: tokenB });
    check('B 读 A 的项目 → 404（不是 403，不泄露存在性）', readByB.status === 404, `status=${readByB.status}`);

    const patchByB = await api(`/api/projects/${pid}`, {
      method: 'PATCH',
      token: tokenB,
      body: { name: 'B 篡改' },
    });
    check('B 改 A 的项目 → 404', patchByB.status === 404, `status=${patchByB.status}`);

    const delByB = await api(`/api/projects/${pid}`, { method: 'DELETE', token: tokenB });
    check('B 删 A 的项目 → 404', delByB.status === 404, `status=${delByB.status}`);

    const stillThere = await api(`/api/projects/${pid}`, { token: tokenA });
    check('A 的项目未被 B 影响', stillThere.status === 200 && stillThere.json?.project?.name === 'A 的私有图纸');

    const listB = await api('/api/projects', { token: tokenB });
    check('B 的列表里看不到 A 的项目', (listB.json?.projects || []).every((p) => p.id !== pid), `n=${(listB.json?.projects || []).length}`);

    const anonCreate = await api('/api/projects', { method: 'POST', body: { name: 'x', gridSize: '10x10' } });
    check('未登录不能创建项目 → 401', anonCreate.status === 401, `status=${anonCreate.status}`);
  }

  section('2. JWT 伪造与篡改');
  if (JWT_SECRET) {
    const parts = tokenA.split('.');
    const payloadA = b64urlDecode(parts[1]);

    // 只改 sub 保留原签名 → 签名必然不匹配
    const tamperedPayload = b64url(JSON.stringify({ ...payloadA, sub: userB, email: emailB }));
    const tampered = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
    const r1 = await api('/api/auth/me', { token: tampered });
    check('篡改 payload 保留旧签名 → 401', r1.status === 401, `status=${r1.status}`);

    // 用错误密钥重签
    const now = Math.floor(Date.now() / 1000);
    const wrongKey = signJwt({ sub: userA, email: emailA, iat: now, exp: now + 3600 }, 'wrong-secret-xxxxx');
    const r2 = await api('/api/auth/me', { token: wrongKey });
    check('用错误密钥签名 → 401', r2.status === 401, `status=${r2.status}`);

    // 已过期（用真密钥签）
    const expired = signJwt({ sub: userA, email: emailA, iat: now - 7200, exp: now - 3600 }, JWT_SECRET);
    const r3 = await api('/api/auth/me', { token: expired });
    check('过期 token → 401', r3.status === 401, `status=${r3.status}`);

    // alg=none 降级攻击
    const noneHeader = b64url(JSON.stringify({ alg: 'none', typ: 'JWT' }));
    const noneBody = b64url(JSON.stringify({ sub: userA, email: emailA, iat: now, exp: now + 3600 }));
    const r4 = await api('/api/auth/me', { token: `${noneHeader}.${noneBody}.` });
    check('alg=none 降级攻击 → 401', r4.status === 401, `status=${r4.status}`);

    // 结构合法的垃圾
    const r5 = await api('/api/auth/me', { token: 'a.b.c' });
    check('三段垃圾 → 401', r5.status === 401, `status=${r5.status}`);
  }

  section('3. 令牌生命周期');
  {
    const out = await api('/api/auth/logout', { method: 'POST', token: tokenA });
    check('logout 返回 200', out.status === 200, `status=${out.status}`);
    const after = await api('/api/auth/me', { token: tokenA });
    if (after.status === 200) {
      risk(
        'logout 后旧 token 仍然有效（JWT 无状态，30 天不变）',
        'token 泄露后无法吊销；改密码也不会踢下线。现在没有改密码接口，影响有限'
      );
    } else {
      check('logout 后 token 失效', true, `status=${after.status}`);
    }
  }

  section('4. 输入校验边界');
  {
    const bad = await api('/api/projects', { method: 'POST', token: tokenA, body: { name: 'x', gridSize: '0x0' } });
    check('gridSize "0x0" → 400', bad.status === 400, `status=${bad.status}`);

    const neg = await api('/api/projects', { method: 'POST', token: tokenA, body: { name: 'x', gridSize: '-5x10' } });
    check('gridSize 负数 → 400', neg.status === 400, `status=${neg.status}`);

    const atLimit = await api('/api/projects', { method: 'POST', token: tokenA, body: { name: '边界', gridSize: '100x100' } });
    check('free 套餐 100×100（1 万颗）→ 201', atLimit.status === 201, `status=${atLimit.status}`);

    // free 上限 2 万颗；150×150 = 2.25 万颗
    const overLimit = await api('/api/projects', { method: 'POST', token: tokenA, body: { name: '超界', gridSize: '150x150' } });
    check('free 套餐 150×150（2.25 万颗）→ 403', overLimit.status === 403, `status=${overLimit.status}`);

    // 用一个全新账号测体积，避免被 free 套餐的 3 个配额挡住（那样就测不出体积限制了）
    const regC = await api('/api/auth/register', { method: 'POST', body: { email: `edge_c_${stamp}@example.com`, password } });
    const tokenC = regC.json?.token || '';
    check('体积测试专用账号注册成功', regC.status === 201, `status=${regC.status}`);

    // 用一个 512KB+ 的 data 打过去
    const bigData = { cells: '汉'.repeat(300 * 1024) };
    const big = await api('/api/projects', { method: 'POST', token: tokenC, body: { name: '大包', gridSize: '10x10', data: bigData } });
    const bigBytes = Buffer.byteLength(JSON.stringify(bigData), 'utf8');
    if (big.status === 413) {
      check('超大 data 被拒 → 413', true, `chars≈${JSON.stringify(bigData).length} bytes≈${bigBytes} status=413`);
    } else {
      risk(
        '超大 data 未被拒',
        `status=${big.status} chars≈${JSON.stringify(bigData).length} 实际字节≈${bigBytes}（代码按 UTF-16 字符数判断 512KB，中文会膨胀到 3 倍）`
      );
    }

    // 超长 name（代码只限制了 data，没限制 name）
    const longName = '名'.repeat(200 * 1024);
    const ln = await api('/api/projects', { method: 'POST', token: tokenC, body: { name: longName, gridSize: '10x10' } });
    if (ln.status === 201) {
      risk('name 字段没有长度上限', `20 万字的项目名被接受（${Buffer.byteLength(longName, 'utf8')} 字节），行会被撑大`);
    } else {
      check('超长 name 被拒', true, `status=${ln.status}`);
    }

    const weirdEmail = await api('/api/auth/register', { method: 'POST', body: { email: 'a@b', password } });
    check('邮箱 a@b → 400', weirdEmail.status === 400, `status=${weirdEmail.status}`);

    const unicodePwd = await api('/api/auth/register', {
      method: 'POST',
      body: { email: `unicode_${stamp}@example.com`, password: '密码密码密码密码' },
    });
    check('中文密码（8 个字符）可注册', unicodePwd.status === 201, `status=${unicodePwd.status}`);

    const mixedCase = await api('/api/auth/login', {
      method: 'POST',
      body: { email: emailA.toUpperCase(), password },
    });
    check('大写邮箱也能登录（统一小写）', mixedCase.status === 200, `status=${mixedCase.status}`);
  }

  section('5. 支付回调（支付未接入，这里只验安全边界）');
  if (WEBHOOK_SECRET) {
    const body = JSON.stringify({
      meta: { event_name: 'order_created', custom_data: { user_id: userA, email: emailA, plan: 'pro' } },
      data: { id: `ord_edge_${stamp}`, attributes: { total: 1990, currency: 'CNY' } },
    });

    const tampered = body.replace('1990', '0');
    const sigGood = crypto.createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
    const sigTamper = crypto.createHmac('sha256', WEBHOOK_SECRET).update(tampered).digest('hex');

    const r = await api('/api/webhook/test', { method: 'POST', raw: tampered, headers: { 'X-Signature': sigGood } });
    check('改了 body 但用原签名 → 401', r.status === 401, `status=${r.status}`);

    const r2 = await api('/api/webhook/test', { method: 'POST', raw: body, headers: { 'X-Signature': sigTamper } });
    check('签名与 body 不匹配 → 401', r2.status === 401, `status=${r2.status}`);

    const r3 = await api('/api/webhook/test', { method: 'POST', raw: body, headers: { 'X-Signature': sigGood } });
    check('正确签名 → 200', r3.status === 200, `status=${r3.status}`);

    // 同一笔订单重放（旧回调永久可重放，因为签名只覆盖 body、没有时间戳）
    const r4 = await api('/api/webhook/test', { method: 'POST', raw: body, headers: { 'X-Signature': sigGood } });
    if (r4.status === 200) {
      risk(
        'webhook 可无限重放（签名不含时间戳）',
        '目前靠幂等写入兜底，重复回调只会把同一订阅再激活一次；接 Lemon Squeezy 时它本身就是这种签名方式，接 Stripe 时可加 5 分钟时间窗'
      );
    }
  }

  section('6. 登录接口暴力破解');
  {
    const t0 = Date.now();
    const attempts = [];
    for (let i = 0; i < 15; i++) {
      const r = await api('/api/auth/login', { method: 'POST', body: { email: emailA, password: 'wrong-' + i } });
      attempts.push(r.status);
    }
    const elapsed = Date.now() - t0;
    if (attempts.every((s) => s === 401)) {
      risk('登录没有速率限制', `1.5 秒内连错 15 次全部正常响应（平均 ${(elapsed / 15).toFixed(0)}ms/次），可被离线字典爆破`);
    } else {
      check('连续错误触发限流', true, `状态码=${[...new Set(attempts)].join(',')}`);
    }
  }

  section('7. 登录耗时侧信道');
  {
    const t = async (email) => {
      const t0 = process.hrtime.bigint();
      await api('/api/auth/login', { method: 'POST', body: { email, password: 'wrong-password-1' } });
      return Number(process.hrtime.bigint() - t0) / 1e6;
    };
    // 各跑 3 次取中位数，排除网络抖动
    const median = (a) => a.sort((x, y) => x - y)[1];
    const known = median([await t(emailA), await t(emailA), await t(emailA)]);
    const unknown = median([await t(`nobody_${stamp}@example.com`), await t(`nobody_${stamp}@example.com`), await t(`nobody_${stamp}@example.com`)]);
    const delta = Math.abs(known - unknown);
    if (delta > 50) {
      risk(
        '可以用响应时间判断邮箱是否注册',
        `已注册中位数 ${known.toFixed(0)}ms vs 未注册 ${unknown.toFixed(0)}ms，相差 ${delta.toFixed(0)}ms（未知邮箱走的是 1 次迭代的假哈希）`
      );
    } else {
      check('已注册/未注册耗时接近', true, `${known.toFixed(0)}ms vs ${unknown.toFixed(0)}ms`);
    }
  }

  section('8. 信息暴露与响应头');
  {
    const h = await api('/api/health');
    check('健康检查不暴露表名', h.json?.tables === undefined, `keys=${Object.keys(h.json || {}).join(',')}`);
    check('健康检查给出 schemaVersion', typeof h.json?.schemaVersion === 'number', `schemaVersion=${h.json?.schemaVersion}`);
    const r = await api('/api/auth/me', { token: 'x' });
    const server = r.headers.get('server') || '';
    const powered = r.headers.get('x-powered-by') || '';
    check('未暴露 X-Powered-By', !powered, `x-powered-by=${powered || 'none'}`);
    console.log(`  [INFO] server=${server || 'none'} cf-cache-status=${r.headers.get('cf-cache-status') || 'none'}`);
  }

  section('9. 套餐配额并发');
  {
    // B 是 free（上限 3），并发 6 个请求
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        api('/api/projects', { method: 'POST', token: tokenB, body: { name: `并发${i}`, gridSize: '10x10' } })
      )
    );
    const okCount = results.filter((r) => r.status === 201).length;
    const list = await api('/api/projects', { token: tokenB });
    const stored = (list.json?.projects || []).length;
    if (stored > 3) {
      risk('配额检查存在并发竞态', `并发 6 个请求，成功 ${okCount} 个，实际入库 ${stored} 个（free 上限 3）`);
    } else {
      check('并发请求未突破 free 配额', okCount === 3 && stored === 3, `成功 ${okCount} 个，入库 ${stored} 个`);
    }
  }

  console.log(`\n──────── 结果：${pass} 通过 / ${failCount} 失败 / ${risks.length} 项风险 ────────`);
  if (failures.length) {
    console.log('失败用例：');
    failures.forEach((f) => console.log('  - ' + f));
  }
  if (risks.length) {
    console.log('风险项（需要你判断是否接受）：');
    risks.forEach((r) => console.log('  - ' + r));
  }
  console.log(`\n测试账号：${emailA} / ${emailB}  （跑完记得 npm run db:clean-test）`);
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => {
  console.error('对抗测试本身崩了：', e);
  process.exit(2);
});
