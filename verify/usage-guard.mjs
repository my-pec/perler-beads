/**
 * /api/e 的三层防滥用验收。
 *
 * 用法：node verify/usage-guard.mjs
 *
 * ⚠️ 会**真的向生产打约 80 次请求**（其中 G5 要打到触发限流为止），
 * 每次占 1 个 Worker 请求额度、但只写 1 行 D1（同一个 session_id 反复覆盖）。
 * 不要把它挂进高频流程，改完防护逻辑或有怀疑时跑一次即可。
 *
 * 断言：
 *   G1 同源 Origin 放行
 *   G2 跨站 Origin 被拒 403（挡住「借访客浏览器刷我们」）
 *   G3 无 Origin 放行（curl/脚本场景，交给限流管，不能因为缺头就误伤）
 *   G4 白名单站点放行
 *   G5 单 IP 限流真的会触发（这条是重点：内存计数器版本实测 700 次都不触发，
 *      换成 Workers 官方 Rate Limiting binding 后才有约束力）
 */
const BASE = (process.env.BASE || 'https://pindou.showai.online').replace(/\/$/, '');
const SID = 'zztestguard' + Math.random().toString(36).slice(2, 8);
const VID = 'zztestguardv' + Math.random().toString(36).slice(2, 7);
/** 与 worker/wrangler.jsonc 的 USAGE_IP_LIMITER 保持一致 */
const IP_LIMIT = Number(process.env.IP_LIMIT || 60);

const body = JSON.stringify({
  s: SID,
  v: VID,
  t: Date.now() - 60_000,
  u: Date.now(),
  d: { o: 1000, p: 0, b: 0, e: 0, g: 0, dt: 0 },
  c: { o: 1, p: 0, b: 0, e: 0, g: 0, dt: 0 },
  a: { up: 0, dl: 0, sh: 0, cl: 0 },
  li: 0,
  dv: 'mobile',
});

const post = (headers = {}) =>
  fetch(`${BASE}/api/e`, {
    method: 'POST',
    headers: { 'content-type': 'text/plain;charset=UTF-8', ...headers },
    body,
  });

let pass = 0;
let total = 0;
const check = (n, ok, d = '') => {
  total++;
  if (ok) pass++;
  console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`);
};

console.log(`目标：${BASE}\n`);

{
  const r = await post({ origin: BASE });
  check('G1 同源 Origin 放行', r.status === 200, `status=${r.status}`);
}

{
  const r = await post({ origin: 'https://evil.example.com' });
  const j = await r.json().catch(() => ({}));
  check(
    'G2 跨站 Origin 被拒（403）',
    r.status === 403 && j.error === 'bad_origin',
    `status=${r.status} ${JSON.stringify(j)}`
  );
}

{
  const r = await post();
  check('G3 无 Origin 放行（脚本场景交给限流）', r.status === 200, `status=${r.status}`);
}

{
  const r = await post({ origin: 'https://pindou-tuyang.pages.dev' });
  check('G4 白名单站点放行', r.status === 200, `status=${r.status}`);
}

// 打到触发限流为止。阈值 60/分钟，前面已用掉 3 次，所以最多 70 次左右就会 429。
console.log('\n打限流（串行）…');
let first429 = 0;
const counts = { 200: 0, 429: 0, other: 0 };
const t0 = Date.now();
for (let i = 1; i <= 200; i++) {
  const r = await post({ origin: BASE });
  if (r.status === 200) counts[200]++;
  else if (r.status === 429) {
    counts[429]++;
    if (!first429) {
      first429 = i;
      console.log(
        `  第 ${i} 次开始被限流（耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s）` +
          ` · Retry-After=${r.headers.get('retry-after')}`
      );
    }
  } else counts.other++;
  if (first429 && i >= first429 + 10) break;
}
check(
  'G5 单 IP 限流生效（应出现 429）',
  first429 > 0,
  `第 ${first429 || '-'} 次触发 · 200=${counts[200]} 429=${counts[429]} 其他=${counts.other}`
);

console.log(`\n结果：${pass}/${total}`);
process.exit(pass === total ? 0 : 1);
