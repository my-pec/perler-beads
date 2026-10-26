/**
 * 社区画廊 + 分享码。
 *
 * 设计原则：
 *  - 画廊列表只返回 preview（小图），不返回整张网格；点「导入」时再按分享码取完整数据。
 *  - 公开画廊不需要登录；「私密」页签只列自己的私密分享，必须登录。
 *  - 分享码本身不区分公开/私密——私密作品不会出现在列表，但拿到码的人仍可导入。
 */
import { Hono, type Context } from 'hono';
import { verifyJwt } from '../lib/auth';
import { deriveSharePassword, parseShareInput, SHARE_CODE_RE } from '../lib/shareCode';
import { fail } from '../lib/util';
import { AppVars, Env } from '../types';

type Bindings = { Bindings: Env; Variables: AppVars };

interface GalleryRow {
  id: string;
  name: string;
  grid_size: string | null;
  palette: string | null;
  preview: string | null;
  share_code: string | null;
  is_public: number;
  published_at: number | null;
  created_at: number;
  updated_at: number;
  /** 作者留下的联系方式，只有详情接口会查这一列 */
  contact?: string | null;
}

interface SharedRow extends GalleryRow {
  kind: string;
  data: string | null;
  user_id: string;
  is_hidden: number;
  share_locked: number;
}

const SHARE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const SHARE_RE = SHARE_CODE_RE;

/** 可选登录：带了合法 token 就返回 userId，否则返回 null（不报错） */
async function optionalUserId(c: Context<Bindings>): Promise<string | null> {
  const header = c.req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const secret = c.env.JWT_SECRET;
  if (!secret) return null;
  const payload = await verifyJwt(header.slice(7), secret);
  return payload?.sub ?? null;
}

function parsePreview(raw: string | null): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function colorCountOf(preview: unknown): number {
  if (!preview || typeof preview !== 'object') return 0;
  const p = (preview as { p?: unknown }).p;
  return Array.isArray(p) ? p.length : 0;
}

function toCard(row: GalleryRow) {
  const preview = parsePreview(row.preview);
  return {
    id: row.id,
    name: row.name,
    gridSize: row.grid_size,
    palette: row.palette,
    preview,
    colorCount: colorCountOf(preview),
    shareCode: row.share_code,
    isPublic: row.is_public === 1,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const galleryRoutes = new Hono<Bindings>();

galleryRoutes.get('/', async (c) => {
  const filter = (c.req.query('filter') || 'all').toLowerCase();
  if (!['all', 'public', 'private'].includes(filter)) {
    return fail(c, 400, 'invalid_filter', 'filter 只能是 all / public / private');
  }

  const limitRaw = Number(c.req.query('limit') || 24);
  const limit = Math.min(60, Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 24));
  const cursorRaw = Number(c.req.query('cursor') || '');
  const cursor = Number.isFinite(cursorRaw) && cursorRaw > 0 ? cursorRaw : 9_000_000_000_000_000;

  const userId = await optionalUserId(c);
  if (filter === 'private' && !userId) {
    return fail(c, 401, 'unauthorized', '登录后才能查看自己的私密分享');
  }

  let rows: D1Result<GalleryRow>;
  if (filter === 'private') {
    rows = await c.env.DB.prepare(
      `SELECT id, name, grid_size, palette, preview, share_code, is_public, published_at, created_at, updated_at
       FROM projects
       WHERE user_id = ?1 AND is_public = 0 AND share_code IS NOT NULL
         AND published_at IS NOT NULL AND published_at < ?2
       ORDER BY published_at DESC
       LIMIT ?3`
    )
      .bind(userId, cursor, limit + 1)
      .all<GalleryRow>();
  } else {
    rows = await c.env.DB.prepare(
      `SELECT id, name, grid_size, palette, preview, share_code, is_public, published_at, created_at, updated_at
       FROM projects
       WHERE is_public = 1 AND is_hidden = 0 AND published_at IS NOT NULL AND published_at < ?1
       ORDER BY published_at DESC
       LIMIT ?2`
    )
      .bind(cursor, limit + 1)
      .all<GalleryRow>();
  }

  const all = rows.results || [];
  const hasMore = all.length > limit;
  const items = all.slice(0, limit).map(toCard);
  const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].publishedAt : null;

  return c.json({ items, hasMore, nextCursor, filter });
});

/**
 * 作品详情：画廊卡片点进来看的那一页。
 * 只公开「已发布且未被隐藏」的作品，私密作品不通过这个接口暴露。
 */
galleryRoutes.get('/:id', async (c) => {
  const id = (c.req.param('id') || '').trim();
  if (!id) return fail(c, 400, 'invalid_id', '缺少作品 id');

  const row = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.grid_size, p.palette, p.preview, p.share_code, p.is_public, p.published_at, p.created_at, p.updated_at,
            p.contact, u.display_name AS author
     FROM projects p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE p.id = ?1 AND p.is_public = 1 AND p.is_hidden = 0`
  )
    .bind(id)
    .first<GalleryRow & { author: string | null }>();

  if (!row) return fail(c, 404, 'work_not_found', '作品不存在或已下架');

  return c.json({
    work: {
      ...toCard(row),
      author: row.author || null,
      // 只有公开作品会走到这里；联系方式为空就是 null
      contact: row.contact ?? null,
    },
  });
});

export const shareRoutes = new Hono<Bindings>();
shareRoutes.get('/:code', async (c) => {
  // 允许「基础码」与「基础码-口令段」两种形式
  const { code, password } = parseShareInput(c.req.param('code') || '');
  if (!SHARE_RE.test(code)) {
    return fail(c, 400, 'invalid_share_code', '分享码应为 8 位字母或数字');
  }

  const row = await c.env.DB.prepare(
    `SELECT id, user_id, name, kind, grid_size, palette, data, preview, share_code, is_public, is_hidden, share_locked, published_at, created_at, updated_at
     FROM projects WHERE share_code = ?1`
  )
    .bind(code)
    .first<SharedRow>();

  if (!row || !row.data) return fail(c, 404, 'share_not_found', '分享码不存在或已失效');

  const requesterId = await optionalUserId(c);

  // 被管理后台隐藏的作品：作者本人仍可取回，其他人拿码也取不到
  if (row.is_hidden === 1 && requesterId !== row.user_id) {
    return fail(c, 404, 'share_not_found', '分享码不存在或已失效');
  }

  // 私密作品的口令校验：口令段由服务端密钥派生，不落库
  if (row.share_locked === 1 && requesterId !== row.user_id) {
    if (!password) {
      return fail(c, 403, 'password_required', '此作品为私密作品，需要密码才能导入');
    }
    const expected = c.env.JWT_SECRET
      ? await deriveSharePassword(row.share_code ?? code, c.env.JWT_SECRET)
      : '';
    if (!expected || password !== expected) {
      return fail(c, 403, 'bad_password', '密码错误，请向作者确认');
    }
  }

  let data: unknown = null;
  try {
    data = JSON.parse(row.data);
  } catch {
    return fail(c, 500, 'invalid_project_data', '这份图纸的数据损坏了');
  }

  return c.json({
    project: {
      ...toCard(row),
      kind: row.kind,
      data,
    },
  });
});
