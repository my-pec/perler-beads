'use client';

/**
 * 画廊作品详情页（/gallery/detail?id=xxx）。
 *
 * 为什么是查询参数而不是 /gallery/<id>：
 * 本站是纯静态导出（output: export），动态路由无法在构建时枚举 id，
 * 所以详情页用一个固定文件 + ?id= 承载，链接依然可以直接分享出去。
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import ProjectPreview from '../../../components/ProjectPreview';
import { ApiError, getGalleryWork, type GalleryWork } from '../../../lib/api';
import { startUsageTracking, usageEnter } from '../../../lib/usageTracker';
import { brand } from '../../../config/brand';

function workNumber(id: string): string {
  // 项目 id 形如 prj_xxx，取后 6 位当编号（展示用）
  const tail = (id.split('_').pop() || id).replace(/[^0-9a-zA-Z]/g, '');
  return tail.slice(-6).toUpperCase();
}

export default function GalleryDetailPage() {
  const [work, setWork] = useState<GalleryWork | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // 匿名使用统计：详情页单独算一个模块 —— 「图纸分享出去有没有人真点开看」
  // 这个问题只能靠这里的停留时长回答，画廊列表的时长会把它淹没。
  useEffect(() => {
    startUsageTracking();
    usageEnter('detail');
  }, []);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('id') || '';
    if (!id) {
      setError('缺少作品 id');
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await getGalleryWork(id);
        if (!cancelled) setWork(res.work);
      } catch (e) {
        if (!cancelled) setError(e instanceof ApiError ? e.message : '作品加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const copyCode = async () => {
    if (!work?.shareCode) return;
    try {
      await navigator.clipboard.writeText(work.shareCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('复制失败，请手动选中分享码');
    }
  };

  return (
    <div
      className="min-h-dvh bg-gradient-to-b from-gray-50 to-white px-4 py-5 text-gray-900 dark:from-gray-900 dark:to-gray-950 dark:text-gray-100 sm:px-6"
      style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
    >
      <div className="mx-auto w-full max-w-4xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-3 dark:border-gray-800 sm:gap-3 sm:pb-4">
          <Link
            href="/"
            className="relative flex items-center gap-2 after:absolute after:-inset-x-2 after:-inset-y-3 after:content-['']"
            aria-label={brand.name}
          >
            <span className="grid grid-cols-2 gap-[3px]">
              <span className="h-2 w-2 rounded-full bg-pink-400" />
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              <span className="h-2 w-2 rounded-full bg-violet-400" />
            </span>
            <span className="text-sm font-semibold">{brand.name}</span>
          </Link>
          <span className="text-xs text-gray-400 dark:text-gray-500">社区画廊</span>

          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/gallery"
              className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 px-3 text-xs font-medium text-gray-600 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300"
            >
              返回画廊
            </Link>
            {/* 移动端主操作是下方「导入到画布」，这里不再挤第二个返回按钮 */}
            <Link
              href="/"
              className="hidden rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-gray-700 sm:inline-flex dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
            >
              返回编辑器
            </Link>
          </div>
        </header>

        {loading ? (
          <div className="mt-6 h-72 animate-pulse rounded-2xl bg-gray-100 dark:bg-gray-800" />
        ) : error ? (
          <div className="mt-10 rounded-2xl border border-red-100 bg-red-50 py-12 text-center text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
            {error}
            <div className="mt-4">
              <Link href="/gallery" className="text-xs underline">
                回到画廊
              </Link>
            </div>
          </div>
        ) : work ? (
          <>
            <div className="mt-4 grid gap-4 sm:mt-6 sm:grid-cols-[1fr_260px] sm:gap-5">
              <div className="flex min-h-[220px] items-center justify-center rounded-2xl border border-gray-200 bg-white p-3 shadow-sm sm:min-h-[320px] sm:p-4 dark:border-gray-800 dark:bg-gray-900">
                <ProjectPreview preview={work.preview} className="h-full w-full object-contain" />
              </div>

              <div className="space-y-3">
                <div>
                  <h1 className="text-lg font-semibold">{work.name}</h1>
                  <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                    #{workNumber(work.id)} ·{' '}
                    {work.gridSize ? work.gridSize.replace('x', '×') : '—'} · {work.colorCount} 色
                  </p>
                  {work.author && (
                    <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">作者：{work.author}</p>
                  )}
                  {work.contact && (
                    <p className="mt-1 break-words text-xs text-gray-500 dark:text-gray-400">
                      联系方式：<span className="select-all text-gray-700 dark:text-gray-200">{work.contact}</span>
                    </p>
                  )}
                </div>

                {/* 主操作紧跟作品信息，移动端不用先划过分享码才看到 */}
                <Link
                  href={work.shareCode ? `/?code=${encodeURIComponent(work.shareCode)}` : '/'}
                  className="block w-full rounded-xl bg-gradient-to-r from-pink-500 to-rose-500 px-4 py-3 text-center text-sm font-medium text-white shadow transition hover:shadow-lg"
                >
                  导入到画布
                </Link>

                {work.shareCode && (
                  <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                    <p className="text-xs text-gray-500 dark:text-gray-400">分享码</p>
                    <div className="mt-1.5 flex items-center gap-2">
                      <code className="flex-1 rounded-lg bg-gray-50 px-2.5 py-2 text-center text-sm font-semibold tracking-[0.2em] dark:bg-gray-800">
                        {work.shareCode}
                      </code>
                      <button
                        type="button"
                        onClick={copyCode}
                        className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-900 px-3 text-xs font-medium text-white transition hover:bg-gray-700 dark:bg-white dark:text-gray-900"
                      >
                        {copied ? '已复制' : '复制'}
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                  导入后这张图纸会直接进到画布，可以继续改颜色、换图层、导出施工图。
                </p>
              </div>
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
