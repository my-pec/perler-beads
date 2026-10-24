-- 云端图纸的列表缩略图。
--
-- 不存图片：存「按色号索引压扁的小网格」的 JSON，几十 KB 的缩略图变成 1~2KB 文本，
-- 直接放进 D1，不需要开 R2、不需要对象存储、不需要额外凭证。
-- 格式与前端 src/lib/preview.ts 的 PreviewPayload 严格一致：
--   {"v":1,"w":32,"h":32,"p":["#ff0000",...],"c":"0123..."}
--   p = 调色板（最多 64 个 #rrggbb），c = 逐格索引（一个字符一格，'.' 表示空白）
ALTER TABLE projects ADD COLUMN preview TEXT;
