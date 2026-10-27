/**
 * IndexNow 提交（PRELAUNCH SEO-06）。
 *
 *   node scripts/indexnow-ping.cjs [--base=https://pindou.showai.online]
 *
 * 干什么：把本站 URL 直接推给 Bing / Yandex / Seznam 等支持 IndexNow 的引擎，
 * 不等它们自己的爬虫排期，通常几分钟内完成抓取。免费、不需要注册账号，
 * 成本就是一个密钥文件加一次 POST。
 *
 * 两个设计取舍：
 * 1. **URL 从线上 sitemap.xml 现读**，不在脚本里再抄一份。这样收录范围只有
 *    `src/lib/seo.ts` 的 SITEMAP_PAGES 一个事实来源，不会出现「改了路由忘了改推送清单」。
 * 2. 手动执行、不挂定时任务。全站只有三条 URL，改动频率是「周」级，
 *    没有任何自动化收益，反而多一个会悄悄失败的东西。
 *
 * 必须在部署**之后**跑：它读的是线上 sitemap，本地 out/ 的引擎不收。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

function findKey() {
  const f = fs.readdirSync(PUBLIC).find((n) => /^[0-9a-f]{32}\.txt$/.test(n));
  if (!f) throw new Error('public/ 下找不到 IndexNow 密钥文件（形如 <32位hex>.txt）');
  return { key: f.replace(/\.txt$/, ''), file: f };
}

async function main() {
  const baseArg = process.argv.find((a) => a.startsWith('--base='));
  const base = (baseArg ? baseArg.split('=')[1] : 'https://pindou.showai.online').replace(/\/+$/, '');
  const host = new URL(base).host;
  const { key, file } = findKey();

  const sitemapUrl = `${base}/sitemap.xml`;
  const res = await fetch(sitemapUrl, { cache: 'no-store' });
  if (!res.ok) {
    throw new Error(`读不到 ${sitemapUrl}（HTTP ${res.status}）。这个脚本要在部署之后跑。`);
  }
  const xml = await res.text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
  if (!urls.length) throw new Error(`${sitemapUrl} 里一条 <loc> 都没有，检查 src/app/sitemap.ts`);

  console.log(`host=${host}  key=${key.slice(0, 8)}…  待提交 ${urls.length} 条`);
  urls.forEach((u) => console.log(`  · ${u}`));

  const post = await fetch('https://api.indexnow.org/indexnow', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({
      host,
      key,
      // keyLocation 比默认的 https://host/<key>.txt 更明确，也顺带证明了文件可访问
      keyLocation: `${base}/${file}`,
      urlList: urls,
    }),
  });

  const text = await post.text();
  console.log(`\nIndexNow 响应：HTTP ${post.status} ${post.statusText}${text ? ` — ${text.slice(0, 200)}` : ''}`);
  // 200 = 全部有效并已入队；202 = 已接收但部分 URL 稍后校验。两者都算成功。
  if (![200, 202].includes(post.status)) {
    throw new Error(`提交失败（期望 200/202，实得 ${post.status}）。检查 ${base}/${file} 是否能公网访问。`);
  }
  console.log('✔ 已提交。Bing / Yandex 通常几分钟内开始抓取。');
}

main().catch((e) => {
  console.error(`✖ ${e.message}`);
  process.exit(1);
});
