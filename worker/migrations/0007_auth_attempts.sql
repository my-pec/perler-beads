-- 登录失败记录：用于限流（防暴力猜密码、防批量注册）。
--
-- 为什么存在 D1 而不是 KV：项目没有 KV 绑定，而 D1 免费额度
-- （10 万行写/天、500 万行读/天）对限流这种小流量场景绰绰有余，
-- 不用为了限流多引一个付费/需配置的服务。
--
-- 表会持续增长，靠「登录时顺手清理过期行」+ 成功登录清空同标识记录来控制体积，
-- 不需要定时任务。
CREATE TABLE IF NOT EXISTS auth_attempts (
  id         TEXT PRIMARY KEY,
  -- 'email:<地址>' 或 'ip:<地址>'，前缀区分维度，一条记录只针对一个维度
  identifier TEXT NOT NULL,
  -- 'login' | 'register'，分开计数：注册被刷不该连累登录
  kind       TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- 按「标识 + 类型 + 时间」查最近失败数，这个索引正好覆盖该查询
CREATE INDEX IF NOT EXISTS idx_auth_attempts_lookup
  ON auth_attempts (identifier, kind, created_at);

CREATE INDEX IF NOT EXISTS idx_auth_attempts_created
  ON auth_attempts (created_at);
