'use client';

/**
 * 浏览器兼容与缓存诊断页。
 *
 * 用途：页面出现「白屏但没报错」时（多半是 Service Worker 缓存了坏文件），
 * 让用户能自己看清楚当前环境缺什么，并一键清掉旧缓存重新加载。
 * 诊断页本身不依赖任何接口，断网也能用。
 */
import { useCallback, useEffect, useState } from 'react';

/** 关键 CSS 能力：缺任何一项都会让界面明显跑偏 */
const CSS_FEATURES: { label: string; query: string }[] = [
  { label: '自定义属性 var()', query: '(color: var(--x, #fff))' },
  { label: 'Flex 布局', query: 'display: flex' },
  { label: 'Grid 布局', query: 'display: grid' },
  { label: 'backdrop-filter 毛玻璃', query: '(backdrop-filter: blur(2px))' },
  { label: 'aspect-ratio', query: '(aspect-ratio: 1 / 1)' },
  { label: 'position: sticky', query: '(position: sticky)' },
  { label: 'clamp() 流体尺寸', query: '(width: clamp(1px, 2vw, 3px))' },
  { label: ':has() 选择器', query: 'selector(:has(*))' },
  { label: 'CSS 嵌套', query: 'selector(&)' },
  { label: 'color-mix()', query: '(color: color-mix(in srgb, red, blue))' },
  { label: 'oklch() 颜色', query: '(color: oklch(0.5 0.1 20))' },
  { label: 'text-wrap: balance', query: '(text-wrap: balance)' },
];

interface DiagState {
  swSupported: boolean;
  swControlled: boolean;
  cacheCount: number;
  cacheEntries: number;
  cssCount: number;
  jsCount: number;
  cssMissing: string[];
  jsMissing: string[];
  cssSupport: Record<string, boolean>;
  https: boolean;
  standalone: boolean;
  userAgent: string;
}

const EMPTY: DiagState = {
  swSupported: false,
  swControlled: false,
  cacheCount: 0,
  cacheEntries: 0,
  cssCount: 0,
  jsCount: 0,
  cssMissing: [],
  jsMissing: [],
  cssSupport: {},
  https: false,
  standalone: false,
  userAgent: '',
};

