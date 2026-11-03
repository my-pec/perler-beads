# 上线前问题整改计划（PRELAUNCH · 2026-10-27）

> 目的：把「免费上线」之前必须清掉的毛病集中到一张表里，逐条解决、逐条验收，解决一条勾一条。
> 合并来源：① 2026-10-27 免费额度与存储审计（本文 S-*）② 品牌遗留（`BRAND-REGISTRY.md`，本文 B-*）③ 技术债（`KNOWN-ISSUES.md`，本文 K-*）④ 文案精简（本文 X-*）。
> 原文档不删：B-* / K-* 条目后面都标了原始 ID，改动时回原表看细节。

## 0. 使用约定

| 标记 | 含义 |
|---|---|
| ⬜ 未做 | 待处理 |
| 🔄 在做 | 已开工未验收 |
| ✅ 完成 | 有验收记录（命令 / 截图 / 数字）才算 |
| ⏸ 待拍板 | 需要用户决策，代码改不了 |
| 🚫 不做 | 已明确否决，别再提 |

**纪律**
1. 一条 = 一个 commit，commit message 里带本文 ID（如 `fix(prelaunch): S-01 …`）。
2. 每条都要能复跑验收：命令写进条目，禁止“看着没问题”。
3. **P0 必须清零才允许上线**；P1 允许少量遗留但要在这里写清理由。
4. 免费额度相关改动，改完必须回看「§5 监控警戒线」。

---

## 1. P0 — 上线阻断（必须清零）

| ID | 问题 | 位置 | 动作 | 验收 |
|---|---|---|---|---|
| **K-01**<br>（T-1） | `manifest.json` 引用了 `screenshot-mobile.png` / `screenshot-desktop.png`，两个文件根本不存在 → 控制台 404、PWA 安装检查不合格 | `public/manifest.json` | 删掉整个 `screenshots` 段（最省事，推荐），或补两张真图 | 浏览器 Application → Manifest 无红色报错；`/manifest.json` 里的每个 src 都能 200 |
| **B-01**<br>（A-3） | `public/website_qrcode.png` **仍可公开访问**，解码后是上游站 `perlerbeads.zippland.com`（送用户去别家）。当前 `showQrInExport=false` 所以没画，但文件还在 | `public/website_qrcode.png`、`brand.qrImageSrc` | 删文件 + 把 `qrImageSrc` 置空（要启用就换成自己的站点码） | `curl -I /website_qrcode.png` → 404；导出图无二维码 |
| **B-03**<br>（C-17） | `DonationModal` 组件与「请作者喝一杯奶茶」文案仍在打进的产物里（`showDonation=false` 只是不渲染） | `src/components/DonationModal.tsx`、`page.tsx` 引用 | 删组件 + 删引用 + 删 `showDonation` 开关 | 构建产物 `grep 奶茶` 为空 |
| **S-10** | 隐私政策只写了「保存什么」，没写**保存多久、怎么删、会不会清理**。免费服务一旦清理数据，没有依据 | `src/app/privacy/page.tsx` | 加一段：保留期限、账号注销即删、超期反馈截图清理策略、免责口径 | 隐私页能搜到「保留」「删除」两段；`brand.policyUpdatedAt` 同步改 |
| **B-13** | `brand.ts` 注释明确要求「上线前确认联系邮箱真实可用」，但没人验过 `support@pindou.showai.online` | `src/config/brand.ts` | 实测发一封能收到；或换成真实邮箱 | 收到测试信；隐私页邮箱可点击 `mailto:` |
| **K-05a**<br>（T-23 遗留） | **找回密码完全缺失**：用户忘密码 = 永久失联（只能换账号，云端图纸全丢） | `worker/src/routes/auth.ts` | 二选一：① 最小方案＝后台手动重置密码（管理端加一个按钮）② 完整方案＝邮箱验证码（要发信服务） | 走通一次「忘记密码 → 恢复登录」，结果写进本条 |

---

## 2. P1 — 上线前应做

### 2.1 存储 / 免费额度（S-*）

