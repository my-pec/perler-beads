# 上线前遗留标识与开源产权扫描（2026-11-03）

> 扫描范围：`src/ public/ scripts/ worker/ functions/` + 仓库根目录 + **生产产物 `out/`**
> 方法：`git ls-files` 枚举 + 关键词 grep + 浅克隆上游仓库逐文件比对（命令见附录，可复现）
> 状态：**只出清单，未改任何代码**。每条等拍板后逐条执行。

---

## 结论先说

**最要紧的一条不是品牌名，是开源许可证。**

本项目派生自 `github.com/Zippland/perler-beads`（七卡瓦 / `perlerbeads.zippland.com`），
该仓库根目录 `LICENSE` 是**自定义前言 + 完整 GNU AGPL-3.0 全文**，前言原文写着：

> 如果你在自己的项目中使用了本项目的代码，请遵守以下 AGPL-3.0 协议，并保留原始版权声明。
> 重申：**请勿将本项目代码恶意抄袭后包装为闭源商业产品。**

AGPL-3.0 第十三条（网络服务条款）：**只要用户能通过互联网与修改后的程序交互，就必须向他们
提供该修改版的完整对应源码**，且仍以 AGPL-3.0 授权。

我们现在是：站点公开跑着（`pindou.showai.online`），源码仓库**私有**（匿名访问 404），
仓库根目录**没有任何 LICENSE 文件**，也没有保留上游版权声明。

派生程度我量化过了，不是"参考"，是 fork：

| 指标 | 实测 |
|---|---|
| 上游 `src/` 文件数 | 37 |
| **与我们逐字节完全一致**（忽略 CRLF） | **10 个**，含核心算法 `utils/pixelEditingUtils.ts`、`utils/canvasUtils.ts`、`components/ColorPalette.tsx` |
| 改过的 | 22 个（`app/page.tsx` 2826 → 5288 行；`utils/pixelation.ts` 272 → 925 行） |
| 上游有、我们删掉的 | 5 个（`app/focus/*` 专注模式相关） |
| 我们新增的 | 67 个文件（账号 / 云端 / 画廊 / 后台 / SEO 元数据 / 隐私 / PWA / 使用统计 / 手机首页） |
| 按字节算原封未动占比 | 98 KB / 451 KB = **21.8%** |

一个好消息：**用户看不到任何上游字样**。生产产物 `out/` 里 grep
`七卡瓦 / zippland / perlerbeadsold / 豆格 / 小红书 / AlphaTest / 开源版 / busuanzi / @vercel/analytics`
**全部 0 命中**，也没有 `.map` 源码映射把注释带出去。所以问题不在"露出"，在"授权义务"。

---

## P0 — 必须先拍板，其他都是细节

| ID | 事项 | 位置 / 证据 | 是什么 | 不做行不行 | 成本 | 状态 |
|---|---|---|---|---|---|---|
| **P0-1** | **AGPL-3.0 网络条款义务未满足** | 上游 `LICENSE`；本地 `src/` 32/37 文件派生 | 站点公开提供修改版程序，就必须把修改版完整源码以 AGPL-3.0 提供给访问者 | **不行。** 这是持续性义务，托管方（Cloudflare）收到通知可直接下架，且作者可主张停止侵害 | 取决于走哪条路，见下方"三条出路" | ⬜ 待拍板 |
| **P0-2** | 仓库没有 LICENSE、没有保留上游版权声明 | 仓库根目录无 `LICENSE*`；`package.json` 无 `license` 字段 | AGPL §5 要求分发/提供时必须附带许可证文本并保留版权标记 | **不行**，这是独立于 P0-1 的形式违规，也是最好先补的一条 | 10 分钟：加 `LICENSE`（AGPL-3.0 全文）+ `NOTICE`（上游版权与来源） | ⬜ |
| **P0-3** | `README.md` 整篇是上游的 | `README.md:7-9` 两个 badge 指 `perlerbeadsold.zippland.com` / `perlerbeads.zippland.com`；`:33` 写 `git clone https://github.com/Zippland/perler-beads.git`；`:92` 写"本项目永久开源，由维护者无偿运营 perlerbeadsold…" | 对外文档把项目和流量指回上游，且身份表述是"上游维护者" | 现在私有仓库看不到，但一旦按 P0-1 开源，这份 README 等于宣告"我们是上游的搬运" | 30 分钟重写 | ⬜ |
| **P0-4** | `CLAUDE.md` 残留上游站点链接 | `CLAUDE.md:5` | 上游带来的 AI 协作说明文件，仍写着 `perlerbeadsold.zippland.com` | 不泄露给用户，但属于来源证据且会误导后来的人 | 5 分钟改链接或删文件 | ⬜ |

### P0-1 的三条出路（只能选一条）

1. **合规开源**：仓库转公开，补 `LICENSE` + 上游 `NOTICE`，页脚加一个"源代码"入口指向仓库。
   这是 AGPL 下最省事、最稳的做法。代价：代码公开，任何人都可自由复用我们的账号系统、
   画廊、后台等自研部分（他们也得遵守 AGPL）。
