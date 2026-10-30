'use client';

import React, { useState, useRef, ChangeEvent, DragEvent, useEffect, useMemo, useCallback } from 'react';
import InstallPWA from '../components/InstallPWA';
import HomeLanding from '../components/home/HomeLanding';
import homeStyles from '../components/home/HomeLanding.module.css';
import AccountPanel from '../components/AccountPanel';
import CloudProjectsModal, { type LoadedProject } from '../components/CloudProjectsModal';
import ShareModal from '../components/ShareModal';
import ShareImportModal from '../components/ShareImportModal';
import FeedbackModal from '../components/FeedbackModal';
import { useAccount } from '../hooks/useAccount';
import { serializeGrid, serializeGridData, deserializeGrid, type SaveBundle } from '../lib/project';
import { ApiError, getSharedProject } from '../lib/api';

// 导入像素化工具和类型
import {
  PixelationMode,
  calculatePixelGrid,
  despeckleIslands,
  RgbColor,
  PaletteColor,
  MappedPixel,
  hexToRgb,
  colorDistance,
  findClosestPaletteColor,
  type DespeckleMode
} from '../utils/pixelation';

// 导入新的类型和组件
import { DownloadAction, GridDownloadOptions, WatermarkConfig } from '../types/downloadTypes';
import DownloadSettingsModal, { gridLineColorOptions } from '../components/DownloadSettingsModal';
import CheckInModal from '../components/CheckInModal';
import { brand } from '../config/brand';
import { downloadImage, importCsvData } from '../utils/imageDownloader';
// 匿名使用统计（第一方埋点，落到自己的 D1）。不接第三方，不记图片内容与账号。
// 内部全包 try/catch，接口挂了也不会影响出图。
import { startUsageTracking, usageAction, usageEnter, type UsageModule } from '../lib/usageTracker';

import { 
  colorSystemOptions, 
  convertPaletteToColorSystem, 
  countColorsInSystem,
  getColorKeyByHex,
  getDisplayColorKey,
  getMardToHexMapping,
  sortColorsByHue,
  ColorSystem 
} from '../utils/colorSystemUtils';

// 添加自定义动画样式
const floatAnimation = `
  @keyframes float {
    0% { transform: translateY(0px); }
    50% { transform: translateY(-5px); }
    100% { transform: translateY(0px); }
  }
  .animate-float {
    animation: float 3s ease-in-out infinite;
  }
`;

/** 把时间戳说成「多久之前」，用于草稿恢复提示 */
function formatAgo(ts: number): string {
  const diff = Math.max(0, Date.now() - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  return `${Math.floor(hour / 24)} 天前`;
}

// Helper function for sorting color keys - 保留原有实现，因为未在utils中导出
function sortColorKeys(a: string, b: string): number {  const regex = /^([A-Z]+)(\d+)$/;
  const matchA = a.match(regex);
  const matchB = b.match(regex);

  if (matchA && matchB) {
    const prefixA = matchA[1];
    const numA = parseInt(matchA[2], 10);
    const prefixB = matchB[1];
    const numB = parseInt(matchB[2], 10);

    if (prefixA !== prefixB) {
      return prefixA.localeCompare(prefixB); // Sort by prefix first (A, B, C...)
    }
    return numA - numB; // Then sort by number (1, 2, 10...)
  }
  // Fallback for keys that don't match the standard pattern (e.g., T1, ZG1)
  return a.localeCompare(b);
}

// --- Define available palette key sets ---
// 从colorSystemMapping.json获取所有MARD色号
const mardToHexMapping = getMardToHexMapping();

// Pre-process the FULL palette data once - 使用colorSystemMapping而不是beadPaletteData
const fullBeadPalette: PaletteColor[] = Object.entries(mardToHexMapping)
  .map(([mardKey, hex]) => {
    const rgb = hexToRgb(hex);
    if (!rgb) {
      console.warn(`Invalid hex code "${hex}" for MARD key "${mardKey}". Skipping.`);
      return null;
    }
    // 使用hex值作为key，符合新的架构设计
    return { key: hex, hex, rgb };
  })
  .filter((color): color is PaletteColor => color !== null);

// ++ Add definition for background color keys ++

// 1. 导入新组件
import PixelatedPreviewCanvas from '../components/PixelatedPreviewCanvas';
import GridTooltip from '../components/GridTooltip';
import CustomPaletteEditor from '../components/CustomPaletteEditor';
import FloatingColorPalette from '../components/FloatingColorPalette';
import MagnifierTool from '../components/MagnifierTool';
import MagnifierSelectionOverlay from '../components/MagnifierSelectionOverlay';
import { loadPaletteSelections, savePaletteSelections, presetToSelections, PaletteSelections } from '../utils/localStorageUtils';
import {
  clearDraft,
  isRestoreDeclined,
  loadDraft,
  loadDraftMeta,
  markRestoreDeclined,
  scheduleSave,
  type DraftMeta,
} from '../utils/draftStore';
import { TRANSPARENT_KEY, transparentColorData, recalculateColorStats } from '../utils/pixelEditingUtils';
import AdjustCard from '../components/workbench/AdjustCard';
import ImageEditModal, { type GridAlignment, type ImageEditResult } from '../components/workbench/ImageEditModal';
import InventoryCheckModal from '../components/InventoryCheckModal';
import InventoryPanel from '../components/InventoryPanel';
import ConfirmDialog from '../components/ConfirmDialog';
import ModalGuard from '../components/ModalGuard';
import {
  type Inventory,
  type InventoryCheckResult,
  checkInventory,
  deductInventory,
  inventoryTotal,
  loadInventory,
  saveInventory,
} from '../utils/inventory';
import ColorCard from '../components/workbench/ColorCard';
import LayersCard, { type ReferenceLayer } from '../components/workbench/LayersCard';
import CanvasSizeDialog from '../components/workbench/CanvasSizeDialog';
import CanvasCropOverlay, { type CanvasCropRect } from '../components/workbench/CanvasCropOverlay';
import PreviewSettingsCard from '../components/workbench/PreviewSettingsCard';
import {
  DEFAULT_BEAD_PROJECTION,
  type BeadMaterial,
  type BeadProjection,
  type PreviewBackdrop,
} from '../utils/beadRender';
import { cellKey, computeBeadStats, formatDuration, pickNextColor, sortBeadStats, type BeadGuidanceMode } from '../utils/beadProgress';
import BeadProgressCard from '../components/workbench/BeadProgressCard';
import BeadStatusPill from '../components/workbench/BeadStatusPill';
import BeadPaletteStrip from '../components/workbench/BeadPaletteStrip';
import BeadGuideSheet from '../components/workbench/BeadGuideSheet';
import BeadDisplaySheet from '../components/workbench/BeadDisplaySheet';
import BeadFloatingActions from '../components/workbench/BeadFloatingActions';
import CelebrationAnimation from '../components/CelebrationAnimation';
import Minimap from '../components/workbench/Minimap';
import MobileDock, { DOCK_TAB_LABELS } from '../components/workbench/MobileDock';
import EditToolPanel, {
  STICKER_SELECTED_BLOCKED_TOOLS,
  type EditTool,
} from '../components/workbench/EditToolPanel';
import {
  brushCells,
  floodFillCells,
  lineCells,
  rectCells,
  regionCells,
  selectionSize,
  stickerCells,
  type CellCoord,
  type StickerShape,
  type StickerStyle,
} from '../utils/gridShapes';
import {
  composeGrid,
  createStickerLayer,
  deserializeStickerLayers,
  duplicateStickerLayer,
  moveStickerLayer,
  removeStickerLayer,
  serializeStickerLayers,
  setStickerOpacity,
  toggleStickerLocked,
  toggleStickerVisible,
  updateStickerShape,
  type StickerLayer,
} from '../utils/layers';
import {
  applyChanges,
  diffGrids,
  pushWithLimits,
  type EditEntry,
} from '../utils/editHistory';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useModalCount } from '../hooks/useModalStack';
import {
  applyCanvasPixelSize,
  aspectPresets,
  blankFillFromPalette,
  createBlankGrid,
  resizeGrid,
  clampSide,
  ZOOM_STEP,
  ZOOM_MIN,
  ZOOM_MAX,
  clampZoom,
} from '../utils/canvasOps';
import { fileToReferenceImage } from '../utils/referenceImage';

// 1. 导入新的 DonationModal 组件
import DonationModal from '../components/DonationModal';

