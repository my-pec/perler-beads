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

/* ────────────────────────── 图标 ────────────────────────── */

const IconUpload = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 15.5V4m0 0L7.75 8.25M12 4l4.25 4.25" />
    <path d="M4 15v3.5A2.5 2.5 0 0 0 6.5 21h11a2.5 2.5 0 0 0 2.5-2.5V15" />
  </svg>
);

const IconGrid = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
  </svg>
);

const IconShare = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 15V4m0 0L8.5 7.5M12 4l3.5 3.5" />
    <path d="M5 12.5v5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5v-5" />
  </svg>
);

const IconGallery = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="15" rx="2.5" />
    <path d="m3.6 16.4 4.2-4.1a1.8 1.8 0 0 1 2.5 0l3 2.9" />
    <path d="m13.4 15 2.3-2.2a1.8 1.8 0 0 1 2.5 0l2.1 2" />
    <circle cx="15.5" cy="9" r="1.4" />
  </svg>
);

const IconCloud = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M7 18.5h10a3.75 3.75 0 0 0 .6-7.45 5.5 5.5 0 0 0-10.62-1.3A4.25 4.25 0 0 0 7 18.5Z" />
  </svg>
);

const IconLock = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4.5" y="10" width="15" height="10.5" rx="2.5" />
    <path d="M8 10V7.5a4 4 0 0 1 8 0V10" />
  </svg>
);

const IconChat = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 11.5a7.6 7.6 0 0 1-8.2 7.58L4.5 20.5l1.5-6.9A7.6 7.6 0 1 1 20.5 11.5Z" />
  </svg>
);

const IconPalette = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.9-.8 1.9-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-1 .8-1.7 1.8-1.7h1.6a4.7 4.7 0 0 0 4.7-4.7c0-3.6-4-6.5-9-6.5Z" />
    <circle cx="7.8" cy="11.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="10.5" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="8" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

const IconMerge = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="7.5" cy="7" r="3" />
    <circle cx="7.5" cy="17" r="3" />
    <circle cx="16.5" cy="12" r="3" />
    <path d="m10.4 8.4 3.2 2.2M10.4 15.6l3.2-2.2" />
  </svg>
);

const IconDownload = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 4v10m0 0 3.5-3.5M12 14l-3.5-3.5" />
    <path d="M4.5 17v1.5A2.5 2.5 0 0 0 7 21h10a2.5 2.5 0 0 0 2.5-2.5V17" />
  </svg>
);

const IconShield = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3.2 5 6v5.3c0 4.3 2.9 8.1 7 9.3 4.1-1.2 7-5 7-9.3V6l-7-2.8Z" />
    <path d="m9.2 12 2 2 3.6-3.8" />
  </svg>
);

/* ────────────────────────── 左侧像素画装饰 ────────────────────────── */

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