2. **谈单独授权（dual licensing）**：邮件联系上游作者，说明用途，请求允许不开源的形式使用。
   代价：要等人回复，且对方前言里"请勿包装为闭源商业产品"的态度明确，成功率不高；
   但在你这边**只有赞赏码、零收入**的现状下，比"商业闭源产品"好解释得多。
3. **清洁室重写（clean-room）**：把 32 个派生文件逐个换成自己独立实现，只保留自研的 67 个。
   代价最大：核心算法 `pixelation.ts`、`pixelEditingUtils.ts`、`canvasUtils.ts`、
   `imageDownloader.ts`、`page.tsx` 全在派生名单里，等于重写大半个产品；
   而且 git 历史里 `scripts/apply-selfhost-patch.cjs` 明写着"把七卡瓦旧版改造成可自有部署的形态"，
   事后主张"独立开发"很难成立。

> 我不是律师，以上是按许可证文本做的工程判断。真要做 2 或 3，建议先找知识产权律师看一遍
> 这份比对表（附录有复现命令），几百块的咨询费能省掉后面很大的不确定性。

---

## P1 — 上线前该处理，但不用等拍板

| ID | 事项 | 位置 | 是什么 | 不做行不行 | 成本 | 状态 |
|---|---|---|---|---|---|---|
| **P1-1** | 站点二维码解码指向上游 | `public/website_qrcode.png`（BRAND-REGISTRY A-3 已实测 = `perlerbeads.zippland.com`），`src/config/brand.ts:34 qrImageSrc` 仍指向它，只靠 `:31 showQrInExport=false` 挡着 | 用户导出的图纸上会印一个二维码 | **有雷**：哪天有人为了试功能把开关打开，就等于在用户的作品上印竞争对手网址 | 5 分钟：换成自有站点码，或删文件并把 `qrImageSrc` 置空 | ⬜ |
| **P1-2** | 上游带来的工具文件仍在仓库且部分在 git 里 | `git ls-files` 命中 `.cursor/rules/plan.mdc`、`.cursor/rules/reviewgate.mdc`、`final_review_gate.py`、`server.js` | `server.js` 是上游的本地静态服务器；之前它占 5188 端口和部署探测撞过 | 不影响用户，但会让"我们的部署方式"看起来像上游那套 | 15 分钟：确认无用后从 git 移除（保留磁盘副本即可） | ⬜ |
| **P1-3** | 仓库名与包名都叫 `perler-beads` | `package.json:2`、GitHub 仓库 `my-pec/perler-beads` | 和上游同名（上游包名也是 `perler-beads`） | 若走 P0-1 出路 1（开源），同名会被读成 fork；私有阶段无所谓 | 改名成本极低（本地目录可不动，只动 GitHub 仓库名与 package name） | ⬜ |
| **P1-4** | 赞赏码的微信昵称仍是旧名 | 微信 App 内 | 弹层里那张码绑的是账号，不是名字 | 用户扫码后看到的收款方昵称与站点名不一致，会疑惑 | 你在微信里改昵称即可，**码不用换** | ⬜ |

---

## P2 — 卫生项，顺手做或明确不做

| ID | 事项 | 实测 | 说明 | 建议 |
|---|---|---|---|---|
| P2-1 | 第三方色卡品牌名出现在代码与界面 | `MARD` 7 个文件、`Perler` 7、`盼盼` 4、`COCO` 3、`漫漫` 3、`Hama` 1 | 属于指示性使用（说明"支持这些品牌的色号"），一般没问题 | 别注册这些词、别声称官方合作、别把它们当自己的 logo；界面保留现状即可 |
| P2-2 | `console.log` 进生产 | `src/` 内 60 处，Next 默认不剥离 | 用户能在浏览器控制台看到内部日志 | 要么在 `next.config.ts` 配 `compiler.removeConsole`，要么明确接受 |
| P2-3 | `/pwa-debug` 调试页 | 存在 | **已处理**：路由级 `index:false follow:false`，`robots.ts` 也 Disallow | 无需动 |
| P2-4 | `色号对应表.csv` | 5.8 KB，**未进 git、代码零引用** | 上游根目录同名文件，本地副本 | 别放进 `public/`，留本地即可 |
| P2-5 | 第 9 / 42 / 35 类商标检索未做 | 见 BRAND-REGISTRY 章节 N-6 | 与开源问题独立，但同样卡上线 | 上线前补 |

已确认干净、不用再看的项目：`.env` / `worker/.dev.vars` 未进 git；`out/` 无上游字样；
无 source map；`contactEmail` 是自己的 `support@pindou.showai.online`；
`busuanzi`、`@vercel/analytics`、`AlphaTest`、`小红书` 全部已清除。

---

## 附录：怎么复现这份扫描

