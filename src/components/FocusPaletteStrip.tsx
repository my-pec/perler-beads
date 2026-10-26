'use client';

/**
 * 专心拼豆的常驻色板条（手机）。
 *
 * 参考站拼豆模式在底栏上方常驻一排色点，点一下直接换当前色；
 * 我们原来只能点底栏「颜色」打开一个带搜索的全屏列表——找相邻颜色要三步。
 *
 * 这里只做「快速切换」：一圈色点，横滑，当前色带圈。
 * 完整列表（搜索 / 排序 / 剩余颗数）仍然是「颜色」面板，两个入口不冲突。
 */
import React from 'react';

interface FocusPaletteStripProps {
  colors: Array<{
    color: string;
    name: string;
    total: number;
    completed: number;
  }>;
  currentColor: string;
  onColorSelect: (color: string) => void;
}

export default function FocusPaletteStrip({
  colors,
  currentColor,
  onColorSelect,
}: FocusPaletteStripProps) {
  if (colors.length === 0) return null;

  return (
    <div className="shrink-0 border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      <div className="flex gap-2 overflow-x-auto overscroll-contain px-3 py-2">
        {colors.map((c) => {
          const active = c.color === currentColor;
          const done = c.completed >= c.total;
          return (
            <button
              key={c.color}
              type="button"
              onClick={() => onColorSelect(c.color)}
              aria-label={`换到 ${c.name}`}
              aria-pressed={active}
              title={`${c.name} · 剩 ${Math.max(0, c.total - c.completed)} 颗`}
              className={`relative grid h-10 w-10 shrink-0 place-items-center rounded-full border-2 transition ${
                active
                  ? 'border-pink-500 ring-2 ring-pink-200 dark:ring-pink-900'
                  : 'border-gray-200 dark:border-gray-600'
              }`}
              style={{ backgroundColor: c.color }}
            >
              {done && (
                <svg
                  className="h-4 w-4 text-white drop-shadow"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  viewBox="0 0 24 24"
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
