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
import { brand } from '../../config/brand';

type Filter = 'all' | 'public' | 'private';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'public', label: '仅公开' },
  { key: 'private', label: '私密' },
];

export default function GalleryPage() {
  const [filter, setFilter] = useState<Filter>('all');
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needLogin, setNeedLogin] = useState(false);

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
    <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white px-4 py-5 text-gray-900 dark:from-gray-900 dark:to-gray-950 dark:text-gray-100 sm:px-6">
      <div className="mx-auto w-full max-w-6xl">
        <header className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-4 dark:border-gray-800">
          <Link href="/" className="flex items-center gap-2" aria-label={brand.name}>
            <span className="grid grid-cols-2 gap-[3px]">
              <span className="h-2 w-2 rounded-full bg-pink-400" />
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span className="h-2 w-2 rounded-full bg-sky-400" />
              <span className="h-2 w-2 rounded-full bg-violet-400" />
            </span>
            <span className="text-sm font-semibold">{brand.name}</span>
          </Link>
          <span className="text-xs text-gray-400 dark:text-gray-500">社区画廊</span>

          <nav className="ml-auto flex items-center gap-1 rounded-full bg-gray-100 p-0.5 dark:bg-gray-800">
            {FILTERS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setFilter(item.key)}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                  filter === item.key
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                    : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <Link
            href="/"
            className="rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
          >
            返回编辑器
          </Link>
        </header>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h1 className="text-xl font-semibold">社区画廊</h1>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              公开作品可以直接导入画布；私密作品只有拿到分享码的人能打开。
            </p>
          </div>
          <Link
            href="/?share=1"
            className="text-xs text-pink-600 hover:underline dark:text-pink-400"
          >
            用分享码导入
          </Link>
        </div>

        {needLogin ? (
          <div className="mt-10 rounded-2xl border border-dashed border-gray-200 py-16 text-center dark:border-gray-700">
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
              <div key={i} className="h-56 animate-pulse rounded-xl bg-gray-100 dark:bg-gray-800" />
            ))}
          </div>
        ) : error ? (
          <div className="mt-10 rounded-2xl border border-red-100 bg-red-50 py-12 text-center text-sm text-red-600 dark:border-red-900/40 dark:bg-red-950/20 dark:text-red-400">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-gray-200 py-16 text-center dark:border-gray-700">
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
                <article
                  key={item.id}
                  className="group overflow-hidden rounded-xl border border-gray-200 bg-white transition hover:-translate-y-0.5 hover:border-pink-200 hover:shadow-lg dark:border-gray-800 dark:bg-gray-900/60 dark:hover:border-pink-500/40"
                >
                  <div className="flex h-40 items-center justify-center bg-gray-50 p-2 dark:bg-gray-900">
                    <ProjectPreview preview={item.preview} className="h-full w-full object-contain" />
                  </div>
                  <div className="px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="truncate text-xs font-medium" title={item.name}>
                        {item.name}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] ${
                          item.isPublic
                            ? 'bg-green-50 text-green-600 dark:bg-green-950/30 dark:text-green-400'
                            : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                        }`}
                      >
                        {item.isPublic ? '公开' : '私密'}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
                      #{item.shareCode || item.id.slice(-6).toUpperCase()} ·{' '}
                      {item.gridSize ? item.gridSize.replace('x', '×') : '—'} · {item.colorCount} 色
                    </p>
                    <div className="mt-2 flex gap-1.5">
                      <Link
                        href={`/?code=${encodeURIComponent(item.shareCode || '')}`}
                        className="flex-1 rounded-md bg-gray-100 py-1.5 text-center text-[11px] text-gray-700 transition hover:bg-pink-500 hover:text-white dark:bg-gray-800 dark:text-gray-200"
                      >
                        导入到画布
                      </Link>
                    </div>
                  </div>
                </article>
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
