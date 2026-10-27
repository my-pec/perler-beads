/**
 * 反馈（/api/feedback 与 /api/admin/feedback）。
 *
 * 产品定位（2026-10-27 与用户确认）：
 *  · **游客也能提交**，不需要登录 —— 反馈的价值在于「用户愿意开口」，
 *    挡一道登录墙会把大部分问题拦在外面；
 *  · **只有管理员能看**，不是公开留言墙。所以不需要审核/举报/防辱骂，
 *    也避免游客留下的联系方式被爬；
 *  · 联系方式**选填**，填了才能回复，不填就是纯反馈；
 *  · 允许带**截图**（最多 3 张）—— 拼豆的问题大多长在画面上（色块发花、
 *    导出错位、按钮被挡），一句话描述不清，有图能省掉一半来回。
 *
 * 与 auth 的关系：登录用户提交时关联 user_id（便于看「这个用户提过什么」），
 * 游客则存 NULL。注销账号后 user_id 会被置空但内容保留（见 0008 迁移注释）。
 *
 * 截图存储：D1 BLOB（见 0009 迁移）。前端上传前已压缩，服务端仍做
 * 体积/格式/魔数三重校验 —— 客户端压缩逻辑可以被绕过，不能只信它。
 */
import { Hono } from 'hono';
import { optionalUserId, requireAdmin } from '../lib/guard';
import { checkRateLimit, clientIp, recordAttempt } from '../lib/ratelimit';
import { fail, isEmail, newId, now } from '../lib/util';
import { AppVars, Env } from '../types';

type Bindings = { Bindings: Env; Variables: AppVars };

export const feedbackRoutes = new Hono<Bindings>();

/** 内容长度限制：太短没信息量，太长说明不是反馈而是小作文 */
const MIN_CONTENT = 5;
const MAX_CONTENT = 2000;
const MAX_EMAIL = 200;

/** 截图约束：张数、单张解码后字节、全部合计字节 */
const MAX_IMAGES = 3;
const MAX_IMAGE_BYTES = 400 * 1024;
const MAX_IMAGES_TOTAL_BYTES = 900 * 1024;

const CATEGORIES = new Set(['bug', 'feature', 'data', 'other']);

/** 允许的图片类型 → 魔数校验函数 */
const IMAGE_TYPES: Record<string, (b: Uint8Array) => boolean> = {
  'image/webp': (b) =>
    b.length > 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && // RIFF
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50, // WEBP
  'image/png': (b) =>
    b.length > 8 &&
    b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/jpeg': (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
};

interface ImageInput {
  /** data URL 或裸 base64 都接受（前端发的是裸 base64） */
  data?: string;
  mime?: string;
  width?: number;
  height?: number;
}

interface SubmitBody {
  content?: string;
  email?: string;
  category?: string;
  pageUrl?: string;
  /** 蜜罐字段：真实用户看不到也不会填，只有自动脚本会填满所有 input */
  website?: string;
  images?: ImageInput[];
}

