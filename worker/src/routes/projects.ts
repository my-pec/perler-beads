/**
 * 云端项目：用户登录后可把生成的图纸存到云端，多设备同步。
 * 数据存在 D1（元数据 + 网格 JSON），缩略图预留 R2 key（R2 未启用前先存 null）。
 */
import { Hono } from 'hono';
import { requireAuth } from '../lib/guard';
import { getUserPlan, planLimits } from '../lib/user';
import { deriveSharePassword, joinShareCode } from '../lib/shareCode';
import { fail, newId, now } from '../lib/util';
import { AppVars, Env } from '../types';

export const projectRoutes = new Hono<{ Bindings: Env; Variables: AppVars }>();

/** 单个项目的网格 JSON 上限（UTF-8 字节） */
const MAX_DATA_BYTES = 512 * 1024;
/** 整个请求体上限，读进内存前先挡一次 */
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const MAX_NAME_CHARS = 100;
const MAX_SHORT_FIELD = 40;
const MAX_THUMB_KEY = 512;
/** 单边上限，只防离谱输入；真正的额度按颗数算 */
const MAX_GRID_SIDE = 512;

function byteLength(s: string): number {
  return new TextEncoder().encode(s).length;
}

interface ProjectRow {
  id: string;
  user_id: string;
  name: string;
  kind: string;
  grid_size: string | null;
  palette: string | null;
  data: string | null;
  preview: string | null;
  thumbnail_key: string | null;
  is_public?: number;
  share_code?: string | null;
  published_at?: number | null;
  created_at: number;
  updated_at: number;
  /** 分享时留下的联系方式，只有详情查询会用 SELECT * 带出来 */
  contact?: string | null;
}

/** 去掉 0/O/1/I 等易混字符，方便口头/截图分享 */
const SHARE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateShareCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => SHARE_ALPHABET[b % SHARE_ALPHABET.length]).join('');
}

/** 完整分享码（基础码 + 口令段）由共享工具生成，私密口令的派生规则集中在一处 */
async function buildFullShareCode(code: string, locked: boolean, secret?: string): Promise<string> {
  if (!locked) return code;
  if (!secret) return code;
  const password = await deriveSharePassword(code, secret);
  return joinShareCode(code, password);
}

/**
 * 缩略图 payload 的硬约束，必须和前端 `src/lib/preview.ts` 的常量保持一致。
 * 改格式时两边一起改，并把 `v` 升上去。
 */
const PREVIEW_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ_-';
const PREVIEW_MAX_SIDE = 64;
const PREVIEW_MAX_COLORS = 64;
const MAX_PREVIEW_BYTES = 8 * 1024;

interface PreviewPayload {
  v: 1;
  w: number;
  h: number;
  p: string[];
  c: string;
}

type PreviewCheck =
  | { ok: true; json: string; payload: PreviewPayload }
  | { ok: false; message: string };

/**
 * 校验并规范化缩略图。
 * 这是用户输入，必须自己验一遍：宽度、字符集、索引越界、总大小。
 */
function checkPreview(input: unknown): PreviewCheck {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, message: 'preview 必须是对象' };
  }
  const o = input as Record<string, unknown>;
  if (o.v !== 1) return { ok: false, message: 'preview.v 必须为 1' };

  const w = Number(o.w);
  const h = Number(o.h);
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > PREVIEW_MAX_SIDE || h > PREVIEW_MAX_SIDE) {
    return { ok: false, message: `preview 宽高必须是 1–${PREVIEW_MAX_SIDE} 的整数` };
  }

  if (!Array.isArray(o.p) || o.p.length > PREVIEW_MAX_COLORS) {
    return { ok: false, message: `preview.p 最多 ${PREVIEW_MAX_COLORS} 个颜色` };
  }
  const palette: string[] = [];
  for (const item of o.p) {
    if (typeof item !== 'string' || !/^#[0-9a-f]{6}$/i.test(item)) {
      return { ok: false, message: 'preview.p 的每一项必须是 #rrggbb' };
    }
    palette.push(item.toLowerCase());
  }

  if (typeof o.c !== 'string' || o.c.length !== w * h) {
    return { ok: false, message: 'preview.c 的长度必须等于宽×高' };
  }
  for (const ch of o.c) {
    if (ch === '.') continue;
    const idx = PREVIEW_ALPHABET.indexOf(ch);
    if (idx < 0) return { ok: false, message: 'preview.c 含非法字符' };
    if (idx >= palette.length) return { ok: false, message: 'preview.c 引用了不存在的颜色' };
  }

  const payload: PreviewPayload = { v: 1, w, h, p: palette, c: o.c };
  const json = JSON.stringify(payload);
  if (new TextEncoder().encode(json).length > MAX_PREVIEW_BYTES) {
    return { ok: false, message: 'preview 超过 8KB' };
  }
  return { ok: true, json, payload };
}