| ID | 问题 | 动作 | 验收 |
|---|---|---|---|
| **S-01** | 反馈截图前后端上限不一致：前端压到 ≤220KB，服务端却放行**单张 400KB / 合计 900KB** → 绕过前端可把单条撑到 900KB | 服务端单张收到 250KB、合计收到 600KB，与前端对齐 | `POST /api/feedback` 带 400KB 图 → 413；带 220KB → 200 |
| **S-02** | 反馈截图是**唯一会持续长大的数据**，没有过期策略 | 90 天前自动删图、保留文字（在现有请求里顺手删，不引 cron，同 `ratelimit.ts` 的做法） | 造一条 91 天前的记录 → 图片行被删、文字还在 |
| **S-03** | 项目超限报错提「512KB 上限」，但免费版最多 2 万颗（≈40–80KB），永远碰不到，用户看不懂 | 改成「图纸太大，先把网格数降下来」 | 报错文案里不再出现 512KB |
| **S-04** | `exportWatermark` 是死字段：套餐里声明「免费版导出带水印」，**全代码没人读它**，实际所有导出都无水印 | 拍板：删字段 / 实现水印。⏸ 见 §4 决策 D-2 | `grep -r exportWatermark` 只剩一处（或零处） |
| **S-05** | PBKDF2 已顶到 Workers 硬上限 100,000 次，而免费 Worker 只有 **10ms CPU/请求**，登录注册是全站最重的请求 | 评估降到 50,000（强度仍够）；把 1102 `exceededCpu` 列为监控项 | 注册/登录 E2E 连跑 20 次 0 失败；Dashboard 无 1102 |
| **S-06** | 一次 `/api/*` = Pages Function 一跳 + Worker 一跳，**可能双计** 10 万/天请求额度 | 上线后看 Dashboard 实际计数确认；所有文案禁止写「不限次数」 | 记录实测倍率到本条 |
| **S-07** | 付费相关空转：`orders` / `subscriptions` / `/api/billing` / `/api/webhook` 永远空，且没有购买入口 | 先摘掉这 3 条路由（表保留），等真做付费再挂 | 路由返回 404；`grep 升级` 无结果（配合 X-02/X-03） |
| **S-08** | `ALLOWED_ORIGINS` 没有 `https://pindou.showai.online`，只有 pages.dev + 两个本地地址 | 补齐自有域名；或改成「只信任代理来源」 | 直连 worker 用自有域名 Origin 请求 → 返回带 CORS 头 |
| **S-11** | ✅ **已修**（2026-10-28，SEO-03）。原先没有 `robots.txt`，`/pwa-debug` 是公开可索引的诊断页 | 由 SEO-03 落地。⚠️ 一条容易误判的事实：改造前线上 `/robots.txt` 就返回 200，但 1248 字节**全是注释、零条生效指令** —— 那是 Cloudflare content-signals 平台注入的样板（仓库从无该文件）。**只断言 200 会一路绿灯**，必须断"有没有生效指令"（seo-check 的 Z3 就是干这个的） | 线上实测：生效指令 0 → 12 行；诊断页与后台均带 noindex |

> ⚠️ 与 SW 联动：`scripts/build-sw.cjs` 是**遍历 `out/` 全量**生成 precache 的，所以增删普通静态文件会自动跟随；只有**平台会消费掉的配置文件**（`_headers`、`_redirects`）必须留在 `IGNORE` 里，否则线上 404 → 整个 SW 装不上（T-19 踩过）。新增这类文件时记得同步。
>
> **SEO 同样适用这条**（2026-10-28 补）：`robots.txt`、`sitemap.xml`、`og-default.png`、IndexNow 的 `<32位hex>.txt` 四个新产物**只有爬虫和 IM 抓取会消费，浏览器与 PWA 永远用不到**，一律加进 `IGNORE`。否则那张约 100KB 的分享图会随每次部署全员重下（`cacheName` 掺了 `Date.now()`，见 `build-sw.cjs:69-76`），而当前 `out/` 总共才 2.1 MB。注意 `isIgnored` 是 `Set.has(rel)` **精确匹配**：IndexNow 的 key 是随机文件名，要加正则而不是写死；二期若把图挪进子目录，不改这里会**静默回到预缓存**。

### 2.2 文案与提示（X-*）

