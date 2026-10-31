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
 *  - 登录失败限流（单 IP 10 次 / 10 分钟 + 全站 100 次 / 10 分钟）：
 *    全站只有一个共享密码，是全站唯一没有「换账号」这一层的密码入口，
 *    不限制就等于允许无限次猜；
 *  - 所有管理动作都要过 requireAdmin。
 */
import { Hono, type Context } from 'hono';
import { signJwt, verifyJwt } from '../lib/auth';
import { requireAdmin } from '../lib/guard';
import { checkRateLimit, clearIpFailures, clientIp, recordAttempt } from '../lib/ratelimit';
import { fail } from '../lib/util';
// 日期分区与保留期跟上报口共用同一份实现：如果这里另写一份，
// 某天改了时区或保留天数，两边就会对不上（后台看到的日期和实际存的不是一回事）。
import { RETENTION_DAYS, dayKey } from './usage';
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

  // 限流放在解析 body 之前：被拦的请求连 JSON 都不解析。
  //
  // 这是全站唯一的「单密码入口」—— 没有邮箱维度、没有换账号这一层，
  // 密码空间远小于用户登录，却是之前唯一没接限流的密码入口。
  //
  // ip 取不到时用 'unknown' 兜底而不是跳过：跳过等于限流静默失效，
  // 而这里宁可让所有「拿不到 IP」的请求共用一个桶（正常经代理的请求都有 IP）。
  const ip = clientIp(c) ?? 'unknown';
  const ids = { ip };
  const verdict = await checkRateLimit(c.env.DB, ids, 'admin');
  if (verdict.blocked) {
    const minutes = Math.max(1, Math.ceil(verdict.retryAfter / 60));
    return c.json(
      { error: 'too_many_attempts', message: `密码错误次数过多，请 ${minutes} 分钟后再试` },
      429,
      { 'retry-after': String(verdict.retryAfter) }
    );
  }

  let body: { password?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    return fail(c, 400, 'invalid_body', '请求格式不对');
  }

  const password = typeof body.password === 'string' ? body.password : '';
  if (!timingSafeEqual(password, expected)) {
    // 只记失败。成功不记（否则正常登录也在消耗额度）。
    await recordAttempt(c.env.DB, ids, 'admin');
    return fail(c, 401, 'bad_password', '密码错误');
  }

  // 成功即证明是本人，清掉自己刚才的误输，免得手滑到第 10 次被锁。
  await clearIpFailures(c.env.DB, ip, 'admin');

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

/**
 * 使用情况统计：日活、模块时长占比、关键动作次数。
 *
 * 口径说明（不写清楚的话，看数字的人一定会误读）：
 *  · visitors = 按 visitor_id 去重的**设备数**，不是人数也不是人次；
 *    sessions = 会话数，同一个人换设备/清缓存都算新的。两个数字会差 2~3 倍，正常。
 *  · 时长只统计**页面在前台**的时间。锁屏、切到微信都不计，所以「打开放着不管」
 *    不会把平均时长拉到几小时。
 *  · avgMinutes 是「有作品的会话」的平均时长 —— 只打开首页看一眼的会话会把均值
 *    稀释到没意义，那是流量数据，不该混进「使用深度」里。
 *
 * 顺手做保留期清理：不引 cron（省一个要维护的额度项），管理员点开看的时候删一遍
 * 半年前的行就够了 —— 这个接口一个月也不会被调用几次。
 */
