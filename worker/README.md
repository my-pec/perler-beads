# 拼豆站点后端（Cloudflare Workers + D1）

前端是纯静态导出（`out/` 丢给 Cloudflare Pages），所有图片处理都在浏览器里完成，
**图片本身永远不上传**。后端只负责四件事：

| 职责 | 说明 |
|---|---|
| 账号 | 注册 / 登录 / 会话（HMAC-SHA256 签名的 JWT，30 天有效） |
| 权益 | free / pro / lifetime 三档，对应「云端图纸数量」「网格上限」「导出是否带水印」 |
| 云端项目 | 用户把生成的图纸存到云端，多设备同步（网格 JSON 存 D1，缩略图预留 R2 key） |
| 支付回调 | 支付平台 webhook → 验签 → 落订单 → 开会员 / 退款关会员 |

## 线上地址

- Worker：`https://perler-api.perlerapi.workers.dev`
- D1 数据库：`perler`（APAC，database_id 见 `wrangler.jsonc`）
- 浏览器**不直接**访问这个地址：前端请求同源 `/api/*`，线上由 Pages Functions
  （仓库根的 `functions/api/[[path]].ts`）转发过来，开发时由 `next.config.ts` 转发到本地 `wrangler dev`。
  这样不受 `workers.dev` 国内可达性的影响，也免了 CORS。

## 目录

```
worker/
├── src/
│   ├── index.ts          Hono 入口、CORS、路由挂载
│   ├── types.ts          Env / Plan / PLAN_LIMITS
│   ├── lib/
│   │   ├── auth.ts       PBKDF2 口令哈希 + HS256 JWT（纯 Web Crypto）
│   │   ├── guard.ts      requireAuth 中间件
│   │   ├── user.ts       权益查询（lifetime > pro > free，过期自动降级）
│   │   └── util.ts       newId / fail / isEmail
│   └── routes/
│       ├── health.ts     GET /api/health（D1 连通性）
│       ├── auth.ts       /api/auth/{register,login,me,logout}
│       ├── projects.ts   /api/projects CRUD（套餐配额 + 512KB 上限）
│       ├── billing.ts    /api/billing/{plans,subscription,grant}
│       └── webhooks.ts   POST /api/webhook/:provider（HMAC 验签）
├── migrations/0001_init.sql
├── scripts/smoke-test.mjs   线上端到端冒烟测试
└── wrangler.jsonc
```

## 常用命令

```bash
cd worker
npm install

npm run dev            # 本地起 Worker（wrangler dev）
npm run typecheck      # tsc --noEmit
npm run deploy         # 部署到线上
npm run tail           # 看实时日志
npm run db:init:remote # 把 migration 应用到线上 D1
npm run db:studio      # 本地可视化查库
npm run db:clean-test  # 清理冒烟测试留下的账号和订单
```

## 测试

两套脚本，都打真实地址（默认线上，可传 URL 打本地）。需要从项目根目录 `.env` 读
`JWT_SECRET` / `WEBHOOK_SECRET`。

| 脚本 | 覆盖 | 命令 |
|---|---|---|
| `scripts/smoke-test.mjs` | 58 项正常流程：注册登录、鉴权、项目 CRUD、套餐配额、webhook 验签与重试幂等、人工开通、CORS、错误处理 | `npm run smoke` |
| `scripts/edge-cases.mjs` | 34 项对抗测试：跨用户越权、JWT 篡改/过期/alg=none、负数网格、超大包、超长字段、并发配额竞态、登录耗时侧信道、信息暴露 | `npm run edge` |

```bash
npm run smoke                                  # 打线上
npm run edge
node scripts/smoke-test.mjs http://127.0.0.1:8787   # 打本地 wrangler dev
```

跑完记得清理：`npm run db:clean-test`。

`scripts/_net.mjs` 是网络绕行工具：本机代理（mihomo fake-ip）对 `*.workers.dev`
时通时不通，直连失败时会用 Cloudflare DoH 查真实 IP 并把 `dns.lookup` 钉过去。

## 密钥

