import React from 'react';

interface ToolBarProps {
  onColorSelect: () => void;
  onLocate: () => void;
  onPause: () => void;
  isPaused: boolean;
  elapsedTime: string;
  /** 打开设置（引导 / 显示）。手机第三格用它，计时已经移到顶部施工条 */
  onSettings: () => void;
}

const ToolBar: React.FC<ToolBarProps> = ({
  onColorSelect,
  onLocate,
  onPause,
  isPaused,
  elapsedTime,
  onSettings
}) => {
  return (
    // h-15 在 Tailwind v4 里合法（= 60px），但固定高度会把 34px 底部安全区挤进同一份高度里，
    // 计时文字压在 Home 指示条上。改成「内容高 + pt + max(基础留白, 安全区)」，
    // flex items-center justify-around 是布局骨架，不能丢（按钮自带 flex，丢了会竖排成三行）。
    <div className="shrink-0 bg-white border-t border-gray-200 px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-around sm:gap-6 dark:bg-gray-800 dark:border-gray-700">
      {/* 颜色选择 */}
      <button
        onClick={onColorSelect}
        className="flex min-h-[44px] w-20 flex-col items-center justify-center space-y-1 text-gray-600 transition-colors hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400"
      >
        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M4 2a2 2 0 00-2 2v11a3 3 0 106 0V4a2 2 0 00-2-2H4zm1 14a1 1 0 100-2 1 1 0 000 2zm5-1.757l4.9-4.9a2 2 0 000-2.828L13.485 5.1a2 2 0 00-2.828 0L10 5.757v8.486zM16 18H9.071l6-6H16a2 2 0 012 2v2a2 2 0 01-2 2z" clipRule="evenodd" />
        </svg>
        <span className="text-xs">颜色</span>
      </button>

      {/* 定位 */}
      <button
        onClick={onLocate}
        className="flex min-h-[44px] w-20 flex-col items-center justify-center space-y-1 text-gray-600 transition-colors hover:text-green-600 dark:text-gray-300 dark:hover:text-green-400"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <span className="text-xs">定位</span>
      </button>

      {/* 设置（手机）：计时与暂停已经挪到顶部施工条，这一格让给「引导 / 显示」的入口。
          桌面维持原来的计时格，视觉零变化。 */}
      <button
        onClick={onSettings}
        className="flex min-h-[44px] w-20 flex-col items-center justify-center space-y-1 text-gray-600 transition-colors hover:text-blue-600 dark:text-gray-300 dark:hover:text-blue-400 lg:hidden"
      >
        <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
        <span className="text-xs">设置</span>
      </button>

      {/* 计时器/暂停（桌面） */}
      <button
        onClick={onPause}
        className={`hidden lg:flex min-h-[44px] w-20 flex-col items-center justify-center space-y-1 transition-colors ${
          isPaused
            ? 'text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300'
            : 'text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300'
        }`}
      >
        {isPaused ? (
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
          </svg>
        ) : (
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zM7 8a1 1 0 012 0v4a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v4a1 1 0 102 0V8a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
        )}
        <span className="text-xs font-mono">{elapsedTime}</span>
      </button>
    </div>
  );
};

export default ToolBar;