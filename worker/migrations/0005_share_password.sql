-- 私密分享加口令
-- share_locked = 1 时，只有带口令段的完整分享码才能导入。

ALTER TABLE projects ADD COLUMN share_locked INTEGER NOT NULL DEFAULT 0;