| 名称 | 用途 | 存放位置 |
|---|---|---|
| `JWT_SECRET` | 签发/校验登录 token | `wrangler secret put JWT_SECRET`（线上）、`worker/.dev.vars`（本地） |
| `WEBHOOK_SECRET` | 支付平台 webhook 验签 + 人工开通接口的管理密钥 | 同上 |

两者都**不在代码库里**，`.gitignore` 已排除 `worker/.dev.vars` 与 `worker/.env`。
轮换密钥用 `wrangler secret put <NAME>`，会立刻生效（已有 token 会全部失效）。

## 套餐额度

| | 免费版 | 专业版 | 永久版 |
|---|---|---|---|
| 云端图纸数量 | 3 | 200 | 1000 |
| 单张最多颗数 | 20,000 | 60,000 | 100,000 |
| 导出水印 | 有 | 无 | 无 |

**额度按「豆子颗数」而不是「网格边长」算**：App 里「横轴切割数量」只控制宽，
高度跟着图片比例走——100 宽的竖图会变成 100×168。按边长卡会让正常图片直接存不进去，
而且边长和存储成本没有对应关系（1 颗 ≈ 1 个字符，颗数才是成本）。

## 云端图纸界面

主页面生成图纸后，底部会出现两个按钮：

- **保存到云端**：没登录会先弹出登录框；登录后弹窗显示缩略图预览、`宽×高`、颗数、色数、
  数据体积，填个名字就能存（默认名 `拼豆图纸 100×168`）。
- **我的图纸**：卡片列表（缩略图 + 名字 + 尺寸 + 日期），可「载入」回主页面继续编辑，也可「删除」。

载入时页面会**跳过重新像素化**（`skipNextRemapRef`）：否则合成出来的原图会按当前色卡
再量化一次，换过色卡就会串色，背景也会变成实心白豆。

## 缩略图：存 D1，不存图片

「我的图纸」列表要给每个图纸显示一张小预览。这里**不存图片、不开 R2**，
而是把整张网格压成「调色板 + 逐格索引」的 JSON，直接放进 `projects.preview` 列：

```json
{"v":1,"w":32,"h":32,"p":["#fecdd3","#fb7185","#be123c","#e11d48"],"c":"....000000...."}
```

- `p` 调色板最多 64 色；`c` 一个字符一格（64 进制字母表），`.` 表示空白
- 32×32 的预览约 **1.1KB**，同样内容存 PNG 约 30KB，压了 27 倍
- D1 免费 5GB，够存上百万个缩略图
- 前端用 `src/lib/preview.ts` 的 `buildPreview()` 生成，`src/components/ProjectPreview.tsx`
  用 canvas 画（32×32 = 1024 个像素，比 1024 个 div 便宜得多），`image-rendering: pixelated` 放大不糊

后端会**完整校验**用户传来的 preview：版本号、宽高 1–64、调色板 ≤64 个合法 `#rrggbb`、
`c` 长度必须等于宽×高、字符必须在字母表内、索引不得越界、总大小 ≤8KB。
8 种非法输入都有测试覆盖（`npm run smoke` 第 7 节）。

前端自测：`node scripts/preview-selftest.mjs`（26 项断言 + 生成 `verify/preview-check.html`
做视觉核对）。

> 为什么绕开 R2：R2 虽然免费额度够，但要过一遍订阅结算（绑卡）、要建 bucket、
> 要维护一套 S3 凭证、还要处理图片跨域；而拼豆图纸本身就是色块，存索引更小也更清晰。
> 将来如果要存**导出的大图 / PDF / 原图**，再开 R2 传二进制。

