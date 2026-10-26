'use client';

/**
 * 工作台拼豆模式 · 「显示」浮卡（手机）。
 *
 * 对齐参考站的四项：网格分割线开关、间隔滑杆（N 格）、分割线颜色、
 * 完成撒花开关。间隔与颜色原来在工作台里是写死的（10 格、黑/白半透明）。
 */
import React from 'react';

/** 分割线颜色：与专心模式设置面板保持同一组 */
export const SECTION_LINE_COLORS = [
  { color: '#007acc', name: '蓝色' },
  { color: '#28a745', name: '绿色' },
  { color: '#dc3545', name: '红色' },
  { color: '#6f42c1', name: '紫色' },
  { color: '#fd7e14', name: '橙色' },
  { color: '#6c757d', name: '灰色' },
] as const;

interface BeadDisplaySheetProps {
  sectionLines: boolean;
  onSectionLinesChange: (value: boolean) => void;
  interval: number;
  onIntervalChange: (value: number) => void;
  lineColor: string;
  onLineColorChange: (color: string) => void;
  celebration: boolean;
  onCelebrationChange: (value: boolean) => void;
}

const Switch = ({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    className={`relative h-[26px] w-11 shrink-0 rounded-full transition-colors ${
      checked ? 'bg-pink-500' : 'bg-gray-300 dark:bg-gray-600'
    }`}
  >
    <span
      className={`absolute top-0.5 h-[22px] w-[22px] rounded-full bg-white shadow transition-all ${
        checked ? 'left-[22px]' : 'left-0.5'
      }`}
    />
  </button>
);

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center justify-between gap-3">
    <span className="shrink-0 text-sm text-gray-700 dark:text-gray-200">{label}</span>
    {children}
  </div>
);

export default function BeadDisplaySheet({
  sectionLines,
  onSectionLinesChange,
  interval,
  onIntervalChange,
  lineColor,
  onLineColorChange,
  celebration,
  onCelebrationChange,
}: BeadDisplaySheetProps) {
  return (
    <div className="space-y-4">
      <Row label="网格分割线">
        <Switch checked={sectionLines} onChange={onSectionLinesChange} label="网格分割线" />
      </Row>

      <div className="flex items-center gap-3">
        <span className="shrink-0 text-sm text-gray-700 dark:text-gray-200">间隔</span>
        <input
          type="range"
          min={2}
          max={20}
          step={1}
          value={interval}
          onChange={(e) => onIntervalChange(Number(e.target.value))}
          aria-label="分割线间隔"
          className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-gray-200 accent-pink-500 dark:bg-gray-700"
        />
        <span className="w-11 shrink-0 text-right font-mono text-xs tabular-nums text-gray-500 dark:text-gray-400">
          {interval}格
        </span>
      </div>

      <div className="flex items-center gap-3">
        <span className="w-10 shrink-0 text-sm text-gray-700 dark:text-gray-200">颜色</span>
        <div className="flex flex-wrap items-center gap-2">
          {SECTION_LINE_COLORS.map((c) => {
            const active = c.color.toLowerCase() === lineColor.toLowerCase();
            return (
              <button
                key={c.color}
                type="button"
                onClick={() => onLineColorChange(c.color)}
                aria-label={c.name}
                aria-pressed={active}
                className={`grid h-10 w-10 place-items-center rounded-full border-2 transition ${
                  active ? 'border-white ring-2 ring-pink-500 dark:border-gray-800' : 'border-transparent'
                }`}
              >
                <span className="h-7 w-7 rounded-full" style={{ backgroundColor: c.color }} />
              </button>
            );
          })}
        </div>
      </div>

      <Row label="完成撒花">
        <Switch checked={celebration} onChange={onCelebrationChange} label="完成撒花" />
      </Row>
    </div>
  );
}
