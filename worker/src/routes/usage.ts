/**
 * 匿名使用统计的上报口 —— 前端埋点唯一的写入路径。
 *
 * 为什么单独一段路由而不是塞进 admin：
 *  上报是**高频写**（每次会话切换模块都会来），必须廉价、不鉴权、不查库；
 *  查看是**低频读**（管理员偶尔点开），要鉴权 + 聚合 + 清理。
 *  两者放一起容易在某天给上报路径顺手加一道 requireAuth 或一次 SELECT。
 *
 * 边界（缺一条就可能被打爆）：
 *  1. **body 上限 8KB**，超了直接 413。正常上报只有几百字节。
 *  2. **数值全部截断**。毫秒最多 6 小时、次数最多 2000 —— 客户端时钟错乱或有人手搓
 *     请求，都不会把「平均停留时长」污染成几十小时（这块一旦脏掉，历史数据就没法看了）。
 *  3. **UA 里带爬虫特征直接跳过**，返回 200 但什么都不写。返回 200 是故意的：
 *     给爬虫一个 4xx 会让它反复重试，反而更费额度。
 *  4. **来源校验 + 两级限流 + 写库失败降级**，见下方「防滥用」段。
 *
 * 隐私：不存 IP、不存 UA、不存账号 ID。UA 只在内存里查一次爬虫特征，立刻丢弃；
 * IP 只在限流计数里用一下，不落库。已在 /privacy 明示。
 */
import { Hono } from 'hono';

import { Env } from '../types';
import { fail, now } from '../lib/util';
import { clientIp } from '../lib/ratelimit';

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

// ── 防滥用 ────────────────────────────────────────────────────────────
//
// 威胁不是「有人想黑我们」，而是「一个脚本能把额度烧光」：
// D1 免费版 10 万行写/天是**账号级共享**的 —— 统计写满，注册和存图纸就一起写不进去。
// （已核实 Cloudflare 文档：「When your account hits the daily read and/or write limits,
//    you will not be able to run queries against D1」，所以「把统计拆到独立 D1 数据库」
//   并不能隔离额度，那条路走不通 —— 2026-10-31 建了库又删掉了。）
// 所以防护的目标不是「数据绝对可信」，而是「统计被打，业务不能跟着挂」。
//
// 三层：
//  1. originBlocked：挡住「在别的网站挂脚本，借访客浏览器刷我们」。
//  2. checkRate：Workers 官方 Rate Limiting binding，单 IP 60 次/分钟 + 全站 500 次/分钟。
//     用官方 binding 而不是自己写内存计数器 —— 2026-10-31 实测过：同一个 IP 连打 700 次，
//     请求被分散到多个 isolate、每个各自计数，一次都没触发，等于没防。
//     官方 binding 的计数在 Cloudflare location 级共享，才有约束力。
//  3. 写库整段 try/catch：额度真被打满时，只让这次统计丢掉，不把接口打成 500。
const RATE_WINDOW = 3600_000;
const GLOBAL_LIMIT = 5_000;
/** 内存里最多追踪多少个 IP，满了直接清空（宁可短暂失效，也不能让 Map 涨爆内存） */
const MAX_TRACKED_IPS = 5000;

const ipBuckets = new Map<string, { n: number; resetAt: number }>();
let globalBucket = { n: 0, resetAt: 0 };

interface RateVerdict {
  blocked: boolean;
  scope?: 'ip' | 'global';
  retryAfter: number;
}

/** binding 不可用时的兜底：isolate 级计数，只挡得住打到同一个实例的洪水 */
function memoryFallback(c: { req: { header: (n: string) => string | undefined } }): RateVerdict {
  const t = now();

  if (t > globalBucket.resetAt) globalBucket = { n: 0, resetAt: t + RATE_WINDOW };
  globalBucket.n++;

  const ip = clientIp(c);
  let verdict: RateVerdict = { blocked: false, retryAfter: 0 };

  if (ip) {
    let bucket = ipBuckets.get(ip);
    if (!bucket || t > bucket.resetAt) {
      if (ipBuckets.size >= MAX_TRACKED_IPS) ipBuckets.clear();
      bucket = { n: 0, resetAt: t + RATE_WINDOW };
      ipBuckets.set(ip, bucket);
    }
    bucket.n++;
    if (bucket.n > 600) {
      verdict = { blocked: true, scope: 'ip', retryAfter: Math.ceil((bucket.resetAt - t) / 1000) };
    }
  }

  if (!verdict.blocked && globalBucket.n > GLOBAL_LIMIT) {
    verdict = {
      blocked: true,
      scope: 'global',
      retryAfter: Math.ceil((globalBucket.resetAt - t) / 1000),
    };
  }

  return verdict;
}

