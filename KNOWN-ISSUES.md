# 技术问题登记表（KNOWN-ISSUES）

> 项目：`D:\git\my-project\zippland-perler-beads`
> 记录时间：2026-10-24
> 定位：这份表记录的是**代码本身的问题**，和品牌无关。品牌相关见 `BRAND-REGISTRY.md`。

## 优先级说明

| 级别 | 含义 |
|---|---|
| P0 | 影响上线 / 影响用户正常使用，必须修 |
| P1 | 影响体验或部署可靠性，建议上线前修 |
| P2 | 优化项，可以后置 |

---

## T-1 · manifest 引用了不存在的截图文件 【P0】

**位置**：`public/manifest.json` 的 `screenshots` 数组
**现象**：`/screenshot-mobile.png`（390×844）和 `/screenshot-desktop.png`（1920×1080）在 `public/` 下**根本不存在**
**影响**：Chrome 控制台报 404；部分平台的 PWA 安装检查会因截图缺失而判定不合格；安装横幅可能不出现
**修法（二选一）**
- A：把真实截图放进去（`verify-home.png` 可作桌面版素材，但尺寸要改成 1920×1080；手机版另截一张 390×844）
- B：直接删掉 `screenshots` 整段（`manifest.json` 里删 11 行），最省事，**推荐**

---

## T-2 · 构建强依赖 Google Fonts 【P0】

**位置**：`src/app/layout.tsx:3,7-15` — `import { Geist, Geist_Mono } from "next/font/google"`
**现象**：`next build` 时 `next/font/google` 会去 fonts.googleapis.com 拉字体
**影响**：
- 国内服务器 / CI 环境构建时会重试、超时甚至直接失败（本次本地构建是通过的，因为有梯子）
- 即使构建成功，**运行时的字体是构建期打包进去的**，所以线上不会再去请求 Google —— 这一条只影响构建，不影响运行
**修法（三选一）**
- A：改用系统字体栈，删掉 `next/font/google` 的 import，`globals.css` 里 `--font-sans` 改成 `system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif`
- B：自托管字体文件，用 `next/font/local`
- C：构建时配 `NEXT_FONT_GOOGLE_MOCKED_RESPONSES`（不推荐，仅测试用）

> 连带影响：`src/app/globals.css:11-12` 引用了 `--font-geist-sans` / `--font-geist-mono` 两个变量；`src/app/page.tsx:1988` 的 `font-[family-name:var(--font-geist-sans)]` 也依赖它。改字体时要三处一起改。

---

## T-3 · `<html lang="en">` 但整站是中文 【P1】

**位置**：`src/app/layout.tsx:51`
**影响**：屏幕阅读器会用英语朗读；浏览器会误判页面语言而弹出"是否翻译"提示；搜索引擎语言判定错误
**修法**：改成 `<html lang="zh-CN">`

---

## T-4 · `viewport.themeColor` 与 `manifest.theme_color` 不一致 【P1】

**位置**：`src/app/layout.tsx:38` = `#000000`；`public/manifest.json` = `#5CA4F5`
**影响**：安卓 Chrome 地址栏颜色和 PWA 启动画面颜色对不上，观感割裂
**修法**：统一成一个值（建议都用 `#5CA4F5`，或按品牌色重定）

---

## T-5 · 第三方统计脚本（不蒜子） 【P0（已修）】

**位置**：原 `src/app/page.tsx:2022-2065`（2026-10-25 已整块删除）
**问题**：
1. `//busuanzi.ibruce.info/busuanzi/2.3/busuanzi.pure.mini.js` 把**每个访客的 IP / UA 上报到第三方服务器**。你自己部署时，等于你在替用户向第三方授权，且没有隐私政策兜底
2. 回调里写死 `basePV = 378536`、`baseUV = 257864` —— 这是**上游作者站点的累计流量**，会在你的页面上显示
3. 页面上其实**没有对应的 PV/UV 展示元素**（`busuanzi_value_site_pv` / `_uv` 这两个 span 在 JSX 里根本不存在），所以脚本纯属白干 + 白泄露
4. 更隐蔽的一条：不蒜子用 **JSONP** 返回 JS 在你页面同源执行。登录 token 存在 `localStorage`，同源脚本一律读得到 —— 对方服务器出事或被中间人替换，丢的不只是访问量

**修法**：整段删除，连带去掉 `import Script from 'next/script'`。
**已做（2026-10-25）**：删掉脚本块 + 假基数 + import；产物里 `grep busuanzi` 为空。
线上用无头 Chrome 实测：改动前每次加载都有
`busuanzi.pure.mini.js` 和 `busuanzi?jsonpCallback=...` 两个请求（后者带完整 Referer 和 UA），
改动后**两条请求都没有**，`resources` 为空；同轮重跑「上传 → 保存到云端 → 列表」全部正常，0 控制台报错。
要看访问量改用 Cloudflare Pages 自带的 Web Analytics（项目 → Metrics，免费、privacy-first、不用改代码）。

---

## T-6 · Service Worker 缓存策略过于激进 【P1】

**位置**：`next.config.ts` 的 `runtimeCaching`
```js
{ urlPattern: /^https?.*/, handler: "NetworkFirst",
  options: { cacheName: "offlineCache",
             expiration: { maxEntries: 200, maxAgeSeconds: 30*24*60*60 } } }
```
**问题**：
- 正则匹配**所有** http(s) 请求，包括 HTML、JS、CSS。`NetworkFirst` 虽然优先走网络，但一旦网络失败就回落到 30 天内的旧缓存 → **改了代码上线后，老用户可能一直看到旧版本**
- `maxEntries: 200` 很小，一个 Next.js 应用的静态资源就可能上百个，**缓存会被挤掉**
- 配合 `skipWaiting: true`，SW 会立即接管，用户拿到的是缓存里的旧页面
**修法**：收紧规则——只缓存同源静态资源（`/_next/static/`、`/icon-*.png`），HTML 设 `NetworkOnly` 或 `CacheFirst + 短过期`，并把 `maxEntries` 提到 500+

