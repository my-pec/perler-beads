'use client';

import React, { useRef, useEffect, TouchEvent, MouseEvent, useState } from 'react';
import { MappedPixel } from '../utils/pixelation';
import { computeZoomedCanvasSize, type ZoomedCanvasSize } from '../utils/canvasOps';
import {
  backdropFill,
  drawMaterial,
  drawProjection,
  drawShadow,
  MIN_DETAIL_SIZE,
  type BeadMaterial,
  type BeadProjection,
  type PreviewBackdrop,
} from '../utils/beadRender';

interface PixelatedPreviewCanvasProps {
  mappedPixelData: MappedPixel[][] | null;
  gridDimensions: { N: number; M: number } | null;
  isManualColoringMode: boolean;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onInteraction: (
    clientX: number,
    clientY: number,
    pageX: number,
    pageY: number,
    isClick: boolean,
    isTouchEnd?: boolean
  ) => void;
  highlightColorKey?: string | null;
  onHighlightComplete?: () => void;
  /** 画布呈现方式：网格（默认）/ 纯净预览 / 圆珠示意 */
  renderMode?: 'grid' | 'preview' | 'beads';
  /** 额外样式，例如主体图层隐藏时的透明度 */
  className?: string;
  /** 预览模式的豆子材质（只对 preview 生效） */
  material?: BeadMaterial;
  /** 预览模式的投影（方向 + 距离，只对 preview 生效） */
  projection?: BeadProjection;
  /** 预览背景 */
  backdrop?: PreviewBackdrop;
  /** 拼豆模式：已摆放的格子（键为 "i,j"） */
  placedCells?: Set<string>;
  /** 拼豆模式：引导要高亮的色号 */
  guideColorKey?: string | null;
  /** 拼豆模式：每 N 格画一条分割线 */
  showSectionLines?: boolean;
  sectionInterval?: number;
  /** 拼豆模式：分割线颜色（默认参考站那支蓝） */
  sectionLineColor?: string;
  /** 编辑工具的拖拽事件（画笔连续上色 / 直线 / 矩形 / 选区） */
  onDragEvent?: (phase: 'start' | 'move' | 'end', clientX: number, clientY: number) => void;
  /** 缩放比（1 = 原始大小） */
  zoom?: number;
  /** 画布容器宽度：缩放 1 倍时也不超过它（与原来的 max-w-full 效果一致） */
  fitWidth?: number;
  /** 平移模式：拖拽画布改为滚动视图，不做绘制 */
  panMode?: boolean;
  /** 开始平移（鼠标按下） */
  onPanStart?: (clientX: number, clientY: number) => void;
}

/**
 * 把颜色往灰里压（拼豆引导态用）。
 * 保留一点原色相，方便分辨不同色块，不至于变成一片死灰。
 */
const dimToGray = (hex: string, amount = 0.72): string => {
  const h = (hex || '').replace('#', '');
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16) || 0;
  const g = parseInt(h.slice(2, 4), 16) || 0;
  const b = parseInt(h.slice(4, 6), 16) || 0;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const mix = (c: number) => Math.max(0, Math.min(255, Math.round(c * (1 - amount) + lum * amount)));
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
};

/** 拼豆引导态（B+C）：未摆格上的半透明蒙版，压暗其余区域让目标色跳出来 */
const GUIDE_MASK_FILL = 'rgba(0, 0, 0, 0.45)';
/** 拼豆引导态（B+C）：已摆格只蒙薄薄一层——压暗但保留打勾当进度参照 */
const GUIDE_MASK_PLACED = 'rgba(0, 0, 0, 0.28)';

