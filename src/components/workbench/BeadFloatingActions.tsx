'use client';

/**
 * 工作台拼豆模式 · 右下角悬浮关键按钮（手机）。
 *
 * 对齐参考站的两颗钮，再补上用户要的第三颗：
 *   · 专注（清屏）：把顶栏 / 底栏 / 色板条 / 信息行全藏掉，只剩施工条和这几个钮，
 *     施工时不再被界面挤占画面（用户原话「不能清屏保留几个关键按钮专注拼豆」）。
 *   · 定位：把当前该拼的位置滚到屏幕正中。
 *   · ✓（绿）：这个颜色全拼好了 → 完结撒花（用户原话「打钩的就是这个颜色全拼好了完结撒花」）。
 *
 * 只在手机渲染（lg:hidden）：桌面右栏已有完整进度卡，不追这套壳。
 */
import React from 'react';

interface BeadFloatingActionsProps {
  /** 是否处于「清屏专注」 */
  cleanMode: boolean;
  onToggleClean: () => void;
  onLocate: () => void;
  onColorDone: () => void;
}

const btnBase =
  'pointer-events-auto grid h-12 w-12 place-items-center rounded-2xl shadow-xl backdrop-blur-xl transition active:scale-95';

export default function BeadFloatingActions({
  cleanMode,
  onToggleClean,
  onLocate,
  onColorDone,
}: BeadFloatingActionsProps) {
  return (
    <div
      className={`pointer-events-none fixed right-3 z-30 flex flex-col items-center gap-2.5 lg:hidden ${
        cleanMode
          ? 'bottom-[calc(1.25rem+env(safe-area-inset-bottom))]'
          : 'bottom-[calc(6.75rem+env(safe-area-inset-bottom))]'
      }`}
    >
      {/* 专注 / 清屏 */}
      <button
        type="button"
        onClick={onToggleClean}
        aria-label={cleanMode ? '退出专注拼豆，恢复界面' : '专注拼豆（清屏）'}
        aria-pressed={cleanMode}
        title={cleanMode ? '退出专注拼豆' : '专注拼豆（清屏）'}
        className={`${btnBase} border border-white/10 ${
          cleanMode
            ? 'bg-pink-500 text-white'
            : 'bg-gray-900/85 text-gray-100 dark:bg-gray-100/90 dark:text-gray-900'
        }`}
      >
        {/* 眼睛加斜杠 = 隐藏界面 */}
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12s3.5-7 10-7c1.4 0 2.7.3 3.9.8M22 12s-3.5 7-10 7c-1.4 0-2.7-.3-3.9-.8" />
          <circle cx="12" cy="12" r="3" />
          <path d="M3 3l18 18" />
        </svg>
      </button>

      {/* 定位：当前该拼的位置 → 屏幕正中 */}
      <button
        type="button"
        onClick={onLocate}
        aria-label="定位到当前要拼的位置"
        title="定位（把当前该拼的格子移到屏幕正中）"
        className={`${btnBase} border border-white/10 bg-gray-900/85 text-gray-100 dark:bg-gray-100/90 dark:text-gray-900`}
      >
        {/* 准星 */}
        <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="7" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </svg>
      </button>

      {/* ✓ 这个颜色全拼好了 → 完结撒花 */}
      <button
        type="button"
        onClick={onColorDone}
        aria-label="标记当前颜色拼完（完结撒花）"
        title="这个颜色拼完了"
        className={`${btnBase} border border-white/20 bg-[#7d9b76] text-white`}
      >
        <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 13l4 4L19 7" />
        </svg>
      </button>
    </div>
  );
}