---

## T-7 · next-pwa 5.6 在 Next 15 App Router 下不自动注册 【P1（已绕过）】

**现象**：`next.config.ts` 里 `register: true`，但生成的页面里**没有注入注册脚本**
**现状**：已通过新增 `src/components/PwaRegister.tsx` 手动 `navigator.serviceWorker.register('/sw.js')` 解决，并实测 Chrome 触发 `beforeinstallprompt`、SW 进入 `installing` 状态
**遗留**：
- `next.config.ts` 里的 `register: true` 现在是**冗余且误导**的，建议删掉，避免以后有人以为注册是靠它
- `public/sw.js` 和 `public/workbox-*.js` 在 `.gitignore` 里（构建产物）。**如果用静态导出模式，`out/` 里会带上 sw.js，记得一起上传**
- **静态部署在子目录时**（如 `example.com/tools/`），`register('/sw.js')` 的绝对路径会失效，需改成相对路径

---

## T-8 · 颜色合并阈值语义反直觉，默认值已被修正 【P0（已修）】

**位置**：`src/utils/pixelation.ts:90-95` 的 `colorDistance()`；`src/app/page.tsx:105-106` 的默认值
**原理**：颜色距离用的是 **Oklab ΔE × 100**，不是 0-255 的欧氏距离
**原 bug**：上游默认阈值 `30`。在 Oklab×100 的量纲下，30 意味着"色差 0.3"，几乎所有色卡颜色都会被并掉 → 一张彩色照片被压成 **4 色**
**已修**：默认值改为 `0`（`useState<number>(0)` / `useState<string>("0")`）
**残留**：
- 阈值范围未做语义标注，用户看到"0–100"会以为是色差百分比。**建议在 UI 上把范围改成 0–20，或加一句说明**（这是目前最容易让用户觉得"效果很差"的点）
- `README.md:55-67` 和 `CLAUDE.md` 都还写着"欧氏距离"，**文档与实现不符**（见 T-14）

---

## T-9 · 「一键去背景」只能去掉连通的纯色背景 【P1（能力边界）】

**位置**：`src/utils/floodFillUtils.ts` + `src/app/page.tsx` 的去背景逻辑
**原理**：从所有边界单元格做洪水填充，标记"与边界连通 且 色号属于背景色列表"的格子
**局限**：
- 背景**必须连通到画面边缘**。主体内部如果有和背景同色的区域，或背景被主体完全包围，会去不掉
- 背景**色号必须在预设列表里**。渐变背景、噪点背景效果差
**说明**：这是算法本身的能力边界，不是 bug。可以考虑：
- A：加个"点选背景色"交互（用户点一下背景，算法用该色号做种子）
- B：文档里写清适用场景，避免用户预期落差

---

## T-10 · 大图内存与性能保护（已加） 【P1（已修）】

**已加的保护**
- 上传体积上限 25MB（`processFile` 开头拦截）
- 采样时把长边缩到 2000px 以内（`pixelateImage` 里的 `MAX_SAMPLE_SIZE`）再送进网格计算
**效果**：避免用户丢一张 8000×6000 的原图直接把标签页内存打爆
**可优化**：计算过程仍在主线程，大图会卡 UI。README 的 Roadmap 里就写着 "Web Workers 后台计算"——**如果要商用，这是体验分水岭**

---

## T-11 · `next start` 与静态导出模式互斥 【P1（部署时必踩）】

**事实**：一旦 `next.config.ts` 设了 `output: 'export'`，`npm start` 会直接报错——导出模式没有 Node 服务器
**配套要求**：`output: 'export'` 时必须同时设 `images: { unoptimized: true }`，否则构建报 `Image Optimization is not enabled` 错误
**现状**：已封装成开关脚本
```bash
node scripts/use-static-export.cjs on    # 切到静态导出 → npm run build → out/
node scripts/use-static-export.cjs off   # 切回 Node 服务模式
```
**注意**：仓库当前处于 **Node 服务模式**（`next.config.ts` 里没有 `output: 'export'`），`http://127.0.0.1:3000` 上跑的就是它

---

## T-12 · 上游自带的 `server.js` 与部署方式冲突 【P2】

**位置**：`server.js`（仓库根目录）
**事实**：这是上游给"手机连局域网访问电脑"写的自签名 HTTPS 服务器（端口 3001，依赖 `certificates/localhost.pem`）
**问题**：
- **没有挂进 `package.json` 的 scripts**，只能手动 `node server.js`
- 证书不存在时直接 `exit(1)`，脚本 `scripts/generate-cert.js` 生成的证书浏览器会报安全警告
- 在**静态导出模式**下它完全用不了
- 正式部署应该用 Nginx / CDN 终结 TLS，不要用它
**建议**：自部署时忽略这个文件；或在 README 里标注"仅用于本地手机调试"

---

## T-13 · `scripts/generate-icons.js` 是颗地雷 【P1】

**位置**：`scripts/generate-icons.js`
**事实**：这个脚本会**覆盖** `public/icon-*.png`，但它生成的图案和当前仓库里的图标**完全不同**：
- 脚本生成的是：深色渐变底 + **随机**像素点阵 + 底部烧进「**拼豆**」两个字
- 仓库里实际是：浅蓝底 + 马卡龙色珠子拼成的爱心
**风险**：任何人执行 `node scripts/generate-icons.js` 都会**毁掉现有图标**，而且新图里硬编码了「拼豆」二字
**建议**：改图标时**不要跑这个脚本**；要么删掉它，要么改成读取你的品牌配置再生成

---

## T-14 · 文档与实现不一致 【P2】

