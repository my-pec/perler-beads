'use client';

/**
 * 账号面板：登录 / 注册 / 当前权益 / 改密码 / 注销。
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

/** 已登录时面板内部的三个视图 */
type View = 'menu' | 'password' | 'delete';

interface Props {
  /** 登录态由页面统一管理，避免这里再发一次 /me */
  account: AccountState;
  /** 展开状态也由页面控制：比如没登录时点「保存到云端」要把这里弹开 */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const INPUT_CLASS =
  'min-h-[44px] w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900';

const MENU_ITEM =
  'w-full px-4 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-gray-700';

export default function AccountPanel({ account, open, onOpenChange }: Props) {
  useModalStack(open);
  const {
    user,
    loading,
    backendOnline,
    error,
    submitting,
    login,
    register,
    logout,
    changePassword,
    deleteAccount,
    clearError,
  } = account;
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [view, setView] = useState<View>('menu');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  // 改密码 / 注销共用的密码字段
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const setOpen = onOpenChange;

  /**
   * 面板关闭时重置内部状态。
   *
   * 不重置的话有两个真实可见的毛病：
   *  1. 上次停在「注册」标签，退出登录后再打开还是注册，想登录得手动切一下；
   *  2. 密码框里的明文一直留着。
   * 邮箱故意保留 —— 同一个人重开面板不用重新输。
   */
  useEffect(() => {
    if (open) return;
    setMode('login');
    setView('menu');
    setPassword('');
    setCurrentPw('');
    setNewPw('');
    setConfirmPw('');
    setNotice(null);
    clearError();
  }, [open, clearError]);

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
  }, [open, setOpen]);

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

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      setNotice('两次输入的新密码不一致');
      return;
    }
    setNotice(null);
    const ok = await changePassword(currentPw, newPw);
    if (ok) {
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
      setNotice('密码已更新，下次登录请用新密码');
      setView('menu');
    }
  };

  const submitDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    const ok = await deleteAccount(currentPw);
    if (ok) {
      setCurrentPw('');
      setOpen(false);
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
          <div className="absolute right-0 top-full z-[130] mt-2 w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-800">
            {view === 'menu' && (
              <>
                <div className="border-b border-gray-100 px-4 py-3 text-xs text-gray-500 dark:border-gray-700 dark:text-gray-400">
                  <p className="font-medium text-gray-700 dark:text-gray-200">{user.email}</p>
                  <p className="mt-1">
                    当前权益：{PLAN_LABEL[user.plan]} · 最多 {user.limits.maxProjects} 个云端图纸 ·
                    单张 ≤{user.limits.maxBeads.toLocaleString()} 颗
                  </p>
                </div>

                {notice && (
                  <p className="border-b border-gray-100 px-4 py-2 text-xs text-green-600 dark:border-gray-700 dark:text-green-400">
                    {notice}
                  </p>
                )}

                <button
                  onClick={() => {
                    clearError();
                    setNotice(null);
                    setView('password');
                  }}
                  className={MENU_ITEM}
                >
                  修改密码
                </button>
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noreferrer"
                  className={`block ${MENU_ITEM}`}
                >
                  隐私政策
                </a>
                <button
                  onClick={async () => {
                    await logout();
                    setOpen(false);
                  }}
                  className={`${MENU_ITEM} border-t border-gray-100 dark:border-gray-700`}
                >
                  退出登录
                </button>
                <button
                  onClick={() => {
                    clearError();
                    setNotice(null);
                    setView('delete');
                  }}
                  className="w-full border-t border-gray-100 px-4 py-2.5 text-left text-sm text-red-600 transition hover:bg-red-50 dark:border-gray-700 dark:text-red-400 dark:hover:bg-red-950/30"
                >
                  注销账号
                </button>
              </>
            )}

            {view === 'password' && (
              <form onSubmit={submitPassword} className="space-y-3 p-4">
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    setNotice(null);
                    setView('menu');
                  }}
                  className="text-xs text-gray-400 transition hover:text-gray-600 dark:hover:text-gray-200"
                >
                  ← 返回
                </button>
                <p className="text-sm font-medium text-gray-800 dark:text-gray-100">修改密码</p>
                <input
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="当前密码"
                  className={INPUT_CLASS}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  placeholder="新密码（至少 8 位）"
                  className={INPUT_CLASS}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  placeholder="再输一次新密码"
                  className={INPUT_CLASS}
                />
                {(error || notice) && (
                  <p
                    className={`rounded-lg px-3 py-2 text-xs ${
                      error
                        ? 'bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'
                    }`}
                  >
                    {error || notice}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 text-sm font-medium text-white transition disabled:opacity-60"
                >
                  {submitting ? '处理中…' : '保存新密码'}
                </button>
              </form>
            )}

            {view === 'delete' && (
              <form onSubmit={submitDelete} className="space-y-3 p-4">
                <button
                  type="button"
                  onClick={() => {
                    clearError();
                    setNotice(null);
                    setView('menu');
                  }}
                  className="text-xs text-gray-400 transition hover:text-gray-600 dark:hover:text-gray-200"
                >
                  ← 返回
                </button>
                <p className="text-sm font-medium text-red-600 dark:text-red-400">注销账号</p>
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs leading-relaxed text-red-700 dark:bg-red-950/40 dark:text-red-300">
                  注销后不可恢复：云端保存的图纸、会员权益会一并删除，且无法找回。
                  本站出图与导出不需要账号，注销后仍可继续使用。
                </p>
                <input
                  type="password"
                  required
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  placeholder="输入当前密码以确认"
                  className={INPUT_CLASS}
                />
                {error && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-red-600 text-sm font-medium text-white transition hover:bg-red-700 disabled:opacity-60"
                >
                  {submitting ? '处理中…' : '确认注销账号'}
                </button>
                <p className="text-center text-[11px] text-gray-400 dark:text-gray-500">
                  想了解我们保存了哪些信息？
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noreferrer"
                    className="ml-1 underline decoration-dotted underline-offset-2 hover:text-pink-500"
                  >
                    隐私政策
                  </a>
                </p>
              </form>
            )}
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
                className={INPUT_CLASS}
              />
            )}
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="邮箱"
              className={INPUT_CLASS}
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="密码（至少 8 位）"
              className={INPUT_CLASS}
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

            <p className="text-center text-xs leading-relaxed text-gray-400 dark:text-gray-500">
              账号用于云端保存图纸与会员权益，图片本身始终只在本机处理。
              <br />
              <a
                href="/privacy"
                target="_blank"
                rel="noreferrer"
                className="text-gray-500 underline decoration-dotted underline-offset-2 transition hover:text-pink-500 dark:text-gray-400"
              >
                隐私政策
              </a>
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