/** base64 → 字节；解不出来返回 null */
function decodeBase64(input: string): Uint8Array | null {
  const raw = input.includes(',') ? input.slice(input.indexOf(',') + 1) : input;
  const cleaned = raw.replace(/[\s\r\n]/g, '');
  if (!cleaned || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) return null;
  try {
    const bin = atob(cleaned);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/**
 * 校验并解析上传的截图。
 * 返回 either 错误信息（字符串）或解析好的图列表。
 */
function parseImages(
  raw: unknown
): { error: string } | { images: Array<{ mime: string; bytes: Uint8Array; width: number | null; height: number | null }> } {
  if (raw === undefined || raw === null) return { images: [] };
  if (!Array.isArray(raw)) return { error: '截图格式不正确' };
  if (raw.length > MAX_IMAGES) return { error: `最多只能带 ${MAX_IMAGES} 张截图` };

  const out: Array<{ mime: string; bytes: Uint8Array; width: number | null; height: number | null }> = [];
  let total = 0;

  for (const item of raw as ImageInput[]) {
    const data = typeof item?.data === 'string' ? item.data : '';
    if (!data) return { error: '截图数据为空' };

    const mime = (item?.mime || 'image/webp').toLowerCase();
    const check = IMAGE_TYPES[mime];
    if (!check) return { error: '只支持 webp / png / jpeg 截图' };

    const bytes = decodeBase64(data);
    if (!bytes) return { error: '截图数据解析失败，请重新选图' };
    if (bytes.length === 0) return { error: '截图数据为空' };
    if (bytes.length > MAX_IMAGE_BYTES) {
      return { error: `单张截图不能超过 ${Math.round(MAX_IMAGE_BYTES / 1024)}KB` };
    }
    // 魔数校验：防止把任意文件塞进 image/* 里
    if (!check(bytes)) return { error: '截图内容与格式不符（文件可能已损坏）' };

    total += bytes.length;
    if (total > MAX_IMAGES_TOTAL_BYTES) {
      return { error: `截图合计不能超过 ${Math.round(MAX_IMAGES_TOTAL_BYTES / 1024)}KB` };
    }

    const width = Number.isFinite(item?.width) ? Math.max(0, Math.round(item.width as number)) : null;
    const height = Number.isFinite(item?.height) ? Math.max(0, Math.round(item.height as number)) : null;
    out.push({ mime, bytes, width, height });
  }

  return { images: out };
}

/**
 * 提交反馈 —— 允许游客。
 *
 * 防滥用三件套（都是零成本的）：
 *  1. IP 限流：10 分钟 5 条，防止脚本刷爆 D1（带截图也只算 1 条）；
 *  2. 蜜罐字段：填了就假装成功但不入库，不给脚本任何反馈信号；
 *  3. 长度上下限 + 分类白名单 + 截图体积/魔数校验。
 */
feedbackRoutes.post('/', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as SubmitBody;

  // 蜜罐命中：返回和成功一样的形状，但不写库
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return c.json({ ok: true, id: newId('fb'), images: 0 }, 201);
  }

  const content = (body.content || '').trim();
  const email = (body.email || '').trim().toLowerCase();
  const category = CATEGORIES.has(body.category || '') ? (body.category as string) : 'other';

  if (content.length < MIN_CONTENT) {
    return fail(c, 400, 'content_too_short', `反馈内容至少 ${MIN_CONTENT} 个字`);
  }
  if (content.length > MAX_CONTENT) {
    return fail(c, 400, 'content_too_long', `反馈内容最多 ${MAX_CONTENT} 个字`);
  }
  if (email && (!isEmail(email) || email.length > MAX_EMAIL)) {
    return fail(c, 400, 'invalid_email', '邮箱格式不正确（也可以留空）');
  }

  const parsed = parseImages(body.images);
  if ('error' in parsed) {
    return fail(c, 400, 'invalid_images', parsed.error);
  }
  const images = parsed.images;

  // 限流：复用 auth_attempts 表，kind='feedback' 与登录注册互不影响
  const ids = { ip: clientIp(c) };
  const verdict = await checkRateLimit(c.env.DB, ids, 'feedback');
  if (verdict.blocked) {
    c.header('Retry-After', String(verdict.retryAfter));
    const minutes = Math.max(1, Math.ceil(verdict.retryAfter / 60));
    return fail(c, 429, 'too_many_requests', `提交太频繁，请 ${minutes} 分钟后再试`);
  }
  await recordAttempt(c.env.DB, ids, 'feedback');

  const userId = await optionalUserId(c);
  const id = newId('fb');
  const ts = now();

  await c.env.DB.prepare(
    `INSERT INTO feedback (id, user_id, email, category, content, page_url, user_agent, status, created_at, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'new', ?8, ?9)`
  )
    .bind(
      id,
      userId,
      email || null,
      category,
      content,
      (body.pageUrl || '').slice(0, 500) || null,
      (c.req.header('User-Agent') || '').slice(0, 300) || null,
      ts,
      ts
    )
    .run();

  // 截图单独入库：一条反馈多张图，放一行会撑破 D1 的单行上限
  if (images.length > 0) {
    const stmt = c.env.DB.prepare(
      `INSERT INTO feedback_images (id, feedback_id, mime, byte_size, width, height, bytes, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`
    );
    await c.env.DB.batch(
      images.map((img) =>
        stmt.bind(
          newId('fbi'),
          id,
          img.mime,
          img.bytes.length,
          img.width,
          img.height,
          img.bytes.buffer,
          ts
        )
      )
    );
  }

  // 只回 id，不回内容 —— 这是私密反馈，没有「查看自己那条」的公开入口
  return c.json({ ok: true, id, images: images.length }, 201);
});