| ID | 现文案 | 改成 | 位置 |
|---|---|---|---|
| **X-01** | 「当前权益：免费版 · 最多 3 个云端图纸 · 单张 ≤20,000 颗」 | 「免费版 · 3 份 · 2 万颗/张」 | `AccountPanel.tsx:177` |
| **X-02** | 「免费版最多保存 3 份，已经满了。删掉一份再存，或升级。」 | 删「或升级」→「……删掉一份再存。」 | `CloudProjectsModal.tsx:324` |
| **X-03** | worker 两处「升级后解锁更大图纸／更多」 | 同上，删升级承诺 | `worker/src/routes/projects.ts:238,273` |
| **X-04** | 「只有管理员能看到，不会公开」在反馈弹窗出现 **3 次** | 留顶部说明 1 处 + 底部授权 1 行 | `FeedbackModal.tsx:155,173,349` |
| **X-05** | 隐私页反馈段把压缩参数、张数、限流全塞一段 | 拆 3 个短句；删「最长边 1400 像素」等实现细节 | `privacy/page.tsx:96-104` |
| **X-06** | 「图片体积过大（23.4MB），请压缩到 25MB 以内再上传」 | 「这张图 23.4MB，太大了。先裁一下或压到 10MB 以内，处理会更快」 | `page.tsx:1547` |
| **X-07** | 云端抽屉每张卡都显示「数据约 68.4KB」 | 删掉（>200KB 时才提示「保存会稍慢」） | `CloudProjectsModal.tsx:308` |
| **X-08** | 「图片只在浏览器里处理」在首页卡、关于抽屉、隐私页重复三处 | 首页留一句 + 链到隐私政策 | `page.tsx` 隐私卡 / 关于 / privacy |
| **X-09** | 首页「云端图纸」只写「登录后可以把图纸存到云端」 | 补「免费版 3 份」，让用户提前知道墙在哪 | `page.tsx` 首页卡 |
| **X-10** | 「单张 ≤20,000 颗」用户没概念 | 「约 141×141 格（2 万颗）」 | 与 X-01 一起改 |
| **X-11** | 颜色合并阈值是个 0–100 的滑块/输入，没有单位也没说明「0 = 不合并」（T-8 遗留，用户最容易觉得“效果很差”的点） | 加一句「0 = 不合并；越大越省色」并把常用区间标出来 | 调整面板文案 |

### 2.3 品牌（B-*，详见 `BRAND-REGISTRY.md`）

| ID | 原 ID | 待办 | 验收 |
|---|---|---|---|
| **B-02** | A-5 / E-4 | 删 5 个脚手架 SVG（`file/globe/next/vercel/window.svg`） | 全仓库零引用；产物里搜不到 |
| **B-04** | E-3 / T-18 | ✅ **已改**（2026-10-31）：`npm uninstall @vercel/analytics`。全仓库确认零引用（`grep -rn "@vercel/analytics" src worker/src next.config.ts` 无结果），它从加上就没被 import 过 | `package.json` 无 vercel；构建通过 |
| **B-05** | C-18 | ✅ **已改**（2026-10-28，SEO-01）：`<title>` 去掉 `| Perler Beads Generator`，英文品类词移入 `brand.keywords` 与 JSON-LD 的 `alternateName` | 首页 `<title>` 实测 = `豆格 · 拼豆图纸生成器`（纯中文） |
| **B-06** | C-20 | 注释残留 3 处：`layout.tsx:8`、`page.tsx:2231`、`brand.ts:11`（七卡瓦 / zippland） | `grep -rn 七卡瓦 src` 为空 |
| **B-07** | C-4 | slogan「让像素创意属于每一个人」**与上游 2.0 原话一模一样** → 撞车。⏸ 决策 D-1 | 拍板后落到 `brand.tagline` + `page.tsx:4913` |
| **B-08** | D-1 | 5 套色号牌（MARD / COCO / 漫漫 / 盼盼 / 咪小窝）是别人家色卡，商用必须注明「参考某某品牌色卡」 | UI 有来源说明或设置页脚注 |
| **B-09** | A-1 / A-2 | PWA 图标 / favicon 仍是上游作者的爱心图 | 换成自有图标；`generate-icons.js` 别跑（K-03） |
| **B-10** | F-2~F-6 / F-8/F-9 / F-12 | README 还挂着上游徽章（`perlerbeadsold.zippland.com`）、clone 地址、共创声明；算法写成「欧氏距离」；`package.json` name 仍是 `perler-beads` | 仅仓库可见，不影响线上，但对外发布前应改 |
| **B-11** | 新增 | **品牌一致性待统一**：站名「豆格」，域名 `pindou.showai.online`，邮箱 `support@pindou...` —— 三个名字互不相同 | ⏸ 决策 D-3 |