/**
 * 统一对外字段风格：数据库是 snake_case，接口一律 camelCase，
 * 前端只要看这一份文档就行，不用两套心智模型。
 */
function toProjectDto(row: ProjectRow, withData = false) {
  let data: unknown = null;
  if (withData && row.data) {
    try {
      data = JSON.parse(row.data);
    } catch {
      data = null;
    }
  }
  let preview: unknown = null;
  if (row.preview) {
    try {
      preview = JSON.parse(row.preview);
    } catch {
      preview = null;
    }
  }
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    gridSize: row.grid_size,
    palette: row.palette,
    thumbnailKey: row.thumbnail_key,
    preview,
    isPublic: row.is_public === 1,
    shareCode: row.share_code ?? null,
    publishedAt: row.published_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    contact: row.contact ?? null,
    ...(withData ? { data } : {}),
  };
}

projectRoutes.use('*', requireAuth);

projectRoutes.get('/', async (c) => {
  const limit = Math.min(Number(c.req.query('limit') || 50), 200);
  const rows = await c.env.DB.prepare(
    `SELECT id, name, kind, grid_size, palette, preview, thumbnail_key, is_public, share_code, published_at, created_at, updated_at
     FROM projects WHERE user_id = ?1 ORDER BY updated_at DESC LIMIT ?2`
  )
    .bind(c.get('userId'), limit)
    .all<ProjectRow>();
  const plan = await getUserPlan(c.env.DB, c.get('userId'));
  return c.json({ projects: (rows.results || []).map((r) => toProjectDto(r)), plan, limits: planLimits(plan) });
});