// 绘制像素化画布的函数
const drawPixelatedCanvas = (
  dataToDraw: MappedPixel[][],
  canvas: HTMLCanvasElement | null,
  dims: { N: number; M: number } | null,
  highlightColorKey?: string | null,
  isHighlighting?: boolean,
  renderMode: 'grid' | 'preview' | 'beads' = 'grid',
  material: BeadMaterial = 'matte',
  projection?: BeadProjection,
  backdrop: PreviewBackdrop = 'light',
  placedCells?: Set<string>,
  guideColorKey?: string | null,
  showSectionLines: boolean = false,
  sectionInterval: number = 10,
  sectionLineColor: string = '#007acc'
) => {
  if (!canvas || !dims || !dataToDraw) {
    console.warn("drawPixelatedCanvas: Missing required parameters");
    return;
  }
  
  const pixelatedCtx = canvas.getContext('2d');
  if (!pixelatedCtx) {
    console.error("Failed to get 2D context for pixelated canvas");
    return;
  }

  // Respect current dark mode preference
  // 暗色来自 prefers-color-scheme，不是 <html> 上的 .dark 类（globals.css 没有 @custom-variant dark，
  // layout.tsx 的 <html className=""> 永远是空的）。原来查 classList.contains('dark') 恒为 false，
  // 深色下整张图纸的底色与网格线都画错了。
  const isDarkMode =
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

  // Define colors based on mode
  const externalBackgroundColor = isDarkMode ? '#374151' : '#F3F4F6'; // gray-700 : gray-100
  const gridLineColor = isDarkMode ? '#4B5563' : '#DDDDDD'; // gray-600 : lighter gray

  const { N, M } = dims;
  const outputWidth = canvas.width;
  const outputHeight = canvas.height;
  const cellWidthOutput = outputWidth / N;
  const cellHeightOutput = outputHeight / M;

  pixelatedCtx.clearRect(0, 0, outputWidth, outputHeight);
  pixelatedCtx.lineWidth = 0.5; // Keep line width thin

  // 预览模式：先铺背景（棋盘格要画格线）
  if (renderMode === 'preview') {
    pixelatedCtx.fillStyle = backdropFill(backdrop, isDarkMode);
    pixelatedCtx.fillRect(0, 0, outputWidth, outputHeight);
    if (backdrop === 'checker') {
      const size = Math.max(8, Math.min(outputWidth, outputHeight) / 24);
      pixelatedCtx.fillStyle = isDarkMode ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
      for (let y = 0; y < outputHeight; y += size) {
        for (let x = 0; x < outputWidth; x += size) {
          if (((x / size) | 0) % 2 === ((y / size) | 0) % 2) continue;
          pixelatedCtx.fillRect(x, y, size, size);
        }
      }
    }
  }

  // 材质/阴影只在格子够大时绘制，否则性能吃不消
  const detailLevel = Math.min(cellWidthOutput, cellHeightOutput) >= MIN_DETAIL_SIZE;

  for (let j = 0; j < M; j++) {
    for (let i = 0; i < N; i++) {
      const cellData = dataToDraw[j]?.[i];
      if (!cellData) continue;

      const drawX = i * cellWidthOutput;
      const drawY = j * cellHeightOutput;

      // Fill cell color using mode-specific background for external cells
      if (cellData.isExternal) {
        if (renderMode !== 'preview') {
          pixelatedCtx.fillStyle = externalBackgroundColor;
          pixelatedCtx.fillRect(drawX, drawY, cellWidthOutput, cellHeightOutput);
        }
        // 预览模式：图片以外的区域留出背景（白底/深底/棋盘格），别用灰色盖住
      } else if (renderMode === 'beads') {
        // 圆珠示意：留出珠间距，画带高光的圆
        const cx = drawX + cellWidthOutput / 2;
        const cy = drawY + cellHeightOutput / 2;
        const radius = Math.min(cellWidthOutput, cellHeightOutput) * 0.34;
        const isPlaced = placedCells?.has(`${i},${j}`) ?? false;
        const isGuide = !!guideColorKey && cellData.key === guideColorKey && !isPlaced;
        // 引导开启时，非当前色往灰里压一压（对齐参考站：只亮当前该摆的那一种颜色），
        // 这样一眼就能看出"现在该摆哪块"。已摆好的保持原色淡化。
        const beadFill = guideColorKey && !isGuide && !isPlaced ? dimToGray(cellData.color) : cellData.color;

        pixelatedCtx.beginPath();
        pixelatedCtx.arc(cx, cy, radius, 0, Math.PI * 2);
        if (isPlaced) {
          // 已摆放：淡一点 + 打勾
          pixelatedCtx.globalAlpha = 0.35;
          pixelatedCtx.fillStyle = cellData.color;
          pixelatedCtx.fill();
          pixelatedCtx.globalAlpha = 1;
          if (radius > 3) {
            pixelatedCtx.strokeStyle = 'rgba(20,20,20,0.75)';
            pixelatedCtx.lineWidth = Math.max(0.8, radius * 0.22);
            pixelatedCtx.beginPath();
            pixelatedCtx.moveTo(cx - radius * 0.42, cy);
            pixelatedCtx.lineTo(cx - radius * 0.08, cy + radius * 0.34);
            pixelatedCtx.lineTo(cx + radius * 0.45, cy - radius * 0.36);
            pixelatedCtx.stroke();
          }
        } else {
          pixelatedCtx.fillStyle = beadFill;
          pixelatedCtx.fill();
          // 目标格的粗描边 + 光晕放到蒙版之后统一画（见循环后的 B+C 段），
          // 否则光晕会被后面格子的蒙版盖掉一半。
          if (!isGuide) {
            pixelatedCtx.lineWidth = Math.max(0.4, radius * 0.12);
            pixelatedCtx.strokeStyle = 'rgba(0,0,0,0.18)';
            pixelatedCtx.stroke();
            if (radius > 2.5) {
              pixelatedCtx.beginPath();
              pixelatedCtx.arc(cx - radius * 0.28, cy - radius * 0.3, radius * 0.3, 0, Math.PI * 2);
              pixelatedCtx.fillStyle = 'rgba(255,255,255,0.35)';
              pixelatedCtx.fill();
            }
          }
        }
      } else {
        // 预览模式：画珠子和立体感/材质（投影已在整块图案下面画好）
        pixelatedCtx.fillStyle = cellData.color;
        pixelatedCtx.fillRect(drawX, drawY, cellWidthOutput + (renderMode === 'preview' ? 0.6 : 0), cellHeightOutput + (renderMode === 'preview' ? 0.6 : 0));
        if (renderMode === 'preview' && detailLevel) {
          drawShadow(pixelatedCtx, 'emboss', drawX, drawY, cellWidthOutput, cellHeightOutput);
          drawMaterial(pixelatedCtx, material, drawX, drawY, cellWidthOutput, cellHeightOutput, i, j);
          // 方向投影叠在珠子上，做出迎光/背光的立体感
          drawProjection(pixelatedCtx, projection, drawX, drawY, cellWidthOutput, cellHeightOutput);
        }
      }

      // 如果正在高亮且当前单元格不是目标颜色，添加半透明黑色蒙版
      if (renderMode !== 'beads' && isHighlighting && highlightColorKey) {
        let shouldDim = false;
        
        if (cellData.isExternal) {
          // 外部单元格总是变深色（因为它们不是要高亮的颜色）
          shouldDim = true;
        } else {
          // 内部单元格：如果颜色不匹配则变深色
          shouldDim = cellData.color.toUpperCase() !== highlightColorKey.toUpperCase();
        }
        
        if (shouldDim) {
          pixelatedCtx.fillStyle = 'rgba(0, 0, 0, 0.6)'; // 60% 透明度的黑色蒙版
          pixelatedCtx.fillRect(drawX, drawY, cellWidthOutput, cellHeightOutput);
        }
      }

      // Draw grid lines using mode-specific color
      if (renderMode === 'grid') {
        pixelatedCtx.lineWidth = 0.5;
        pixelatedCtx.strokeStyle = gridLineColor;
        pixelatedCtx.strokeRect(drawX + 0.5, drawY + 0.5, cellWidthOutput, cellHeightOutput);
      }
    }
  }

  // ── 拼豆引导 B+C（2026-10-27 选定）────────────────────────────────
  // B 当前色描边/发光加强：白色主环 + 深色外缘 + 两圈光晕，浅色/深色豆上都醒目；
  // C 其余区域蒙半透明遮罩：非当前色的未摆格整格压暗，相邻蒙版连成一片暗场，
  //   目标色从噪点里跳出来。
  // 已摆格只蒙薄层：淡出 + 打勾仍看得清，当进度参照，也方便点按撤销。
  if (renderMode === 'beads' && guideColorKey) {
    // 当前色若已全摆完（还没自动换色的空档），别把整幅蒙黑——直接跳过 B+C
    let hasTarget = false;
    for (let j = 0; j < M && !hasTarget; j++) {
      for (let i = 0; i < N; i++) {
        const cellData = dataToDraw[j]?.[i];
        if (cellData && !cellData.isExternal && cellData.key === guideColorKey && !(placedCells?.has(`${i},${j}`) ?? false)) {
          hasTarget = true;
          break;
        }
      }
    }
    if (hasTarget) {
    pixelatedCtx.save();
    // C：蒙版盖住整格（含目标格格缝），目标豆稍后整体重画——暗场里只亮目标色。
    // 已摆格只蒙薄层，打勾仍看得清，当进度参照。
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const cellData = dataToDraw[j]?.[i];
        if (!cellData) continue;
        const isPlaced = placedCells?.has(`${i},${j}`) ?? false;
        pixelatedCtx.fillStyle = isPlaced ? GUIDE_MASK_PLACED : GUIDE_MASK_FILL;
        pixelatedCtx.fillRect(i * cellWidthOutput, j * cellHeightOutput, cellWidthOutput, cellHeightOutput);
        // 打勾重画在蒙版之上（原勾被蒙版压暗），亮色在暗场里仍当进度参照
        if (isPlaced && !cellData.isExternal) {
          const cx = i * cellWidthOutput + cellWidthOutput / 2;
          const cy = j * cellHeightOutput + cellHeightOutput / 2;
          const radius = Math.min(cellWidthOutput, cellHeightOutput) * 0.34;
          if (radius > 3) {
            pixelatedCtx.strokeStyle = 'rgba(255,255,255,0.85)';
            pixelatedCtx.lineWidth = Math.max(0.8, radius * 0.22);
            pixelatedCtx.beginPath();
            pixelatedCtx.moveTo(cx - radius * 0.42, cy);
            pixelatedCtx.lineTo(cx - radius * 0.08, cy + radius * 0.34);
            pixelatedCtx.lineTo(cx + radius * 0.45, cy - radius * 0.36);
            pixelatedCtx.stroke();
          }
        }
      }
    }
    // B：目标格光晕 + 双环描边（压在蒙版之上，光晕才完整）。
    // 先把所有光晕画完再画豆体，免得后画的光晕糊在相邻目标豆上。
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const cellData = dataToDraw[j]?.[i];
        if (!cellData || cellData.isExternal) continue;
        const isPlaced = placedCells?.has(`${i},${j}`) ?? false;
        if (isPlaced || cellData.key !== guideColorKey) continue;
        const cx = i * cellWidthOutput + cellWidthOutput / 2;
        const cy = j * cellHeightOutput + cellHeightOutput / 2;
        const radius = Math.min(cellWidthOutput, cellHeightOutput) * 0.34;
        // 光晕用描边圆环而非填充圆：填充会把豆体颜色糊淡
        if (radius > 2.5) {
          pixelatedCtx.beginPath();
          pixelatedCtx.arc(cx, cy, radius * 1.35, 0, Math.PI * 2);
          pixelatedCtx.lineWidth = Math.max(2, radius * 0.7);
          pixelatedCtx.strokeStyle = 'rgba(255,255,255,0.14)';
          pixelatedCtx.stroke();
          pixelatedCtx.beginPath();
          pixelatedCtx.arc(cx, cy, radius * 1.8, 0, Math.PI * 2);
          pixelatedCtx.lineWidth = Math.max(2, radius * 0.9);
          pixelatedCtx.strokeStyle = 'rgba(255,255,255,0.08)';
          pixelatedCtx.stroke();
        }
      }
    }
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < N; i++) {
        const cellData = dataToDraw[j]?.[i];
        if (!cellData || cellData.isExternal) continue;
        const isPlaced = placedCells?.has(`${i},${j}`) ?? false;
        if (isPlaced || cellData.key !== guideColorKey) continue;
        const cx = i * cellWidthOutput + cellWidthOutput / 2;
        const cy = j * cellHeightOutput + cellHeightOutput / 2;
        const radius = Math.min(cellWidthOutput, cellHeightOutput) * 0.34;
        // 豆体重画一遍（主循环里画的可能被相邻格光晕轻微糊到），再压描边。
        // 描边全部画在豆体外侧——压在边上会把密集区的豆子糊浅、丢掉本色。
        // 小格子只画白色主环——光晕/深外缘会把 2px 的豆糊成白块，反而丢色。
        pixelatedCtx.beginPath();
        pixelatedCtx.arc(cx, cy, radius, 0, Math.PI * 2);
        pixelatedCtx.fillStyle = cellData.color;
        pixelatedCtx.fill();
        const whiteW = Math.max(0.8, radius * 0.26);
        if (radius > 2.5) {
          const darkW = Math.max(1, radius * 0.22);
          pixelatedCtx.beginPath();
          pixelatedCtx.arc(cx, cy, radius + whiteW + darkW / 2, 0, Math.PI * 2);
          pixelatedCtx.lineWidth = darkW;
          pixelatedCtx.strokeStyle = 'rgba(15,15,15,0.8)';
          pixelatedCtx.stroke();
        }
        pixelatedCtx.beginPath();
        pixelatedCtx.arc(cx, cy, radius + whiteW / 2, 0, Math.PI * 2);
        pixelatedCtx.lineWidth = whiteW;
        pixelatedCtx.strokeStyle = 'rgba(255,255,255,0.98)';
        pixelatedCtx.stroke();
      }
    }
    pixelatedCtx.restore();
    }
  }

  // 拼豆模式：每 N 格画一条明显的分割线，方便按块施工
  if (renderMode === 'beads' && showSectionLines && sectionInterval > 0) {
    pixelatedCtx.save();
    pixelatedCtx.strokeStyle = sectionLineColor;
    pixelatedCtx.lineWidth = 1;
    for (let i = sectionInterval; i < N; i += sectionInterval) {
      const x = i * cellWidthOutput;
      pixelatedCtx.beginPath();
      pixelatedCtx.moveTo(x, 0);
      pixelatedCtx.lineTo(x, outputHeight);
      pixelatedCtx.stroke();
    }
    for (let j = sectionInterval; j < M; j += sectionInterval) {
      const y = j * cellHeightOutput;
      pixelatedCtx.beginPath();
      pixelatedCtx.moveTo(0, y);
      pixelatedCtx.lineTo(outputWidth, y);
      pixelatedCtx.stroke();
    }
    pixelatedCtx.restore();
  }
};