### 2.4 技术债（K-*，详见 `KNOWN-ISSUES.md`）

| ID | 原 ID | 待办 | 验收 |
|---|---|---|---|
| **K-02** | T-17 | ✅ **已修**（2026-10-28，SEO-01）：`layout.tsx` 有 `metadataBase: new URL(brand.siteUrl)` | 顺带发现 canonical 不能指望它补尾斜杠，见 SEO-00c |
| **K-03** | T-13 | `scripts/generate-icons.js` 会**覆盖并毁掉现有图标**（生成另一套含「拼豆」二字的图） | 脚本删除，或改成读 `brand.ts` 生成 |
| **K-04** | T-15 | ✅ **已修**（2026-10-28，SEO-01/K-04）：`src/app/pwa-debug/layout.tsx` 带 `robots:{index:false,follow:false}`，robots.txt 同时 Disallow `/pwa-debug`；`ResourceGuard` 的入口链接保留未删 | 线上 HTML 实测含 noindex（seo-check 断言通过） |
| **K-05b** | T-23 | logout 不吊销 token（旧 token 30 天内仍有效）；无邮箱验证（可用别人邮箱注册） | 加 `users.token_version` 比对；或明确接受并写进隐私政策 |
| **K-09** | T-29 | ~~`workbench/Minimap.tsx` 仍在用 `.dark` 类判断（恒 false），小地图暗色不跟随~~ | ✅ **已被更上位的决策吸收**（2026-10-27，commit f35735d）：整站固定浅色，`Minimap.tsx` 与 `PixelatedPreviewCanvas.tsx` 统一改读 `utils/colorScheme.ts` 的 `prefersDarkMode()`，恒 false。本条原目标「深色下小地图变深」已作废 —— 现在没有深色模式。判据：`grep -rn "prefers-color-scheme" src/` 只剩注释 |
| **K-11** | 新（2026-10-31 上线评估） | ✅ **已修**（commit 628ec48）：`/api/admin/login` 原先**没有任何限流**，是全站唯一允许无限试的密码入口（线上实测连打 5 次全 401）。现为单 IP 10 次 + 全站 100 次 / 10 分钟窗，超出返 429 + `retry-after`；成功登录清本 IP 记录 | `verify/admin-login-ratelimit.mjs` 线上 8/8（第 11 次起 429，`retry-after=588s`）。⚠️ 残留：攻击者仍可用全站 100 次额度把管理员锁在门外 10 分钟（宁可锁门也不放开猜），且 worker 的 `*.workers.dev` 直连入口关不掉 —— 真要做严需在 Pages↔Worker 之间加共享密钥 |
| **K-12** | 新（2026-11-03 查得） | 全站没有任何微信内置浏览器判断（`MicroMessenger` 零命中），而导出走 `URL.createObjectURL` + `<a download>`。微信 webview 里 `download` 属性不生效（安卓 X5 直接忽略、iOS 只把图打开），用户点「下载」大概率毫无反应 | 检测微信 UA，在下载入口提示「点右上角 ··· 用浏览器打开」；或图片改为可长按保存的展示 | 微信 UA 下打开页面能看到该提示；真机点下载不再无反馈 |

### 2.5 SEO 技术基线（SEO-*，2026-10-28 立项）

> 背景：实测 `out/` 下 8 个 HTML **只有 3 种标题**（5 个共用首页那句），全仓 `openGraph` / `metadataBase` / `twitter` / `canonical` / `ld+json` **零命中**，`/sitemap.xml` 404。链接丢进微信/QQ/小红书只有一行灰字 —— 对靠传图纸链接活着的产品，这是最直接的损失。方案与逐条论证见 `~/.qoder/plans/slim-peak-marten.md`（已批准）。
>
> **预期管理**：一期不做英文版，Google/Bing 只吃中文查询，**不指望任何英文词排名**；一期不备案、不换国内接入，百度/神马收录以周计，属已知代价而非 bug。

