'use client';

/**
 * 工作台拼豆模式 · 「引导」浮卡（手机）。
 *
 * 对齐参考站：只有三档按钮（最近优先 / 大块优先 / 边缘优先），一眼选完。
 * 原来的做法是在「拼豆进度」卡里再套一层 引导/显示 页签，手机上等于抽屉里再开抽屉。
 */
import React from 'react';
import { BEAD_GUIDANCE_MODES, type BeadGuidanceMode } from '../../utils/beadProgress';

interface BeadGuideSheetProps {
  mode: BeadGuidanceMode;
  onChange: (mode: BeadGuidanceMode) => void;
}

export default function BeadGuideSheet({ mode, onChange }: BeadGuideSheetProps) {
  return (
    <div className="grid grid-cols-3 gap-1">
      {BEAD_GUIDANCE_MODES.map((m) => {
        const active = m.key === mode;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => onChange(m.key)}
            aria-pressed={active}
            title={m.hint}
            className={`h-11 rounded-[10px] text-[13px] font-medium transition-colors ${
              active
                ? 'bg-gray-900 text-white dark:bg-gray-600 dark:text-white'
                : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
            }`}
          >
            {m.label}
          </button>
        );
      })}
    </div>
  );
}
