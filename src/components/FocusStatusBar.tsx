'use client';

/**
 * 专心拼豆的「施工条」——手机版把原来的两条窄条（颜色条 + 进度点条）合成一条。
 *
 * 对齐参考站拼豆模式顶部的形态：色点 + 色号 + 本色进度 + 百分比，右侧是计时与暂停。
 * 原来的 ColorStatusBar 显示「预计还需 N 分钟」，那个数字是按每颗 6 秒估的，
 * 跟真实速度偏差很大；施工时更有用的问题是「已经花了多久」，所以换成 elapsed。
 *
 * 桌面（lg+）仍用原来的 ColorStatusBar + ProgressBar 两条，视觉零变化。
 */
import React from 'react';

interface FocusStatusBarProps {
  currentColor: string;
  colorInfo?: {
    color: string;
    name: string;
    total: number;
    completed: number;
  };
  progressPercentage: number;
  elapsedTime: string;
  isPaused: boolean;
  onTogglePause: () => void;
}

export default function FocusStatusBar({
  currentColor,
  colorInfo,
  progressPercentage,
  elapsedTime,
  isPaused,
  onTogglePause,
}: FocusStatusBarProps) {
  return (
    <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-800">
      {colorInfo ? (
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="h-8 w-8 shrink-0 rounded-lg border border-gray-300 shadow-sm dark:border-gray-600"
            style={{ backgroundColor: currentColor }}
          />
          <div className="min-w-0">
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-sm font-semibold text-gray-800 dark:text-gray-100">
                {colorInfo.name}
              </span>
              <span className="font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
                {colorInfo.completed}/{colorInfo.total}
              </span>
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <div className="h-1 w-16 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                <div
                  className="h-full rounded-full bg-pink-500 transition-all"
                  style={{ width: `${Math.min(100, progressPercentage)}%` }}
                />
              </div>
              <span className="text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                {progressPercentage}%
              </span>
            </div>
          </div>
        </div>
      ) : (
        <span className="text-sm text-gray-500 dark:text-gray-400">没有可摆放的色块</span>
      )}

      <div className="flex shrink-0 items-center gap-1">
        <span className="font-mono text-sm tabular-nums text-gray-600 dark:text-gray-300">
          {elapsedTime}
        </span>
        <button
          type="button"
          onClick={onTogglePause}
          aria-label={isPaused ? '继续计时' : '暂停计时'}
          className={`grid h-11 w-11 place-items-center rounded-lg transition-colors ${
            isPaused
              ? 'text-green-600 hover:bg-green-50 dark:text-green-400 dark:hover:bg-green-900/30'
              : 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/30'
          }`}
        >
          {isPaused ? (
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z"
                clipRule="evenodd"
              />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="currentColor" viewBox="0 0 20 20">
              <path
                fillRule="evenodd"
                d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z"
                clipRule="evenodd"
              />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