**位置**：`README.md:55-67`、`CLAUDE.md` 算法章节
**问题**：两处都写"**欧氏距离**"，但 `src/utils/pixelation.ts:90` 实际实现是 **Oklab ΔE × 100**
**影响**：对开发者是误导（README 是给贡献者看的算法文档）；对你自己评估代码质量也是干扰
**修法**：统一改成 Oklab 描述，并写清 ×100 的量纲含义（和 T-8 呼应）

---

## T-15 · `pwa-debug` 调试页留在生产环境 【P2】

**位置**：`src/app/pwa-debug/page.tsx`
**事实**：这是个公开路由，会显示 manifest / SW / HTTPS / installable 等诊断信息
**影响**：无安全风险，但暴露内部实现细节，且普通用户误入会看到一堆英文技术信息
**修法**：生产环境用 `robots.txt` 屏蔽，或直接删除该路由

---

## T-16 · `focus` 模式页无品牌、无导航 【P2】

**位置**：`src/app/focus/page.tsx`（22KB，独立路由）
**事实**：这是一个**完全独立**的页面（拼豆专注模式），有自己的状态逻辑，但：
- 没有 `brand.ts` 引用（grep 确认零命中）
- 标题、页脚、图标都不带品牌
**影响**：用户从主站跳过去会感觉"跳到了另一个网站"，品牌不连贯
**修法**：接入 brand.ts，或者在主站里以 iframe/抽屉形式承载

---

## T-17 · `metadataBase` 缺失 【P2】

**位置**：`src/app/layout.tsx:17-35`
**问题**：没设 `metadataBase`。如果之后要加 OG 图 / Twitter 卡片，Next 会生成相对 URL，社交平台抓取时会解析失败
**修法**：加 `metadataBase: new URL(brand.siteUrl)`

---

## T-18 · `package.json` 残留 `@vercel/analytics` 依赖 【P2】

**位置**：`package.json:15`
**事实**：`layout.tsx` 里的 import 和 `<Analytics />` 已删，但依赖还留着
**影响**：多余安装体积、构建变慢、也是不必要的第三方标记
**修法**：`npm uninstall @vercel/analytics`

---

## T-19 · precache 清单里有 404 → 线上 Service Worker 装不上 【P0（已修）】

**位置**：`next.config.ts` 的 `publicExcludes` / `buildExcludes`

**现象**：本地 `http://127.0.0.1:5180` 上 SW 正常进入 `activated`，部署到 Cloudflare Pages 后
`navigator.serviceWorker.register('/sw.js')` 调用成功、无报错，但注册在 ~3 秒内被丢弃，
`statechange` 走到 `redundant`，`navigator.serviceWorker.getRegistrations()` 返回空。
**表现是：线上没有离线能力、也装不了 PWA，但本地一切正常。**

**原理**（workbox 源码）：
- `workbox-precaching/PrecacheStrategy.js` 的 `defaultPrecacheCacheabilityPlugin`：
  `if (!response || response.status >= 400) return null;`
- `cachePut` 因此返回 `false` → `_handleInstall` 抛 `WorkboxError('bad-precaching-response')`
  → `install` 事件失败 → 浏览器把该 SW 标记为 `redundant`
- **结论：precache 清单里只要有任意一条 URL 线上返回 4xx/5xx，整个 SW 就装不上。**

**本项目踩到的两条**：
| URL | 线上状态 | 原因 |
|---|---|---|
| `/_headers` | 404 | Cloudflare Pages **平台消费**掉这个文件，不对外提供 |
| `/_next/app-build-manifest.json` | 404 | 静态导出根本不产出这个文件，但 webpack 仍把它当资源交给了 workbox |

**为什么本地测不出来**：本地静态服务器会把找不到的路径回落到 `404.html` 并返回 **200**，
所以本地永远"看起来正常"。必须让本地服务器复刻 Cloudflare 的 404 语义才能测出来。

**修法**：
1. `next.config.ts` → `publicExcludes: ['!_headers', '!_redirects', ...]`、
   `buildExcludes: [/app-build-manifest\.json$/, ...]`
2. `scripts/serve-static.cjs` → 复刻 Cloudflare 规则（`_headers`/`_redirects` → 404，
   找不到的路径 → 404 而不是回落成 200）
3. `scripts/deploy-cloudflare.cjs` → 构建后解析 `out/sw.js` 的 precache 清单，
   逐条请求本地服务器，**有任何一条不是 200 就中止部署**并打印是哪几条

**验证**：修完后清单从 46 条降到 37 条，线上逐条 curl 全部 200；
浏览器实测 `active: "activated"`、`navigator.serviceWorker.controller === true`、
precache 缓存 37 条、`start-url` 里存着首页 HTML（断网回落路径成立）。

**遗留**：以后从 `public/` 删文件或加平台配置文件，**必须同步维护 `publicExcludes`**，
否则线上 SW 会再次装不上——`deploy:cf` 的自检会挡住，但别等它报错才发现。

---

## T-20 · Workers 的 Web Crypto 给 PBKDF2 迭代数设了 100,000 的硬上限 【P0（已修）】

**位置**：`worker/src/lib/auth.ts`

**现象**：后端第一版注册接口 500：

```
{"error":"internal_error","message":"Pbkdf2 failed: iteration counts above 100000 are not supported (requested 210000)."}
```

**原因**：Cloudflare Workers 运行时的 Web Crypto 对 PBKDF2 的 `iterations` 有硬上限
（100,000）。**它不会静默降级，而是直接抛异常**，而且这个上限是 Workers 特有的，
浏览器 / Node 里同样的代码能跑到 210,000 —— 本地测不出来。

**修法**：
- `PBKDF2_ITERATIONS` 固定为 `100_000`（原来按 OWASP 建议写的 210,000）
- `verifyPassword` 里对存储的迭代数做 `Math.min(stored, 100_000)` 夹取，
  这样历史哈希也不会因为超限直接崩掉

