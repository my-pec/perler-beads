'use client';

/**
 * 作品打卡：把当前图纸做成一张竖版海报，可以带上自己拍的作品照。
 *
 * 全部在浏览器里画（canvas），不上传任何图片。
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { MappedPixel } from '../utils/pixelation';
import {
  POSTER_STYLES,
  renderCheckInPoster,
  type PosterStyle,
} from '../utils/checkInPoster';
import { brand } from '../config/brand';
import { useModalStack } from '../hooks/useModalStack';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  mappedPixelData: MappedPixel[][] | null;
  gridDimensions: { N: number; M: number } | null;
  title: string;
  totalBeadCount: number;
}

/** 用网格数据画一张干净的图纸图（不要网格线） */
function buildPatternCanvas(
  data: MappedPixel[][] | null,
  dims: { N: number; M: number } | null
): HTMLCanvasElement | null {
  if (!data || !dims || dims.N <= 0 || dims.M <= 0) return null;
  const canvas = document.createElement('canvas');
  canvas.width = dims.N;
  canvas.height = dims.M;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let j = 0; j < dims.M; j++) {
    for (let i = 0; i < dims.N; i++) {
      const cell = data[j]?.[i];
      if (!cell) continue;
      ctx.fillStyle = cell.color;
      ctx.fillRect(i, j, 1, 1);
    }
  }
  return canvas;
}

export default function CheckInModal({
  isOpen,
  onClose,
  mappedPixelData,
  gridDimensions,
  title,
  totalBeadCount,
}: Props) {
  useModalStack(isOpen);
  const [style, setStyle] = useState<PosterStyle>('simple');
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [photoName, setPhotoName] = useState<string>('');
  const [result, setResult] = useState<{ dataUrl: string; filename: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setStyle('simple');
    setPhoto(null);
    setPhotoName('');
    setResult(null);
    setBusy(false);
    setError(null);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  const patternCanvas = useMemo(
    () => (isOpen ? buildPatternCanvas(mappedPixelData, gridDimensions) : null),
    [isOpen, mappedPixelData, gridDimensions]
  );

  const pickPhoto = useCallback((file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('请选择图片文件');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setPhoto(img);
        setPhotoName(file.name);
        setResult(null);
        setError(null);
      };
      img.onerror = () => setError('图片读取失败，请换一张试试');
      img.src = String(reader.result);
    };
    reader.onerror = () => setError('图片读取失败，请换一张试试');
    reader.readAsDataURL(file);
  }, []);

  const generate = useCallback(async () => {
    if (!patternCanvas) {
      setError('还没有生成图纸');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const size = gridDimensions ? `${gridDimensions.N}×${gridDimensions.M}` : '';
      const poster = renderCheckInPoster(
        {
          pattern: patternCanvas,
          patternWidth: patternCanvas.width,
          patternHeight: patternCanvas.height,
          photo,
          photoWidth: photo?.naturalWidth,
          photoHeight: photo?.naturalHeight,
          title: title || '我的拼豆作品',
          meta: `${size} · ${totalBeadCount} 颗`,
          siteLabel: `${brand.name} · ${brand.siteUrl.replace(/^https?:\/\//, '')}`,
        },
        style
      );
      setResult({ dataUrl: poster.dataUrl, filename: poster.filename });
    } catch (e) {
      setError(e instanceof Error ? e.message : '打卡图生成失败');
    } finally {
      setBusy(false);
    }
  }, [patternCanvas, gridDimensions, photo, title, totalBeadCount, style]);

  if (!isOpen) return null;

  const sizeText = gridDimensions ? `${gridDimensions.N}×${gridDimensions.M}` : '—';

  return (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
          <div>
            <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">作品打卡</h2>
            <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              {sizeText} · {totalBeadCount} 颗
            </p>
          </div>
          <button
            type="button"
            aria-label="关闭打卡图"
            onClick={onClose}
            disabled={busy}
            className="grid h-9 w-9 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          {/* 预览 */}
          <div className="flex min-h-[200px] items-center justify-center rounded-xl bg-gray-50 p-3 dark:bg-gray-800">
            {result ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={result.dataUrl}
                alt="打卡图预览"
                className="max-h-[320px] w-auto rounded-lg shadow"
              />
            ) : (
              <p className="text-xs text-gray-400">还没有生成预览</p>
            )}
          </div>

          {/* 版式 */}
          <div>
            <p className="text-sm text-gray-700 dark:text-gray-200">版式</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {POSTER_STYLES.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setStyle(item.key);
                    setResult(null);
                  }}
                  title={item.hint}
                  className={`rounded-lg border px-3 py-2 text-xs transition ${
                    style === item.key
                      ? 'border-pink-400 bg-pink-50 text-pink-700 dark:border-pink-500/60 dark:bg-pink-950/30 dark:text-pink-300'
                      : 'border-gray-200 text-gray-600 hover:border-pink-300 dark:border-gray-700 dark:text-gray-300'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* 照片 */}
          <div>
            <p className="text-sm text-gray-700 dark:text-gray-200">照片（可选）</p>
            <p className="mt-1 text-[11px] text-gray-400">加一张自己拍的作品照，海报上半部分会放它。</p>
            <div className="mt-2 flex items-center gap-2">
              <label className="inline-flex cursor-pointer rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-600 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300">
                {photo ? '更换照片' : '添加照片'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    pickPhoto(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {photo && (
                <button
                  type="button"
                  onClick={() => {
                    setPhoto(null);
                    setPhotoName('');
                    setResult(null);
                  }}
                  className="rounded-lg px-2 py-1.5 text-xs text-gray-500 hover:text-gray-800 dark:text-gray-400"
                >
                  移除
                </button>
              )}
              {photoName && (
                <span className="truncate text-[11px] text-gray-400">{photoName}</span>
              )}
            </div>
          </div>

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-gray-100 px-5 py-4 dark:border-gray-700">
          {result ? (
            <>
              <a
                href={result.dataUrl}
                download={result.filename}
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
              >
                保存到设备
              </a>
              <a
                href={result.dataUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
              >
                打开图片
              </a>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow transition hover:shadow-lg"
              >
                完成
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                className="rounded-lg px-4 py-2 text-sm text-gray-600 transition hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => void generate()}
                disabled={busy || !patternCanvas}
                className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow transition hover:shadow-lg disabled:opacity-50"
              >
                {busy ? '生成中…' : '生成打卡图'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
