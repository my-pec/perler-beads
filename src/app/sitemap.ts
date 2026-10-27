/**
 * sitemap.xml（PRELAUNCH SEO-03）。
 *
 * 只收录 src/lib/seo.ts 里 SITEMAP_PAGES 那张表白名单的三条：
 * `/`、`/gallery`、`/privacy`。
 *
 * 刻意排除的：`/admin`、`/admin/login`（后台）、`/pwa-debug`（诊断页）、
 * `/gallery/detail`（`?id=` 固定壳，无参数时是空页）、404。
 * 把它们写进 sitemap 等于主动邀请爬虫去撞 noindex，两边信号互相矛盾。
 *
 * lastModified 全站共用 brand.seoUpdatedAt 而不是 `new Date()`：后者每次构建都会变，
 * 会让爬虫以为全站都更新了，白白消耗抓取配额。
 */
import type { MetadataRoute } from 'next';
import { SITEMAP_PAGES, abs } from '@/lib/seo';
import { brand } from '@/config/brand';

/** 同 robots.ts：`output: "export"` 下不加这行会直接构建失败。 */
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date(brand.seoUpdatedAt);
  return SITEMAP_PAGES.map((page) => ({
    url: abs(page.path),
    lastModified,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}
