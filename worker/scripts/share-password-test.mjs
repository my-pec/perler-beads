/**
 * 私密分享口令自测（对着线上跑）。
 *
 * 用法：BASE=https://pindou.showai.online node scripts/share-password-test.mjs
 */
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

let pass = 0;
let fail = 0;

function check(name, ok, extra = '') {
  if (ok) {
    pass++;
    console.log(`  ✔ ${name}`);
  } else {
    fail++;
    console.log(`  ✖ ${name} ${extra}`);
  }
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  return { status: res.status, data };
}

const stamp = Date.now();
const email = `pw_test_${stamp}@example.com`;
const password = 'Test-12345678';

async function main() {
  console.log(`▶ 私密分享口令测试 @ ${BASE}`);

  const reg = await api('/api/auth/register', { method: 'POST', body: { email, password } });
  const userToken = reg.data?.token;
  check('注册测试用户', !!userToken, `status=${reg.status}`);
  if (!userToken) process.exit(1);

  const created = await api('/api/projects', {
    method: 'POST',
    token: userToken,
    body: { name: '口令测试作品', gridSize: '4x4', palette: 'MARD', data: { rows: [1, 2], w: 2, h: 1 } },
  });
  const projectId = created.data?.project?.id;
  check('创建作品', !!projectId, `status=${created.status}`);
  if (!projectId) process.exit(1);

  // 1. 私密 + 口令
  const share = await api(`/api/projects/${projectId}/share`, {
    method: 'POST',
    token: userToken,
    body: { isPublic: false, lock: true },
  });
  const base = share.data?.shareCode;
  const full = share.data?.fullShareCode;
  check('发布为私密带口令', share.status === 200 && share.data?.passwordRequired === true, `status=${share.status}`);
  check('返回 8 位基础码', !!base && /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(base), String(base));
  check('返回完整码（基础码-口令段）', !!full && full.startsWith(`${base}-`), String(full));

  // 2. 只有基础码 → 拒绝
  const noPwd = await api(`/api/share/${base}`);
  check('只给基础码被拒绝', noPwd.status === 403 && noPwd.data?.error === 'password_required', `status=${noPwd.status}`);

  // 3. 口令写错 → 拒绝
  const wrongPwd = await api(`/api/share/${base}-ZZZZZZ`);
  check('口令错误被拒绝', wrongPwd.status === 403 && wrongPwd.data?.error === 'bad_password', `status=${wrongPwd.status}`);

  // 4. 完整码 → 成功
  const withPwd = await api(`/api/share/${full}`);
  check('完整码导入成功', withPwd.status === 200 && !!withPwd.data?.project?.data, `status=${withPwd.status}`);

  // 5. 作者本人用基础码 → 放行
  const owner = await api(`/api/share/${base}`, { token: userToken });
  check('作者本人用基础码可取回', owner.status === 200, `status=${owner.status}`);

  // 6. 关闭口令后，基础码对所有人可用
  const unlock = await api(`/api/projects/${projectId}/share`, {
    method: 'POST',
    token: userToken,
    body: { isPublic: false, lock: false },
  });
  check('关闭口令', unlock.status === 200 && unlock.data?.passwordRequired === false);
  const afterUnlock = await api(`/api/share/${base}`);
  check('关闭口令后基础码可直接导入', afterUnlock.status === 200, `status=${afterUnlock.status}`);

  // 7. 公开作品不需要口令
  const pub = await api(`/api/projects/${projectId}/share`, {
    method: 'POST',
    token: userToken,
    body: { isPublic: true },
  });
  check('公开分享不返回口令', pub.data?.passwordRequired === false && pub.data?.fullShareCode === base);
  const pubFetch = await api(`/api/share/${base}`);
  check('公开作品凭基础码可导入', pubFetch.status === 200, `status=${pubFetch.status}`);

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('测试异常：', e);
  process.exit(1);
});
