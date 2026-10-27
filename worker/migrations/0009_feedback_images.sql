-- 反馈截图（2026-10-27 用户提出「用户能不能发截图反馈」）
--
-- 为什么存进 D1 的 BLOB，而不是 R2 / KV：
--   · R2 要单独开通（要绑卡），KV 要新建命名空间 —— 用户明确要求「免费优先」；
--   · D1 已经在用，BLOB 不额外收费，且能和 feedback 同库同事务地一起删；
--   · 代价是单行大小有限（D1 约束 1MB/行），所以前端在**上传前就压缩**：
--     最长边 ≤1400px、webp，目标 ≤200KB，服务端再兜一层 400KB 上限。
--
-- 单独建表而不是给 feedback 加列，原因：
--   · 一条反馈可能有多张图（上限 3 张），加列会变成 image1/image2/image3 这种脏结构；
--   · 列表查询只取元数据，不必把二进制读进来。
--
-- ON DELETE CASCADE：删除反馈时图片一起删。
-- 注意 D1 的 foreign_keys pragma 依运行时而定，所以代码里**显式删图**，不依赖它。
CREATE TABLE IF NOT EXISTS feedback_images (
  id          TEXT PRIMARY KEY,
  feedback_id TEXT NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
  -- 目前仅 image/webp（浏览器压缩产物），保留 jpeg/png 以兼容压缩失败的回退
  mime        TEXT NOT NULL,
  byte_size   INTEGER NOT NULL,
  width       INTEGER,
  height      INTEGER,
  bytes       BLOB NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_feedback_images_feedback ON feedback_images (feedback_id);
