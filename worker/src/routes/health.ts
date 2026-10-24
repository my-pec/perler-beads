/**
 * 健康检查 —— 只回「活着 / 数据库通不通 / 表结构版本」，不回具体表名。
 *
 * 表名虽然不算秘密，但没必要白送给未授权的扫描器；
 * 需要排障时用 `wrangler d1 execute --command "SELECT name FROM sqlite_master..."` 或 `db:studio`。
 */
import { Hono } from 'hono';

export const healthRoutes = new Hono<{ Bindings: { DB: D1Database; ENV: string } }>();

healthRoutes.get('/health', async (c) => {
  const base = {
    ok: true,
    env: c.env.ENV,
    time: new Date().toISOString(),
  };
  try {
    const row = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM d1_migrations`).first<{ n: number }>();
    return c.json({ ...base, dbOk: true, schemaVersion: row?.n ?? 0 });
  } catch {
    return c.json({ ...base, ok: false, dbOk: false }, 503);
  }
});
