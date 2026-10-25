'use client';

/**
 * 资源守卫：静态资源没加载成功时给出提示，并把人引到诊断页。
 *
 * 为什么需要（对齐参考站 2.0 的做法）：
 *  本站是纯静态导出 + Service Worker。极端情况下（SW 缓存了坏文件、
 *  CDN 半开、用户装了旧版本）页面会「白屏且没报错」，用户只会以为网站坏了。
 *  这里在 hydration 之前挂上监听：CSS 没生效、或 /_next/static 下的资源加载失败、
 *  或者 8 秒后还没完成 hydration，就弹一条提示 + 一键去诊断页/刷新。
 *
 * 注意：这段脚本是内联同步执行的（不能等 hydration），所以放在 <body> 开头。
 */
export default function ResourceGuard() {
  return (
    <>
      <script
        dangerouslySetInnerHTML={{
          __html: `(function () {
  var bannerId = 'resource-guard-error';
  function reveal(reason) {
    var el = document.getElementById(bannerId);
    if (!el || el.dataset.shown === '1') return;
    el.dataset.shown = '1';
    el.hidden = false;
    var msg = document.getElementById('resource-guard-reason');
    if (msg) msg.textContent = reason || '';
  }
  function isStaticAsset(el) {
    try {
      var u = new URL(el.src || el.href || '', location.href);
      return u.origin === location.origin && u.pathname.indexOf('/_next/static/') === 0;
    } catch (e) { return false; }
  }
  window.addEventListener('error', function (event) {
    var t = event.target;
    if (t && (t.tagName === 'SCRIPT' || t.tagName === 'LINK') && isStaticAsset(t)) reveal('资源');
  }, true);
  function checkStyles() {
    try {
      var token = getComputedStyle(document.documentElement).getPropertyValue('--background').replace(/\\s/g, '');
      if (!token) reveal('样式');
    } catch (e) { reveal('样式'); }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', checkStyles);
  } else {
    setTimeout(checkStyles, 0);
  }
  setTimeout(function () {
    if (document.documentElement.getAttribute('data-app-hydrated') !== 'true') reveal('超时');
  }, 8000);
})();`,
        }}
      />
      <div
        id="resource-guard-error"
        role="alert"
        hidden
        className="fixed left-1/2 top-3 z-[2147483647] w-[calc(100%-24px)] max-w-[680px] -translate-x-1/2 rounded-xl border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900 shadow-lg"
      >
        <strong className="block">页面资源没有完整加载</strong>
        <span className="mt-1 block text-[13px] leading-relaxed">
          请先刷新页面；若仍然异常，可打开诊断页清除旧缓存（不会删除你的作品）。
          <span id="resource-guard-reason" className="ml-1 text-orange-700" />
        </span>
        <div className="mt-2 flex gap-3 text-[13px] font-medium">
          <a href="/pwa-debug" className="underline">
            打开诊断页
          </a>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="underline"
          >
            刷新页面
          </button>
        </div>
      </div>
    </>
  );
}