export default function Home() {
  // 当前打开的弹窗数：>0 时全局快捷键全部让位给弹窗自己处理
  const modalCount = useModalCount();
  const [originalImageSrc, setOriginalImageSrc] = useState<string | null>(null);
  const [granularity, setGranularity] = useState<number>(50);
  const [granularityInput, setGranularityInput] = useState<string>("50");
  const [similarityThreshold, setSimilarityThreshold] = useState<number>(0);
  const [similarityThresholdInput, setSimilarityThresholdInput] = useState<string>("0");
  // 添加像素化模式状态
  // 2026-10-27：全局中位升为默认。100 网格实测 16.3 色 / 色差 5.56，
  // 原版卡通 49.0 色 / 5.59 —— 用色少 2/3 且色差持平（见 QUANT-EXPERIMENT-2026-10-27.md 第七节）
  const [pixelationMode, setPixelationMode] = useState<PixelationMode>(PixelationMode.MedianCut);
  // 去杂点：默认关闭（会改变原版模式的输出，属于用户可选动作）
  const [despeckleMode, setDespeckleMode] = useState<DespeckleMode>('off');
  
  // 新增：色号系统选择状态
  const [selectedColorSystem, setSelectedColorSystem] = useState<ColorSystem>('MARD');
  
  const [activeBeadPalette, setActiveBeadPalette] = useState<PaletteColor[]>(() => {
      return fullBeadPalette; // 默认使用全部颜色
  });
  // 状态变量：存储被排除的颜色（hex值）
  const [excludedColorKeys, setExcludedColorKeys] = useState<Set<string>>(new Set());
  const [showExcludedColors, setShowExcludedColors] = useState<boolean>(false);
  // 用于记录初始网格颜色（hex值），用于显示排除功能
  const [initialGridColorKeys, setInitialGridColorKeys] = useState<Set<string>>(new Set());
  const [mappedPixelData, setMappedPixelData] = useState<MappedPixel[][] | null>(null);
  const [gridDimensions, setGridDimensions] = useState<{ N: number; M: number } | null>(null);
  // 云端图纸：登录态放这一层，账号面板和云端弹窗共用一份，避免重复请求 /me
  const account = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);
  const [cloudOpen, setCloudOpen] = useState(false);
  const [cloudMode, setCloudMode] = useState<'save' | 'list'>('save');
  const [cloudBundle, setCloudBundle] = useState<SaveBundle | null>(null);
  // 当前画布对应的云端项目 / 分享码：分享时复用同一份，避免重复占额度
  const [currentCloudProjectId, setCurrentCloudProjectId] = useState<string | null>(null);
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isCheckInOpen, setIsCheckInOpen] = useState(false);
  const [isShareImportOpen, setIsShareImportOpen] = useState(false);
  /** 反馈弹窗：游客也能提交，不需要登录 */
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // 顶栏「更多操作」下拉（对齐参考站：色板设置 / 导入 / 下载 / 分享到画廊 / 社区画廊）
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  // 下拉的关闭逻辑原来靠一层 fixed inset-0 的透明遮罩，但顶栏 header 用了 backdrop-blur，
  // 会给 fixed 定位建立 containing block —— 遮罩实际只盖住顶栏那一条，
  // 于是「点页面别处关不掉」，而且还把顶栏的模式切换按钮一起挡住了。
  // 改成 document 级监听：点菜单外关闭、Esc 关闭，并吞掉那一次穿透点击。
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const suppressNextClickRef = useRef(false);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        // 这一次点击是要去「点外面」的，别让它穿透到底下的按钮上
        suppressNextClickRef.current = true;
        setIsMoreMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMoreMenuOpen(false);
    };
    const onClickCapture = (e: MouseEvent) => {
      if (!suppressNextClickRef.current) return;
      suppressNextClickRef.current = false;
      e.stopPropagation();
      e.preventDefault();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('click', onClickCapture, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('click', onClickCapture, true);
    };
  }, [isMoreMenuOpen]);
  const [showMinimap, setShowMinimap] = useState(true);
  const didHandleUrlRef = useRef(false);
  const [colorCounts, setColorCounts] = useState<{ [key: string]: { count: number; color: string } } | null>(null);
  const [totalBeadCount, setTotalBeadCount] = useState<number>(0);
  const [tooltipData, setTooltipData] = useState<{ x: number, y: number, key: string, color: string } | null>(null);
  const [remapTrigger, setRemapTrigger] = useState<number>(0);
  // 「编辑图片」弹窗：裁剪 / 格子对齐。格子对齐会算出照片相对豆子网格的整格偏移。
  const [isImageEditOpen, setIsImageEditOpen] = useState(false);
  const [gridAlignment, setGridAlignment] = useState<GridAlignment | null>(null);
  // 豆库（库存）：登记每个色号还剩多少颗，进入拼豆模式前先做库存预检
  const [inventory, setInventory] = useState<Inventory>({});
  const [inventoryCheck, setInventoryCheck] = useState<InventoryCheckResult | null>(null);
  const [isInventoryPanelOpen, setIsInventoryPanelOpen] = useState(false);
  // 「回到首页」确认框：有作品时点顶栏首页按钮会先问一句，确认才清空
  const [isHomeConfirmOpen, setIsHomeConfirmOpen] = useState(false);
  // 本地草稿：刷新页面后提示「恢复上次作品」。内容是草稿摘要（尺寸/颗数/时间）。
  const [draftPrompt, setDraftPrompt] = useState<DraftMeta | null>(null);
  // 手上有没有作品（有原图或已有网格）：决定顶栏显示哪些内容
  const hasWork = Boolean(originalImageSrc || mappedPixelData);
  // 从云端载入图纸时，不要用合成的原图重新像素化一遍：
  // 否则颜色会被当前色卡再量化一次（换过色卡就会串色），背景也会变成实心白豆。
  const skipNextRemapRef = useRef(false);
  const [isManualColoringMode, setIsManualColoringMode] = useState<boolean>(false);
  // 移动端底部浮卡抽屉：null = 收起；其余值是当前显示的那张卡。
  // 'edit' | 'adjust' | 'colors' | 'layers' | 'beads' | 'preview'
  //
  // 这里替掉了原来的 activeBarTab（滚动锚点高亮 + rAF 监听）。
  // 锁视口之后页面本身不再滚动，window.scroll 永远不触发，那套高亮会一直停在 null，
  // 还要跟新状态抢「谁是当前项」，所以整段删除。卡片的 id 与 scroll-mt-20 保留——
  // 桌面「更多 → 色板设置」仍要靠它 scrollIntoView。
  const [mobileDockTab, setMobileDockTab] = useState<string | null>(null);
  // 工作台视图：优化（出图参数）/ 预览（无网格）/ 拼豆（圆珠示意）。编辑模式由 isManualColoringMode 表示。
  const [displayMode, setDisplayMode] = useState<'optimize' | 'preview' | 'beads'>('optimize');
  // 预览模式的呈现设置（材质 / 阴影 / 背景），对齐参考站预览面板
  const [previewMaterial, setPreviewMaterial] = useState<BeadMaterial>('matte');
  const [previewProjection, setPreviewProjection] = useState<BeadProjection>(DEFAULT_BEAD_PROJECTION);
  const [previewBackdrop, setPreviewBackdrop] = useState<PreviewBackdrop>('light');
  // 拼豆施工：已摆放的格子、当前该摆的颜色、计时器、引导与分割线
  const [beadPlaced, setBeadPlaced] = useState<Set<string>>(() => new Set());
  const [beadCurrentKey, setBeadCurrentKey] = useState<string | null>(null);
  const [beadElapsed, setBeadElapsed] = useState(0);
  const [beadTimerRunning, setBeadTimerRunning] = useState(false);
  const [beadGuidance, setBeadGuidance] = useState(true);
  // 分割线默认开（对齐参考站：拼豆视图默认每 10 格一条分割线，方便分区施工）
  const [beadSectionLines, setBeadSectionLines] = useState(true);
  // 分割线间隔与颜色（对齐参考站「显示」浮卡：间隔滑杆 + 六色可选）
  const [beadSectionInterval, setBeadSectionInterval] = useState(10);
  const [beadSectionLineColor, setBeadSectionLineColor] = useState('#007acc');
  // 完成撒花（施工进度 100% 时放一次）
  const [beadCelebration, setBeadCelebration] = useState(true);
  const [beadCelebrating, setBeadCelebrating] = useState(false);
  // 撒花的中央文案：单色完成 vs 整幅完成不一样
  const [beadCelebrationSubtitle, setBeadCelebrationSubtitle] = useState('这个颜色拼完了！');
  // 清屏专注：把顶栏/底栏/色板条/信息行藏掉，只留施工条 + 右下角三个关键按钮
  const [beadCleanMode, setBeadCleanMode] = useState(false);
  // 「定位」后的短暂闪烁标记（2 秒后消失），让用户知道画面停在哪一格
  const [beadLocateFlash, setBeadLocateFlash] = useState<{ i: number; j: number } | null>(null);
  const beadLocateTimerRef = useRef<number | null>(null);
  // 引导模式（最近 / 大块 / 边缘优先）与上次摆放的位置
  const [beadGuidanceMode, setBeadGuidanceMode] = useState<BeadGuidanceMode>('largest');
  const [beadLastPlaced, setBeadLastPlaced] = useState<{ i: number; j: number } | null>(null);
  const [selectedColor, setSelectedColor] = useState<MappedPixel | null>(null);
  // 新增：一键擦除模式状态
  const [isEraseMode, setIsEraseMode] = useState<boolean>(false);
  // 新增状态变量：控制打赏弹窗
  const [isDonationModalOpen, setIsDonationModalOpen] = useState<boolean>(false);
  const [customPaletteSelections, setCustomPaletteSelections] = useState<PaletteSelections>({});
  const [isCustomPaletteEditorOpen, setIsCustomPaletteEditorOpen] = useState<boolean>(false);
  const [isCustomPalette, setIsCustomPalette] = useState<boolean>(false);
  
  // ++ 新增：下载设置相关状态 ++
  const [isDownloadSettingsOpen, setIsDownloadSettingsOpen] = useState<boolean>(false);
  // 图纸水印（平铺 / 浮雕 + 自定义文字）：记住上次的选择
  const [watermarkConfig, setWatermarkConfig] = useState<WatermarkConfig>({
    enabled: true,
    type: 'tile',
    text: brand.sourceNote,
  });
  const [downloadOptions, setDownloadOptions] = useState<GridDownloadOptions>({
    showGrid: true,
    gridInterval: 10,
    showCoordinates: true,
    showCellNumbers: true,
    gridLineColor: gridLineColorOptions[0].value,
    includeStats: true, // 默认包含统计信息
    exportCsv: false, // 默认不导出CSV
    authorName: '',
    mirrorHorizontal: false,
    showWatermark: true,
    watermark: {
      enabled: true,
      type: 'tile',
      text: brand.sourceNote,
    },
  });

  // ── 匿名使用统计（src/lib/usageTracker.ts）─────────────────────────────
  // 回答「哪个模块用得多、停留多久」，不记图片、不记账号、不存 IP。
  // 挂载即开始跟踪（这样「上传」这个动作才统计得到），但**有作品之后**才进模块计时——
  // 落地面徘徊的时间不该算进「调整」模块。
  useEffect(() => {
    startUsageTracking();
  }, []);

  const usageModule: UsageModule = isManualColoringMode && displayMode === 'beads' ? 'edit' : displayMode;
  useEffect(() => {
    if (!hasWork) return;
    usageEnter(usageModule);
  }, [usageModule, hasWork]);

  // 水印设置：从本地读回上次的选择（对齐参考站的 perler-watermark-config）
  const watermarkLoadedRef = useRef(false);
  useEffect(() => {
    if (watermarkLoadedRef.current) return;
    watermarkLoadedRef.current = true;
    try {
      const raw = localStorage.getItem('perler-watermark-config');
      if (!raw) return;
      const cfg = JSON.parse(raw);
      if (
        cfg &&
        typeof cfg.enabled === 'boolean' &&
        (cfg.type === 'tile' || cfg.type === 'emboss') &&
        typeof cfg.text === 'string'
      ) {
        const next: WatermarkConfig = { enabled: cfg.enabled, type: cfg.type, text: cfg.text };
        setWatermarkConfig(next);
        setDownloadOptions((prev) => ({ ...prev, watermark: next }));
      }
    } catch {
      /* 解析失败就用默认值 */
    }
  }, []);

  // 水印设置改动后写回本地
  useEffect(() => {
    if (!watermarkLoadedRef.current) return;
    try {
      localStorage.setItem('perler-watermark-config', JSON.stringify(watermarkConfig));
      setDownloadOptions((prev) => ({ ...prev, watermark: watermarkConfig }));
    } catch {
      /* 隐私模式下写不进去，忽略 */
    }
  }, [watermarkConfig]);

  // 画布尺寸 / 空白画布 / 参考图层（参考图只存在当前会话）
  const [isCanvasSizeOpen, setIsCanvasSizeOpen] = useState<boolean>(false);
  // 框选裁剪画布：保留框内区域，框外丢弃
  const [isCanvasCropMode, setIsCanvasCropMode] = useState<boolean>(false);
  const [showBlankRatios, setShowBlankRatios] = useState<boolean>(false);
  const [referenceLayers, setReferenceLayers] = useState<ReferenceLayer[]>([]);
  // 贴纸层（第三十三轮）：形状盖章生成独立图层，可显隐 / 锁定 / 复制 / 上下移 / 删除
  const [stickerLayers, setStickerLayers] = useState<StickerLayer[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  // 选中了某个贴纸层：网格编辑类工具停用（贴纸只能整体管理）
  const stickerLayerSelected = useMemo(
    () => selectedStickerId !== null && stickerLayers.some((l) => l.id === selectedStickerId),
    [selectedStickerId, stickerLayers]
  );
  // 实际显示的图纸 = 主体网格 + 可见贴纸层（画布、统计、导出都以它为准）
  const compositeGrid = useMemo(
    () => composeGrid(mappedPixelData, stickerLayers),
    [mappedPixelData, stickerLayers]
  );

  // 色号统计统一按「实际显示的图纸」算（含贴纸层），避免画布上有的豆子没进统计
  useEffect(() => {
    if (!compositeGrid) return;
    const stats = recalculateColorStats(compositeGrid);
    setColorCounts(stats.colorCounts);
    setTotalBeadCount(stats.totalCount);
  }, [compositeGrid]);
  const [isMainVisible, setIsMainVisible] = useState<boolean>(true);
  const [isMainLocked, setIsMainLocked] = useState<boolean>(false);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // 新增：高亮相关状态
  const [highlightColorKey, setHighlightColorKey] = useState<string | null>(null);

  // 新增：完整色板切换状态
  const [showFullPalette, setShowFullPalette] = useState<boolean>(false);
  
  // 新增：颜色替换相关状态
  const [colorReplaceState, setColorReplaceState] = useState<{
    isActive: boolean;
    step: 'select-source' | 'select-target';
    sourceColor?: { key: string; color: string };
  }>({
    isActive: false,
    step: 'select-source'
  });

  // ---- 编辑工具（对齐参考站 2.0：画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区） ----
  const [editTool, setEditTool] = useState<EditTool>('brush');
  const [brushSize, setBrushSize] = useState(1);
  const [rectFilled, setRectFilled] = useState(true);
  const [mirrorX, setMirrorX] = useState(false);
  const [mirrorY, setMirrorY] = useState(false);
  const [selection, setSelection] = useState<{
    startI: number;
    startJ: number;
    endI: number;
    endJ: number;
  } | null>(null);
  // 形状盖章（爱心 / 星星 / 圆形 / 菱形 + 纯色 / 镂空 / 条纹）
  const [stickerShape, setStickerShape] = useState<StickerShape>('heart');
  const [stickerStyle, setStickerStyle] = useState<StickerStyle>('plain');
  const [stickerSize, setStickerSize] = useState(15);
  const [clipboard, setClipboard] = useState<MappedPixel[][] | null>(null);
  const [isPasteMode, setIsPasteMode] = useState(false);
  /** 切换编辑工具（工具面板点击与键盘快捷键共用，避免两处逻辑漂移） */
  const handleEditToolChange = useCallback((tool: EditTool) => {
    // 选中贴纸层时，网格编辑类工具停用（贴纸只能整体管理）
    if (stickerLayerSelected && STICKER_SELECTED_BLOCKED_TOOLS.includes(tool)) return;
    setEditTool(tool);
    if (tool !== 'select') {
      setIsPasteMode(false);
    }
    if (tool === 'brush' || tool === 'fill' || tool === 'line' || tool === 'rect') {
      setIsEraseMode(false);
    }
  }, [stickerLayerSelected]);
  // 拖拽期间的起点 / 拖拽前的数据快照（形状预览与单步撤销都用它）
  const dragStartRef = useRef<{ i: number; j: number } | null>(null);
  const dragBaseRef = useRef<MappedPixel[][] | null>(null);
  // 最新的网格数据（拖拽时避免用到过期的 state）
  const dataRef = useRef<MappedPixel[][] | null>(null);
  useEffect(() => {
    dataRef.current = mappedPixelData;
  }, [mappedPixelData]);

  // 新增：组件挂载状态
  const [isMounted, setIsMounted] = useState<boolean>(false);

  // 新增：悬浮调色盘状态
  const [isFloatingPaletteOpen, setIsFloatingPaletteOpen] = useState<boolean>(true);

  // 抽屉与调色盘互斥：两者都是贴底浮层，同时开着会互相盖住（调色盘 z-50/60，抽屉 z-35）。
  // 进裁剪模式时两个都让位：裁剪工具条是 fixed bottom z-30，和抽屉同层，会压住抽屉的关闭条；
  // 而且裁剪要看清整张画布。
  // 位置必须在这里：依赖数组在 render 期求值，放到 isCanvasCropMode 声明（约 378 行）之前会踩 TDZ。
  useEffect(() => {
    if (!isCanvasCropMode) return;
    setMobileDockTab(null);
    setIsFloatingPaletteOpen(false);
  }, [isCanvasCropMode]);

  // 新增：放大镜状态
  const [isMagnifierActive, setIsMagnifierActive] = useState<boolean>(false);
  const [magnifierSelectionArea, setMagnifierSelectionArea] = useState<{
    startRow: number;
    startCol: number;
    endRow: number;
    endCol: number;
  } | null>(null);

  // 新增：活跃工具层级管理
  const [activeFloatingTool, setActiveFloatingTool] = useState<'palette' | 'magnifier' | null>(null);

  // 新增：横屏设备弹窗状态

  // 编辑历史：撤销 / 重做双栈（按操作分组的差分，不是整图快照）
  const [undoStack, setUndoStack] = useState<EditEntry[]>([]);
  const [redoStack, setRedoStack] = useState<EditEntry[]>([]);
  // 「颜色恢复」会触发一次异步重映射：先记下改之前的网格与色板，等重映射完再记成可撤销操作
  const pendingExcludeRef = useRef<{
    before: MappedPixel[][] | null;
    beforeExcluded: string[];
    afterExcluded: string[];
  } | null>(null);

  // 新增：轻量提示
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  // 定时器要留档并在下次提示前清掉：原来每次 showToast 都无条件排一个 2 秒后的
  // setToastMessage(null)，旧定时器会把「后一条提示」提前抹掉（连点两下操作时，
  // 第二条提示常常只闪一下就没了）。
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      toastTimerRef.current = null;
      setToastMessage(null);
    }, 2000);
  }, []);
  // 卸载时别让定时器回打到已卸载的组件
  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
  }, []);

  // 作者署名记住上次填写的内容（只存本地，不上传）
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('pindou:downloadAuthor') || '';
      if (saved) {
        setDownloadOptions((prev) => (prev.authorName === saved ? prev : { ...prev, authorName: saved }));
      }
    } catch {
      // localStorage 不可用时忽略
    }
  }, []);

  useEffect(() => {
    if (!downloadOptions.authorName) return;
    try {
      window.localStorage.setItem('pindou:downloadAuthor', downloadOptions.authorName);
    } catch {
      // ignore
    }
  }, [downloadOptions.authorName]);

  // 放大镜切换处理函数
  const handleToggleMagnifier = () => {
    const newActiveState = !isMagnifierActive;
    setIsMagnifierActive(newActiveState);
    
    // 如果关闭放大镜，清除选择区域，重新开始
    if (!newActiveState) {
      setMagnifierSelectionArea(null);
    }
  };

  // 激活工具处理函数
  const handleActivatePalette = () => {
    setActiveFloatingTool('palette');
  };

  const handleActivateMagnifier = () => {
    setActiveFloatingTool('magnifier');
  };

  // --- 撤销 / 重做（差分栈） ---

  /**
   * 记一次编辑。before/after 是同一尺寸网格的前后状态。
   * 一次拖拽 = 一条记录（before 取拖拽前的快照）。
   * extra 用来同时记录「色板排除集」和「贴纸层」——
   * 颜色排除会改色板、形状盖章会改图层，撤销时要一起还原。
   */
  const commitEdit = useCallback(
    (
      label: string,
      before: MappedPixel[][] | null,
      after: MappedPixel[][] | null,
      extra?: {
        beforeExcluded?: string[];
        afterExcluded?: string[];
        beforeLayers?: StickerLayer[];
        afterLayers?: StickerLayer[];
      }
    ) => {
      if (!before || !after) return;
      const changes = diffGrids(before, after);
      const hasLayerChange =
        extra?.beforeLayers !== undefined || extra?.afterLayers !== undefined;
      if (changes.length === 0 && !hasLayerChange) return;
      const beforeStats = recalculateColorStats(before);
      const afterStats = recalculateColorStats(after);
      const entry: EditEntry = {
        label,
        changes,
        beforeStats: {
          colorCounts: beforeStats.colorCounts,
          totalBeadCount: beforeStats.totalCount,
        },
        afterStats: {
          colorCounts: afterStats.colorCounts,
          totalBeadCount: afterStats.totalCount,
        },
        beforeExcluded: extra?.beforeExcluded,
        afterExcluded: extra?.afterExcluded,
        beforeLayers: extra?.beforeLayers,
        afterLayers: extra?.afterLayers,
      };
      setUndoStack((prev) => {
        const { stack, dropped } = pushWithLimits(prev, entry);
        if (dropped) {
          setTimeout(() => showToast('撤销历史已达上限，较早的步骤将被丢弃'), 0);
        }
        return stack;
      });
      // 新操作会清空重做栈
      setRedoStack([]);
    },
    [showToast]
  );

  // 撤销一步
  const handleUndoEdit = useCallback(() => {
    if (undoStack.length === 0) return;
    const entry = undoStack[undoStack.length - 1];
    const rows = dataRef.current;
    if (!rows) return;
    const restored = applyChanges(rows, entry.changes, 'before');
    dataRef.current = restored;
    setMappedPixelData(restored);
    setColorCounts(entry.beforeStats.colorCounts);
    setTotalBeadCount(entry.beforeStats.totalBeadCount);
    if (entry.beforeExcluded) setExcludedColorKeys(new Set(entry.beforeExcluded));
    if (entry.beforeLayers) setStickerLayers(entry.beforeLayers);
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, entry]);
    showToast(`已撤回：${entry.label}`);
  }, [undoStack, showToast]);

  // 重做一步
  const handleRedoEdit = useCallback(() => {
    if (redoStack.length === 0) return;
    const entry = redoStack[redoStack.length - 1];
    const rows = dataRef.current;
    if (!rows) return;
    const redone = applyChanges(rows, entry.changes, 'after');
    dataRef.current = redone;
    setMappedPixelData(redone);
    setColorCounts(entry.afterStats.colorCounts);
    setTotalBeadCount(entry.afterStats.totalBeadCount);
    if (entry.afterExcluded) setExcludedColorKeys(new Set(entry.afterExcluded));
    if (entry.afterLayers) setStickerLayers(entry.afterLayers);
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, entry]);
    showToast(`已重做：${entry.label}`);
  }, [redoStack, showToast]);

  // 清空编辑历史（换图、改尺寸这类「网格整体换了」的操作）
  const clearEditHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  // 退出编辑模式：逻辑逐条照搬原 FloatingToolbar 的红色按钮，唯一差别是把清空编辑历史也搬过来，
  // 行为与改动前完全一致。不要改用 enterWorkspaceMode('optimize')——那里不清撤销栈。
  // 位置不能提前：useCallback 的依赖数组在 render 期求值，放到 clearEditHistory 之前会踩 TDZ。
  const handleExitManualMode = useCallback(() => {
    setIsManualColoringMode(false);
    setSelectedColor(null);
    setTooltipData(null);
    setIsEraseMode(false);
    setColorReplaceState({ isActive: false, step: 'select-source' });
    setHighlightColorKey(null);
    setIsMagnifierActive(false);
    setMagnifierSelectionArea(null);
    // 退出编辑态后「编辑工具」那张卡不再渲染，抽屉留着就是空的
    setMobileDockTab(null);
    clearEditHistory();
  }, [clearEditHistory]);

  // 颜色恢复后的异步重映射完成 → 记成一条可撤销操作（连同色板排除集一起还原）
  useEffect(() => {
    const pending = pendingExcludeRef.current;
    if (!pending) return;
    pendingExcludeRef.current = null;
    if (!pending.before || !mappedPixelData) return;
    commitEdit('恢复颜色', pending.before, mappedPixelData, {
      beforeExcluded: pending.beforeExcluded,
      afterExcluded: pending.afterExcluded,
    });
  }, [mappedPixelData, commitEdit]);

  /** 空白画布：没有原始图片，只有一张白豆网格 */
  const isBlankCanvas = !originalImageSrc && Boolean(mappedPixelData);

  /**
   * 把一整张网格灌回页面状态：数据、尺寸、色彩统计、画布位图尺寸一起更新。
   * 空白画布、画布尺寸调整都走这里，避免和像素化后的那段统计逻辑各写一份。
   */
  const applyGridState = useCallback(
    (rows: MappedPixel[][], width: number, height: number) => {
      setMappedPixelData(rows);
      setGridDimensions({ N: width, M: height });
      const stats = recalculateColorStats(rows);
      setColorCounts(stats.colorCounts);
      setTotalBeadCount(stats.totalCount);
      setInitialGridColorKeys(new Set(Object.keys(stats.colorCounts)));
      applyCanvasPixelSize(pixelatedCanvasRef.current, width, height);
      clearEditHistory();
    },
    [clearEditHistory]
  );

  const handleCreateBlankCanvas = useCallback(
    (width: number, height: number) => {
      const w = clampSide(width);
      const h = clampSide(height);
      const fill = blankFillFromPalette(activeBeadPalette);
      const rows = createBlankGrid(w, h, fill);

      // 主动开始新作品：旧草稿作废（否则刷新会把上一张捡回来）
      void clearDraft();
      setDraftPrompt(null);
      setOriginalImageSrc(null);
      setExcludedColorKeys(new Set());
      setShowExcludedColors(false);
      setGranularity(w);
      setGranularityInput(String(w));
      applyGridState(rows, w, h);
      // 清掉旧的撤回记录；没有 originalImageSrc 时不会触发重新像素化
      setRemapTrigger((prev) => prev + 1);
      setDisplayMode('optimize');
      setIsManualColoringMode(false);
      setSelectedColor(null);
      setIsEraseMode(false);
      setTooltipData(null);
      setReferenceLayers([]);
      setStickerLayers([]);
      setIsMainVisible(true);
      setIsMainLocked(false);
      setShowBlankRatios(false);
      setCurrentCloudProjectId(null);
      setShareCode(null);
      showToast(`已创建空白画布 ${w}×${h}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [activeBeadPalette, applyGridState, showToast]
  );

  /**
   * 「回到首页」：对齐参考站顶栏左上角那个四色圆点按钮。
   * 参考站的语义是「清掉当前作品、回到首页」——有作品时先弹一次危险确认，
   * 确认后才真的清空（未导出的修改会丢，所以必须先问一句）。
   */
  const handleGoHome = useCallback(() => {
    if (!hasWork) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setIsHomeConfirmOpen(true);
  }, [hasWork]);

  const handleConfirmGoHome = useCallback(() => {
    // 图纸本体
    setOriginalImageSrc(null);
    setMappedPixelData(null);
    setGridDimensions(null);
    setColorCounts(null);
    setTotalBeadCount(0);
    setInitialGridColorKeys(new Set());
    setGridAlignment(null);
    setGranularity(100);
    setGranularityInput('100');
    // 编辑态
    setExcludedColorKeys(new Set());
    setShowExcludedColors(false);
    setIsManualColoringMode(false);
    setSelectedColor(null);
    setIsEraseMode(false);
    setHighlightColorKey(null);
    setTooltipData(null);
    setSelection(null);
    setClipboard(null);
    setIsPasteMode(false);
    setColorReplaceState({ isActive: false, step: 'select-source' });
    clearEditHistory();
    // 拼豆（施工）状态
    setBeadPlaced(new Set());
    setBeadCurrentKey(null);
    setBeadTimerRunning(false);
    setBeadElapsed(0);
    setBeadLastPlaced(null);
    // 参考图 / 分享 / 云端关联
    setReferenceLayers([]);
    setStickerLayers([]);
    setIsMainVisible(true);
    setIsMainLocked(false);
    setShowBlankRatios(false);
    setCurrentCloudProjectId(null);
    setShareCode(null);
    setDisplayMode('optimize');
    // 画布位图也要擦干净，避免下次进来看到上一张的残影
    const pixelated = pixelatedCanvasRef.current;
    if (pixelated) {
      pixelated.getContext('2d')?.clearRect(0, 0, pixelated.width, pixelated.height);
    }
    const original = originalCanvasRef.current;
    if (original) {
      original.getContext('2d')?.clearRect(0, 0, original.width, original.height);
    }
    // 回首页 = 清空一切，本地草稿也一起删（否则刷新又把它捡回来）
    void clearDraft();
    setDraftPrompt(null);
    setIsHomeConfirmOpen(false);
    showToast('已回到首页，当前作品已清除');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [showToast]);

  const handleApplyCanvasSize = useCallback(
    (width: number, height: number, anchor: number) => {
      if (!mappedPixelData) return;
      const fill = isBlankCanvas
        ? blankFillFromPalette(activeBeadPalette)
        : { ...transparentColorData };
      const rows = resizeGrid(mappedPixelData, width, height, anchor, fill);
      const w = clampSide(width);
      const h = clampSide(height);

      applyGridState(rows, w, h);
      setGranularity(w);
      setGranularityInput(String(w));
      setIsCanvasSizeOpen(false);
      setIsManualColoringMode(false);
      setSelectedColor(null);
      setIsEraseMode(false);
      setTooltipData(null);
      setDisplayMode('optimize');
      showToast(`画布已调整为 ${w}×${h}`);
    },
    [activeBeadPalette, applyGridState, isBlankCanvas, mappedPixelData, showToast]
  );

  // 框选裁剪画布：保留框内区域，框外丢弃（不可撤销）
  const startCanvasCrop = useCallback(() => {
    setIsCanvasSizeOpen(false);
    setIsCanvasCropMode(true);
    setIsManualColoringMode(false);
    setSelectedColor(null);
    setTooltipData(null);
  }, []);

  const applyCanvasCrop = useCallback(
    (rect: CanvasCropRect) => {
      if (!mappedPixelData) return;
      const rows = mappedPixelData.slice(rect.j0, rect.j1 + 1).map((row) => row.slice(rect.i0, rect.i1 + 1));
      if (rows.length === 0) return;
      const width = rect.i1 - rect.i0 + 1;
      const height = rect.j1 - rect.j0 + 1;
      applyGridState(rows, width, height);
      setIsCanvasCropMode(false);
      showToast(`已保留 ${width}×${height} 格`);
    },
    [applyGridState, mappedPixelData, showToast]
  );

  // --- 参考图层（只存在当前会话，不参与云端保存） ---
  const handleAddReferenceFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const picked = Array.from(files).slice(0, 4);
      const created: ReferenceLayer[] = [];
      for (const file of picked) {
        try {
          const src = await fileToReferenceImage(file);
          created.push({
            id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: file.name || '参考图',
            src,
            opacity: 0.35,
            visible: true,
            locked: false,
          });
        } catch (error) {
          console.warn('参考图读取失败:', error);
          showToast(error instanceof Error ? error.message : '参考图读取失败');
        }
      }
      if (created.length > 0) {
        setReferenceLayers((prev) => [...prev, ...created].slice(0, 4));
      }
    },
    [showToast]
  );

  const updateReferenceLayer = useCallback(
    (id: string, patch: Partial<ReferenceLayer>) => {
      setReferenceLayers((prev) =>
        prev.map((layer) => (layer.id === id ? { ...layer, ...patch } : layer))
      );
    },
    []
  );

  const handleDuplicateReference = useCallback((id: string) => {
    setReferenceLayers((prev) => {
      const index = prev.findIndex((layer) => layer.id === id);
      if (index < 0 || prev.length >= 4) return prev;
      const source = prev[index];
      const copy: ReferenceLayer = {
        ...source,
        id: `ref-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: `${source.name} 副本`,
      };
      return [...prev.slice(0, index + 1), copy, ...prev.slice(index + 1)];
    });
  }, []);

  const handleRemoveReference = useCallback((id: string) => {
    setReferenceLayers((prev) => prev.filter((layer) => layer.id !== id));
  }, []);

  // 图层上移 / 下移（参考站图层面板每层都有这两个按钮）
  const handleMoveReference = useCallback((id: string, direction: 'up' | 'down') => {
    setReferenceLayers((prev) => {
      const index = prev.findIndex((layer) => layer.id === id);
      if (index < 0) return prev;
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }, []);

  /* ---- 贴纸层操作（第三十三轮） ---- */

  /** 只改图层的操作也要能撤销：记一条「图层快照」型的编辑记录 */
  const commitLayerChange = useCallback(
    (label: string, before: StickerLayer[], after: StickerLayer[]) => {
      commitEdit(label, dataRef.current, dataRef.current, { beforeLayers: before, afterLayers: after });
    },
    [commitEdit]
  );

  const handleToggleStickerVisible = useCallback(
    (id: string) => {
      const before = stickerLayers;
      const after = toggleStickerVisible(before, id);
      setStickerLayers(after);
      commitLayerChange('贴纸显隐', before, after);
    },
    [stickerLayers, commitLayerChange]
  );

  const handleToggleStickerLocked = useCallback(
    (id: string) => {
      const before = stickerLayers;
      const after = toggleStickerLocked(before, id);
      setStickerLayers(after);
      commitLayerChange('贴纸锁定', before, after);
    },
    [stickerLayers, commitLayerChange]
  );

  const handleDuplicateSticker = useCallback(
    (id: string) => {
      const before = stickerLayers;
      const after = duplicateStickerLayer(before, id);
      if (after === before) return;
      setStickerLayers(after);
      commitLayerChange('复制贴纸', before, after);
    },
    [stickerLayers, commitLayerChange]
  );

  const handleRemoveSticker = useCallback(
    (id: string) => {
      const before = stickerLayers;
      const after = removeStickerLayer(before, id);
      if (after === before) return;
      setStickerLayers(after);
      setSelectedStickerId((prev) => (prev === id ? null : prev));
      commitLayerChange('删除贴纸', before, after);
    },
    [stickerLayers, commitLayerChange]
  );

  const handleMoveSticker = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const before = stickerLayers;
      const after = moveStickerLayer(before, id, direction);
      if (after === before) return;
      setStickerLayers(after);
      commitLayerChange('调整贴纸顺序', before, after);
    },
    [stickerLayers, commitLayerChange]
  );

  const handleStickerOpacityChange = useCallback(
    (id: string, opacity: number) => {
      const before = stickerLayers;
      const after = setStickerOpacity(before, id, opacity);
      setStickerLayers(after);
    },
    [stickerLayers]
  );

  const handleStickerShapeChange = useCallback(
    (
      id: string,
      patch: Partial<Pick<StickerLayer, 'shape' | 'style' | 'size' | 'color' | 'key'>>
    ) => {
      const before = stickerLayers;
      const after = updateStickerShape(before, id, patch, gridDimensions ?? undefined);
      setStickerLayers(after);
      commitLayerChange('编辑贴纸', before, after);
    },
    [stickerLayers, gridDimensions, commitLayerChange]
  );


  // 放大镜像素编辑处理函数
  const handleMagnifierPixelEdit = (row: number, col: number, colorData: { key: string; color: string }) => {
    if (!mappedPixelData) return;

    const oldPixel = mappedPixelData[row][col];
    if (!oldPixel || oldPixel.key === colorData.key) return;

    // 创建新的像素数据
    const newMappedPixelData = mappedPixelData.map((rowData, r) =>
      rowData.map((pixel, c) => {
        if (r === row && c === col) {
          return {
            key: colorData.key,
            color: colorData.color
          } as MappedPixel;
        }
        return pixel;
      })
    );

    commitEdit('放大镜上色', mappedPixelData, newMappedPixelData);
    setMappedPixelData(newMappedPixelData);

    // 更新颜色统计
    if (colorCounts) {
      const newColorCounts = { ...colorCounts };

      // 减少原颜色的计数
      if (newColorCounts[oldPixel.key]) {
        newColorCounts[oldPixel.key].count--;
        if (newColorCounts[oldPixel.key].count === 0) {
          delete newColorCounts[oldPixel.key];
        }
      }

      // 增加新颜色的计数
      if (newColorCounts[colorData.key]) {
        newColorCounts[colorData.key].count++;
      } else {
        newColorCounts[colorData.key] = {
          count: 1,
          color: colorData.color
        };
      }

      setColorCounts(newColorCounts);

      // 更新总计数
      const newTotal = Object.values(newColorCounts).reduce((sum, item) => sum + item.count, 0);
      setTotalBeadCount(newTotal);
    }
  };

  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const pixelatedCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // ++ 添加: Ref for import file input ++
  const importPaletteInputRef = useRef<HTMLInputElement>(null);
  //const longPressTimerRef = useRef<NodeJS.Timeout | null>(null);
  // ++ Re-add touch refs needed for tooltip logic ++
  //const touchStartPosRef = useRef<{ x: number; y: number; pageX: number; pageY: number } | null>(null);
  //const touchMovedRef = useRef<boolean>(false);

  // ++ Add a ref for the main element ++
  const mainRef = useRef<HTMLElement>(null);

  // ---- 画布缩放与平移（第三十二轮） ----
  // 缩放比：1 = 原始大小，滚轮以光标为锚点缩放，范围 0.3×–8×
  const [canvasZoom, setCanvasZoom] = useState<number>(1);
  // 画布容器宽度（缩放 1 倍时也不超过它，与原来的 max-w-full 观感一致）
  const [canvasFitWidth, setCanvasFitWidth] = useState<number | undefined>(undefined);
  // 按住空格 = 临时平移
  const [isSpacePanning, setIsSpacePanning] = useState(false);
  // 平移时的锚点：记录光标相对画布的比例，缩放后据此修正滚动位置
  const zoomAnchorRef = useRef<{
    px: number;
    py: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  // 平移手势：起点滚动位置 + 起点鼠标位置
  const panGestureRef = useRef<{
    scrollLeft: number;
    scrollTop: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  // 滚动容器元素：画布区是「有作品才渲染」的，
  // 用 state 记住元素，容器出现后缩放/平移的监听才挂得上。
  const [scrollContainerEl, setScrollContainerEl] = useState<HTMLDivElement | null>(null);

  // 画布容器宽度：跟着布局变（侧栏展开、手机横竖屏都会变）
  useEffect(() => {
    const el = scrollContainerEl;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      // 扣掉内边距，画布正好占满可视宽度时不会多出一截横向滚动条
      let pad = 0;
      try {
        const style = window.getComputedStyle(el);
        pad = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      } catch {
        pad = 0;
      }
      setCanvasFitWidth(Math.max(120, el.clientWidth - pad));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollContainerEl]);

  // 滚轮缩放：指针在画布上才拦截，并以光标为锚点
  useEffect(() => {
    const container = scrollContainerEl;
    if (!container) return;
    const onWheel = (e: WheelEvent) => {
      const canvas = pixelatedCanvasRef.current;
      if (!canvas) return;
      // Ctrl / ⌘ + 滚轮留给浏览器页面缩放
      if (e.ctrlKey || e.metaKey) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      // 指针不在画布上 → 不拦截，容器照常滚动
      if (
        e.clientX < rect.left ||
        e.clientX > rect.right ||
        e.clientY < rect.top ||
        e.clientY > rect.bottom
      ) {
        return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
      setCanvasZoom((prev) => {
        const next = clampZoom(prev * factor);
        if (next === prev) return prev;
        zoomAnchorRef.current = {
          px: (e.clientX - rect.left) / rect.width,
          py: (e.clientY - rect.top) / rect.height,
          clientX: e.clientX,
          clientY: e.clientY,
        };
        return next;
      });
    };
    container.addEventListener('wheel', onWheel, { passive: false });
    return () => container.removeEventListener('wheel', onWheel);
  }, [scrollContainerEl]);

  // 缩放后把光标锚点挪回原位。
  // 要等一帧：画布的 CSS 尺寸是子组件算完再写回 DOM 的，同一帧里量到的还是旧尺寸。
  useEffect(() => {
    const anchor = zoomAnchorRef.current;
    if (!anchor) return;
    zoomAnchorRef.current = null;
    const raf = window.requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      const canvas = pixelatedCanvasRef.current;
      if (!container || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const targetX = rect.left + anchor.px * rect.width;
      const targetY = rect.top + anchor.py * rect.height;
      container.scrollLeft += targetX - anchor.clientX;
      container.scrollTop += targetY - anchor.clientY;
    });
    return () => window.cancelAnimationFrame(raf);
  }, [canvasZoom]);

  // 平移：按下记录起点，移动时改滚动位置（监听挂在 window 上，鼠标移出画布也不断）
  const handlePanStart = useCallback((clientX: number, clientY: number) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    panGestureRef.current = {
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
      clientX,
      clientY,
    };
    const onMove = (e: MouseEvent) => {
      const g = panGestureRef.current;
      const el = scrollContainerRef.current;
      if (!g || !el) return;
      el.scrollLeft = g.scrollLeft - (e.clientX - g.clientX);
      el.scrollTop = g.scrollTop - (e.clientY - g.clientY);
    };
    const onUp = () => {
      panGestureRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, []);

  // 缩放条：缩小 / 百分比 / 放大 / 复位
  const zoomIn = useCallback(() => setCanvasZoom((p) => clampZoom(p * ZOOM_STEP)), []);
  const zoomOut = useCallback(() => setCanvasZoom((p) => clampZoom(p / ZOOM_STEP)), []);
  const zoomReset = useCallback(() => setCanvasZoom(1), []);
  // 「适应」：恢复适应视口。画布本来就是按容器宽度铺的（canvasFitWidth），
  // 所以 zoom 归 1 = 整张图完整可见；顺带把滚动位置拉回左上角。
  const fitCanvasToView = useCallback(() => {
    setCanvasZoom(1);
    const el = scrollContainerRef.current;
    if (el) el.scrollTo({ left: 0, top: 0, behavior: 'smooth' });
  }, []);

  // --- Derived State ---

  // Update active palette based on selection and exclusions
  useEffect(() => {
    const newActiveBeadPalette = fullBeadPalette.filter(color => {
      const normalizedHex = color.hex.toUpperCase();
      const isSelectedInCustomPalette = customPaletteSelections[normalizedHex];
      const isNotExcluded = !excludedColorKeys.has(normalizedHex);
      return isSelectedInCustomPalette && isNotExcluded;
    });
    // 根据选择的色号系统转换调色板
    const convertedPalette = convertPaletteToColorSystem(newActiveBeadPalette, selectedColorSystem);
    setActiveBeadPalette(convertedPalette);
  }, [customPaletteSelections, excludedColorKeys, remapTrigger, selectedColorSystem]);

  // ++ 添加：当状态变化时同步更新输入框的值 ++
  useEffect(() => {
    setGranularityInput(granularity.toString());
    setSimilarityThresholdInput(similarityThreshold.toString());
  }, [granularity, similarityThreshold]);

  // ++ Calculate unique colors currently on the grid for the palette ++
  const currentGridColors = useMemo(() => {
    if (!mappedPixelData) return [];
    // 使用hex值进行去重，避免多个MARD色号对应同一个目标色号系统值时产生重复key
    const uniqueColorsMap = new Map<string, MappedPixel>();
    mappedPixelData.flat().forEach(cell => {
      if (cell && cell.color && !cell.isExternal) {
        const hexKey = cell.color.toUpperCase();
        if (!uniqueColorsMap.has(hexKey)) {
          // 存储hex值作为key，保持颜色信息
          uniqueColorsMap.set(hexKey, { key: cell.key, color: cell.color });
        }
      }
    });
    
    // 转换为数组并为每个hex值生成对应的色号系统显示
    const originalColors = Array.from(uniqueColorsMap.values());
    
    const colorData = originalColors.map(color => {
      const displayKey = getColorKeyByHex(color.color.toUpperCase(), selectedColorSystem);
      return {
        key: displayKey,
        color: color.color
      };
    });

    // 使用色相排序而不是色号排序
    return sortColorsByHue(colorData);
  }, [mappedPixelData, selectedColorSystem]);

  // 初始化时从本地存储加载自定义色板选择
  useEffect(() => {
    // 尝试从localStorage加载
    const savedSelections = loadPaletteSelections();
    if (savedSelections && Object.keys(savedSelections).length > 0) {
      console.log('从localStorage加载的数据键数量:', Object.keys(savedSelections).length);
      // 验证加载的数据是否都是有效的hex值
      const allHexValues = fullBeadPalette.map(color => color.hex.toUpperCase());
      const validSelections: PaletteSelections = {};
      let hasValidData = false;
      let validCount = 0;
      let invalidCount = 0;
      
      Object.entries(savedSelections).forEach(([key, value]) => {
        // 严格验证：键必须是有效的hex格式，并且存在于调色板中
        if (/^#[0-9A-F]{6}$/i.test(key) && allHexValues.includes(key.toUpperCase())) {
          validSelections[key.toUpperCase()] = value;
          hasValidData = true;
          validCount++;
        } else {
          invalidCount++;
        }
      });
      
      console.log(`验证结果: 有效键 ${validCount} 个, 无效键 ${invalidCount} 个`);
      
      if (hasValidData) {
        setCustomPaletteSelections(validSelections);
    setIsCustomPalette(true);
    } else {
        console.log('所有数据都无效，清除localStorage并重新初始化');
        // 如果本地数据无效，清除localStorage并默认选择所有颜色
        localStorage.removeItem('customPerlerPaletteSelections');
        const allHexValues = fullBeadPalette.map(color => color.hex.toUpperCase());
        const initialSelections = presetToSelections(allHexValues, allHexValues);
      setCustomPaletteSelections(initialSelections);
      setIsCustomPalette(false);
    }
    } else {
      console.log('没有localStorage数据，默认选择所有颜色');
      // 如果没有保存的选择，默认选择所有颜色
      const allHexValues = fullBeadPalette.map(color => color.hex.toUpperCase());
      const initialSelections = presetToSelections(allHexValues, allHexValues);
      setCustomPaletteSelections(initialSelections);
      setIsCustomPalette(false);
    }
  }, []); // 只在组件首次加载时执行

  // 更新 activeBeadPalette 基于自定义选择和排除列表
  useEffect(() => {
    const newActiveBeadPalette = fullBeadPalette.filter(color => {
      const normalizedHex = color.hex.toUpperCase();
      const isSelectedInCustomPalette = customPaletteSelections[normalizedHex];
      // 使用hex值进行排除检查
      const isNotExcluded = !excludedColorKeys.has(normalizedHex);
      return isSelectedInCustomPalette && isNotExcluded;
    });
    // 不进行色号系统转换，保持原始的MARD色号和hex值
    setActiveBeadPalette(newActiveBeadPalette);
  }, [customPaletteSelections, excludedColorKeys, remapTrigger]);

  // --- Event Handlers ---

  // 添加一个安全的文件输入触发函数
  const triggerFileInput = useCallback(() => {
    // 检查组件是否已挂载
    if (!isMounted) {
      console.warn("组件尚未完全挂载，延迟触发文件选择");
      setTimeout(() => triggerFileInput(), 200);
      return;
    }
    
    // 检查 ref 是否存在
    if (fileInputRef.current) {
      try {
        fileInputRef.current.click();
      } catch (error) {
        console.error("触发文件选择失败:", error);
        // 如果直接点击失败，尝试延迟执行
        setTimeout(() => {
          try {
            fileInputRef.current?.click();
          } catch (retryError) {
            console.error("重试触发文件选择失败:", retryError);
          }
        }, 100);
      }
    } else {
      // 如果 ref 不存在，延迟重试
      console.warn("文件输入引用不存在，将在100ms后重试");
      setTimeout(() => {
        if (fileInputRef.current) {
          try {
            fileInputRef.current.click();
          } catch (error) {
            console.error("延迟触发文件选择失败:", error);
          }
        }
      }, 100);
    }
  }, [isMounted]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      // 检查文件类型是否支持
      const fileName = file.name.toLowerCase();
      const fileType = file.type.toLowerCase();
      
      // 支持的图片类型
      const supportedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
      // 支持的CSV MIME类型（不同浏览器可能返回不同的MIME类型）
      const supportedCsvTypes = ['text/csv', 'application/csv', 'text/plain'];

      const isImageFile = supportedImageTypes.includes(fileType) || fileType.startsWith('image/');
      const isCsvFile = supportedCsvTypes.includes(fileType) || fileName.endsWith('.csv');

      if (isImageFile || isCsvFile) {
        setExcludedColorKeys(new Set()); // ++ 重置排除列表 ++
        setCurrentCloudProjectId(null);
        setShareCode(null);
        usageAction('upload');
        processFile(file);
      } else {
        alert(`不支持的文件类型: ${file.type || '未知'}。请选择 JPG、PNG、GIF 格式的图片文件，或 CSV 数据文件。\n文件名: ${file.name}`);
        console.warn(`Unsupported file type: ${file.type}, file name: ${file.name}`);
      }
    }
    // 重置文件输入框的值，这样用户可以重新选择同一个文件
    if (event.target) {
      event.target.value = '';
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    
    try {
      if (event.dataTransfer.files && event.dataTransfer.files[0]) {
        const file = event.dataTransfer.files[0];
        
        // 使用与handleFileChange相同的文件类型检查逻辑
        const fileName = file.name.toLowerCase();
        const fileType = file.type.toLowerCase();
        
        // 支持的图片类型
        const supportedImageTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif'];
        // 支持的CSV MIME类型（不同浏览器可能返回不同的MIME类型）
        const supportedCsvTypes = ['text/csv', 'application/csv', 'text/plain'];

        const isImageFile = supportedImageTypes.includes(fileType) || fileType.startsWith('image/');
        const isCsvFile = supportedCsvTypes.includes(fileType) || fileName.endsWith('.csv');

        if (isImageFile || isCsvFile) {
          setExcludedColorKeys(new Set()); // ++ 重置排除列表 ++
          setCurrentCloudProjectId(null);
          setShareCode(null);
          usageAction('upload');
          processFile(file);
        } else {
          alert(`不支持的文件类型: ${file.type || '未知'}。请拖放 JPG、PNG、GIF 格式的图片文件，或 CSV 数据文件。\n文件名: ${file.name}`);
          console.warn(`Unsupported file type: ${file.type}, file name: ${file.name}`);
        }
      }
    } catch (error) {
      console.error("处理拖拽文件时发生错误:", error);
      alert("处理文件时发生错误，请重试。");
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
  };

  // 根据mappedPixelData生成合成的originalImageSrc
  const generateSyntheticImageFromPixelData = (pixelData: MappedPixel[][], dimensions: { N: number; M: number }): string => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    if (!ctx) {
      console.error('无法创建canvas上下文');
      return '';
    }
    
    // 设置画布尺寸，每个像素用8x8像素来表示以确保清晰度
    const pixelSize = 8;
    canvas.width = dimensions.N * pixelSize;
    canvas.height = dimensions.M * pixelSize;
    
    // 绘制每个像素
    pixelData.forEach((row, rowIndex) => {
      row.forEach((cell, colIndex) => {
        if (cell) {
          // 使用颜色，外部单元格用白色
          const color = cell.isExternal ? '#FFFFFF' : cell.color;
          ctx.fillStyle = color;
          ctx.fillRect(
            colIndex * pixelSize, 
            rowIndex * pixelSize, 
            pixelSize, 
            pixelSize
          );
        }
      });
    });
    
    // 转换为dataURL
    return canvas.toDataURL('image/png');
  };

  const processFile = (file: File) => {
    // 上传体积上限：超过 25MB 直接提示，避免浏览器内存被撑爆
    const MAX_FILE_SIZE = 25 * 1024 * 1024;
    if (file.size > MAX_FILE_SIZE) {
      alert(`图片体积过大（${(file.size / 1024 / 1024).toFixed(1)}MB），请压缩到 25MB 以内再上传。`);
      return;
    }
    // 检查文件类型
    const fileExtension = file.name.split('.').pop()?.toLowerCase();

    // 主动开始新作品：旧草稿作废（否则刷新会把上一张捡回来）
    void clearDraft();
    setDraftPrompt(null);

    if (fileExtension === 'csv') {
      // 处理CSV文件
      console.log('正在导入CSV文件...');
      importCsvData(file)
        .then(({ mappedPixelData, gridDimensions }) => {
          console.log(`成功导入CSV文件: ${gridDimensions.N}x${gridDimensions.M}`);
          
          // 设置导入的数据
          setMappedPixelData(mappedPixelData);
          setGridDimensions(gridDimensions);
          setOriginalImageSrc(null); // CSV导入时没有原始图片
          
          // 计算颜色统计
          const colorCountsMap: { [key: string]: { count: number; color: string } } = {};
          let totalCount = 0;
          
          mappedPixelData.forEach(row => {
            row.forEach(cell => {
              if (cell && !cell.isExternal) {
                const colorKey = cell.color.toUpperCase();
                if (colorCountsMap[colorKey]) {
                  colorCountsMap[colorKey].count++;
                } else {
                  colorCountsMap[colorKey] = {
                    count: 1,
                    color: cell.color
                  };
                }
                totalCount++;
              }
            });
          });
          
          setColorCounts(colorCountsMap);
          setTotalBeadCount(totalCount);
          setInitialGridColorKeys(new Set(Object.keys(colorCountsMap)));
          setReferenceLayers([]);
          setStickerLayers([]);
          setIsMainVisible(true);
          setIsMainLocked(false);
          setShowBlankRatios(false);
          
          // 根据mappedPixelData生成合成的originalImageSrc
          const syntheticImageSrc = generateSyntheticImageFromPixelData(mappedPixelData, gridDimensions);
          
          setOriginalImageSrc(syntheticImageSrc);
          
          // 重置状态
          setIsManualColoringMode(false);
          setSelectedColor(null);
          setIsEraseMode(false);
          
          // 设置格子数量为导入的尺寸，避免重新映射时尺寸被修改
          setGranularity(gridDimensions.N);
          setGranularityInput(gridDimensions.N.toString());
          
          alert(`成功导入CSV文件！图纸尺寸：${gridDimensions.N}x${gridDimensions.M}，共使用${Object.keys(colorCountsMap).length}种颜色。`);
        })
        .catch(error => {
          console.error('CSV导入失败:', error);
          alert(`CSV导入失败：${error.message}`);
        });
    } else {
      // 处理图片文件
      // 先给一句「正在读取图片…」，大图解码时用户不至于以为没点上
      showToast('正在读取图片…');

      const applyImageSrc = (result: string) => {
        setOriginalImageSrc(result);
        setMappedPixelData(null);
        setGridDimensions(null);
        setColorCounts(null);
        setTotalBeadCount(0);
        setInitialGridColorKeys(new Set()); // ++ 重置初始键 ++
        setReferenceLayers([]);
        setStickerLayers([]);
        setIsMainVisible(true);
        setIsMainLocked(false);
        setShowBlankRatios(false);
        // ++ 重置横轴格子数量为默认值 ++
        const defaultGranularity = 100;
        setGranularity(defaultGranularity);
        setGranularityInput(defaultGranularity.toString());
        setRemapTrigger(prev => prev + 1); // Trigger full remap for new image
        clearEditHistory(); // 整图换掉，旧的编辑历史不再适用
      };

      const isGif = file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif');

      if (isGif) {
        // GIF 走 createImageBitmap，规范保证返回首帧（default image），再烘焙为 PNG dataURL
        createImageBitmap(file)
          .then((bitmap) => {
            const canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('无法创建 Canvas 上下文');
            ctx.drawImage(bitmap, 0, 0);
            bitmap.close();
            applyImageSrc(canvas.toDataURL('image/png'));
          })
          .catch((error) => {
            console.error('GIF 处理失败:', error);
            alert('无法读取 GIF 文件。');
            setInitialGridColorKeys(new Set());
          });
      } else {
        const reader = new FileReader();
        reader.onload = (e) => {
          applyImageSrc(e.target?.result as string);
        };
        reader.onerror = () => {
          console.error("文件读取失败");
          alert("无法读取文件。");
          setInitialGridColorKeys(new Set()); // ++ 重置初始键 ++
        };
        reader.readAsDataURL(file);
      }
      // ++ Reset manual coloring mode when a new file is processed ++
      setIsManualColoringMode(false);
      setSelectedColor(null);
      setIsEraseMode(false);
    }
  };

  // 处理一键擦除模式切换
  const handleEraseToggle = () => {
    // 确保在手动上色模式下才能使用擦除功能
    if (!isManualColoringMode) {
      return;
    }
    
    // 如果当前在颜色替换模式，先退出替换模式
    if (colorReplaceState.isActive) {
      setColorReplaceState({
        isActive: false,
        step: 'select-source'
      });
      setHighlightColorKey(null);
    }
    
    setIsEraseMode(!isEraseMode);
    // 如果开启擦除模式，取消选中的颜色
    if (!isEraseMode) {
      setSelectedColor(null);
    }
  };

  // ++ 新增：处理输入框变化的函数 ++
  const handleGranularityInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setGranularityInput(event.target.value);
  };

  // ++ 添加：处理相似度输入框变化的函数 ++
  const handleSimilarityThresholdInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSimilarityThresholdInput(event.target.value);
  };

  // 「编辑图片」确认：裁剪/旋转/翻转后的图替换原图；格子对齐顺带给出横向格数与整格偏移
  const handleImageEditConfirm = (result: ImageEditResult) => {
    setOriginalImageSrc(result.imageSrc);
    setGridAlignment(result.gridAlignment ?? null);
    if (result.gridCount && result.gridCount > 0) {
      const count = Math.min(300, Math.max(10, result.gridCount));
      setGranularity(count);
      setGranularityInput(String(count));
    }
    setRemapTrigger((prev) => prev + 1);
    clearEditHistory(); // 整图换掉，旧的编辑历史不再适用
    setIsImageEditOpen(false);
    setIsManualColoringMode(false);
    setSelectedColor(null);
  };

  // ++ 修改：处理确认按钮点击的函数，同时处理两个参数 ++
  const handleConfirmParameters = () => {
    // 处理格子数
    const minGranularity = 10;
    const maxGranularity = 300;
    let newGranularity = parseInt(granularityInput, 10);

    if (isNaN(newGranularity) || newGranularity < minGranularity) {
      newGranularity = minGranularity;
    } else if (newGranularity > maxGranularity) {
      newGranularity = maxGranularity;
    }

    // 处理相似度阈值
    const minSimilarity = 0;
    const maxSimilarity = 100;
    let newSimilarity = parseInt(similarityThresholdInput, 10);
    
    if (isNaN(newSimilarity) || newSimilarity < minSimilarity) {
      newSimilarity = minSimilarity;
    } else if (newSimilarity > maxSimilarity) {
      newSimilarity = maxSimilarity;
    }

    // 检查值是否有变化
    const granularityChanged = newGranularity !== granularity;
    const similarityChanged = newSimilarity !== similarityThreshold;
    
    if (granularityChanged) {
      console.log(`Confirming new granularity: ${newGranularity}`);
      setGranularity(newGranularity);
    }
    
    if (similarityChanged) {
      console.log(`Confirming new similarity threshold: ${newSimilarity}`);
      setSimilarityThreshold(newSimilarity);
    }
    
    // 只有在有值变化时才触发重映射
    if (granularityChanged || similarityChanged) {
      setRemapTrigger(prev => prev + 1);
      clearEditHistory(); // 整图换掉，旧的编辑历史不再适用
      // 退出手动上色模式
      setIsManualColoringMode(false);
      setSelectedColor(null);
    }

    // 始终同步输入框的值
    setGranularityInput(newGranularity.toString());
    setSimilarityThresholdInput(newSimilarity.toString());
  };

  // 修改pixelateImage函数接收模式参数
  const pixelateImage = (imageSrc: string, detailLevel: number, threshold: number, currentPalette: PaletteColor[], mode: PixelationMode, speckle: DespeckleMode = 'off') => {
    // 全局调色板已经控制色数；再走相似色合并会把子色板整体塌掉。
    // UI 置灰只是提示，这里才是真正的约束（用户可能先在卡通模式拖到 20 再切过来）。
    const effectiveThreshold =
      mode === PixelationMode.MedianCut || mode === PixelationMode.GlobalKMeans ? 0 : threshold;
    console.log(`Attempting to pixelate with detail: ${detailLevel}, threshold: ${threshold}, mode: ${mode}`);
    const originalCanvas = originalCanvasRef.current;
    const pixelatedCanvas = pixelatedCanvasRef.current;

    if (!originalCanvas || !pixelatedCanvas) { console.error("Canvas ref(s) not available."); return; }
    const originalCtx = originalCanvas.getContext('2d', { willReadFrequently: true });
    const pixelatedCtx = pixelatedCanvas.getContext('2d');
    if (!originalCtx || !pixelatedCtx) { console.error("Canvas context(s) not found."); return; }
    console.log("Canvas contexts obtained.");

    if (currentPalette.length === 0) {
        console.error("Cannot pixelate: The selected color palette is empty (likely due to exclusions).");
        alert("错误：当前可用颜色板为空（可能所有颜色都被排除了），无法处理图像。请尝试恢复部分颜色。");
        // Clear previous results visually
        pixelatedCtx.clearRect(0, 0, pixelatedCanvas.width, pixelatedCanvas.height);
        setMappedPixelData(null);
        setGridDimensions(null);
        // Keep colorCounts potentially showing the last valid counts? Or clear them too?
        // setColorCounts(null); // Decide if clearing counts is desired when palette is empty
        // setTotalBeadCount(0);
        return; // Stop processing
    }
    const t1FallbackColor = currentPalette.find(p => p.key === 'T1')
                         || currentPalette.find(p => p.hex.toUpperCase() === '#FFFFFF')
                         || currentPalette[0]; // 使用第一个可用颜色作为备用
    console.log("Using fallback color for empty cells:", t1FallbackColor);

    const img = new window.Image();
    
    img.onerror = (error: Event | string) => {
      console.error("Image loading failed:", error); 
      alert("无法加载图片。");
      setOriginalImageSrc(null); 
      setMappedPixelData(null); 
      setGridDimensions(null); 
      setColorCounts(null); 
      setInitialGridColorKeys(new Set());
    };
    
    img.onload = () => {
      console.log("Image loaded successfully.");
      const aspectRatio = img.height / img.width;
      const N = detailLevel;
      const M = Math.max(1, Math.round(N * aspectRatio));
      if (N <= 0 || M <= 0) { console.error("Invalid grid dimensions:", { N, M }); return; }
      console.log(`Grid size: ${N}x${M}`);

      // 动态调整画布尺寸：当格子数量大于100时，增加画布尺寸以保持每个格子的可见性
      const baseWidth = 500;
      const minCellSize = 4; // 每个格子的最小尺寸（像素）
      const recommendedCellSize = 6; // 推荐的格子尺寸（像素）
      
      let outputWidth = baseWidth;
      
      // 如果格子数量大于100，计算需要的画布宽度
      if (N > 100) {
        const requiredWidthForMinSize = N * minCellSize;
        const requiredWidthForRecommendedSize = N * recommendedCellSize;
        
        // 使用推荐尺寸，但不超过屏幕宽度的90%（最大1200px）
        const maxWidth = Math.min(1200, window.innerWidth * 0.9);
        outputWidth = Math.min(maxWidth, Math.max(baseWidth, requiredWidthForRecommendedSize));
        
        // 确保不小于最小要求
        outputWidth = Math.max(outputWidth, requiredWidthForMinSize);
        
        console.log(`Large grid detected (${N} columns). Adjusted canvas width from ${baseWidth} to ${outputWidth}px (cell size: ${Math.round(outputWidth / N)}px)`);
      }
      
      const outputHeight = Math.round(outputWidth * aspectRatio);
      
      // 在控制台提示用户画布尺寸变化
      if (N > 100) {
        console.log(`💡 由于格子数量较多 (${N}x${M})，画布已自动放大以保持清晰度。可以使用水平滚动查看完整图像。`);
      }
      // 大图保护：采样用的画布最长边限制为 2000px，避免超大照片占用过多内存导致页面卡死
      const MAX_SAMPLE_SIZE = 2000;
      const sampleScale = Math.min(1, MAX_SAMPLE_SIZE / Math.max(img.width, img.height));
      const sampleWidth = Math.max(1, Math.round(img.width * sampleScale));
      const sampleHeight = Math.max(1, Math.round(img.height * sampleScale));
      originalCanvas.width = sampleWidth; originalCanvas.height = sampleHeight;
      pixelatedCanvas.width = outputWidth; pixelatedCanvas.height = outputHeight;
      console.log(`Canvas dimensions: Original ${img.width}x${img.height} (sampled ${sampleWidth}x${sampleHeight}), Output ${outputWidth}x${outputHeight}`);

      // 格子对齐：把照片按整格偏移画进采样画布，露出来的部分补白
      const align = gridAlignment;
      if (align && (align.offsetCols !== 0 || align.offsetRows !== 0)) {
        const cellW = sampleWidth / N;
        const cellH = sampleHeight / M;
        originalCtx.fillStyle = '#FFFFFF';
        originalCtx.fillRect(0, 0, sampleWidth, sampleHeight);
        originalCtx.drawImage(
          img,
          align.offsetCols * cellW,
          align.offsetRows * cellH,
          sampleWidth,
          sampleHeight
        );
      } else {
        originalCtx.drawImage(img, 0, 0, sampleWidth, sampleHeight);
      }
      console.log("Original image drawn.");

      // 1. 使用calculatePixelGrid进行初始颜色映射
      console.log("Starting initial color mapping using calculatePixelGrid...");
      let initialMappedData = calculatePixelGrid(
          originalCtx,
          sampleWidth,
          sampleHeight,
          N,
          M,
          currentPalette, 
          mode,
          t1FallbackColor
      );
      // 去杂点：只在原版模式生效。全局模式已自带色数控制，
      // 实测再清孤岛一个色都减不掉（剩下的孤岛是高频色，不是噪点）。
      if (speckle !== 'off' && mode !== PixelationMode.MedianCut && mode !== PixelationMode.GlobalKMeans) {
        initialMappedData = despeckleIslands(initialMappedData, speckle);
      }
      console.log(`Initial data mapping complete using mode ${mode}. Starting global color merging...`);

      // --- 新的全局颜色合并逻辑 ---
      const keyToRgbMap = new Map<string, RgbColor>();
      const keyToColorDataMap = new Map<string, PaletteColor>();
      currentPalette.forEach(p => {
        keyToRgbMap.set(p.key, p.rgb);
        keyToColorDataMap.set(p.key, p);
      });

      // 2. 统计初始颜色数量
      const initialColorCounts: { [key: string]: number } = {};
      initialMappedData.flat().forEach(cell => {
          if (cell && cell.key && !cell.isExternal && cell.key !== TRANSPARENT_KEY) {
              initialColorCounts[cell.key] = (initialColorCounts[cell.key] || 0) + 1;
          }
      });
      console.log("Initial color counts:", initialColorCounts);

      // 3. 创建一个颜色排序列表，按出现频率从高到低排序
      const colorsByFrequency = Object.entries(initialColorCounts)
          .sort((a, b) => b[1] - a[1])  // 按频率降序排序
          .map(entry => entry[0]);      // 只保留颜色键
      
      if (colorsByFrequency.length === 0) {
          console.log("No non-background colors found! Skipping merging.");
      }

      console.log("Colors sorted by frequency:", colorsByFrequency);
      
      // 4. 复制初始数据，准备合并
      const mergedData: MappedPixel[][] = initialMappedData.map(row => 
          row.map(cell => ({ ...cell, isExternal: cell.isExternal ?? false }))
      );
      
      // 5. 处理相似颜色合并
      const similarityThresholdValue = effectiveThreshold;
      
      // 已被合并（替换）的颜色集合
      const replacedColors = new Set<string>();
      
      // 对每个颜色按频率从高到低处理
      for (let i = 0; i < colorsByFrequency.length; i++) {
          const currentKey = colorsByFrequency[i];
          
          // 如果当前颜色已经被合并到更频繁的颜色中，跳过
          if (replacedColors.has(currentKey)) continue;
          
          const currentRgb = keyToRgbMap.get(currentKey);
          if (!currentRgb) {
              console.warn(`RGB not found for key ${currentKey}. Skipping.`);
              continue;
          }
          
          // 检查剩余的低频颜色
          for (let j = i + 1; j < colorsByFrequency.length; j++) {
              const lowerFreqKey = colorsByFrequency[j];
              
              // 如果低频颜色已被替换，跳过
              if (replacedColors.has(lowerFreqKey)) continue;
              
              const lowerFreqRgb = keyToRgbMap.get(lowerFreqKey);
              if (!lowerFreqRgb) {
                  console.warn(`RGB not found for key ${lowerFreqKey}. Skipping.`);
                  continue;
              }
              
              // 计算颜色距离
              const dist = colorDistance(currentRgb, lowerFreqRgb);
              
              // 如果距离小于阈值，将低频颜色替换为高频颜色
              if (dist < similarityThresholdValue) {
                  console.log(`Merging color ${lowerFreqKey} into ${currentKey} (Distance: ${dist.toFixed(2)})`);
                  
                  // 标记这个颜色已被替换
                  replacedColors.add(lowerFreqKey);
                  
                  // 替换所有使用这个低频颜色的单元格
                  for (let r = 0; r < M; r++) {
                      for (let c = 0; c < N; c++) {
                          if (mergedData[r][c].key === lowerFreqKey) {
                              const colorData = keyToColorDataMap.get(currentKey);
                              if (colorData) {
                                  mergedData[r][c] = {
                                      key: currentKey,
                                      color: colorData.hex,
                                      isExternal: false
                                  };
                              }
                          }
                      }
                  }
              }
          }
      }
      
      if (replacedColors.size > 0) {
          console.log(`Merged ${replacedColors.size} less frequent similar colors into more frequent ones.`);
      } else {
          console.log("No colors were similar enough to merge.");
      }
      // --- 结束新的全局颜色合并逻辑 ---

      // --- 绘制和状态更新 ---
      if (pixelatedCanvasRef.current) {
        setMappedPixelData(mergedData);
        setGridDimensions({ N, M });

        const counts: { [key: string]: { count: number; color: string } } = {};
        let totalCount = 0;
        mergedData.flat().forEach(cell => {
          if (cell && cell.key && !cell.isExternal) {
            // 使用hex值作为统计键值，而不是色号
            const hexKey = cell.color;
            if (!counts[hexKey]) {
              counts[hexKey] = { count: 0, color: cell.color };
            }
            counts[hexKey].count++;
            totalCount++;
          }
        });
        setColorCounts(counts);
        setTotalBeadCount(totalCount);
        setInitialGridColorKeys(new Set(Object.keys(counts)));
        console.log("Color counts updated based on merged data (after merging):", counts);
        console.log("Total bead count (total beads):", totalCount);
        console.log("Stored initial grid color keys:", Object.keys(counts));
      } else {
        console.error("Pixelated canvas ref is null, skipping draw call in pixelateImage.");
      }
    }; // 正确闭合 img.onload 函数
    
    console.log("Setting image source...");
    img.src = imageSrc;
    setIsManualColoringMode(false);
    setSelectedColor(null);
  }; // 正确闭合 pixelateImage 函数

  // 整图换掉的操作（换图 / 改参数 / 换色卡 / 换处理模式）在各自位置显式 clearEditHistory()；
  // 颜色排除/恢复是「可撤销」操作，不在这里清栈（见 handleToggleExcludeColor）。

  // 修改useEffect中的pixelateImage调用，加入模式参数
  useEffect(() => {
    if (skipNextRemapRef.current) {
      skipNextRemapRef.current = false;
      return;
    }
    if (originalImageSrc && activeBeadPalette.length > 0) {
       const timeoutId = setTimeout(() => {
         if (originalImageSrc && originalCanvasRef.current && pixelatedCanvasRef.current && activeBeadPalette.length > 0) {
           console.log("useEffect triggered: Processing image due to src, granularity, threshold, palette selection, mode or remap trigger.");
           pixelateImage(originalImageSrc, granularity, similarityThreshold, activeBeadPalette, pixelationMode, despeckleMode);
         } else {
            console.warn("useEffect check failed inside timeout: Refs or active palette not ready/empty.");
         }
       }, 50);
       return () => clearTimeout(timeoutId);
    } else if (originalImageSrc && activeBeadPalette.length === 0) {
        console.warn("Image selected, but the active palette is empty after exclusions. Cannot process. Clearing preview.");
        const pixelatedCanvas = pixelatedCanvasRef.current;
        const pixelatedCtx = pixelatedCanvas?.getContext('2d');
        if (pixelatedCtx && pixelatedCanvas) {
            pixelatedCtx.clearRect(0, 0, pixelatedCanvas.width, pixelatedCanvas.height);
            // Draw a message on the canvas?
            pixelatedCtx.fillStyle = '#6b7280'; // gray-500
            pixelatedCtx.font = '16px sans-serif';
            pixelatedCtx.textAlign = 'center';
            pixelatedCtx.fillText('无可用颜色，请恢复部分排除的颜色', pixelatedCanvas.width / 2, pixelatedCanvas.height / 2);
        }
        setMappedPixelData(null);
        setGridDimensions(null);
        // Keep colorCounts to allow user to un-exclude colors
        // setColorCounts(null);
        // setTotalBeadCount(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [originalImageSrc, granularity, similarityThreshold, customPaletteSelections, pixelationMode, despeckleMode, remapTrigger, gridAlignment]);

  // 确保文件输入框引用在组件挂载后正确设置
  useEffect(() => {
    // 延迟执行，确保DOM完全渲染
    const timer = setTimeout(() => {
      if (!fileInputRef.current) {
        console.warn("文件输入框引用在组件挂载后仍为null，这可能会导致上传功能异常");
      }
    }, 100);

    return () => clearTimeout(timer);
  }, []);

  // 设置组件挂载状态
  useEffect(() => {
    setIsMounted(true);
  }, []);

  /* ---------------- 本地草稿（刷新不丢稿） ---------------- */

  // 草稿读写门控：先读到旧草稿，再允许写入，否则空状态会把旧草稿冲掉
  const [draftReady, setDraftReady] = useState(false);

  // 挂载后看看有没有上次的草稿，有就问一句要不要恢复
  useEffect(() => {
    if (!isMounted) return;
    let cancelled = false;
    void (async () => {
      const meta = await loadDraftMeta();
      if (cancelled) return;
      setDraftReady(true);
      if (!meta || meta.beadCount <= 0) return;
      // 已经有作品、或者正在按分享码导入，就别打扰
      if (originalImageSrc || mappedPixelData) return;
      if (typeof window !== 'undefined' && window.location.search.includes('code=')) return;
      // 本次会话已经忽略过这份草稿
      if (isRestoreDeclined(meta.updatedAt)) return;
      setDraftPrompt(meta);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMounted]);

  // 自动保存：图纸或视图状态变化后去抖 1 秒写一次盘
  useEffect(() => {
    if (!isMounted || !draftReady) return;
    if (!mappedPixelData) return; // 没作品不写（也不删），旧草稿保留
    scheduleSave(() => {
      const data = serializeGridData(mappedPixelData, {
        mode: pixelationMode,
        despeckle: despeckleMode,
      });
      if (!data) return null;
      return {
        id: 'draft',
        v: 1 as const,
        updatedAt: Date.now(),
        grid: data,
        view: {
          displayMode,
          selectedColorSystem,
          isManualColoringMode,
        },
        layers: serializeStickerLayers(stickerLayers),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    isMounted,
    draftReady,
    mappedPixelData,
    colorCounts,
    totalBeadCount,
    gridDimensions,
    displayMode,
    selectedColorSystem,
    isManualColoringMode,
    stickerLayers,
    pixelationMode,
    despeckleMode,
  ]);

  // 恢复草稿：把网格灌回画布（和云端载入同一套逻辑：跳过重新像素化）
  const handleRestoreDraft = useCallback(async () => {
    const doc = await loadDraft();
    setDraftPrompt(null);
    if (!doc) {
      showToast('草稿读取失败，请重新上传图片');
      return;
    }
    const grid = deserializeGrid(doc.grid);
    if (!grid) {
      showToast('草稿已损坏，无法恢复');
      return;
    }
    skipNextRemapRef.current = true;
    setTimeout(() => {
      skipNextRemapRef.current = false;
    }, 800);

    setMappedPixelData(grid.rows);
    setStickerLayers(deserializeStickerLayers(doc.layers));
    setGridDimensions({ N: grid.w, M: grid.h });
    // 旧草稿没有 mode 字段：回退到改动前的默认（卡通）
    setPixelationMode(grid.mode ?? PixelationMode.Dominant);
    setDespeckleMode(grid.despeckle ?? 'off');
    const counts: { [key: string]: { count: number; color: string } } = {};
    let total = 0;
    grid.rows.forEach((row) =>
      row.forEach((cell) => {
        if (cell && !cell.isExternal) {
          const k = cell.color.toUpperCase();
          if (counts[k]) counts[k].count++;
          else counts[k] = { count: 1, color: cell.color };
          total++;
        }
      })
    );
    setColorCounts(counts);
    setTotalBeadCount(total);
    setInitialGridColorKeys(new Set(Object.keys(counts)));
    // 草稿里没有原图，用网格合成一张，保证「下载」「编辑」这些功能可用
    setOriginalImageSrc(generateSyntheticImageFromPixelData(grid.rows, { N: grid.w, M: grid.h }));
    setGranularity(grid.w);
    setGranularityInput(String(grid.w));
    setIsManualColoringMode(false);
    setSelectedColor(null);
    setIsEraseMode(false);
    setReferenceLayers([]);
    setIsMainVisible(true);
    setIsMainLocked(false);
    setDisplayMode((doc.view.displayMode as 'optimize' | 'preview' | 'beads') || 'optimize');
    showToast('已恢复上次作品');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showToast]);

  // 忽略本次：只写抑制标记，**草稿保留**（误点一次不该丢稿）
  const handleDeclineDraft = useCallback(() => {
    if (draftPrompt) markRestoreDeclined(draftPrompt.updatedAt);
    setDraftPrompt(null);
  }, [draftPrompt]);

  // 上游版本会在非 localhost 主机名强制跳转 perlerbeadsold.zippland.com，
  // 并弹出“专业工作台已上线”的导流弹窗；自有部署下两处都已删除。

    // --- 云端图纸：保存 / 载入 ---
    const openCloudSave = () => {
      if (!account.user) {
        setAccountOpen(true);
        return;
      }
      const bundle = serializeGrid(compositeGrid, {
        mode: pixelationMode,
        despeckle: despeckleMode,
      });
      if (!bundle) {
        alert('还没有生成图纸，先上传一张图片。');
        return;
      }
      setCloudBundle(bundle);
      setCloudMode('save');
      setCloudOpen(true);
    };

    const openCloudList = () => {
      if (!account.user) {
        setAccountOpen(true);
        return;
      }
      setCloudMode('list');
      setCloudOpen(true);
    };

    /** 从云端载入：把 MappedPixel[][] 灌回页面状态，走和 CSV 导入一样的恢复流程 */
    const handleCloudLoaded = (p: LoadedProject) => {
      // 主动开始新作品：旧草稿作废
      void clearDraft();
      setDraftPrompt(null);
      // 先挂上「别重新像素化」的开关，再改 originalImageSrc / granularity
      skipNextRemapRef.current = true;
      setTimeout(() => {
        skipNextRemapRef.current = false;
      }, 800);

      setMappedPixelData(p.rows);
      setGridDimensions({ N: p.w, M: p.h });
      // 旧作品没有 mode 字段：回退到改动前的默认（卡通）
      setPixelationMode(p.mode ?? PixelationMode.Dominant);
      setDespeckleMode(p.despeckle ?? 'off');

      // 颜色统计（和 CSV 导入同一套逻辑）
      const counts: { [key: string]: { count: number; color: string } } = {};
      let total = 0;
      p.rows.forEach((row) => {
        row.forEach((cell) => {
          if (cell && !cell.isExternal) {
            const k = cell.color.toUpperCase();
            if (counts[k]) counts[k].count++;
            else counts[k] = { count: 1, color: cell.color };
            total++;
          }
        });
      });
      setColorCounts(counts);
      setTotalBeadCount(total);
      setInitialGridColorKeys(new Set(Object.keys(counts)));

      // 没有原始图片，用网格合成一张，保证「下载」「编辑」这些依赖 originalImageSrc 的功能可用
      setOriginalImageSrc(generateSyntheticImageFromPixelData(p.rows, { N: p.w, M: p.h }));
      setIsManualColoringMode(false);
      setSelectedColor(null);
      setIsEraseMode(false);
      setGranularity(p.w);
      setGranularityInput(p.w.toString());
      setReferenceLayers([]);
      setStickerLayers([]);
      setIsMainVisible(true);
      setIsMainLocked(false);
      setShowBlankRatios(false);
      setCurrentCloudProjectId(p.projectId);
      setShareCode(p.shareCode ?? null);
    };

    const openShare = () => {
      if (!account.user) {
        setAccountOpen(true);
        return;
      }
      if (!mappedPixelData) {
        showToast('先生成一张图纸，再分享到画廊');
        return;
      }
      if (!serializeGrid(compositeGrid)) {
        showToast('当前画布没有可分享的豆子');
        return;
      }
      usageAction('share');
      setIsShareOpen(true);
    };

    // 支持从画廊/分享链接回来：/?code=XXXXXXXX
    // 也支持 /?account=1 直接打开登录、/?share=1 打开分享码导入。
    useEffect(() => {
      if (didHandleUrlRef.current) return;
      didHandleUrlRef.current = true;
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const wantAccount = params.get('account') === '1';
      const wantShare = params.get('share') === '1';
      if (!code && !wantAccount && !wantShare) return;

      window.history.replaceState({}, '', window.location.pathname);
      if (wantAccount) setAccountOpen(true);
      if (wantShare) setIsShareImportOpen(true);
      if (!code) return;

      getSharedProject(code)
        .then((res) => {
          const grid = deserializeGrid(res.project.data);
          if (!grid) {
            showToast('分享图纸的数据无法识别');
            return;
          }
          handleCloudLoaded({
            projectId: res.project.id,
            name: res.project.name || '分享的图纸',
            rows: grid.rows,
            w: grid.w,
            h: grid.h,
            shareCode: res.project.shareCode ?? code.toUpperCase(),
            mode: grid.mode,
            despeckle: grid.despeckle,
          });
          showToast('已导入分享图纸');
        })
        .catch((e) => {
          showToast(e instanceof ApiError ? e.message : '分享码无效或已失效');
        });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // --- Download function (ensure filename includes palette) ---
    const handleDownloadRequest = (options?: GridDownloadOptions, action: DownloadAction = 'pattern') => {
        // 只在真的走导出时记一次：这个函数在「下载设置」弹窗确认后被调用，
        // 单纯打开设置弹窗又关掉不算导出（那是最常见的半途流失，不能混进来）。
        usageAction('download');
        // 调用移动到utils/imageDownloader.ts中的downloadImage函数
        downloadImage({
          mappedPixelData: compositeGrid,
          gridDimensions,
          colorCounts,
          totalBeadCount,
          options: options || downloadOptions,
          activeBeadPalette,
          selectedColorSystem,
          action
        });
    };

    // --- Handler to toggle color exclusion ---
    const handleToggleExcludeColor = (hexKey: string) => {
        const currentExcluded = excludedColorKeys;
        const isExcluding = !currentExcluded.has(hexKey);

        if (isExcluding) {
            console.log(`---------\nAttempting to EXCLUDE color: ${hexKey}`);

            // --- 确保初始颜色键已记录 ---
            if (initialGridColorKeys.size === 0) {
                console.error("Cannot exclude color: Initial grid color keys not yet calculated.");
                alert("无法排除颜色，初始颜色数据尚未准备好，请稍候。");
                return;
            }
            console.log("Initial Grid Hex Keys:", Array.from(initialGridColorKeys));
            console.log("Currently Excluded Hex Keys (before this op):", Array.from(currentExcluded));

            const nextExcludedKeys = new Set(currentExcluded);
            nextExcludedKeys.add(hexKey);

            // --- 使用初始颜色键进行重映射目标逻辑 ---
            // 1. 从初始网格颜色集合开始（hex值）
            const potentialRemapHexKeys = new Set(initialGridColorKeys);
            console.log("Step 1: Potential Hex Keys (from initial):", Array.from(potentialRemapHexKeys));

            // 2. 移除当前要排除的hex键
            potentialRemapHexKeys.delete(hexKey);
            console.log(`Step 2: Potential Hex Keys (after removing ${hexKey}):`, Array.from(potentialRemapHexKeys));

            // 3. 移除任何*其他*当前也被排除的hex键
            currentExcluded.forEach(excludedHexKey => {
                potentialRemapHexKeys.delete(excludedHexKey);
            });
            console.log("Step 3: Potential Hex Keys (after removing other current exclusions):", Array.from(potentialRemapHexKeys));

            // 4. 基于剩余的hex值创建重映射调色板
            const remapTargetPalette = fullBeadPalette.filter(color => potentialRemapHexKeys.has(color.hex.toUpperCase()));
            const remapTargetHexKeys = remapTargetPalette.map(p => p.hex.toUpperCase());
            console.log("Step 4: Remap Target Palette Hex Keys:", remapTargetHexKeys);

            // 5. *** 关键检查 ***：如果在考虑所有排除项后，没有*初始*颜色可供映射，则阻止此次排除
            if (remapTargetPalette.length === 0) {
                console.warn(`Cannot exclude color '${hexKey}'. No other valid colors from the initial grid remain after considering all current exclusions.`);
                alert(`无法排除颜色 ${hexKey}，因为图中最初存在的其他可用颜色也已被排除。请先恢复部分其他颜色。`);
                console.log("---------");
                return; // 停止排除过程
            }
            console.log(`Remapping target palette (based on initial grid colors minus all exclusions) contains ${remapTargetPalette.length} colors.`);

            // 查找被排除颜色的RGB值用于重映射
            const excludedColorData = fullBeadPalette.find(p => p.hex.toUpperCase() === hexKey);
            // 检查排除颜色的数据是否存在
             if (!excludedColorData || !mappedPixelData || !gridDimensions) {
                 console.error("Cannot exclude color: Missing data for remapping.");
                 alert("无法排除颜色，缺少必要数据。");
                console.log("---------");
                 return;
             }

            console.log(`Remapping cells currently using excluded color: ${hexKey}`);
            // 仅在需要重映射时创建深拷贝
            const newMappedData = mappedPixelData.map(row => row.map(cell => ({...cell})));
            let remappedCount = 0;
            const { N, M } = gridDimensions;
            let firstReplacementHex: string | null = null;

            for (let j = 0; j < M; j++) {
                for (let i = 0; i < N; i++) {
                const cell = newMappedData[j]?.[i];
                    // 此条件正确地仅针对具有排除hex值的单元格
                    if (cell && !cell.isExternal && cell.color.toUpperCase() === hexKey) {
                        // *** 使用派生的 remapTargetPalette 查找最接近的颜色 ***
                    const replacementColor = findClosestPaletteColor(excludedColorData.rgb, remapTargetPalette);
                        if (!firstReplacementHex) firstReplacementHex = replacementColor.hex;
                        newMappedData[j][i] = { 
                            ...cell, 
                            key: replacementColor.key, 
                            color: replacementColor.hex 
                        };
                    remappedCount++;
                }
                }
            }
            console.log(`Remapped ${remappedCount} cells. First replacement hex found was: ${firstReplacementHex || 'N/A'}`);

            // 同时更新状态
            setExcludedColorKeys(nextExcludedKeys); // 应用此颜色的排除
            setMappedPixelData(newMappedData); // 使用重映射的数据更新

            // 基于*新*映射数据重新计算计数（以hex为键）
            const newCounts: { [hexKey: string]: { count: number; color: string } } = {};
            let newTotalCount = 0;
            newMappedData.flat().forEach(cell => {
                if (cell && cell.color && !cell.isExternal) {
                    const cellHex = cell.color.toUpperCase();
                    if (!newCounts[cellHex]) {
                        newCounts[cellHex] = { count: 0, color: cellHex };
                }
                    newCounts[cellHex].count++;
                    newTotalCount++;
                }
            });
            setColorCounts(newCounts);
            setTotalBeadCount(newTotalCount);
            // 记成一条可撤销的操作（连同色板排除集一起还原）
            commitEdit('颜色排除', mappedPixelData, newMappedData, {
              beforeExcluded: Array.from(currentExcluded),
              afterExcluded: Array.from(nextExcludedKeys),
            });
            console.log("State updated after exclusion and local remap based on initial grid colors.");
            console.log("---------");

            // ++ 在更新状态后，重新绘制 Canvas ++
            if (pixelatedCanvasRef.current && gridDimensions) {
              setMappedPixelData(newMappedData);
              // 不要调用 setGridDimensions，因为颜色排除不需要改变网格尺寸
            } else {
               console.error("Canvas ref or grid dimensions missing, skipping draw call in handleToggleExcludeColor.");
            }

        } else {
            // --- Re-including ---
            console.log(`---------\nAttempting to RE-INCLUDE color: ${hexKey}`);
            console.log(`Re-including color: ${hexKey}. Triggering full remap.`);
            const nextExcludedKeys = new Set(currentExcluded);
            nextExcludedKeys.delete(hexKey);
            setExcludedColorKeys(nextExcludedKeys);
            // 重新映射是异步的：先记住改之前的网格与色板状态，等重映射完成后记成一条可撤销操作
            pendingExcludeRef.current = {
              before: mappedPixelData,
              beforeExcluded: Array.from(currentExcluded),
              afterExcluded: Array.from(nextExcludedKeys),
            };
            // 此处无需重置 initialGridColorKeys，完全重映射会通过 pixelateImage 重新计算它
            setRemapTrigger(prev => prev + 1); // *** KEPT setRemapTrigger here for re-inclusion ***
            console.log("---------");
        }
        // ++ Exit manual mode if colors are excluded/included ++
        setIsManualColoringMode(false);
        setSelectedColor(null);
    };

  // 一键去背景：识别边缘主色并洪水填充去除
  const handleAutoRemoveBackground = () => {
    if (!mappedPixelData || !gridDimensions) {
      alert('请先生成图纸后再使用一键去背景。');
      return;
    }

    const { N, M } = gridDimensions;
    const borderCounts = new Map<string, number>();

    const countBorderCell = (row: number, col: number) => {
      const cell = mappedPixelData[row]?.[col];
      if (!cell || cell.isExternal || cell.key === TRANSPARENT_KEY) return;
      borderCounts.set(cell.key, (borderCounts.get(cell.key) || 0) + 1);
    };

    for (let col = 0; col < N; col++) {
      countBorderCell(0, col);
      if (M > 1) countBorderCell(M - 1, col);
    }
    for (let row = 1; row < M - 1; row++) {
      countBorderCell(row, 0);
      if (N > 1) countBorderCell(row, N - 1);
    }

    if (borderCounts.size === 0) {
      alert('边缘没有可识别的背景颜色。');
      return;
    }

    let targetKey = '';
    let maxCount = -1;
    borderCounts.forEach((count, key) => {
      if (count > maxCount) {
        maxCount = count;
        targetKey = key;
      }
    });

    const newPixelData = mappedPixelData.map(row => row.map(cell => ({ ...cell })));
    const visited = Array(M).fill(null).map(() => Array(N).fill(false));
    const stack: { row: number; col: number }[] = [];

    const pushIfTarget = (row: number, col: number) => {
      if (row < 0 || row >= M || col < 0 || col >= N || visited[row][col]) {
        return;
      }
      const cell = newPixelData[row][col];
      if (!cell || cell.isExternal || cell.key !== targetKey) return;
      visited[row][col] = true;
      stack.push({ row, col });
    };

    for (let col = 0; col < N; col++) {
      pushIfTarget(0, col);
      if (M > 1) pushIfTarget(M - 1, col);
    }
    for (let row = 1; row < M - 1; row++) {
      pushIfTarget(row, 0);
      if (N > 1) pushIfTarget(row, N - 1);
    }

    if (stack.length === 0) {
      alert('未找到可去除的背景区域。');
      return;
    }

    while (stack.length > 0) {
      const { row, col } = stack.pop()!;
      newPixelData[row][col] = { ...transparentColorData };
      pushIfTarget(row - 1, col);
      pushIfTarget(row + 1, col);
      pushIfTarget(row, col - 1);
      pushIfTarget(row, col + 1);
    }

    setMappedPixelData(newPixelData);

    const newColorCounts: { [hexKey: string]: { count: number; color: string } } = {};
    let newTotalCount = 0;
    newPixelData.flat().forEach(cell => {
      if (cell && !cell.isExternal && cell.key !== TRANSPARENT_KEY) {
        const cellHex = cell.color.toUpperCase();
        if (!newColorCounts[cellHex]) {
          newColorCounts[cellHex] = {
            count: 0,
            color: cellHex
          };
        }
        newColorCounts[cellHex].count++;
        newTotalCount++;
      }
    });

    setColorCounts(newColorCounts);
    setTotalBeadCount(newTotalCount);
    setInitialGridColorKeys(new Set(Object.keys(newColorCounts)));
  };

  // --- Tooltip Logic ---

  // --- Canvas Interaction ---

  // 洪水填充擦除函数
  const floodFillErase = (startRow: number, startCol: number, targetKey: string) => {
    if (!mappedPixelData || !gridDimensions) return;

    const { N, M } = gridDimensions;
    const newPixelData = mappedPixelData.map(row => row.map(cell => ({ ...cell })));
    const visited = Array(M).fill(null).map(() => Array(N).fill(false));
    
    // 使用栈实现非递归洪水填充
    const stack = [{ row: startRow, col: startCol }];
    
    while (stack.length > 0) {
      const { row, col } = stack.pop()!;
      
      // 检查边界
      if (row < 0 || row >= M || col < 0 || col >= N || visited[row][col]) {
        continue;
      }
      
      const currentCell = newPixelData[row][col];
      
      // 检查是否是目标颜色且不是外部区域
      if (!currentCell || currentCell.isExternal || currentCell.key !== targetKey) {
        continue;
      }
      
      // 标记为已访问
      visited[row][col] = true;
      
      // 擦除当前像素（设为透明）
      newPixelData[row][col] = { ...transparentColorData };
      
      // 添加相邻像素到栈中
      stack.push(
        { row: row - 1, col }, // 上
        { row: row + 1, col }, // 下
        { row, col: col - 1 }, // 左
        { row, col: col + 1 }  // 右
      );
    }
    
    // 更新状态
    commitEdit('擦除', mappedPixelData, newPixelData);
    setMappedPixelData(newPixelData);

    // 重新计算颜色统计
    if (colorCounts) {
      const newColorCounts: { [hexKey: string]: { count: number; color: string } } = {};
      let newTotalCount = 0;
      
      newPixelData.flat().forEach(cell => {
        if (cell && !cell.isExternal && cell.key !== TRANSPARENT_KEY) {
          const cellHex = cell.color.toUpperCase();
          if (!newColorCounts[cellHex]) {
            newColorCounts[cellHex] = {
              count: 0,
              color: cellHex
            };
          }
          newColorCounts[cellHex].count++;
          newTotalCount++;
        }
      });
      
      setColorCounts(newColorCounts);
      setTotalBeadCount(newTotalCount);
    }
  };

  // ++ Re-introduce the combined interaction handler ++
  const handleCanvasInteraction = (
    clientX: number, 
    clientY: number, 
    pageX: number, 
    pageY: number, 
    isClick: boolean = false,
    isTouchEnd: boolean = false
  ) => {
    // 如果是触摸结束或鼠标离开事件，隐藏提示
    if (isTouchEnd) {
      setTooltipData(null);
      return;
    }

    const canvas = pixelatedCanvasRef.current;
    if (!canvas || !mappedPixelData || !gridDimensions) {
      setTooltipData(null);
      return;
    }

    // 主体图层被锁定后，编辑模式只允许查看，不允许改格子
    if (isManualColoringMode && isMainLocked) {
      setTooltipData(null);
      return;
    }

    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;

    const { N, M } = gridDimensions;
    const cellWidthOutput = canvas.width / N;
    const cellHeightOutput = canvas.height / M;

    const i = Math.floor(canvasX / cellWidthOutput);
    const j = Math.floor(canvasY / cellHeightOutput);

    if (i >= 0 && i < N && j >= 0 && j < M) {
      const cellData = mappedPixelData[j][i];

      // 拼豆施工模式：点格子标记为「已摆放 / 取消摆放」
      if (isClick && displayMode === 'beads' && !isManualColoringMode && cellData && !cellData.isExternal) {
        const key = cellKey(i, j);
        setBeadLastPlaced({ i, j });
        setBeadPlaced((prev) => {
          const next = new Set(prev);
          if (next.has(key)) next.delete(key);
          else next.add(key);
          return next;
        });
        return;
      }

      // 编辑工具：粘贴模式 → 点画布即贴上剪贴板
      if (isClick && isManualColoringMode && isPasteMode) {
        handlePasteAt(i, j);
        return;
      }

      // 选中贴纸层时，网格编辑类工具整体停用（贴纸是独立层，只能整体管理）
      if (
        isManualColoringMode &&
        stickerLayerSelected &&
        STICKER_SELECTED_BLOCKED_TOOLS.includes(editTool)
      ) {
        return;
      }

      // 编辑工具：取色 → 拾取该格颜色作为当前色
      if (isClick && isManualColoringMode && editTool === 'picker' && cellData && !cellData.isExternal) {
        setSelectedColor({ key: cellData.key, color: cellData.color });
        setHighlightColorKey(cellData.key);
        setIsEraseMode(false);
        setColorReplaceState({ isActive: false, step: 'select-source' });
        showToast(`已拾取颜色 ${cellData.key}`);
        return;
      }

      // 编辑工具：填充 → 用当前色替换连通同色区域
      if (isClick && isManualColoringMode && editTool === 'fill' && selectedColor && cellData) {
        const cells = floodFillCells(mappedPixelData, i, j, gridDimensions);
        // 改动前的快照：paintCells 会把 dataRef.current 换成新网格
        const before = dataRef.current;
        if (paintCells(cells, selectedColor)) {
          commitEdit('填充', before, dataRef.current);
          showToast(`已填充 ${cells.length} 格`);
        }
        return;
      }

      // 编辑工具：直线 / 矩形（没有拖动时按当前点画一个最小形状）
      if (
        isClick &&
        isManualColoringMode &&
        (editTool === 'line' || editTool === 'rect') &&
        selectedColor
      ) {
        const cells =
          editTool === 'line'
            ? lineCells(i, j, i, j)
            : rectCells(i, j, i, j, rectFilled, gridDimensions, mirrorX, mirrorY);
        const before = dataRef.current;
        paintCells(cells, selectedColor);
        commitEdit(editTool === 'line' ? '直线' : '矩形', before, dataRef.current);
        return;
      }

      // 编辑工具：形状盖章 → 生成独立的贴纸层（不写进主体网格）
      if (isClick && isManualColoringMode && editTool === 'shape' && selectedColor) {
        const cells = stickerCells(stickerShape, stickerStyle, stickerSize, i, j, gridDimensions);
        if (cells.length > 0) {
          const layer = createStickerLayer({
            shape: stickerShape,
            style: stickerStyle,
            size: stickerSize,
            cells,
            color: selectedColor.color,
            key: selectedColor.key,
            centerI: i,
            centerJ: j,
          });
          const beforeLayers = stickerLayers;
          const afterLayers = [...stickerLayers, layer];
          setStickerLayers(afterLayers);
          setSelectedStickerId(layer.id);
          // 网格没变、只有图层变了：撤销靠图层快照还原
          commitEdit('形状盖章', dataRef.current, dataRef.current, {
            beforeLayers,
            afterLayers,
          });
          showToast('已生成贴纸图层');
        }
        return;
      }

      // 编辑工具：橡皮（点一下擦一格）
      if (isClick && isManualColoringMode && editTool === 'eraser') {
        const before = dataRef.current;
        paintCells(brushCells(i, j, brushSize, gridDimensions), transparentColorData);
        commitEdit('橡皮', before, dataRef.current);
        return;
      }

      // 颜色替换模式逻辑 - 选择源颜色
      if (isClick && colorReplaceState.isActive && colorReplaceState.step === 'select-source') {
        if (cellData && !cellData.isExternal && cellData.key && cellData.key !== TRANSPARENT_KEY) {
          // 执行选择源颜色
          handleCanvasColorSelect({
            key: cellData.key,
            color: cellData.color
          });
          setTooltipData(null);
        }
        return;
      }

      // 一键擦除模式逻辑
      if (isClick && isEraseMode) {
        if (cellData && !cellData.isExternal && cellData.key && cellData.key !== TRANSPARENT_KEY) {
          // 执行洪水填充擦除
          floodFillErase(j, i, cellData.key);
          setIsEraseMode(false); // 擦除完成后退出擦除模式
          setTooltipData(null);
        }
        return;
      }

      // Manual Coloring Logic - 保持原有的上色逻辑
      if (isClick && isManualColoringMode && selectedColor) {
        // 手动上色模式逻辑保持不变
        // ...现有代码...
        const newPixelData = mappedPixelData.map(row => row.map(cell => ({ ...cell })));
        const currentCell = newPixelData[j]?.[i];

        if (!currentCell) return;

        const previousKey = currentCell.key;
        const wasExternal = currentCell.isExternal;
        
        let newCellData: MappedPixel;
        
        if (selectedColor.key === TRANSPARENT_KEY) {
          newCellData = { ...transparentColorData };
        } else {
          newCellData = { ...selectedColor, isExternal: false };
        }

        // Only update if state changes
        if (newCellData.key !== previousKey || newCellData.isExternal !== wasExternal) {
          newPixelData[j][i] = newCellData;
          commitEdit('上色', mappedPixelData, newPixelData);
          setMappedPixelData(newPixelData);

          // Update color counts
          if (colorCounts) {
            const newColorCounts = { ...colorCounts };
            let newTotalCount = totalBeadCount;

            // 处理之前颜色的减少（使用hex值）
            if (!wasExternal && previousKey !== TRANSPARENT_KEY) {
              const previousCell = mappedPixelData[j][i];
              const previousHex = previousCell?.color?.toUpperCase();
              if (previousHex && newColorCounts[previousHex]) {
                newColorCounts[previousHex].count--;
                if (newColorCounts[previousHex].count <= 0) {
                  delete newColorCounts[previousHex];
              }
              newTotalCount--;
              }
            }

            // 处理新颜色的增加（使用hex值）
            if (!newCellData.isExternal && newCellData.key !== TRANSPARENT_KEY) {
              const newHex = newCellData.color.toUpperCase();
              if (!newColorCounts[newHex]) {
                newColorCounts[newHex] = {
                  count: 0,
                  color: newHex
                };
              }
              newColorCounts[newHex].count++;
              newTotalCount++;
            }

            setColorCounts(newColorCounts);
            setTotalBeadCount(newTotalCount);
          }
        }
        
        // 上色操作后隐藏提示
        setTooltipData(null);
      }
      // Tooltip Logic (非手动上色模式点击或悬停)
      else if (!isManualColoringMode) {
        // 只有单元格实际有内容（非背景/外部区域）才会显示提示
        if (cellData && !cellData.isExternal && cellData.key) {
          // 检查是否已经显示了提示框，并且是否点击的是同一个位置
          // 对于移动设备，位置可能有细微偏差，所以我们检查单元格索引而不是具体坐标
          if (tooltipData) {
            // 如果已经有提示框，计算当前提示框对应的格子的索引
            const tooltipRect = canvas.getBoundingClientRect();
            
            // 还原提示框位置为相对于canvas的坐标
            const prevX = tooltipData.x; // 页面X坐标
            const prevY = tooltipData.y; // 页面Y坐标
            
            // 转换为相对于canvas的坐标
            const prevCanvasX = (prevX - tooltipRect.left) * scaleX;
            const prevCanvasY = (prevY - tooltipRect.top) * scaleY;
            
            // 计算之前显示提示框位置对应的网格索引
            const prevCellI = Math.floor(prevCanvasX / cellWidthOutput);
            const prevCellJ = Math.floor(prevCanvasY / cellHeightOutput);
            
            // 如果点击的是同一个格子，则切换tooltip的显示/隐藏状态
            if (i === prevCellI && j === prevCellJ) {
              setTooltipData(null); // 隐藏提示
              return;
            }
          }
          
          // 计算相对于main元素的位置
          const mainElement = mainRef.current;
          if (mainElement) {
            const mainRect = mainElement.getBoundingClientRect();
            // 计算相对于main元素的坐标
            const relativeX = pageX - mainRect.left - window.scrollX;
            const relativeY = pageY - mainRect.top - window.scrollY;
            
            // 如果是移动/悬停到一个新的有效格子，或者点击了不同的格子，则显示提示
            setTooltipData({
              x: relativeX,
              y: relativeY,
              key: cellData.key,
              color: cellData.color,
            });
          } else {
            // 如果没有找到main元素，使用原始坐标
            setTooltipData({
              x: pageX,
              y: pageY,
              key: cellData.key,
              color: cellData.color,
            });
          }
        } else {
          // 如果点击/悬停在外部区域或背景上，隐藏提示
          setTooltipData(null);
        }
      }
    } else {
      // 如果点击/悬停在画布外部，隐藏提示
      setTooltipData(null);
    }
  };

  // ---- 编辑工具的实现（画笔 / 橡皮 / 取色 / 填充 / 直线 / 矩形 / 选区） ----

  /** 屏幕坐标 → 格子坐标 */
  const cellFromClient = (clientX: number, clientY: number): { i: number; j: number } | null => {
    const canvas = pixelatedCanvasRef.current;
    if (!canvas || !gridDimensions) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const canvasX = (clientX - rect.left) * scaleX;
    const canvasY = (clientY - rect.top) * scaleY;
    const { N, M } = gridDimensions;
    const i = Math.floor(canvasX / (canvas.width / N));
    const j = Math.floor(canvasY / (canvas.height / M));
    if (i < 0 || j < 0 || i >= N || j >= M) return null;
    return { i, j };
  };

  /** 把一批格子刷成指定颜色；返回是否真的改了内容 */
  const paintCells = (cells: CellCoord[], paint: MappedPixel): boolean => {
    const data = dataRef.current;
    if (!data || cells.length === 0) return false;
    const next = data.map((row) => row.map((cell) => ({ ...cell })));
    const target =
      paint.key === TRANSPARENT_KEY ? { ...transparentColorData } : { ...paint, isExternal: false };
    let changed = false;
    for (const [i, j] of cells) {
      const cur = next[j]?.[i];
      if (!cur) continue;
      if (cur.key === target.key && cur.isExternal === target.isExternal) continue;
      next[j][i] = target;
      changed = true;
    }
    if (!changed) return false;
    dataRef.current = next;
    setMappedPixelData(next);
    const stats = recalculateColorStats(next);
    setColorCounts(stats.colorCounts);
    setTotalBeadCount(stats.totalCount);
    return true;
  };

  /** 形状工具（直线 / 矩形）按拖拽起点重新画一遍；每次都从拖拽前的快照重画 */
  const applyShapePreview = (start: { i: number; j: number }, end: { i: number; j: number }) => {
    const base = dragBaseRef.current;
    if (!base || !gridDimensions) return;
    const next = base.map((row) => row.map((cell) => ({ ...cell })));
    const cells =
      editTool === 'line'
        ? lineCells(start.i, start.j, end.i, end.j)
        : rectCells(start.i, start.j, end.i, end.j, rectFilled, gridDimensions, mirrorX, mirrorY);
    const paint: MappedPixel =
      editTool === 'eraser'
        ? transparentColorData
        : selectedColor ?? transparentColorData;
    for (const [i, j] of cells) {
      const cur = next[j]?.[i];
      if (!cur) continue;
      next[j][i] =
        paint.key === TRANSPARENT_KEY ? { ...transparentColorData } : { ...paint, isExternal: false };
    }
    dataRef.current = next;
    setMappedPixelData(next);
    const stats = recalculateColorStats(next);
    setColorCounts(stats.colorCounts);
    setTotalBeadCount(stats.totalCount);
  };

  /** 拖拽过程中的绘制（画笔 / 橡皮 / 形状 / 直线矩形 / 选区） */
  const applyDragPaint = (
    phase: 'start' | 'move' | 'end',
    cell: { i: number; j: number },
    dims: { N: number; M: number }
  ) => {
    // 选中贴纸层时停用网格编辑类工具
    if (stickerLayerSelected) return;
    if (phase === 'start') {
      dragStartRef.current = cell;
      const base = dataRef.current;
      if (base) {
        dragBaseRef.current = base.map((row) => row.map((c) => ({ ...c })));
      }
      if (editTool === 'select') {
        setSelection({ startI: cell.i, startJ: cell.j, endI: cell.i, endJ: cell.j });
      }
      return;
    }

    const start = dragStartRef.current;
    if (!start) return;

    if (editTool === 'brush' || editTool === 'eraser') {
      const paint: MappedPixel =
        editTool === 'eraser'
          ? transparentColorData
          : selectedColor ?? transparentColorData;
      if (paint.key === TRANSPARENT_KEY && editTool === 'brush') return;
      paintCells(brushCells(cell.i, cell.j, brushSize, dims), paint);
      return;
    }

    if (editTool === 'shape') {
      // 形状盖章生成独立的贴纸层，不写进主体网格；
      // 拖拽时不做连续盖章，抬手后按点击位置生成一层。
      return;
    }

    if (editTool === 'line' || editTool === 'rect') {
      applyShapePreview(start, cell);
      return;
    }

    if (editTool === 'select') {
      setSelection((prev) =>
        prev
          ? { ...prev, endI: cell.i, endJ: cell.j }
          : { startI: cell.i, startJ: cell.j, endI: cell.i, endJ: cell.j }
      );
    }
  };

  /** 画布拖拽事件（直线 / 矩形 / 选区 / 连续画笔） */
  const handleCanvasDragEvent = (
    phase: 'start' | 'move' | 'end',
    clientX: number,
    clientY: number
  ) => {
    if (!isManualColoringMode || !gridDimensions) return;
    const cell = cellFromClient(clientX, clientY);
    if (!cell) return;

    applyDragPaint(phase, cell, gridDimensions);

    // 收尾：整段拖拽记成一步撤销（画笔 / 橡皮 / 形状 / 直线 / 矩形都算一步）
    if (phase === 'end') {
      handleCanvasDragEnd();
    }
  };

  /** 拖拽结束：形状类工具记一步撤回 */
  const handleCanvasDragEnd = () => {
    const base = dragBaseRef.current;
    if (base && dataRef.current) {
      const label =
        editTool === 'line'
          ? '直线'
          : editTool === 'rect'
            ? '矩形'
            : editTool === 'shape'
              ? '形状盖章'
              : editTool === 'eraser'
                ? '橡皮'
                : '画笔';
      // 一次拖拽 = 一步撤销
      commitEdit(label, base, dataRef.current);
    }
    dragStartRef.current = null;
    dragBaseRef.current = null;
  };

  /** 选区相关操作 */
  const handleCopySelection = (cut: boolean) => {
    if (!selection || !dataRef.current) return;
    const rows: MappedPixel[][] = [];
    const top = Math.min(selection.startJ, selection.endJ);
    const bottom = Math.max(selection.startJ, selection.endJ);
    const left = Math.min(selection.startI, selection.endI);
    const right = Math.max(selection.startI, selection.endI);
    for (let j = top; j <= bottom; j++) {
      const row: MappedPixel[] = [];
      for (let i = left; i <= right; i++) {
        row.push({ ...(dataRef.current[j]?.[i] ?? transparentColorData) });
      }
      rows.push(row);
    }
    setClipboard(rows);
    if (cut) {
      handleDeleteSelection();
    }
    showToast(cut ? '已剪切，可点「粘贴」放到别处' : '已复制选区');
  };

  const handleDeleteSelection = () => {
    if (!selection || !dataRef.current) return;
    const data = dataRef.current;
    const next = data.map((row) => row.map((cell) => ({ ...cell })));
    for (const [i, j] of regionCells(selection)) {
      if (next[j]?.[i]) next[j][i] = { ...transparentColorData };
    }
    dataRef.current = next;
    commitEdit('删除选区', data, next);
    setMappedPixelData(next);
    const stats = recalculateColorStats(next);
    setColorCounts(stats.colorCounts);
    setTotalBeadCount(stats.totalCount);
  };

  const handlePasteClipboard = () => {
    if (!clipboard) return;
    setIsPasteMode(true);
    setEditTool('select');
    showToast('点画布放置粘贴内容');
  };

  /** 粘贴模式：点画布即把剪贴板贴上去 */
  const handlePasteAt = (i: number, j: number) => {
    if (!clipboard || !dataRef.current || !gridDimensions) return;
    const data = dataRef.current;
    const next = data.map((row) => row.map((cell) => ({ ...cell })));
    for (let r = 0; r < clipboard.length; r++) {
      for (let c = 0; c < clipboard[r].length; c++) {
        const x = i + c;
        const y = j + r;
        if (x < 0 || y < 0 || x >= gridDimensions.N || y >= gridDimensions.M) continue;
        next[y][x] = { ...clipboard[r][c] };
      }
    }
    dataRef.current = next;
    commitEdit('粘贴', data, next);
    setMappedPixelData(next);
    const stats = recalculateColorStats(next);
    setColorCounts(stats.colorCounts);
    setTotalBeadCount(stats.totalCount);
    setIsPasteMode(false);
    showToast('已粘贴');
  };

  // 处理自定义色板中单个颜色的选择变化
  const handleSelectionChange = (hexValue: string, isSelected: boolean) => {
    const normalizedHex = hexValue.toUpperCase();
    setCustomPaletteSelections(prev => ({
      ...prev,
      [normalizedHex]: isSelected
    }));
    setIsCustomPalette(true);
  };

  // 保存自定义色板并应用
  const handleSaveCustomPalette = () => {
    savePaletteSelections(customPaletteSelections);
    setIsCustomPalette(true);
    setIsCustomPaletteEditorOpen(false);
    // 触发图像重新处理
    setRemapTrigger(prev => prev + 1);
    clearEditHistory(); // 整图重映射，旧的编辑历史不再适用
    // 退出手动上色模式
    setIsManualColoringMode(false);
    setSelectedColor(null);
    setIsEraseMode(false);
  };

  // ++ 新增：导出自定义色板配置 ++
  const handleExportCustomPalette = () => {
    const selectedHexValues = Object.entries(customPaletteSelections)
      .filter(([, isSelected]) => isSelected)
      .map(([hexValue]) => hexValue);

    if (selectedHexValues.length === 0) {
      alert("当前没有选中的颜色，无法导出。");
      return;
    }

    // 导出格式：仅基于hex值
    const exportData = {
      version: "3.0", // 新版本号
      selectedHexValues: selectedHexValues,
      exportDate: new Date().toISOString(),
      totalColors: selectedHexValues.length
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'custom-perler-palette.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ++ 新增：处理导入的色板文件 ++
  const handleImportPaletteFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const content = e.target?.result as string;
        const data = JSON.parse(content);

        // 检查文件格式
        if (!Array.isArray(data.selectedHexValues)) {
          throw new Error("无效的文件格式：文件必须包含 'selectedHexValues' 数组。");
        }

        console.log("检测到基于hex值的色板文件");

        const importedHexValues = data.selectedHexValues as string[];
        const validHexValues: string[] = [];
        const invalidHexValues: string[] = [];

        // 验证hex值
        importedHexValues.forEach(hex => {
          const normalizedHex = hex.toUpperCase();
          const colorData = fullBeadPalette.find(color => color.hex.toUpperCase() === normalizedHex);
          if (colorData) {
            validHexValues.push(normalizedHex);
          } else {
            invalidHexValues.push(hex);
          }
        });

        if (invalidHexValues.length > 0) {
          console.warn("导入时发现无效的hex值:", invalidHexValues);
          alert(`导入完成，但以下颜色无效已被忽略：\n${invalidHexValues.join(', ')}`);
        }

        if (validHexValues.length === 0) {
          alert("导入的文件中不包含任何有效的颜色。");
          return;
        }

        console.log(`成功验证 ${validHexValues.length} 个有效的hex值`);

        // 基于有效的hex值创建新的selections对象
        const allHexValues = fullBeadPalette.map(color => color.hex.toUpperCase());
        const newSelections = presetToSelections(allHexValues, validHexValues);
        setCustomPaletteSelections(newSelections);
        setIsCustomPalette(true); // 标记为自定义
        alert(`成功导入 ${validHexValues.length} 个颜色！`);

      } catch (error) {
        console.error("导入色板配置失败:", error);
        alert(`导入失败: ${error instanceof Error ? error.message : '未知错误'}`);
      } finally {
        // 重置文件输入，以便可以再次导入相同的文件
        if (event.target) {
          event.target.value = '';
        }
      }
    };
    reader.onerror = () => {
      alert("读取文件失败。");
       // 重置文件输入
      if (event.target) {
        event.target.value = '';
      }
    };
    reader.readAsText(file);
  };

  // ++ 新增：触发导入文件选择 ++
  const triggerImportPalette = () => {
    importPaletteInputRef.current?.click();
  };

  // 新增：处理颜色高亮
  const handleHighlightColor = (colorHex: string) => {
    setHighlightColorKey(colorHex);
  };

  // 新增：高亮完成回调
  const handleHighlightComplete = () => {
    setHighlightColorKey(null);
  };

  // 新增：切换完整色板显示
  const handleToggleFullPalette = () => {
    setShowFullPalette(!showFullPalette);
  };

  // 新增：处理颜色选择，同时管理模式切换
  const handleColorSelect = (colorData: { key: string; color: string; isExternal?: boolean }) => {
    // 如果选择的是橡皮擦（透明色）且当前在颜色替换模式，退出替换模式
    if (colorData.key === TRANSPARENT_KEY && colorReplaceState.isActive) {
      setColorReplaceState({
        isActive: false,
        step: 'select-source'
      });
      setHighlightColorKey(null);
    }
    
    // 选择任何颜色（包括橡皮擦）时，都应该退出一键擦除模式
    if (isEraseMode) {
      setIsEraseMode(false);
    }
    
    // 设置选中的颜色
    setSelectedColor(colorData);
  };

  // 新增：颜色替换相关处理函数
  const handleColorReplaceToggle = () => {
    setColorReplaceState(prev => {
      if (prev.isActive) {
        // 退出替换模式
        return {
          isActive: false,
          step: 'select-source'
        };
      } else {
        // 进入替换模式
        // 只退出冲突的模式，但保持在手动上色模式下
        setIsEraseMode(false);
        setSelectedColor(null);
        return {
          isActive: true,
          step: 'select-source'
        };
      }
    });
  };

  // 新增：处理从画布选择源颜色
  const handleCanvasColorSelect = (colorData: { key: string; color: string }) => {
    if (colorReplaceState.isActive && colorReplaceState.step === 'select-source') {
      // 高亮显示选中的颜色
      setHighlightColorKey(colorData.color);
      // 进入第二步：选择目标颜色
      setColorReplaceState({
        isActive: true,
        step: 'select-target',
        sourceColor: colorData
      });
    }
  };

  // 新增：执行颜色替换
  const handleColorReplace = (sourceColor: { key: string; color: string }, targetColor: { key: string; color: string }) => {
    if (!mappedPixelData || !gridDimensions) return;

    const { N, M } = gridDimensions;
    const newPixelData = mappedPixelData.map(row => row.map(cell => ({ ...cell })));
    let replaceCount = 0;

    // 遍历所有像素，替换匹配的颜色
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const currentCell = newPixelData[j][i];
        if (currentCell && !currentCell.isExternal && 
            currentCell.color.toUpperCase() === sourceColor.color.toUpperCase()) {
          // 替换颜色
          newPixelData[j][i] = {
            key: targetColor.key,
            color: targetColor.color,
            isExternal: false
          };
          replaceCount++;
        }
      }
    }

    if (replaceCount > 0) {
      // 更新像素数据
      commitEdit('替换颜色', mappedPixelData, newPixelData);
      setMappedPixelData(newPixelData);

      // 重新计算颜色统计
      if (colorCounts) {
        const newColorCounts: { [hexKey: string]: { count: number; color: string } } = {};
        let newTotalCount = 0;

        newPixelData.flat().forEach(cell => {
          if (cell && !cell.isExternal && cell.key !== TRANSPARENT_KEY) {
            const cellHex = cell.color.toUpperCase();
            if (!newColorCounts[cellHex]) {
              newColorCounts[cellHex] = {
                count: 0,
                color: cellHex
              };
            }
            newColorCounts[cellHex].count++;
            newTotalCount++;
          }
        });

        setColorCounts(newColorCounts);
        setTotalBeadCount(newTotalCount);
      }

      console.log(`颜色替换完成：将 ${replaceCount} 个 ${sourceColor.key} 替换为 ${targetColor.key}`);
    }

    // 退出替换模式
    setColorReplaceState({
      isActive: false,
      step: 'select-source'
    });
    
    // 清除高亮
    setHighlightColorKey(null);
  };

  // 生成完整色板数据（用户自定义色板中选中的所有颜色）
  const fullPaletteColors = useMemo(() => {
    const selectedColors: { key: string; color: string }[] = [];
    
    Object.entries(customPaletteSelections).forEach(([hexValue, isSelected]) => {
      if (isSelected) {
        // 根据选择的色号系统获取显示的色号
        const displayKey = getColorKeyByHex(hexValue, selectedColorSystem);
        selectedColors.push({
          key: displayKey,
          color: hexValue
        });
      }
    });
    
    // 使用色相排序而不是色号排序
    return sortColorsByHue(selectedColors);
  }, [customPaletteSelections, selectedColorSystem]);

  const shareBundle = useMemo(
    () => serializeGrid(compositeGrid, { mode: pixelationMode, despeckle: despeckleMode }),
    [compositeGrid, pixelationMode, despeckleMode]
  );

  // 拼豆施工：按颜色统计进度，当前该摆的颜色由「引导模式」决定（最近 / 大块 / 边缘优先）
  const beadStats = useMemo(
    () => computeBeadStats(mappedPixelData, gridDimensions, beadPlaced),
    [mappedPixelData, gridDimensions, beadPlaced]
  );
  const beadGuidanceContext = useMemo(
    () => ({
      lastPlaced: beadLastPlaced,
      dims: gridDimensions ?? { N: 0, M: 0 },
    }),
    [beadLastPlaced, gridDimensions]
  );
  const beadSortedStats = useMemo(
    () => sortBeadStats(beadStats, beadGuidanceMode, beadGuidanceContext),
    [beadStats, beadGuidanceMode, beadGuidanceContext]
  );
  const beadCurrent = useMemo(() => {
    if (beadCurrentKey) {
      const picked = beadStats.find((s) => s.key === beadCurrentKey);
      // 该色已摆满就自动换下一个该摆的颜色（参考站是摆满一种自动跳下一种）
      if (picked && picked.remaining > 0) return picked;
    }
    return pickNextColor(beadStats, beadGuidanceMode, beadGuidanceContext);
  }, [beadStats, beadCurrentKey, beadGuidanceMode, beadGuidanceContext]);
  // 当前该摆的色在「色号系统」下的显示名（MARD 之类的色号，而不是 #RRGGBB）。
  // 用户是照着色号去买豆、对豆的，施工条只给 hex 没有用。
  // getColorKeyByHex 找不到映射时返回 '?'，那种情况回退原来的 key，别显示问号。
  const beadCurrentLabel = useMemo(() => {
    if (!beadCurrent) return '';
    const code = getColorKeyByHex(beadCurrent.color.toUpperCase(), selectedColorSystem);
    return code === '?' ? beadCurrent.key : code;
  }, [beadCurrent, selectedColorSystem]);
  // 色板条上每个颜色的「换到 X」标签也用色号
  const beadLabelByKey = useMemo(() => {
    const map = new Map<string, string>();
    for (const stat of beadStats) {
      const code = getColorKeyByHex(stat.color.toUpperCase(), selectedColorSystem);
      map.set(stat.key, code === '?' ? stat.key : code);
    }
    return map;
  }, [beadStats, selectedColorSystem]);
  const beadPlacedTotal = useMemo(
    () => beadStats.reduce((sum, s) => sum + s.placed, 0),
    [beadStats]
  );
  const beadTotalCells = useMemo(
    () => beadStats.reduce((sum, s) => sum + s.total, 0),
    [beadStats]
  );

  // 计时器：只在拼豆模式里跑
  useEffect(() => {
    if (!beadTimerRunning || displayMode !== 'beads') return;
    const timer = window.setInterval(() => setBeadElapsed((v) => v + 1), 1000);
    return () => window.clearInterval(timer);
  }, [beadTimerRunning, displayMode]);

  // 施工完成撒花：全部摆完放一次；撤掉任意一颗后重置，再拼满会再放
  const beadCelebratedRef = useRef(false);
  useEffect(() => {
    const done = beadTotalCells > 0 && beadPlacedTotal >= beadTotalCells;
    if (!done) {
      beadCelebratedRef.current = false;
      return;
    }
    if (displayMode !== 'beads' || !beadCelebration || beadCelebratedRef.current) return;
    beadCelebratedRef.current = true;
    setBeadCelebrationSubtitle('全部拼完啦！');
    setBeadCelebrating(true);
  }, [beadPlacedTotal, beadTotalCells, displayMode, beadCelebration]);

  /**
   * 定位：把「当前该拼的格子」滚到屏幕正中。
   *
   * 优先级：当前色第一个未摆格 → 任意未摆格 → 当前色第一个格（都拼完了就看成果）。
   * 光滚过去还不够 —— 画面里色块长得都差不多（用户另一个吐槽就是对比度不够），
   * 所以停稳后在目标格上闪 2 秒的双色描边，让用户一眼看到「是这一格」。
   */
  const handleBeadLocate = useCallback(() => {
    const container = scrollContainerRef.current;
    const canvas = pixelatedCanvasRef.current;
    const dims = gridDimensions;
    const data = mappedPixelData;
    if (!container || !canvas || !dims || !data) return;

    const { N, M } = dims;
    const curKey = beadCurrent?.key ?? null;
    let ti = -1;
    let tj = -1;
    const scan = (match: (cell: MappedPixel, placed: boolean) => boolean) => {
      for (let j = 0; j < M && ti < 0; j++) {
        for (let i = 0; i < N; i++) {
          const cell = data[j]?.[i];
          if (!cell || cell.isExternal) continue;
          if (match(cell, beadPlaced.has(cellKey(i, j)))) {
            ti = i;
            tj = j;
            return true;
          }
        }
      }
      return false;
    };
    if (curKey) scan((c, placed) => c.key === curKey && !placed);
    if (ti < 0) scan((_c, placed) => !placed);
    if (ti < 0 && curKey) scan((c) => c.key === curKey);

    const w = canvas.offsetWidth;
    const h = canvas.offsetHeight;
    // 目标点在「滚动内容坐标系」里的位置：用实际渲染位置倒推，
    // 这样画布外面那圈定位余量（px-[50vw] 之类）会自动被算进去
    const cRect = container.getBoundingClientRect();
    const canvasLeft = canvas.getBoundingClientRect().left - cRect.left + container.scrollLeft;
    const canvasTop = canvas.getBoundingClientRect().top - cRect.top + container.scrollTop;
    const targetX = ti >= 0 ? canvasLeft + ((ti + 0.5) / N) * w : canvasLeft + w / 2;
    const targetY = tj >= 0 ? canvasTop + ((tj + 0.5) / M) * h : canvasTop + h / 2;

    // 居中的参照是「滚动容器在屏幕上真正可见的那一块」的中心 ——
    // 手机上滚动容器可能比屏幕高，拿容器自己的中心当目标会偏到屏幕外。
    const visLeft = Math.max(cRect.left, 0);
    const visRight = Math.min(cRect.right, typeof window === 'undefined' ? cRect.right : window.innerWidth);
    const visTop = Math.max(cRect.top, 0);
    const visBottom = Math.min(cRect.bottom, typeof window === 'undefined' ? cRect.bottom : window.innerHeight);
    const centerContentX = (visLeft + visRight) / 2 - cRect.left + container.scrollLeft;
    const centerContentY = (visTop + visBottom) / 2 - cRect.top + container.scrollTop;

    container.scrollTo({
      left: Math.max(0, container.scrollLeft + (targetX - centerContentX)),
      top: Math.max(0, container.scrollTop + (targetY - centerContentY)),
      behavior: 'smooth',
    });

    if (ti >= 0) {
      setBeadLocateFlash({ i: ti, j: tj });
      if (beadLocateTimerRef.current) window.clearTimeout(beadLocateTimerRef.current);
      beadLocateTimerRef.current = window.setTimeout(() => setBeadLocateFlash(null), 2000);
    }
  }, [gridDimensions, mappedPixelData, beadPlaced, beadCurrent]);

  /**
   * ✓ 这个颜色全拼好了 → 完结撒花。
   *
   * 点一下把当前色剩下的格子一并标成「已摆」（用户确认这个颜色做完了），
   * 并放一次单色撒花；剩余为 0 时就是纯粹的庆祝。随后引导会自动挑下一种颜色。
   */
  const handleBeadColorDone = useCallback(() => {
    const cur = beadCurrent;
    if (!cur || !mappedPixelData || !gridDimensions) return;

    const { N, M } = gridDimensions;
    const next = new Set(beadPlaced);
    let filled = 0;
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const cell = mappedPixelData[j]?.[i];
        if (cell && !cell.isExternal && cell.key === cur.key) {
          const k = cellKey(i, j);
          if (!next.has(k)) {
            next.add(k);
            filled++;
          }
        }
      }
    }
    setBeadPlaced(next);
    setBeadCurrentKey(null); // 交给引导自动挑下一种

    if (beadCelebration) {
      setBeadCelebrationSubtitle('这个颜色拼完了！');
      setBeadCelebrating(true);
    }
    showToast(filled > 0 ? `${beadCurrentLabel} 完成（补记 ${filled} 颗）` : `${beadCurrentLabel} 完成！`);
  }, [beadCurrent, mappedPixelData, gridDimensions, beadPlaced, beadCelebration, beadCurrentLabel]);

  // 卸载定位闪烁的定时器
  useEffect(() => {
    return () => {
      if (beadLocateTimerRef.current) window.clearTimeout(beadLocateTimerRef.current);
    };
  }, []);

  /**
   * 专注拼豆（清屏）：顶栏 / 底栏 / 色板条 / 信息行全藏掉，只留施工条和右下角三个钮。
   * 只影响手机（所有隐藏都用 max-lg:hidden），桌面行为不变。
   */
  const toggleBeadCleanMode = useCallback(() => {
    setBeadCleanMode((prev) => {
      const next = !prev;
      if (next) {
        // 清屏时把抽屉与调色盘一并收起，否则它们会残留成悬浮层
        setMobileDockTab(null);
        setIsFloatingPaletteOpen(false);
      }
      return next;
    });
  }, []);


  // 顶栏四个视图互斥切换：编辑态沿用原有的手动上色模式。
  // 用 useCallback 固化引用——库存预检的确认/跳过回调依赖它，引用不稳定会
  // 把旧的 isManualColoringMode 关进闭包（曾导致确认后仍处于编辑态、点画布误触画笔/填充）。
  const enterWorkspaceMode = useCallback(
    (mode: 'optimize' | 'edit' | 'preview' | 'beads') => {
      if (mode === 'edit') {
        setDisplayMode('optimize');
        setIsManualColoringMode(true);
        setSelectedColor(null);
        setTooltipData(null);
        // 调色盘的 useState 初值仍是 true（桌面依赖它），按断点在唯一入口处定值：
        // 手机上默认展开会盖住 50%（390）到 82%（320）的画布，等于一进编辑态就看不见自己在画什么。
        setIsFloatingPaletteOpen(window.matchMedia('(min-width: 1024px)').matches);
        // 换模式时抽屉也跟着收起：从别的模式带过来的 tab（比如「调整」）在编辑态根本不存在
        setMobileDockTab(null);
        // 编辑态不在拼豆里，清屏专注不能残留
        setBeadCleanMode(false);
        return;
      }
      if (isManualColoringMode) {
        setIsManualColoringMode(false);
        setSelectedColor(null);
        setTooltipData(null);
        setIsEraseMode(false);
        setColorReplaceState({ isActive: false, step: 'select-source' });
        setHighlightColorKey(null);
        setIsMagnifierActive(false);
        setMagnifierSelectionArea(null);
      }
      setDisplayMode(mode === 'optimize' ? 'optimize' : mode);
      // 每个模式的 tab 组合不同（调整/预览/施工各有一个专属 tab），换模式时抽屉必须收起，
      // 否则会停在一张当前模式下根本不存在的卡上，抽屉空着。
      setMobileDockTab(null);
      // 进入拼豆模式就开始计时（施工用的秒表）
      if (mode === 'beads') setBeadTimerRunning(true);
      // 离开拼豆模式就把清屏专注收掉，否则回到别的模式界面是空的
      else setBeadCleanMode(false);
    },
    [isManualColoringMode, clearEditHistory]
  );

  // 豆库：读取本地库存
  useEffect(() => {
    setInventory(loadInventory());
  }, []);

  const handleInventoryChange = useCallback((next: Inventory) => {
    setInventory(next);
    saveInventory(next);
  }, []);

  // 本作品各色号需要多少颗（colorCounts 的 key 就是 hex）
  const buildRequiredCounts = useCallback(() => {
    const required: Record<string, number> = {};
    if (!colorCounts) return required;
    for (const [hex, info] of Object.entries(colorCounts)) {
      const key = hex.toUpperCase();
      required[key] = (required[key] || 0) + (info?.count || 0);
    }
    return required;
  }, [colorCounts]);

  // 进入拼豆模式前先做库存预检：登记过豆库才提示，没登记就直接进
  const switchWorkspaceMode = (mode: 'optimize' | 'edit' | 'preview' | 'beads') => {
    if (mode === 'beads' && colorCounts && Object.keys(inventory).length > 0) {
      const result = checkInventory(
        buildRequiredCounts(),
        inventory,
        (hex) => getDisplayColorKey(hex, selectedColorSystem)
      );
      if (result.items.length > 0) {
        setInventoryCheck(result);
        return;
      }
    }
    enterWorkspaceMode(mode);
  };

  const handleInventoryConfirm = useCallback(() => {
    const next = deductInventory(inventory, buildRequiredCounts());
    setInventory(next);
    saveInventory(next);
    setInventoryCheck(null);
    enterWorkspaceMode('beads');
  }, [inventory, buildRequiredCounts, enterWorkspaceMode]);

  const handleInventorySkip = useCallback(() => {
    setInventoryCheck(null);
    enterWorkspaceMode('beads');
  }, [enterWorkspaceMode]);

  // ---- 全局键盘快捷键 ----
  // Esc 的取消优先级（从外到内）：裁剪 > 粘贴 > 选区 > 换色 > 擦除
  const handleGlobalEscape = useCallback(() => {
    if (isCanvasCropMode) {
      setIsCanvasCropMode(false);
      return;
    }
    if (isPasteMode) {
      setIsPasteMode(false);
      showToast('已退出粘贴');
      return;
    }
    if (selection) {
      setSelection(null);
      return;
    }
    if (colorReplaceState.isActive) {
      setColorReplaceState({ isActive: false, step: 'select-source' });
      return;
    }
    if (isEraseMode) {
      setIsEraseMode(false);
    }
  }, [
    isCanvasCropMode,
    isPasteMode,
    selection,
    colorReplaceState.isActive,
    isEraseMode,
    showToast,
  ]);

  useKeyboardShortcuts({
    // 没有作品时只保留 Esc（其余键位无意义）
    enabled: hasWork,
    // 字母键只在「编辑」态生效，避免在优化/预览/拼豆模式下误切工具
    toolKeysEnabled: isManualColoringMode,
    hasSelection: !!selection,
    hasClipboard: !!clipboard,
    modalCount,
    handlers: {
      onUndo: handleUndoEdit,
      onRedo: handleRedoEdit,
      onCopy: () => handleCopySelection(false),
      onCut: () => handleCopySelection(true),
      onPaste: handlePasteClipboard,
      onDelete: handleDeleteSelection,
      onEscape: handleGlobalEscape,
      onTool: (tool) => handleEditToolChange(tool as EditTool),
      // 按住空格 = 临时平移（不提供这两个回调时空格不拦截，页面仍可正常滚动）
      onSpaceDown: () => setIsSpacePanning(true),
      onSpaceUp: () => setIsSpacePanning(false),
    },
  });

  return (
    <>
    {/* 添加自定义动画样式 */}
    <style dangerouslySetInnerHTML={{ __html: floatAnimation }} />
    <style dangerouslySetInnerHTML={{ __html: '@keyframes toastFadeInOut{0%{opacity:0;transform:translate(-50%,10px)}15%{opacity:1;transform:translate(-50%,0)}85%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-10px)}}' }} />
    
    {/* PWA 安装按钮 */}
    {/* 2026-10-28：落地面只在桌面挂悬浮安装钮；手机上它会压住「上传图片」卡片，
        改由 HomeLanding 的「更多信息」里的 inline 版提供安装入口。
        工作台手机端本来就不显示，桌面端也不显示（右栏更密，浮钮会盖住卡片）。 */}
    {!hasWork && <InstallPWA hideOnMobile />}

    {/* 顶部工具栏：品牌 / 视图切换 / 色板 / 导入下载 / 账号 */}
    {/* 用 min-h-dvh 的纵向 flex 把 header 与主容器串起来：主容器 flex-1 自动吃掉剩余高度，
        docH 恒等于 100dvh，不再依赖「header 恰好 57px」这个隐含前提。
        有作品时内容更高，min-h 不限制增长，照常滚动。 */}
    {/* 手机上有作品时要锁视口（h-dvh + overflow-hidden），让画布吃掉剩余高度而不是整页滚动；
        桌面维持原来的自然高度（lg:h-auto lg:min-h-dvh），一个字节都不改。 */}
    <div
      className={
        hasWork
          ? 'flex h-dvh flex-col overflow-hidden lg:h-auto lg:min-h-dvh lg:overflow-visible'
          : `${homeStyles.shell} flex min-h-dvh flex-col`
      }
    >
    <header
      className={`sticky top-0 z-40 w-full border-b backdrop-blur ${
        // 落地页：顶栏让彩色背景透上来（原来是 85% 白，压在渐变色上像一条白边，
        // 用户会读成「背景没铺满」）。有作品时恢复原样，免得滚动时文字压到画布。
        hasWork
          ? 'border-gray-200/80 bg-white/85 dark:border-gray-700/80 dark:bg-gray-900/85'
          : 'border-transparent bg-white/35 dark:bg-gray-900/30'
      } ${
        // 专注拼豆（清屏）：手机上把顶栏一并藏掉，只剩施工条和右下角三个钮
        beadCleanMode && displayMode === 'beads' ? 'max-lg:hidden' : ''
      }`}
      // 装到主屏（standalone）时页面从屏幕顶端开始，不补这段 padding 会被刘海/状态栏压住。
      // 浏览器里这个 env 是 0，不影响现有布局。
      style={{ paddingTop: 'env(safe-area-inset-top)' }}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-[1400px] flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 sm:px-5">
        {/* 顶栏左上角：四色圆点 = 「回到首页」（有作品时先确认再清空，对齐参考站） */}
        <button
          type="button"
          onClick={handleGoHome}
          // 视觉仍是 19×19 的四色点，靠伪元素把命中区撑到 43×43。
          // 原来只扩 -inset-x-2，实测 35×43，宽度差 5px 摸不准。
          className="order-1 relative flex shrink-0 items-center gap-2 after:absolute after:-inset-x-3 after:-inset-y-3 after:content-['']"
          aria-label="回到首页"
          title="回到首页"
        >
          <span className="grid grid-cols-2 gap-[3px]">
            <span className="h-2 w-2 rounded-full bg-pink-400" />
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            <span className="h-2 w-2 rounded-full bg-sky-400" />
            <span className="h-2 w-2 rounded-full bg-violet-400" />
          </span>
          {!hasWork && <span className={homeStyles.mobileWordmark}>{brand.name}</span>}
          {hasWork && (
            <span className="hidden flex-col text-left leading-tight sm:flex">
              <span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{brand.name}</span>
              <span className="text-[10px] text-gray-400 dark:text-gray-500">{brand.product}</span>
            </span>
          )}
        </button>

        {hasWork && (
          <nav className="order-2 flex items-center gap-0.5 overflow-x-auto rounded-full bg-gray-100 p-0.5 dark:bg-gray-800 md:mx-auto">
            {(
              [
                ['optimize', '优化'],
                ['edit', '编辑'],
                ['preview', '预览'],
                ['beads', '拼豆'],
              ] as const
            ).map(([key, label]) => {
              const active = key === 'edit' ? isManualColoringMode : !isManualColoringMode && displayMode === key;
              return (
                <button
                  key={key}
                  onClick={() => switchWorkspaceMode(key)}
                  className={`min-h-[40px] whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors ${
                    active
                      ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-700 dark:text-white'
                      : 'text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </nav>
        )}

        <div className="order-3 ml-auto flex shrink-0 items-center gap-1.5">
          <select
            aria-label="色号系统"
            value={selectedColorSystem}
            onChange={(e) => setSelectedColorSystem(e.target.value as ColorSystem)}
            className="hidden h-8 rounded-lg border border-gray-200 bg-white px-2 text-xs text-gray-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300 md:block"
          >
            {colorSystemOptions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.name}
              </option>
            ))}
          </select>
          <button
            onClick={triggerFileInput}
            className="hidden h-8 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 md:inline-flex"
          >
            导入
          </button>
          <button
            onClick={() => setIsDownloadSettingsOpen(true)}
            disabled={!mappedPixelData}
            className="hidden h-8 whitespace-nowrap rounded-lg bg-gray-900 px-3 text-xs font-medium text-white transition-colors hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-200 md:inline-flex"
          >
            下载
          </button>
          <button
            type="button"
            onClick={openShare}
            disabled={!mappedPixelData}
            className="hidden h-8 items-center rounded-lg px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-300 dark:hover:bg-gray-800 md:inline-flex"
          >
            分享
          </button>
          <a
            href="/gallery"
            onClick={() => usageAction('gallery')}
            className="hidden h-8 items-center rounded-lg px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800 md:inline-flex"
          >
            画廊
          </a>
          <AccountPanel account={account} open={accountOpen} onOpenChange={setAccountOpen} />

          {/* 「更多操作」下拉：色板设置 / 导入 / 下载 / 分享 / 画廊（对齐参考站顶栏） */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              aria-label="更多操作"
              aria-expanded={isMoreMenuOpen}
              onClick={() => {
                setIsMobileMenuOpen(false);
                setIsMoreMenuOpen((v) => !v);
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-600 transition hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              {/* 竖三点 = 「更多」，和参考站顶栏同一符号。原来这里是「∨」，
                  紧贴在「登录 / 注册」粉色胶囊右边，读起来像「展开登录面板」。 */}
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor">
                <circle cx="12" cy="5" r="1.7" />
                <circle cx="12" cy="12" r="1.7" />
                <circle cx="12" cy="19" r="1.7" />
              </svg>
            </button>

            {isMoreMenuOpen && (
              <div className="absolute right-0 z-50 mt-1 w-56 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-xl dark:border-gray-700 dark:bg-gray-900">
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      // ≥1024 还是滚到色板卡；手机没有滚动可言（锁视口），改成开抽屉的色板卡
                      if (window.matchMedia('(min-width: 1024px)').matches) {
                        document.getElementById('color-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                        return;
                      }
                      setIsFloatingPaletteOpen(false);
                      setMobileDockTab('colors');
                    }}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    <span className="truncate">色板设置 {selectedColorSystem}</span>
                    <span className="shrink-0 text-[11px] text-gray-400">
                      {countColorsInSystem(selectedColorSystem)}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      triggerFileInput();
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    导入图片 / 底稿
                  </button>
                  <button
                    type="button"
                    disabled={!mappedPixelData}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setIsDownloadSettingsOpen(true);
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    下载图纸
                  </button>
                  <button
                    type="button"
                    disabled={!mappedPixelData}
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      openShare();
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    分享到画廊
                  </button>
                  <a
                    href="/gallery"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      usageAction('gallery');
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    社区画廊
                  </a>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      setIsShareImportOpen(true);
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    分享码导入
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      openCloudList();
                    }}
                    className="flex w-full items-center px-3.5 py-2.5 text-left text-sm text-gray-700 transition hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                  >
                    我的图纸
                  </button>
                </div>
            )}
          </div>
        </div>
      </div>
    </header>
    
    {/* Apply dark mode styles to the main container */}
    {/* 主容器：flex-1 撑满剩余高度。
        pb-24 只在有作品时需要（那是给 64px 底栏留的 96px）；落地页没有底栏，
        留 24px + 安全区就够，原来那 96px 是死区。
        手机锁视口后这一层必须是 min-h-0，否则会撑出 100dvh 让页面重新可滚。 */}
    <div
      className={`p-4 sm:p-6 lg:pb-6 flex flex-1 flex-col items-center bg-gradient-to-b from-gray-50 to-white dark:from-gray-800 dark:to-gray-900 overflow-x-hidden max-lg:min-h-0 max-lg:overflow-hidden ${
        hasWork
          ? 'pb-24 max-lg:pb-[calc(4.5rem+env(safe-area-inset-bottom))]'
          : 'pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
      }`}
    >

      {/* Apply dark mode styles to the header */}

      {/* Apply dark mode styles to the main section */}
      <main ref={mainRef} className="w-full flex flex-col items-center gap-4 relative overflow-hidden max-lg:min-h-0 max-lg:flex-1">
        {!hasWork && (
          <HomeLanding
            brandName={brand.name}
            brandProduct={brand.product}
            brandEdition={brand.edition}
            tagline={brand.tagline}
            isMounted={isMounted}
            onPickFile={triggerFileInput}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            showBlankRatios={showBlankRatios}
            onToggleBlankRatios={() => setShowBlankRatios((prev) => !prev)}
            presets={aspectPresets()}
            onCreateBlank={handleCreateBlankCanvas}
            onOpenShareImport={() => setIsShareImportOpen(true)}
            onOpenCloudList={openCloudList}
            onOpenAccount={() => setAccountOpen(true)}
            onOpenFeedback={() => setIsFeedbackOpen(true)}
            hasAccount={!!account.user}
          />
        )}

                      <input type="file" accept="image/jpeg, image/png, image/gif, .csv, text/csv, application/csv, text/plain" onChange={handleFileChange} ref={fileInputRef} className="hidden" />

        {/* 工作台：中间画布 + 右侧单栏（结构对齐 2.0，视觉与文案保持自有） */}
        {hasWork && (
          <div className="mx-auto grid w-full max-w-[1400px] grid-cols-1 items-start gap-4 max-lg:min-h-0 max-lg:flex-1 lg:grid-cols-[minmax(0,1fr)_336px]">
            <section className="order-1 w-full min-w-0 space-y-3 max-lg:flex max-lg:min-h-0 max-lg:flex-col">
              {isManualColoringMode && mappedPixelData && gridDimensions && (
                // 桌面才显示这条提示：文案说的是「右侧图层和悬浮调色盘」，手机上没有右侧，
                // 而且「推荐电脑操作」对手机用户是劝退。手机端靠底栏的 工具/色板 就够了。
                <div className="hidden shrink-0 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-gray-600 lg:block dark:border-gray-700 dark:bg-gray-800 dark:text-gray-300">
                  <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
                    <span>用右侧图层和悬浮调色盘上色</span>
                    <span className="hidden text-gray-300 sm:inline dark:text-gray-600">|</span>
                    <span>推荐电脑操作，上色更精准</span>
                  </div>
                </div>
              )}

              {/* 移动端不套卡片：画布直接贴屏幕边缘，可用面积更大；桌面仍保留卡片容器 */}
              <div className="border-0 bg-transparent p-0 shadow-none max-lg:flex max-lg:min-h-0 max-lg:flex-1 max-lg:flex-col lg:rounded-xl lg:border lg:border-gray-100 lg:bg-white lg:p-4 lg:shadow-md dark:lg:border-gray-700 dark:lg:bg-gray-800">
                {gridDimensions && gridDimensions.N > 100 && (
                  <div className="mb-3 shrink-0 rounded-lg border border-blue-200 bg-blue-50 p-2 text-center text-xs text-blue-700 dark:border-blue-800 dark:bg-blue-900/30 dark:text-blue-300">
                    <div className="flex items-center justify-center gap-1">
                      <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5 text-blue-500 dark:text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span>高精度网格 ({gridDimensions.N}×{gridDimensions.M}) - 画布已自动放大，可滚动查看</span>
                    </div>
                  </div>
                )}

                <div className="relative max-lg:min-h-0 max-lg:flex-1">
                  {/* 预览模式的悬浮缩放胶囊（仅手机）：对齐参考站的「− 适应 +」。
                      预览时画布下方那行缩放条会被这个胶囊顶掉（见缩放行 max-lg:hidden）。 */}
                  {displayMode === 'preview' && !isManualColoringMode && (
                    <div className="pointer-events-auto absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/60 bg-white/85 px-1.5 py-1 shadow-lg backdrop-blur-lg backdrop-saturate-[1.8] lg:hidden dark:border-white/10 dark:bg-gray-900/85">
                      <button
                        type="button"
                        onClick={zoomOut}
                        disabled={canvasZoom <= ZOOM_MIN + 0.001}
                        aria-label="缩小预览"
                        className="grid h-9 w-9 place-items-center rounded-full text-base leading-none text-gray-600 disabled:opacity-40 dark:text-gray-300"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={fitCanvasToView}
                        aria-label="恢复适应视口"
                        className="min-h-[36px] min-w-[48px] rounded-full px-1 text-[11px] font-medium text-gray-600 active:bg-gray-900/5 dark:text-gray-300"
                      >
                        适应
                      </button>
                      <button
                        type="button"
                        onClick={zoomIn}
                        disabled={canvasZoom >= ZOOM_MAX - 0.001}
                        aria-label="放大预览"
                        className="grid h-9 w-9 place-items-center rounded-full text-base leading-none text-gray-600 disabled:opacity-40 dark:text-gray-300"
                      >
                        +
                      </button>
                    </div>
                  )}

                  {/* 拼豆施工条：贴画布顶部的悬浮胶囊（仅手机）。
                      进度和计时原来在底栏抽屉里，抽屉一开就盖住画布，施工时看不见。 */}
                  {displayMode === 'beads' && !isManualColoringMode && beadCurrent && (
                    <BeadStatusPill
                      colorKey={beadCurrentLabel}
                      color={beadCurrent.color}
                      placed={beadCurrent.placed}
                      total={beadCurrent.total}
                      percent={beadCurrent.percent}
                      elapsed={formatDuration(beadElapsed)}
                      paused={!beadTimerRunning}
                      onTogglePause={() => setBeadTimerRunning((v) => !v)}
                    />
                  )}
                  <div
                    ref={(el) => {
                      scrollContainerRef.current = el;
                      setScrollContainerEl(el);
                    }}
                    data-canvas-scroll
                    className="max-h-[70vh] overflow-auto overscroll-contain lg:rounded-lg lg:bg-gray-100 lg:p-2 max-lg:h-full max-lg:max-h-none dark:lg:bg-gray-700"
                    style={{ minHeight: '150px' }}
                  >
                    {/* 放大后给画布四周留出可滚动余量（仅手机、拼豆、放大态）。
                        没有这圈留白时，靠边的格子永远滚不到屏幕中央 ——
                        scrollLeft 最小是 0，左边缘格子只能贴在视口左边。
                        默认缩放（整图可见）不加，免得画布被推出视口中心。 */}
                    <div
                      className={`mx-auto w-fit ${
                        displayMode === 'beads' && canvasZoom > 1 ? 'max-lg:px-[50vw] max-lg:py-[40vh]' : ''
                      }`}
                    >
                    <div className="relative mx-auto w-fit">
                      <canvas ref={originalCanvasRef} className="hidden"></canvas>
                      <PixelatedPreviewCanvas
                        canvasRef={pixelatedCanvasRef}
                        mappedPixelData={compositeGrid}
                        gridDimensions={gridDimensions}
                        isManualColoringMode={isManualColoringMode}
                        onInteraction={handleCanvasInteraction}
                        highlightColorKey={highlightColorKey}
                        onHighlightComplete={handleHighlightComplete}
                        renderMode={displayMode === 'preview' ? 'preview' : displayMode === 'beads' ? 'beads' : 'grid'}
                        material={previewMaterial}
                        projection={previewProjection}
                        backdrop={previewBackdrop}
                        placedCells={displayMode === 'beads' ? beadPlaced : undefined}
                        guideColorKey={displayMode === 'beads' && beadGuidance ? beadCurrent?.key ?? null : null}
                        showSectionLines={displayMode === 'beads' && beadSectionLines}
                        sectionInterval={beadSectionInterval}
                        sectionLineColor={beadSectionLineColor}
                        onDragEvent={
                          isManualColoringMode && editTool !== 'pan' ? handleCanvasDragEvent : undefined
                        }
                        zoom={canvasZoom}
                        fitWidth={canvasFitWidth}
                        panMode={editTool === 'pan' || isSpacePanning}
                        onPanStart={handlePanStart}
                        className={isMainVisible ? '' : 'opacity-0'}
                      />
                      {/* 选区高亮（编辑工具的「选区」） */}
                      {isManualColoringMode && selection && (
                        <div
                          className="pointer-events-none absolute border-2 border-blue-500 bg-blue-500/10"
                          style={{
                            left: `${(Math.min(selection.startI, selection.endI) / (gridDimensions?.N || 1)) * 100}%`,
                            top: `${(Math.min(selection.startJ, selection.endJ) / (gridDimensions?.M || 1)) * 100}%`,
                            width: `${((Math.abs(selection.endI - selection.startI) + 1) / (gridDimensions?.N || 1)) * 100}%`,
                            height: `${((Math.abs(selection.endJ - selection.startJ) + 1) / (gridDimensions?.M || 1)) * 100}%`,
                          }}
                        />
                      )}
                      {/* 「定位」后的闪烁标记：白+琥珀双色描边，深浅底色上都看得见 */}
                      {displayMode === 'beads' && beadLocateFlash && gridDimensions && (
                        <div
                          className="pointer-events-none absolute animate-pulse rounded-md shadow-[0_0_0_2px_rgba(255,255,255,0.95),0_0_0_5px_rgba(245,158,11,0.95)]"
                          style={{
                            left: `${(beadLocateFlash.i / gridDimensions.N) * 100}%`,
                            top: `${(beadLocateFlash.j / gridDimensions.M) * 100}%`,
                            width: `${100 / gridDimensions.N}%`,
                            height: `${100 / gridDimensions.M}%`,
                            zIndex: 30,
                          }}
                        />
                      )}
                      {referenceLayers
                        .filter((layer) => layer.visible)
                        .map((layer, index) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            key={layer.id}
                            src={layer.src}
                            alt=""
                            draggable={false}
                            className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill"
                            style={{ opacity: layer.opacity, zIndex: 10 + index }}
                          />
                        ))}
                      {/* 框选裁剪画布 */}
                      {isCanvasCropMode && gridDimensions && (
                        <CanvasCropOverlay
                          gridDimensions={gridDimensions}
                          canvasEl={pixelatedCanvasRef.current}
                          onApply={applyCanvasCrop}
                          onCancel={() => setIsCanvasCropMode(false)}
                        />
                      )}
                    </div>
                    </div>
                  </div>

                  {/* 手机编辑态：小地图开关（对齐参考站：画布左上角常驻一个悬浮钮）。
                      桌面的小地图在右栏文字链里，行为不变。 */}
                  {isManualColoringMode && (
                    <button
                      type="button"
                      onClick={() => setShowMinimap((prev) => !prev)}
                      aria-label={showMinimap ? '隐藏小地图' : '显示小地图'}
                      aria-pressed={showMinimap}
                      title={showMinimap ? '隐藏小地图' : '显示小地图'}
                      className="absolute left-2 top-2 z-20 grid h-9 w-9 place-items-center rounded-lg border border-gray-200 bg-white/90 text-gray-500 shadow-md backdrop-blur active:bg-gray-100 lg:hidden dark:border-gray-600 dark:bg-gray-800/90 dark:text-gray-300"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        className="h-5 w-5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.8}
                        viewBox="0 0 24 24"
                        aria-hidden
                      >
                        <path d="M4 4h16v16H4zM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16" />
                      </svg>
                    </button>
                  )}

                  {showMinimap && (
                    <Minimap
                      rows={mappedPixelData}
                      dims={gridDimensions}
                      scrollRef={scrollContainerRef}
                      mobileSize={76}
                      className={
                        isManualColoringMode
                          ? 'absolute left-2 top-14 lg:bottom-3 lg:right-3 lg:left-auto lg:top-auto'
                          : 'absolute bottom-3 right-3 hidden lg:block'
                      }
                    />
                  )}
                </div>

                <div className={`mt-2 flex items-center justify-between text-[11px] text-gray-400 dark:text-gray-500 ${beadCleanMode && displayMode === 'beads' ? 'max-lg:hidden' : ''}`}>
                  <span className="flex items-center gap-2">
                    <span>
                      {isManualColoringMode
                        ? '编辑中'
                        : displayMode === 'preview'
                          ? '预览'
                          : displayMode === 'beads'
                            ? '拼豆示意图'
                            : isBlankCanvas
                              ? '空白画布'
                              : '优化'}
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    {/* 画布缩放：滚轮（以光标为锚点）/ 这里的加减按钮。
                        预览模式在手机上另有悬浮缩放胶囊，这行就藏起来，避免两套控件。 */}
                    <span className={`flex items-center gap-1 ${displayMode === 'preview' ? 'max-lg:hidden' : ''}`}>
                      <button
                        type="button"
                        onClick={zoomOut}
                        disabled={canvasZoom <= ZOOM_MIN + 0.001}
                        title="缩小（滚轮下）"
                        aria-label="缩小画布"
                        className="h-8 w-8 rounded border border-gray-300 text-sm leading-none text-gray-500 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-400 sm:h-6 sm:w-6 sm:text-xs"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        onClick={zoomReset}
                        title="恢复到 100%"
                        className="min-w-[52px] rounded border border-gray-300 px-1 text-xs tabular-nums leading-8 text-gray-500 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-400 sm:min-w-[46px] sm:text-[11px] sm:leading-6"
                      >
                        {Math.round(canvasZoom * 100)}%
                      </button>
                      <button
                        type="button"
                        onClick={zoomIn}
                        disabled={canvasZoom >= ZOOM_MAX - 0.001}
                        title="放大（滚轮上）"
                        aria-label="放大画布"
                        className="h-8 w-8 rounded border border-gray-300 text-sm leading-none text-gray-500 transition-colors hover:border-blue-300 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-gray-600 dark:text-gray-400 sm:h-6 sm:w-6 sm:text-xs"
                      >
                        +
                      </button>
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowMinimap((prev) => !prev)}
                      className="hidden text-[11px] text-gray-400 underline-offset-2 hover:text-gray-700 hover:underline dark:text-gray-500 dark:hover:text-gray-200 lg:inline"
                    >
                      {showMinimap ? '隐藏小地图' : '显示小地图'}
                    </button>
                    <span className="tabular-nums">
                      网格 {gridDimensions ? `${gridDimensions.N}×${gridDimensions.M}` : '—'}
                    </span>
                  </span>
                </div>
              </div>
            </section>

            {/* 桌面：右侧固定单栏（lg:sticky 原样保留）。
                手机：同一棵子树原地变成贴底浮卡抽屉——不复制 DOM，避免 id 重复与 70 个 prop 的搬运。
                z-[35]：要压在底栏（z-30）和裁剪工具条（fixed bottom z-30）之上，
                又要低于弹层（z-40/50），否则又会重演「调色盘压弹窗」那类事故。 */}
            <aside
              id="workbench-drawer"
              data-dock-drawer
              data-dock-panel={mobileDockTab ?? ''}
              className={`order-2 lg:w-full lg:space-y-3 lg:sticky lg:top-16 lg:max-h-[calc(100vh-4.5rem)] lg:overflow-y-auto lg:pr-1 ${
                mobileDockTab
                  ? 'fixed inset-x-2 bottom-[calc(5rem+max(0.5rem,env(safe-area-inset-bottom)))] z-[35] flex w-auto max-h-[min(55dvh,420px)] min-h-[180px] flex-col gap-2.5 overflow-y-auto overscroll-contain rounded-2xl border border-white/50 bg-white/95 p-3 shadow-2xl backdrop-blur-2xl backdrop-saturate-[1.8] [&>*]:shrink-0 dark:border-white/10 dark:bg-gray-900/95'
                  : 'hidden lg:block'
              }`}
            >
              {/* 抽屉标题条：手机上吸顶，桌面不出现 */}
              {mobileDockTab && (
                <div className="sticky -top-3 z-10 -mx-3 -mt-3 flex shrink-0 items-center justify-between gap-2 border-b border-gray-200/70 bg-white/85 px-3 py-1 backdrop-blur dark:border-white/10 dark:bg-gray-900/85 lg:hidden">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                    {DOCK_TAB_LABELS[mobileDockTab] ?? '设置'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setMobileDockTab(null)}
                    aria-label="关闭面板"
                    className="grid h-11 w-11 place-items-center rounded-lg text-gray-500 transition hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                  >
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              )}
              {/* 拼豆施工面板：桌面右栏保留进度卡（信息全），手机不再用它——
                  手机改成「画布悬浮条 + 引导/显示 两张浮卡」，对齐参考站。 */}
              <div className="max-lg:hidden">
              {!isManualColoringMode && displayMode === 'beads' && (
                <BeadProgressCard
                  stats={beadSortedStats}
                  current={beadCurrent}
                  onPickColor={setBeadCurrentKey}
                  placedTotal={beadPlacedTotal}
                  beadTotal={beadTotalCells}
                  elapsedSeconds={beadElapsed}
                  timerRunning={beadTimerRunning}
                  onToggleTimer={() => setBeadTimerRunning((v) => !v)}
                  onResetTimer={() => setBeadElapsed(0)}
                  guidance={beadGuidance}
                  onGuidanceChange={setBeadGuidance}
                  guidanceMode={beadGuidanceMode}
                  onGuidanceModeChange={setBeadGuidanceMode}
                  sectionLines={beadSectionLines}
                  onSectionLinesChange={setBeadSectionLines}
                  labels={Object.fromEntries(beadLabelByKey)}
                />
              )}
              </div>

              {/* 手机「引导」浮卡：三档引导模式，点完即走 */}
              <div className={mobileDockTab === 'guide' ? '' : 'max-lg:hidden'}>
                {!isManualColoringMode && displayMode === 'beads' && (
                  <BeadGuideSheet mode={beadGuidanceMode} onChange={setBeadGuidanceMode} />
                )}
              </div>

              {/* 手机「显示」浮卡：分割线 / 间隔 / 线色 / 完成撒花 */}
              <div className={mobileDockTab === 'display' ? '' : 'max-lg:hidden'}>
                {!isManualColoringMode && displayMode === 'beads' && (
                  <BeadDisplaySheet
                    sectionLines={beadSectionLines}
                    onSectionLinesChange={setBeadSectionLines}
                    interval={beadSectionInterval}
                    onIntervalChange={setBeadSectionInterval}
                    lineColor={beadSectionLineColor}
                    onLineColorChange={setBeadSectionLineColor}
                    celebration={beadCelebration}
                    onCelebrationChange={setBeadCelebration}
                  />
                )}
              </div>

              {/* 预览模式专属设置（对齐参考站的「预览」面板：材质 / 阴影 / 画面）。
                  桌面右栏：完整一张卡；手机：底栏三个页签，一次只显示一段。 */}
              <div className="max-lg:hidden">
              {!isManualColoringMode && displayMode === 'preview' && (
                <PreviewSettingsCard
                  material={previewMaterial}
                  projection={previewProjection}
                  backdrop={previewBackdrop}
                  onMaterialChange={setPreviewMaterial}
                  onProjectionChange={setPreviewProjection}
                  onBackdropChange={setPreviewBackdrop}
                />
              )}
              </div>

              {(['material', 'shadow', 'backdrop'] as const).map((section) => (
                <div key={section} className={mobileDockTab === section ? '' : 'max-lg:hidden'}>
                  {!isManualColoringMode && displayMode === 'preview' && (
                    <PreviewSettingsCard
                      section={section}
                      material={previewMaterial}
                      projection={previewProjection}
                      backdrop={previewBackdrop}
                      onMaterialChange={setPreviewMaterial}
                      onProjectionChange={setPreviewProjection}
                      onBackdropChange={setPreviewBackdrop}
                    />
                  )}
                </div>
              ))}

              {isManualColoringMode && (
                <div id="edit-tool-card" className={`scroll-mt-20 ${mobileDockTab === 'edit' ? '' : 'max-lg:hidden'}`}>
                  <EditToolPanel
                    tool={editTool}
                    onToolChange={handleEditToolChange}
                    brushSize={brushSize}
                    onBrushSizeChange={setBrushSize}
                    rectFilled={rectFilled}
                    onRectFilledChange={setRectFilled}
                    mirrorX={mirrorX}
                    onMirrorXChange={setMirrorX}
                    mirrorY={mirrorY}
                    onMirrorYChange={setMirrorY}
                    currentColorLabel={
                      selectedColor
                        ? `${selectedColor.key} · ${selectedColor.color.toUpperCase()}`
                        : isEraseMode
                          ? '透明（橡皮）'
                          : '未选择颜色'
                    }
                    currentColorHex={selectedColor ? selectedColor.color : null}
                    selectionText={selectionSize(selection)}
                    canCopy={Boolean(selection) && Boolean(dataRef.current)}
                    canPaste={Boolean(clipboard)}
                    isPasteMode={isPasteMode}
                    onCopy={() => handleCopySelection(false)}
                    onCut={() => handleCopySelection(true)}
                    onPaste={handlePasteClipboard}
                    onDeleteSelection={handleDeleteSelection}
                    onClearSelection={() => setSelection(null)}
                    stickerShape={stickerShape}
                    onStickerShapeChange={setStickerShape}
                    stickerStyle={stickerStyle}
                    onStickerStyleChange={setStickerStyle}
                    stickerSize={stickerSize}
                    onStickerSizeChange={setStickerSize}
                    canUndo={undoStack.length > 0}
                    onUndo={handleUndoEdit}
                    canRedo={redoStack.length > 0}
                    onRedo={handleRedoEdit}
                    disabledTools={
                      stickerLayerSelected ? STICKER_SELECTED_BLOCKED_TOOLS : []
                    }
                    isPaletteOpen={isFloatingPaletteOpen}
                    onTogglePalette={() => setIsFloatingPaletteOpen((prev) => !prev)}
                    isMagnifierActive={isMagnifierActive}
                    onToggleMagnifier={handleToggleMagnifier}
                    onExitManualMode={handleExitManualMode}
                  />
                </div>
              )}

              {!isManualColoringMode && (
                <div id="adjust-card" className={`scroll-mt-20 ${mobileDockTab === 'adjust' ? '' : 'max-lg:hidden'}`}>
                <AdjustCard
                  granularityInput={granularityInput}
                  onGranularityInputChange={handleGranularityInputChange}
                  similarityThresholdInput={similarityThresholdInput}
                  onThresholdInputChange={handleSimilarityThresholdInputChange}
                  onApply={handleConfirmParameters}
                  pixelationMode={pixelationMode}
                  mergeDisabled={
                    pixelationMode === PixelationMode.MedianCut ||
                    pixelationMode === PixelationMode.GlobalKMeans
                  }
                  despeckleEnabled={despeckleMode !== 'off'}
                  onDespeckleToggle={(enabled) => {
                    setDespeckleMode(enabled ? 'islandLowFreq' : 'off');
                    // 去杂点会改整张图，旧的手动编辑差分不再适用
                    clearEditHistory();
                    setIsManualColoringMode(false);
                    setSelectedColor(null);
                  }}
                  despeckleDisabled={
                    pixelationMode === PixelationMode.MedianCut ||
                    pixelationMode === PixelationMode.GlobalKMeans
                  }
                  onModeChange={(mode) => {
                    setPixelationMode(mode);
                    setRemapTrigger((prev) => prev + 1);
                    clearEditHistory(); // 整图重映射，旧的编辑历史不再适用
                    setIsManualColoringMode(false);
                    setSelectedColor(null);
                  }}
                  onRemoveBackground={handleAutoRemoveBackground}
                  onUndo={handleUndoEdit}
                  canUndo={undoStack.length > 0}
                  onRedo={handleRedoEdit}
                  canRedo={redoStack.length > 0}
                  canRemoveBackground={Boolean(mappedPixelData) && Boolean(gridDimensions) && !isBlankCanvas}
                  onOpenImageEdit={() => setIsImageEditOpen(true)}
                  canEditImage={Boolean(originalImageSrc) && !isBlankCanvas}
                  hint={isBlankCanvas ? '空白画布没有原始图片，改尺寸请用下方「画布尺寸…」。' : undefined}
                />
                </div>
              )}

              <div id="color-card" className={`scroll-mt-20 ${mobileDockTab === 'colors' ? '' : 'max-lg:hidden'}`}>
              <ColorCard
                colorCounts={colorCounts}
                totalBeadCount={totalBeadCount}
                selectedColorSystem={selectedColorSystem}
                excludedColorKeys={excludedColorKeys}
                showExcludedColors={showExcludedColors}
                onToggleExclude={handleToggleExcludeColor}
                onToggleShowExcluded={() => setShowExcludedColors((prev) => !prev)}
                onRestoreOne={(hex) => {
                  setExcludedColorKeys((prev) => {
                    const next = new Set(prev);
                    next.delete(hex);
                    // 异步重映射：先记下改之前的网格与色板，等重映射完再记成可撤销操作
                    pendingExcludeRef.current = {
                      before: mappedPixelData,
                      beforeExcluded: Array.from(excludedColorKeys),
                      afterExcluded: Array.from(next),
                    };
                    return next;
                  });
                  setRemapTrigger((prev) => prev + 1);
                  setIsManualColoringMode(false);
                  setSelectedColor(null);
                }}
                onRestoreAll={() => {
                  setExcludedColorKeys(new Set());
                  // 异步重映射：先记下改之前的网格与色板，等重映射完再记成可撤销操作
                  pendingExcludeRef.current = {
                    before: mappedPixelData,
                    beforeExcluded: Array.from(excludedColorKeys),
                    afterExcluded: [],
                  };
                  setRemapTrigger((prev) => prev + 1);
                  setIsManualColoringMode(false);
                  setSelectedColor(null);
                }}
                onColorSystemChange={(system) => setSelectedColorSystem(system)}
                onManagePalette={() => setIsCustomPaletteEditorOpen(true)}
                onOpenInventory={() => setIsInventoryPanelOpen(true)}
                inventoryCount={inventoryTotal(inventory)}
                customColorCount={Object.values(customPaletteSelections).filter(Boolean).length}
                isCustomPalette={isCustomPalette}
                sortColorKeys={sortColorKeys}
              />
              </div>

              {!isManualColoringMode && mappedPixelData && (
                <div className={displayMode === 'beads' ? 'max-lg:hidden' : undefined}>
                <button
                  type="button"
                  onClick={() => setIsCanvasSizeOpen(true)}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white text-xs font-medium text-gray-700 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
                >
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V5a1 1 0 011-1h3M20 8V5a1 1 0 00-1-1h-3M4 16v3a1 1 0 001 1h3M20 16v3a1 1 0 01-1 1h-3" />
                  </svg>
                  画布尺寸…
                </button>
                </div>
              )}

              <div id="layers-card" className={`scroll-mt-20 ${mobileDockTab === 'layers' ? '' : 'max-lg:hidden'}`}>
              <LayersCard
                mainSize={gridDimensions ? `${gridDimensions.N}×${gridDimensions.M}` : '—'}
                mainVisible={isMainVisible}
                mainLocked={isMainLocked}
                onToggleMainVisible={() => setIsMainVisible((prev) => !prev)}
                onToggleMainLocked={() => setIsMainLocked((prev) => !prev)}
                referenceLayers={referenceLayers}
                onAddReferenceFiles={handleAddReferenceFiles}
                onToggleReferenceVisible={(id) =>
                  setReferenceLayers((prev) =>
                    prev.map((layer) =>
                      layer.id === id ? { ...layer, visible: !layer.visible } : layer
                    )
                  )
                }
                onToggleReferenceLocked={(id) =>
                  setReferenceLayers((prev) =>
                    prev.map((layer) =>
                      layer.id === id ? { ...layer, locked: !layer.locked } : layer
                    )
                  )
                }
                onDuplicateReference={handleDuplicateReference}
                onRemoveReference={handleRemoveReference}
                onMoveReference={handleMoveReference}
                onReferenceOpacityChange={(id, opacity) => updateReferenceLayer(id, { opacity })}
                stickerLayers={stickerLayers}
                selectedStickerId={selectedStickerId}
                onSelectSticker={setSelectedStickerId}
                onToggleStickerVisible={handleToggleStickerVisible}
                onToggleStickerLocked={handleToggleStickerLocked}
                onDuplicateSticker={handleDuplicateSticker}
                onRemoveSticker={handleRemoveSticker}
                onMoveSticker={handleMoveSticker}
                onStickerOpacityChange={handleStickerOpacityChange}
                onStickerShapeChange={handleStickerShapeChange}
              />
              </div>

              {mappedPixelData && (
                <div className={`rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800 ${displayMode === 'beads' ? 'max-lg:hidden' : ''}`}>
                  <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">云端图纸</h2>
                  <p className="mt-1 text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                    {account.user ? '图纸只保存在你自己的账号里。' : '登录后可以跨设备继续编辑。'}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={openCloudSave}
                      className="flex min-h-[40px] flex-1 items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition-colors hover:border-pink-300 hover:text-pink-600 dark:border-gray-600 dark:text-gray-200 dark:hover:border-pink-500/60 dark:hover:text-pink-300"
                    >
                      {account.user ? '保存到云端' : '登录后保存'}
                    </button>
                    <button
                      type="button"
                      onClick={openCloudList}
                      className="flex min-h-[40px] flex-1 items-center justify-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-200 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
                    >
                      我的图纸
                    </button>
                  </div>
                </div>
              )}

            </aside>
          </div>
        )}

         {/* Tooltip Display (Needs update in GridTooltip.tsx) */}
         {tooltipData && (
            <GridTooltip tooltipData={tooltipData} selectedColorSystem={selectedColorSystem} />
          )}

      </main>

      {/* 移动端底部浮卡胶囊：4 个 tab（随模式重排）+ 下载主按钮。
          原来是「滚到哪高亮哪个」的滚动锚点条——锁视口后页面不再滚动，那套逻辑既不会
          触发也没有意义；现在 tab 直接开关一张贴底浮卡（见下面的 aside / data-dock-drawer），
          选中态常驻，和参考站的交互一致。 */}
      {/* 拼豆：底栏上方的常驻色板条（手机）。点一下直接换当前要摆的色，
          不必开抽屉；抽屉（z-35）打开时正好把它盖住，收起即见。 */}
      {hasWork && displayMode === 'beads' && !isManualColoringMode && !beadCleanMode && (
        <BeadPaletteStrip
          colors={beadStats.map((s) => ({
            key: s.key,
            color: s.color,
            remaining: s.remaining,
            done: s.remaining === 0,
          }))}
          currentKey={beadCurrent?.key ?? null}
          onSelect={setBeadCurrentKey}
          labels={Object.fromEntries(beadLabelByKey)}
        />
      )}

      {/* 施工完成撒花 */}
      <CelebrationAnimation
        isVisible={beadCelebrating}
        onComplete={() => setBeadCelebrating(false)}
        subtitle={beadCelebrationSubtitle}
      />

      {/* 拼豆右下角三个关键钮：专注（清屏）/ 定位 / ✓ 完成本色。
          清屏模式下底栏和色板条都没了，这三颗是仅存的操作入口。 */}
      {hasWork && displayMode === 'beads' && !isManualColoringMode && (
        <BeadFloatingActions
          cleanMode={beadCleanMode}
          onToggleClean={toggleBeadCleanMode}
          onLocate={handleBeadLocate}
          onColorDone={handleBeadColorDone}
        />
      )}

      {hasWork && !beadCleanMode && (
        <MobileDock
          mode={isManualColoringMode ? 'edit' : displayMode}
          activeTab={mobileDockTab}
          paletteOpen={isFloatingPaletteOpen}
          onTabClick={(key) => {
            // 开抽屉必关调色盘：两者都是贴底浮层，同时开着会互相盖住
            setIsFloatingPaletteOpen(false);
            setMobileDockTab((prev) => (prev === key ? null : key));
          }}
          onPaletteToggle={() => {
            setMobileDockTab(null);
            setIsFloatingPaletteOpen((prev) => !prev);
          }}
          onAbout={() => {
            setIsMoreMenuOpen(false);
            setIsMobileMenuOpen(true);
          }}
          onDownload={() => setIsDownloadSettingsOpen(true)}
        />
      )}

      {/* 移动端「关于」面板：素材隐私声明 + 社区与支持 + 项目愿景 + 使用约定 */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        >
          <div
            className="absolute inset-x-0 bottom-0 max-h-[85dvh] overflow-y-auto overscroll-contain rounded-t-2xl bg-white px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-2xl dark:bg-gray-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 dark:bg-gray-700" />
            <p className="mb-3 text-sm font-semibold text-gray-800 dark:text-gray-100">关于</p>

            {/* 素材隐私声明 */}
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">素材隐私声明</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                <span className="font-medium text-gray-700 dark:text-gray-200">你的所有素材</span>
                只在你的设备上处理，不会上传云端。
                图片读取、取色、底稿生成、图纸导出全部在浏览器里完成，不经过任何第三方；
                只有你主动点「保存到云端」时，网格数据才会写进自己的账号。
              </p>
              {/* 手机端 footer 被隐藏，这里必须给一个能到达隐私政策的入口 */}
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <a
                  href="/privacy"
                  className="inline-flex text-xs text-pink-600 underline decoration-dotted underline-offset-2 dark:text-pink-400"
                >
                  查看完整隐私政策 →
                </a>
                {/* 反馈入口：手机端「关于」是用户找帮助的地方，必须能到 */}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsFeedbackOpen(true);
                  }}
                  className="inline-flex text-xs text-pink-600 underline decoration-dotted underline-offset-2 dark:text-pink-400"
                >
                  遇到问题？反馈给管理员 →
                </button>
              </div>
            </div>

            {/* 社区与支持 */}
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">社区与支持</h3>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <a
                  href="/gallery"
                  onClick={() => usageAction('gallery')}
                  className="rounded-xl border border-gray-200 px-3 py-3 text-left text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                >
                  社区画廊
                  <span className="mt-0.5 block text-[11px] text-gray-400">看别人的作品</span>
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setIsShareImportOpen(true);
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-3 text-left text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                >
                  分享码导入
                  <span className="mt-0.5 block text-[11px] text-gray-400">输入 8 位码</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    openShare();
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-3 text-left text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                >
                  分享到画廊
                  <span className="mt-0.5 block text-[11px] text-gray-400">公开或私密分享</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    setAccountOpen(true);
                  }}
                  className="rounded-xl border border-gray-200 px-3 py-3 text-left text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
                >
                  {account.user ? '我的账号' : '登录 / 注册'}
                  <span className="mt-0.5 block text-[11px] text-gray-400">云端图纸同步</span>
                </button>
              </div>
            </div>

            {/* 项目愿景：参考站 about 页签的第二块，一句话价值观 */}
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">项目愿景</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                让像素创意属于每一个人。不登录也能把图纸做完、导出来，
                账号和云端只是「换台设备接着做」的可选项。
              </p>
            </div>

            {/* 使用约定：参考站用一句话代替条款页，我们照做，不另开 /terms */}
            <div className="mt-4">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">使用约定</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-gray-500 dark:text-gray-400">
                发布作品时请标注来源，或保留图纸上的水印标识。
                图纸基于公开像素画创作时，请同时遵守原作者的要求。
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(false)}
              className="mt-4 w-full rounded-lg bg-gray-100 py-2.5 text-sm text-gray-600 dark:bg-gray-800 dark:text-gray-300"
            >
              关闭
            </button>
          </div>
        </div>
      )}

      {/* 原悬浮工具栏（调色盘 / 放大镜 / 退出编辑）已并入 EditToolPanel 顶部；
          窄屏另由底栏「色板」tab 开关调色盘抽屉——不要再往画布右下角加浮动按钮列。 */}

      {/* 悬浮调色盘 */}
      {isManualColoringMode && (
        <FloatingColorPalette
          colors={currentGridColors}
          selectedColor={selectedColor}
          onColorSelect={handleColorSelect}
          selectedColorSystem={selectedColorSystem}
          isEraseMode={isEraseMode}
          onEraseToggle={handleEraseToggle}
          fullPaletteColors={fullPaletteColors}
          showFullPalette={showFullPalette}
          onToggleFullPalette={handleToggleFullPalette}
          colorReplaceState={colorReplaceState}
          onColorReplaceToggle={handleColorReplaceToggle}
          onColorReplace={handleColorReplace}
          onHighlightColor={handleHighlightColor}
          isOpen={isFloatingPaletteOpen}
          onToggleOpen={() => setIsFloatingPaletteOpen(!isFloatingPaletteOpen)}
          isActive={activeFloatingTool === 'palette'}
          onActivate={handleActivatePalette}
          canUndo={undoStack.length > 0}
          onUndo={handleUndoEdit}
          canRedo={redoStack.length > 0}
          onRedo={handleRedoEdit}
        />
      )}

      {/* 放大镜工具 */}
      {isManualColoringMode && (
        <>
          <MagnifierTool
            isActive={isMagnifierActive}
            onToggle={handleToggleMagnifier}
            mappedPixelData={mappedPixelData}
            gridDimensions={gridDimensions}
            selectedColor={selectedColor}
            selectedColorSystem={selectedColorSystem}
            onPixelEdit={handleMagnifierPixelEdit}
            cellSize={gridDimensions ? Math.min(6, Math.max(4, 500 / Math.max(gridDimensions.N, gridDimensions.M))) : 6}
            selectionArea={magnifierSelectionArea}
            onClearSelection={() => setMagnifierSelectionArea(null)}
            isFloatingActive={activeFloatingTool === 'magnifier'}
            onActivateFloating={handleActivateMagnifier}
            highlightColorKey={highlightColorKey}
          />
          
          {/* 放大镜选择覆盖层 */}
          <MagnifierSelectionOverlay
            isActive={isMagnifierActive && !magnifierSelectionArea}
            canvasRef={pixelatedCanvasRef}
            gridDimensions={gridDimensions}
            cellSize={gridDimensions ? Math.min(6, Math.max(4, 500 / Math.max(gridDimensions.N, gridDimensions.M))) : 6}
            onSelectionComplete={setMagnifierSelectionArea}
          />
        </>
      )}

      {/* Apply dark mode styles to the Footer */}
      {/* 手机上有作品时整页锁了视口，footer 根本滚不到；它剩下的内容（版权行）已在「关于」抽屉里，
          留着只会白占 100dvh 里的一截。桌面与落地页不受影响。 */}
      <footer id="about" className={`w-full scroll-mt-20 md:max-w-4xl mt-10 mb-6 py-6 text-center text-xs sm:text-sm text-gray-500 dark:text-gray-400 border-t border-gray-200 dark:border-gray-700 bg-gradient-to-b from-white to-gray-50 dark:from-gray-900 dark:to-gray-800/50 rounded-lg shadow-inner ${hasWork ? 'max-lg:hidden' : ''}`}>
        {brand.showDonation && (
        <button
          onClick={() => setIsDonationModalOpen(true)}
          className="mb-5 hidden px-6 py-2.5 bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded-full shadow-lg transition-all duration-300 hover:shadow-xl hover:translate-y-[-2px] md:mx-auto md:flex items-center justify-center"
        >
          <span>请作者喝一杯奶茶</span>
        </button>
        )}

        {/* 品牌名 + 品类词，中间用间隔号分开。
            原来两个字段都是品类词，渲染成「拼豆图纸生成器 拼豆底稿生成器」是病句。 */}
        <p className="font-medium text-gray-600 dark:text-gray-300">
          {brand.name} · {brand.product} &copy; {new Date().getFullYear()}
        </p>
        {/* 隐私政策 + 反馈：法规要求站内可便捷到达，不能只放在登录弹层里 */}
        <p className="mt-2 flex items-center justify-center gap-3">
          <a
            href="/privacy"
            className="text-gray-400 underline decoration-dotted underline-offset-2 transition hover:text-pink-500 dark:text-gray-500"
          >
            隐私政策
          </a>
          <button
            type="button"
            onClick={() => setIsFeedbackOpen(true)}
            className="text-gray-400 underline decoration-dotted underline-offset-2 transition hover:text-pink-500 dark:text-gray-500"
          >
            反馈与建议
          </button>
          {/* 手机上不给那颗粉色大按钮：和糖果主按钮抢焦点，也不该在"上传"旁边伸手要钱。
              改成一行低调文字入口，桌面仍用上面的按钮，两边不重复出现。 */}
          {brand.showDonation && (
            <button
              type="button"
              onClick={() => setIsDonationModalOpen(true)}
              className="text-gray-400 underline decoration-dotted underline-offset-2 transition hover:text-pink-500 dark:text-gray-500 md:hidden"
            >
              赞赏支持
            </button>
          )}
        </p>
      </footer>

      {/* Donation Modal - 现在使用新的组件 */}
      <DonationModal isOpen={isDonationModalOpen} onClose={() => setIsDonationModalOpen(false)} />

      {/* 自定义色板编辑器 */}
      <ModalGuard active={isCustomPaletteEditorOpen} />
      {/* 「更多」弹层：手机上它也是一层全屏抽屉，同样要压住调色盘 / 放大镜。
          不登记桌面那个 isMoreMenuOpen——它是 popover，登记会让桌面点「更多」时调色盘闪没。 */}
      <ModalGuard active={isMobileMenuOpen} />
      {isCustomPaletteEditorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl dark:bg-gray-800">
            <input
              type="file"
              accept=".json"
              ref={importPaletteInputRef}
              onChange={handleImportPaletteFile}
              className="hidden"
            />
            <div className="flex-1 overflow-y-auto p-4 sm:p-6">
              <CustomPaletteEditor
                allColors={fullBeadPalette}
                currentSelections={customPaletteSelections}
                onSelectionChange={handleSelectionChange}
                onSaveCustomPalette={handleSaveCustomPalette}
                onClose={() => setIsCustomPaletteEditorOpen(false)}
                onExportCustomPalette={handleExportCustomPalette}
                onImportCustomPalette={triggerImportPalette}
                selectedColorSystem={selectedColorSystem}
              />
            </div>
          </div>
        </div>
      )}

      {/* 画布尺寸调整 */}
      <CanvasSizeDialog
        isOpen={isCanvasSizeOpen}
        current={gridDimensions}
        onClose={() => setIsCanvasSizeOpen(false)}
        onApply={handleApplyCanvasSize}
        onStartCrop={startCanvasCrop}
      />

      {/* 编辑图片：裁剪 / 格子对齐 */}
      {isImageEditOpen && originalImageSrc && (
        <ImageEditModal
          imageSrc={originalImageSrc}
          enableGridAlign
          onConfirm={handleImageEditConfirm}
          onCancel={() => setIsImageEditOpen(false)}
        />
      )}

      {/* 豆库：登记每个色号的库存 */}
      <InventoryPanel
        isOpen={isInventoryPanelOpen}
        allColors={fullBeadPalette}
        inventory={inventory}
        onChange={handleInventoryChange}
        onClose={() => setIsInventoryPanelOpen(false)}
        selectedColorSystem={selectedColorSystem}
      />

      {/* 库存预检：进入拼豆（施工）前对一遍豆库 */}
      <InventoryCheckModal
        isOpen={inventoryCheck !== null}
        result={inventoryCheck}
        onConfirm={handleInventoryConfirm}
        onSkip={handleInventorySkip}
        onCancel={() => setInventoryCheck(null)}
      />

      {/* 「回到首页」：清掉当前作品前先确认一次（对齐参考站的危险操作确认框） */}
      <ConfirmDialog
        isOpen={isHomeConfirmOpen}
        title="回到首页"
        message="当前作品将被清除，未导出的修改将丢失。"
        confirmLabel="回到首页"
        cancelLabel="取消"
        danger
        onConfirm={handleConfirmGoHome}
        onCancel={() => setIsHomeConfirmOpen(false)}
      />

      {/* 本地草稿：刷新后问一句要不要恢复（忽略只写标记，不删草稿） */}
      <ConfirmDialog
        isOpen={draftPrompt !== null}
        title="恢复上次作品"
        message={
          draftPrompt
            ? `检测到${formatAgo(draftPrompt.updatedAt)}的本地草稿（${draftPrompt.w}×${draftPrompt.h} · ${draftPrompt.beadCount.toLocaleString()} 颗 · ${draftPrompt.colorCount} 色）。恢复后会覆盖当前画布；忽略则本次不再提示，草稿仍会保留。`
            : ''
        }
        confirmLabel="恢复"
        cancelLabel="忽略"
        onConfirm={handleRestoreDraft}
        onCancel={handleDeclineDraft}
      />

      {/* 云端图纸：保存 / 我的图纸 */}
      <CloudProjectsModal
        isOpen={cloudOpen}
        initialMode={cloudMode}
        bundle={cloudBundle}
        defaultName={
          cloudBundle ? `拼豆图纸 ${cloudBundle.data.w}×${cloudBundle.data.h}` : '未命名图纸'
        }
        paletteName={selectedColorSystem}
        account={account}
        onClose={() => setCloudOpen(false)}
        onNeedLogin={() => {
          setCloudOpen(false);
          setAccountOpen(true);
        }}
        onLoaded={handleCloudLoaded}
        onSaved={(p) => {
          setCurrentCloudProjectId(p.id);
          setShareCode(null);
          usageAction('cloud');
        }}
      />

      {/* 分享到画廊 / 分享码导入 */}
      <ShareModal
        isOpen={isShareOpen}
        onClose={() => setIsShareOpen(false)}
        bundle={shareBundle}
        defaultName={
          gridDimensions ? `拼豆图纸 ${gridDimensions.N}×${gridDimensions.M}` : '未命名图纸'
        }
        paletteName={selectedColorSystem}
        account={account}
        projectId={currentCloudProjectId}
        onNeedLogin={() => {
          setIsShareOpen(false);
          setAccountOpen(true);
        }}
        onPublished={(result) => {
          setCurrentCloudProjectId(result.projectId);
          // 私密带密码的作品，下载设置里展示完整分享码，复制出来就能直接发给朋友
          setShareCode(result.fullShareCode || result.shareCode);
          showToast(
            result.isPublic
              ? '已发布到公开画廊'
              : result.passwordRequired
                ? '已生成带密码的私密分享码'
                : '已生成私密分享码'
          );
        }}
      />

      <ShareImportModal
        isOpen={isShareImportOpen}
        onClose={() => setIsShareImportOpen(false)}
        onImported={(p) => {
          handleCloudLoaded(p);
          setCurrentCloudProjectId(p.projectId);
          setShareCode(p.shareCode ?? null);
          showToast('已导入分享图纸');
        }}
      />

      {/* 反馈：游客也能提交，只有管理员能看到 */}
      <FeedbackModal isOpen={isFeedbackOpen} onClose={() => setIsFeedbackOpen(false)} />

      {/* 使用导入的下载设置弹窗组件 */}
      <DownloadSettingsModal
        isOpen={isDownloadSettingsOpen}
        onClose={() => setIsDownloadSettingsOpen(false)}
        options={downloadOptions}
        onOptionsChange={setDownloadOptions}
        onDownload={handleDownloadRequest}
        shareCode={shareCode}
        patternData={compositeGrid}
        patternDims={gridDimensions}
        watermark={watermarkConfig}
        onWatermarkChange={setWatermarkConfig}
        onOpenCheckIn={() => {
          setIsDownloadSettingsOpen(false);
          setIsCheckInOpen(true);
        }}
      />

      {/* 作品打卡：把图纸做成可分享的竖版海报 */}
      <CheckInModal
        isOpen={isCheckInOpen}
        onClose={() => setIsCheckInOpen(false)}
        mappedPixelData={mappedPixelData}
        gridDimensions={gridDimensions}
        title=""
        totalBeadCount={totalBeadCount}
      />

      {/* 专心拼豆模式已下线（2026-10-26）：与工作台「拼豆」模式功能重复，且手机端无入口。 */}

      {/* 轻量提示 Toast */}
      {toastMessage && (
        <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-1/2 transform -translate-x-1/2 bg-gray-800 text-white px-4 py-2 rounded-lg shadow-lg z-[200] text-sm whitespace-nowrap"
             style={{ animation: 'toastFadeInOut 2s ease-in-out' }}>
          {toastMessage}
        </div>
      )}
    </div>
    {/* 闭合 min-h-dvh 的纵向 flex 包裹层 */}
    </div>
   </>
  );
}
