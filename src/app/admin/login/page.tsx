'use client';

/**
 * 管理后台登录。
 *
 * 与普通账号不同：没有注册入口，只有一份共享密码（服务端环境变量 ADMIN_PASSWORD）。
 * 登录成功后拿到的管理 token 存在 localStorage，与用户登录态互不影响。
 */
import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { adminLogin, setAdminToken } from '../../../lib/api';

export default function AdminLoginPage() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await adminLogin(password);
      setAdminToken(res.token);
      router.replace('/admin');
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-gray-900"
      >
        <h1 className="text-lg font-semibold">管理员后台</h1>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">请输入管理员密码继续</p>

        <label className="mt-5 block text-sm font-medium text-gray-700 dark:text-gray-200" htmlFor="admin-password">
          密码
        </label>
        <input
          id="admin-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="mt-1 min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
          placeholder="管理员密码"
        />

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={busy || !password}
          className="mt-4 min-h-[44px] w-full rounded-lg bg-pink-500 px-3 text-sm font-medium text-white transition hover:bg-pink-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? '登录中…' : '登录'}
        </button>

        <div className="mt-4 text-center">
          <Link
            href="/"
            className="inline-flex min-h-[40px] items-center px-2 text-xs text-gray-500 hover:underline dark:text-gray-400"
          >
            返回首页
          </Link>
        </div>
      </form>
    </main>
  );
}
