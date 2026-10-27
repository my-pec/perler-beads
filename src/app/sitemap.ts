/**
 * SEO-00 探测用最小 sitemap（闸门测试，不是最终版）。
 *
 * 与 robots.ts 同批验证：`output: "export"` 下 Next 的元数据路由到底会不会
 * 产出 out/robots.txt 与 out/sitemap.xml。结论出来后换成读 src/lib/seo.ts
 * 的 SITEMAP_PAGES 正式表（见 PRELAUNCH-PLAN §2.5 SEO-03）。
 */
import type { MetadataRoute } from 'next';

/** 同 robots.ts：`output: "export"` 下不加这行会直接构建失败。 */
export const dynamic = 'force-static';

export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: 'https://pindou.showai.online/probe-seo-20261028', lastModified: new Date('2026-10-28') }];
}