// ---------------- 管理端 ----------------

export const adminFeedbackRoutes = new Hono<Bindings>();

interface FeedbackRow {
  id: string;
  user_id: string | null;
  email: string | null;
  category: string;
  content: string;
  page_url: string | null;
  user_agent: string | null;
  status: string;
  reply: string | null;
  replied_at: number | null;
  created_at: number;
  updated_at: number;
  user_email: string | null;
}

/** 截图元数据（不含二进制 —— 列表页不该把几百 KB 的图全拉下来） */
interface ImageMeta {
  id: string;
  feedbackId: string;
  mime: string;
  byteSize: number;
  width: number | null;
  height: number | null;
}

interface ImageRow {
  id: string;
  feedback_id: string;
  mime: string;
  byte_size: number;
  width: number | null;
  height: number | null;
}

function toFeedback(row: FeedbackRow, images: ImageMeta[]) {
  return {
    id: row.id,
    userId: row.user_id,
    // 优先给账号邮箱（更可信），没有就用用户手填的联系邮箱
    email: row.email || row.user_email || null,
    category: row.category,
    content: row.content,
    pageUrl: row.page_url,
    userAgent: row.user_agent,
    status: row.status,
    reply: row.reply,
    repliedAt: row.replied_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    /** 是否登录用户提交的 */
    fromRegistered: !!row.user_id,
    /** 截图元数据；查看原图走 GET /api/admin/feedback/:id/images/:imageId */
    images,
  };
}

/** 批量取一批反馈的截图元数据，按 feedback_id 分组 */
async function loadImageMeta(db: D1Database, feedbackIds: string[]): Promise<Map<string, ImageMeta[]>> {
  const grouped = new Map<string, ImageMeta[]>();
  if (feedbackIds.length === 0) return grouped;

  const placeholders = feedbackIds.map((_, i) => `?${i + 1}`).join(',');
  const res = await db
    .prepare(
      `SELECT id, feedback_id, mime, byte_size, width, height
       FROM feedback_images WHERE feedback_id IN (${placeholders})
       ORDER BY created_at ASC`
    )
    .bind(...feedbackIds)
    .all<ImageRow>();

  for (const r of res.results || []) {
    const list = grouped.get(r.feedback_id) || [];
    list.push({
      id: r.id,
      feedbackId: r.feedback_id,
      mime: r.mime,
      byteSize: r.byte_size,
      width: r.width,
      height: r.height,
    });
    grouped.set(r.feedback_id, list);
  }
  return grouped;
}

