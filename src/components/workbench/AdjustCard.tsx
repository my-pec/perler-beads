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
  /** 全局模式禁用颜色合并（子色板已控制色数，再合并会塌掉全局优势） */
  mergeDisabled?: boolean;
  /** 去杂点开关（默认关；只对原版模式开放） */
  despeckleEnabled?: boolean;
  onDespeckleToggle?: (enabled: boolean) => void;
  despeckleDisabled?: boolean;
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
  mergeDisabled,
  despeckleEnabled,
  onDespeckleToggle,
  despeckleDisabled,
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
              value={mergeDisabled ? '0' : similarityThresholdInput}
              onChange={onThresholdInputChange}
              min="0"
              max="100"
              disabled={mergeDisabled}
              className={`${numberInputClass} disabled:cursor-not-allowed disabled:opacity-50`}
            />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            {mergeDisabled ? '全局模式自带色数控制，合并已停用' : '自动合并相近颜色，0 为不合并'}
          </p>
        </div>

        <div>
          <label
            className={`flex items-center gap-2 text-xs font-medium ${
              despeckleDisabled
                ? 'cursor-not-allowed text-gray-400 dark:text-gray-600'
                : 'cursor-pointer text-gray-700 dark:text-gray-300'
            }`}
          >
            <input
              type="checkbox"
              checked={Boolean(despeckleEnabled) && !despeckleDisabled}
              onChange={(e) => onDespeckleToggle?.(e.target.checked)}
              disabled={despeckleDisabled}
              className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 disabled:cursor-not-allowed"
            />
            清理孤立杂点
          </label>
          <p className="mt-1 pl-6 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            {despeckleDisabled
              ? '全局模式不需要：子色板里几乎没有低频噪点'
              : '只清「出现很少且四邻全异色」的单格，细线会保留。默认关闭'}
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
          {/* 默认全局中位；原版两模式保留在右侧，行为一字未改 */}
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900/60">
            {([
              [PixelationMode.MedianCut, '全局中位', '省豆·块面整'],
              [PixelationMode.GlobalKMeans, '全局聚类', '省豆·过渡顺'],
              [PixelationMode.Dominant, '卡通', '原版·主色'],
              [PixelationMode.Average, '真实', '原版·平均色'],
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
        </div>

        {/* 实验算法：并排生成图片对比效果用的候选，暂不预设哪个最好 */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-gray-700 dark:text-gray-300">实验算法</p>
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              对比用
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {([
              [PixelationMode.Binned, '分箱众数', '块内主色·稳'],
              [PixelationMode.OklabMean, '感知均值', 'Oklab 空间'],
              [PixelationMode.MinError, '最小误差', '最贴原图'],
              [PixelationMode.Cluster, '簇内均值', 'k-means 主簇'],
              [PixelationMode.Median, '中位数', '抗离群'],
            ] as Array<[PixelationMode, string, string]>).map(([mode, label, sub]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onModeChange(mode)}
                aria-pressed={pixelationMode === mode}
                className={`flex h-11 flex-col items-center justify-center rounded-md border transition-colors ${
                  pixelationMode === mode
                    ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/70 dark:bg-amber-900/30 dark:text-amber-200'
                    : 'border-gray-200 bg-white text-gray-600 hover:border-amber-300 hover:text-amber-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 dark:hover:border-amber-600/60'
                }`}
              >
                <span className="text-xs font-medium leading-tight">{label}</span>
                <span className="text-[10px] leading-tight opacity-70">{sub}</span>
              </button>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            同一张图切换这些算法并排看效果，选定后再决定保留哪个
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
