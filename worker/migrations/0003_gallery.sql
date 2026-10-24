-- 画廊与分享码
-- share_code 存在即表示「可凭码导入」；is_public 决定是否出现在公开画廊。
ALTER TABLE projects ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN share_code TEXT;
ALTER TABLE projects ADD COLUMN published_at INTEGER;

-- SQLite 允许 NULL 重复，这里只约束非空的分享码唯一
CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_share_code ON projects(share_code);
CREATE INDEX IF NOT EXISTS idx_projects_gallery ON projects(is_public, published_at DESC);
