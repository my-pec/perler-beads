'use client';

/**
 * 账号面板：登录 / 注册 / 当前权益。
 *
 * 放在页面右上角，不干扰主流程。核心的出图与导出功能完全不依赖它，
 * 所以后端不可用时这里只是灰掉，不会阻断使用。
 */
import React, { useEffect, useRef, useState } from 'react';
import type { AccountState } from '../hooks/useAccount';
import { Plan } from '../lib/api';
import { useModalStack } from '../hooks/useModalStack';

const PLAN_LABEL: Record<Plan, string> = {
  free: '免费版',
  pro: '专业版',
  lifetime: '永久版',
};

const PLAN_STYLE: Record<Plan, string> = {
  free: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  pro: 'bg-gradient-to-r from-pink-500 to-rose-500 text-white',
  lifetime: 'bg-gradient-to-r from-amber-400 to-orange-500 text-white',
};

interface Props {
  /** 登录态由页面统一管理，避免这里再发一次 /me */
  account: AccountState;
  /** 展开状态也由页面控制：比如没登录时点「保存到云端」要把这里弹开 */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function AccountPanel({ account, open, onOpenChange }: Props) {
  useModalStack(open);
  const { user, loading, backendOnline, error, submitting, login, register, logout, clearError } =
    account;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const setOpen = onOpenChange;

  // 点击外部关闭
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok =
      mode === 'login'
        ? await login(email, password)
        : await register(email, password, displayName || undefined);
    if (ok) {
      setOpen(false);
      setPassword('');
    }
  };

  if (loading) {
    return <div className="h-9 w-24 animate-pulse rounded-full bg-gray-200 dark:bg-gray-700" />;
  }

  // 已登录：显示邮箱 + 权益徽章
  if (user) {
    return (
      <div className="relative" ref={panelRef}>
        <button
          onClick={() => setOpen(!open)}
          className="flex items-center gap-2 rounded-full border border-gray-200 bg-white/90 px-3 py-1.5 text-sm text-gray-700 shadow-sm transition hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800/90 dark:text-gray-200 dark:hover:bg-gray-700"
          aria-label="账号菜单"
        >
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_STYLE[user.plan]}`}
          >
            {PLAN_LABEL[user.plan]}
          </span>
          <span className="max-w-[10rem] truncate">{user.email}</span>
        </button>

        {open && (
          <div className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-800">
            <div className="border-b border-gray-100 px-4 py-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <p className="font-medium text-gray-700 dark:text-gray-200">{user.email}</p>
              <p className="mt-1">
                当前权益：{PLAN_LABEL[user.plan]} · 最多 {user.limits.maxProjects} 个云端图纸 ·
                单张 ≤{user.limits.maxBeads.toLocaleString()} 颗
              </p>
            </div>
            <button
              onClick={async () => {
                await logout();
                setOpen(false);
              }}
              className="w-full px-4 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700"
            >
              退出登录
            </button>
          </div>
        )}
      </div>
    );
  }

  // 未登录
  return (
    <div className="relative flex items-center gap-2" ref={panelRef}>
      {!backendOnline && (
        <span
          className="hidden text-xs text-gray-400 sm:inline dark:text-gray-500"
          title="云服务暂时连不上，图纸生成与导出不受影响"
        >
          云服务离线
        </span>
      )}
      <button
        onClick={() => {
          clearError();
          setOpen(!open);
        }}
        className="inline-flex min-h-[40px] items-center rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-4 text-sm font-medium text-white shadow-lg transition hover:shadow-xl hover:-translate-y-0.5"
      >
        登录 / 注册
      </button>

      {open && (
        <div className="absolute right-0 top-full z-[130] mt-2 max-h-[calc(100dvh-5rem)] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto overscroll-contain rounded-2xl border border-gray-200 bg-white p-5 shadow-2xl dark:border-gray-700 dark:bg-gray-800">
          <div className="mb-4 flex rounded-full bg-gray-100 p-1 dark:bg-gray-700">
            {(['login', 'register'] as const).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setMode(m);
                  clearError();
                }}
                className={`flex min-h-[40px] flex-1 items-center justify-center rounded-full text-sm transition ${
                  mode === m
                    ? 'bg-white font-medium text-gray-900 shadow dark:bg-gray-900 dark:text-gray-100'
                    : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                {m === 'login' ? '登录' : '注册'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-3">
            {mode === 'register' && (
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="昵称（选填）"
                className="min-h-[44px] w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="邮箱"
              className="min-h-[44px] w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密码（至少 8 位）"
              className="min-h-[44px] w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
            />

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 text-sm font-medium text-white transition disabled:opacity-60"
            >
              {submitting ? '处理中…' : mode === 'login' ? '登录' : '注册并登录'}
            </button>

            <p className="text-center text-xs text-gray-400 dark:text-gray-500">
              账号用于云端保存图纸与会员权益，图片本身始终只在本机处理
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
