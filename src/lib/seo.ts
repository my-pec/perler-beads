/**
 * SEO 元数据的唯一构造器（PRELAUNCH §2.5 SEO-01）。
 *
 * 为什么要有这个文件：业务页几乎全是 `'use client'`，客户端组件不能导出 metadata，
 * 所以每个路由的元数据都得写在路由级服务端 layout 里。若各写各的，
 * 「子路由写了 openGraph 就把根级的整个替换掉」这条语义（见下）会让某个页面
 * 静默丢掉分享图。集中到一个构造器后，要漏也一起漏，不会只漏一页。
 */
import type { Metadata } from 'next';
import { brand } from '@/config/brand';

/** 站点根地址，无尾斜杠。 */
export const SITE = brand.siteUrl.replace(/\/+$/, '');

/**
 * 路径 → 绝对 canonical。
 *
 * 首页**不带尾斜杠**（`https://host`），且 sitemap 与 canonical 必须完全一致 ——
 * 两处不一致的话，同一页会出现两个被提交的规范地址，权重被拆开。
 *
 * 这个形态不是设计选择，是被实测逼出来的：这里特意写成 `${SITE}/` 试过一次，
 * Next 输出 canonical 时仍会把根路径的尾斜杠规范化掉（`resolve-url.js` 对绝对串
 * 也是先解析再重排），结果 sitemap 是 `…/`、canonical 是 `…`，两边对不上。
 * 既然管不住输出端，就统一成不带斜杠这一种。
 *
 * 顺带一条同源经验：不要指望 metadataBase 去补相对地址 —— 能被 `new URL()`
 * 解析的绝对串它会原样处理，只有相对路径才走 metadataBase 拼接。
 */
export const abs = (path: string): string =>
  path === '/' ? SITE : SITE + path.replace(/\/+$/, '');

/** 全站默认分享图。写成数组是因为 OG 允许多张，且 twitter 卡片会复用同一份。 */
export const OG_IMAGES: NonNullable<Metadata['openGraph']>['images'] = [
  {
    url: brand.ogImage,
    width: brand.ogImageWidth,
    height: brand.ogImageHeight,
    alt: brand.ogImageAlt,
    type: brand.ogImageType,
  },
];

/**
 * 可收录页面白名单 —— sitemap 与 canonical 的唯一事实来源。
 *
 * 不进这张表的路由：`/admin`、`/admin/login`（后台）、`/pwa-debug`（诊断页）、
 * `/gallery/detail`（`?id=` 固定壳，无 id 时是空页）、404。
 */
export const SITEMAP_PAGES = [
  { path: '/', changeFrequency: 'weekly' as const, priority: 1 },
  { path: '/gallery', changeFrequency: 'daily' as const, priority: 0.8 },
  { path: '/privacy', changeFrequency: 'yearly' as const, priority: 0.4 },
];

type PageSeoInput = {
  /** 短标题。品牌后缀由根 layout 的 title.template 统一拼，别在这里写第二遍 */
  title: string;
  description: string;
  /** 本页在站点内的路径，用于 og:url */
  path: string;
  /**
   * canonical 指向别处。唯一使用者是 `/gallery/detail`：它是 noindex 的固定壳，
   * 而「被 noindex 的页面又自指 canonical」是互相矛盾的信号，
   * Google 会报「已提交但被 noindex 排除」。让它把权重交回 /gallery。
   */
  canonicalPath?: string;
  robots?: Metadata['robots'];
  keywords?: string[];
};

/**
 * 生成一页的完整元数据。
 *
 * ⚠️ 关键语义：Next 合并 metadata 是**按字段整体覆盖**，不是深合并
 * （`resolve-metadata.js` 的 mergeMetadata）。本页一旦出现 `openGraph`，
 * 就把根 layout 那份整个替换掉，**包括 images**。所以这里每次都给全 ——
 * 只写 `{ title }` 的 OG 会让这一页的分享图凭空消失，而 HTML 里看不出异常。
 */
export function pageSeo({
  title,
  description,
  path,
  canonicalPath,
  robots,
  keywords,
}: PageSeoInput): Metadata {
  const url = abs(canonicalPath ?? path);
  return {
    title,
    description,
    keywords: keywords ?? brand.keywords,
    robots: robots ?? { index: true, follow: true },
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title,
      description,
      siteName: `${brand.name} · ${brand.product}`,
      locale: brand.ogLocale,
      images: OG_IMAGES,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: OG_IMAGES,
    },
  };
}
