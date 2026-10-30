/**
 * 匿名使用统计的上报口 —— 前端埋点唯一的写入路径。
 *
 * 为什么单独一段路由而不是塞进 admin：
 *  上报是**高频写**（每次会话切换模块都会来），必须廉价、不鉴权、不查库；
 *  查看是**低频读**（管理员偶尔点开），要鉴权 + 聚合 + 清理。
 *  两者放一起容易在某天给上报路径顺手加一道 requireAuth 或一次 SELECT。
 *
 * 三道边界（缺一就会被打爆）：
 *  1. **body 上限 8KB**，超了直接 413。正常上报只有几百字节。
 *  2. **数值全部截断**。毫秒最多 6 小时、次数最多 2000 —— 客户端时钟错乱或有人手搓
 *     请求，都不会把「平均停留时长」污染成几十小时（这块一旦脏掉，历史数据就没法看了）。
 *  3. **UA 里带爬虫特征直接跳过**，返回 200 但什么都不写。返回 200 是故意的：
 *     给爬虫一个 4xx 会让它反复重试，反而更费额度。
 *
 * 不做的两件事：
 *  · **不做 IP 限流**。上报天然幂等（session_id 是主键，重复上报只是覆盖），
 *    IP 维度限流在校园网/公司出口这种共用 IP 场景下会误伤一片真实用户。
 *  · **不存 IP、不存 UA**。UA 只在内存里查一次爬虫特征，立刻丢弃。
 */
import { Hono } from 'hono';

import { Env } from '../types';
import { fail, now } from '../lib/util';

export const usageRoutes = new Hono<{ Bindings: Env }>();

/** 会话/访客 ID：前端生成的 22 位 base36 左右，放宽到 8~40 位字母数字下划线 */
const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;

/** 爬虫特征。只匹配明确的自动化标识，不拦 curl/fetch —— 验收脚本要用 */
const BOT_RE =
  /bot\b|spider|crawler|slurp|headless|phantom|puppeteer|playwright|lighthouse|gtmetrix|pingdom|uptime/i;

/** 单次上报 body 上限（正常 300~600 字节） */
const MAX_BODY = 8 * 1024;

/** 单个模块停留上限 6 小时；计数上限 2000 */
const MAX_MODULE_MS = 6 * 3600 * 1000;
const MAX_COUNT = 2000;

/** 会话跨度上限 12 小时（超过说明客户端时钟不对，截断保护聚合结果） */
const MAX_SPAN_MS = 12 * 3600 * 1000;

/** 数据保留天数：超过就在管理员查询时顺手删掉 */
export const RETENTION_DAYS = 180;

/** UTC+8 的日期串。统一在这里算，避免前端时区五花八门导致同一天被拆成两列 */
export function dayKey(ts: number): string {
  return new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 取非负整数并截断到上限 */
function clampInt(v: unknown, max: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(Math.round(n), max);
}

/** 从对象里安全取一层子字段 */
function sub(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

// 路径写成 '/e' 而不是 '/'：挂在 app.route('/api', usageRoutes) 下，
// 这样最终路由确定是 /api/e。写成 '/' 时 Hono 对不同尾斜杠的匹配规则容易踩坑。
usageRoutes.post('/e', async (c) => {
  const ua = c.req.header('user-agent') || '';
  if (BOT_RE.test(ua)) return c.json({ ok: true, skipped: 'bot' });

  const raw = await c.req.text();
  if (!raw) return fail(c, 400, 'empty_body');
  if (raw.length > MAX_BODY) return fail(c, 413, 'too_large', '上报内容过大');

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return fail(c, 400, 'bad_json', '上报内容不是合法 JSON');
  }

  const sessionId = String(body.s ?? '');
  const visitorId = String(body.v ?? '');
  if (!ID_RE.test(sessionId) || !ID_RE.test(visitorId)) {
    return fail(c, 400, 'bad_id', '会话标识不合法');
  }

  const serverNow = now();
  // 会话起点用客户端时钟（用于算跨度），但日期分区一律用服务端时钟：
  // 客户端把时间改成明年，也不能让数据跑到未来的日期列里。
  const startedAt = Math.min(clampInt(body.t, serverNow), serverNow);
  const updatedAt = clampInt(body.u, serverNow) || serverNow;
  if (updatedAt - startedAt > MAX_SPAN_MS) {
    return fail(c, 400, 'bad_span', '会话跨度异常');
  }

  const d = sub(body.d);
  const n = sub(body.c);
  const a = sub(body.a);

  const device = body.dv === 'mobile' ? 'mobile' : body.dv === 'desktop' ? 'desktop' : null;

  const values = [
    sessionId,
    visitorId,
    dayKey(serverNow),
    startedAt,
    serverNow,
    clampInt(d.o, MAX_MODULE_MS),
    clampInt(d.p, MAX_MODULE_MS),
    clampInt(d.b, MAX_MODULE_MS),
    clampInt(d.e, MAX_MODULE_MS),
    // 画廊列表 / 作品详情：独立路由，和上面的工作台模块不是一回事
    clampInt(d.g, MAX_MODULE_MS),
    clampInt(d.dt, MAX_MODULE_MS),
    clampInt(n.o, MAX_COUNT),
    clampInt(n.p, MAX_COUNT),
    clampInt(n.b, MAX_COUNT),
    clampInt(n.e, MAX_COUNT),
    clampInt(n.g, MAX_COUNT),
    clampInt(n.dt, MAX_COUNT),
    clampInt(a.up, MAX_COUNT),
    clampInt(a.dl, MAX_COUNT),
    clampInt(a.sh, MAX_COUNT),
    clampInt(a.cl, MAX_COUNT),
    body.li ? 1 : 0,
    device,
  ];

  // 用 UPSERT 覆盖整行：同一会话多次上报以最新一次为准（前端每次都发累计值，不是增量）。
  // 这样节流上报、页面隐藏补报、网络重试都不会叠加出双倍时长。
  await c.env.DB.prepare(
    `INSERT INTO usage_sessions (
       session_id, visitor_id, day, started_at, updated_at,
       ms_optimize, ms_preview, ms_beads, ms_edit, ms_gallery, ms_detail,
       n_optimize, n_preview, n_beads, n_edit, n_gallery, n_detail,
       n_upload, n_download, n_share, n_cloud,
       logged_in, device
     ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23)
     ON CONFLICT(session_id) DO UPDATE SET
       day = excluded.day,
       updated_at = excluded.updated_at,
       ms_optimize = excluded.ms_optimize,
       ms_preview = excluded.ms_preview,
       ms_beads = excluded.ms_beads,
       ms_edit = excluded.ms_edit,
       ms_gallery = excluded.ms_gallery,
       ms_detail = excluded.ms_detail,
       n_optimize = excluded.n_optimize,
       n_preview = excluded.n_preview,
       n_beads = excluded.n_beads,
       n_edit = excluded.n_edit,
       n_gallery = excluded.n_gallery,
       n_detail = excluded.n_detail,
       n_upload = excluded.n_upload,
       n_download = excluded.n_download,
       n_share = excluded.n_share,
       n_cloud = excluded.n_cloud,
       logged_in = excluded.logged_in,
       device = excluded.device`
  )
    .bind(...values)
    .run();

  // 统计不影响前端任何逻辑，永远返回 200，避免浏览器控制台冒红
  return c.json({ ok: true });
});
