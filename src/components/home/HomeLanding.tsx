'use client';

import React from 'react';

export type HomeLandingProps = {
  brandName: string;
  brandProduct: string;
  brandEdition?: string;
  tagline: string;
  licenseNotice: string;
  sourceLink?: { label: string; href: string };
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
  hasAccount: boolean;
};

/** 左侧装饰像素画：字符 -> Tailwind 背景色（对齐 2.0 首页"像素画"观感，图案自绘） */
const ART_COLORS: Record<string, string> = {
  r: 'bg-rose-400',
  p: 'bg-pink-400',
  o: 'bg-orange-400',
  y: 'bg-yellow-300',
  g: 'bg-green-400',
  t: 'bg-teal-400',
  c: 'bg-cyan-300',
  b: 'bg-blue-400',
  i: 'bg-indigo-400',
  v: 'bg-violet-400',
  m: 'bg-fuchsia-400',
  w: 'bg-white',
};

const ART_ROWS: string[] = [
  '...rrr.ppp..',
  '..rrrrr.ppp.',
  '.rrrrro.oppp',
  '..rrroooyypp',
  '...ooyyyyyy.',
  '..ooyyyyyy..',
  '.ooy.yyy.g..',
  'ooo..yy.gggg',
  '.oo.....gggg',
  '..t....gg...',
  '.tttt.cccc..',
  '..tt..cccc..',
];

const ART_COLS = 12;

export default function HomeLanding(props: HomeLandingProps) {
  const {
    brandName,
    brandProduct,
    brandEdition,
    tagline,
    licenseNotice,
    sourceLink,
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
    hasAccount,
  } = props;

  return (
    <section className="mx-auto grid w-full max-w-[1400px] grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)_minmax(0,340px)]">
      {/* 左：像素画装饰（桌面端展示） */}
      <div className="hidden items-center justify-center lg:flex">
        <div className="rounded-3xl bg-white/70 p-6 shadow-xl ring-1 ring-black/5 dark:bg-white/5 dark:ring-white/10">
          <div className="flex flex-col gap-1.5">
            {ART_ROWS.map((row, ri) => (
              <div key={ri} className="flex gap-1.5">
                {Array.from(row.padEnd(ART_COLS, '.')).slice(0, ART_COLS).map((ch, ci) => (
                  <span
                    key={ci}
                    className={`h-3.5 w-3.5 rounded-[3px] ${ART_COLORS[ch] ?? 'bg-transparent'}`}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 中：品牌 hero + 大 CTA + 文字链 + 色板信息 + 上传区 */}
      <div className="text-center lg:text-left">
        <h1 className="text-4xl font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-pink-500 via-purple-500 to-cyan-400 sm:text-5xl">
          {brandName}
        </h1>
        <p className="mt-2 text-sm font-medium text-gray-500 dark:text-gray-400">
          {brandProduct}
          {brandEdition ? ` · ${brandEdition}` : ''}
        </p>
        <p className="mt-1 text-sm text-gray-400 dark:text-gray-500">{tagline}</p>

        <div className="mt-6 flex flex-col items-center gap-3 lg:items-start">
          <button
            onClick={onPickFile}
            className="h-12 w-full max-w-xs rounded-xl bg-orange-500 px-6 text-sm font-semibold text-white shadow-lg shadow-orange-500/30 transition-colors hover:bg-orange-600 sm:w-auto"
          >
            上传图片 / 导入底稿
          </button>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-gray-500 dark:text-gray-400 lg:justify-start">
            <button onClick={onToggleBlankRatios} className="transition-colors hover:text-orange-600 dark:hover:text-orange-400">
              空白画布创建
            </button>
            <span className="text-gray-300 dark:text-gray-600">·</span>
            <a href="/gallery" className="transition-colors hover:text-orange-600 dark:hover:text-orange-400">
              社区画廊
            </a>
            <span className="text-gray-300 dark:text-gray-600">·</span>
            <button onClick={onOpenShareImport} className="transition-colors hover:text-orange-600 dark:hover:text-orange-400">
              分享码导入
            </button>
          </div>
          <div className="text-xs text-gray-400 dark:text-gray-500">色板 MARD · {mardCount} 色</div>
        </div>

        {/* 拖放 / 点击上传区（保留拖拽与点击选择功能） */}
        <div
          onDrop={onDrop}
          onDragOver={onDragOver}
          onDragEnter={onDragOver}
          onClick={isMounted ? onPickFile : undefined}
          className={`mt-6 flex min-h-[150px] w-full flex-col items-center justify-center rounded-xl border-2 border-dashed p-5 text-center transition-all duration-300 ${
            isMounted
              ? 'cursor-pointer border-gray-300 hover:border-orange-300 hover:bg-orange-50/40 dark:border-gray-600 dark:hover:border-orange-500/60 dark:hover:bg-gray-700/40'
              : 'cursor-wait border-gray-200 dark:border-gray-700'
          }`}
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-gray-400 dark:text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
          </svg>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
            拖放图片到此处，或 <span className="font-medium text-orange-600 dark:text-orange-400">点击选择文件</span>
          </p>
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">支持 JPG / PNG / GIF，或 CSV 数据文件</p>
        </div>

        {showBlankRatios && (
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-lg border border-gray-200 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-800/60 lg:justify-start">
            <span className="px-1 text-xs text-gray-500 dark:text-gray-400">选择画布比例</span>
            {presets.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => onCreateBlank(preset.w, preset.h)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 text-xs text-gray-700 transition-colors hover:border-orange-300 hover:text-orange-600 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-200 dark:hover:border-orange-500/60 dark:hover:text-orange-300"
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

      {/* 右：信息侧栏（我们的内容，非捐赠/非导流） */}
      <aside className="w-full space-y-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">云端图纸</h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">登录后可以把图纸存到云端，换设备也能接着改。</p>
          <div className="mt-3 flex gap-2">
            <button
              onClick={onOpenCloudList}
              className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-200"
            >
              我的图纸
            </button>
            <button
              onClick={onOpenAccount}
              className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-700 hover:border-pink-300 hover:text-pink-600 dark:border-gray-600 dark:text-gray-200"
            >
              {hasAccount ? '账号' : '登录 / 注册'}
            </button>
          </div>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">素材隐私</h3>
          <p className="mt-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            图片的读取、取色、生成和导出全部在你的浏览器里完成，不会上传服务器。只有你主动点「保存到云端」时，图纸的网格数据才会存进自己的账号。
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">留言板</h3>
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            <li>欢迎使用。上传图片、空白画布、画布尺寸、图层和分享码都可以直接在当前页面完成。</li>
            <li>图片处理全程在浏览器里进行；只有你主动保存到云端时，网格数据才会上传。</li>
            <li>遇到问题可以先看「关于与许可」里的来源说明，再回来反馈。</li>
          </ul>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">来源与许可</h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{licenseNotice}</p>
          {sourceLink && (
            <a
              href={sourceLink.href}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-block text-xs text-pink-600 hover:underline dark:text-pink-400"
            >
              查看上游项目
            </a>
          )}
        </div>
      </aside>
    </section>
  );
}
