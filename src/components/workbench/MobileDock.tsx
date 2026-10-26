'use client';

import React from 'react';

/**
 * 手机底部浮卡胶囊（<1024px）。
 *
 * 为什么从「滚到哪高亮哪个」改成「切换面板」：
 * 工作台在手机上锁了视口（h-dvh + overflow-hidden），页面本身不再滚动，
 * 原来的滚动锚点既不会触发也没有意义；而四张设置卡纵向堆在画布下面，
 * 手机上要滚很久才够得着。参考站的做法是底部 64px 胶囊 + 点开一张贴着底栏的浮卡，
 * 画布始终占满，设置按需覆盖。
 *
 * 结构上与参考站一致：inset-x-2 贴边、64 高、4 个 tab 等分 + 右侧主按钮。
 * 宽度预算（320 内容轴 302）：下载 56 + 右间距 6 = 62，剩 240 给 4 个 tab，
 * 每个 57px（≥44 触控线）。原来 tab 带 min-w-[68px] px-3 会挤到 57 以下。
 */

export type DockTab =
  | 'edit'
  | 'adjust'
  | 'colors'
  | 'layers'
  | 'beads'
  | 'guide'
  | 'display'
  | 'preview'
  | 'material'
  | 'shadow'
  | 'backdrop'
  | 'about';

export const DOCK_TAB_LABELS: Record<string, string> = {
  edit: '编辑工具',
  adjust: '出图参数',
  colors: '色板',
  layers: '图层',
  beads: '施工',
  guide: '引导',
  display: '显示',
  preview: '预览',
  material: '材质',
  shadow: '阴影',
  backdrop: '画面',
};

type TabDef = { key: DockTab; label: string; icon: string };

const ICONS: Record<string, string> = {
  edit: 'M4 20h4l10-10a2.8 2.8 0 10-4-4L4 16v4z',
  adjust: 'M4 6h16M4 12h16M4 18h10',
  colors: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  layers: 'M12 3l9 5-9 5-9-5 9-5zm0 9l9 5-9 5-9-5 9-5z',
  beads: 'M6 6h.01M12 6h.01M18 6h.01M6 12h.01M12 12h.01M18 12h.01M6 18h.01M12 18h.01M18 18h.01',
  guide: 'M12 21a9 9 0 100-18 9 9 0 000 18zm3.5-12.5l-2 5-5 2 2-5 5-2z',
  display: 'M4 4h16v16H4zM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16',
  preview: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 100-6 3 3 0 000 6z',
  material: 'M12 3l9 5-9 5-9-5 9-5zm-9 9l9 5 9-5m-18 5l9 5 9-5',
  shadow: 'M3 15h18M6 19h12M9 11h6M12 7v4',
  backdrop: 'M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6',
  about: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 8h.01M11 12h1v4h1',
};

/** 每个模式给哪四个 tab（第一个是本模式的主面板） */
export const dockTabsFor = (mode: 'edit' | 'optimize' | 'preview' | 'beads'): TabDef[] => {
  const about: TabDef = { key: 'about', label: '关于', icon: ICONS.about };
  const layers: TabDef = { key: 'layers', label: '图层', icon: ICONS.layers };
  if (mode === 'edit') {
    return [
      { key: 'edit', label: '工具', icon: ICONS.edit },
      { key: 'colors', label: '色板', icon: ICONS.colors },
      layers,
      about,
    ];
  }
  if (mode === 'preview') {
    // 对齐参考站：预览模式的底栏直接是 材质 / 阴影 / 画面。
    // 原来第一项叫「预览」，和顶栏的模式名重复，而且设置要滚到下方卡片才够得到。
    return [
      { key: 'material', label: '材质', icon: ICONS.material },
      { key: 'shadow', label: '阴影', icon: ICONS.shadow },
      { key: 'backdrop', label: '画面', icon: ICONS.backdrop },
      about,
    ];
  }
  if (mode === 'beads') {
    // 对齐参考站：拼豆模式底栏是 引导 / 显示 / 关于 / 下载。
    // 进度与计时不占 tab —— 它们在画布悬浮条上常驻（见 BeadStatusPill）。
    return [
      { key: 'guide', label: '引导', icon: ICONS.guide },
      { key: 'display', label: '显示', icon: ICONS.display },
      about,
    ];
  }
  return [
    { key: 'adjust', label: '调整', icon: ICONS.adjust },
    { key: 'colors', label: '色彩', icon: ICONS.colors },
    layers,
    about,
  ];
};

interface MobileDockProps {
  mode: 'edit' | 'optimize' | 'preview' | 'beads';
  /** 抽屉当前打开的卡；null = 收起 */
  activeTab: string | null;
  /** 编辑态「色板」是调色盘开关而不是抽屉卡，需要单独的高亮输入 */
  paletteOpen: boolean;
  onTabClick: (key: DockTab) => void;
  onPaletteToggle: () => void;
  onAbout: () => void;
  onDownload: () => void;
}

export default function MobileDock({
  mode,
  activeTab,
  paletteOpen,
  onTabClick,
  onPaletteToggle,
  onAbout,
  onDownload,
}: MobileDockProps) {
  const tabs = dockTabsFor(mode);
  const isEditMode = mode === 'edit';

  return (
    <nav
      aria-label="工作台面板"
      className="fixed inset-x-2 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-30 flex h-16 items-stretch gap-1 rounded-2xl border border-white/60 bg-white/75 px-1 shadow-2xl backdrop-blur-2xl backdrop-saturate-[1.8] dark:border-white/10 dark:bg-gray-900/70 lg:hidden"
    >
      {tabs.map((tab) => {
        // 编辑态的「色板」不是抽屉卡，点了直接开调色盘；其余是抽屉的开关
        const isPalette = isEditMode && tab.key === 'colors';
        const active = isPalette ? paletteOpen : activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              if (tab.key === 'about') {
                onAbout();
                return;
              }
              if (isPalette) {
                onPaletteToggle();
                return;
              }
              onTabClick(tab.key);
            }}
            aria-pressed={active}
            className={`flex min-h-[44px] flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-xl text-[11px] font-medium transition-colors active:bg-gray-900/5 dark:active:bg-white/10 ${
              active
                ? 'text-pink-600 dark:text-pink-400'
                : 'text-gray-500 dark:text-gray-400'
            }`}
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              className="h-5 w-5"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d={tab.icon} />
            </svg>
            <span className="truncate">{tab.label}</span>
          </button>
        );
      })}

      <button
        type="button"
        onClick={onDownload}
        aria-label="下载图纸"
        className="my-1.5 ml-0 mr-0 flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-pink-500 text-[11px] font-medium text-white transition-colors active:bg-pink-600"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          className="h-5 w-5"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16" />
        </svg>
        下载
      </button>
    </nav>
  );
}