```bash
# 1. 上游授权与文件清单
curl -s https://api.github.com/repos/Zippland/perler-beads | grep -A3 '"license"'
curl -s https://raw.githubusercontent.com/Zippland/perler-beads/master/LICENSE | head -20

# 2. 生产产物里有没有漏上游字样（对已构建的 out/ 扫）
for t in 七卡瓦 zippland perlerbeadsold 豆格 小红书 AlphaTest busuanzi; do
  echo "$t -> $(grep -ril "$t" out/ | wc -l)"; done

# 3. 派生比例逐文件比对（忽略 CRLF）
git clone --depth 1 https://github.com/Zippland/perler-beads.git /tmp/upstream-pb
# 然后按本文件 P0-1 表格里的口径比对 src/ 下同名文件的 sha1
```

---

## 追加：2026-11-03 本次已执行的部分

拍板方向：**去除"我们是上游 / 永久开源"这类身份声明，同时标注来源并立重写计划。**
按这个方向做完了 P0-2 / P0-3 / P0-4，以及重写计划的建档：

| 动作 | 文件 | 说明 |
|---|---|---|
| 重写 README | `README.md` | 删掉指向上游两个站点的 badge、`git clone …/Zippland/perler-beads`、"PRs Welcome"到上游仓库的链接，以及结尾"本项目永久开源，由维护者无偿运营 perlerbeadsold…"整段身份声明；换成自有站点、自研功能说明与本地启动步骤 |
| **保留**来源标注 | `README.md` 末节「来源与授权」 | 明确本项目部分代码派生自 `Zippland/perler-beads`、上游为 AGPL-3.0、本项目不主张那部分原创。**没有删版权声明**——AGPL §5 要求保留，删掉只会多一条独立违规，且形同掩盖 |
| 权利声明建档 | `NOTICE`（新） | 上游信息、派生范围的实测数字、权利主张范围、以及"AGPL §13 义务尚未履行"的如实记录 |
| 重写计划建档 | `REWRITE-PLAN.md`（新） | 32 个派生文件按三批排序 + 数据素材单列 + 清洁室流程 + 完成定义；`DonationModal.tsx` 已标 ✅（2026-11-03 整体重写过） |
| 逐文件注释 | 10 个逐字节一致文件中的 8 个 `.ts/.tsx` | 文件头插入「来源提示」四行，指向 REWRITE-PLAN 与 NOTICE。`colorSystemMapping.json`（JSON 不能放注释）与 `favicon.ico`（二进制）只在计划表里登记 |
| 清理上游链接 | `CLAUDE.md:5` | 见下方待办，本次**未改**，因为它是 AI 协作说明文件，改动会影响同事的工作流——留给你决定是删文件还是只换链接 |

验证：`npm run build` 编译通过（注释放在 `'use client'` 指令之上是合法的，已实测）。
本次只动文档与 8 个文件头注释，**未部署**，线上产物不变。

### 仍然悬着的（这才是关键）

P0-1 没有被这次改动解决。在「公开源码 / 单独授权 / 重写完成」三者成立之前，
公开站点 + 私有仓库 + 含 21.8% 原封未动上游代码 这个组合，就是 AGPL §13 下的未履行状态。
REWRITE-PLAN 第 4 节写了这件事的量级：第一批 7 个文件是核心算法，第三批的 `page.tsx` 有 5288 行，
以周计而非以小时计。**所以短期仍需在三条路里选一条**，重写计划是终局方案，不是当下的挡箭牌。

---

## 已并入 PRELAUNCH-PLAN 的正式编号（2026-11-03）

本文的 P0/P1/P2 是扫描视角的分组，**执行以 `PRELAUNCH-PLAN-2026-10-27.md` 的编号为准**，对应关系：

| 本文 | PRELAUNCH 编号 | 说明 |
|---|---|---|
| P0-1 AGPL §13 | **L-01**（P0 区）+ **D-8**（待拍板） | 新前缀 L-* = 许可证/授权；按文档纪律，P0 未清零就不该"上线" |
| P0-2 无 LICENSE | **L-02**（P0 区） | `NOTICE` 已补，AGPL 全文未随附 |
| P0-3 README | **B-10**（已改写为"README 部分已改，来源标注保留"） | 未完成的一半转到 **B-16**（`package.json` 仍叫 `perler-beads`） |
| P0-4 CLAUDE.md | **B-15** | 本次未动，等拍板删文件还是换链接 |
| P1-1 website_qrcode | **B-01**（原有，已补 2026-11-03 复查记录） | 不另开新号 |
| P1-2 上游工具文件 | **B-14** | `.cursor/rules`、`final_review_gate.py`、`server.js` |
| P1-3 仓库/包名 | **B-16** | |
| P1-4 微信昵称 | **K-14** 附带说明 + 需人工 | |
| P2-1 色卡商标 | **B-08**（原有） | 不另开新号 |
| P2-2 console.log | **K-13** | |
| 商标检索 | **D-9** | 承接 BRAND-REGISTRY 章节 N-6 |

另外 §5.1 上线 SOP 改了两处会误报的地方：步骤 2 的 grep 禁用词里**去掉了「奶茶」**（赞赏入口已有意上线，手机首屏文案就是"请喝奶茶"），改为盯"开通/购买/解锁/会员"；步骤 3 与 8 补进 `home-mobile-ui-check` / `home-mobile-contrast` / 预缓存逐条 200 三条，并要求**对 `out/` 产物跑而不是只对 dev 跑**。
