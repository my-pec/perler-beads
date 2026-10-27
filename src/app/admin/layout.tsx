import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '管理员后台',
  // 补一句 description：不补的话这页会继承根 layout 那句「上传照片一键生成拼豆图纸…」，
  // 对后台来说是完全错的介绍；虽然已经 noindex，浏览器历史和分享出去的还是它。
  description: '管理员登录与后台，非公开页面。',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">{children}</div>;
}
