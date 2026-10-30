-- 匿名使用统计（第一方埋点）
--
-- 解决什么问题：站点是单页应用，所有工作（上传 / 调整 / 预览 / 拼豆 / 导出）都发生在
-- `/` 这一个路由里。Cloudflare 自带的 Web Analytics 只能看到「有一千人访问了首页」，
-- 分不清这一千人在哪个模块停留、调完有没有导出。这张表就是补这一层的。
--
-- 设计取舍：
--  1. **一次会话 = 一行，不是一次点击一行**。前端在内存里累计各模块的前台停留时长，
--     切模块时 30 秒节流上报一次、页面隐藏时补报。按点击上报会瞬间吃掉
--     D1 的 10 万行写/天与 Worker 的 10 万请求/天（经代理双计后实际只有约 5 万）。
--  2. **session_id 是主键**，重复上报走 ON CONFLICT 覆盖同一行。节流失败、重复提交、
--     页面被重复唤醒都不会产生脏数据，上报天然幂等。
--  3. **不存 IP / UA / 账号 ID**。visitor_id 是浏览器里生成的随机串，与账号无关，
--     用户清掉 localStorage 就变成另一个身份；logged_in 只留 0/1。
--  4. **保留 180 天**，由后台查询时顺手删过期行（不引 cron，省一个要维护的额度项）。
--
-- 注意：表里所有毫秒数都只累计**页面可见期间**的时长，锁屏、切到微信时不计，
-- 否则「打开没关」的用户会把平均时长拉到几小时，数据直接失去意义。
CREATE TABLE IF NOT EXISTS usage_sessions (
  -- 会话 ID（前端生成，sessionStorage 持有；刷新页面不换会话）
  session_id   TEXT PRIMARY KEY,
  -- 匿名访客 ID（localStorage 持有），用于按天去重算「多少人」
  visitor_id   TEXT NOT NULL,
  -- 按 UTC+8 切的日期 YYYY-MM-DD：聚合时直接 GROUP BY，不用每次算时区
  day          TEXT NOT NULL,
  -- 会话开始时间（客户端时钟，用于算本次停留跨度）
  started_at   INTEGER NOT NULL,
  -- 最后一次上报时间（服务端时钟，清理与排查用）
  updated_at   INTEGER NOT NULL,

  -- 各模块前台停留毫秒
  ms_optimize  INTEGER NOT NULL DEFAULT 0,
  ms_preview   INTEGER NOT NULL DEFAULT 0,
  ms_beads     INTEGER NOT NULL DEFAULT 0,
  -- 拼豆里的「编辑上色」子态，单独计一份便于判断这个功能有没有人用
  ms_edit      INTEGER NOT NULL DEFAULT 0,

  -- 各模块进入次数（切进去算一次）
  n_optimize   INTEGER NOT NULL DEFAULT 0,
  n_preview    INTEGER NOT NULL DEFAULT 0,
  n_beads      INTEGER NOT NULL DEFAULT 0,
  n_edit       INTEGER NOT NULL DEFAULT 0,

  -- 关键动作次数：用来算「上传了有没有导出」这类漏斗
  n_upload     INTEGER NOT NULL DEFAULT 0,
  n_download   INTEGER NOT NULL DEFAULT 0,
  n_share      INTEGER NOT NULL DEFAULT 0,
  n_cloud      INTEGER NOT NULL DEFAULT 0,
  n_gallery    INTEGER NOT NULL DEFAULT 0,

  -- 本次会话里是否登录过（只看有没有登录态，不记是谁）
  logged_in    INTEGER NOT NULL DEFAULT 0,
  -- 'mobile' | 'desktop'，按视口宽度粗分
  device       TEXT
);

-- 后台按天聚合（最常用的查询）
CREATE INDEX IF NOT EXISTS idx_usage_day ON usage_sessions (day);
-- 算「每天多少人」要按 day + visitor_id 去重
CREATE INDEX IF NOT EXISTS idx_usage_visitor ON usage_sessions (day, visitor_id);
-- 清理过期行
CREATE INDEX IF NOT EXISTS idx_usage_updated ON usage_sessions (updated_at);
