import type { ReactNode } from 'react';
import { pageSeo } from '@/lib/seo';

/**
 * 画廊列表页的元数据。
 *
 * 为什么要单独开这个文件：`src/app/gallery/page.tsx` 是 `'use client'` 组件，
 * 客户端组件不能导出 metadata，只能借同一路由段的服务端 layout（admin 先例）。
 *
 * ⚠️ 这里必须 `return <>{children}</>`，不要学 admin/layout.tsx 那样套一层
 * `<div className="min-h-dvh …">` —— 那会改变 DOM 结构，把
 * `verify/alignment-acceptance.mjs` 的取景断言打成大面积假失败。
 */
export const metadata = pageSeo({
  title: '拼豆图纸画廊',
  description:
    '社区公开的拼豆成品与底稿。挑一张打开就能看到色号与用豆量，导入画布即可改颜色、改尺寸、重新导出。',
  path: '/gallery',
});

export default function GalleryLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <>{children}</>;
}
