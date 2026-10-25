'use client';

/**
 * 管理后台：站点概览 + 社区作品治理。
 *
 * 能力：查看统计、搜索作品、公开/下架、隐藏/取消隐藏、删除、查看注册用户。
 * 没有 token 或 token 失效时一律回 /admin/login。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  adminDeleteProject,
  adminListProjects,
  adminListUsers,
  adminSession,
  adminSetHidden,
  adminSetVisibility,
  adminStats,
  clearAdminToken,
  getAdminToken,
  type AdminProject,
  type AdminStats,
} from '../../lib/api';

interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: number;
  projectCount: number;
}

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const toLogin = useCallback(() => {
    clearAdminToken();
    router.replace('/admin/login');
  }, [router]);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const [s, p, u] = await Promise.all([
        adminStats(),
        adminListProjects(q, 100, 0),
        adminListUsers(100),
      ]);
      setStats(s.stats);
      setProjects(p.items);
      setUsers(u.items);
    } catch (e) {
      const status = e instanceof Error && 'status' in e ? (e as { status: number }).status : 0;
      if (status === 401) {
        toLogin();
        return;
      }
      setError(e instanceof Error ? e.message : '数据加载失败');
    } finally {
      setLoading(false);
    }
  }, [toLogin]);

  useEffect(() => {
    if (!getAdminToken()) {
      toLogin();
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await adminSession();
        if (cancelled) return;
        setReady(true);
        await load('');
      } catch {
        if (!cancelled) toLogin();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runAction = async (id: string, action: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(id);
    setError(null);
    try {
      await action();
      await load(query);
    } catch (e) {
      const status = e instanceof Error && 'status' in e ? (e as { status: number }).status : 0;
      if (status === 401) {
        toLogin();
        return;
      }
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void load(query.trim());
  };

  if (!ready) {
    return <main className="flex min-h-screen items-center justify-center text-sm text-gray-500">正在校验管理会话…</main>;
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-4 dark:border-gray-800">
        <h1 className="text-lg font-semibold">管理员后台</h1>
        <Link href="/" className="text-xs text-gray-500 hover:underline dark:text-gray-400">
          返回首页
        </Link>
        <button
          onClick={() => {
            clearAdminToken();
            router.replace('/admin/login');
          }}
          className="ml-auto rounded-lg border border-gray-200 px-2.5 py-1 text-xs text-gray-600 hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300"
        >
          退出登录
        </button>
      </header>

      {stats && (
        <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: '注册用户', value: stats.users },
            { label: '云端图纸', value: stats.projects },
            { label: '画廊公开', value: stats.published },
            { label: '已隐藏', value: stats.hidden },
            { label: '近 7 天新增', value: stats.newThisWeek },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900"
            >
              <p className="text-xs text-gray-500 dark:text-gray-400">{card.label}</p>
              <p className="mt-1 text-xl font-semibold">{card.value}</p>
            </div>
          ))}
        </section>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}

      <section className="mt-6">
        <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索作品名 / 邮箱 / 分享码"
            className="w-full max-w-xs rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
          />
          <button
            type="submit"
            className="rounded-lg bg-gray-900 px-3 py-2 text-xs font-medium text-white dark:bg-gray-100 dark:text-gray-900"
          >
            搜索
          </button>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                void load('');
              }}
              className="rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300"
            >
              清除
            </button>
          )}
        </form>

        <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <tr>
                <th className="px-3 py-2 font-medium">作品</th>
                <th className="px-3 py-2 font-medium">作者</th>
                <th className="px-3 py-2 font-medium">分享码</th>
                <th className="px-3 py-2 font-medium">状态</th>
                <th className="px-3 py-2 font-medium">创建时间</th>
                <th className="px-3 py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    加载中…
                  </td>
                </tr>
              )}
              {!loading && projects.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    没有符合条件的作品
                  </td>
                </tr>
              )}
              {projects.map((p) => (
                <tr key={p.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                  <td className="px-3 py-2">
                    <p className="font-medium text-gray-800 dark:text-gray-100">{p.name}</p>
                    <p className="text-[11px] text-gray-400">
                      {p.gridSize || '—'} · {p.palette || '无色板'} · {p.beadCount} 颗
                    </p>
                  </td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{p.ownerEmail || '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-600 dark:text-gray-300">{p.shareCode || '—'}</td>
                  <td className="px-3 py-2">
                    <span className="mr-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">
                      {p.isPublic ? '公开' : '私密'}
                    </span>
                    {p.isHidden && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] text-red-600 dark:bg-red-950 dark:text-red-400">
                        已隐藏
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-gray-500">{formatTime(p.createdAt)}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        disabled={busyId === p.id}
                        onClick={() => runAction(p.id, () => adminSetVisibility(p.id, !p.isPublic))}
                        className="rounded-lg border border-gray-200 px-2 py-1 hover:border-pink-300 hover:text-pink-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"
                      >
                        {p.isPublic ? '下架' : '公开'}
                      </button>
                      <button
                        disabled={busyId === p.id}
                        onClick={() => runAction(p.id, () => adminSetHidden(p.id, !p.isHidden))}
                        className="rounded-lg border border-gray-200 px-2 py-1 hover:border-amber-300 hover:text-amber-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"
                      >
                        {p.isHidden ? '取消隐藏' : '隐藏'}
                      </button>
                      <button
                        disabled={busyId === p.id}
                        onClick={() =>
                          runAction(p.id, () => adminDeleteProject(p.id), `确定要删除「${p.name}」吗？此操作不可撤销。`)
                        }
                        className="rounded-lg border border-gray-200 px-2 py-1 text-red-600 hover:border-red-300 disabled:opacity-50 dark:border-gray-700 dark:text-red-400"
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">注册用户</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="border-b border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <tr>
                <th className="px-3 py-2 font-medium">邮箱</th>
                <th className="px-3 py-2 font-medium">昵称</th>
                <th className="px-3 py-2 font-medium">图纸数</th>
                <th className="px-3 py-2 font-medium">注册时间</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                    还没有注册用户
                  </td>
                </tr>
              )}
              {users.map((u) => (
                <tr key={u.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                  <td className="px-3 py-2 text-gray-700 dark:text-gray-200">{u.email}</td>
                  <td className="px-3 py-2 text-gray-500">{u.displayName || '—'}</td>
                  <td className="px-3 py-2 text-gray-500">{u.projectCount}</td>
                  <td className="px-3 py-2 text-gray-500">{formatTime(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