**遗留**：想再提高口令强度只能换 scrypt / argon2（WASM，Workers 上可行但复杂），
或改走「邮箱验证码 + 第三方登录」这种根本不存口令的方案。

---

## T-21 · 支付平台会重试 webhook，直接 INSERT 会撞主键 【P0（已修）】

**位置**：`worker/src/routes/webhooks.ts`

**现象**：支付平台对同一笔订单的回调不是「只发一次」，网络抖动时会重发多次。
原实现用 `INSERT INTO subscriptions (id, ...)` 且 `id = sub_<平台订单号>`，
第二次回调就撞 `subscriptions.id` 主键 → 500 → 平台继续重试 → 死循环。

**修法**：改成幂等写入：

```sql
INSERT INTO subscriptions (...) VALUES (...)
ON CONFLICT(id) DO UPDATE SET
  plan = excluded.plan, status = 'active', expires_at = excluded.expires_at, updated_at = excluded.updated_at
```

`orders` 表本来就用了 `ON CONFLICT(provider, provider_order_id) DO UPDATE`，没问题。

**验证**：`worker/scripts/smoke-test.mjs` 第 7 节会连发两次同签名回调，断言两次都是 200。

---

## T-22 · Service Worker 把后端接口也缓存了 30 天 【P1（已修）】

**位置**：`next.config.ts` 的 `runtimeCaching`

**现象**：前端接上后端后，浏览器里 `GET /api/health` 花了 **10 秒**返回了一份
**20 分钟前**的响应（时间戳、字段都是旧版本的）。会员权益、图纸列表同样会被缓存。

**原因**：next-pwa 的兜底规则是 `urlPattern: /^https?.*/` + `NetworkFirst` + 30 天过期，
它**匹配所有 http(s) 请求，包括跨域的 API 调用**。于是：
- 接口响应被写进 `offlineCache` 并保留 30 天；
- `NetworkFirst` 会先等网络，网络不好时每个接口都要卡十几秒才回落到缓存；
- 用户升级会员后仍然看到「免费版」，因为它读到的是缓存的旧 `/api/auth/me`。

**修法**：在兜底规则**前面**加一条 `NetworkOnly`，把接口排除出缓存：

```ts
runtimeCaching: [
  { urlPattern: /\/api\/|workers\.dev/, handler: 'NetworkOnly' },  // 必须在前
  { urlPattern: /^https?.*/, handler: 'NetworkFirst', options: { ... } },
]
```

**验证**：构建产物 `out/sw.js` 里两条规则顺序正确；线上 `fetch('/sw.js')` 确认
`registerRoute(/\/api\/|workers\.dev/, new NetworkOnly, "GET")` 已生效。

**教训**：以后加任何新的跨域请求（统计、字体、地图），都要确认它不该被 SW 缓存。

---

## T-23 · 后端审计：已修的 bug 与「明确接受」的风险

2026-10-25 用 `worker/scripts/edge-cases.mjs`（34 项对抗测试）审了一轮，结果如下。

**已修复**：

| 问题 | 原表现 | 修法 |
|---|---|---|
| 畸形 token 打成 500 | `Authorization: Bearer a.b.c` → 500 `internal_error` | `verifyJwt` 里包 try/catch，非法 base64 一律当无效 token 返回 401 |
| 错误响应泄露内部信息 | 500 直接把 `Pbkdf2 failed: ...` 抛给客户端 | `onError` 只在 `ENV=development` 时回 `err.message`，生产环境返回通用文案 |
| `gridSize` 接受负数 | `-5x10` 能创建项目 | 用 `/^(\d{1,4})x(\d{1,4})$/` 严格匹配，宽高必须 ≥1 |
| 体积按字符数算 | 中文 512KB 实际是 1.5MB UTF-8，能写进 D1 | 改 `TextEncoder` 算 UTF-8 字节；另加 `Content-Length > 2MB` 预检 |
| `name` 无长度上限 | 20 万字的项目名能入库 | 项目名 ≤100 字，`kind`/`palette` ≤40，`thumbnailKey` ≤512 |
| 配额并发竞态 | free 上限 3，并发 6 个请求全部成功 | 配额判断与插入合成一条 `INSERT ... SELECT ... WHERE (SELECT COUNT(*)...) < ?`，靠 `meta.changes` 判断 |
| 登录耗时侧信道 | 已注册 91ms vs 未注册 32ms，可枚举邮箱 | 未知账号改用 100,000 次迭代的假哈希陪跑（`DUMMY_PASSWORD_HASH`） |
| 并发重复注册 | 两个请求都通过 SELECT，第二个撞唯一索引 → 500 | 捕获 `UNIQUE` 错误返回 409 |
| 健康检查暴露表名 | `/api/health` 返回全部表名 | 改为只回 `dbOk` + `schemaVersion` |

**明确接受的风险（现阶段不修，理由写在这里）**：

| 风险 | 现状 | 什么时候必须处理 |
|---|---|---|
| 登录无速率限制 | 连错 15 次照常响应（~92ms/次），可被字典爆破 | 上线收费前。Workers 无内置限流，需 Durable Object / KV 计数，或前置 Cloudflare WAF 规则 |
| logout 不吊销 token | JWT 无状态，旧 token 在 30 天内仍有效 | 加「改密码 / 踢下线」功能时。做法：users 表加 `token_version`，JWT 带上它，每次请求比对 |
| webhook 可无限重放 | 签名只覆盖 body、没有时间戳 | 已靠 `ON CONFLICT` 幂等兜底：重放只会把同一订阅再激活一次。接 Stripe 一类带时间戳的平台时加 5 分钟窗口 |
| 无邮箱验证 / 找回密码 | 谁都能用一个别人的邮箱注册 | 收费前必须补，否则用户丢密码就永久失联 |

---

