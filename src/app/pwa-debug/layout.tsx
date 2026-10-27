import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { abs } from '@/lib/seo';

/**
 * PWA / 浏览器兼容诊断页（K-04）。
 *
 * 这页会读 Service Worker 注册状态、缓存清单与平台 API 支持情况，是给我们自己排查用的，
 * 不该出现在任何搜索结果里 —— `ResourceGuard` 在出错时会把用户链到这里，所以不能删页，
 * 只能禁止收录。
 *
 * 这里**故意不走 pageSeo**：不给它 openGraph / twitter，免得一台诊断页被社交卡片
 * 抓去生成分享预览。只留 title、canonical 和 noindex。
 *
 * 注意 `follow: false`：这页上虽然链着 manifest / sw.js，但顺着它们爬没有任何意义。
 */
export const metadata: Metadata = {
  title: '浏览器兼容与缓存诊断',
  description: '检查本站在当前浏览器下的 Service Worker、缓存与平台 API 状态。',
  robots: { index: false, follow: false },
  alternates: { canonical: abs('/pwa-debug') },
};

export default function PwaDebugLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <>{children}</>;
}