| ID | 内容 | 为什么 / 不做会怎样 | 验收 |
|---|---|---|---|
| **SEO-00** | ✅ **完成（2026-10-28）**。闸门：实测 Cloudflare 的 robots 注入是「追加」还是「整份替换」 | 结论：**走路线 A**。源站一旦有 `robots.txt`，平台就**原样返回我们的文件**，不注入也不替换 —— 那份 1248 字节样板只在「源站没有这个文件」时出现。探测分支返回 105 字节，与本地产物逐字节一致 | ✅ **遗留项已关闭**：正式部署后在自定义域名上复验，`https://pindou.showai.online/robots.txt` 同样是 12 行生效指令（seo-check 的 Z3 在线上 38/38 全绿）。注入按 host 差异不存在 |
| **SEO-00b** | ✅ 附带实测出的硬约束（不测不会知道） | ① `output: "export"` 下元数据路由**必须** `export const dynamic = 'force-static'`，否则构建直接失败并报 `not configured on route "/robots.txt"`；② 字段名是 **`lastModified`**（写 `lastmod` 过不了类型检查），输出的 XML 标签才是 `<lastmod>`；③ 服务端组件的**路由级 layout 也会各产一个 client chunk**，precache 基线因此 52 → 55（这一条动手前判断错了，以为不产） | 三条都写进了代码注释；新产物与空 chunk 一并进 `IGNORE` |
| **SEO-00c** | ✅ 新增一条：根路径 canonical 会被 Next **规范化掉尾斜杠** | 在 `abs('/')` 里写成 `https://host/` 也没用，输出的 canonical 仍是 `https://host`，于是 sitemap（带斜杠）与 canonical（不带）对不上，同一页出现两个规范地址、权重拆两半 | 已统一成**不带尾斜杠**，由 sitemap 对齐 canonical；seo-check 有一条断言专门钉死「首页 canonical 与 sitemap 首条逐字相同」 |
| **SEO-01** | ✅ **完成**（commit ef866d0 / 187ac0a）。分页 metadata：`src/lib/seo.ts` 作唯一构造器 + 4 个路由级服务端 layout | 业务页全是 `'use client'` 不能导 metadata；且 Next 合并 metadata 是按字段**整体覆盖**，子路由写半个 openGraph 就会把根级分享图整个抹掉 | 实测：8 个 HTML 从「3 种标题」变成每路由独立；三页 description 53/48/42 字互不相同；`/gallery/detail` canonical 指向 `/gallery` 不自指 ✅ |
| **SEO-02** | ✅ **完成**（commit b8e1849）。全站分享图 —— 实际产物是 **`public/og-default.jpg`** 不是 .png | PNG 量化后仍 111KB 超线，生成器按体积自动退到 JPEG；**编码与扩展名不一致微信会不认**，所以文件名跟着编码走 | 实测 1200×630、81.5KB、线上与本地 sha256 一致（`60ef833d4def`） |
| **SEO-03** | ✅ **完成**（commit 5ee1cea）。`src/app/robots.ts` + `src/app/sitemap.ts`（元数据路由路线，未退 public） | 不 Disallow `/404`（屏蔽即不抓取，爬虫读不到那页 noindex）；不写 `host:`（只 Yandex 认）；AI 爬虫按决策**明文放行**并写明理由 | 实测：生效指令 0 行 → **12 行**；`/sitemap.xml` 200 + `application/xml`，`<loc>` 恰 3 条且每条的 canonical 指回自己 |
| **SEO-04** | ✅ **完成**（commit ef866d0）。站点级 JSON-LD 只声明 `WebSite` + `WebApplication`，**不输出 `Organization`/logo** | `icon-*.png` 仍是上游作者的爱心图（B-09 未做），登记成组织 logo 等于公开认领别人的图；也不加 `aggregateRating`（无真实评分，Google 人工处罚级别的雷）与 `SearchAction`（无公开可搜端点）；screenshot 复用 og 图而非 manifest 里那两个不存在的路径（K-01） | 实测：`JSON.parse` 成功、`@graph=[WebSite,WebApplication]`、`price=0`、screenshot 抓回 200，且脚本反向断言这三项**不存在** ✅ |
| **SEO-05** | ✅ **完成**（commit 1d87aad）。`verify/seo-check.mjs`，量的是爬虫拿到的原始字节，不用 Chrome | Z3 专门防「HTTP 200 但不是我们的文件」—— 只断状态码会一路绿灯 | **本地 41/41、线上 38/38 全绿**；另跑 alignment-acceptance 18/18、light-lock-check 12/12 确认没打破 DOM 与浅色锁定 |
| **SEO-06** | ✅ **完成**（commit 1d87aad）。IndexNow：`public/<32hex>.txt` + `scripts/indexnow-ping.cjs`（`npm run seo:ping`），URL 从线上 sitemap 现读 | 收录范围只有 SITEMAP_PAGES 一个来源，不会「改了路由忘了改推送清单」；手动执行不挂定时 | 实测：key 文件 200 且内容等于 key；POST `api.indexnow.org` → **HTTP 202 Accepted**（3 条） |
| **SEO-07** | ⬜ **未做，卡在外部输入**。各站长平台 `verification` 标签的**代码已就位**：`brand.siteVerification` 四个具名字段 + `other` 自由映射（2026-11-03 commit a335a51，搜狗/360/神马/头条拿到 token 直接填，不用再改代码），留空即不输出标签 | 没有验证，sitemap 只能等爬虫自己发现，国内收录慢到像没生效 | 需要你去各平台拿 token 填进 `src/config/brand.ts`；⏸ 依赖决策 D-7。填完重跑 `npm run export` + seo-check 即可，不必改代码 |

