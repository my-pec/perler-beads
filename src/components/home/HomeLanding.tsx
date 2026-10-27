'use client';

import React from 'react';

export type HomeLandingProps = {
  brandName: string;
  brandProduct: string;
  brandEdition?: string;
  tagline: string;
  mardCount: number;
  isMounted: boolean;
  onPickFile: () => void;
  onDrop: React.DragEventHandler<HTMLDivElement>;
  onDragOver: React.DragEventHandler<HTMLDivElement>;
  showBlankRatios: boolean;
  onToggleBlankRatios: () => void;
  presets: { key: string; label: string; w: number; h: number }[];
  onCreateBlank: (w: number, h: number) => void;
  onOpenShareImport: () => void;
  onOpenCloudList: () => void;
  onOpenAccount: () => void;
  /** 打开「反馈与建议」弹窗（游客也能提交，不需要登录） */
  onOpenFeedback: () => void;
  hasAccount: boolean;
};

/** 左侧装饰像素画：字符 -> Tailwind 背景色（对齐 2.0 首页"像素画"观感，图案自绘） */
const ART_COLORS: Record<string, string> = {
  R: 'bg-[#e8101c]',                        // 伞面：比 red-500 更实更饱和的红
  D: 'bg-[#a3081a]',                        // 伞布下沿（内侧暗红）
  W: 'bg-zinc-300 dark:bg-zinc-200',        // 伞面上的白点（比卡片底稍深，浅色模式也看得见）
  k: 'bg-black dark:bg-zinc-500',           // 描边：浅色模式纯黑；暗色模式提亮，免得糊在背景里
  K: 'bg-black dark:bg-zinc-500',           // 伞尖 / 伞柄 / 挂钩
};

// 一顶红底白点伞：伞尖 + 半圆伞面 + 暗红下沿 + 伞柄挂钩（17×16）
// 由 verify/home-umbrella-art.cjs 参数化栅格化生成，改参数即可重排。
const ART_ROWS: string[] = [
  '........K........', '........K........',
  '.....kkkKkkk.....', '....kRRWWRRRk....',
  '...kRRRWWRRRRk...', '..kRWWRRRRRWWRk..',
  '.kRRWWRRRRRWWRRk.', '.kRRRWWRRWWRRRRk.',
  '.kRRRWWRRWWRRRRk.', 'kDDDDDDDDDDDDDDDk',
  '.kkkkkkkKkkkkkkk.', '........K........',
  '........K........', '........K.K......',
  '........K.K......', '........KKK......',
];

const ART_COLS = 17;

