'use client';

/**
 * 分享到画廊：填写名称、选择公开/私密，发布后拿到 8 位分享码。
 *
 * 如果当前图纸已经存过云端（projectId 存在），就更新那一份再发布，
 * 避免每分享一次就多占一个云端额度。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ApiError, createProject, getProject, publishProject, updateProject } from '../lib/api';
import type { AccountState } from '../hooks/useAccount';
import type { SaveBundle } from '../lib/project';
import { brand } from '../config/brand';
import { useModalStack } from '../hooks/useModalStack';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  bundle: SaveBundle | null;
  defaultName: string;
  paletteName: string;
  account: AccountState;
  projectId: string | null;
  onNeedLogin: () => void;
  onPublished: (result: {
    projectId: string;
    shareCode: string;
    fullShareCode: string;
    isPublic: boolean;
    passwordRequired: boolean;
  }) => void;
}

interface PublishResult {
  projectId: string;
  shareCode: string;
  fullShareCode: string;
  isPublic: boolean;
  passwordRequired: boolean;
}

export default function ShareModal({
  isOpen,
  onClose,
  bundle,
  defaultName,
  paletteName,
  account,
  projectId,
  onNeedLogin,
  onPublished,
}: Props) {
  useModalStack(isOpen);
  const [name, setName] = useState(defaultName);
  const [isPublic, setIsPublic] = useState(true);
  const [lock, setLock] = useState(false);
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PublishResult | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setName(defaultName);
    setIsPublic(true);
    setLock(false);
    setContact('');
    setBusy(false);
    setError(null);
    setResult(null);
    setCopied(false);
  }, [isOpen, defaultName]);

  // 已发布过的作品再打开分享面板时，把之前填的联系方式带出来，
  // 否则用户一保存就把原来的清空了（输入框看着是空的）。拉取失败就留空，不打扰。
  useEffect(() => {
    if (!isOpen || !projectId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await getProject(projectId);
        if (!cancelled) setContact(res.project.contact ?? '');
      } catch {
        /* 拉不到就按空处理 */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, projectId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  const copy = useCallback(async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('复制失败，请手动选中分享码');
    }
  }, []);

  if (!isOpen) return null;

  const handlePublish = async () => {
    if (!account.user) {
      onNeedLogin();
      return;
    }
    if (!bundle) {
      setError('还没有生成图纸，先上传一张图片。');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: name.trim() || defaultName,
        gridSize: `${bundle.data.w}x${bundle.data.h}`,
        palette: paletteName,
        data: bundle.data,
        preview: bundle.preview,
      };

      let id = projectId;
      if (id) {
        await updateProject(id, payload);
      } else {
        const created = await createProject(payload);
        id = created.project.id;
      }

      // 输入框里是什么就存什么（空串＝清空）。私密作品不展示，但保留在库里，
      // 以后改回公开时不用重填。
      const published = await publishProject(id, isPublic, lock, contact.trim());
      const next = {
        projectId: id,
        shareCode: published.shareCode,
        fullShareCode: published.fullShareCode || published.shareCode,
        isPublic: published.isPublic,
        passwordRequired: !!published.passwordRequired,
      };
      setResult(next);
      onPublished(next);
    } catch (e) {
      if (e instanceof ApiError && e.isAuthError) {
        onNeedLogin();
        return;
      }
      setError(e instanceof ApiError ? e.message : '分享失败，请稍后再试');
    } finally {
      setBusy(false);
    }
  };

  const shareLink = result ? `${brand.siteUrl}/?code=${result.fullShareCode}` : '';

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">分享到画廊</h2>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            disabled={busy}
            className="grid h-9 w-9 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {!result ? (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {bundle ? `${bundle.data.w}×${bundle.data.h} · 发布后会生成一个 8 位分享码` : '还没有生成图纸'}
              </p>

              <label className="block text-sm text-gray-700 dark:text-gray-200">
                作品名称
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                  className="mt-1.5 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
                />
              </label>

              <div>
                <p className="mb-1.5 text-sm text-gray-700 dark:text-gray-200">分享模式</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPublic(true)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      isPublic
                        ? 'border-pink-400 bg-pink-50 text-pink-700 dark:border-pink-500/60 dark:bg-pink-950/30 dark:text-pink-300'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'
                    }`}
                  >
                    <span className="block font-medium">公开分享</span>
                    <span className="mt-0.5 block text-[11px] opacity-70">出现在社区画廊</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPublic(false)}
                    className={`rounded-lg border px-3 py-2 text-left text-xs transition ${
                      !isPublic
                        ? 'border-pink-400 bg-pink-50 text-pink-700 dark:border-pink-500/60 dark:bg-pink-950/30 dark:text-pink-300'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'
                    }`}
                  >
                    <span className="block font-medium">私密分享</span>
                    <span className="mt-0.5 block text-[11px] opacity-70">只有拿到码的人能导入</span>
                  </button>
                </div>

                {!isPublic && (
                  <label className="mt-2 flex items-center gap-2 text-xs text-gray-600 dark:text-gray-300">
                    <input
                      type="checkbox"
                      checked={lock}
                      onChange={(e) => setLock(e.target.checked)}
                      className="h-3.5 w-3.5 accent-pink-500"
                    />
                    需要密码才能导入（完整分享码 = 基础码 + 密码段）
                  </label>
                )}
              </div>

              {isPublic && (
                <label className="block text-sm text-gray-700 dark:text-gray-200">
                  联系方式（可选）
                  <input
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    maxLength={64}
                    placeholder="微信 / QQ / 邮箱，会显示在作品详情页"
                    className="mt-1.5 h-10 w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
                  />
                  <span className="mt-1 block text-[11px] text-gray-400 dark:text-gray-500">
                    只有公开作品会展示，方便别人找到你；留空则不显示。
                  </span>
                </label>
              )}

              <p className="rounded-lg bg-gray-50 px-3 py-2 text-[11px] leading-relaxed text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                任何人都能用分享码把作品导入到画布；公开作品也会出现在画廊列表里。
                私密作品可以选择再加一道密码，只有拿到完整分享码的人才能导入。
              </p>

              {error && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  className="rounded-lg px-4 py-2 text-sm text-gray-600 transition hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handlePublish}
                  disabled={busy || !bundle}
                  className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow transition hover:shadow-lg disabled:opacity-50"
                >
                  {busy ? '发布中…' : '分享'}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl bg-green-50 px-4 py-3 text-sm text-green-700 dark:bg-green-950/30 dark:text-green-300">
                已{result.isPublic ? '公开' : '私密'}分享
              </div>

              <div>
                <p className="mb-1.5 text-xs text-gray-500 dark:text-gray-400">
                  {result.passwordRequired ? '完整分享码（含密码）' : '分享码'}
                </p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg border border-gray-200 bg-gray-50 px-3 py-2.5 text-center text-base font-semibold tracking-[0.18em] text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100">
                    {result.passwordRequired ? result.fullShareCode : result.shareCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => copy(result.passwordRequired ? result.fullShareCode : result.shareCode)}
                    className="h-10 rounded-lg bg-gray-900 px-4 text-xs font-medium text-white transition hover:bg-gray-700 dark:bg-white dark:text-gray-900"
                  >
                    {copied ? '已复制' : '复制'}
                  </button>
                </div>
                {result.passwordRequired && (
                  <p className="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
                    基础码 {result.shareCode} 单独使用无法导入，密码段由服务端保管，别单独外传。
                  </p>
                )}
              </div>

              <div>
                <p className="mb-1.5 text-xs text-gray-500 dark:text-gray-400">分享链接</p>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareLink}
                    className="h-10 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                  />
                  <button
                    type="button"
                    onClick={() => copy(shareLink)}
                    className="h-10 rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                  >
                    复制
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <a
                  href="/gallery"
                  className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                >
                  去画廊看看
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow transition hover:shadow-lg"
                >
                  完成
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