#### 六家引擎的提交路径与实际约束（2026-11-03 整理）

**浏览器不是搜索入口**，它只是把查询转给某家引擎：UC→神马、QQ 浏览器→搜狗、360 手机浏览器→360、
各家自带浏览器多数→百度。所以「在浏览器里被搜到」等于「在那家引擎有收录」，不需要逐个浏览器做适配。

| 引擎 | 提交入口 | 备案要求 | 代码侧 | 现实难度 |
|---|---|---|---|---|
| 必应 | bing.com/webmasters | 不要求 | ✅ sitemap + IndexNow 已推送（2026-11-03 HTTP 200） | **低，最快见效** |
| Google | search.google.com/search-console | 不要求 | ✅ sitemap / robots / JSON-LD / OG 全就绪 | 低（但国内用户少） |
| 百度 | ziyuan.baidu.com | 不硬性，但无备案新站几乎不给量 | ✅ sitemap；主动推送接口还缺 token | **高** |
| 搜狗 | zz.sogou.com | 不硬性 | ✅ 可被抓取；平台侧 sitemap 提交是邀请制 | 中 |
| 360 好搜 | zhanzhang.so.com | **平台明确写「已备案」** | ✅ | 高 |
| 神马 | zhanzhang.sm.cn | 不硬性 | ✅（只收移动端，本站响应式满足） | 中 |

共同前提完全一样：**站点可访问 + 验证通过 + 提交 sitemap + 有外链**。
代码侧已经全部就绪，剩下的全是人工注册，没有任何一行代码能替代。


---

## 3. P2 — 可后置（记录下来，别丢）

| ID | 原 ID | 内容 | 为什么可以后置 |
|---|---|---|---|
| **K-06** | T-9 | 一键去背景只能去「连通到边缘 + 在预设列表里」的纯色背景 | 是算法边界不是 bug；先加一句适用场景提示 |
| **K-07** | T-10 | 像素化仍在主线程，大图会卡 UI（README 自己列为 Web Worker Roadmap） | 体验分水岭，但不是上线门槛 |
| **K-08** | T-27 | 偶发 React #418 水合报错（prod + SW 组合，约 1/4 概率，功能不受影响） | 要彻底解决需 build-id 比对，工作量中等 |
| **K-10** | T-12 | 上游 `server.js`（自签 HTTPS 调试服务器）与静态部署冲突，无 npm script | 已在文档标注「仅本地手机调试」即可 |

---

## 4. 待拍板（不改代码就推不动）

