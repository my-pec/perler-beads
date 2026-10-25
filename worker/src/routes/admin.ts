/**
 * 管理后台接口（/api/admin/*）。
 *
 * 与普通账号体系的区别：
 *  - 只有一份共享密码（Worker 密钥 ADMIN_PASSWORD），不对外注册；
 *  - 登录后签发一个带 scope='admin' 的 JWT（复用 JWT_SECRET 签名，前端存 localStorage）；
 *  - 后台只做「站点运营」：看统计、治理社区画廊里的作品。
 *
 * 安全要点：
 *  - 密码用恒定时间比较，避免响应时间差泄露；
 *  - 没配 ADMIN_PASSWORD 时接口直接 503，而不是放行；
 *  - 所有管理动作都要过 requireAdmin。
 */
import { Hono, type Context } from 'hono';
import { signJwt, verifyJwt } from '../lib/auth';
import { fail } from '../lib/util';
import { AppVars, Env } from '../types';

type Bindings = { Bindings: Env; Variables: AppVars };

/** 管理端会话有效期：7 天 */
const ADMIN_TOKEN_TTL = 7 * 24 * 3600;

/** 恒定时间字符串比较（长度不同也走完整循环） */
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ba = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ba.length, bb.length);
  let diff = ba.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ba[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

async function requireAdmin(c: Context<Bindings>): Promise<boolean> {
  const header = c.req.header('Authorization') || '';
  if (!header.startsWith('Bearer ')) return false;
  const secret = c.env.JWT_SECRET;
  if (!secret) return false;
  const payload = await verifyJwt(header.slice(7), secret);
  return !!payload && payload.scope === 'admin';
}

interface AdminProjectRow {
  id: string;
  name: string;
  kind: string;
  grid_size: string | null;
  palette: string | null;
  share_code: string | null;
  is_public: number;
  is_hidden: number;
  published_at: number | null;
  created_at: number;
  updated_at: number;
  owner_email: string | null;
  bead_count: number | null;
}

function toProject(row: AdminProjectRow) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    gridSize: row.grid_size,
    palette: row.palette,
    shareCode: row.share_code,
    isPublic: row.is_public === 1,
    isHidden: row.is_hidden === 1,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    ownerEmail: row.owner_email,
    beadCount: row.bead_count ?? 0,
  };
}

export const adminRoutes = new Hono<Bindings>();

/** 登录：密码正确就换一枚管理 token */
adminRoutes.post('/login', async (c) => {
  const expected = c.env.ADMIN_PASSWORD;
  if (!expected) {
    return fail(c, 503, 'admin_not_configured', '管理员密码未配置：请在 Worker 上设置 ADMIN_PASSWORD 密钥');
  }
  if (!c.env.JWT_SECRET) {
    return fail(c, 503, 'secret_missing', 'JWT_SECRET 未配置');
  }

  let body: { password?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 400, 'invalid_body', '请求格式不对');
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!timingSafeEqual(password, expected)) {
    return fail(c, 401, 'bad_password', '密码错误');
  }

  const iat = Math.floor(Date.now() / 1000);
  const token = await signJwt(
    { sub: 'admin', email: 'admin', iat, exp: iat + ADMIN_TOKEN_TTL, scope: 'admin' },
    c.env.JWT_SECRET
  );
  return c.json({ ok: true, token, expiresAt: (iat + ADMIN_TOKEN_TTL) * 1000 });
});

/** 会话自检：前端进后台时先探一下，失效就回登录页 */
adminRoutes.get('/session', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');
  return c.json({ ok: true, scope: 'admin' });
});

/** 概览统计 */
adminRoutes.get('/stats', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const [users, projects, published, hidden, week] = await Promise.all([
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM users').first<{ n: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM projects').first<{ n: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM projects WHERE is_public = 1').first<{ n: number }>(),
    c.env.DB.prepare('SELECT COUNT(*) AS n FROM projects WHERE is_hidden = 1').first<{ n: number }>(),
    c.env.DB
      .prepare('SELECT COUNT(*) AS n FROM projects WHERE created_at > ?1')
      .bind(Date.now() - 7 * 24 * 3600 * 1000)
      .first<{ n: number }>(),
  ]);

  return c.json({
    stats: {
      users: users?.n ?? 0,
      projects: projects?.n ?? 0,
      published: published?.n ?? 0,
      hidden: hidden?.n ?? 0,
      newThisWeek: week?.n ?? 0,
    },
  });
});

