'use client';

import React from 'react';
import { PixelationMode } from '../../utils/pixelation';

interface AdjustCardProps {
  granularityInput: string;
  onGranularityInputChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  similarityThresholdInput: string;
  onThresholdInputChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onApply: () => void;
  pixelationMode: PixelationMode;
  onModeChange: (mode: PixelationMode) => void;
  onRemoveBackground: () => void;
  /** 撤销 / 重做（编辑历史双栈） */
  onUndo: () => void;
  canUndo: boolean;
  onRedo: () => void;
  canRedo: boolean;
  canRemoveBackground: boolean;
  /** 打开「编辑图片」弹窗（裁剪 / 格子对齐） */
  onOpenImageEdit?: () => void;
  canEditImage?: boolean;
  hint?: string;
}

const numberInputClass =
  'h-11 w-20 rounded-md border border-gray-300 bg-white px-2 text-right text-sm text-gray-900 shadow-sm focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100';

export default function AdjustCard({
  granularityInput,
  onGranularityInputChange,
  similarityThresholdInput,
  onThresholdInputChange,
  onApply,
  pixelationMode,
  onModeChange,
  onRemoveBackground,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  canRemoveBackground,
  onOpenImageEdit,
  canEditImage,
  hint,
}: AdjustCardProps) {
  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">调整</h2>
        <span className="text-[11px] text-gray-400 dark:text-gray-500">图像参数</span>
      </div>

      <div className="space-y-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="granularityInput"
              className="text-xs font-medium text-gray-700 dark:text-gray-300"
            >
              横轴切割数量
            </label>
            <input
              type="number"
              id="granularityInput"
              value={granularityInput}
              onChange={onGranularityInputChange}
              min="10"
              max="300"
              className={numberInputClass}
            />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            10–300，数值越大豆子越多
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between gap-3">
            <label
              htmlFor="similarityThresholdInput"
              className="text-xs font-medium text-gray-700 dark:text-gray-300"
            >
              颜色合并程度
            </label>
            <input
              type="number"
              id="similarityThresholdInput"
              value={similarityThresholdInput}
              onChange={onThresholdInputChange}
              min="0"
              max="100"
              className={numberInputClass}
            />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            {pixelationMode === PixelationMode.Dominant
              ? '合并相近颜色形成大色块，0 为使用卡通推荐的合并强度'
              : '合并相近颜色，0 为不合并（保留原图层次）'}
          </p>
        </div>

        <button
          type="button"
          onClick={onApply}
          className="h-10 w-full rounded-lg bg-gray-900 text-xs font-medium text-white transition-colors hover:bg-gray-700 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200"
        >
          应用数字
        </button>

        <div>
          <p className="mb-1.5 text-xs font-medium text-gray-700 dark:text-gray-300">处理模式</p>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900/60">
            {([
              [PixelationMode.Dominant, '卡通', '色块干净'],
              [PixelationMode.Average, '真实', '贴近原图'],
            ] as Array<[PixelationMode, string, string]>).map(([mode, label, sub]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onModeChange(mode)}
                aria-pressed={pixelationMode === mode}
                className={`flex h-11 flex-col items-center justify-center rounded-md transition-colors ${
                  pixelationMode === mode
                    ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                    : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                }`}
              >
                <span className="text-xs font-medium leading-tight">{label}</span>
                <span className="text-[10px] leading-tight opacity-70">{sub}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            {pixelationMode === PixelationMode.Dominant
              ? '卡通：一块一块的平整色块，会自动合并相近颜色，适合插画、表情包'
              : '真实：按原图逐块取最接近的颜色，保留层次与渐变，适合照片'}
          </p>
        </div>

        <button
          type="button"
          onClick={onRemoveBackground}
          disabled={!canRemoveBackground}
          className="h-10 w-full rounded-lg border border-blue-200 bg-blue-50 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-200 dark:hover:bg-blue-900/50"
        >
          一键去背景
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="撤销（Ctrl+Z）"
            className="h-10 rounded-lg border border-gray-200 bg-gray-50 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            撤销
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="重做（Ctrl+Shift+Z）"
            className="h-10 rounded-lg border border-gray-200 bg-gray-50 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700"
          >
            重做
          </button>
        </div>

        {onOpenImageEdit && (
          <button
            type="button"
            onClick={onOpenImageEdit}
            disabled={!canEditImage}
            className="h-10 w-full rounded-lg border border-gray-200 bg-gray-50 text-xs font-medium text-gray-700 transition-colors hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600"
          >
            编辑图片（裁剪 / 格子对齐）
          </button>
        )}

        {hint && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] leading-relaxed text-amber-700 dark:bg-amber-900/20 dark:text-amber-200">
            {hint}
          </p>
        )}
      </div>
    </section>
  );
}
