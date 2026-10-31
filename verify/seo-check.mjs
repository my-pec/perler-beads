/**
 * SEO 技术基线复验（PRELAUNCH §2.5 SEO-05）。
 *
 *   node scripts/clean-out.cjs && npm run export
 *   node scripts/serve-static.cjs 5180 out            # 另开终端
 *   APP_BASE=http://127.0.0.1:5180 node verify/seo-check.mjs
 *   APP_BASE=https://pindou.showai.online node verify/seo-check.mjs
 *
 * 为什么不用 Chrome：SEO 的权威证据是**爬虫拿到的原始字节**，不是渲染后的像素。
 * 用 fetch + 正则 + JSON.parse 直接量 HTML，比开浏览器快一个数量级，也更接近
 * Googlebot/Baiduspider 实际看到的东西（后者大多不执行 JS）。
 *
 * 为什么必须能跑线上：部署自检走的是 127.0.0.1，**测不出域名写错** ——
 * canonical 或 og:image 里写成 pages.dev，本地全绿、线上卡片丢图，是这次最可能的漏网故障。
 *
 * 代理提示：Node 原生 fetch（undici）**不读** HTTP_PROXY / HTTPS_PROXY，
 * 所以删环境变量并不能绕开本机 clash-ninja。真正识别劫持的办法是下面的 Z1：
 * 直接看响应头里的 server 是不是 cloudflare。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import sharp from 'sharp';

const APP = (process.env.APP_BASE || 'http://127.0.0.1:5180').replace(/\/+$/, '');
const SITE_ORIGIN = 'https://pindou.showai.online';
const isLocal = /127\.0\.0\.1|localhost/.test(APP);
const ROOT = path.resolve(process.cwd());
const OUT = path.join(ROOT, 'out');
// 品牌名从配置里读，不写死在断言里：改名时这条检查不该跟着一起改，
// 写死旧名会让下次改名变成"检查脚本坏了"而不是"产品改名了"。
const BRAND = (fs.readFileSync(path.join(ROOT, 'src/config/brand.ts'), 'utf8').match(/name:\s*'([^']+)'/) || [, ''])[1];

const results = [];
const gates = [];
const check = (name, pass, detail, isGate = false) => {
  results.push({ name, pass, isGate });
  if (isGate && !pass) gates.push(name);
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  → ${detail}` : ''}`);
};

const cacheBust = (p) => `${APP}${p}${p.includes('?') ? '&' : '?'}_=${Date.now()}`;
const get = async (p, opts = {}) => {
  try {
    const r = await fetch(cacheBust(p), { redirect: 'manual', cache: 'no-store', ...opts });
    const body = opts.binary ? Buffer.from(await r.arrayBuffer()) : await r.text();
    return { ok: r.ok, status: r.status, headers: Object.fromEntries(r.headers.entries()), body };
  } catch (e) {
    return { ok: false, status: 0, headers: {}, body: '', err: e.message };
  }
};

const titleOf = (html) => (html.match(/<title>([^<]*)<\/title>/) || [, ''])[1];
const descOf = (html) => {
  const m = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i) ||
    html.match(/<meta\s+content="([^"]*)"\s+name="description"/i);
  return m ? m[1] : '';
};
const ogOf = (html, key) => {
  const m = html.match(new RegExp(`<meta\\s+property="og:${key}"\\s+content="([^"]*)"`, 'i'));
  return m ? m[1] : '';
};
const canonicalOf = (html) => {
  const m = html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/i);
  return m ? m[1] : '';
};
const ldJsonOf = (html) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
    .map((m) => m[1].replace(/\\u003c/g, '<'));

const cjkLen = (s) => [...s].length;

console.log(`目标：${APP}（${isLocal ? '本地静态产物' : '线上'}）\n`);

const pages = {};
for (const p of ['/', '/gallery', '/gallery/detail', '/privacy', '/pwa-debug', '/admin', '/admin/login']) {
  pages[p] = await get(p);
}

/* ───────────── 前置闸门：任一不过，后面的绿灯都不作数 ───────────── */

