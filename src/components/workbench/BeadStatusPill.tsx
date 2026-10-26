'use client';

/**
 * 工作台拼豆模式 · 画布悬浮施工条（手机）。
 *
 * 对齐参考站：贴画布左上的一张深色毛玻璃胶囊，两行信息 ——
 * 左：色点 + 色号 / 本色已摆颗数与完成度；右：计时 + 暂停。
 * 原来手机上这些数字在底栏抽屉里，抽屉一开就盖住画布，等于施工时看不到自己在拼什么。
 *
 * 桌面（lg+）不渲染：桌面右栏有 BeadProgressCard，信息更全。
 */
import React from 'react';

interface BeadStatusPillProps {
  colorKey: string;
  color: string;
  placed: number;
  total: number;
  percent: number;
  elapsed: string;
  paused: boolean;
  onTogglePause: () => void;
}

export default function BeadStatusPill({
  colorKey,
  color,
  placed,
  total,
  percent,
  elapsed,
  paused,
  onTogglePause,
}: BeadStatusPillProps) {
  return (
    <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex items-center gap-3 rounded-2xl border border-white/10 bg-gray-900/85 px-3 py-2.5 shadow-xl backdrop-blur-xl lg:hidden">
      <span
        className="h-9 w-9 shrink-0 rounded-full border-2 border-white/80 shadow-inner"
        style={{ backgroundColor: color }}
        aria-hidden
      />
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-[13px] font-semibold leading-tight text-white">{colorKey}</p>
        <p className="mt-0.5 font-mono text-[11px] tabular-nums leading-tight text-gray-300">
          {placed}/{total} · {percent}%
        </p>
      </div>
      <span className="shrink-0 font-mono text-[13px] tabular-nums text-gray-100">{elapsed}</span>
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={paused ? '继续计时' : '暂停计时'}
        aria-pressed={paused}
        className="pointer-events-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl text-amber-400 transition-colors active:bg-white/10"
      >
        {paused ? (
          // 暂停中 → 显示「继续」三角
          <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden>
            <path d="M6.5 4.3a1.5 1.5 0 012.28-1.28l7 4.7a1.5 1.5 0 010 2.56l-7 4.7A1.5 1.5 0 016.5 13.7V4.3z" />
          </svg>
        ) : (
          // 计时中 → 显示两根竖条
          <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20" aria-hidden>
            <path d="M6.5 4.5A1.5 1.5 0 018 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5zm7 0A1.5 1.5 0 0115 6v8a1.5 1.5 0 01-3 0V6a1.5 1.5 0 011.5-1.5z" />
          </svg>
        )}
      </button>
    </div>
  );
}
