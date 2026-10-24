-- 拼豆站点后端初始表结构
-- 约定：所有时间戳都是「毫秒级 Unix 时间」的 INTEGER

-- 用户
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name  TEXT,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);

-- 订阅 / 权益（一条用户可以有历史多条，取当前生效的那条）
CREATE TABLE IF NOT EXISTS subscriptions (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan              TEXT NOT NULL DEFAULT 'free',   -- free | pro | lifetime
  status            TEXT NOT NULL DEFAULT 'active', -- active | canceled | expired
  provider          TEXT,                            -- lemonsqueezy | paddle | manual
  provider_order_id TEXT,
  expires_at        INTEGER,                         -- NULL = 永久
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_order ON subscriptions(provider, provider_order_id);

-- 订单
CREATE TABLE IF NOT EXISTS orders (
  id                TEXT PRIMARY KEY,
  user_id           TEXT REFERENCES users(id) ON DELETE SET NULL,
  email             TEXT,
  provider          TEXT NOT NULL,
  provider_order_id TEXT,
  amount_cents      INTEGER NOT NULL DEFAULT 0,
  currency          TEXT NOT NULL DEFAULT 'CNY',
  status            TEXT NOT NULL DEFAULT 'pending', -- pending | paid | refunded | failed
  plan              TEXT,
  raw_payload       TEXT,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_provider_order ON orders(provider, provider_order_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id, created_at DESC);

-- 云端项目（图纸）
CREATE TABLE IF NOT EXISTS projects (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'bead-grid',
  grid_size     TEXT,                 -- "100x100"
  palette       TEXT,                 -- MARD 等色卡代号
  data          TEXT,                 -- 网格 JSON
  thumbnail_key TEXT,                 -- R2 object key（R2 开通后用）
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_projects_user ON projects(user_id, updated_at DESC);