export default function PWADebug() {
  const [state, setState] = useState<DiagState>(EMPTY);
  const [checking, setChecking] = useState(true);
  const [cleaning, setCleaning] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // 诊断 JSON 里的 checkedAt 是 new Date()：服务端渲染一次、客户端再算一次，
  // 两串时间戳必然不同 → 整页触发 Hydration failed。挂载后再渲染这一段。
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const collect = useCallback(async () => {
    setChecking(true);
    setMessage(null);

    const next: DiagState = { ...EMPTY, userAgent: navigator.userAgent };

    // CSS 能力检测
    const support: Record<string, boolean> = {};
    for (const feature of CSS_FEATURES) {
      try {
        support[feature.label] =
          typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
            ? CSS.supports(feature.query)
            : false;
      } catch {
        support[feature.label] = false;
      }
    }
    next.cssSupport = support;

    // Service Worker
    if ('serviceWorker' in navigator) {
      next.swSupported = true;
      try {
        const regs = await navigator.serviceWorker.getRegistrations();
        next.swControlled = regs.some((r) => r.active) || !!navigator.serviceWorker.controller;
      } catch {
        next.swControlled = false;
      }
    }

    // 缓存
    if ('caches' in window) {
      try {
        const keys = await caches.keys();
        next.cacheCount = keys.length;
        let entries = 0;
        for (const key of keys) {
          const cache = await caches.open(key);
          const reqs = await cache.keys();
          entries += reqs.length;
        }
        next.cacheEntries = entries;
      } catch {
        next.cacheCount = 0;
      }
    }

    // 页面里引用的静态资源，检查是否真的加载成功
    const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const statics = resources.filter((r) => r.name.includes('/_next/static/'));
    next.cssCount = statics.filter((r) => r.name.includes('.css')).length;
    next.jsCount = statics.filter((r) => r.name.includes('.js')).length;

    const failed = new Set<string>();
    document.querySelectorAll('link[rel="stylesheet"], script[src]').forEach((el) => {
      // noModule 的脚本在现代浏览器里本来就不执行，没有资源计时记录，不能算失败
      if (el instanceof HTMLScriptElement && el.noModule) return;
      const href = (el as HTMLLinkElement).href || (el as HTMLScriptElement).src;
      if (!href || !href.includes('/_next/static/')) return;
      const matched = statics.find((r) => r.name === href);
      if (!matched || (matched.transferSize === 0 && matched.decodedBodySize === 0)) {
        failed.add(href.split('/_next/static/')[1]?.split('/').pop() || href);
      }
    });
    const failedList = [...failed];
    next.cssMissing = failedList.filter((f) => f.endsWith('.css'));
    next.jsMissing = failedList.filter((f) => f.endsWith('.js'));

    next.https = location.protocol === 'https:' || location.hostname === 'localhost';
    next.standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true;

    setState(next);
    setChecking(false);
  }, []);

  useEffect(() => {
    void collect();
  }, [collect]);

  const copyJson = async () => {
    const payload = JSON.stringify({ ...state, checkedAt: new Date().toISOString() }, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
      setMessage('诊断信息已复制');
    } catch {
      setMessage('浏览器拒绝复制，请手动选中下方内容');
    }
  };

  /** 清掉旧缓存并注销 Service Worker，然后重新加载 */
  const clearCache = async () => {
    setCleaning(true);
    setMessage('正在清理旧缓存并注销 Service Worker…');
    try {
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      setMessage('清理完成，正在重新加载…');
      window.location.reload();
    } catch (e) {
      setCleaning(false);
      setConfirming(false);
      setMessage(`清理失败：${e instanceof Error ? e.message : '未知错误'}`);
    }
  };

  const unsupported = Object.entries(state.cssSupport).filter(([, ok]) => !ok).map(([label]) => label);

  return (
    <div className="min-h-dvh bg-gray-50 px-4 py-6 text-gray-900 dark:bg-gray-950 dark:text-gray-100 sm:px-6">
      <div className="mx-auto w-full max-w-3xl space-y-4">
        <header className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-4 dark:border-gray-800">
          <h1 className="text-xl font-semibold">浏览器兼容与缓存诊断</h1>
          <button
            type="button"
            onClick={() => void collect()}
            disabled={checking}
            className="ml-auto inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 transition hover:border-pink-300 hover:text-pink-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300"
          >
            {checking ? '正在收集…' : '刷新诊断'}
          </button>
        </header>

        {/* 关键 CSS 能力 */}
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-sm font-semibold">关键 CSS 能力</h2>
          {checking ? (
            <p className="mt-2 text-xs text-gray-500">检查中…</p>
          ) : unsupported.length === 0 ? (
            <p className="mt-2 text-xs text-green-600 dark:text-green-400">全部支持</p>
          ) : (
            <>
              <p className="mt-2 text-xs text-amber-600 dark:text-amber-400">存在不支持项</p>
              <ul className="mt-1 space-y-0.5 text-[11px] text-gray-500">
                {unsupported.map((label) => (
                  <li key={label}>· {label}</li>
                ))}
              </ul>
            </>
          )}
        </section>

        {/* 环境状态 */}
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-sm font-semibold">当前环境</h2>
          <dl className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-2">
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">Service Worker 支持：</dt>
              <dd className="font-medium">{state.swSupported ? '是' : '否'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">当前页面受 SW 控制：</dt>
              <dd className="font-medium">{state.swControlled ? '是' : '否'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">缓存数量：</dt>
              <dd className="font-medium">
                {state.cacheCount} 个缓存 / {state.cacheEntries} 条资源
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">CSS / JS 资源数量：</dt>
              <dd className="font-medium">
                {state.cssCount} / {state.jsCount}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">HTTPS：</dt>
              <dd className="font-medium">{state.https ? '是' : '否'}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-gray-500">独立窗口运行：</dt>
              <dd className="font-medium">{state.standalone ? '是' : '否'}</dd>
            </div>
          </dl>

          {(state.cssMissing.length > 0 || state.jsMissing.length > 0) && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-[11px] text-red-600 dark:bg-red-950/40 dark:text-red-400">
              有资源没加载成功：{[...state.cssMissing, ...state.jsMissing].join('、')}
              ，建议清理旧缓存后刷新。
            </p>
          )}
        </section>

        {/* 操作 */}
        <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <h2 className="text-sm font-semibold">操作</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void collect()}
              disabled={checking}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition hover:border-pink-300 hover:text-pink-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-200"
            >
              {checking ? '处理中…' : '刷新诊断'}
            </button>
            <button
              type="button"
              onClick={() => void copyJson()}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
            >
              一键复制诊断 JSON
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              disabled={cleaning}
              className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-900 px-3 text-xs font-medium text-white transition hover:bg-gray-700 disabled:opacity-50 dark:bg-white dark:text-gray-900"
            >
              清除站点旧缓存并刷新
            </button>
          </div>

          {confirming && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
              <p>
                将注销本站的 Service Worker 并清空它的缓存，然后重新加载页面。
                你的本地作品（未导出的图纸）不会被删除。
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => void clearCache()}
                  className="inline-flex min-h-[40px] items-center rounded-lg bg-amber-600 px-3 text-xs font-medium text-white"
                >
                  确认清理并刷新
                </button>
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  className="inline-flex min-h-[40px] items-center rounded-lg border border-amber-300 px-3 text-xs"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {message && (
            <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-gray-800 dark:text-gray-300">
              {message}
            </p>
          )}
        </section>

        <details className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
          <summary className="cursor-pointer text-sm font-semibold">诊断 JSON</summary>
          <pre className="mt-2 max-h-80 overflow-auto overscroll-contain whitespace-pre-wrap break-all rounded-lg bg-gray-50 p-3 text-[11px] leading-relaxed text-gray-600 dark:bg-gray-800 dark:text-gray-300">
            {mounted ? JSON.stringify({ ...state, checkedAt: new Date().toISOString() }, null, 2) : ''}
          </pre>
        </details>

        <p className="pb-[max(1.5rem,env(safe-area-inset-bottom))] text-[11px] text-gray-400">
          如果清理缓存后仍然异常，请把上面的诊断 JSON 发给我们，能省很多来回。
        </p>
      </div>
    </div>
  );
}