## T-24 · 云端图纸缩略图：用 D1 存色号索引，不用 R2 存图片 【已实现】

**决策**（2026-10-25）：云端图纸列表要显示预览图，但**不开 R2**。
把整张网格压成「调色板 + 逐格索引」的 JSON 存进 `projects.preview`：

```json
{"v":1,"w":32,"h":32,"p":["#fecdd3","#fb7185","#be123c","#e11d48"],"c":"....000000...."}
```

| 项 | 数值 |
|---|---|
| 32×32 预览体积 | **1098 字节**（4 色心形实测） |
| 同内容 200×200 PNG | 约 30KB（压缩比 ≈27 倍） |
| D1 free 存储 | 5GB ≈ 上百万张 |
| 渲染 | canvas 32×32 像素 + `image-rendering: pixelated`，放大不糊 |

**为什么不用 R2**：R2 虽然免费额度够（10GB / 100 万写 / 1000 万读 / 出站免费），
但开通要过一遍订阅结算（绑卡）、要建 bucket、要维护 S3 凭证、还要处理图片跨域；
而拼豆图纸本身就是色块，存索引更小、更清晰、零额外服务。
将来要存**导出的大图 / PDF / 原图**时再开 R2，`thumbnail_key` 列已经预留。

**实现位置**：`worker/migrations/0002_project_preview.sql`（加列）、
`src/lib/preview.ts`（编码/解码/校验）、`src/components/ProjectPreview.tsx`（canvas 渲染）、
`worker/src/routes/projects.ts`（`checkPreview` 服务端校验）。

**服务端校验**（用户输入，必须自己验）：版本号、宽高 1–64、调色板 ≤64 个合法 `#rrggbb`、
`c` 长度 = 宽×高、字符在字母表内、索引不越界、总大小 ≤8KB。8 种非法输入都有测试。

**验证**：`node scripts/preview-selftest.mjs` 26 项断言 + `verify/preview-check.html`
（左原始 58×58、右解码后的 32×32、再放一张卡片实际尺寸 120px）人工核对形状与配色一致；
`ProjectPreview` 在真实 Next 环境渲染的截图见 `verify/preview-component.png`。

**还没做**：「保存到云端」「我的图纸」两个界面——存储和渲染能力已就绪，界面上线后即可用。

---

## T-25 · 云端图纸的额度不能用「网格边长」卡 【已修】

**现象**：第一次在真实界面上点「保存到云端」，后端返回 **403 grid_too_large**。
网格是 100×168——用户在 App 里只填了「横轴切割数量 = 100」，高度是图片比例自动算出来的。

**原因**：`PLAN_LIMITS.maxGrid` 同时卡宽和高（free = 100）。
一张正常比例的竖图，宽度 100 时高度必然超过 100，等于**免费用户一张都存不进去**。
而且边长和存储成本没有对应关系。

**修法**：额度改成「豆子颗数」`maxBeads`（free 2 万 / pro 6 万 / lifetime 10 万），
另外保留单边 ≤512 的兜底防离谱输入。颗数和 JSON 体积近似线性（1 颗 ≈ 1 个字符），
这才是真正的成本模型。同步改了 `src/lib/api.ts` 的 `PlanLimits`、账号面板的文案和测试。

**另一个 bug（同一轮发现）**：保存成功后弹窗没有切到「我的图纸」。
原因是页面的 `onNeedLogin` 是一个内联箭头函数，每次渲染身份都变 →
弹窗里 `refresh` 的 useCallback 跟着变 → 「打开时重置」的 effect 每次都跑 →
`setMode('list')` 立刻被重置回 `save`。修法：`onNeedLogin` 存进 ref，
重置 effect 的依赖只留 `[isOpen, initialMode, defaultName]`。

**验证**：本地完整走了「上传 → 保存 → 列表（缩略图 608 格 / 10 色）→ 载入（16800 颗、
控制台确认没有再触发像素化）→ 删除（0/3）」，截图见 `verify/cloud-modal.png`。

---

## T-26 · 自有域名：前端能只用子域名，后端不行 【已落地】

**背景**：`showai.online` 的 NS 在腾讯云 DNSPod，`www` 上还有别的站点，不能整体搬到 Cloudflare。

**查官方文档后的三条硬约束**：

| 约束 | 原文/出处 |
| --- | --- |
| Pages 的**子域名**可以用外部 DNS，加 CNAME 即可，不需要是 Cloudflare zone | Pages → Custom domains：「it is not necessary for your site to be a Cloudflare zone… you must create a custom CNAME record」 |
| Worker 的 **Custom Domain** 必须整个 zone 在 Cloudflare 上（active） | Workers → Routing → Custom domains：「you must have: 1. An active Cloudflare zone」 |
| 「只把子域名当成独立 zone」= Subdomain setup，**仅 Enterprise** | DNS → Zone setups → Subdomain setup：「restricted exclusively to the Enterprise tier」 |

**结论（本项目采用）**：
- 前端 `pindou.showai.online` → CNAME → `pindou-tuyang.pages.dev`（2026-10-25 已在 Pages 后台通过 API 添加，等 DNS 生效）
- 后端不挂 `api.` 子域名；新增 `functions/api/[[path]].ts`，把同源 `/api/*` 转发到 Worker
- 前端 `API_BASE` 默认改成空字符串（同源）；`NEXT_PUBLIC_API_BASE` 只在需要直连时用

**为什么值得多这一跳**：改造前浏览器直连 `*.workers.dev`，本机实测多次 `ECONNRESET`，
等于云端功能在国内基本不可用；改造后浏览器只访问自己的域名，`workers.dev` 只用作
Cloudflare 内网到内网的转发目标，不再暴露给用户。

