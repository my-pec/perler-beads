'use client';

/**
 * 反馈弹窗（游客也能提交，不需要登录）。
 *
 * 产品定位：**一对一给管理员反馈**，不是公开留言墙。
 * 所以界面上必须把两件事讲清楚：
 *  1. 只有管理员能看到你的反馈，不会公开；
 *  2. 邮箱是选填的，但**不填就没办法回复你** —— 这是用户最容易踩的坑，
 *     提交完成后会再提醒一次。
 *
 * 防滥用：蜜罐字段（正常用户看不见）+ 后端按 IP 限流。
 */
import React, { useEffect, useRef, useState } from 'react';
import { ApiError, FeedbackCategory, submitFeedback } from '../lib/api';
import { useModalStack } from '../hooks/useModalStack';
import { useEscapeToClose } from '../hooks/useEscapeToClose';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

const CATEGORIES: Array<{ value: FeedbackCategory; label: string; hint: string }> = [
  { value: 'bug', label: '遇到问题', hint: '功能出错、页面打不开' },
  { value: 'feature', label: '功能建议', hint: '希望增加或改进什么' },
  { value: 'data', label: '图纸 / 色号', hint: '颜色不准、导出不对' },
  { value: 'other', label: '其他', hint: '随便说点什么' },
];

const MIN_CONTENT = 5;
const MAX_CONTENT = 2000;

export default function FeedbackModal({ isOpen, onClose }: Props) {
  useModalStack(isOpen);
  useEscapeToClose(isOpen, onClose);

  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [content, setContent] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState(''); // 蜜罐，永远留空
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<'withEmail' | 'noEmail' | null>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);

  // 关闭时清空，避免下次打开还留着上一条草稿
  useEffect(() => {
    if (isOpen) {
      setDone(null);
      setError(null);
      const t = setTimeout(() => contentRef.current?.focus(), 200);
      return () => clearTimeout(t);
    }
    setContent('');
    setEmail('');
    setCategory('bug');
    setDone(null);
    setError(null);
  }, [isOpen]);

  if (!isOpen) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = content.trim();
    if (text.length < MIN_CONTENT) {
      setError(`再多写几个字吧（至少 ${MIN_CONTENT} 个）`);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await submitFeedback({
        content: text,
        email: email.trim() || undefined,
        category,
        pageUrl: typeof window === 'undefined' ? undefined : window.location.href,
        website,
      });
      setDone(email.trim() ? 'withEmail' : 'noEmail');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '提交失败，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[140] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="反馈与建议"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-md sm:rounded-2xl sm:pb-5 dark:bg-gray-900"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 sm:hidden dark:bg-gray-700" />

        {done ? (
          // 提交完成
          <div className="py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 dark:bg-green-950/50">
              <svg className="h-6 w-6 text-green-600 dark:text-green-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 6L9 17l-5-5" />
              </svg>
            </div>
            <h2 className="mt-3 text-base font-semibold text-gray-900 dark:text-gray-100">已收到你的反馈</h2>
            <p className="mx-auto mt-2 max-w-xs text-xs leading-relaxed text-gray-500 dark:text-gray-400">
              {done === 'withEmail'
                ? '只有管理员能看到这条反馈，不会公开。如果需要回复，我们会发到你留的邮箱。'
                : '只有管理员能看到这条反馈，不会公开。因为你没有留邮箱，所以我们没法回复你——但每条都会看。'}
            </p>
            <button
              onClick={onClose}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-gray-900 text-sm font-medium text-white dark:bg-gray-100 dark:text-gray-900"
            >
              知道了
            </button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-3.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">反馈与建议</h2>
                <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                  直接跟管理员说，<span className="font-medium text-gray-700 dark:text-gray-200">不需要登录</span>。
                  内容只有管理员能看到，不会公开。
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="-mr-1 -mt-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gray-400 transition hover:bg-gray-100 dark:hover:bg-gray-800"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* 分类 */}
            <div>
              <p className="mb-1.5 text-xs font-medium text-gray-700 dark:text-gray-300">是哪一类</p>
              <div className="grid grid-cols-2 gap-1.5">
                {CATEGORIES.map((c) => {
                  const active = category === c.value;
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setCategory(c.value)}
                      className={`rounded-lg border px-2.5 py-2 text-left transition ${
                        active
                          ? 'border-pink-400 bg-pink-50 dark:border-pink-500/60 dark:bg-pink-950/30'
                          : 'border-gray-200 hover:border-gray-300 dark:border-gray-700'
                      }`}
                    >
                      <span
                        className={`block text-xs font-medium ${
                          active ? 'text-pink-700 dark:text-pink-300' : 'text-gray-700 dark:text-gray-200'
                        }`}
                      >
                        {c.label}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-tight text-gray-400 dark:text-gray-500">
                        {c.hint}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 内容 */}
            <div>
              <div className="mb-1.5 flex items-baseline justify-between">
                <label htmlFor="fb-content" className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  具体说说
                </label>
                <span className="text-[10px] text-gray-400">{content.length}/{MAX_CONTENT}</span>
              </div>
              <textarea
                id="fb-content"
                ref={contentRef}
                value={content}
                onChange={(e) => setContent(e.target.value.slice(0, MAX_CONTENT))}
                rows={4}
                placeholder="遇到什么问题？在哪个页面？越具体越好，方便我定位。"
                className="w-full resize-none rounded-lg border border-gray-200 px-3 py-2.5 text-sm leading-relaxed outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
              />
            </div>

            {/* 联系方式 */}
            <div>
              <label htmlFor="fb-email" className="mb-1.5 block text-xs font-medium text-gray-700 dark:text-gray-300">
                留个邮箱 <span className="font-normal text-gray-400">（选填，填了才能回复你）</span>
              </label>
              <input
                id="fb-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="min-h-[44px] w-full rounded-lg border border-gray-200 px-3 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
              />
            </div>

            {/* 蜜罐：用 CSS 藏起来，不用 display:none —— 部分脚本会跳过 display:none 的字段 */}
            <div aria-hidden="true" className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
              <label htmlFor="fb-website">Website</label>
              <input
                id="fb-website"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
              />
            </div>

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || content.trim().length < MIN_CONTENT}
              className="flex min-h-[46px] w-full items-center justify-center rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 text-sm font-medium text-white transition disabled:opacity-50"
            >
              {submitting ? '发送中…' : '发送给管理员'}
            </button>

            <p className="text-center text-[10px] leading-relaxed text-gray-400 dark:text-gray-500">
              提交即表示同意我们保存这条内容用于处理你的反馈（仅管理员可见）
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
