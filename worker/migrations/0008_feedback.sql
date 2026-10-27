-- 反馈（原「留言板」）
--
-- 产品定位：**游客也能提交的一对一反馈**，不是公开留言墙。
--   · 只有管理员能看到内容，所以不需要审核、举报、防辱骂那套运营成本
--   · 联系方式选填，仅在用户希望被回复时填写
--   · user_id 可为空 —— 游客提交时为 NULL，登录用户则关联到账号
--
-- 为什么 user_id 用 ON DELETE SET NULL 而不是 CASCADE：
-- 用户注销后反馈本身仍有处理价值（比如「某张图有问题」这类已修的历史记录），
-- 但不能再指向一个已删除的用户。只有管理员能读，所以保留内容不构成泄露风险。
CREATE TABLE IF NOT EXISTS feedback (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  -- 选填；仅用于回复用户，不对外公开
  email      TEXT,
  -- bug | feature | data | other
  category   TEXT NOT NULL DEFAULT 'other',
  content    TEXT NOT NULL,
  -- 提交时所在页面，便于定位问题
  page_url   TEXT,
  user_agent TEXT,
  -- new | read | replied | closed
  status     TEXT NOT NULL DEFAULT 'new',
  -- 管理员回复内容；配置了邮件服务时也会通过邮件发给用户
  reply      TEXT,
  replied_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 后台默认按时间倒序翻页
CREATE INDEX IF NOT EXISTS idx_feedback_created ON feedback (created_at DESC);
-- 后台按状态筛选（待处理优先）
CREATE INDEX IF NOT EXISTS idx_feedback_status ON feedback (status, created_at DESC);