adminFeedbackRoutes.get('/', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const status = c.req.query('status') || '';
  const limitRaw = parseInt(c.req.query('limit') || '50', 10);
  const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(limitRaw, 1), 200) : 50;
  const offsetRaw = parseInt(c.req.query('offset') || '0', 10);
  const offset = Number.isFinite(offsetRaw) && offsetRaw > 0 ? offsetRaw : 0;

  const where = status ? `WHERE f.status = ?1` : '';
  const bindings: unknown[] = status ? [status] : [];

  const list = await c.env.DB.prepare(
    `SELECT f.*, u.email AS user_email
     FROM feedback f
     LEFT JOIN users u ON u.id = f.user_id
     ${where}
     ORDER BY f.created_at DESC
     LIMIT ${limit} OFFSET ${offset}`
  )
    .bind(...bindings)
    .all<FeedbackRow>();

  const rows = list.results || [];
  const imageMap = await loadImageMeta(
    c.env.DB,
    rows.map((r) => r.id)
  );

  const counts = await c.env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM feedback GROUP BY status`
  ).all<{ status: string; n: number }>();

  const byStatus: Record<string, number> = { new: 0, read: 0, replied: 0, closed: 0 };
  for (const row of counts.results || []) byStatus[row.status] = row.n;

  return c.json({
    feedback: rows.map((r) => toFeedback(r, imageMap.get(r.id) || [])),
    counts: byStatus,
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
  });
});

/**
 * 取截图原图。
 *
 * 用 Authorization 头鉴权，所以**不能**直接塞进 <img src> ——
 * 后台是先 fetch 成 blob 再 createObjectURL（见 admin/page.tsx）。
 */
adminFeedbackRoutes.get('/:id/images/:imageId', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const id = c.req.param('id');
  const imageId = c.req.param('imageId');

  const row = await c.env.DB.prepare(
    `SELECT mime, bytes FROM feedback_images WHERE id = ?1 AND feedback_id = ?2`
  )
    .bind(imageId, id)
    .first<{ mime: string; bytes: ArrayBuffer | number[] }>();

  if (!row) return fail(c, 404, 'not_found', '截图不存在');

  // D1 的 BLOB 通常回 ArrayBuffer，个别运行时会回数字数组，两种都兼容
  const bytes = row.bytes instanceof ArrayBuffer ? row.bytes : new Uint8Array(row.bytes as number[]);

  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime || 'application/octet-stream',
      // 私密内容：只允许浏览器私有缓存，不许中间层缓存
      'Cache-Control': 'private, max-age=600',
      'Content-Disposition': 'inline',
    },
  });
});

interface UpdateBody {
  status?: string;
  reply?: string;
}

const ADMIN_STATUSES = new Set(['new', 'read', 'replied', 'closed']);

adminFeedbackRoutes.patch('/:id', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const id = c.req.param('id');
  const body = (await c.req.json().catch(() => ({}))) as UpdateBody;

  const existing = await c.env.DB.prepare(`SELECT id FROM feedback WHERE id = ?1`).bind(id).first();
  if (!existing) return fail(c, 404, 'not_found', '反馈不存在');

  const sets: string[] = [];
  const values: unknown[] = [];
  let idx = 1;

  if (body.status !== undefined) {
    if (!ADMIN_STATUSES.has(body.status)) {
      return fail(c, 400, 'invalid_status', '状态只能是 new / read / replied / closed');
    }
    sets.push(`status = ?${idx++}`);
    values.push(body.status);
  }

  if (body.reply !== undefined) {
    const reply = body.reply.trim();
    if (reply.length > MAX_CONTENT) {
      return fail(c, 400, 'reply_too_long', `回复最多 ${MAX_CONTENT} 个字`);
    }
    sets.push(`reply = ?${idx++}`);
    values.push(reply || null);
    sets.push(`replied_at = ?${idx++}`);
    values.push(reply ? now() : null);
    // 写了回复但没显式指定状态时，自动推进到 replied
    if (body.status === undefined && reply) {
      sets.push(`status = ?${idx++}`);
      values.push('replied');
    }
  }

  if (sets.length === 0) return fail(c, 400, 'nothing_to_update', '没有要更新的字段');

  sets.push(`updated_at = ?${idx++}`);
  values.push(now());
  values.push(id);

  await c.env.DB.prepare(`UPDATE feedback SET ${sets.join(', ')} WHERE id = ?${idx}`)
    .bind(...values)
    .run();

  const row = await c.env.DB.prepare(
    `SELECT f.*, u.email AS user_email FROM feedback f LEFT JOIN users u ON u.id = f.user_id WHERE f.id = ?1`
  )
    .bind(id)
    .first<FeedbackRow>();

  const imageMap = await loadImageMeta(c.env.DB, [id]);

  return c.json({ ok: true, feedback: row ? toFeedback(row, imageMap.get(id) || []) : null });
});

adminFeedbackRoutes.delete('/:id', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');
  const id = c.req.param('id');
  // 显式删图，不依赖 ON DELETE CASCADE（D1 的 foreign_keys pragma 依运行时而定）
  await c.env.DB.batch([
    c.env.DB.prepare(`DELETE FROM feedback_images WHERE feedback_id = ?1`).bind(id),
    c.env.DB.prepare(`DELETE FROM feedback WHERE id = ?1`).bind(id),
  ]);
  return c.json({ ok: true });
});
