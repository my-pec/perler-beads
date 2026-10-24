'use client';

/**
 * 云端图纸的缩略图。数据是「调色板 + 逐格索引」，这里用 canvas 画成像素块。
 *
 * 为什么不用 CSS 网格铺 div：32×32 就是 1024 个节点，列表里十几个图纸会明显卡。
 * canvas 只有 32×32 像素，靠 `image-rendering: pixelated` 放大，清晰又不占节点。
 */
import { useEffect, useRef } from 'react';
import { decodePreview, type PreviewPayload } from '../lib/preview';

interface Props {
  preview: PreviewPayload | null | undefined;
  className?: string;
  /** 空白格用什么颜色；不传则透明（露出卡片底色） */
  background?: string;
}

export default function ProjectPreview({ preview, className = '', background }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (!preview) {
      canvas.width = 1;
      canvas.height = 1;
      ctx.clearRect(0, 0, 1, 1);
      return;
    }

    const { w, h, colors } = decodePreview(preview);
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);

    if (background) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, w, h);
    }

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const color = colors[y][x];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(x, y, 1, 1);
      }
    }
  }, [preview, background]);

  const style: React.CSSProperties = {
    imageRendering: 'pixelated',
    aspectRatio: preview ? `${preview.w} / ${preview.h}` : '1 / 1',
  };

  return <canvas ref={ref} className={className} style={style} aria-hidden="true" />;
}
