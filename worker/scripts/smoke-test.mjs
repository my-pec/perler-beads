#!/usr/bin/env node
/**
 * 对线上 Worker 后端做一轮端到端冒烟测试。
 *
 *   node scripts/smoke-test.mjs [BASE_URL]
 *
 * 默认打线上地址；本地调试可传 http://127.0.0.1:8787。
 * 所有输出都带 [PASS]/[FAIL] 标记，进程退出码 = 失败用例数（0 表示全过）。
 */
import crypto from 'node:crypto';
import { ensureReachable } from './_net.mjs';

const BASE = (process.argv[2] || 'https://perler-api.perlerapi.workers.dev').replace(/\/$/, '');
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || '';
const ADMIN_KEY = process.env.ADMIN_KEY || WEBHOOK_SECRET;

let pass = 0;
let failCount = 0;
const failures = [];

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

function section(title) {
  console.log(`\n=== ${title} ===`);
}

async function api(path, { method = 'GET', body, token, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h['Authorization'] = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 非 JSON 响应 */
  }
  return { status: res.status, json, text, headers: res.headers };
}

const stamp = Date.now();
const email = `smoke_${stamp}@example.com`;
const password = 'smoke-test-123456';

async function main() {
  console.log(`目标：${BASE}`);
  console.log(`测试账号：${email}`);
  try {
    const net = await ensureReachable(BASE);
    if (net.pinned) console.log(`网络：${net.reason}（${net.ip}），已绕过本机代理`);
  } catch (e) {
    console.error(`网络不通：${e.message}`);
    console.error('如果是本机代理的问题，先把 workers.dev 加进代理规则，或者绑自有域名。');
    process.exit(2);
  }

  section('1. 健康检查');
  {
    const r = await api('/api/health');
    check('GET /api/health 返回 200', r.status === 200, `status=${r.status}`);
    check('D1 连通 (dbOk=true)', r.json?.dbOk === true);
    check('已应用 migration (schemaVersion>=1)', (r.json?.schemaVersion || 0) >= 1, `schemaVersion=${r.json?.schemaVersion}`);
    check('不在响应里暴露表名', r.json?.tables === undefined);
  }

  section('2. 注册与登录');
  let token = '';
  let userId = '';
  {
    const weak = await api('/api/auth/register', { method: 'POST', body: { email, password: 'short' } });
    check('弱密码被拒 (400)', weak.status === 400, `status=${weak.status} ${weak.json?.error}`);

    const badEmail = await api('/api/auth/register', { method: 'POST', body: { email: 'not-an-email', password } });
    check('非法邮箱被拒 (400)', badEmail.status === 400, `status=${badEmail.status} ${badEmail.json?.error}`);

    const reg = await api('/api/auth/register', { method: 'POST', body: { email, password, displayName: '冒烟测试' } });
    check('注册成功 (201)', reg.status === 201, `status=${reg.status} ${reg.text.slice(0, 120)}`);
    check('返回 token', typeof reg.json?.token === 'string' && reg.json.token.length > 20);
    check('返回用户资料且 plan=free', reg.json?.user?.plan === 'free', `plan=${reg.json?.user?.plan}`);
    token = reg.json?.token || '';
    userId = reg.json?.user?.id || '';

    const dup = await api('/api/auth/register', { method: 'POST', body: { email, password } });
    check('重复邮箱被拒 (409)', dup.status === 409, `status=${dup.status} ${dup.json?.error}`);

    const wrongPwd = await api('/api/auth/login', { method: 'POST', body: { email, password: 'wrong-password-xx' } });
    check('错误密码登录被拒 (401)', wrongPwd.status === 401, `status=${wrongPwd.status}`);

    const unknown = await api('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password } });
    check('未注册邮箱登录被拒 (401)', unknown.status === 401, `status=${unknown.status}`);

    const login = await api('/api/auth/login', { method: 'POST', body: { email, password } });
    check('登录成功 (200)', login.status === 200, `status=${login.status}`);
    check('登录 token 与注册一致的用户 id', login.json?.user?.id === userId);
  }

  section('3. 鉴权中间件');
  {
    const noToken = await api('/api/auth/me');
    check('无 token 访问 /me 被拒 (401)', noToken.status === 401, `status=${noToken.status}`);

    const badToken = await api('/api/auth/me', { token: 'not.a.jwt' });
    check('坏 token 被拒 (401)', badToken.status === 401, `status=${badToken.status}`);

    const malformed = await api('/api/auth/me', { token: 'a.b.c' });
    check('三段非法 base64 打不成 500 (401)', malformed.status === 401, `status=${malformed.status}`);

    const me = await api('/api/auth/me', { token });
    check('带 token 访问 /me 成功 (200)', me.status === 200, `status=${me.status}`);
    check('/me 返回当前用户邮箱', me.json?.user?.email === email, me.json?.user?.email);
    check('/me 返回权益 limits', typeof me.json?.user?.limits?.maxBeads === 'number');
  }

  section('4. 套餐与订阅');
  {
    const plans = await api('/api/billing/plans');
    check('GET /api/billing/plans 返回 200', plans.status === 200);
    const ids = (plans.json?.plans || []).map((p) => p.id);
    check('包含 free/pro/lifetime 三档', ['free', 'pro', 'lifetime'].every((p) => ids.includes(p)), ids.join(','));

    const sub = await api('/api/billing/subscription', { token });
    check('GET /api/billing/subscription 返回 200', sub.status === 200);
    check('当前 plan 为 free', sub.json?.plan === 'free', `plan=${sub.json?.plan}`);
    check('返回 limits', sub.json?.limits?.maxProjects === 3, `maxProjects=${sub.json?.limits?.maxProjects}`);
  }

  section('5. 云端项目 CRUD');
  let projectId = '';
  {
    const list0 = await api('/api/projects', { token });
    check('空列表可访问 (200)', list0.status === 200, `status=${list0.status}`);
    check('新用户项目数为 0', (list0.json?.projects || []).length === 0, `n=${(list0.json?.projects || []).length}`);

    const noAuth = await api('/api/projects');
    check('未登录访问项目列表被拒 (401)', noAuth.status === 401, `status=${noAuth.status}`);

    const badGrid = await api('/api/projects', {
      method: 'POST',
      token,
      body: { name: '坏数据', gridSize: 'abc' },
    });
    check('非法 gridSize 被拒 (400)', badGrid.status === 400, `status=${badGrid.status}`);

    const negGrid = await api('/api/projects', {
      method: 'POST',
      token,
      body: { name: '负数', gridSize: '-5x10' },
    });
    check('负数 gridSize 被拒 (400)', negGrid.status === 400, `status=${negGrid.status}`);

    const longName = await api('/api/projects', {
      method: 'POST',
      token,
      body: { name: '名'.repeat(120), gridSize: '10x10' },
    });
    check('超长项目名被拒 (400)', longName.status === 400, `status=${longName.status}`);

    const tooBig = await api('/api/projects', {
      method: 'POST',
      token,
      body: { name: '超大网格', gridSize: '500x500' },
    });
    check('超出套餐颗数上限被拒 (403)', tooBig.status === 403, `status=${tooBig.status} ${tooBig.json?.error}`);

    const created = await api('/api/projects', {
      method: 'POST',
      token,
      body: {
        name: '冒烟图纸',
        kind: 'bead-grid',
        gridSize: '58x58',
        palette: 'MARD',
        data: { cells: [[1, 2, 3]] },
      },
    });
    check('创建项目成功 (201)', created.status === 201, `status=${created.status} ${created.text.slice(0, 120)}`);
    projectId = created.json?.project?.id || '';

    const got = await api(`/api/projects/${projectId}`, { token });
    check('读取项目详情 (200)', got.status === 200, `status=${got.status}`);
    check('详情含网格数据', JSON.stringify(got.json?.project?.data || '').includes('cells'));
    check('详情含 palette', got.json?.project?.palette === 'MARD');

    const patched = await api(`/api/projects/${projectId}`, {
      method: 'PATCH',
      token,
      body: { name: '改过的名字', data: { cells: [[9, 9, 9]] } },
    });
    check('PATCH 更新项目 (200)', patched.status === 200, `status=${patched.status}`);
    const after = await api(`/api/projects/${projectId}`, { token });
    check('更新后名称已变', after.json?.project?.name === '改过的名字', after.json?.project?.name);
    check('更新后数据已变', JSON.stringify(after.json?.project?.data || '').includes('9'));

    const other = await api(`/api/projects/${projectId}`, { token: 'x' });
    check('坏 token 读项目被拒 (401)', other.status === 401, `status=${other.status}`);

    const del = await api(`/api/projects/${projectId}`, { method: 'DELETE', token });
    check('删除项目 (200)', del.status === 200, `status=${del.status}`);
    const gone = await api(`/api/projects/${projectId}`, { token });
    check('删除后再读为 404', gone.status === 404, `status=${gone.status}`);
  }

  section('6. free 套餐配额');
  {
    for (let i = 0; i < 3; i++) {
      await api('/api/projects', { method: 'POST', token, body: { name: `配额${i}`, gridSize: '10x10' } });
    }
    const list = await api('/api/projects', { token });
    check('free 套餐可存 3 个项目', (list.json?.projects || []).length === 3, `n=${(list.json?.projects || []).length}`);
    const over = await api('/api/projects', { method: 'POST', token, body: { name: '第4个', gridSize: '10x10' } });
    check('第 4 个被配额拦截 (403)', over.status === 403, `status=${over.status} ${over.json?.error}`);
    // 清理
    for (const p of list.json?.projects || []) {
      await api(`/api/projects/${p.id}`, { method: 'DELETE', token });
    }
  }

  section('7. 云端图纸缩略图（preview，存在 D1 而不是 R2）');
  {
    // 3×2 的小图：2 个颜色 + 2 个空白格（c 必须正好 6 个字符）
    const preview = {
      v: 1,
      w: 3,
      h: 2,
      p: ['#e11d48', '#fecdd3'],
      c: '01.10.',
    };

    const withPv = await api('/api/projects', {
      method: 'POST',
      token,
      body: { name: '带缩略图', gridSize: '10x10', preview },
    });
    check('带 preview 创建成功 (201)', withPv.status === 201, `status=${withPv.status} ${withPv.text.slice(0, 140)}`);
    check('创建响应回显 preview', withPv.json?.project?.preview?.c === '01.10.');
    const pvId = withPv.json?.project?.id || '';

    const detail = await api(`/api/projects/${pvId}`, { token });
    check('详情能读回 preview', detail.json?.project?.preview?.w === 3 && detail.json?.project?.preview?.p?.[0] === '#e11d48');

    const list = await api('/api/projects', { token });
    const fromList = (list.json?.projects || []).find((p) => p.id === pvId);
    check('列表里带 preview（不用再拉一次详情）', !!fromList?.preview && fromList.preview.c === '01.10.');

    const patched = await api(`/api/projects/${pvId}`, {
      method: 'PATCH',
      token,
      body: { preview: { v: 1, w: 2, h: 2, p: ['#000000'], c: '0000' } },
    });
    check('PATCH 更新 preview (200)', patched.status === 200, `status=${patched.status}`);
    const afterPatched = await api(`/api/projects/${pvId}`, { token });
    check('preview 已更新', afterPatched.json?.project?.preview?.w === 2);

    const clearPv = await api(`/api/projects/${pvId}`, { method: 'PATCH', token, body: { preview: null } });
    check('preview 可以置空 (200)', clearPv.status === 200);
    const afterClear = await api(`/api/projects/${pvId}`, { token });
    check('置空后 preview 为 null', afterClear.json?.project?.preview === null);

    const badCases = [
      ['版本号不对', { v: 2, w: 2, h: 2, p: ['#000000'], c: '0000' }],
      ['宽高为 0', { v: 1, w: 0, h: 2, p: [], c: '' }],
      ['尺寸超 64', { v: 1, w: 65, h: 1, p: [], c: '0'.repeat(65) }],
      ['颜色格式不对', { v: 1, w: 1, h: 1, p: ['red'], c: '0' }],
      ['c 长度不符', { v: 1, w: 2, h: 2, p: ['#000000'], c: '000' }],
      ['c 含非法字符', { v: 1, w: 2, h: 2, p: ['#000000'], c: '00!0' }],
      ['索引越界', { v: 1, w: 2, h: 2, p: ['#000000'], c: '0001' }],
      ['颜色超过 64 个', { v: 1, w: 1, h: 1, p: Array(65).fill('#000000'), c: '0' }],
    ];
    let badOk = 0;
    for (const [label, payload] of badCases) {
      const r = await api('/api/projects', { method: 'POST', token, body: { name: '坏缩略图', gridSize: '10x10', preview: payload } });
      if (r.status === 400) badOk++;
      else console.log(`      · ${label} 没有被拒：status=${r.status} ${r.text.slice(0, 100)}`);
    }
    check(`8 种非法 preview 全被拒 (400)`, badOk === badCases.length, `${badOk}/${badCases.length}`);

    await api(`/api/projects/${pvId}`, { method: 'DELETE', token });
  }

  section('8. 支付回调（webhook）');
  {
    const payload = {
      meta: {
        event_name: 'order_created',
        custom_data: { user_id: userId, email, plan: 'pro' },
      },
      data: {
        id: `ord_smoke_${stamp}`,
        attributes: { total: 1990, currency: 'CNY', plan: 'pro', user_email: email },
      },
    };
    const raw = JSON.stringify(payload);

    const noSig = await api('/api/webhook/test', { method: 'POST', body: raw });
    check('缺签名被拒 (401)', noSig.status === 401, `status=${noSig.status}`);

    const badSig = await api('/api/webhook/test', {
      method: 'POST',
      body: raw,
      headers: { 'X-Signature': 'deadbeef' },
    });
    check('错签名被拒 (401)', badSig.status === 401, `status=${badSig.status}`);

    if (!WEBHOOK_SECRET) {
      check('签名 webhook（需要 WEBHOOK_SECRET）', false, '未提供 WEBHOOK_SECRET，跳过');
    } else {
      const sig = crypto.createHmac('sha256', WEBHOOK_SECRET).update(raw).digest('hex');
      const hook = await api('/api/webhook/test', { method: 'POST', body: raw, headers: { 'X-Signature': sig } });
      check('正确签名回调成功 (200)', hook.status === 200, `status=${hook.status} ${hook.text.slice(0, 120)}`);

      const retry = await api('/api/webhook/test', { method: 'POST', body: raw, headers: { 'X-Signature': sig } });
      check('平台重试同一回调不报错 (200)', retry.status === 200, `status=${retry.status} ${retry.text.slice(0, 160)}`);

      const sub = await api('/api/billing/subscription', { token });
      check('回调后权益升级为 pro', sub.json?.plan === 'pro', `plan=${sub.json?.plan}`);
      check('订阅列表里有记录', (sub.json?.subscriptions || []).length >= 1);
    }
  }

  section('9. 人工开通接口');
  {
    const noKey = await api('/api/billing/grant', { method: 'POST', body: { email, plan: 'pro' } });
    check('缺管理密钥被拒 (403)', noKey.status === 403, `status=${noKey.status}`);

    if (!ADMIN_KEY) {
      check('人工开通（需要 ADMIN_KEY）', false, '未提供 ADMIN_KEY，跳过');
    } else {
      const badUser = await api('/api/billing/grant', {
        method: 'POST',
        body: { email: 'nobody@example.com', plan: 'pro' },
        headers: { 'X-Admin-Key': ADMIN_KEY },
      });
      check('给不存在的用户开通返回 404', badUser.status === 404, `status=${badUser.status}`);

      const ok = await api('/api/billing/grant', {
        method: 'POST',
        body: { email, plan: 'lifetime' },
        headers: { 'X-Admin-Key': ADMIN_KEY },
      });
      check('人工开通 lifetime 成功 (200)', ok.status === 200, `status=${ok.status}`);
      const sub = await api('/api/billing/subscription', { token });
      check('开通后 plan=lifetime', sub.json?.plan === 'lifetime', `plan=${sub.json?.plan}`);
    }
  }

  section('10. CORS');
  {
    const allowed = await fetch(`${BASE}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://pindou-tuyang.pages.dev', 'Access-Control-Request-Method': 'GET' },
    });
    check(
      '白名单来源返回 Access-Control-Allow-Origin',
      allowed.headers.get('access-control-allow-origin') === 'https://pindou-tuyang.pages.dev',
      allowed.headers.get('access-control-allow-origin')
    );

    const evil = await fetch(`${BASE}/api/health`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com', 'Access-Control-Request-Method': 'GET' },
    });
    const evilHdr = evil.headers.get('access-control-allow-origin');
    check('非白名单来源不带 CORS 头', !evilHdr, `header=${evilHdr}`);
  }

  section('11. 错误处理');
  {
    const nf = await api('/api/does-not-exist');
    check('未知路由返回 404 JSON', nf.status === 404 && nf.json?.error === 'not_found', `status=${nf.status}`);

    const badJson = await api('/api/auth/register', { method: 'POST', body: '{not json' });
    check('坏 JSON 不 500', badJson.status === 400 || badJson.status === 401, `status=${badJson.status}`);
  }

  console.log(`\n──────── 结果：${pass} 通过 / ${failCount} 失败 ────────`);
  if (failCount) {
    console.log('失败用例：');
    failures.forEach((f) => console.log('  - ' + f));
  }
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => {
  console.error('冒烟测试本身崩了：', e);
  process.exit(2);
});
