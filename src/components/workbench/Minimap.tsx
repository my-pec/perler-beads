'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { MappedPixel } from '../../utils/pixelation';
import { prefersDarkMode, subscribeDarkMode } from '../../utils/colorScheme';

interface MinimapProps {
  rows: MappedPixel[][] | null;
  dims: { N: number; M: number } | null;
  scrollRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
  /** 窄屏（<1024）下的边长（px）；桌面固定 112。 */
  mobileSize?: number;
}

const MAP_SIZE = 112;

export default function Minimap({ rows, dims, scrollRef, className = '', mobileSize }: MinimapProps) {
  // 窄屏用小一点的小地图（手机画布就那么大，112px 的图会盖掉一坨画布）
  const [isNarrow, setIsNarrow] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = () => setIsNarrow(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const size = isNarrow && mobileSize ? mobileSize : MAP_SIZE;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef<number | null>(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const rowsNow = rows;
    const dimsNow = dims;
    if (!canvas || !rowsNow || !dimsNow) return;

    const dpr = typeof window === 'undefined' ? 1 : Math.min(2, window.devicePixelRatio || 1);
    const pxSize = Math.round(size * dpr);
    if (canvas.width !== pxSize || canvas.height !== pxSize) {
      canvas.width = pxSize;
      canvas.height = pxSize;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 深浅色走 utils/colorScheme（全站已固定浅色），别在这里直接读 matchMedia：
    // CSS 锁浅色改不了 prefers-color-scheme，系统深色下会画成「白页面 + 深色地图」。
    const isDark = prefersDarkMode();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = isDark ? '#111827' : '#F3F4F6';
    ctx.fillRect(0, 0, size, size);

    const scale = Math.min(size / dimsNow.N, size / dimsNow.M);
    const drawW = dimsNow.N * scale;
    const drawH = dimsNow.M * scale;
    const ox = (MAP_SIZE - drawW) / 2;
    const oy = (MAP_SIZE - drawH) / 2;

    // 用与网格同尺寸的离屏画布承载颜色，再缩放绘制，避免 9 万次 fillRect
    if (!offscreenRef.current) offscreenRef.current = document.createElement('canvas');
    const off = offscreenRef.current;
    if (off.width !== dimsNow.N || off.height !== dimsNow.M) {
      off.width = dimsNow.N;
      off.height = dimsNow.M;
    }
    const offCtx = off.getContext('2d');
    if (offCtx) {
      const image = offCtx.createImageData(dimsNow.N, dimsNow.M);
      const data = image.data;
      for (let y = 0; y < dimsNow.M; y++) {
        const row = rowsNow[y];
        for (let x = 0; x < dimsNow.N; x++) {
          const cell = row?.[x];
          const i = (y * dimsNow.N + x) * 4;
          if (!cell || cell.isExternal) {
            data[i] = isDark ? 55 : 243;
            data[i + 1] = isDark ? 65 : 244;
            data[i + 2] = isDark ? 81 : 246;
            data[i + 3] = 255;
            continue;
          }
          const hex = cell.color.replace('#', '');
          data[i] = parseInt(hex.slice(0, 2), 16) || 0;
          data[i + 1] = parseInt(hex.slice(2, 4), 16) || 0;
          data[i + 2] = parseInt(hex.slice(4, 6), 16) || 0;
          data[i + 3] = 255;
        }
      }
      offCtx.putImageData(image, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(off, ox, oy, drawW, drawH);
    }

    // 当前视口框
    const el = scrollRef.current;
    if (el) {
      const visibleW = Math.min(drawW, (el.clientWidth / Math.max(1, el.scrollWidth)) * drawW);
      const visibleH = Math.min(drawH, (el.clientHeight / Math.max(1, el.scrollHeight)) * drawH);
      const left = ox + (el.scrollLeft / Math.max(1, el.scrollWidth)) * drawW;
      const top = oy + (el.scrollTop / Math.max(1, el.scrollHeight)) * drawH;
      ctx.strokeStyle = isDark ? '#F9FAFB' : '#111827';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(
        Math.max(ox, Math.min(ox + drawW, left)) + 0.75,
        Math.max(oy, Math.min(oy + drawH, top)) + 0.75,
        Math.max(4, Math.min(drawW, visibleW)) - 1.5,
        Math.max(4, Math.min(drawH, visibleH)) - 1.5
      );
    }
  }, [rows, dims, scrollRef, size]);

  const scheduleDraw = useCallback(() => {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      draw();
    });
  }, [draw]);

  useEffect(() => {
    draw();
    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [draw]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', scheduleDraw, { passive: true });
    window.addEventListener('resize', scheduleDraw);
    return () => {
      el.removeEventListener('scroll', scheduleDraw);
      window.removeEventListener('resize', scheduleDraw);
    };
  }, [scrollRef, scheduleDraw]);

  // 系统切换深浅色时重绘。固定浅色期间订阅是空实现，保留结构是为了日后打开 FOLLOW_OS 不用再改。
  useEffect(() => subscribeDarkMode(() => scheduleDraw()), [scheduleDraw]);

  if (!rows || !dims) return null;

  const handleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    const el = scrollRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / Math.max(1, rect.width)) * size;
    const py = ((event.clientY - rect.top) / Math.max(1, rect.height)) * size;
    const scale = Math.min(size / dims.N, size / dims.M);
    const drawW = dims.N * scale;
    const drawH = dims.M * scale;
    const ox = (MAP_SIZE - drawW) / 2;
    const oy = (MAP_SIZE - drawH) / 2;
    const ratioX = Math.min(1, Math.max(0, (px - ox) / drawW));
    const ratioY = Math.min(1, Math.max(0, (py - oy) / drawH));
    el.scrollTo({
      left: Math.max(0, ratioX * el.scrollWidth - el.clientWidth / 2),
      top: Math.max(0, ratioY * el.scrollHeight - el.clientHeight / 2),
      behavior: 'smooth',
    });
  };

  return (
    <div
      className={`pointer-events-auto rounded-lg border border-gray-200 bg-white/95 p-1 shadow-md backdrop-blur dark:border-gray-600 dark:bg-gray-800/95 ${className}`}
      title="小地图：点击定位"
    >
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        style={{ width: size, height: size }}
        className="block cursor-crosshair rounded"
      />
    </div>
  );
}