| 决策 | 选项 | 影响 |
|---|---|---|
| **D-1** 品牌 slogan（B-07） | A 保持「让像素创意属于每一个人」（与上游 2.0 同句）／ B 换成自己的 | 撞车风险 vs 已熟悉的调性 |
| **D-2** 免费版导出水印（S-04） | A 不做，删掉 `exportWatermark` 字段／ B 做，免费版导出加角标 | 做水印会增加“用户为什么要付费”的说服力，但现在没付费入口 |
| **D-3** 品牌名与域名（B-11） | A 统一到「豆格」（换域名/邮箱）／ B 统一到「pindou」（换站内品牌）／ C 保持三层并存 | 名片、导出署名、隐私政策联系方式都受影响 |
| **D-4** 找回密码（K-05a） | A 后台手动重置（零成本）／ B 邮箱验证码（要发信服务，要钱） | 决定上线后第一批投诉量 |
| **D-5** 5 套色卡来源声明（B-08） | A 在色板选择处加一行脚注／ B 只在隐私/关于页说明 | 商用合规的最低成本做法是 A |
| **D-6** 付费路由（S-07） | A 现在摘掉，等真做再挂／ B 留着 | 摘掉少一个被扫面，但以后要恢复 |
| **D-7** 国内搜索投入（SEO-07） | A 只填 Google/Bing 验证（免费、几分钟）／ B 连百度站长 + 主动推送一起做（要注册、可能要备案才好用）／ C 都不做，只靠 IndexNow 与外链自然收录 | 选 C 就要接受百度收录以周计；主动推送是目前唯一能给百度提速的手段，但要 `site` + `token`，代码拿不到，必须人来注册 |

---

## 5. 上线当日 SOP + 监控警戒线

### 5.1 执行顺序（一条不漏）

```
1. npm run export                         构建（P0 的 K-01/B-03 都在产物里验）
2. grep 校验：奶茶 / 七卡瓦 / website_qrcode / busuanzi / 400KB 上限
3. node scripts/serve-static.cjs 5180 out  本地起站，跑核心 verify 套件
   APP_BASE=http://127.0.0.1:5180 node verify/seo-check.mjs   ← SEO-05，元数据/robots/sitemap/分享图
4. cd worker && npm run smoke             67 项
5. cd worker && npm run edge              34 项对抗
6. npx wrangler d1 export perler --remote --output backup-YYYYMMDD.sql   基线备份
7. npm run deploy:cf -- pindou-tuyang --skip-build
8. 线上复跑：bead-actions-e2e / alignment-acceptance / feedback-images-e2e / auth-e2e
   APP_BASE=https://pindou.showai.online node verify/seo-check.mjs   ← 部署自检测不出域名写错，必须公网跑
   curl -s https://pindou.showai.online/robots.txt | grep -c '^[^#]'  ← 生效指令数，>0 才说明没被平台整份替换
9. 清测试数据：DELETE FROM feedback; feedback_images; auth_attempts; users WHERE email LIKE '%@example.com'
10. 24 小时盯 §5.2 的五个指标
```

### 5.2 免费额度警戒线

| 指标 | 免费额度 | 警戒线（该动手了） | 看哪里 |
|---|---|---|---|
| Workers 请求 | 100,000 / 天 | 30,000 / 天 | CF Dashboard → Workers → Metrics |
| Pages Functions 请求 | 同上（可能双计） | 同上 | 同上（对比两者之和） |
| D1 存储 | 5 GB | 500 MB | D1 → Metrics（当前 **144 KB**） |
| D1 行读 / 行写 | 500 万 / 10 万 每天 | 100 万 / 3 万 | D1 → 行指标 |
| CPU 超限（1102） | 每次 10ms | 出现即处理 | Workers → Errors / Logs |

---

## 6. 已关闭项（避免重复劳动）

