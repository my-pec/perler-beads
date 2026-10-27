/**
 * 反馈（/api/feedback 与 /api/admin/feedback）。
 *
 * 产品定位（2026-10-27 与用户确认）：
 *  · **游客也能提交**，不需要登录 —— 反馈的价值在于「用户愿意开口」，
 *    挡一道登录墙会把大部分问题拦在外面；
 *  · **只有管理员能看**，不是公开留言墙。所以不需要审核/举报/防辱骂，
 *    也避免游客留下的联系方式被爬；
 *  · 联系方式**选填**，填了才能回复，不填就是纯反馈。
 *
 * 与 auth 的关系：登录用户提交时关联 user_id（便于看「这个用户提过什么」），
 * 游客则存 NULL。注销账号后 user_id 会被置空但内容保留（见 0008 迁移注释）。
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

const CATEGORIES = new Set(['bug', 'feature', 'data', 'other']);

interface SubmitBody {
  content?: string;
  email?: string;
  category?: string;
  pageUrl?: string;
  /** 蜜罐字段：真实用户看不到也不会填，只有自动脚本会填满所有 input */
  website?: string;
}

/**
 * 提交反馈 —— 允许游客。
 *
 * 防滥用三件套（都是零成本的）：
 *  1. IP 限流：10 分钟 5 条，防止脚本刷爆 D1；
 *  2. 蜜罐字段：填了就假装成功但不入库，不给脚本任何反馈信号；
 *  3. 长度上下限 + 分类白名单，避免存进垃圾数据。
 */
feedbackRoutes.post('/', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as SubmitBody;

  // 蜜罐命中：返回和成功一样的形状，但不写库
  if (typeof body.website === 'string' && body.website.trim() !== '') {
    return c.json({ ok: true, id: newId('fb') }, 201);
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

  // 只回 id，不回内容 —— 这是私密反馈，没有「查看自己那条」的公开入口
  return c.json({ ok: true, id }, 201);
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

function toFeedback(row: FeedbackRow) {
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
  };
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

  const counts = await c.env.DB.prepare(
    `SELECT status, COUNT(*) AS n FROM feedback GROUP BY status`
  ).all<{ status: string; n: number }>();

  const byStatus: Record<string, number> = { new: 0, read: 0, replied: 0, closed: 0 };
  for (const row of counts.results || []) byStatus[row.status] = row.n;

  return c.json({
    feedback: (list.results || []).map(toFeedback),
    counts: byStatus,
    total: Object.values(byStatus).reduce((a, b) => a + b, 0),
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

  return c.json({ ok: true, feedback: row ? toFeedback(row) : null });
});

adminFeedbackRoutes.delete('/:id', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');
  const id = c.req.param('id');
  await c.env.DB.prepare(`DELETE FROM feedback WHERE id = ?1`).bind(id).run();
  return c.json({ ok: true });
});