projectRoutes.get('/:id', async (c) => {
  const row = await c.env.DB.prepare(`SELECT * FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(c.req.param('id'), c.get('userId'))
    .first<ProjectRow>();
  if (!row) return fail(c, 404, 'project_not_found');
  return c.json({ project: toProjectDto(row, true) });
});

interface CreateProjectBody {
  name?: string;
  kind?: string;
  gridSize?: string;
  palette?: string;
  data?: unknown;
  preview?: unknown;
  thumbnailKey?: string;
}

projectRoutes.post('/', async (c) => {
  const userId = c.get('userId');

  // 先看 Content-Length；几十 MB 的 body 不能等整个读进内存再判断
  const declared = Number(c.req.header('content-length') || 0);
  if (declared > MAX_BODY_BYTES) return fail(c, 413, 'payload_too_large', '请求体超过 2MB');

  const plan = await getUserPlan(c.env.DB, userId);
  const limits = planLimits(plan);

  const body = (await c.req.json().catch(() => ({}))) as CreateProjectBody;

  const name = (body.name || '').trim() || '未命名图纸';
  if (name.length > MAX_NAME_CHARS) return fail(c, 400, 'name_too_long', `项目名最长 ${MAX_NAME_CHARS} 字`);
  const kind = (body.kind || 'bead-grid').trim();
  if (kind.length > MAX_SHORT_FIELD) return fail(c, 400, 'invalid_kind', 'kind 过长');
  const palette = body.palette?.trim() || null;
  if (palette && palette.length > MAX_SHORT_FIELD) return fail(c, 400, 'invalid_palette', 'palette 过长');
  const thumbnailKey = body.thumbnailKey?.trim() || null;
  if (thumbnailKey && thumbnailKey.length > MAX_THUMB_KEY) return fail(c, 400, 'invalid_thumbnail_key', 'thumbnailKey 过长');

  // 只接受「正整数x正整数」；原来用 parseInt，"-5x10" 会被当成合法值存进去
  const gridSize = (body.gridSize || '').trim();
  const m = /^(\d{1,4})x(\d{1,4})$/.exec(gridSize);
  if (!m) return fail(c, 400, 'invalid_grid_size', 'gridSize 格式应为 "宽x高"，例如 58x58');
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (w < 1 || h < 1) return fail(c, 400, 'invalid_grid_size', '宽高必须 ≥ 1');
  if (w > MAX_GRID_SIDE || h > MAX_GRID_SIDE) {
    return fail(c, 400, 'invalid_grid_size', `单边最大 ${MAX_GRID_SIDE}`);
  }
  // 按颗数而不是单边长度卡额度：App 的「横轴切割数量」只控制宽，高度随图片比例走
  if (w * h > limits.maxBeads) {
    return fail(
      c,
      403,
      'grid_too_large',
      `当前套餐单张最多 ${limits.maxBeads} 颗（这张 ${w}×${h} = ${w * h} 颗），升级后解锁更大图纸`
    );
  }

  let dataJson: string | null = null;
  if (body.data !== undefined) {
    dataJson = JSON.stringify(body.data);
    // 按 UTF-8 字节算：一个汉字 3 字节，用 string.length 会漏掉三分之二的体积
    const bytes = byteLength(dataJson);
    if (bytes > MAX_DATA_BYTES) {
      return fail(c, 413, 'payload_too_large', `单个项目数据 ${(bytes / 1024).toFixed(0)}KB，超过 512KB 上限`);
    }
  }

  let previewJson: string | null = null;
  let previewPayload: PreviewPayload | null = null;
  if (body.preview !== undefined && body.preview !== null) {
    const checked = checkPreview(body.preview);
    if (!checked.ok) return fail(c, 400, 'invalid_preview', checked.message);
    previewJson = checked.json;
    previewPayload = checked.payload;
  }

  const id = newId('prj');
  const ts = now();
  // 配额判断和插入合成一条 SQL：并发请求各自 count 都会通过，必须让数据库原子地判断
  const ins = await c.env.DB.prepare(
    `INSERT INTO projects (id, user_id, name, kind, grid_size, palette, data, preview, thumbnail_key, created_at, updated_at)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
     WHERE (SELECT COUNT(*) FROM projects WHERE user_id = ?2) < ?12`
  )
    .bind(id, userId, name, kind, gridSize, palette, dataJson, previewJson, thumbnailKey, ts, ts, limits.maxProjects)
    .run();

  if (!ins.meta?.changes) {
    return fail(c, 403, 'quota_exceeded', `当前套餐最多保存 ${limits.maxProjects} 个项目，升级后解锁更多`);
  }

  return c.json(
    { project: { id, name, gridSize, palette, preview: previewPayload, createdAt: ts, updatedAt: ts } },
    201
  );
});

interface UpdateProjectBody {
  name?: string;
  data?: unknown;
  preview?: unknown;
  thumbnailKey?: string;
}

projectRoutes.patch('/:id', async (c) => {
  const id = c.req.param('id');
  const userId = c.get('userId');
  const existing = await c.env.DB.prepare(`SELECT id, name, data FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(id, userId)
    .first<{ id: string; name: string; data: string | null }>();
  if (!existing) return fail(c, 404, 'project_not_found');

  const declared = Number(c.req.header('content-length') || 0);
  if (declared > MAX_BODY_BYTES) return fail(c, 413, 'payload_too_large', '请求体超过 2MB');

  const body = (await c.req.json().catch(() => ({}))) as UpdateProjectBody;

  // 只更新请求里带了的字段，拼动态 SET
  const sets: string[] = [];
  const binds: unknown[] = [];

  if (body.name !== undefined) {
    const name = (body.name || '').trim() || '未命名图纸';
    if (name.length > MAX_NAME_CHARS) return fail(c, 400, 'name_too_long', `项目名最长 ${MAX_NAME_CHARS} 字`);
    sets.push('name = ?');
    binds.push(name);
  }

  if (body.data !== undefined) {
    const dataJson = JSON.stringify(body.data);
    const bytes = byteLength(dataJson);
    if (bytes > MAX_DATA_BYTES) {
      return fail(c, 413, 'payload_too_large', `单个项目数据 ${(bytes / 1024).toFixed(0)}KB，超过 512KB 上限`);
    }
    sets.push('data = ?');
    binds.push(dataJson);
  }

  if (body.preview !== undefined) {
    if (body.preview === null) {
      sets.push('preview = ?');
      binds.push(null);
    } else {
      const checked = checkPreview(body.preview);
      if (!checked.ok) return fail(c, 400, 'invalid_preview', checked.message);
      sets.push('preview = ?');
      binds.push(checked.json);
    }
  }

  if (body.thumbnailKey !== undefined) {
    sets.push('thumbnail_key = ?');
    binds.push(body.thumbnailKey || null);
  }

  if (sets.length === 0) return c.json({ ok: true, id });

  sets.push('updated_at = ?');
  binds.push(now());
  binds.push(id, userId);

  await c.env.DB.prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`)
    .bind(...binds)
    .run();

  return c.json({ ok: true, id });
});

interface ShareProjectBody {
  isPublic?: boolean;
  /** 私密作品是否要求口令（只有带口令段的完整码能导入） */
  lock?: boolean;
  /** 可选的联系方式（微信 / QQ / 邮箱）。只在公开作品详情页展示，列表不返回 */
  contact?: string | null;
}

/** 联系方式最多 64 字符，去掉控制字符与首尾空白 */
const CONTACT_MAX = 64;
function normalizeContact(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const cleaned = input.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return null;
  return cleaned.slice(0, CONTACT_MAX);
}

/**
 * 发布/更新分享。重复调用是幂等的：
 * 第一次生成 share_code，之后只切换公开/私密，不换码。
 */
projectRoutes.post('/:id/share', async (c) => {
  const id = c.req.param('id');
  const userId = c.get('userId');

  const row = await c.env.DB.prepare(
    `SELECT id, share_code, data FROM projects WHERE id = ?1 AND user_id = ?2`
  )
    .bind(id, userId)
    .first<{ id: string; share_code: string | null; data: string | null }>();
  if (!row) return fail(c, 404, 'project_not_found');
  if (!row.data) return fail(c, 400, 'project_empty', '这份图纸还没有网格数据，不能分享');

  const body = (await c.req.json().catch(() => ({}))) as ShareProjectBody;
  const isPublic = body.isPublic === true;
  // 公开作品不需要口令；私密作品按请求决定是否加口令
  const locked = !isPublic && body.lock === true;

  let code = row.share_code;
  if (!code) {
    for (let i = 0; i < 8 && !code; i++) {
      const candidate = generateShareCode();
      const exists = await c.env.DB.prepare(`SELECT 1 AS x FROM projects WHERE share_code = ?1`)
        .bind(candidate)
        .first<{ x: number }>();
      if (!exists) code = candidate;
    }
    if (!code) return fail(c, 500, 'share_code_failed', '分享码生成失败，请重试');
  }

  const ts = now();
  // 没传 contact 就不动库里的值（改公开/私密时不该把已填的联系方式冲掉）；
  // 显式传 null 或空串才是「清空」。
  const hasContactField = Object.prototype.hasOwnProperty.call(body, 'contact');
  const contact = hasContactField ? normalizeContact(body.contact) : undefined;

  if (hasContactField) {
    await c.env.DB.prepare(
      `UPDATE projects SET share_code = ?1, is_public = ?2, published_at = ?3, share_locked = ?4, contact = ?5
       WHERE id = ?6 AND user_id = ?7`
    )
      .bind(code, isPublic ? 1 : 0, ts, locked ? 1 : 0, contact ?? null, id, userId)
      .run();
  } else {
    await c.env.DB.prepare(
      `UPDATE projects SET share_code = ?1, is_public = ?2, published_at = ?3, share_locked = ?4
       WHERE id = ?5 AND user_id = ?6`
    )
      .bind(code, isPublic ? 1 : 0, ts, locked ? 1 : 0, id, userId)
      .run();
  }

  // 公开作品才对外给联系方式；私密作品即使填了也不回传，避免误展示
  const stored = await c.env.DB.prepare(`SELECT contact FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(id, userId)
    .first<{ contact: string | null }>();

  const fullShareCode = await buildFullShareCode(code, locked, c.env.JWT_SECRET);
  return c.json({
    shareCode: code,
    fullShareCode,
    isPublic,
    publishedAt: ts,
    passwordRequired: locked,
    contact: isPublic ? stored?.contact ?? null : null,
  });
});

/** 取消发布：保留分享码，但不再出现在公开画廊 */
projectRoutes.delete('/:id/share', async (c) => {
  const id = c.req.param('id');
  const userId = c.get('userId');
  const r = await c.env.DB.prepare(
    `UPDATE projects SET is_public = 0, published_at = NULL WHERE id = ?1 AND user_id = ?2`
  )
    .bind(id, userId)
    .run();
  if (!r.meta?.changes) return fail(c, 404, 'project_not_found');
  return c.json({ ok: true });
});

projectRoutes.delete('/:id', async (c) => {
  const r = await c.env.DB.prepare(`DELETE FROM projects WHERE id = ?1 AND user_id = ?2`)
    .bind(c.req.param('id'), c.get('userId'))
    .run();
  if (!r.meta?.changes) return fail(c, 404, 'project_not_found');
  return c.json({ ok: true });
});
