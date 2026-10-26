-- 分享时可选带上作者的联系方式（微信 / QQ / 邮箱等）
-- 只在公开作品的详情页展示；列表接口不返回，避免画廊卡片变重。

ALTER TABLE projects ADD COLUMN contact TEXT;