const homeHeaders = pages['/'].headers;
check(
  'Z1 被测目标是静态产物而非 dev 服务',
  isLocal ? fs.existsSync(path.join(OUT, 'index.html')) : (homeHeaders.server || '').includes('cloudflare'),
  isLocal ? `out/index.html ${fs.existsSync(path.join(OUT, 'index.html')) ? '在' : '不在'}` : `server: ${homeHeaders.server || '(无)'}`,
  true,
);
check(
  'Z2 抓到的是首页而不是 404 兜底页',
  pages['/'].status === 200 && pages['/'].body.includes('上传图片'),
  `HTTP=${pages['/'].status}，含「上传图片」=${pages['/'].body.includes('上传图片')}`,
  true,
);

const robots = await get('/robots.txt');
const robotLines = robots.body.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
check(
  'Z3 robots.txt 里确有生效指令（防「200 但不是我们的文件」）',
  /^User-agent:/i.test(robotLines.join('\n')) &&
    robotLines.some((l) => /^Sitemap:\s*https:\/\/pindou\.showai\.online\/sitemap\.xml$/i.test(l)) &&
    /^Disallow:/im.test(robotLines.join('\n')),
  `${robotLines.length} 行指令 / 响应共 ${robots.body.split(/\r?\n/).length} 行，HTTP=${robots.status}`,
  true,
);

const ogNames = fs.existsSync(OUT) ? fs.readdirSync(OUT).filter((n) => /^og-default\.(jpg|png)$/.test(n)) : [];
const ogName = ogNames[0] || 'og-default.jpg';
const ogRes = await get(`/${ogName}`);
check(
  'Z4 分享图真的是一张图（防静态服务把 404.html 当图片返回）',
  ogRes.status === 200 && /^image\//.test(ogRes.headers['content-type'] || ''),
  `HTTP=${ogRes.status} content-type=${ogRes.headers['content-type'] || '(无)'}`,
  true,
);

const sitemap = await get('/sitemap.xml');
check(
  'Z5 sitemap.xml 是 sitemap 而不是别的什么',
  sitemap.status === 200 && sitemap.body.trimStart().startsWith('<?xml') && sitemap.body.includes('<urlset'),
  `HTTP=${sitemap.status} 类型=${sitemap.headers['content-type'] || '(无)'}`,
  true,
);

const descs = ['/', '/gallery', '/privacy'].map((p) => descOf(pages[p].body));
check(
  'Z6 三页 description 互不相同（防根级兜底在偷偷生效）',
  descs.every(Boolean) && new Set(descs).size === 3,
  descs.map((d) => `${cjkLen(d)}字`).join(' / '),
  true,
);
const titles = ['/', '/gallery', '/privacy', '/pwa-debug', '/admin'].map((p) => titleOf(pages[p].body));
check(
  'Z7 标题没有把品牌名拼两次、也没有未替换的 %s',
  titles.every((t) => t && !t.includes('%s') && (t.match(new RegExp(BRAND, 'g')) || []).length === 1),
  titles.join(' ┃ '),
  true,
);
const headersProbe = await get('/_headers');
check(
  'Z8 同一服务器上 _headers 404 而 sitemap 200（自证环境语义正确）',
  headersProbe.status === 404 && sitemap.status === 200,
  `_headers=${headersProbe.status} sitemap=${sitemap.status}`,
  true,
);

/* ───────────── 功能断言 ───────────── */

const titleList = ['/', '/gallery', '/privacy'].map((p) => titleOf(pages[p].body));
check('各页标题互不相同且不超过 30 字', new Set(titleList).size === 3 && titleList.every((t) => cjkLen(t) <= 30), titleList.map((t) => `${cjkLen(t)}字`).join(' / '));
check('各页 description 长度在 40–120 字之间', descs.every((d) => cjkLen(d) >= 40 && cjkLen(d) <= 120), descs.map((d) => `${cjkLen(d)}字`).join(' / '));

