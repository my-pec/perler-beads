import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: '管理员后台',
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-gray-50 text-gray-900 dark:bg-gray-950 dark:text-gray-100">{children}</div>;
}