## 接口一览

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| GET | `/api/health` | 否 | 健康检查 + D1 表清单 |
| POST | `/api/auth/register` | 否 | 邮箱 + 密码（≥8 位）→ token |
| POST | `/api/auth/login` | 否 | 邮箱 + 密码 → token |
| GET | `/api/auth/me` | 是 | 当前用户 + 权益 |
| POST | `/api/auth/logout` | 是 | 目前是无状态 JWT，服务端不存会话 |
| GET | `/api/projects` | 是 | 列表 + 当前套餐配额（带 preview，含缩略图） |
| POST | `/api/projects` | 是 | 新建（受 `maxProjects` / `maxBeads` 限制；可选 `preview` 缩略图） |
| GET | `/api/projects/:id` | 是 | 详情（含网格 JSON 和 preview） |
| PATCH | `/api/projects/:id` | 是 | 改名 / 改数据 / 改缩略图（只更新传了的字段，`preview: null` 可清空） |
| DELETE | `/api/projects/:id` | 是 | 删除 |
| GET | `/api/billing/plans` | 否 | 三档权益定义 |
| GET | `/api/billing/subscription` | 是 | 当前套餐 + 订阅历史 |
| POST | `/api/billing/grant` | 管理密钥 | 人工开通会员（`X-Admin-Key`） |
| POST | `/api/webhook/:provider` | 签名 | 支付回调（`X-Signature` = HMAC-SHA256 hex） |

## 换域名要改的地方

前端默认走**同源** `/api/*`（线上 Pages Functions 转发，开发时 next 转发到 `127.0.0.1:8787`），
所以**换前端域名不用改后端**。只有下面两种情况才需要动这里：

1. **想直连 Worker**（绕过 Pages Functions）：构建时设 `NEXT_PUBLIC_API_BASE=https://...`，
   并把该来源加进 `wrangler.jsonc` 的 `ALLOWED_ORIGINS`：

   ```jsonc
   "vars": { "ALLOWED_ORIGINS": "https://pindou-tuyang.pages.dev,https://你的域名,http://127.0.0.1:3000" }
   ```

   改完 `npm run deploy` 生效。这个变量只作用于**浏览器跨域**请求；走同源代理过来的请求
   没有 `Origin` 头，不受它影响。

2. **Worker 想挂自己的域名**（`api.xxx.com`）：必须整个 zone 在 Cloudflare 上（NS 指向
   Cloudflare），「只把子域名单独托管」是 Enterprise 功能。详见 `DEPLOYMENT.md`
   的「绑定腾讯云域名」一节。

## 已知限制

- **Workers Web Crypto 的 PBKDF2 迭代数上限是 100,000**，超过会直接抛错。
  代码里已按 100k 写死并做了夹取（`src/lib/auth.ts`）。要更强只能换 scrypt/argon2
  或改走邮箱验证码登录。
- `workers.dev` 域名在部分网络环境（尤其是挂了代理的国内机器）访问不稳。现在站点已经
  改成同源代理，**用户不直接访问它**，所以不再是上线阻塞项；但本机跑
  `npm run smoke`（默认打线上 workers.dev）时可能连不上，可先启动 `wrangler dev`
  再传 `http://127.0.0.1:8787`，或直接打 `https://pindou-tuyang.pages.dev`（走代理）。
- 缩略图存在 D1（`projects.preview`），`thumbnail_key` 字段留给将来接 R2 存大图时用，目前恒为 null。
- 免费额度：Workers 每天 10 万次请求，D1 每天 500 万行读 / 10 万行写。

### 审计后仍然「明确接受」的风险

2026-10-25 用 34 项对抗测试审过一轮，能修的 bug 都修了（见 `KNOWN-ISSUES.md` T-23）。
剩下这几项是**决定暂不处理**，不是没发现：

| 风险 | 影响 | 什么时候必须处理 |
|---|---|---|
| 登录没有速率限制 | 可被字典爆破（无内置限流，需 Durable Object/KV 计数或 Cloudflare WAF） | 上线收费前 |
| logout 不吊销 JWT | 旧 token 30 天内仍有效（无状态设计的固有代价） | 做「改密码 / 踢下线」时，用 `users.token_version` |
| webhook 无时间戳 | 可重放；已靠 `ON CONFLICT` 幂等兜底 | 接 Stripe 这类带时间戳的平台时 |
| 没有邮箱验证 / 找回密码 | 可用别人邮箱注册；用户丢密码就找不回 | 收费前必须补 |
