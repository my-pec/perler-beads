/**
 * 管理后台接口自测（对着线上跑）。
 *
 * 用法：BASE=https://pindou.showai.online ADMIN_PASSWORD=xxx node scripts/admin-test.mjs
 *
 * 覆盖：登录鉴权、统计、作品列表、隐藏/取消隐藏（下架画廊可见性）、公开切换、删除。
 */
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const PASSWORD = process.env.ADMIN_PASSWORD || '';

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
const email = `admin_test_${stamp}@example.com`;
const password = 'Test-12345678';

async function main() {
  console.log(`▶ 管理后台接口测试 @ ${BASE}`);

  // 1. 登录
  const bad = await api('/api/admin/login', { method: 'POST', body: { password: 'definitely-wrong' } });
  check('错误密码被拒绝', bad.status === 401, `status=${bad.status}`);

  const login = await api('/api/admin/login', { method: 'POST', body: { password: PASSWORD } });
  check('正确密码登录成功', login.status === 200 && !!login.data?.token, `status=${login.status}`);
  if (!login.data?.token) {
    console.error('  登录失败，后续用例跳过（检查 ADMIN_PASSWORD）');
    process.exit(1);
  }
  const adminToken = login.data.token;

  const noAuth = await api('/api/admin/stats');
  check('无 token 访问被拒绝', noAuth.status === 401, `status=${noAuth.status}`);

  const session = await api('/api/admin/session', { token: adminToken });
  check('会话自检通过', session.status === 200);

  // 2. 统计
  const stats = await api('/api/admin/stats', { token: adminToken });
  check(
    '统计接口返回数字字段',
    stats.status === 200 &&
      typeof stats.data?.stats?.users === 'number' &&
      typeof stats.data?.stats?.projects === 'number'
  );

  // 3. 造一个用户 + 作品并发布
  const reg = await api('/api/auth/register', { method: 'POST', body: { email, password } });
  check('注册测试用户', reg.status === 200 || reg.status === 201 || reg.status === 409, `status=${reg.status}`);
  const userToken = reg.data?.token;
  if (!userToken) {
    console.error('  拿不到用户 token，剩余用例跳过');
    process.exit(1);
  }

  const created = await api('/api/projects', {
    method: 'POST',
    token: userToken,
    body: { name: '管理后台测试作品', gridSize: '10x10', palette: 'MARD', data: { rows: [1, 2, 3], w: 3, h: 1 } },
  });
  check('创建测试作品', created.status === 200 || created.status === 201, `status=${created.status}`);
  const projectId = created.data?.project?.id;
  if (!projectId) {
    console.error('  拿不到作品 id，剩余用例跳过');
    process.exit(1);
  }

  const share = await api(`/api/projects/${projectId}/share`, {
    method: 'POST',
    token: userToken,
    body: { isPublic: true },
  });
  check('发布到公开画廊', share.status === 200 && !!share.data?.shareCode, `status=${share.status}`);
  const shareCode = share.data?.shareCode;

  const gallery = await api('/api/gallery?filter=public&limit=60');
  check('公开画廊能看到该作品', gallery.data?.items?.some((i) => i.id === projectId));

  // 4. 隐藏后：画廊里没有、别人拿码也取不到
  const hidden = await api(`/api/admin/projects/${projectId}/hidden`, {
    method: 'POST',
    token: adminToken,
    body: { hidden: true },
  });
  check('后台隐藏作品', hidden.status === 200);

  const gallery2 = await api('/api/gallery?filter=public&limit=60');
  check('隐藏后公开画廊不再显示', !gallery2.data?.items?.some((i) => i.id === projectId));

  const shareAfterHide = await api(`/api/share/${shareCode}`);
  check('隐藏后他人凭码取不到', shareAfterHide.status === 404, `status=${shareAfterHide.status}`);

  const ownerFetch = await api(`/api/share/${shareCode}`, { token: userToken });
  check('作者本人仍能取回', ownerFetch.status === 200, `status=${ownerFetch.status}`);

  // 5. 取消隐藏 → 恢复可见
  const unhidden = await api(`/api/admin/projects/${projectId}/hidden`, {
    method: 'POST',
    token: adminToken,
    body: { hidden: false },
  });
  check('取消隐藏', unhidden.status === 200);
  const gallery3 = await api('/api/gallery?filter=public&limit=60');
  check('恢复后重新出现在画廊', gallery3.data?.items?.some((i) => i.id === projectId));

  // 6. 下架 → 画廊消失
  const off = await api(`/api/admin/projects/${projectId}/visibility`, {
    method: 'POST',
    token: adminToken,
    body: { isPublic: false },
  });
  check('后台下架作品', off.status === 200);
  const gallery4 = await api('/api/gallery?filter=public&limit=60');
  check('下架后公开画廊不再显示', !gallery4.data?.items?.some((i) => i.id === projectId));

  // 7. 搜索
  const search = await api(`/api/admin/projects?q=${encodeURIComponent('管理后台测试作品')}`, {
    token: adminToken,
  });
  check('后台搜索能命中', search.data?.items?.some((i) => i.id === projectId));

  // 8. 删除
  const del = await api(`/api/admin/projects/${projectId}`, { method: 'DELETE', token: adminToken });
  check('后台删除作品', del.status === 200);
  const after = await api(`/api/admin/projects?q=${encodeURIComponent('管理后台测试作品')}`, {
    token: adminToken,
  });
  check('删除后列表不再出现', !after.data?.items?.some((i) => i.id === projectId));

  console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
  process.exit(fail === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error('测试异常：', e);
  process.exit(1);
});
