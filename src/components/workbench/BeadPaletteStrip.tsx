'use client';

/**
 * 工作台拼豆模式 · 常驻色板条（手机）。
 *
 * 对齐参考站：底栏上方常驻一排色点，点一下直接换「当前该摆的颜色」，
 * 不必为了换色去开抽屉（抽屉一开就把画布盖掉一半）。
 *
 * 只在手机渲染；桌面右栏的 BeadProgressCard 里已有「换色」区。
 */
import React from 'react';

interface BeadPaletteStripProps {
  colors: Array<{ key: string; color: string; remaining: number; done: boolean }>;
  currentKey: string | null;
  onSelect: (key: string) => void;
  /** 每个颜色在当前色号系统下的显示名（色号）；没给就退回 key（hex） */
  labels?: Record<string, string>;
}

export default function BeadPaletteStrip({ colors, currentKey, onSelect, labels }: BeadPaletteStripProps) {
  if (colors.length === 0) return null;

  return (
    <div className="fixed inset-x-2 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-20 rounded-2xl border border-white/60 bg-white/75 p-2 shadow-xl backdrop-blur-2xl backdrop-saturate-[1.8] dark:border-white/10 dark:bg-gray-900/70 lg:hidden">
      <div className="flex gap-2 overflow-x-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {colors.map((c) => {
          const active = c.key === currentKey;
          const label = labels?.[c.key] ?? c.key;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => onSelect(c.key)}
              aria-label={`换到 ${label}`}
              aria-pressed={active}
              title={`${label} · 剩 ${c.remaining} 颗`}
              className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 transition ${
                active
                  ? 'border-white ring-2 ring-pink-500 dark:border-gray-800'
                  : 'border-white/70 dark:border-gray-700'
              }`}
              style={{ backgroundColor: c.color }}
            >
              {c.done && (
                <svg
                  className="h-4 w-4 text-white drop-shadow"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  viewBox="0 0 24 24"
                  aria-hidden
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
