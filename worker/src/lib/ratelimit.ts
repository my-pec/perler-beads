/**
 * 登录/注册失败限流 —— 防暴力猜密码、防批量注册。
 *
 * 设计取舍：
 *  1. **只用 D1，不引 KV/Redis**。项目没有 KV 绑定，而限流是低频读写的场景，
 *     D1 免费额度（500 万行读/天、10 万行写/天）完全够。
 *  2. **两个维度分别限**：邮箱维度防「针对某个账号猜密码」，
 *     IP 维度防「拿一堆邮箱撞库」（撞库时每个邮箱只试一两次，邮箱维度抓不住）。
 *  3. **两个动作分别限**：登录失败不该连累注册，反之亦然。
 *  4. **不做定时清理**。每次检查时顺手删掉过期窗口外的行，成功登录再清空该标识，
 *     表自己会稳定在一个很小的规模。为此多引一个 cron 不划算。
 */

import { newId, now } from './util';

/** 统计窗口：10 分钟 */
export const WINDOW_MS = 10 * 60 * 1000;

/** 同一邮箱在窗口内允许的失败次数（正常用户记错密码 3~4 次很常见，留到 8 次） */
export const MAX_FAILS_PER_EMAIL = 8;
/** 同一 IP 在窗口内允许的失败次数（比邮箱宽，避免公司/学校共用出口 IP 误伤） */
export const MAX_FAILS_PER_IP = 20;
/** 同一 IP 在窗口内允许提交的反馈条数（正常人 10 分钟提不了 5 条） */
export const MAX_FEEDBACK_PER_IP = 5;

export type AttemptKind = 'login' | 'register' | 'feedback';

/**
 * 每种动作的阈值表。
 *
 * 反馈**没有邮箱维度** —— 游客可以不填邮箱，拿邮箱当限流键既拦不住人
 * 也会误伤「同一邮箱帮同事提两条」这种正常情况。
 */
const LIMITS: Record<AttemptKind, { email?: number; ip: number }> = {
  login: { email: MAX_FAILS_PER_EMAIL, ip: MAX_FAILS_PER_IP },
  register: { email: MAX_FAILS_PER_EMAIL, ip: MAX_FAILS_PER_IP },
  feedback: { ip: MAX_FEEDBACK_PER_IP },
};

export interface RateLimitVerdict {
  blocked: boolean;
  /** 建议的 Retry-After（秒），仅在 blocked 时有意义 */
  retryAfter: number;
}

/** 当前请求的来源标识：邮箱维度 + IP 维度 */
export interface AttemptIds {
  email?: string;
  ip?: string;
}

function keys(ids: AttemptIds, kind: AttemptKind): Array<{ identifier: string; limit: number }> {
  const out: Array<{ identifier: string; limit: number }> = [];
  const limits = LIMITS[kind];
  if (ids.email && limits.email) {
    out.push({ identifier: `email:${ids.email}`, limit: limits.email });
  }
  if (ids.ip) out.push({ identifier: `ip:${ids.ip}`, limit: limits.ip });
  return out;
}

/**
 * 从请求里取客户端 IP。
 *
 * 线上真实链路是 浏览器 → Cloudflare Pages Functions → Worker。
 * 代理会把 `cf-connecting-ip` 剔掉（那是「这一跳」的连接信息），
 * 而 Worker 自己看到的 `cf-connecting-ip` 是 **Pages 所在边缘节点的内部地址**，
 * 同一个节点上所有用户共用 —— 拿它限流会把整个地区的用户当成一个人误伤。
 *
 * 所以只信任代理转发的 `x-client-ip`（由 functions/api 从原始
 * cf-connecting-ip 取出后写入）。取不到就**返回 undefined，直接放弃 IP 维度限流**，
 * 只剩邮箱维度 —— 少一层保护，但绝不会误伤。
 */
export function clientIp(c: { req: { header: (n: string) => string | undefined } }): string | undefined {
  const forwarded = c.req.header('x-client-ip');
  return forwarded?.trim() || undefined;
}

/**
 * 查是否已被限流。会顺手清掉窗口外的历史行（表因此不会无限增长）。
 */
export async function checkRateLimit(
  db: D1Database,
  ids: AttemptIds,
  kind: AttemptKind
): Promise<RateLimitVerdict> {
  const targets = keys(ids, kind);
  if (targets.length === 0) return { blocked: false, retryAfter: 0 };

  const cutoff = now() - WINDOW_MS;

  // 过期行清理：只在有写入诉求的路径上做（注册/登录都会走到这里），
  // 用时间索引一次扫掉，成本很低。
  await db
    .prepare(`DELETE FROM auth_attempts WHERE created_at < ?1`)
    .bind(cutoff)
    .run()
    .catch(() => {
      /* 清理失败不能影响登录本身 */
    });

  for (const target of targets) {
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS n FROM auth_attempts
         WHERE identifier = ?1 AND kind = ?2 AND created_at >= ?3`
      )
      .bind(target.identifier, kind, cutoff)
      .first<{ n: number }>();
    const count = row?.n ?? 0;
    if (count >= target.limit) {
      // 需要等到「最早那几次失败」滑出窗口才解封
      const oldest = await db
        .prepare(
          `SELECT MIN(created_at) AS t FROM auth_attempts
           WHERE identifier = ?1 AND kind = ?2 AND created_at >= ?3`
        )
        .bind(target.identifier, kind, cutoff)
        .first<{ t: number | null }>();
      const releaseAt = (oldest?.t ?? now()) + WINDOW_MS;
      const retryAfter = Math.max(1, Math.ceil((releaseAt - now()) / 1000));
      return { blocked: true, retryAfter };
    }
  }

  return { blocked: false, retryAfter: 0 };
}

/**
 * 记一次尝试。
 *
 * 登录：只在**失败**时记（成功要靠 clearFailures 清空，否则正常用户会被自己洗白）。
 * 注册：**成功与失败都记** —— 注册限流防的是「同一 IP 批量建号」，
 *       一次成功的注册同样要占额度，否则连注册 100 个号也拦不住。
 */
export async function recordAttempt(
  db: D1Database,
  ids: AttemptIds,
  kind: AttemptKind
): Promise<void> {
  const targets = keys(ids, kind);
  if (targets.length === 0) return;
  const ts = now();
  const stmt = db.prepare(
    `INSERT INTO auth_attempts (id, identifier, kind, created_at) VALUES (?1, ?2, ?3, ?4)`
  );
  await db
    .batch(targets.map((t) => stmt.bind(newId('att'), t.identifier, kind, ts)))
    .catch(() => {
      /* 记失败本身出错不该把登录请求打成 500 */
    });
}

/**
 * 成功后清空该标识的失败记录。
 *
 * 只清邮箱维度 —— IP 维度清掉会让「同一 IP 试错多个账号，其中一个成功」
 * 变成洗白手段，反而给撞库攻击开了口子。
 */
export async function clearFailures(
  db: D1Database,
  email: string,
  kind: AttemptKind
): Promise<void> {
  await db
    .prepare(`DELETE FROM auth_attempts WHERE identifier = ?1 AND kind = ?2`)
    .bind(`email:${email}`, kind)
    .run()
    .catch(() => {
      /* 同上，非关键路径 */
    });
}