async function checkRate(c: {
  req: { header: (n: string) => string | undefined };
  env: Env;
}): Promise<RateVerdict> {
  // 全站硬上限先查：它最便宜，也是「额度被烧光」的最后一道闸
  if (c.env.USAGE_GLOBAL_LIMITER) {
    const { success } = await c.env.USAGE_GLOBAL_LIMITER.limit({ key: 'all' });
    if (!success) return { blocked: true, scope: 'global', retryAfter: 60 };
  }

  const ip = clientIp(c);
  // 取不到 IP 就放弃 IP 维度（和登录限流同一策略）：
  // 拿一个「所有人共用」的假 IP 去限流，会一次性误伤全部用户。
  if (ip && c.env.USAGE_IP_LIMITER) {
    const { success } = await c.env.USAGE_IP_LIMITER.limit({ key: ip });
    if (!success) return { blocked: true, scope: 'ip', retryAfter: 60 };
  }

  // 两个 binding 都缺（本地 dev / 配置漏了）才退回内存计数
  if (!c.env.USAGE_GLOBAL_LIMITER && !c.env.USAGE_IP_LIMITER) {
    return memoryFallback(c);
  }

  return { blocked: false, retryAfter: 0 };
}

/**
 * 判断请求是否来自本站。
 *
 * 缺 Origin 时**放行**（curl / node 脚本不带这个头，它们靠限流管）；
 * 带 Origin 但既不是同源、也不在白名单里 → 拒绝。
 *
 * 同源用代理转发的 `x-origin-host`（原始访问域名）判断：
 * Worker 自己看到的 host 是 worker 域名，跟 Origin 永远对不上。
 */
function originBlocked(c: {
  req: { header: (n: string) => string | undefined };
  env: Env;
}): boolean {
  const origin = c.req.header('origin');
  if (!origin) return false;

  let host = '';
  try {
    host = new URL(origin).hostname;
  } catch {
    return true; // Origin 不是合法 URL，直接拒
  }

  // 同源：Origin 的域名 == 用户实际访问的域名
  const servedHost = (c.req.header('x-origin-host') || '').split(':')[0];
  if (servedHost && host === servedHost) return false;

  // 本机调试
  if (host === 'localhost' || host === '127.0.0.1') return false;

  const allowed = (c.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      try {
        return new URL(s).hostname;
      } catch {
        return '';
      }
    })
    .filter(Boolean);

  // 白名单没配就别校验（配置缺失时宁可放开，也不能把所有人拒掉）
  if (allowed.length === 0) return false;

  return !allowed.includes(host);
}

// 路径写成 '/e' 而不是 '/'：挂在 app.route('/api', usageRoutes) 下，
// 这样最终路由确定是 /api/e。写成 '/' 时 Hono 对不同尾斜杠的匹配规则容易踩坑。
usageRoutes.post('/e', async (c) => {
  // 1) 来源：挡住「在别的网站挂脚本、借访客浏览器刷我们」
  if (originBlocked(c)) {
    return c.json({ error: 'bad_origin', message: '来源不被允许' }, 403);
  }

  // 2) 爬虫：返回 200 让它别反复重试，但一个字都不写
  const ua = c.req.header('user-agent') || '';
  if (BOT_RE.test(ua)) return c.json({ ok: true, skipped: 'bot' });

  // 3) 限流：放在读 body 之前，被拦的请求一点 CPU 都不多花
  const rate = await checkRate(c);
  if (rate.blocked) {
    return c.json(
      {
        error: 'rate_limited',
        message: rate.scope === 'ip' ? '上报过于频繁' : '服务繁忙，稍后再试',
      },
      429,
      { 'retry-after': String(rate.retryAfter) }
    );
  }

  // 4) body：正常上报 300~600 字节，8KB 已经是 10 倍余量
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
  //
  // 整段包 try/catch：D1 额度耗尽、行写冲突、表结构漂移都只该让「这次统计丢了」，
  // 不能变成一个 500 —— 统计是锦上添花，任何情况下都不许影响调用方。
  try {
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
  } catch (e) {
    // 只丢这一次统计。不返回 5xx 是因为前端本来不看响应，
    // 但 5xx 会在 Worker 指标里堆一片红，真出事时反而分不清是统计还是业务挂了。
    console.warn('usage 写入失败', e instanceof Error ? e.message : String(e));
    return c.json({ ok: true, skipped: 'write_failed' });
  }

  // 统计不影响前端任何逻辑，永远返回 200，避免浏览器控制台冒红
  return c.json({ ok: true });
});
