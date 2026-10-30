'use client';

/**
 * 社区画廊：公开作品 + 自己的私密分享。
 *
 * 列表只拉缩略图；点「导入到画布」会带着分享码回到编辑器，
 * 由编辑器按码取完整网格，避免列表接口一次传几十张全量图纸。
 */
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import ProjectPreview from '../../components/ProjectPreview';
import { ApiError, listGallery, type GalleryItem } from '../../lib/api';
import { startUsageTracking, usageEnter } from '../../lib/usageTracker';
import { brand } from '../../config/brand';

type Filter = 'all' | 'public' | 'private';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'public', label: '仅公开' },
  { key: 'private', label: '私密' },
];

/** 作品编号：项目 id 形如 prj_xxx，取后 6 位当展示编号 */
function workNumber(id: string): string {
  const tail = (id.split('_').pop() || id).replace(/[^0-9a-zA-Z]/g, '');
  return tail.slice(-6).toUpperCase();
}

export default function GalleryPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);

  // 匿名使用统计：画廊是独立路由，工作台的 displayMode 覆盖不到这里。
  // 会话会从上一个页面接续过来（见 usageTracker 的 sessionStorage），
  // 所以「首页 → 画廊」算同一个会话，不会把会话数拆成两笔。
  useEffect(() => {
    startUsageTracking();
    usageEnter('gallery');
  }, []);

  const load = useCallback(
    async (nextFilter: Filter, nextCursor: number | null, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      setNeedLogin(false);
      try {
        const page = await listGallery(nextFilter, nextCursor);
        setItems((prev) => (append ? [...prev, ...page.items] : page.items));
        setCursor(page.nextCursor);
        setHasMore(page.hasMore);
      } catch (e) {
        if (e instanceof ApiError && e.isAuthError) {
          setNeedLogin(true);
          setItems([]);
          setHasMore(false);
          setCursor(null);
        } else {
          setError(e instanceof ApiError ? e.message : '画廊加载失败，请稍后再试');
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    []
  );

  useEffect(() => {
    void load(filter, null, false);
  }, [filter, load]);

  const loadMore = () => {
    if (!hasMore || loadingMore || !cursor) return;
    void load(filter, cursor, true);
  };

  return (
    <div
      className="min-h-dvh bg-gradient-to-b from-gray-50 to-white px-4 py-5 text-gray-900 dark:from-gray-900 dark:to-gray-950 dark:text-gray-100 sm:px-6"
      style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
    >
      <div className="mx-auto w-full max-w-6xl">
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

          {/* 移动端把「用分享码导入」提到顶栏右侧，省掉正文里单独一行 */}
          <Link
            href="/?share=1"
            className="ml-auto inline-flex min-h-[40px] items-center text-xs text-pink-600 hover:underline sm:ml-0 dark:text-pink-400"
          >
            用分享码导入
          </Link>

          {/* 筛选：移动端独占一行、三个按钮均分（触控目标更大）；桌面回到右上角 pill */}
          <nav className="order-last flex w-full items-center gap-1 rounded-full bg-gray-100 p-1 dark:bg-gray-800 sm:order-none sm:ml-auto sm:w-auto sm:p-0.5">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`flex min-h-[40px] flex-1 items-center justify-center rounded-full px-3 text-xs font-medium transition sm:min-h-0 sm:flex-none sm:py-1.5 ${
                  filter === item.key
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                    : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* 移动端 logo 本身就是回首页入口，这个按钮只留给桌面 */}
          <Link
            href="/"
            className="hidden rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-gray-700 sm:inline-flex dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
          >
            返回编辑器
          </Link>
        </header>

        <div className="mt-3 sm:mt-4">
          <h1 className="sr-only">社区画廊</h1>
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            公开作品可以直接导入画布；私密作品只有拿到分享码的人能打开。
          </p>
        </div>

        {needLogin ? (
          <div className="mt-8 rounded-2xl border border-dashed border-gray-200 py-12 text-center dark:border-gray-700 sm:mt-10 sm:py-16">
            <p className="text-sm text-gray-600 dark:text-gray-300">登录后才能查看自己的私密分享</p>
            <Link
              href="/?account=1"
              className="mt-4 inline-flex rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow"
            >
              去登录
            </Link>
          </div>
        ) : loading ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-44 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800 sm:h-56" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-10 rounded-2xl border border-red-100 bg-red-50 py-12 text-center text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-gray-200 py-12 text-center dark:border-gray-700 sm:mt-10 sm:py-16">
            <p className="text-sm text-gray-600 dark:text-gray-300">
              {filter === 'private' ? '还没有私密分享的作品' : '画廊还是空的，来做第一个分享的人'}
            </p>
            <Link
              href="/"
              className="mt-4 inline-flex rounded-full border border-gray-200 px-5 py-2 text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
            >
              去创作
            </Link>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {items.map((item) => (
                <Link
                  key={item.id}
                  href={`/gallery/detail?id=${encodeURIComponent(item.id)}`}
                  className="group block overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:border-pink-200 hover:shadow-lg dark:border-gray-800 dark:bg-gray-900/60 dark:hover:border-pink-500/40"
                >
                  <div className="flex h-32 items-center justify-center bg-gray-50 p-2 dark:bg-gray-900 sm:h-40">
                    <ProjectPreview preview={item.preview} className="h-full w-full object-contain" />
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-xs font-medium" title={item.name}>
                        {item.name}
                      </p>
                      {!item.isPublic && (
                        <span className="shrink-0 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500 dark:bg-gray-800 dark:text-gray-400">
                          私密
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                      #{workNumber(item.id)} ·{' '}
                      {item.gridSize ? item.gridSize.replace('x', '×') : '—'} · {item.colorCount} 色
                    </p>
                  </div>
                </Link>
              ))}
            </div>

            {hasMore && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loadingMore}
                  className="rounded-full border border-gray-200 bg-white px-6 py-2 text-sm text-gray-600 transition hover:border-pink-300 hover:text-pink-600 disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300"
                >
                  {loadingMore ? '加载中…' : '加载更多'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