export default function HomeLanding(props: HomeLandingProps) {
  const {
    brandName,
    brandProduct,
    brandEdition,
    tagline,
    mardCount,
    isMounted,
    onPickFile,
    onDrop,
    onDragOver,
    showBlankRatios,
    onToggleBlankRatios,
    presets,
    onCreateBlank,
    onOpenShareImport,
    onOpenCloudList,
    onOpenAccount,
    onOpenFeedback,
    hasAccount,
  } = props;

  // 信息卡片由同一份数据渲染到两处（桌面常显 / 移动端折叠），避免文案两处漂移
  const infoCards = [
    <div
      key="cloud"
      className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"
    >
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">云端图纸</h3>
      <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
        登录后可以把图纸存到云端，换设备也能接着改。
      </p>
      <div className="mt-3 flex gap-2">
        <button
          onClick={onOpenCloudList}
          className="flex min-h-[40px] flex-1 items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-200"
        >
          我的图纸
        </button>
        <button
          onClick={onOpenAccount}
          className="flex min-h-[40px] flex-1 items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 hover:border-pink-300 hover:text-pink-600 dark:border-gray-600 dark:text-gray-200"
        >
          {hasAccount ? '账号' : '登录 / 注册'}
        </button>
      </div>
    </div>,
    <div
      key="privacy"
      className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"
    >
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">素材隐私</h3>
      <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        图片的读取、取色、生成和导出全部在你的浏览器里完成，不会上传服务器。只有你主动点「保存到云端」时，图纸的网格数据才会存进自己的账号。
      </p>
    </div>,
    <div
      key="feedback"
      className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800"
    >
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">反馈与建议</h3>
      <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        遇到问题或有想法，直接告诉管理员。<span className="font-medium text-gray-700 dark:text-gray-200">不需要登录</span>，
        可以附截图。内容只有管理员能看到，不会公开。
      </p>
      <button
        onClick={onOpenFeedback}
        className="mt-3 flex min-h-[40px] w-full items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 hover:border-pink-300 hover:text-pink-600 dark:border-gray-600 dark:text-gray-200"
      >
        写一条反馈
      </button>
    </div>,
  ];

  return (
    <section className="mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-6 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,340px)] lg:gap-8">
      {/* 左：像素画装饰（移动端小尺寸居中，桌面端大尺寸居左） */}
      <div className="flex items-center justify-center">
        <div className="rounded-2xl bg-white/70 p-3 shadow-lg ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10 lg:rounded-3xl lg:p-6 lg:shadow-xl">
          <div className="flex flex-col gap-1">
            {ART_ROWS.map((row, ri) => (
              <div key={ri} className="flex gap-1">
                {Array.from(row.padEnd(ART_COLS, '.')).slice(0, ART_COLS).map((ch, ci) => (
                  <span
                    key={ci}
                    className={`h-1.5 w-1.5 rounded-[2px] lg:h-2.5 lg:w-2.5 ${
                      ART_COLORS[ch] ?? 'bg-transparent'
                    }`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 中：品牌 hero + 上传区（按钮与拖放合并，避免移动端两个重复入口）+ 文字链 + 色板 */}
      <div className="text-center lg:text-left">
        <h1 className="text-3xl font-black tracking-tight text-gray-900 sm:text-4xl lg:text-5xl dark:text-white">
          {brandName}
        </h1>
        <p className="mt-2 text-sm font-medium text-gray-500 dark:text-gray-400">
          {brandProduct}
          {brandEdition ? ` · ${brandEdition}` : ''}
        </p>
        <p className="mt-1 text-sm text-gray-400 dark:text-gray-500">{tagline}</p>

        {/* 上传入口：一个区域同时承担「点击」与「拖放」，移动端不再多占一屏面积 */}
        <div
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragEnter={onDragOver}
          className={`mt-5 rounded-xl border-2 border-dashed p-3 transition-colors lg:mt-6 lg:max-w-xs lg:p-4 ${
            isMounted
              ? 'border-gray-300 hover:border-orange-300 hover:bg-orange-50/40 dark:border-gray-600 dark:hover:border-orange-500/60 dark:hover:bg-gray-700/40'
              : 'border-gray-200 dark:border-gray-700'
          }`}
        >
          <button
            type="button"
            onClick={onPickFile}
            disabled={!isMounted}
            className="h-12 w-full rounded-lg bg-orange-500 px-6 text-sm font-semibold text-white shadow-lg shadow-orange-500/30 transition-colors hover:bg-orange-600 disabled:cursor-wait disabled:opacity-60"
          >
            上传图片 / 导入底稿
          </button>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
            或把图片拖到这里 · 支持 JPG / PNG / GIF / CSV
          </p>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-500 lg:mt-5 lg:justify-start dark:text-gray-400">
          <button
            onClick={onToggleBlankRatios}
            className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] transition-colors hover:text-orange-600 dark:hover:text-orange-400"
          >
            空白画布创建
          </button>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <a href="/gallery" className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] transition-colors hover:text-orange-600 dark:hover:text-orange-400">
            社区画廊
          </a>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <button
            onClick={onOpenShareImport}
            className="relative after:absolute after:inset-x-0 after:-inset-y-3 after:content-[''] transition-colors hover:text-orange-600 dark:hover:text-orange-400"
          >
            分享码导入
          </button>
        </div>
        <div className="mt-1 text-xs text-gray-400 dark:text-gray-500">色板 MARD · {mardCount} 色</div>

        {showBlankRatios && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 lg:justify-start dark:border-gray-700 dark:bg-gray-800/60">
            <span className="px-1 text-xs text-gray-500 dark:text-gray-400">选择画布比例</span>
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => onCreateBlank(preset.w, preset.h)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-700 transition-colors hover:border-orange-300 hover:text-orange-600 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:border-orange-500/60 dark:hover:text-orange-300"
              >
                <span className="font-medium">{preset.label}</span>
                <span className="text-[10px] text-gray-400 dark:text-gray-500">
                  {preset.w}×{preset.h}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 右：信息侧栏。桌面常显，移动端折叠，首屏保持简洁 */}
      <aside className="w-full">
        <div className="hidden space-y-3 lg:block">{infoCards}</div>

        <details className="rounded-xl border border-gray-200 bg-white shadow-sm lg:hidden dark:border-gray-700 dark:bg-gray-800">
          <summary className="cursor-pointer list-none px-4 py-3 text-xs font-medium text-gray-600 dark:text-gray-300">
            更多信息（云端图纸 · 素材隐私 · 反馈与建议）
          </summary>
          <div className="space-y-3 px-3 pb-3">{infoCards}</div>
        </details>
      </aside>
    </section>
  );
}