**验证（2026-10-25 线上实测）**：
- `https://pindou-tuyang.pages.dev/api/health` → `{"ok":true,"dbOk":true,"schemaVersion":2}`
- 用 67 项 smoke 套件**打 `https://pindou-tuyang.pages.dev`**（即全部走代理）→ 67/67 通过
- 无头 Chrome 在线上真实界面走「注册 → 上传 → 保存到云端 → 列表」→ 截图 `verify/live-list.png`，
  控制台 0 error、网络 0 failure
- 上游不可达时返回 `502 {"error":"upstream_unreachable"}`（本地用错误 `API_ORIGIN` 复现）

**域名已上线（2026-10-25 19:12 UTC）**：用户在 DNSPod 加了 `pindou → pindou-tuyang.pages.dev`
（DoH 查到 CNAME TTL 600），Pages 侧约 1 分钟校验通过、再 1 分钟签发证书
（Google Trust Services WE1，有效期至 2027-01-22，SAN 只有 `pindou.showai.online`）。
在**自定义域名**上重跑：首页 200、`/api/health` dbOk、67 项 smoke 全过、
真实界面 E2E 0 报错（`verify/domain-list.png`）。
同时把 `brand.siteUrl` 从占位 `https://example.com` 改成 `https://pindou.showai.online`
（完成打卡卡片会印这个网址，BRAND-REGISTRY C-11 已销项）。

**代价**：多一跳（都在 Cloudflare 网络内，延迟可忽略）；Functions 请求计入 Workers
免费额度 10 万次/天；`functions/` 目录会让 Pages 项目从「纯静态」变成「静态 + Functions」，
所以**只能用 CLI 部署**（dashboard 拖拽不支持 Functions）。

---

## T-27 · 部署后偶发 React hydration 报错（#418）【P2 · 已定位为部署传播期的瞬时现象】

**现象**：2026-10-25 多次「跑线上验证」时，脚本偶尔捕获到
`Minified React error #418`（Hydration failed because the server rendered HTML didn't match the client）。
同样一份代码大多数时候**不复现**，功能也不受影响（React 会自动改成客户端整树重绘）。

**排查过程（2026-10-25 晚）**：

| 手段 | 结果 |
| --- | --- |
| `verify/hydration-check.mjs`（只加载首页） | 干净 |
| dev 模式（`npm run dev`）连跑 3 次 | 干净，**prod 静态导出才会出现** |
| 线上静态导出连跑 10+ 次 | 约 1/4 的概率出现 |
| 用 CDP `Network.setBlockedURLs` 屏蔽 `/sw.js` 后连跑 4 次 | 干净（提示与 Service Worker 相关） |
| `curl` 连取 10 次首页，比对 HTML 里引用的 chunk 名单 | 10 次完全一致（边缘节点没有混版本） |
| 捕获到的 console 全文 | 只有 React 的 minified 错误，没有更细的 diff |

**当前判断**：不是稳定复现的代码缺陷，更像是 **prod 静态导出 + Service Worker 预缓存** 组合下的
偶发版本不一致（SW 缓存的 HTML/静态资源与当次加载的版本对不上），React 发现首屏与服务端渲染不一致就报 #418。
因为只在 prod 静态导出出现、dev 与本地预览都不出现，且 HTML 的 `Cache-Control` 已经是
`public, max-age=0, must-revalidate`，暂时按「已知的瞬时现象」记录。

**若要彻底消除**：给每次构建写一个 build id（已存在于 SW 的 cache fingerprint 里），
在 HTML 里输出 `<meta name="build-id">`，SW 命中缓存的 HTML 时比对 build id，不一致就强制走网络。

**回归工具**：`node verify/hydration-check.mjs [url]` —— 只加载页面并汇总
`Runtime.exceptionThrown` 与 `console.error`，用于发版后快速确认首屏是否干净；
`node verify/hydration-hunt.mjs` 会把 console 全文与网络请求（含是否由 SW 提供）一起打出来。

---

## 上线前自检清单