const canonHome = canonicalOf(pages['/'].body);
const canonGallery = canonicalOf(pages['/gallery'].body);
const canonPrivacy = canonicalOf(pages['/privacy'].body);
check('canonical 全是本站绝对地址', [canonHome, canonGallery, canonPrivacy].every((c) => c.startsWith(SITE_ORIGIN)), `${canonHome} ┃ ${canonGallery} ┃ ${canonPrivacy}`);
// 根路径不带尾斜杠：Next 输出 canonical 时总会把 `…online/` 规范化成 `…online`，
// 所以只能是 sitemap 去对齐 canonical。这条断言就是钉死这个一致性 ——
// 两边差一个斜杠，同一页就有了两个规范地址，权重被拆成两半。
check(
  '首页 canonical 与 sitemap 第一条逐字相同',
  canonHome === SITE_ORIGIN && sitemap.body.includes(`<loc>${canonHome}</loc>`),
  `canonical=${canonHome} ┃ sitemap 首条含之=${sitemap.body.includes(`<loc>${canonHome}</loc>`)}`,
);
check(
  'noindex 的详情页把 canonical 交回 /gallery 而不是自指',
  canonicalOf(pages['/gallery/detail'].body || (await get('/gallery/detail')).body) === `${SITE_ORIGIN}/gallery`,
  '见 /gallery/detail',
);

const ogKeys = ['type', 'site_name', 'locale', 'title', 'description', 'url', 'image', 'image:width', 'image:height', 'image:alt', 'image:type'];
const missingOg = ogKeys.filter((k) => !ogOf(pages['/'].body, k));
check('首页 OG 十一个字段齐全', missingOg.length === 0, missingOg.length ? `缺 ${missingOg.join(', ')}` : '全在');
check('og:image 是绝对地址且指向实际存在的那张图', ogOf(pages['/'].body, 'image') === `${SITE_ORIGIN}/${ogName}`, ogOf(pages['/'].body, 'image'));
const twCard = (pages['/'].body.match(/<meta\s+name="twitter:card"\s+content="([^"]*)"/i) || [, ''])[1];
const twImg = (pages['/'].body.match(/<meta\s+name="twitter:image"\s+content="([^"]*)"/i) || [, ''])[1];
check('twitter 卡片存在且从 openGraph 继承到了图', twCard === 'summary_large_image' && Boolean(twImg), `card=${twCard || '(无)'} image=${twImg ? '有' : '(无)'}`);

const ogBuf = await fetch(cacheBust(`/${ogName}`)).then((r) => r.arrayBuffer()).then((b) => Buffer.from(b));
const ogMeta = await sharp(ogBuf).metadata();
check('分享图尺寸是 1200×630', ogMeta.width === 1200 && ogMeta.height === 630, `${ogMeta.width}×${ogMeta.height} format=${ogMeta.format}`);
check('分享图 ≤100KB（微信抓大图易丢）', ogBuf.length <= 100 * 1024, `${(ogBuf.length / 1024).toFixed(1)} KB`);
const localOg = path.join(OUT, ogName);
if (!isLocal && fs.existsSync(localOg)) {
  const h = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12);
  check('线上分享图与本地产物字节一致（防 CDN 还留着旧图）', h(ogBuf) === h(fs.readFileSync(localOg)), `线上 ${h(ogBuf)} / 本地 ${h(fs.readFileSync(localOg))}`);
}

