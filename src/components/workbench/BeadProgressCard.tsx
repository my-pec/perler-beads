'use client';

/**
 * 拼豆施工面板（对应参考站「拼豆」模式里的 引导 / 显示 两个抽屉）。
 *
 * 显示：当前该摆的色号、本色进度、总进度、计时器。
 * 引导：高亮当前颜色的未摆放格子。
 * 显示开关：每 N 格画一条分割线。
 */
import React from 'react';
import type { BeadColorStat, BeadGuidanceMode } from '../../utils/beadProgress';
import { BEAD_GUIDANCE_MODES, formatDuration } from '../../utils/beadProgress';

interface Props {
  stats: BeadColorStat[];
  current: BeadColorStat | null;
  onPickColor: (key: string) => void;
  placedTotal: number;
  beadTotal: number;
  elapsedSeconds: number;
  timerRunning: boolean;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  guidance: boolean;
  onGuidanceChange: (value: boolean) => void;
  /** 引导模式：最近优先 / 大块优先 / 边缘优先 */
  guidanceMode: BeadGuidanceMode;
  onGuidanceModeChange: (mode: BeadGuidanceMode) => void;
  sectionLines: boolean;
  onSectionLinesChange: (value: boolean) => void;
  /** 每个颜色在当前色号系统下的显示名（色号）；没给就退回 key（hex） */
  labels?: Record<string, string>;
}

const SWITCH =
  'relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full bg-gray-200 transition peer-checked:bg-pink-500 dark:bg-gray-700';

export default function BeadProgressCard({
  stats,
  current,
  onPickColor,
  placedTotal,
  beadTotal,
  elapsedSeconds,
  timerRunning,
  onToggleTimer,
  onResetTimer,
  guidance,
  onGuidanceChange,
  guidanceMode,
  onGuidanceModeChange,
  sectionLines,
  onSectionLinesChange,
  labels,
}: Props) {
  const overallPercent = beadTotal > 0 ? Math.round((placedTotal / beadTotal) * 100) : 0;
  const [tab, setTab] = React.useState<'guidance' | 'display'>('guidance');

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">拼豆进度</h3>
        <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
          {formatDuration(elapsedSeconds)}
        </span>
      </div>

      {/* 当前色号 */}
      {current ? (
        <div className="mt-3 flex items-center gap-3">
          <span
            className="h-8 w-8 shrink-0 rounded-lg border border-gray-300 shadow-sm dark:border-gray-600"
            style={{ backgroundColor: current.color }}
          />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              {current ? (labels?.[current.key] ?? current.key) : ''}
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              本色 {current.placed}/{current.total} 颗 · {current.percent}%
            </p>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleTimer}
              className="min-h-[32px] rounded-lg border border-gray-200 px-3 py-1.5 text-xs text-gray-600 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300"
            >
              {timerRunning ? '暂停' : '继续'}
            </button>
            <button
              type="button"
              onClick={onResetTimer}
              className="min-h-[32px] rounded-lg px-2.5 py-1.5 text-xs text-gray-500 transition hover:text-gray-800 dark:text-gray-400"
            >
              重置
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">没有可摆放的色块</p>
      )}

      {/* 总进度 */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
          <span>
            总进度 {placedTotal}/{beadTotal} 颗
          </span>
          <span className="tabular-nums">{overallPercent}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
          <div
            className="h-full rounded-full bg-gradient-to-r from-pink-500 to-rose-500 transition-all"
            style={{ width: `${Math.min(100, overallPercent)}%` }}
          />
        </div>
      </div>

      {/* 页签：引导 / 显示（对齐参考站的拼豆面板） */}
      <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-1 dark:bg-gray-900/60">
        {([
          ['guidance', '引导'],
          ['display', '显示'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`h-9 rounded-md text-xs font-medium transition-colors ${
              tab === key
                ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'guidance' ? (
        <div className="mt-3 space-y-3">
          {/* 引导模式 */}
          <div>
            <p className="text-[11px] font-medium text-gray-600 dark:text-gray-300">引导模式</p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {BEAD_GUIDANCE_MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  title={m.hint}
                  onClick={() => onGuidanceModeChange(m.key)}
                  className={`h-9 rounded-lg border text-[11px] transition-colors ${
                    guidanceMode === m.key
                      ? 'border-pink-500 bg-pink-500/10 text-pink-600 dark:text-pink-300'
                      : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-600 dark:text-gray-300'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">
              {BEAD_GUIDANCE_MODES.find((m) => m.key === guidanceMode)?.hint}
            </p>
          </div>

          <label className="flex items-center justify-between gap-3 text-xs text-gray-700 dark:text-gray-200">
            <span>高亮当前颜色</span>
            <input
              type="checkbox"
              className="peer sr-only"
              checked={guidance}
              onChange={(e) => onGuidanceChange(e.target.checked)}
            />
            <span className={SWITCH} aria-hidden />
          </label>

          {/* 换色 */}
          {stats.length > 1 && (
            <div>
              <p className="text-[11px] text-gray-500 dark:text-gray-400">换色</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {stats.slice(0, 12).map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    title={`${labels?.[s.key] ?? s.key} · 剩 ${s.remaining}`}
                    onClick={() => onPickColor(s.key)}
                    className={`h-8 w-8 rounded-md border-2 transition ${
                      current?.key === s.key
                        ? 'border-pink-500 ring-1 ring-pink-300'
                        : 'border-gray-200 dark:border-gray-600'
                    }`}
                    style={{ backgroundColor: s.color }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <label className="flex items-center justify-between gap-3 text-xs text-gray-700 dark:text-gray-200">
            <span>网格分割线（每 10 格）</span>
            <input
              type="checkbox"
              className="peer sr-only"
              checked={sectionLines}
              onChange={(e) => onSectionLinesChange(e.target.checked)}
            />
            <span className={SWITCH} aria-hidden />
          </label>
          <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            分割线按 10 格一条画出来，方便按块施工；已摆放的格子会变淡并打勾。
          </p>
        </div>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
        在拼豆模式下点画布上的格子即可标记为「已摆放」，再点一次取消。
      </p>
    </section>
  );
}
