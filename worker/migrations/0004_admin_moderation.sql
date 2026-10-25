-- 管理后台：作品治理
-- is_hidden = 1 的作品不出现在公开画廊里，也不能被别人凭分享码导入；
-- 作品主人自己仍然能在「我的私密分享」里看到并取回。

ALTER TABLE projects ADD COLUMN is_hidden INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_projects_hidden ON projects(is_hidden);
