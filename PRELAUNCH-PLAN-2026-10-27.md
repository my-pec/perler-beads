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
| **S-11** | 没有 `robots.txt`，`/pwa-debug` 是公开可索引的诊断页（暴露 manifest/SW 实现细节） | 加 `public/robots.txt`（Disallow `/pwa-debug`、`/admin`、`/api/`），必要时给这两页加 `noindex` | `curl /robots.txt` 200；`/pwa-debug` 头部有 noindex |

> ⚠️ 与 SW 联动：`scripts/build-sw.cjs` 是**遍历 `out/` 全量**生成 precache 的，所以增删普通静态文件会自动跟随；只有**平台会消费掉的配置文件**（`_headers`、`_redirects`）必须留在 `IGNORE` 里，否则线上 404 → 整个 SW 装不上（T-19 踩过）。新增这类文件时记得同步。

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
| **B-04** | E-3 / T-18 | `npm uninstall @vercel/analytics` | `package.json` 无 vercel；构建通过 |
| **B-05** | C-18 | 浏览器标题 `豆格 · 拼豆图纸生成器 \| Perler Beads Generator` → 去掉英文段或换中文 | `<title>` 全中文 |
| **B-06** | C-20 | 注释残留 3 处：`layout.tsx:8`、`page.tsx:2231`、`brand.ts:11`（七卡瓦 / zippland） | `grep -rn 七卡瓦 src` 为空 |
| **B-07** | C-4 | slogan「让像素创意属于每一个人」**与上游 2.0 原话一模一样** → 撞车。⏸ 决策 D-1 | 拍板后落到 `brand.tagline` + `page.tsx:4913` |
| **B-08** | D-1 | 5 套色号牌（MARD / COCO / 漫漫 / 盼盼 / 咪小窝）是别人家色卡，商用必须注明「参考某某品牌色卡」 | UI 有来源说明或设置页脚注 |
| **B-09** | A-1 / A-2 | PWA 图标 / favicon 仍是上游作者的爱心图 | 换成自有图标；`generate-icons.js` 别跑（K-03） |
| **B-10** | F-2~F-6 / F-8/F-9 / F-12 | README 还挂着上游徽章（`perlerbeadsold.zippland.com`）、clone 地址、共创声明；算法写成「欧氏距离」；`package.json` name 仍是 `perler-beads` | 仅仓库可见，不影响线上，但对外发布前应改 |
| **B-11** | 新增 | **品牌一致性待统一**：站名「豆格」，域名 `pindou.showai.online`，邮箱 `support@pindou...` —— 三个名字互不相同 | ⏸ 决策 D-3 |

### 2.4 技术债（K-*，详见 `KNOWN-ISSUES.md`）

| ID | 原 ID | 待办 | 验收 |
|---|---|---|---|
| **K-02** | T-17 | 缺 `metadataBase` → 以后加 OG 图 / 分享卡会抓到相对 URL | `layout.tsx` 有 `metadataBase: new URL(brand.siteUrl)` |
| **K-03** | T-13 | `scripts/generate-icons.js` 会**覆盖并毁掉现有图标**（生成另一套含「拼豆」二字的图） | 脚本删除，或改成读 `brand.ts` 生成 |
| **K-04** | T-15 | `/pwa-debug` 生产可见（`ResourceGuard` 出错时会链过去，所以不能直接删） | 加 `noindex` + robots 屏蔽（同 S-11） |
| **K-05b** | T-23 | logout 不吊销 token（旧 token 30 天内仍有效）；无邮箱验证（可用别人邮箱注册） | 加 `users.token_version` 比对；或明确接受并写进隐私政策 |
| **K-09** | T-29 | `workbench/Minimap.tsx` 仍在用 `.dark` 类判断（恒 false），小地图暗色不跟随 | 改 `matchMedia`；深色下小地图变深 |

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

---

## 5. 上线当日 SOP + 监控警戒线

### 5.1 执行顺序（一条不漏）

```
1. npm run export                         构建（P0 的 K-01/B-03 都在产物里验）
2. grep 校验：奶茶 / 七卡瓦 / website_qrcode / busuanzi / 400KB 上限
3. node scripts/serve-static.cjs 5180 out  本地起站，跑核心 verify 套件
4. cd worker && npm run smoke             67 项
5. cd worker && npm run edge              34 项对抗
6. npx wrangler d1 export perler --remote --output backup-YYYYMMDD.sql   基线备份
7. npm run deploy:cf -- pindou-tuyang --skip-build
8. 线上复跑：bead-actions-e2e / alignment-acceptance / feedback-images-e2e / auth-e2e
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
