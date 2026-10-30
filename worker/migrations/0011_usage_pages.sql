-- 使用统计补两个页面维度：社区画廊列表 / 作品详情
--
-- 为什么现在才加：第一版只埋了工作台里的三个模块（调整 / 预览 / 拼豆）+ 编辑子态。
-- 但 `/gallery` 和 `/gallery/detail` 是**独立路由**，有自己的页面加载，
-- 工作台那套 displayMode 根本覆盖不到 —— 结果就是「画廊有多少人看、看多久」
-- 完全没数据，而这恰恰是判断「图纸分享出去有没有人真去看」的关键。
--
-- 字段说明：
--  · ms_gallery / ms_detail：页面**前台可见**的停留毫秒，和别的模块同一口径
--  · n_gallery：语义变更 —— 原来是「从工作台点了画廊入口」这个动作的次数，
--    现在改成「画廊列表页进入次数」。表里当时是空的，没有历史数据要兼容。
--    （点入口这个动作被取消：进了画廊就会被记一次，重复记两遍没意义）
--  · n_detail：详情页进入次数
ALTER TABLE usage_sessions ADD COLUMN ms_gallery INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_sessions ADD COLUMN ms_detail INTEGER NOT NULL DEFAULT 0;
ALTER TABLE usage_sessions ADD COLUMN n_detail INTEGER NOT NULL DEFAULT 0;
