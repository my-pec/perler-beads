'use client';

import React, { useMemo, useState } from 'react';
import { ColorSystem } from '../../utils/pixelation';
import { colorSystemOptions, getColorKeyByHex, sortColorsByHue } from '../../utils/colorSystemUtils';

export interface ColorCountMap {
  [hex: string]: { count: number; color: string };
}

interface ColorCardProps {
  colorCounts: ColorCountMap | null;
  totalBeadCount: number;
  selectedColorSystem: ColorSystem;
  excludedColorKeys: Set<string>;
  showExcludedColors: boolean;
  onToggleExclude: (hex: string) => void;
  onToggleShowExcluded: () => void;
  onRestoreOne: (hex: string) => void;
  onRestoreAll: () => void;
  onColorSystemChange: (system: ColorSystem) => void;
  onManagePalette: () => void;
  /** 打开豆库（库存登记） */
  onOpenInventory?: () => void;
  /** 豆库里登记的豆子总数 */
  inventoryCount?: number;
  customColorCount: number;
  isCustomPalette: boolean;
  sortColorKeys: (a: string, b: string) => number;
}

export default function ColorCard({
  colorCounts,
  totalBeadCount,
  selectedColorSystem,
  excludedColorKeys,
  showExcludedColors,
  onToggleExclude,
  onToggleShowExcluded,
  onRestoreOne,
  onRestoreAll,
  onColorSystemChange,
  onManagePalette,
  onOpenInventory,
  inventoryCount = 0,
  customColorCount,
  isCustomPalette,
  sortColorKeys,
}: ColorCardProps) {
  // 默认「色号」＝改造前的行为，视觉零变化；「色相」把相近颜色排到一起，
  // 上色时找同一色系更快。色相序直接复用调色盘在用的 sortColorsByHue，
  // 不另写一套自然序比较（sortColorKeys 已经把 A1 < A2 < A10 处理好了）。
  const [sortMode, setSortMode] = useState<'key' | 'hue'>('key');

  const sortHexes = useMemo(() => {
    const byKey = (list: string[]) => list.sort(sortColorKeys);
    const byHue = (list: string[]) =>
      sortColorsByHue(list.map((hex) => ({ hex, color: colorCounts?.[hex]?.color || hex }))).map(
        (item) => item.hex
      );
    return (list: string[]) => (sortMode === 'hue' ? byHue(list) : byKey(list));
  }, [colorCounts, sortMode, sortColorKeys]);

  const keys = colorCounts ? sortHexes(Object.keys(colorCounts)) : [];

  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">色彩</h2>
        <span className="text-[11px] text-gray-400 dark:text-gray-500">{totalBeadCount} 颗</span>
      </div>

      <p className="mb-3 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
        点击色号将它排除，该颜色的豆子会自动替换为最接近的颜色。
      </p>

      {keys.length > 1 && (
        <div className="mb-2 flex items-center justify-end gap-1 text-[11px]">
          <span className="mr-0.5 text-gray-400 dark:text-gray-500">排序</span>
          {(
            [
              ['key', '色号'],
              ['hue', '色相'],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setSortMode(mode)}
              aria-pressed={sortMode === mode}
              // 视觉 32 高，靠伪元素把命中区补到 40（这一行在手机上位于抽屉里，高度紧张）
              className={`relative inline-flex h-8 items-center rounded-full px-2.5 transition-colors after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] ${
                sortMode === mode
                  ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                  : 'text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {keys.length === 0 ? (
        <p className="rounded-lg bg-gray-50 px-3 py-6 text-center text-xs text-gray-400 dark:bg-gray-900/40 dark:text-gray-500">
          还没有颜色数据
        </p>
      ) : (
        <ul className="max-h-64 space-y-1 overflow-y-auto overscroll-contain pr-1 text-sm">
          {keys.map((hexKey) => {
            const isExcluded = excludedColorKeys.has(hexKey);
            const count = colorCounts?.[hexKey]?.count ?? 0;
            const displayKey = getColorKeyByHex(hexKey, selectedColorSystem);
            return (
              <li key={hexKey}>
                <button
                  type="button"
                  onClick={() => onToggleExclude(hexKey)}
                  title={isExcluded ? `点击恢复 ${displayKey}` : `点击排除 ${displayKey}`}
                  className={`flex min-h-[40px] w-full items-center justify-between rounded-md px-1.5 transition-colors ${
                    isExcluded
                      ? 'bg-red-50 opacity-70 hover:bg-red-100 dark:bg-red-900/40 dark:hover:bg-red-900/60'
                      : 'hover:bg-gray-100 dark:hover:bg-gray-700'
                  }`}
                >
                  <span className={`flex min-w-0 items-center gap-2 ${isExcluded ? 'line-through' : ''}`}>
                    <span
                      className="inline-block h-4 w-4 flex-shrink-0 rounded border border-gray-300 dark:border-gray-500"
                      style={{ backgroundColor: isExcluded ? '#9CA3AF' : colorCounts?.[hexKey]?.color }}
                    />
                    <span
                      className={`truncate font-mono text-xs font-medium ${
                        isExcluded
                          ? 'text-red-600 dark:text-red-300'
                          : 'text-gray-800 dark:text-gray-200'
                      }`}
                    >
                      {displayKey}
                    </span>
                  </span>
                  <span
                    className={`flex-shrink-0 text-[11px] ${
                      isExcluded
                        ? 'text-red-500 line-through dark:text-red-300'
                        : 'text-gray-500 dark:text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {excludedColorKeys.size > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={onToggleShowExcluded}
            className="flex min-h-[40px] w-full items-center justify-between rounded-md bg-gray-100 px-2 text-[11px] text-gray-600 transition-colors hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
          >
            <span>已排除的颜色 ({excludedColorKeys.size})</span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className={`h-3.5 w-3.5 transition-transform ${showExcludedColors ? 'rotate-180' : ''}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {showExcludedColors && (
            <div className="mt-2 rounded-md border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40">
              <ul className="max-h-40 space-y-1 overflow-y-auto overscroll-contain">
                {sortHexes(Array.from(excludedColorKeys))
                  .map((hexKey) => (
                    <li key={hexKey} className="flex items-center justify-between gap-2 px-1 py-0.5">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="inline-block h-3.5 w-3.5 flex-shrink-0 rounded border border-gray-300 dark:border-gray-500"
                          style={{ backgroundColor: hexKey }}
                        />
                        <span className="truncate font-mono text-[11px] text-gray-700 dark:text-gray-200">
                          {getColorKeyByHex(hexKey, selectedColorSystem)}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onRestoreOne(hexKey)}
                        className="min-h-[40px] rounded bg-blue-100 px-2.5 text-[11px] text-blue-700 hover:bg-blue-200 dark:bg-blue-900/40 dark:text-blue-200 dark:hover:bg-blue-900/60"
                      >
                        恢复
                      </button>
                    </li>
                  ))}
              </ul>
              <button
                type="button"
                onClick={onRestoreAll}
                className="mt-2 min-h-[40px] w-full rounded bg-blue-500 text-[11px] text-white transition-colors hover:bg-blue-600"
              >
                一键恢复所有颜色
              </button>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 dark:border-gray-700">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="colorSystemSelect" className="text-[11px] text-gray-500 dark:text-gray-400">
            色号系统
          </label>
          <select
            id="colorSystemSelect"
            value={selectedColorSystem}
            onChange={(event) => onColorSystemChange(event.target.value as ColorSystem)}
            className="h-10 rounded-md border border-gray-200 bg-white px-2 text-xs text-gray-700 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200"
          >
            {colorSystemOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={onManagePalette}
          className="flex min-h-[40px] w-full items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
        >
          管理色板（{customColorCount} 色）
        </button>
        {onOpenInventory && (
          <button
            type="button"
            onClick={onOpenInventory}
            className="mt-2 flex min-h-[40px] w-full items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 transition-colors hover:border-amber-300 hover:text-amber-600 dark:border-gray-600 dark:text-gray-300 dark:hover:border-amber-500/60 dark:hover:text-amber-300"
          >
            豆库（{inventoryCount.toLocaleString()} 颗）
          </button>
        )}
        {isCustomPalette && (
          <p className="text-center text-[11px] text-blue-500 dark:text-blue-400">当前使用自定义色板</p>
        )}
      </div>
    </section>
  );
}