/** 卡片统一样式：右侧信息栏与功能条共用，避免三处卡片长得不一样 */
const CARD_BASE =
  'rounded-2xl border border-gray-200/80 bg-white/85 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-12px_rgba(0,0,0,0.12)] backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.04]';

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

  /* 三个快捷入口：功能与原来的「空白画布创建 · 社区画廊 · 分享码导入」完全一致，
     只是从一行文字链接改成带图标的卡片。 */
  type QuickAction = {
    key: string;
    title: string;
    desc: string;
    icon: React.ReactNode;
    active: boolean;
    /** 站内链接走 <a>，其余走 <button>；两者互斥。 */
    href?: string;
    onClick?: () => void;
  };

  const quickActions: QuickAction[] = [
    {
      key: 'blank',
      title: '空白画布',
      desc: '手动起稿，按比例开',
      icon: <IconGrid />,
      onClick: onToggleBlankRatios,
      active: showBlankRatios,
    },
    {
      key: 'share',
      title: '分享码导入',
      desc: '用分享码还原图纸',
      icon: <IconShare />,
      onClick: onOpenShareImport,
      active: false,
    },
    {
      key: 'gallery',
      title: '社区画廊',
      desc: '看看别人做的成品',
      icon: <IconGallery />,
      href: '/gallery',
      active: false,
    },
  ];

  /* 能力说明条：纯展示，不带任何交互 */
  const highlights = [
    {
      key: 'palette',
      icon: <IconPalette />,
      title: '智能色板',
      desc: `${mardCount} 色 MARD 全表，兼容 COCO / 漫漫 / 盼盼 / 咪小窝`,
      tone: 'text-rose-500 dark:text-rose-400',
      glow: 'from-rose-500/15',
    },
    {
      key: 'merge',
      icon: <IconMerge />,
      title: '同色合并',
      desc: '相似色自动并色，零散杂色一键清理',
      tone: 'text-amber-500 dark:text-amber-400',
      glow: 'from-amber-500/15',
    },
    {
      key: 'export',
      icon: <IconDownload />,
      title: '图纸导出',
      desc: '带色号的 PNG 图纸 + 各色用量采购清单',
      tone: 'text-sky-500 dark:text-sky-400',
      glow: 'from-sky-500/15',
    },
    {
      key: 'privacy',
      icon: <IconShield />,
      title: '本地处理',
      desc: '取色与生成全在浏览器完成，图片不上传',
      tone: 'text-violet-500 dark:text-violet-400',
      glow: 'from-violet-500/15',
    },
  ];

  /* 信息卡片由同一份数据渲染到两处（桌面常显 / 移动端折叠），避免文案两处漂移 */
  const infoCards = [
    <div key="cloud" className={`${CARD_BASE} p-4`}>
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
          <IconCloud />
        </span>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">云端图纸</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        登录后可以把图纸存到云端，换设备也能接着改。
      </p>
      <div className="mt-3 flex gap-2">
        <button
          onClick={onOpenCloudList}
          className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-gray-200 bg-white/70 text-xs font-medium text-gray-700 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:border-blue-400/60 dark:hover:bg-blue-400/10 dark:hover:text-blue-300"
        >
          我的图纸
        </button>
        <button
          onClick={onOpenAccount}
          className="flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-gray-200 bg-white/70 text-xs font-medium text-gray-700 transition-colors hover:border-pink-300 hover:bg-pink-50/60 hover:text-pink-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:border-pink-400/60 dark:hover:bg-pink-400/10 dark:hover:text-pink-300"
        >
          {hasAccount ? '账号' : '登录 / 注册'}
        </button>
      </div>
    </div>,
    <div key="privacy" className={`${CARD_BASE} p-4`}>
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400">
          <IconLock />
        </span>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">素材隐私</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        图片的读取、取色、生成和导出全部在你的浏览器里完成，不会上传服务器。只有你主动点「保存到云端」时，图纸的网格数据才会存进自己的账号。
      </p>
    </div>,
    <div key="feedback" className={`${CARD_BASE} p-4`}>
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-pink-500/10 text-pink-600 dark:text-pink-400">
          <IconChat />
        </span>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">反馈与建议</h3>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
        遇到问题或有想法，直接告诉管理员。<span className="font-medium text-gray-700 dark:text-gray-200">不需要登录</span>，
        可以附截图。内容只有管理员能看到，不会公开。
      </p>
      <button
        onClick={onOpenFeedback}
        className="mt-3 flex min-h-[40px] w-full items-center justify-center rounded-xl border border-gray-200 bg-white/70 text-xs font-medium text-gray-700 transition-colors hover:border-pink-300 hover:bg-pink-50/60 hover:text-pink-600 dark:border-white/10 dark:bg-white/5 dark:text-gray-200 dark:hover:border-pink-400/60 dark:hover:bg-pink-400/10 dark:hover:text-pink-300"
      >
        写一条反馈
      </button>
    </div>,
  ];

  return (
    <section className="relative isolate mx-auto w-full max-w-[1400px]">
      {/* 背景光晕：纯装饰，isolate 让它压在自己这层的背景之下，不会盖住文字 */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-24 top-1/4 h-72 w-72 rounded-full bg-rose-400/20 blur-3xl dark:bg-rose-500/10" />
        <div className="absolute -right-20 top-0 h-72 w-72 rounded-full bg-sky-400/20 blur-3xl dark:bg-sky-500/10" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-amber-300/20 blur-3xl dark:bg-amber-500/10" />
      </div>

      {/* 上半区：左装饰 + 中 hero + 右信息栏。
          items-start：桌面端三栏顶对齐，右侧信息栏不再因为内容多而被「顶到中间」；
          移动端回到 items-center，装饰画和文案居中排布。 */}
      <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,340px)] lg:items-start lg:gap-10">
        {/* 左：像素画装饰（移动端小尺寸居中，桌面端大尺寸居左） */}
        <div className="flex items-center justify-center lg:justify-start lg:pt-2">
          <div className="relative">
            {/* 卡片背后的柔光 */}
            <div
              aria-hidden="true"
              className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-rose-400/25 via-orange-300/15 to-sky-400/20 blur-2xl dark:from-rose-500/15 dark:via-orange-400/10 dark:to-sky-500/15"
            />
            <div
              className="animate-float rounded-3xl border border-white/70 bg-white/80 p-4 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.28)] ring-1 ring-black/[0.04] backdrop-blur-sm motion-reduce:animate-none dark:border-white/10 dark:bg-white/[0.06] dark:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.6)] lg:rounded-[2rem] lg:p-7"
            >
              <div className="flex flex-col gap-1">
                {ART_ROWS.map((row, ri) => (
                  <div key={ri} className="flex gap-1">
                    {Array.from(row.padEnd(ART_COLS, '.')).slice(0, ART_COLS).map((ch, ci) => (
                      <span
                        key={ci}
                        className={`h-2 w-2 rounded-[2px] lg:h-3 lg:w-3 ${
                          ART_COLORS[ch] ?? 'bg-transparent'
                        }`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            {/* 装饰下方的小标签：让左栏不是「一块孤零零的方块」 */}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5 lg:justify-start">
              <span className="rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-medium text-gray-500 backdrop-blur-sm dark:bg-white/5 dark:text-gray-400">
                {mardCount} 色标准色板
              </span>
              <span className="rounded-full bg-white/70 px-2.5 py-1 text-[10px] font-medium text-gray-500 backdrop-blur-sm dark:bg-white/5 dark:text-gray-400">
                5 套店家色号
              </span>
            </div>
          </div>
        </div>

        {/* 中：品牌 hero + 上传区（按钮与拖放合并，避免移动端两个重复入口）+ 快捷入口 */}
        <div className="text-center lg:text-left">
          {/* 品牌名 + 品类词 */}
          <div className="inline-flex items-center gap-2 rounded-full border border-gray-200/80 bg-white/70 px-3 py-1 text-[11px] font-medium text-gray-500 backdrop-blur-sm dark:border-white/10 dark:bg-white/5 dark:text-gray-400">
            <span className="grid grid-cols-2 gap-[2px]">
              <span className="h-1.5 w-1.5 rounded-full bg-pink-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
            </span>
            像素画 · 拼豆 · 图纸导出
          </div>

          <h1 className="mt-3 bg-gradient-to-br from-pink-500 via-orange-500 to-sky-500 bg-clip-text text-4xl font-black tracking-tight text-transparent dark:from-pink-400 dark:via-orange-400 dark:to-sky-400 sm:text-5xl lg:text-6xl">
            {brandName}
          </h1>
          <p className="mt-2 text-sm font-semibold text-gray-700 dark:text-gray-200">
            {brandProduct}
            {brandEdition ? ` · ${brandEdition}` : ''}
          </p>
          <p className="mt-1 text-sm text-gray-400 dark:text-gray-500">{tagline}</p>

          {/* 上传入口：一个区域同时承担「点击」与「拖放」，移动端不再多占一屏面积 */}
          <div
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragEnter={onDragOver}
            className={`group mt-6 rounded-2xl border-2 border-dashed p-4 transition-all lg:mt-7 lg:max-w-sm lg:p-5 ${
              isMounted
                ? 'border-gray-300 hover:-translate-y-0.5 hover:border-orange-300 hover:bg-orange-50/50 hover:shadow-[0_12px_32px_-16px_rgba(249,115,22,0.45)] dark:border-gray-600 dark:hover:border-orange-500/60 dark:hover:bg-orange-500/[0.07]'
                : 'border-gray-200 dark:border-gray-700'
            }`}
          >
            <button
              type="button"
              onClick={onPickFile}
              disabled={!isMounted}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-500 to-rose-500 px-6 text-sm font-semibold text-white shadow-lg shadow-orange-500/25 transition-all hover:from-orange-600 hover:to-rose-600 hover:shadow-xl hover:shadow-orange-500/35 active:translate-y-px disabled:cursor-wait disabled:opacity-60"
            >
              <span className="text-white/90 [&>svg]:h-5 [&>svg]:w-5">
                <IconUpload />
              </span>
              上传图片 / 导入底稿
            </button>
            <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
              或把图片拖到这里 · 支持 JPG / PNG / GIF / CSV
            </p>
          </div>

          {/* 快捷入口：原来是一行文字链接，现在换成带图标的卡片（功能不变） */}
          <div className="mt-4 grid grid-cols-3 gap-2 lg:max-w-sm">
            {quickActions.map((action) => {
              const inner = (
                <>
                  <span
                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition-colors [&>svg]:h-4 [&>svg]:w-4 ${
                      action.active
                        ? 'bg-orange-500/15 text-orange-600 dark:text-orange-400'
                        : 'bg-gray-100 text-gray-500 group-hover:bg-orange-500/12 group-hover:text-orange-600 dark:bg-white/10 dark:text-gray-400 dark:group-hover:text-orange-400'
                    }`}
                  >
                    {action.icon}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-xs font-semibold text-gray-800 dark:text-gray-100">
                      {action.title}
                    </span>
                    <span className="mt-0.5 hidden truncate text-[11px] text-gray-400 dark:text-gray-500 sm:block">
                      {action.desc}
                    </span>
                  </span>
                </>
              );
              const cls =
                'group flex min-h-[56px] items-center gap-2.5 rounded-xl border border-gray-200/80 bg-white/70 px-3 py-2 text-left transition-all hover:-translate-y-0.5 hover:border-orange-200 hover:bg-white hover:shadow-[0_10px_24px_-14px_rgba(0,0,0,0.25)] dark:border-white/10 dark:bg-white/[0.04] dark:hover:border-orange-400/40 dark:hover:bg-white/[0.08]';
              return action.href ? (
                <a key={action.key} href={action.href} className={cls}>
                  {inner}
                </a>
              ) : (
                <button
                  key={action.key}
                  type="button"
                  onClick={action.onClick}
                  className={cls}
                >
                  {inner}
                </button>
              );
            })}
          </div>

          {/* 画布比例（点「空白画布」后展开） */}
          {showBlankRatios && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-orange-200/80 bg-orange-50/60 p-3 lg:justify-start dark:border-orange-500/25 dark:bg-orange-500/[0.07]">
              <span className="px-1 text-xs font-medium text-gray-600 dark:text-gray-300">选择画布比例</span>
              {presets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onCreateBlank(preset.w, preset.h)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-3 text-xs text-gray-700 shadow-sm transition-colors hover:border-orange-300 hover:text-orange-600 dark:border-white/10 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:border-orange-500/60 dark:hover:text-orange-300"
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

          <details className={`${CARD_BASE} overflow-hidden lg:hidden`}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-medium text-gray-600 dark:text-gray-300">
              更多信息
              <span className="text-gray-300 dark:text-gray-600">云端图纸 · 素材隐私 · 反馈与建议</span>
            </summary>
            <div className="space-y-3 px-3 pb-3">{infoCards}</div>
          </details>
        </aside>
      </div>

      {/* 下半区：能力说明条，桌面四列 / 平板两列 / 手机两列。纯展示，无交互。 */}
      <div className="mt-8 grid grid-cols-2 gap-2 lg:mt-10 lg:grid-cols-4 lg:gap-4">
        {highlights.map((item) => (
          <div
            key={item.key}
            className="group relative overflow-hidden rounded-2xl border border-gray-200/80 bg-white/70 p-3.5 backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_12px_28px_-16px_rgba(0,0,0,0.25)] dark:border-white/10 dark:bg-white/[0.04] dark:hover:bg-white/[0.08] lg:p-4"
          >
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full bg-gradient-to-br ${item.glow} to-transparent opacity-0 blur-xl transition-opacity group-hover:opacity-100`}
            />
            <span
              className={`relative inline-grid h-9 w-9 place-items-center rounded-xl bg-gray-50 [&>svg]:h-[18px] [&>svg]:w-[18px] dark:bg-white/10 ${item.tone}`}
            >
              {item.icon}
            </span>
            <h3 className="relative mt-2.5 text-sm font-semibold text-gray-800 dark:text-gray-100">
              {item.title}
            </h3>
            <p className="relative mt-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
              {item.desc}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
