/**
 * 端到端验证「分享带联系方式」：
 *   注册 → 建项目（带网格数据）→ 发布公开并填联系方式 →
 *   查画廊详情确认 contact → 改成私密确认 detail 不再暴露 → 再改公开确认仍在。
 *
 * 只打本地 worker（默认 http://127.0.0.1:8787），不会碰线上数据。
 *
 * 用法：node verify/contact-flow.mjs
 */
const API = process.env.API || 'http://127.0.0.1:8787';

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass });
  console.log(`${pass ? ' ok ' : 'FAIL'}  ${name}${detail ? '  → ' + detail : ''}`);
};

const req = async (path, { method = 'GET', token, body } = {}) => {
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* 非 JSON 响应 */
  }
  return { status: res.status, json, text };
};

const stamp = Date.now();
const email = `contact_test_${stamp}@example.com`;
const password = 'ContactTest123!';

// 1) 注册
const reg = await req('/api/auth/register', { method: 'POST', body: { email, password } });
if (!reg.json?.token) {
  console.error('注册失败，无法继续：', reg.status, reg.text.slice(0, 200));
  process.exit(1);
}
const token = reg.json.token;
check('注册并拿到 token', true, email);

// 2) 建项目：3×3 的小网格，够 publish 校验「有 data」
const data = {
  N: 3,
  M: 3,
  grid: Array.from({ length: 3 }, () =>
    Array.from({ length: 3 }, () => ({ key: 'A1', color: '#e23b3b' }))
  ),
};
const created = await req('/api/projects', {
  method: 'POST',
  token,
  body: { name: `联系方式测试 ${stamp}`, kind: 'pixel', gridSize: '3x3', palette: 'MARD', data, preview: null },
});
const projectId = created.json?.project?.id;
check('创建项目', !!projectId, projectId || `${created.status} ${created.text.slice(0, 120)}`);
if (!projectId) process.exit(1);

// 3) 发布公开 + 联系方式
const contact = `微信 pindou_${stamp}`;
const pub = await req(`/api/projects/${projectId}/share`, {
  method: 'POST',
  token,
  body: { isPublic: true, contact },
});
check('发布成功', pub.status === 200 && !!pub.json?.shareCode, `shareCode=${pub.json?.shareCode}`);
check('发布响应回传 contact', pub.json?.contact === contact, JSON.stringify(pub.json?.contact));

// 4) 画廊详情应带 contact
const detail = await req(`/api/gallery/${projectId}`);
check('详情接口 200', detail.status === 200, String(detail.status));
check('详情返回 contact', detail.json?.work?.contact === contact, JSON.stringify(detail.json?.work?.contact));

// 5) 改成私密（不传 contact，验证「不动库里的值」）
const toPrivate = await req(`/api/projects/${projectId}/share`, {
  method: 'POST',
  token,
  body: { isPublic: false },
});
check('改私密成功', toPrivate.status === 200 && toPrivate.json?.isPublic === false);
check('私密响应不回传 contact', toPrivate.json?.contact === null, JSON.stringify(toPrivate.json?.contact));

const detailPrivate = await req(`/api/gallery/${projectId}`);
check('私密作品详情不可见', detailPrivate.status === 404, String(detailPrivate.status));

// 6) 再改回公开，不带 contact，库里应保留
const toPublic = await req(`/api/projects/${projectId}/share`, {
  method: 'POST',
  token,
  body: { isPublic: true },
});
check('改回公开后 contact 仍在', toPublic.json?.contact === contact, JSON.stringify(toPublic.json?.contact));

// 7) 显式清空
const cleared = await req(`/api/projects/${projectId}/share`, {
  method: 'POST',
  token,
  body: { isPublic: true, contact: '   ' },
});
check('空白内容被清成 null', cleared.json?.contact === null, JSON.stringify(cleared.json?.contact));

// 8) 超长内容截断到 64
const long = 'x'.repeat(200);
const truncated = await req(`/api/projects/${projectId}/share`, {
  method: 'POST',
  token,
  body: { isPublic: true, contact: long },
});
check('超长内容截断到 64', (truncated.json?.contact || '').length === 64, `len=${(truncated.json?.contact || '').length}`);

// 清理：删掉测试项目与账号
await req(`/api/projects/${projectId}`, { method: 'DELETE', token });

const passed = results.filter((r) => r.pass).length;
console.log(`\n${passed}/${results.length} 通过`);
process.exit(passed === results.length ? 0 : 1);