/** 作品列表：支持按名称 / 邮箱 / 分享码模糊搜索 */
adminRoutes.get('/projects', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const q = (c.req.query('q') || '').trim();
  const limitRaw = Number(c.req.query('limit') || 50);
  const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));
  const offsetRaw = Number(c.req.query('offset') || 0);
  const offset = Math.max(0, Number.isFinite(offsetRaw) ? Math.floor(offsetRaw) : 0);

  const rows = await c.env.DB.prepare(
    `SELECT p.id, p.name, p.kind, p.grid_size, p.palette, p.share_code, p.is_public, p.is_hidden,
            p.published_at, p.created_at, p.updated_at,
            u.email AS owner_email,
            CASE WHEN json_valid(p.data) THEN json_array_length(json_extract(p.data, '$.rows')) ELSE 0 END AS bead_count
     FROM projects p
     LEFT JOIN users u ON u.id = p.user_id
     WHERE (?1 = ''
            OR p.name LIKE '%' || ?1 || '%'
            OR IFNULL(u.email, '') LIKE '%' || ?1 || '%'
            OR IFNULL(p.share_code, '') LIKE '%' || ?1 || '%')
     ORDER BY p.created_at DESC
     LIMIT ?2 OFFSET ?3`
  )
    .bind(q, limit, offset)
    .all<AdminProjectRow>();

  const items = (rows.results || []).map(toProject);
  return c.json({ items, limit, offset });
});

/** 用户列表 */
adminRoutes.get('/users', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const limitRaw = Number(c.req.query('limit') || 50);
  const limit = Math.min(200, Math.max(1, Number.isFinite(limitRaw) ? Math.floor(limitRaw) : 50));

  const rows = await c.env.DB.prepare(
    `SELECT u.id, u.email, u.display_name, u.created_at,
            (SELECT COUNT(*) FROM projects p WHERE p.user_id = u.id) AS project_count
     FROM users u
     ORDER BY u.created_at DESC
     LIMIT ?1`
  )
    .bind(limit)
    .all<{
      id: string;
      email: string;
      display_name: string | null;
      created_at: number;
      project_count: number;
    }>();

  return c.json({
    items: (rows.results || []).map((r) => ({
      id: r.id,
      email: r.email,
      displayName: r.display_name,
      createdAt: r.created_at,
      projectCount: r.project_count,
    })),
  });
});

/** 公开 / 下架 */
adminRoutes.post('/projects/:id/visibility', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  let body: { isPublic?: boolean } = {};
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 400, 'invalid_body', '请求格式不对');
  }
  const isPublic = body.isPublic === true;
  const id = c.req.param('id');

  const res = await c.env.DB.prepare(
    `UPDATE projects SET is_public = ?1, published_at = ?2, updated_at = ?3 WHERE id = ?4`
  )
    .bind(isPublic ? 1 : 0, isPublic ? Date.now() : null, Date.now(), id)
    .run();

  if (!res.meta.changes) return fail(c, 404, 'not_found', '作品不存在');
  return c.json({ ok: true, id, isPublic });
});

/** 隐藏 / 取消隐藏（隐藏后不出现在公开画廊，也不能被别人导入） */
adminRoutes.post('/projects/:id/hidden', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  let body: { hidden?: boolean } = {};
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 400, 'invalid_body', '请求格式不对');
  }
  const hidden = body.hidden === true;
  const id = c.req.param('id');

  const res = await c.env.DB.prepare('UPDATE projects SET is_hidden = ?1, updated_at = ?2 WHERE id = ?3')
    .bind(hidden ? 1 : 0, Date.now(), id)
    .run();

  if (!res.meta.changes) return fail(c, 404, 'not_found', '作品不存在');
  return c.json({ ok: true, id, hidden });
});

/** 删除作品 */
adminRoutes.delete('/projects/:id', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const id = c.req.param('id');
  const res = await c.env.DB.prepare('DELETE FROM projects WHERE id = ?1').bind(id).run();
  if (!res.meta.changes) return fail(c, 404, 'not_found', '作品不存在');
  return c.json({ ok: true, id });
});
