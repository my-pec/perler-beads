#!/usr/bin/env node
/**
 * 画廊 / 分享码接口自测（本地 wrangler dev 或线上 Pages 代理均可）。
 *
 * 覆盖：注册 → 建项目 → 公开分享 → 公开画廊 → 按码取图 →
 *       改私密 → 公开画廊消失 → 私密列表需登录 → 清理。
 */
const BASE = (process.env.BASE || 'http://127.0.0.1:8787').replace(/\/+$/, '');

let passed = 0;
const failures = [];

function ok(name) {
  passed++;
  console.log(`  ok  ${name}`);
}

function fail(name, detail) {
  failures.push(`${name}: ${detail}`);
  console.log(`FAIL  ${name} -> ${detail}`);
}

async function req(path, { method = 'GET', token, body } = {}) {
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
    data = text;
  }
  return { status: res.status, data };
}

const stamp = Date.now();
const email = `gallery_${stamp}@example.com`;
const password = 'Test-pass-123456';

console.log(`\nBase: ${BASE}`);

const health = await req('/api/health', { token: null });
if (health.status === 200 && health.data?.ok) ok('health 200');
else fail('health 200', `${health.status} ${JSON.stringify(health.data)}`);

const reg = await req('/api/auth/register', {
  method: 'POST',
  body: { email, password, displayName: 'gallery test' },
});
if (reg.status === 201 && reg.data?.token) ok('注册成功');
else fail('注册成功', `${reg.status} ${JSON.stringify(reg.data)}`);
const token = reg.data?.token;

const payload = {
  name: '画廊测试图纸',
  gridSize: '2x2',
  palette: 'MARD',
  data: { v: 1, w: 2, h: 2, colors: ['#FF0000', '#00FF00'], keys: ['A1', 'A2'], cells: [0, 1, 1, 0] },
  preview: { v: 1, w: 2, h: 2, p: ['#ff0000', '#00ff00'], c: '0110' },
};

const created = await req('/api/projects', { method: 'POST', token, body: payload });
if (created.status === 201 && created.data?.project?.id) ok('创建项目');
else fail('创建项目', `${created.status} ${JSON.stringify(created.data)}`);
const id = created.data?.project?.id;

const published = await req(`/api/projects/${id}/share`, {
  method: 'POST',
  token,
  body: { isPublic: true },
});
if (published.status === 200 && /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(published.data?.shareCode || '')) {
  ok('公开发布并生成 8 位分享码');
} else {
  fail('公开发布并生成 8 位分享码', `${published.status} ${JSON.stringify(published.data)}`);
}
const code = published.data?.shareCode;

const pubList = await req('/api/gallery?filter=public&limit=50');
const inPublic = Array.isArray(pubList.data?.items) && pubList.data.items.some((x) => x.id === id);
if (pubList.status === 200 && inPublic) ok('公开画廊可见');
else fail('公开画廊可见', `${pubList.status} ${JSON.stringify(pubList.data).slice(0, 300)}`);

const byCode = await req(`/api/share/${code}`);
if (byCode.status === 200 && byCode.data?.project?.data?.w === 2) ok('按分享码取回完整网格');
else fail('按分享码取回完整网格', `${byCode.status} ${JSON.stringify(byCode.data)}`);

const badCode = await req('/api/share/AAAAAAAA');
if (badCode.status === 404) ok('不存在的分享码 404');
else fail('不存在的分享码 404', `${badCode.status} ${JSON.stringify(badCode.data)}`);

const privatePub = await req(`/api/projects/${id}/share`, {
  method: 'POST',
  token,
  body: { isPublic: false },
});
if (privatePub.status === 200 && privatePub.data?.shareCode === code) ok('改私密后分享码不变');
else fail('改私密后分享码不变', `${privatePub.status} ${JSON.stringify(privatePub.data)}`);

const pubList2 = await req('/api/gallery?filter=public&limit=50');
const stillPublic = Array.isArray(pubList2.data?.items) && pubList2.data.items.some((x) => x.id === id);
if (!stillPublic) ok('私密作品从公开画廊消失');
else fail('私密作品从公开画廊消失', JSON.stringify(pubList2.data).slice(0, 300));

const privNoAuth = await req('/api/gallery?filter=private&limit=50');
if (privNoAuth.status === 401) ok('未登录看私密列表 401');
else fail('未登录看私密列表 401', `${privNoAuth.status}`);

const privList = await req('/api/gallery?filter=private&limit=50', { token });
const inPrivate = Array.isArray(privList.data?.items) && privList.data.items.some((x) => x.id === id);
if (privList.status === 200 && inPrivate) ok('登录后私密列表可见');
else fail('登录后私密列表可见', `${privList.status} ${JSON.stringify(privList.data).slice(0, 300)}`);

const byCodePrivate = await req(`/api/share/${code}`);
if (byCodePrivate.status === 200) ok('私密分享码仍可导入');
else fail('私密分享码仍可导入', `${byCodePrivate.status}`);

const del = await req(`/api/projects/${id}`, { method: 'DELETE', token });
if (del.status === 200) ok('清理测试项目');
else fail('清理测试项目', `${del.status}`);

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;