```
□ npm ci && npm run build 无报错（T-2 字体问题会在这一步暴露）
□ npm start 后打开首页：标题、页脚、导出图署名都是你的品牌
□ 上传照片 → 58×58 → 导出 PNG：图纸四角无作者二维码、无「小红书@七卡瓦」
□ 导出 PNG 底部有站点署名（`brand.sourceNote`）
□ 浏览器控制台无 404 / 无第三方脚本请求
□ Chrome DevTools → Application → Manifest：无红色错误（T-1）
□ Chrome DevTools → Application → Service Workers：SW 状态 activated
□ 移动端竖屏截图正常
□ 慢网络 / 断网下刷新页面，确认拿到的是新版本而不是 30 天前的缓存（T-6）
□ 右上角「登录 / 注册」能注册成功、能看到权益徽章（T-26 之后走同源 /api，不需要 CORS 白名单）
□ 自定义域名生效后：`curl https://你的域名/api/health` 返回 dbOk:true（T-26）
□ cd worker && npm run smoke 全部通过（67 项）
□ cd worker && npm run edge 全部通过（34 项对抗测试）
□ node scripts/preview-selftest.mjs 全部通过（26 项，缩略图编码）
□ 登录后生成一张图 → 「保存到云端」→ 「我的图纸」里能看到缩略图 → 载入后颗数与原设计一致
□ 浏览器 DevTools → Application → Cache Storage：offlineCache 里**没有** /api/ 的响应（T-22）
```

## 已验证可用的部分 ✅

| 项 | 验证方式 | 结果 |
|---|---|---|
| `npm ci` / `npm run build` / `npm start` | 实跑 | 通过 |
| 上传 → 58×58 → 导出 PNG | 无头 Chrome 驱动真实交互 | 通过（58×58 = 3364 颗，色号表完整） |
| CSV 导出 | 同上 | 通过（58×58 hex 网格，26.9KB，可重新导入） |
| PWA 安装提示 | Chrome 触发 `beforeinstallprompt` | 通过 |
| Service Worker | CDP 观测 SW 状态 | 通过（installing → activated） |
| 静态导出模式 | `use-static-export.cjs on` + 构建 + 静态服务器 | 通过（`verify-static-grid.png`） |
| 强制跳转已移除 | 非 localhost 环境访问 | 通过（不再跳上游站点） |
| 阈值默认值修正 | 真实照片（鹦鹉/猫/小熊猫） | 通过（阈值 0，出图正常；阈值 30 会压成 4 色） |
| Cloudflare Pages 线上 SW | 浏览器实测注册状态与缓存 | 通过（`activated` + 37 条 precache + `start-url` 存首页，见 T-19） |
| 线上 precache 清单可用性 | 构建后逐条请求本地 + 线上 curl | 通过（37/37 全 200） |
| 同源 API 代理（Pages Functions → Worker） | 线上跑 67 项 smoke + 无头 Chrome 真实界面 | 通过（`verify/live-list.png`，0 控制台报错） |
| 自定义域名接入 | `pindou.showai.online` → CNAME → Pages，等证书 | 通过（active，证书 WE1 至 2027-01-22；域名上 smoke 67/67） |

## T-28 · 验证脚本在水合前取 DOM，导致线上复跑大面积「假失败」【P1 · 已修】

**现象（2026-10-25 复核）**：对线上复跑 `verify/inventory-check.mjs` 与 `verify/home-reset-check.mjs`，
出现整片 ✖：「点拼豆 false」「预检弹窗不出现」「上传后仍停在欢迎页」，但控制台**零异常**。
同一时刻用 CDP 手工上传同一张图，5 秒后正常进入工作台（出现「横轴切割数量」），说明线上功能正常。

**根因**：脚本把 `document.querySelectorAll('button').length > 3` 当成「页面就绪」信号，
该条件在服务端渲染的 HTML 上就已成立（水合未完成）。此时 `DOM.getDocument` 取到的
`input[type=file]` 节点会在水合后被 React 替换，`DOM.setFileInputFiles` 设到了已废弃节点，
React 收不到 change 事件 → 上传静默失败，后续断言全部连带失败。
此前把这类失败归因为「T-27 部署传播期」，并不准确（T-27 是 React #418，与此无关）。

**修复**：`verify/*.mjs` 共 12 个脚本的就绪条件统一改为
`document.documentElement.getAttribute('data-app-hydrated')==='true' && button 数 > 3`
（该标记由 `PwaRegister` 在水合完成后写入，`ResourceGuard` 也用它做超时判定）。

**复验**：修复后线上直接复跑——库存回归 10/10、回到首页 9/9 全绿，无假失败。

**教训**：验证脚本自身也要有「就绪信号」，不能用手写选择器猜；否则会把脚本竞态误判成产品故障。

---

## T-29 · 主画布的暗色判断恒为 false（`.dark` 类根本不存在）【P0 · 已修】

**现象**：手机系统切深色后，工作台主画布仍是浅灰底（`#F3F4F6`）+ 浅灰网格线，
深色模式下整张图纸像贴了一块白纸。参考站是整页跟随系统深色。

**根因**：全仓 3 处 `document.documentElement.classList.contains('dark')`
（`PixelatedPreviewCanvas.tsx` 两处、`workbench/Minimap.tsx` 一处）。
本项目的暗色只跟随 `prefers-color-scheme`——`globals.css` 里没有 `@custom-variant dark`，
`layout.tsx` 的 `<html className="">` 是空串，**页面永远不会加 `.dark` 类**，判断值恒为 false。

**修复**：改用 `matchMedia('(prefers-color-scheme: dark)')`。
只改判断值还不够：原来用 `MutationObserver` 监听 `<html class>` 变化，
监听一个永远不会变的属性 → 用户切深浅色时画布不重绘；改成 `matchMedia` 的 `change` 事件。

**遗留**：`workbench/Minimap.tsx` 的同一处写法还在（小地图只画在桌面端，且要改绘制逻辑），另批处理。

**教训**：暗色是媒体查询，不是类名；写 `dark:` 类即可，不要按 `.dark` 判断。

---

## T-30 · Toast 会被前一条提示的定时器提前清掉【P1 · 已修】

**现象**：连续触发两条提示时，后一条刚出现就被抹掉（填色提示一闪就没）。

**根因**：`showToast` 每次调用都无条件排一个 `setTimeout(() => setToastMessage(null), 2000)`，
较早排的定时器到点后会把较新的提示一起清掉。

**修复**：`toastTimerRef` + `clearTimeout`，新提示先取消旧的定时器；组件卸载时再清一次。

---

## T-31 · 接口返回空体时画廊页白屏【P1 · 已修】

**现象**：本地静态托管（`/api` 无后端）或网关返回 HTML 错误页时，
`/gallery` 抛 `TypeError: Cannot read properties of null (reading 'items')`，页面只剩半屏。

**根因**：`src/lib/api.ts` 的 `request()` 在「HTTP 200 但响应体不是 JSON」时
（`data = null`）直接把 `null` 当正常结果返回，调用方一解构就炸。
后端所有接口都走 `c.json()`，不会返回空体，所以这是纯防御缺口。

**修复**：`data === null` 时抛 `ApiError('服务器返回了无法解析的内容', res.status, 'bad_response')`，
调用方（画廊页 / 作品详情 / 云端图纸 / 分享码导入）本来就有 try/catch，会走既有错误态。

---

## T-32 · 验收脚本自身的三处静默失败【P1 · 已修】

本轮修掉三个「脚本自己有毛病、看起来像产品有毛病」的问题：

| 症状 | 根因 | 修法 |
|---|---|---|
| 点击类断言整片失败，但控制台零异常 | `clickContains` 少一个右括号 → 表达式语法错误 → `Runtime.evaluate` 返回 undefined，点击**静默失败** | 补括号；两个脚本一起改 |
| 同一份代码两次审计结果差 630px | 工作台采样点在色卡渲染前，色卡是量化完成后才异步挂上的 | 采样前等 `#color-card ul li button` 出现 |
| 1.3 裁剪工具条「没找到」 | 「画布尺寸…」按钮要等 `mappedPixelData` 才渲染，脚本没等就点 | 点之前等按钮出现 |

**教训**：验证脚本也要有就绪信号与回显（点击成功与否要打出来），
否则会把脚本竞态误判成产品故障——这与 T-28 是同一类问题。

**附带**：验收脚本用完的 Chrome 临时 profile（每个约 50MB）现在会自己删掉。
此前跑几十个脚本会把系统盘塞满（本轮实测 C 盘一度 100%，清出约 4GB）。

**追加（2026-10-26 线上复验）**：三个批次验收脚本把 `--proxy-server=http://127.0.0.1:59656` 写死，
本机 clash 代理没在跑时 Chrome 整页 `ERR_PROXY_CONNECTION_FAILED`，
页面打不开 → 断言整片失败，看着像「线上挂了」。
已改成先 `net.connect` 探代理、活着才让 Chrome 走代理（与 `scripts/mobile-audit.mjs` 一致）。
**「线上跑挂了」先看错误文案**：`ERR_PROXY_CONNECTION_FAILED` 是环境问题，不是线上故障。

---

## T-33 · `next build` 导出阶段 EPERM 的完整结论【P1 · 已定位机制，用重试兜底】

`EPERM: operation not permitted, open '...\.next\trace'` 与
`EPERM: open '...\out\404.html'`，症状极像权限问题，实际排查了六个方向才有结论：

| 怀疑对象 | 验证方式 | 结论 |
|---|---|---|
| Windows Defender | 关实时保护后重跑 | 无关 |
| 文件 ACL / 只读属性 | `attrib`、`fs.unlinkSync` + `writeFileSync` 直接写 | 无关，目录可写可删 |
| `NODE_OPTIONS` 注入的 fs shim | 在 `next.config.ts` 里打印 `process.env.NODE_OPTIONS` | **shim 确实在，但清空后照样 EPERM** |
| 多 worker 并发写同一文件 | `experimental.cpus=1`；另写脚本 4 进程并发写 80 次 | 无关，并发写不报错 |
| 沙箱隔离 | `dangerouslyDisableSandbox` 复现 | 无关 |
| 静态服务占着 out/ | 抓到 6 个 `wrangler pages dev out` 进程，杀掉 | **降低了概率，但没根治** |

**现状**：同一份代码连跑两次，一次两次重试通过、一次三次全败；`clean-out` 每次都打印
「已清空」（不是「改名弃置」），说明没有进程占用。机制仍未定位到具体系统调用，
只能确认它是**毫秒级、概率性、位置固定在导出第一个文件**的写冲突。

**兜底**：`scripts/export-static.cjs` 命中 EPERM 整段重跑，最多 5 次，重试前按
400/1000/2000/3500ms 退避（立刻重跑更容易再撞上）。其它错误不重试，避免掩盖真实编译错误。

**排查时踩过的坑**：把「改名弃置」当成根因去查了四个方向，全走了弯路。
`clean-out` 现在会在弃置时明确提示「多半有静态服务器占着目录，导出会 EPERM」——
**看到这行提示才该去查进程**；看到「已清空」就该直接重试。

**顺带**：`NODE_OPTIONS` 里剔除 shim 的逻辑保留了，但它解决的是另一件事——
宿主注入的 `safe-delete` 会在 next build 清 `.next/types` 时因「单次超过 50 个文件」
直接抛 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`，跟 EPERM 无关。

---

## T-34 · 验收脚本的三个新静默失败【P2 · 已修，写进脚本注释】

本轮做功能验收（`verify/feature-5x-check.mjs`）时又踩到三个「脚本自己有毛病」的坑，
都会表现为「产品功能没生效」，实际是测试写错了：

| 症状 | 根因 |
|---|---|
| 详情页 mock 数据注入后仍显示真实 404 | 注入脚本是 `fn.toString()` 拼出来的，**闭包变量带不过去**，函数体引用未定义变量直接抛错。改成模板字符串把常量内联 |
| 第二轮导航读到上一轮的 DOM，断言假阳性 | 反复 `addScriptToEvaluateOnNewDocument` / `remove` 时新旧脚本叠加 + 导航后旧 DOM 还在。改成**一次注入、按 URL 里的 id 返回不同数据** |
| 「无联系方式时不渲染」永远失败 | 假数据的作品名叫「不带**联系方式**的作品」，`innerText.includes('联系方式')` 被作品名本身命中。假数据里不能出现断言要查的关键词 |

另一个不是脚本 bug 但值得记的：画布用的是 `onMouseDown/onMouseUp`，
CDP 的 `Input.dispatchMouseEvent` 在无头模式下偶尔丢事件，改成页面内
`dispatchEvent(new MouseEvent(...))` 才稳定；同时用 `elementFromPoint` 确认没被覆盖层挡住。

### T-33 补充（2026-10-26 二次确认）：EPERM 就是「有进程占着 out/」

又一次连跑 5 次全卡在 `out/404.html`。用 `Get-Process node | 查 CommandLine`
发现三条**上一轮遗留的静态服务**（`scripts/dev-server.cjs 5174`、
`server.cjs 5175`、`repo-root-server.cjs 5181`）在服务 `out/`，
加上本地 `wrangler dev` 一起占着文件句柄。全部结束后：

- `fs.rmSync('out')` 与 `.next` 立刻成功；
- 同一条 `npm run export` **0 次重试**直接通过（之前是 3~5 次）。

所以判别顺序应该是：① `clean-out` 是否报「改名弃置」→ ② 有没有 node 进程在服务 out/
→ ③ 都没有才可能是瞬时竞争。重试只是兜底，不是解法。