const noindexPages = ['/pwa-debug', '/admin', '/admin/login'];
const badNoindex = noindexPages.filter((p) => !/content="noindex/i.test(pages[p].body));
check('诊断页与后台都带 noindex', badNoindex.length === 0, badNoindex.length ? `缺：${badNoindex.join(', ')}` : `${noindexPages.join(', ')} 全部命中`);
const notFound = await get('/404');
check(
  '404 页 noindex 或（退而求其次）根 layout 兜底未把它变成可收录页',
  /content="noindex/i.test(notFound.body) || notFound.status === 404,
  `HTTP=${notFound.status}，含 noindex=${/content="noindex/i.test(notFound.body)}`,
);

const disallows = robotLines.filter((l) => /^Disallow:/i.test(l)).map((l) => l.split(':')[1].trim());
check('robots 屏蔽了 /admin、/pwa-debug、/api/', ['/admin', '/pwa-debug', '/api/'].every((p) => disallows.includes(p)), disallows.join(' '));
check('robots 没有 Disallow /404（屏蔽会让 noindex 读不到）', !disallows.some((d) => d.startsWith('/404')), disallows.join(' ') || '(无 Disallow)');
check('robots 明文放行了 AI 爬虫', /GPTBot/i.test(robots.body) && /ClaudeBot/i.test(robots.body), '见 UA 段');
const gpt = await get('/', { headers: { 'user-agent': 'GPTBot/1.0' } });
check('伪装 GPTBot 抓首页不被拦', gpt.status === 200, `HTTP=${gpt.status}`);

const locs = [...sitemap.body.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check('sitemap 恰好 3 条且全是本站地址', locs.length === 3 && locs.every((u) => u.startsWith(SITE_ORIGIN)), locs.join(' '));
check('sitemap 不含后台/诊断/详情/404', !locs.some((u) => /admin|pwa-debug|gallery\/detail|404/.test(u)), locs.length + ' 条');
for (const u of locs) {
  const p = u.replace(SITE_ORIGIN, '') || '/';
  const r = isLocal ? pages[p] || (await get(p)) : await get(p);
  const back = canonicalOf(r.body);
  check(`sitemap 条目 ${p} 的 canonical 指回自己`, back === u, `canonical=${back || '(无)'}`);
}

const ld = ldJsonOf(pages['/'].body);
let ldOk = false;
let ldDetail = '没抓到 ld+json';
let graph = null;
if (ld.length) {
  try {
    graph = JSON.parse(ld[0]);
    const types = (graph['@graph'] || []).map((n) => n['@type']);
    const app = (graph['@graph'] || []).find((n) => n['@type'] === 'WebApplication');
    ldOk = types.includes('WebApplication') && app?.offers?.price === '0' && app?.inLanguage === 'zh-CN';
    ldDetail = `@graph=[${types.join(',')}] price=${app?.offers?.price}`;
  } catch (e) {
    ldDetail = `JSON.parse 失败：${e.message}`;
  }
}
check('JSON-LD 可解析且含 WebApplication（price 0 / zh-CN）', ldOk, ldDetail);
check('JSON-LD 里没有 Organization（爱心图标是上游作者的，B-09 未做）', !ldJsonOf(pages['/'].body).join('').includes('Organization'), '见 StructuredData.tsx 注释');
check('JSON-LD 不掺假评分、不声明站内搜索', !/aggregateRating|potentialAction|SearchAction/.test(ld.join('')), '干净');
if (graph) {
  const shot = (graph['@graph'] || []).find((n) => n['@type'] === 'WebApplication')?.screenshot?.url;
  const shotRes = shot ? await get(shot.replace(SITE_ORIGIN, '')) : { status: 0 };
  check('JSON-LD 的 screenshot 地址抓得回来', shotRes.status === 200, `${shot || '(无)'} → HTTP=${shotRes.status}`);
}

check('百度/神马的 applicable-device 在位', /name="applicable-device"/.test(pages['/'].body), '有');
const kept = [
  ['lang="zh-CN"', /<html[^>]*lang="zh-CN"/.test(pages['/'].body)],
  ['theme-color #ffffff', /name="theme-color" content="#ffffff"/.test(pages['/'].body)],
  ['color-scheme light', /name="color-scheme" content="light"/.test(pages['/'].body)],
  ['manifest', /rel="manifest"/.test(pages['/'].body)],
];
check('改写 metadata 没挤掉原有的四条 head', kept.every(([, v]) => v), kept.map(([k, v]) => `${k}=${v ? '在' : '丢'}`).join(' '));

// 文件名要去掉 .txt 才是 key —— Bing 校验的是「文件内容 == key」，不是文件名
const idxKeyFile = fs.existsSync(OUT) ? fs.readdirSync(OUT).find((n) => /^[0-9a-f]{32}\.txt$/.test(n)) : null;
if (idxKeyFile) {
  const idxKey = idxKeyFile.replace(/\.txt$/, '');
  const r = await get(`/${idxKeyFile}`);
  check('IndexNow 密钥文件公网可读且内容等于 key（Bing 靠它认站）', r.status === 200 && r.body.trim() === idxKey, `${idxKey.slice(0, 8)}… → HTTP=${r.status}，内容匹配=${r.body.trim() === idxKey}`);
}

/* ───────────── 仅本地：SW 预缓存联动 ───────────── */

if (isLocal) {
  const manifestPath = path.join(OUT, 'sw-precache.json');
  if (fs.existsSync(manifestPath)) {
    const list = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const leak = list.filter((u) => /robots\.txt|sitemap\.xml|og-default|\/[0-9a-f]{32}\.txt/.test(u));
    check('SEO 产物没被塞进 SW 预缓存', leak.length === 0, leak.length ? `漏进：${leak.join(', ')}` : `${list.length} 条里没有它们`);
    const chunkLeak = list.filter((u) => /chunks\/app\/(robots\.txt|sitemap\.xml)\//.test(u));
    check('元数据路由连带产出的空 chunk 也没进预缓存', chunkLeak.length === 0, chunkLeak.join(', ') || '干净');
    // 基线不写死成"永远 52"：那会随 Next 版本漂移变成误报。
    // 55 = SEO 改造前的 52 + 3。多出的三条是 gallery、gallery/detail、pwa-debug
    // 三个新增路由 layout 各自带出的 client chunk —— 服务端组件也会产 chunk，
    // 这点在动手前没料到。它们都是真实存在且 200 的文件，不是漏进预缓存的 SEO 产物。
    // 56 = 55 + 1。手机首页的 HomeLanding.module.css 单独产了一个 CSS chunk
    // （/_next/static/css/<hash>.css）；全局样式那份 1d31d5cf…css 哈希未变，
    // 说明多出来的确实只有 CSS 模块这一份，不是路由或依赖变化带来的。
    // 57 = 56 + 1，新增的是 public/donation-qr.png（赞赏码，放进 public 就会进预缓存）。
    const baseline = process.env.PRECACHE_BASELINE ? Number(process.env.PRECACHE_BASELINE) : 57;
    const diff = list.length - baseline;
    check(`预缓存条数与基线一致（基线 ${baseline}）`, diff === 0, diff === 0 ? `${list.length} 条` : `${list.length} 条，差 ${diff > 0 ? '+' : ''}${diff} —— 若属预期请更新 PRECACHE_BASELINE`);
    let bad = 0;
    for (const u of list) {
      const r = await get(u);
      if (r.status !== 200) bad++;
    }
    check('预缓存清单逐条 200（T-19：一条 404 就让整个 SW 装不上）', bad === 0, `${list.length} 条里 ${bad} 条非 200`);
  } else {
    check('预缓存清单存在', false, 'out/sw-precache.json 不存在，先跑 npm run export');
  }
}

/* robots / sitemap 只能有一个来源 */
try {
  const tracked = execSync('git ls-files', { encoding: 'utf8' }).split('\n');
  const src = tracked.filter((f) => /src\/app\/(robots|sitemap)\.ts$/.test(f));
  const pub = tracked.filter((f) => /^public\/(robots\.txt|sitemap\.xml)$/.test(f));
  check('robots/sitemap 在版本库里只有一个来源', !(src.length && pub.length), `元数据路由 ${src.length} 个 / public ${pub.length} 个`);
} catch {
  console.log('SKIP  robots/sitemap 来源检查（git 不可用）');
}

/* ───────────── 汇总 ───────────── */

const failed = results.filter((r) => !r.pass);
console.log(`\n==== ${results.length - failed.length}/${results.length} 通过 ====`);
if (gates.length) {
  console.log(`⚠ 前置闸门未过：${gates.join('、')}`);
  console.log('  下面的功能断言即使显示 PASS 也不可信 —— 先修闸门。');
}
if (failed.length) {
  console.log('未通过：');
  failed.forEach((f) => console.log(`  - ${f.name}`));
  process.exit(1);
}
console.log('全部通过。');