adminRoutes.get('/usage', async (c) => {
  if (!(await requireAdmin(c))) return fail(c, 401, 'unauthorized', '管理会话已失效，请重新登录');

  const days = Math.min(Math.max(Number(c.req.query('days') || 30), 1), 180);
  const from = dayKey(Date.now() - (days - 1) * 24 * 3600 * 1000);

  // 保留期清理，失败不影响查询
  const cutoff = dayKey(Date.now() - RETENTION_DAYS * 24 * 3600 * 1000);
  await c.env.DB.prepare('DELETE FROM usage_sessions WHERE day < ?1')
    .bind(cutoff)
    .run()
    .catch(() => {
      /* 清理失败不该让后台打不开 */
    });

  const [dailyRes, sumRes, deviceRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT day,
              COUNT(DISTINCT visitor_id) AS visitors,
              COUNT(*) AS sessions,
              CAST(COALESCE(SUM(ms_optimize + ms_preview + ms_beads + ms_edit), 0) / 60000 AS INTEGER) AS minutes
         FROM usage_sessions
        WHERE day >= ?1
        GROUP BY day
        ORDER BY day ASC`
    )
      .bind(from)
      .all<{ day: string; visitors: number; sessions: number; minutes: number }>(),
    c.env.DB.prepare(
      `SELECT COUNT(*) AS sessions,
              COUNT(DISTINCT visitor_id) AS visitors,
              COALESCE(SUM(ms_optimize), 0) AS msO,
              COALESCE(SUM(ms_preview), 0)  AS msP,
              COALESCE(SUM(ms_beads), 0)    AS msB,
              COALESCE(SUM(ms_edit), 0)     AS msE,
              COALESCE(SUM(ms_gallery), 0)  AS msG,
              COALESCE(SUM(ms_detail), 0)   AS msD,
              COALESCE(SUM(n_optimize), 0)  AS nO,
              COALESCE(SUM(n_preview), 0)   AS nP,
              COALESCE(SUM(n_beads), 0)     AS nB,
              COALESCE(SUM(n_edit), 0)      AS nE,
              COALESCE(SUM(n_gallery), 0)   AS nG,
              COALESCE(SUM(n_detail), 0)    AS nD,
              COALESCE(SUM(n_upload), 0)    AS nUp,
              COALESCE(SUM(n_download), 0)  AS nDl,
              COALESCE(SUM(n_share), 0)     AS nSh,
              COALESCE(SUM(n_cloud), 0)     AS nCl,
              COALESCE(SUM(CASE WHEN n_download > 0 THEN 1 ELSE 0 END), 0) AS dlSessions,
              COALESCE(SUM(CASE WHEN ms_optimize + ms_preview + ms_beads + ms_edit + ms_gallery + ms_detail > 0 THEN 1 ELSE 0 END), 0) AS activeSessions
         FROM usage_sessions
        WHERE day >= ?1`
    )
      .bind(from)
      .first<Record<string, number>>(),
    c.env.DB.prepare(
      `SELECT COALESCE(device, 'unknown') AS device, COUNT(*) AS sessions
         FROM usage_sessions
        WHERE day >= ?1
        GROUP BY COALESCE(device, 'unknown')
        ORDER BY sessions DESC`
    )
      .bind(from)
      .all<{ device: string; sessions: number }>(),
  ]);

  const s = sumRes ?? {};
  const num = (k: string) => Number(s[k] ?? 0);

  const moduleDefs: Array<[string, string, string, string]> = [
    ['optimize', '调整', 'msO', 'nO'],
    ['preview', '预览', 'msP', 'nP'],
    ['beads', '拼豆', 'msB', 'nB'],
    ['edit', '编辑上色', 'msE', 'nE'],
    // 这两个是独立路由，和上面四个「工作台里的模块」不是同一层，
    // 但放在同一张占比表里才能回答「用户时间花在哪」。
    ['gallery', '逛画廊', 'msG', 'nG'],
    ['detail', '看作品详情', 'msD', 'nD'],
  ];
  const totalMs = moduleDefs.reduce((acc, [, , msKey]) => acc + num(msKey), 0);
  const modules = moduleDefs.map(([key, label, msKey, nKey]) => {
    const ms = num(msKey);
    return {
      key,
      label,
      ms,
      minutes: Math.round(ms / 60000),
      // 占比按毫秒算，避免四舍五入后加起来不等于 100%
      share: totalMs > 0 ? Number((ms / totalMs).toFixed(4)) : 0,
      enters: num(nKey),
      // 平均每次进入停留多久 —— 比「总时长高」更能说明这个模块好不好用
      avgSeconds: num(nKey) > 0 ? Math.round(ms / 1000 / num(nKey)) : 0,
    };
  });

  const actionDefs: Array<[string, string, string]> = [
    ['upload', '上传图片', 'nUp'],
    ['download', '导出图纸', 'nDl'],
    ['share', '分享', 'nSh'],
    ['cloud', '存云端', 'nCl'],
  ];
  const actions = actionDefs.map(([key, label, nKey]) => ({ key, label, count: num(nKey) }));

  const sessions = num('sessions');
  const activeSessions = num('activeSessions');
  const totalMinutes = Math.round(totalMs / 60000);

  return c.json({
    ok: true,
    retentionDays: RETENTION_DAYS,
    range: { days, from, to: dayKey(Date.now()) },
    totals: {
      visitors: num('visitors'),
      sessions,
      minutes: totalMinutes,
      // 只对有实际使用的会话求平均，避免「打开就走」把均值稀释成 0.2 分钟
      avgMinutes: activeSessions > 0 ? Number((totalMinutes / activeSessions).toFixed(1)) : 0,
      // 导出率：有使用的会话里，多大比例真的导出了图纸
      downloadRate: sessions > 0 ? Number((num('dlSessions') / sessions).toFixed(3)) : 0,
    },
    daily: dailyRes.results ?? [],
    modules,
    actions,
    devices: deviceRes.results ?? [],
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
