'use client';

import React from 'react';
import InstallPWA from '../InstallPWA';
import styles from './HomeLanding.module.css';

export type HomeLandingProps = {
  brandName: string;
  brandProduct: string;
  brandEdition?: string;
  tagline: string;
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
  /** 打开「赞赏支持」弹层（微信赞赏码，不接支付） */
  onOpenDonation: () => void;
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

const IconCup = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6.6 8h10.8l-1.25 11.1a2 2 0 0 1-2 1.78h-4.3a2 2 0 0 1-2-1.78L6.6 8Z" />
    <path d="M7.2 12.6h9.6" />
    <path d="M13.6 8 16.2 3.2" />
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

/** 苹果式「玻璃」材质：半透明白底 + 长模糊 + 顶部高光 + 大范围柔化投影。
    描边用极淡的灰而不是白，否则压在纯白页面上完全看不见边界。
    只负责材质不含圆角，圆角由各块自己定，避免同一屏出现两种质感。 */
const GLASS =
  'border border-gray-900/[0.07] bg-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.85),0_16px_40px_-24px_rgba(15,23,42,0.35)] backdrop-blur-xl ' +
  'dark:border-white/[0.12] dark:bg-white/[0.05] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_40px_-24px_rgba(0,0,0,0.75)]';

/** 卡片统一样式：右侧信息栏与移动端「更多信息」折叠条共用 */
const CARD_BASE = `${GLASS} rounded-3xl`;

/** 卡内次级按钮：细描边 + 半透明底，hover 只提亮表面，不再换成蓝/粉，
    颜色留给「状态」用（例如空白画布展开时的高亮）。 */
const BTN_SUBTLE =
  'flex min-h-[40px] items-center justify-center rounded-2xl border border-gray-900/10 bg-white/60 text-xs font-medium text-gray-700 transition-colors hover:bg-white/90 active:bg-white/70 dark:border-white/10 dark:bg-white/[0.06] dark:text-gray-200 dark:hover:bg-white/[0.12]';

export default function HomeLanding(props: HomeLandingProps) {
  const {
    brandName,
    brandProduct,
    brandEdition,
    tagline,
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
    onOpenDonation,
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
          className={`${BTN_SUBTLE} flex-1`}
        >
          我的图纸
        </button>
        <button
          onClick={onOpenAccount}
          className={`${BTN_SUBTLE} flex-1`}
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
        className={`${BTN_SUBTLE} mt-3 w-full`}
      >
        写一条反馈
      </button>
    </div>,
  ];

  return (
    <section className={`${styles.home} relative isolate mx-auto w-full max-w-[1400px]`} data-home-landing>
      {/* 背景光晕：纯装饰。2026-10-28 改成 fixed 铺满整个视口 ——
          原来是 absolute inset-0，被外层 p-4 容器的内容盒裁住，四周会露出白边，
          看上去像一张彩色卡片贴在页面上。fixed 之后跟着视口走（手机首页不锁滚动，
          滚动时背景也不会跑）。isolate 让它压在自己这层背景之下，不会盖住文字。 */}
      <div aria-hidden="true" className={`${styles.ambient} pointer-events-none fixed inset-0 -z-10 overflow-hidden`}>
        {/* 打底一层很淡的三色渐变：只有三团光晕的话，视口四角（尤其左下）会留纯白，
            看上去仍然像「没铺满」。这层保证任意角落都有底色，光晕只负责层次。 */}
        <div className="absolute inset-0 bg-gradient-to-br from-rose-100/70 via-amber-50/50 to-sky-100/70 dark:from-rose-900/25 dark:via-gray-900/10 dark:to-sky-900/25" />
        <div className="absolute -left-24 top-8 h-96 w-96 rounded-full bg-rose-300/40 blur-3xl dark:bg-rose-500/10" />
        <div className="absolute -right-24 -top-10 h-[26rem] w-[26rem] rounded-full bg-sky-300/35 blur-3xl dark:bg-sky-500/10" />
        <div className="absolute -bottom-16 left-1/3 h-80 w-[28rem] rounded-full bg-amber-200/45 blur-3xl dark:bg-amber-500/10" />
      </div>

      {/* 上半区：左装饰 + 中 hero + 右信息栏。
          items-start：桌面端三栏顶对齐，右侧信息栏不再因为内容多而被「顶到中间」；
          移动端回到 items-center，装饰画和文案居中排布。 */}
      <div className={`${styles.layout} grid grid-cols-1 items-center gap-7 lg:grid-cols-[minmax(0,320px)_minmax(0,1fr)_minmax(0,340px)] lg:items-start lg:gap-10`}>
        {/* 手机端让像素伞独立居中展示；不改变原有点阵及桌面布局。 */}
        <div className={`${styles.umbrella} flex items-center justify-center lg:justify-start lg:pt-2`} role="img" aria-label="红色白点像素伞">
          <div className={`${styles.pixels} animate-float flex flex-col gap-1 motion-reduce:animate-none`}>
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

        {/* 中：品牌 hero + 上传区（按钮与拖放合并，避免移动端两个重复入口）+ 快捷入口 */}
        <div className={`${styles.hero} text-center lg:text-left`}>
          {/* 品牌名 + 品类词 */}
          <div className={`${styles.badge} ${GLASS} inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium text-gray-500 dark:text-gray-400`}>
            <span className="grid grid-cols-2 gap-[2px]">
              <span className="h-1.5 w-1.5 rounded-full bg-pink-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
              <span className="h-1.5 w-1.5 rounded-full bg-violet-400" />
            </span>
            像素画 · 拼豆 · 图纸导出
          </div>

          <h1 className={`${styles.title} mt-3 bg-gradient-to-br from-pink-500 via-orange-500 to-sky-500 bg-clip-text text-4xl font-black tracking-tight text-transparent dark:from-pink-400 dark:via-orange-400 dark:to-sky-400 sm:text-5xl lg:text-6xl`}>
            <span className={styles.desktopCopy}>{brandName}</span>
            <span className={styles.mobileCopy}>让喜欢，有形状。</span>
          </h1>
          <p className={`${styles.product} mt-2 text-sm font-semibold text-gray-700 dark:text-gray-200`}>
            {brandProduct}
            {brandEdition ? ` · ${brandEdition}` : ''}
          </p>
          <p className={`${styles.tagline} mt-1 text-sm text-gray-500 dark:text-gray-400`}>
            <span className={styles.desktopCopy}>{tagline}</span>
            <span className={styles.mobileCopy}>一张照片，一份专属拼豆图纸。</span>
          </p>

          {/* 上传入口：一个区域同时承担「点击」与「拖放」。
              2026-10-28：去掉下面那行「或把图片拖到这里 · 支持 JPG / PNG / GIF / CSV」——
              手机上拖放本来就用不了，格式说明对用户也没信息量，只让卡片变高、把首屏挤满。 */}
          <div
            onDrop={onDrop}
            onDragOver={onDragOver}
            onDragEnter={onDragOver}
            className={`${styles.upload} ${GLASS} mt-6 rounded-[28px] p-3 transition-colors hover:bg-white/75 lg:mt-7 lg:max-w-sm lg:p-4 dark:hover:bg-white/[0.08] ${
              isMounted ? '' : 'opacity-70'
            }`}
          >
            <button
              type="button"
              onClick={onPickFile}
              disabled={!isMounted}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-gray-900/10 bg-white/85 px-6 text-[15px] font-semibold text-gray-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_14px_30px_-18px_rgba(15,23,42,0.55)] backdrop-blur-xl transition-[background-color,border-color,box-shadow] hover:border-gray-900/20 hover:bg-white active:bg-gray-100/80 disabled:cursor-wait disabled:opacity-40"
            >
              <span className="text-gray-500 [&>svg]:h-5 [&>svg]:w-5">
                <IconUpload />
              </span>
              <span className={styles.desktopCopy}>上传图片 / 导入底稿</span>
              <span className={styles.mobileCopy}>上传图片</span>
              <svg className={styles.uploadArrow} width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5" /></svg>
            </button>
          </div>

          {/* 快捷入口：原来是一行文字链接，现在换成带图标的卡片（功能不变） */}
          <div className={`${styles.quickActions} mt-4 grid grid-cols-3 gap-2 lg:max-w-sm`}>
            {quickActions.map((action) => {
              const inner = (
                <>
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-xl transition-colors [&>svg]:h-3.5 [&>svg]:w-3.5 ${
                      action.active
                        ? 'bg-orange-500/15 text-orange-600 dark:bg-orange-400/15 dark:text-orange-400'
                        : 'bg-gray-900/5 text-gray-500 group-hover:bg-gray-900/10 group-hover:text-gray-700 dark:bg-white/10 dark:text-gray-400 dark:group-hover:bg-white/15 dark:group-hover:text-gray-200'
                    }`}
                  >
                    {action.icon}
                  </span>
                  <span className="min-w-0 flex-1 text-left">
                    {/* 390px 屏三栏时每张卡只有 ~117px，12px 字号会被截成「空白画…」，
                        手机上降到 11px 并给够行高，四个字刚好排得下 */}
                    <span className="block whitespace-nowrap text-[11px] font-semibold text-gray-800 sm:text-xs dark:text-gray-100">
                      {action.title}
                    </span>
                    <span className="mt-0.5 hidden truncate text-[11px] text-gray-400 dark:text-gray-500 sm:block">
                      {action.desc}
                    </span>
                  </span>
                </>
              );
              const cls = `${GLASS} group flex min-h-[56px] items-center gap-2 rounded-2xl px-2.5 py-2 text-left transition-colors hover:bg-white/75 sm:gap-2.5 sm:px-3 dark:hover:bg-white/[0.09]`;
              return action.href ? (
                <a key={action.key} href={action.href} className={`${styles.desktopGallery} ${cls}`}>
                  {inner}
                </a>
              ) : (
                <button
                  key={action.key}
                  type="button"
                  onClick={action.onClick}
                  aria-expanded={action.key === 'blank' ? showBlankRatios : undefined}
                  aria-controls={action.key === 'blank' ? 'home-blank-ratios' : undefined}
                  className={cls}
                >
                  {inner}
                </button>
              );
            })}
          </div>

          {/* 画布比例（点「空白画布」后展开） */}
          {showBlankRatios && (
            <div id="home-blank-ratios" className={`${styles.ratios} ${GLASS} mt-3 flex flex-wrap items-center justify-center gap-2 rounded-3xl p-3 lg:justify-start`}>
              <span className="px-1 text-xs font-medium text-gray-600 dark:text-gray-300">选择画布比例</span>
              {presets.map((preset) => (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => onCreateBlank(preset.w, preset.h)}
                  className={`${BTN_SUBTLE} gap-1.5 px-3`}
                >
                  <span className="font-medium">{preset.label}</span>
                  <span className="text-[10px] text-gray-400 dark:text-gray-500">
                    {preset.w}×{preset.h}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* 两条"伸手"成一组：360px 以上左右并排（省 60px，社区画廊能进首屏），
              320 这类窄屏退回上下排——实测并排时每张只剩 131px，文字被迫换行，
              行高反而从 62 涨到 96，比堆叠还占地方。
              半宽只有 ~96px 能写字，所以标题压到 4 字：「想要什么、哪里不对」
              这种 9 字句在这里放不下，是文案换短、不是版式让步。
              桌面整组隐藏（.asks 默认 display:none），右侧信息栏本来就有反馈卡。 */}
          <div className={styles.asks}>
            <button type="button" onClick={onOpenFeedback} className={styles.feedbackStrip}>
              <span className={styles.feedbackIcon} aria-hidden="true"><IconChat /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold leading-5">提个建议</span>
                <span className="mt-0.5 block text-xs leading-4">哪里不对也行</span>
              </span>
              <span className={styles.chevron} aria-hidden="true" />
            </button>

            <button type="button" onClick={onOpenDonation} className={styles.donateStrip}>
              <span className={styles.donateIcon} aria-hidden="true"><IconCup /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold leading-5">请喝奶茶</span>
                <span className="mt-0.5 block text-xs leading-4">完全自愿</span>
              </span>
              <span className={styles.chevron} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* 右：信息侧栏。桌面常显，移动端折叠，首屏保持简洁 */}
        <aside className={`${styles.aside} w-full`}>
          <div className={styles.mobileLibrary} aria-label="图纸与灵感">
            <a href="/gallery">
              <span className={styles.rowIcon} aria-hidden="true"><IconGallery /></span>
              <span>社区画廊</span>
              <small>发现新灵感</small>
              <span className={styles.chevron} aria-hidden="true" />
            </a>
            <button type="button" onClick={onOpenCloudList}>
              <span className={styles.rowIcon} aria-hidden="true"><IconCloud /></span>
              <span>我的图纸</span>
              <small>{hasAccount ? '继续创作' : '登录后同步'}</small>
              <span className={styles.chevron} aria-hidden="true" />
            </button>
          </div>
          <div className="hidden space-y-3 lg:block">{infoCards}</div>

          <details className={`${styles.details} ${CARD_BASE} overflow-hidden lg:hidden`}>
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-medium text-gray-600 dark:text-gray-300">
              <span className={styles.desktopCopy}>更多信息</span>
              <span className={styles.mobileCopy}>关于 {brandName}</span>
              <span className={`${styles.desktopCopy} text-gray-300 dark:text-gray-600`}>云端图纸 · 素材隐私 · 反馈与建议</span>
              <span className={`${styles.mobileCopy} ${styles.detailsHint}`}>隐私与反馈 <span className={styles.chevron} aria-hidden="true" /></span>
            </summary>
            <div className="space-y-3 px-3 pb-3">
              {infoCards}
              {/* 手机上原来那颗右下角悬浮的「安装应用」会压住上传卡片，改到这里内联 */}
              <InstallPWA variant="inline" />
            </div>
          </details>
        </aside>
      </div>

    </section>
  );
}