const PixelatedPreviewCanvas: React.FC<PixelatedPreviewCanvasProps> = ({
  mappedPixelData,
  gridDimensions,
  isManualColoringMode,
  canvasRef,
  onInteraction,
  highlightColorKey,
  onHighlightComplete,
  renderMode = 'grid',
  className = '',
  material = 'matte',
  projection,
  backdrop = 'light',
  placedCells,
  guideColorKey = null,
  showSectionLines = false,
  sectionInterval = 10,
  sectionLineColor = '#007acc',
  onDragEvent,
  zoom = 1,
  fitWidth,
  panMode = false,
  onPanStart,
}) => {
  const [darkModeState, setDarkModeState] = useState<boolean | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number; pageX: number; pageY: number } | null>(null);
  const touchMovedRef = useRef<boolean>(false);
  const [isHighlighting, setIsHighlighting] = useState(false);
  // 缩放后的画布尺寸（CSS 显示尺寸 + 位图尺寸）
  const [canvasSize, setCanvasSize] = useState<ZoomedCanvasSize | null>(null);
  const [viewportWidth, setViewportWidth] = useState<number>(
    typeof window === 'undefined' ? 1200 : window.innerWidth
  );

  // 窗口尺寸变了要重算（画布基准宽度跟视口走）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // 跟随系统深浅色：判断源从 <html>.classList 换成 matchMedia 之后，监听方式也得跟着换。
  // 原来的 MutationObserver 监听 <html> 的 class 变化，但项目从不给 <html> 加 .dark 类，
  // 那个观察器永远等不到变化 —— 系统切深浅色时画布不会重绘。
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => setDarkModeState((prev) => (prev === mq.matches ? prev : mq.matches));

    // 初次取值
    apply();

    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, []);

  // 空白画布/尺寸调整时，<canvas> 刚挂载还是默认的 300×150。
  // 先按网格比例把位图尺寸摆正，再交给下面的绘制 effect，避免格子被拉扁。
  // 缩放后位图跟着变（CSS 尺寸与位图 1:1 时最清晰，超上限才等比缩小）。
  useEffect(() => {
    if (!gridDimensions) {
      setCanvasSize(null);
      return;
    }
    const next = computeZoomedCanvasSize(
      gridDimensions.N,
      gridDimensions.M,
      viewportWidth,
      zoom,
      fitWidth
    );
    setCanvasSize((prev) =>
      prev && prev.cssW === next.cssW && prev.cssH === next.cssH ? prev : next
    );
  }, [gridDimensions, viewportWidth, zoom, fitWidth]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !canvasSize) return;
    if (canvas.width !== canvasSize.bitmapW) canvas.width = canvasSize.bitmapW;
    if (canvas.height !== canvasSize.bitmapH) canvas.height = canvasSize.bitmapH;
  }, [canvasSize, canvasRef]);

  // Update useEffect for drawing to depend on darkModeState as well
  useEffect(() => {
    // Ensure darkModeState is not null before drawing
    if (mappedPixelData && gridDimensions && canvasRef.current && darkModeState !== null) {
      console.log(`Redrawing canvas, dark mode: ${darkModeState}`); // Log redraw trigger
      drawPixelatedCanvas(mappedPixelData, canvasRef.current, gridDimensions, highlightColorKey, isHighlighting, renderMode, material, projection, backdrop, placedCells, guideColorKey, showSectionLines, sectionInterval, sectionLineColor);
    }
  }, [mappedPixelData, gridDimensions, canvasRef, darkModeState, highlightColorKey, isHighlighting, renderMode, material, projection, backdrop, placedCells, guideColorKey, showSectionLines, sectionInterval, sectionLineColor, canvasSize]); // Add darkModeState dependency

  // 处理高亮效果
  useEffect(() => {
    if (highlightColorKey && mappedPixelData && gridDimensions) {
      setIsHighlighting(true);
      // 0.3秒后结束高亮
      const timer = setTimeout(() => {
        setIsHighlighting(false);
        onHighlightComplete?.();
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [highlightColorKey, mappedPixelData, gridDimensions, onHighlightComplete]);

  // --- 鼠标事件处理 ---

  // 拖拽（编辑工具用）：按下 → 移动 → 抬起
  const isMouseDownRef = useRef(false);

  const handleMouseDown = (event: MouseEvent<HTMLCanvasElement>) => {
    // 平移：中键 / 平移工具 / 按住空格 → 滚动视图，不画格子
    if (event.button === 1 || panMode) {
      event.preventDefault();
      onPanStart?.(event.clientX, event.clientY);
      return;
    }
    if (!onDragEvent) return;
    isMouseDownRef.current = true;
    onDragEvent('start', event.clientX, event.clientY);
  };

  const handleMouseUp = (event: MouseEvent<HTMLCanvasElement>) => {
    if (!onDragEvent || !isMouseDownRef.current) return;
    isMouseDownRef.current = false;
    onDragEvent('end', event.clientX, event.clientY);
  };

  // 鼠标移动时显示提示
  const handleMouseMove = (event: MouseEvent<HTMLCanvasElement>) => {
    // 拖拽中：交给编辑工具处理（连续上色 / 画形状 / 框选）
    if (isMouseDownRef.current && onDragEvent) {
      onDragEvent('move', event.clientX, event.clientY);
      return;
    }
    // 只有在非手动模式下才通过mousemove显示tooltip，避免干扰手动上色
    if (!isManualColoringMode) {
        onInteraction(event.clientX, event.clientY, event.pageX, event.pageY, false);
    }
  };

  // 鼠标离开时隐藏提示
  const handleMouseLeave = (event: MouseEvent<HTMLCanvasElement>) => {
    if (isMouseDownRef.current && onDragEvent) {
      isMouseDownRef.current = false;
      onDragEvent('end', event.clientX, event.clientY);
    }
    // 鼠标离开时总是隐藏tooltip
    onInteraction(0, 0, 0, 0, false, true);
  };

  // 鼠标点击处理（手动上色模式上色 / 拼豆模式标记摆放）
  const handleClick = (event: MouseEvent<HTMLCanvasElement>) => {
    // 手动模式下：上色
    // 拼豆模式下：标记「已摆放 / 取消摆放」
    // 其余模式：切换tooltip
    const isActionClick = isManualColoringMode || renderMode === 'beads';
    onInteraction(event.clientX, event.clientY, event.pageX, event.pageY, isActionClick);
  };

  // --- 触摸事件处理 ---
  // 用于检测触摸移动的参考
  const handleTouchStart = (event: TouchEvent<HTMLCanvasElement>) => {
    const touch = event.touches[0];
    if (!touch) return;

    // 记录起始位置并重置移动标志
    touchStartPosRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      pageX: touch.pageX,
      pageY: touch.pageY
    };
    touchMovedRef.current = false;

    // 触摸也走同一套拖拽事件（移动端主要用这个）
    if (onDragEvent) {
      onDragEvent('start', touch.clientX, touch.clientY);
    }

    // 在非手动模式下，触摸开始时仍然可以立即显示/切换tooltip，提供即时反馈
    if (!isManualColoringMode) {
        onInteraction(touch.clientX, touch.clientY, touch.pageX, touch.pageY, false);
    }
    // 注意：此处不再触发手动上色 (isClick: true)
  };

  // 触摸移动时检测是否需要隐藏提示
  const handleTouchMove = (event: TouchEvent<HTMLCanvasElement>) => {
    const touch = event.touches[0];
    if (!touch || !touchStartPosRef.current) return;

    const dx = Math.abs(touch.clientX - touchStartPosRef.current.x);
    const dy = Math.abs(touch.clientY - touchStartPosRef.current.y);

    // 如果移动超过阈值，则标记为已移动，并隐藏tooltip
    // 增加一个稍大的阈值，以更好地区分点击和微小的手指抖动/滑动意图
    if (!touchMovedRef.current && (dx > 10 || dy > 10)) {
      touchMovedRef.current = true;
      // 一旦确定是移动，就隐藏tooltip
      onInteraction(0, 0, 0, 0, false, true);
    }

    if (onDragEvent) {
      onDragEvent('move', touch.clientX, touch.clientY);
    }
  };

  // 触摸结束时不再自动隐藏提示框
  const handleTouchEnd = (event: TouchEvent<HTMLCanvasElement>) => {
    const touch = event.changedTouches?.[0];
    if (onDragEvent && touch) {
      onDragEvent('end', touch.clientX, touch.clientY);
    }
    // 检查是否是手动模式或拼豆模式，并且触摸没有移动（判定为点击）
    if ((isManualColoringMode || renderMode === 'beads') && !touchMovedRef.current && touchStartPosRef.current) {
      // 使用触摸开始时的坐标来执行上色 / 标记摆放操作
      const { x, y, pageX, pageY } = touchStartPosRef.current;
      onInteraction(x, y, pageX, pageY, true); // isClick: true 表示执行上色
    }
    // 如果是非手动模式下的点击 (isManualColoringMode=false, touchMovedRef=false)
    // Tooltip 的显示/隐藏切换已在 touchstart 处理，touchend 时无需额外操作

    // 重置触摸状态
    touchStartPosRef.current = null;
    touchMovedRef.current = false;
  };

  return (
    <canvas
      ref={canvasRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd} // 添加 onTouchCancel 以处理触摸中断的情况
      className={`border border-gray-300 dark:border-gray-600 rounded block ${
        panMode ? 'cursor-grab' : isManualColoringMode ? 'cursor-pointer' : 'cursor-grab' // 抓取光标提示可以拖动
      } ${className}`}
      style={{
        imageRendering: 'pixelated',
        // 缩放：CSS 尺寸由缩放比决定（不用 transform，滚动容器才滚得到）
        width: canvasSize ? canvasSize.cssW : undefined,
        height: canvasSize ? canvasSize.cssH : undefined,
        maxWidth: 'none',
        // touchAction: 'none' // 移除此行以允许页面滚动和缩放
      }}
    />
  );
};

export default PixelatedPreviewCanvas; 