| 项 | 结论 |
|---|---|
| **B+C 引导对比度方案** | 🚫 **不做**（2026-10-27 用户否决并回退，commit 7d808f2）。量化结论留在 `MEMORY.md` §5：3–5px 小格子上加粗描边会吃掉本色 |
| T-2 构建依赖 Google Fonts | ✅ 已改系统字体栈 |
| T-3 `<html lang>` | ✅ 已 `zh-CN` |
| T-4 themeColor 不一致 | ✅ 两边都是 `#ffffff` |
| T-5 不蒜子脚本 | ✅ 已删，线上零第三方请求 |
| T-6 / T-22 SW 缓存策略 | ✅ 已重写为带版本号的 precache + `/api/` 直连 |
| T-8 颜色阈值默认值 | ✅ 默认 0（残留：UI 缺 0–20 语义说明，已并入 K-06 同类问题） |
| T-16 `/focus` 无品牌 | ✅ 该路由已下线（`_redirects` 302 回首页） |
| T-19 precache 404 | ✅ 已修（清单 37 条全 200） |
| T-20 PBKDF2 上限 | ✅ 已夹到 100,000（风险转成 S-05） |
| T-21 webhook 重放撞主键 | ✅ 已幂等 |
| T-24 / T-25 云端图纸预览与额度模型 | ✅ 已实现（颗数计费） |
| T-26 自有域名 + 同源代理 | ✅ 已上线 |
| T-28 / T-30 / T-31 / T-32 / T-34 | ✅ 已修（脚本就绪信号、toast 竞态、空体白屏、脚本静默失败） |
| C-5~C-13 / C-14 / C-15 / C-21 / C-22 | ✅ 品牌改动已完成（导流弹窗已删） |
| E-1 / E-2 / F-13 / K-3 | ✅ 统计脚本已删 / manifest 已填「豆格」/ 隐私声明已按“有后端”重写 |

---

## 7. 继续挑毛病的工具（别靠肉眼）

| 想验的东西 | 用哪个 | 说明 |
|---|---|---|
| 手机端主流程（上传→拼豆→三件套） | `verify/bead-actions-e2e.mjs` | 390×844，7 断言 |
| 对齐 / 菜单 / 路由回归 | `verify/alignment-acceptance.mjs` | 18 断言，含桌面兜底 |
| 账号（注册/登录/限流/改密/注销） | `verify/auth-e2e.mjs` + `auth-manage-e2e.mjs` | 15 断言 |
| 反馈（含截图） | `verify/feedback-e2e.mjs` + `feedback-images-e2e.mjs` | 18 断言 |
| 后端全接口 | `cd worker && npm run smoke` | 67 项，打真实线上 |
| 后端对抗输入 | `cd worker && npm run edge` | 34 项（越权、畸形 token、超长字段…） |
| 缩略图编码 | `node scripts/preview-selftest.mjs` | 26 项 |
| 画布像素级判定 | CDP 脚本里 `canvas.toDataURL()` 直接落盘看图 | **别截整页**——浮层、遮罩、缩放都会骗眼睛（本轮 B+C 审计就吃过这个亏） |
| 首屏水合是否干净 | `node verify/hydration-check.mjs` | 抓 React #418 |

> 脚本三件铁律：等 `data-app-hydrated` 再动 DOM；点击要打回显（别静默失败）；BASE 末尾不带斜杠。

---

## 8. 附录：本次审计的基线数据（2026-10-27）

**D1 现状**：7 张表、**0 行数据**、总大小 **144 KB**（全是表结构）。

| 数据 | 单份 | 5GB 能撑 |
|---|---|---|
| 云端图纸（免费版 3 份 × 2 万颗） | 40–80 KB | 约 2 万用户存满 |
| 反馈截图（压缩后 ≤220KB，≤3 张，服务端兜底单张 400KB / 合计 900KB） | 实际 ~300 KB/条 | 约 1.6 万条（按 900KB 上限算约 5.7 千条） |
| 上传原图 | **0**（只在浏览器处理，不入库） | — |

**已建索引**（行读成本已控）：`projects(user_id,updated_at)`、`projects(is_public,published_at)`、`projects(is_hidden)`、`auth_attempts`（查表 + created_at）、`feedback(created_at)`、`feedback(status,created_at)`、`feedback_images(feedback_id)`。

**现有验证套件**（上线前全绿才算完）：`bead-actions-e2e`(7)、`alignment-acceptance`(18)、`auth-e2e`(7)、`auth-manage-e2e`(8)、`feedback-e2e`(10)、`feedback-images-e2e`(8)、`worker smoke`(67)、`worker edge`(34)、`preview-selftest`(26)。
