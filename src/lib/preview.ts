/**
 * 云端图纸的「列表缩略图」编码。
 *
 * 为什么不存图片（R2）：
 *  - 拼豆图纸本身就是调色板 + 索引，存成文本只有 1~2KB，塞进 D1 零成本；
 *  - 存 PNG 要开对象存储、绑卡、上传接口、额外凭证，还得处理跨域；
 *  - 像素图用矢量色块画出来放大不糊，PNG 放大反而会糊。
 *
 * 格式（前后端严格一致，后端校验在 worker/src/routes/projects.ts）：
 *   { v: 1, w, h, p: ["#rrggbb", ...], c: "<逐格索引字符串>" }
 *   - p：调色板，最多 64 个
 *   - c：长度 = w×h，一个字符一格；'.' 表示空白（外部/未填充）
 *
 * 单格字符用 64 进制字母表映射到 p 的下标，所以 32×32 的预览刚好 1024 个字符。
 */

/** 64 个可用字符：0-9 a-z A-Z _ -（'.' 保留给空白） */
export const PREVIEW_ALPHABET =
  '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-';

export const PREVIEW_MAX_SIDE = 32;
export const PREVIEW_MAX_COLORS = 64;
export const PREVIEW_VERSION = 1;

export interface PreviewPayload {
  v: 1;
  w: number;
  h: number;
  p: string[];
  c: string;
}

/** 只要求这两个字段，避免前端把整个 MappedPixel 类型拖进来 */
export interface PreviewSourceCell {
  color?: string | null;
  isExternal?: boolean;
}

export interface DecodedPreview {
  w: number;
  h: number;
  /** colors[y][x]，null 表示空白 */
  colors: (string | null)[][];
}

function normalizeHex(hex: string): string | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  return m ? `#${m[1].toLowerCase()}` : null;
}

/**
 * 把整张网格压成缩略图。
 * 按块取「出现次数最多的颜色」，空块（多数格子 isExternal）记为空白。
 */
export function buildPreview(
  rows: PreviewSourceCell[][],
  maxSide: number = PREVIEW_MAX_SIDE
): PreviewPayload | null {
  const srcH = rows.length;
  const srcW = srcH > 0 ? rows[0].length : 0;
  if (srcH < 1 || srcW < 1) return null;

  // 只缩小、不放大：小图纸保持原尺寸
  const scale = Math.min(1, maxSide / srcW, maxSide / srcH);
  const w = Math.max(1, Math.min(maxSide, Math.round(srcW * scale)));
  const h = Math.max(1, Math.min(maxSide, Math.round(srcH * scale)));

  const palette: string[] = [];
  const paletteIndex = new Map<string, number>();
  // 超过 64 色时，把新颜色并到最接近的已存在颜色上
  const colorToIndex = (hex: string): number => {
    const hit = paletteIndex.get(hex);
    if (hit !== undefined) return hit;
    if (palette.length < PREVIEW_MAX_COLORS) {
      palette.push(hex);
      paletteIndex.set(hex, palette.length - 1);
      return palette.length - 1;
    }
    const [r1, g1, b1] = hexToRgb(hex);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const [r2, g2, b2] = hexToRgb(palette[i]);
      const d = (r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  };

  let cells = '';
  for (let ty = 0; ty < h; ty++) {
    const y0 = Math.floor((ty * srcH) / h);
    const y1 = Math.max(y0 + 1, Math.floor(((ty + 1) * srcH) / h));
    for (let tx = 0; tx < w; tx++) {
      const x0 = Math.floor((tx * srcW) / w);
      const x1 = Math.max(x0 + 1, Math.floor(((tx + 1) * srcW) / w));

      const counts = new Map<string, number>();
      let total = 0;
      let blanks = 0;
      for (let y = y0; y < y1 && y < srcH; y++) {
        const row = rows[y];
        for (let x = x0; x < x1 && x < srcW; x++) {
          const cell = row[x];
          total++;
          if (!cell || cell.isExternal) {
            blanks++;
            continue;
          }
          const hex = cell.color ? normalizeHex(cell.color) : null;
          if (!hex) {
            blanks++;
            continue;
          }
          counts.set(hex, (counts.get(hex) || 0) + 1);
        }
      }

      // 一半以上是空白就记空白
      if (blanks * 2 >= total || counts.size === 0) {
        cells += '.';
        continue;
      }
      let bestHex = '';
      let bestCount = -1;
      for (const [hex, n] of counts) {
        if (n > bestCount) {
          bestCount = n;
          bestHex = hex;
        }
      }
      cells += PREVIEW_ALPHABET[colorToIndex(bestHex)];
    }
  }

  return { v: PREVIEW_VERSION, w, h, p: palette, c: cells };
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** 校验一个来自接口的 preview（后端也会校验，这里是前端防御） */
export function isValidPreview(x: unknown): x is PreviewPayload {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  if (o.v !== PREVIEW_VERSION) return false;
  const w = Number(o.w);
  const h = Number(o.h);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1) return false;
  if (w > 64 || h > 64) return false;
  if (!Array.isArray(o.p) || o.p.length > PREVIEW_MAX_COLORS) return false;
  if (!o.p.every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))) return false;
  if (typeof o.c !== 'string' || o.c.length !== w * h) return false;
  for (const ch of o.c) {
    if (ch !== '.' && PREVIEW_ALPHABET.indexOf(ch) < 0) return false;
  }
  return true;
}

/** 解成二维颜色数组，交给渲染层 */
export function decodePreview(payload: PreviewPayload): DecodedPreview {
  const { w, h, p, c } = payload;
  const colors: (string | null)[][] = [];
  for (let y = 0; y < h; y++) {
    const row: (string | null)[] = [];
    for (let x = 0; x < w; x++) {
      const ch = c[y * w + x];
      if (ch === '.' || ch === undefined) {
        row.push(null);
      } else {
        const idx = PREVIEW_ALPHABET.indexOf(ch);
        row.push(idx >= 0 && idx < p.length ? p[idx] : null);
      }
    }
    colors.push(row);
  }
  return { w, h, colors };
}
