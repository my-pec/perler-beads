# 调研报告：图片 → 拼豆（perler bead）像素图纸的算法与应用生态（2026-10-26）

> **目的**：为拼豆网站设计**可对比的多种量化算法（实验按钮）**，并给出「固定品牌色板约束下」的实用落地方案。
> **方法**：全部结论用 WebSearch / WebFetch 实际查证；Beadifier 一项直接读了 GitHub 源码；关键数值来自工具作者自己的公开实测。
> **标注约定**：
> - 【官方文档】= 工具方自己的官网/FAQ/博客
> - 【实测】= 作者自己跑出来的数据（有具体数字）
> - 【源码】= 我读了该项目的源代码
> - 【社区】= 教程/论坛/经验帖
> - 【论文】= 学术文献
> - 【二手】= 第三方对比页/聚合站转述
> - **【推断】** = 我基于上述事实做的推理，**不是查证结论**，请勿当事实引用
>
> **已知前提（不重复）**：色板是固定物理约束（MARD 291），所以这是**固定调色板映射（palette mapping）**，不是自由调色板提取。现有「卡通/真实」两模式与 6 种已测策略的实测数据由你提供。

---

## 摘要（3 分钟速读）

### 一句话结论

> **拼豆圈的事实标准是「逐格独立采样 + 感知空间最近色映射 + 默认不抖动 + 后处理去杂色」。学术界的最优解（感知加权 + 迭代修正 + 边缘保护 + 抖动）在拼豆场景被实测证明是「负优化」，因为它优化的是像素观感，而拼豆优化的是「能不能一颗颗照着摆」。**
> **所以我们该做的不是「上更高级的量化算法」，而是「把块内代表色估计算对 + 把杂色清干净 + 给用户可选的高级开关」。**

### 最重要的 5 个发现

| # | 发现 | 证据类型 | 出处 |
|---|---|---|---|
| 1 | **抖动在拼豆场景是实测的负优化**：96 格下孤立豆从 **11 格涨到 350 格**，耗时多 **3.5 倍**。作者把 Floyd–Steinberg + Atkinson 实现了之后**删掉了**。 | 【实测】 | [857god/pindou-bead-pattern README](https://github.com/857god/pindou-bead-pattern) · [掘金原文](https://juejin.cn/post/7696791074137194559) |
| 2 | **真正有效的是最朴素的「孤色清理」**：把孤立豆（四邻都不同色）从 **约 1.4% 降到约 0.2%**，代价是被强改色的格子色差变大。这是整条链里最值的取舍。 | 【实测】 | 同上 |
| 3 | **全部主流工具都是「逐格独立采样 + 最近色」**：Beadifier 源码实测就是逐像素 `getClosestPaletteEntry`；MakeBead 是「最近邻像素化 + 加权 RGB 距离」；Bitbead 是「CIEDE2000 最近色」；MakeBead 的默认度量甚至还是**加权 RGB**。**没有一家做全局调色板聚类。** | 【源码】+【官方文档】 | [Beadifier utils.ts](https://github.com/maxcleme/beadifier/blob/master/src/app/utils/utils.ts) · [MakeBead](https://makebead.com/) |
| 4 | **色差度量的「正确实现」有坑且有捷径**：CIEDE2000 在 k-d 树剪枝时**量纲不一致会稳定错配**（418 色卡 / 300 次查询可复现）；但「先取 ΔE76 的 K 个近邻再 CIEDE2000 重排」只有 **0.25%** 与全局最优不一致 —— 这是可以立刻用的性能优化。 | 【实测】+【论文】 | [掘金原文](https://juejin.cn/post/7696791074137194559) · [Sharma/Wu/Dalal 2005](https://www.hajim.rochester.edu/ece/sites/gsharma/ciede2000/ciede2000noteCRNA.pdf) |
| 5 | **Oklab 优于 CIELAB 是确定的，但 ΔE00 仍是「精度优先」时的业界标准**；W3C 的均匀性对比里 Oklab 的 RMS 全面最低（L 0.20 vs CIELab 1.70 / CAM16 0.00）。CSS Color 4/5 已把 OKLCH 定为一等公民。 | 【论文】+【官方文档】 | [W3C Lilley slides](https://www.w3.org/Graphics/Color/Workshop/slides/lilley/lilley.html) · [Ottosson Oklab](https://bottosson.github.io/posts/oklab/) |

### 我们的位置（对照外部）

| 维度 | 外部主流 | 我们现状 | 差距 |
|---|---|---|---|
| 块内代表色 | 众数/均值/最近邻 | 「卡通」= **精确 RGB 众数（照片上≈随机）**、 「真实」= sRGB 均值 | ❌ 卡通模式在照片上等于随机取样 |
| 距离度量 | CIEDE2000 / CIE76 / 加权 RGB / Oklab | **Oklab 欧氏距离** | ✅ 已优于 MakeBead 默认（加权 RGB） |
| 全局调色板 | ❌ 几乎无人做 | ❌ | 🟡 机会点但**不是共识** |
| 抖动 | 大多提供开关，**默认关**；有实测反对 | ❌ 无 | ✅ 保持关是对的，但可以加「受控开关」 |
| 去杂色 | ✅ 几乎人人都有（3×3 众数 / BFS 连通域） | ✅ 有 BFS 区域合并 | ✅ |
| 施工引导 | 记录进度（点击/拖拽标记） | 颜色级三档引导 | 参见 `ALGORITHM-REVIEW-2026-10-26.md` |

---

# 第一部分 · 主流拼豆应用与工具：各自用了什么算法

## 1.1 工具总览对比表

| 工具 | 域名 | 块内采样 | 距离度量 | 全局调色板 | 抖动 | 杂色清理 | 色号体系 | 施工引导 | 备注 |
|---|---|---|---|---|---|---|---|---|---|
| **Beadifier** | beadifier.eremes.xyz | 逐像素（canvas 缩放后逐像素取样） | **Euclidean / CIE94 / CIE2000 三选一**（默认 Euclidean） | ❌ | ✅ FS + **hardness 强度滑杆** | ❌（无 per-bead 编辑） | 15 套色板含 2.6mm 迷你线 / Perler Caps / Diamond Dotz，**可混用品牌** | ❌ | MIT 开源，Angular+TS，SVG/XLSX 导出独有 |
| **Beadify（拼砌模式）** | beadify.app | 图像类型自适应：**Flat art / Photo-grade（edge-aware quantization）/ Pixel-exact** | 未明示算法，仅称「edge-aware quantization」 | ❌ | Pixel Art 预设**明确不抖** | ✅「clean up one-off bead colors」 | Perler/Hama/Artkal，16/24/32+ 色 | ✅ **Crafting 模式**：点/拖/键盘标记，显示完成数与百分比 | 三模式工作台：Compare → Pattern → Crafting |
| **Beadify（英文站）** | beadifyapp.com | 「edge-aware quantization to keep contour lines crisp」 | 未明示 | ❌ | Pixel Art 预设不抖 | ✅ | Miyuki / Preciosa / Toho | ✅ Crafting | 主打串珠（seed bead），非熔珠 |
| **MakeBead** | makebead.com | **最近邻像素化缩放** | **5 种**：加权 RGB / 加权欧氏 / CIE76 / CIE94 / **CIEDE2000**（默认加权 RGB） | ❌（自述「frequency-based reduction」） | **6 种**：FS / Atkinson / Sierra / Stucki / Burkes / 关闭 | ✅ 洪水填充 + 编辑器工具 | Perler 103 / Hama 92 / Artkal 199 / Nabbi 30 / **MARD 185·221·291** | ✅「开始制作」：点击切换、拖动连续标记、Shift+拖框选、localStorage 续做 | ✅ **唯一有量化换色次数对比数据的工具** |
| **Bitbead** | bitbead.app | **Auto / Dominant / Smooth 三档**（Auto 按边缘选择） | **CIEDE2000**（Quality: Fast/Standard/High） | ❌ | ✅ FS | ✅ **Merge rare colours**（按数量丢弃）+ **Clean tiny regions**（小区域并入邻居 + 保留最大连通体） | **MARD 221 / MARD 291 / COCO 291** / Perler / Hama / Artkal / Artkal Mini | ❌（只导出） | ⭐ **唯一同时支持 MARD 291 + CIEDE2000 + 采样三档的公开工具** |
| **BeadForge** | beadforge.com | 「Each cell averages the pixels it covers」（区域平均） | 「mathematically closest bead」 | ❌ | ✅（照片开、logo 关） | ✅ 建议 8–20 色 | Perler 103 / Hama 92 / Artkal S 199 / Nabbi 30 | ✅ Craft Mode，按板推进 | 用 beadcolors 数据 |
| **拼豆Studio (Pindou-Studio)** | GitHub | **区域均值（Lab）+ 7×7 px/格采样** | **CIEDE2000（默认）或 Oklab** | ✅ **K-means++，边缘/显著性加权采样** | ✅ FS 蛇形 / Bayer 4×4，**默认由图片类型决定** | ✅ **孤立豆清理 + 棋盘抑制 + ICM 空间精炼** | 品牌 ID → hex | 有工程化校验 | ⭐ **算法最完整的开源中文项目** |
| **Perler-Bead-Pattern-Generator** | GitHub (g1111yn) | **平均（linear RGB）/ 中位数 / 最近邻** | **CIEDE2000**（用 Sharma 34 组数据验证） | ✅ **色数上限时先 median-cut 再匹配** | ✅ 3 档（关/Atkinson/FS），**默认关** | ✅ **3×3 窗口众数去孤点** | **MARD 291** / Artkal S 199 / C 174 / Perler 103 / Hama 92 | — | ⭐ **设计文档写得最清楚**，有 CIEDE2000 正确性保证 |
| **bead-pattern-generator** | GitHub (ya-chang) | **均值 / 主色 / 智能（边缘保主色）/ 像素图 四档** | **CIEDE2000** | ❌ | ❌ | ✅ 相似度合并 / K-Means 聚类 / 去杂点 | MARD 221 | — | 纯前端单文件 |
| **bead-pattern-generator** | GitHub (hiro-sys) | 可选 resizing method | **CIE76**（作者说 CIEDE2000「实践中已足够」） | ❌ | ❌ | ✅ 颜色限制/减少 | Perler 100 / Nano 55 | — | 作者自述考虑过 CIEDE2000 但选了更简单的 |
| **Pixelit** | GitHub (giventofly/OYcedar) | 缩放到 canvas + `imageSmoothingEnabled=false` | **RGB 欧氏距离** | ❌ | ❌ | ❌ | 默认 16 色 / 4 色 / 灰度 / 自定义 | ❌ | 像素画工具，非拼豆专用 |
| **color-thief v3** | npm `colorthief` | MMCQ（改版 median cut），**新增 OKLCH 路径** | Median cut（非最近色） | ✅ 提取 K 色 | ❌ | — | 输出 hex | ❌ | 自由调色板提取器，**不是 palette mapping** |
| **libimagequant / pngquant** | libimagequant.org | 改版 median cut + 感知加权直方图 + 反馈迭代 + **Voronoi(k-means) 修正** | Lab 空间 | ✅ 提取 K 色 | ✅ **仅在「相邻像素同色且非边缘」处扩散** | 内建 | — | — | ⭐ **算法思想可移植，色板不能照搬** |

> 出处：
> - Beadifier 【源码】：`src/app/model/matching/matching.model.ts`（Euclidean/CIE94/CIE2000 三个类）、`src/app/utils/utils.ts`（`reduceColor` 逐像素 + FS 抖动 + hardness）、`src/app/model/configuration/dithering-configuration.model.ts`（`enable=false, hardness=100`）
> - Beadify (beadify.app) 【官方文档】：[how-to-use-perler-bead-patterns](https://beadify.app/how-to-use-perler-bead-patterns) · [首页](https://beadify.app/) · [Hama preset 页](https://beadify.app/hama-bead-pattern-maker)
> - Beadify (beadifyapp.com) 【官方文档】：[首页](https://beadifyapp.com/) · [blog: how-to-use-beadify](https://beadifyapp.com/blog/how-to-use-beadify.html)
> - MakeBead 【官方文档】：[Hama 页面 FAQ](https://makebead.com/zh-Hans/hama-bead-pattern-maker) · [About](https://makebead.com/about/) · [pixel-beads.net 对比](http://makebead.com/pixel-beads-alternative) · [Beadifier 对比](http://makebead.com/zh-Hans/beadifier-alternative)
> - Bitbead 【官方文档】：[bitbead.pomodiary.com/en/generator](https://bitbead.pomodiary.com/en/generator) · [开源数据仓库](https://github.com/pomodiary/bitbead.app/tree/main/data)
> - BeadForge 【官方文档】：[guide](https://beadforge.com/guides/fuse-bead-pattern-generator-guide)
> - 拼豆Studio 【官方文档】：[GitHub README](https://github.com/Aswellle/Pindou-Studio/)
> - g1111yn 【官方文档】：[设计文档 §8](https://github.com/g1111yn/Perler-Bead-Pattern-Generator/blob/main/docs/superpowers/specs/2026-08-09-pindou-pattern-generator-design.md)
> - ya-chang 【官方文档】：[GitHub README](https://github.com/ya-chang/bead-pattern-generator)
> - hiro-sys 【官方文档】：[dev.to 技术文章](https://dev.to/hirosys/i-built-a-fuse-bead-pattern-generator-using-kiro-and-claude-opus-deployed-on-aws-amplify-1p9o)
> - Pixelit 【二手/源码摘要】：[deepwiki](https://deepwiki.com/giventofly/pixelit/1.1-what-is-pixelit)
> - color-thief 【源码摘要】：[deepwiki color-thief v3](https://deepwiki.com/lokesh/color-thief/3-color-extraction-algorithm)
> - libimagequant 【官方文档】：[pngquant.org](https://pngquant.org)

## 1.2 逐个工具深挖：它到底怎么把照片变成图纸

### 1.2.1 Beadifier（开源，我读了源码）——「最正统的自由派」

**流程**（源码级）：
1. 图片按 `drawImageInsideCanvas` 缩放到 bead 网格尺寸（canvas 直接就是网格分辨率）→ **浏览器原生缩放**（默认双线性）。
2. `reduceColor()` 逐像素遍历 `ImageData`，对每个不透明像素调 `getClosestPaletteEntry(palettes, color, matching)`。
3. `getClosestPaletteEntry` 用 lodash `_.minBy` 在**所有启用色卡条目**里按 `matching.delta` 取最小 —— 所以它天然支持「多品牌混用 + 单色禁用」。
4. 若 `ditheringConfiguration.enable`，按 Floyd–Steinberg 权重（7/16 右、3/16 左下、5/16 下、1/16 右下）把量化误差扩散出去，**权重统一乘以 `hardness/100`** → 这就是它的「抖动强度」滑杆。
5. 误差累加在 **RGB 空间**（不是感知空间），且 `quantError` 用的是「原始色 − 匹配色」。

**颜色匹配三选一**（`matching.model.ts`）：
- `Euclidean`：RGB 欧氏 + alpha 项，**默认**
- `DeltaE (CIE94)`：注意其实现里 `sc = 1.0 + 0.045*c1`、`sh = 1.0 + 0.015*c1` —— 严格说这是 CIE94 的**图形工业变体**而非原公式（原文用的是 `c1` 与 `SL=kL·KL` 的另一套定义），但足够用。
- `DeltaE (CIE2000)`：**完整实现 Sharma 的 Excel 测试套件**（代码注释里明确写了 “All credit goes to G.Sharma himself”）。

**结论**：Beadifier 是一个**极简、纯最近色、无全局优化、无杂色后处理**的实现。它的价值不在算法，而在**色卡覆盖广度**（15 套、含 2.6mm 迷你线、可混品牌）和**导出格式**（SVG / XLSX 是免费工具里独有的）。

> 【推断】Beadifier 的算法质量其实**低于**我们（它默认 Euclidean，且没有杂色清理），但它的**产品完整度**（色卡 + 导出）值得抄。

### 1.2.2 Beadify（beadify.app）——「工程化最完整」

**转换管线**（官方文档描述）：
- **三模式**：
  - `Flat art (faithful)`：logo/图标/文字，「no dithering, no saturation boost, no edge sharpening — flat areas stay flat and lines stay clean」。
  - `Photo-grade`：「**uses edge-aware quantization so shapes hold their outlines**, and it handles smooth tonal transitions the way a photo needs」。
  - `Pixel-exact`：检测像素画网格，1 像素 = 1 豆，无重采样无模糊。
- **Stash 功能**：勾选「我有的豆子」，只在这个子集里匹配。
- **一键清理**：「clean up one-off bead colors before export」（Pro/Ultra）。

**Crafting 模式的具体交互**（[官方页面](https://beadify.app/how-to-use-perler-bead-patterns)）—— 逐字记录：
- 定位：「**A making view that leaves the design alone**」，「Crafting tracks physical placement progress separately from Pattern editing and export history」。
- 标记：「Mark completed cells with a **click, a drag across neighboring cells, or keyboard controls**」。
- 进度：「See the **completed count and percentage**」。
- 重置：「Clear the local placement record **after confirmation** without changing the Pattern design」。
- **它明确不替你选节奏**：「**Pick a physical making rhythm that suits the Pattern; Crafting records what is complete rather than choosing the rhythm for you.**」
- 官方给的两种节奏建议：「**Work one color at a time**」（用图例找到颜色、摆完该色、标记每个完成的格）、「**Move across a row or small section**」。
- 「Check for missed beads — Use the remaining unmarked cells to scan the board before ironing」。

> ⚠️ **重要发现**：Beadify 明确把「节奏选择」**交给用户**，只提供进度记录。也就是说，**即使是最成熟的商业工具，也没有做「当前该摆哪一段」的自动引导**。这说明自动施工引导目前**没有市场共识**，我们若要做，属于**领先而非对齐**——需要保守（给选择权，不要替用户决定）。

**拼豆模式导出**：PDF 含 numbered chart / letter-coded beads / wordchart / shopping list with bead counts；Pro 起加色号。

### 1.2.3 MakeBead ——「唯一公开量化对比数据的工具」

**算法**（官方 FAQ 逐字）：
> 「MakeBead 会用**最近邻像素化算法**把图片缩放到你选择的网格尺寸，然后用**加权 RGB 距离算法**把每个像素匹配到最接近的 Hama 颜色。」

- 默认度量 = **加权 RGB**（不是 CIEDE2000）。CIEDE2000 是高级面板里的可选项。
- 5 种度量：加权 RGB / 加权欧氏 / CIE76 / CIE94 / CIEDE2000。
- 6 种抖动：FS / Atkinson / Sierra / Stucki / Burkes / 关闭。
- 色数上限：`Max Colors` 滑杆默认 5–50，可手输到全色板。

**对「杂色」的官方建议**（这是最值钱的一段）：
> 「"杂色(confetti)"在低对比度照片中很常见。三个解决办法：(1) 把最大颜色数降到 **8–15**；(2) 启用 **Floyd–Steinberg 抖动**；(3) 在「图像调整」面板中提高对比度。」

> 【推断】注意 (2)：MakeBead 把**抖动当作解杂色的手段**（抖动能让低对比度区域看起来更连续），这与 857god 的实测结论（抖动让孤立豆从 11 涨到 350）**方向相反**。这说明「抖动消除色带」与「抖动制造噪点」是一体两面：**在屏幕上好看 ≠ 在实物上好做**。这是我们做按钮时必须向用户解释清楚的核心 trade-off。

**施工引导 / 换色次数数据**（[官方教程页](https://makebead.com/how-to-make-perler-beads/)，逐字）：
> 「There are three ways to fill a board… What differs is **how often you change color**, because every change means a new bowl and another chance to pick the wrong one.」
> 「**Placed row by row, the strawberry needs 78 changes of color. One color at a time needs 6. Outline first also needs 6**, and after the outline every bead lands inside a shape that is already on the board.」
> 「For most designs, **start with the outline, then place the small details, and leave the big single-color areas until last**: they fill in around what is already there, and they are the least likely to go wrong.」

配套数据：
- 材料清单 **+10%**（「Have about 10% more of each color than the count」）。
- 每 5 格加粗线、每 10 格再加粗。
- 「One color per bowl」，「**Similar shades apart**: Red and Cranapple, White and Pastel Yellow, Black and Dark Grey are easy to confuse under indoor light. Keep them at opposite ends of the tray.」
- 熨烫前四查：**Missing / Wrong / Shifted / Tipped**。
- 施工追踪：点击切换、拖动连续标记、**Shift+拖动整片框选**、localStorage 续做。

### 1.2.4 Bitbead（bitbead.app）——「最接近我们理想形态的竞品」

⭐ **它同时支持 MARD 291 + CIEDE2000 + 采样分档 + 杂色清理**，是最直接的参照物。

面板项与算法对应（[官方页面](https://bitbead.pomodiary.com/en/generator)）：

| 控件 | 说明 |
|---|---|
| `Brand palette` | Perler / **MARD 221** / **MARD 291** / **COCO 291** / Hama / Artkal / Artkal Mini |
| `Size preset` | Small 40 / Medium 58 / Large 80 |
| `Max colours` | 色数上限 |
| `Quality` | **Fast / Standard / High**，High 标注「**CIEDE2000 — best colour fidelity**」→ 推断：Fast/Standard 用更便宜的度量（很可能 ΔE76/加权 RGB），High 用 CIEDE2000 |
| `Sampling` | **Auto / Dominant / Smooth**：「Auto: Chooses dominant sampling for hard edges, smooth sampling for photos and gradients」→ **这就是块内代表色分档** |
| `Merge rare colours` | 「Merges the least-used colours into their **nearest neighbour** — the number is how many colours to drop」 |
| `Clean tiny regions` | 「Tiny colour regions merge into neighbors, and **only the main connected bead component is kept**」 |
| `Auto-remove background` | 「Skip transparent pixels and uniform corners — leave those cells empty」 |
| `Floyd–Steinberg dithering` | 「Smoother gradients but **more noise**」 |

**它给的色数建议**（值得抄进我们的 UI）：
> 「a bead chart that **reads well from across the room usually has 8 to 20**. Start low, raise the count only where detail disappears, and merge colours used for a handful of beads — each is another bag to buy.」

**色卡数据的重要发现**（[作者 V2EX 帖](https://www.v2ex.com/amp/t/1232818)，【官方/作者自述】）：
> 「**COCO 和 MARD 291 是同一套色卡换了编号**：291 个色里 290 个 hex 一致，但两边都有的色号只有 48 个，且各指不同颜色。照着色号平移会买错豆子。」
> 「**MARD 是 MARD 291 的真子集**，色号和 hex 完全一致，只少 70 个色。」
> 「**往 Hama 转最难**，89 色的盘子，别家只有约三分之一能在 ΔE<5 内配上，高饱和青色系直接没对应品。」
> 作者的 CIEDE2000 实现「每次运行会拿 **Sharma 等人 2005 年那 34 组官方参考数据自检，不通过就拒绝输出**」。

> 【推断】Bitbead 的 `Sampling: Auto/Dominant/Smooth` = 我们要做的「卡通/真实」按钮的**正确形态**：不叫「卡通 vs 真实」，而叫「**主色（硬边缘）/ 平滑（照片渐变）/ 自动**」，因为它描述的是**算法行为**而不是**图片类型**，用户更容易理解「自动」。

### 1.2.5 拼豆Studio（Aswellle/Pindou-Studio）——「算法最完整」

**完整管线**（[README](https://github.com/Aswellle/Pindou-Studio/)）：

```
选图门控（类型 / 30MB / 4000万像素；PNG IHDR · JPEG SOF 文件头在解码前判定）
  ↓ HEIC / PDF 先栅格化成 PNG（动态 import，不进主包）
useImageQuantizer.js（主线程降采样 ≤3000px，Transferable ArrayBuffer 零拷贝）
  ↓
imageQuantizer.worker.js（Web Worker，不阻塞 UI）
  1. 提取图像特征（唯一色 / 平坦度 / 饱和度 / 肤色占比 / 边缘密度）→ 类型分类（logo/插画/人像/风景）
  2. K-means++ 选取调色板（Lab；边缘与显著性加权采样，颜色预算按类型调整）
  3. 区域均值色（Lab）+ 感知色差匹配（CIEDE2000 或 Oklab ΔE）
  4. 能量函数：边缘/显著性保护图 → 保真度权重 + 误差扩散门控
  5. 抖动：Floyd-Steinberg 蛇形 / Bayer 4×4（默认由图片类型决定）
  6. ICM 空间精炼（短边 ≤120）+ 孤立豆清理 + 棋盘抑制
```

关键参数：
- 区域采样 **7×7 px/格**；输入上限 3000px
- 色彩空间可选：**lab（CIEDE2000，默认）/ oklab（OKLab 欧氏距离）**
- 自动网格：候选 **57 / 87 / 114 / 140** 长边，按「边缘密度 + 唯一色比例」推荐，每颗豆至少约 2 源像素
- 自动配色数：按网格长边推荐 **12 / 24 / 36 / 48 / 64**
- 抖动：FS **蛇形**（避免方向性偏置）/ Bayer 4×4，**默认由图片类型决定**
- ICM 只在 **短边 ≤120** 时启用
- Web Worker + Transferable ArrayBuffer **零拷贝**

> 【推断】这是目前**最接近「论文级算法」的开源中文项目**，但它的复杂度对我们偏高（显著性检测 + 能量函数 + Worker 零拷贝是一整套基建）。它的**可借鉴点**是：①「边缘/显著性保护图」这 3 个字；②「棋盘抑制」（checkboard suppression）—— 我们目前**没有**这个去噪维度；③「抖动默认由图片类型决定」的思路。

### 1.2.6 g1111yn/Perler-Bead-Pattern-Generator ——「设计文档最清楚」

**降采样三档**（[设计文档 §8.1](https://github.com/g1111yn/Perler-Bead-Pattern-Generator/blob/main/docs/superpowers/specs/2026-08-09-pindou-pattern-generator-design.md)）：
- **平均（默认）**：「区域算术平均，**在 linear RGB 空间平均而非 sRGB** —— 在 sRGB 空间直接平均会让结果偏暗。」
- **中位数**：「取区域内各通道中位数，**抗噪点，适合手机拍的照片**。」
- **最近邻**：「取区域中心像素，适合原本就是像素画的输入。」

**匹配**（§8.2）：
- 用 CIEDE2000 在 Lab 空间找最近邻，「RGB 欧氏距离在肤色和渐变上表现明显更差」。
- 性能：「200×200 = 40000 格 × 291 色 = **1160 万次 CIEDE2000**，直接算会卡。但降采样后的独立颜色数远小于格数。因此：**先收集 unique colors（用 Map），每种只匹配一次**，再映射回全网格。」
- 「先不上 Web Worker。若实测 200×200 仍有可感卡顿，再加 —— **不预支复杂度**。」

**抖动默认关**（§8.3）：
> 「误差扩散在屏幕上看着平滑，但在拼豆上**每一颗孤立噪点都是一次实打实的手工劳动，且拼出来比轻微色带更难看**。」
> 「误差在 **linear RGB 空间累加，不在 Lab 空间**。在感知空间累加误差会**扭曲扩散权重**，这是容易写错的地方。」

**色数上限的量化顺序**（§8.4）⭐ **这是本次调研最重要的可落地结论之一**：
> 「用户设『最多 N 色』时：**先在 Lab 空间对采样结果做 median-cut 得到 N 个代表色，每个代表色再匹配到调色板**。」
> 「**不采用『先全量匹配再合并相近色』** —— 后者会因为匹配阶段已经把相近色打散到不同豆号，合并时**无法恢复全局最优**。」

**去孤点**（§8.5）：「3×3 窗口扫描，若中心格的颜色在该窗口内出现次数 ≤ 阈值，替换为窗口内众数色。」

**CIEDE2000 正确性保证**（README）：「实现通过 **Sharma/Wu/Dalal (2005) 官方 34 组测试数据**验证。」

### 1.2.7 857god/pindou-bead-pattern ——「最有价值的一份负面结论」

作者把商业 App「趣拼豆」的核心算法开源（MIT）。README 里的「已知取舍」段落是本次调研**信息密度最高**的公开材料：

> 「结构层里的『柔和降噪』、匹配层的『匹配层平滑』与『块面统一』这三个档位，实测**开到最大也几乎不改变结果** —— 它们判断『邻域主色是否占优』，而在此之前区域合并已经把平面区域抹平了，主色就是格子自己。**不要期待明显效果**。真正有效的是**孤色清理**（去杂色）：它把孤立豆（四邻都不同色的格子）从 **约 1.4% 降到约 0.2%**，代价是被强改颜色的格子色差会变大。」

> 「结构层的空间平滑在不改动聚类/区域合并档位时**基本是空转**（实测只影响 4 格）。」

**他的标准档位表**（按像素大小分档，每档 8 个滑块取值）：
| 像素大小 | 背景简化 | 颜色简化 | 色块清晰度 | 线条保留 | 柔和降噪 | 去杂色 | 匹配层平滑 | 块面统一 |
|---|---|---|---|---|---|---|---|---|
| 20–52 | 2 | 2 | 2 | 2 | 1 | 1 | 1 | 2 |
| 53–63 | 2 | 0 | 2 | 2 | 1 | 1 | 1 | 2 |
| 64–103 | 1 | 0 | 1 | 1 | 1 | 1 | 2 | 3 |
| 104–149 | 0 | 0 | 1 | 1 | 0 | 3 | 3 | 4 |
| ≥150 | 0 | 0 | 0 | 0 | 0 | 2 | 2 | 3 |

**可复现的自检数据**（`?autotest=1`）：
```
structure=52x52  occupied=1872  empty=832  structureElapsedMs=155
match=52x52  colors=21  mean=6.62  median=6.02  max=19.19  isolated=8  matchElapsedMs=50
```
> 【实测】**这是唯一一个公开的「色数 / 平均色差 / 中位色差 / 最大色差 / 孤立豆数」五元组**，可以直接作为我们对比实验的指标口径参考。

**他的五步管线**（README/掘金）：
> 「现在真正在跑的不是某个『高级采样核』，而是一串组合：**降采样 → 区域合并 → 色彩简化 → 采样增强 → 空间平滑**。质量不是靠单点聪明换来的，是靠把这五步的档位调对。」

**方板模型**：「格数恒等于『像素大小²』，源图等比缩放后居中，**非等比的部分留白而不是拉伸**，所以预览永远是正方形。拉伸会把一张竖构图的人物照压扁，留白只是损失边缘。」

**删除代码的工程教训**（README「算法来源与验证」）：删掉 735 行（21.5%），包含 141 行「经典降采样管线 `pixelizeImageData`」（开关被硬编码成永远走新管线）、「抖动 applyDithering / Floyd–Steinberg / Atkinson / calculateGradients / addError」147 行。
验证方法：「删除前后各跑一遍同一组场景（标准模式 52/96/150/200 格…），逐项比对**结构网格指纹、匹配色号指纹、色数、平均色差、孤立豆数** —— 除下面这一处外**逐项完全一致**，匹配色号**逐格 0 差异**。」

> 【推断】**「逐格 0 差异」的回归验证方法应直接抄进我们的 verify 脚本**。这是把「重构算法」变成「可安全重构」的最低成本手段。

### 1.2.8 BeadForge ——「印刷管线最可配置」

【官方文档】[guide](https://beadforge.com/guides/fuse-bead-pattern-generator-guide)：
- 「**Each cell averages the pixels it covers**」→ 区域平均。
- 「Each cell's color is compared against a palette of real fuse bead colors, and the **mathematically closest bead** is chosen. This is the step you can't reliably do by eye.」
- 「**Fuse bead palettes have far fewer dark shades than a photo does, so shadows tend to collapse into black.** Raising brightness slightly and contrast moderately keeps the subject legible. A small saturation boost helps washed-out photos land on more vivid beads.」⭐ **这是所有工具里唯一明确讨论「色板暗部不足 → 阴影塌成黑」并给出对策的**，对我们很有价值。
- 抖动建议：「Turn it on for **photos: skies, skin tones, sunsets, fur** — anything with gradients. Turn it off for **logos, pixel art, text, and flat cartoon art**, where speckle reads as noise.」
- 尺寸哲学：「A standard pegboard is 29×29 pegs — 841 beads. This is the entire resolution budget of a single-board project. For comparison, even a tiny smartphone photo has about **14,000× more pixels**.」
- 「**Match the palette to your stash first, then judge the preview.** A pattern that assumes 30 colors you don't have isn't a pattern, it's a shopping list.」

### 1.2.9 中文圈与小程序生态

| 来源 | 算法要点 | 出处类型 |
|---|---|---|
| **bitbead.pomodiary.com** | MARD 221/291 + CIEDE2000 + Sampling Auto/Dominant/Smooth + Merge rare colours + Clean tiny regions | 【官方文档】 |
| **拼豆Studio** | K-means++ 边缘加权 + 能量函数保护图 + ICM + 棋盘抑制 | 【官方文档】 |
| **g1111yn/Perler-Bead-Pattern-Generator** | linear RGB 平均/中位数/最近邻 + CIEDE2000 + median-cut 在前 + 3×3 去孤点 | 【官方文档】 |
| **ya-chang/bead-pattern-generator** | 均值/主色/**智能（边缘保主色）**/像素图 + CIEDE2000 + Sobel 边缘保护去背景 | 【官方文档】 |
| **hiro-sys/iron-beads-designer** | CIE76（明确说"虽然考虑过 CIEDE2000，但 CIE76 对 ~100 色板已足够"） | 【官方文档】 |
| **kchong75/beadify（Python CLI）** | CIEDE2000（Lab）+ 区域感知滤波降采样 + **AI 辅助调整**（只决定亮度/对比度/描边，不生成像素）+ 40 个 pytest | 【官方文档】 |
| **掘金「拼豆小程序背后用了什么算法」** | 4 步：Lab 匹配 → 抖动 → **去孤立噪点（BFS 连通区域，同化到周围面积最大色）** → **低频色合并（占比 <3% 强行并到最近高频色）** → 背景洪水填充 | 【社区】 |
| **自研拼豆小程序（掘金）** | **K-means++ 聚类选色 → CIEDE2000 色卡匹配 → Floyd–Steinberg（可选）** | 【社区】 |
| **「拼豆图纸生成器 — 设计文档」** | 最近邻 + Lab + CIE76 + K-means + 剔除孤立噪点 + 颜色数量通常限制 15–48 | 【社区】 |
| **linux.do 讨论帖** | 社区结论：「像素画，然后**再压色**，这个颜色映射算法你可以看压缩什么的」「或者去**逆向一下市面上拼豆板子软件的算法**」 | 【社区】 |

> 【社区】那篇「拼豆小程序背后用了什么算法」写得比多数论文清楚，**关键点**：
> 「第三步：把逼死强迫症的杂色『一刀切』……**第一剂：去孤立噪点**。算法用『连通区域搜索』(BFS) 检查每一个色块。如果某个颜色只有孤零零的几颗，周围全是另一个颜色，就直接把它『同化』掉 —— 变成周围**面积最大的那个颜色**。这招对付镜头反光造成的白色小点特别有效。」
> 「**第二剂：低频颜色合并**。算法先统计每个颜色的使用频率，然后把占比极低的色号(比如低于总格子数的 3%)，强行合并到视觉距离最近的高频色号上去。」
> 「第四步：背景到底怎么自动去掉的？……从图纸的**四个边缘**开始，执行一次『洪水填充』。」

## 1.3 工具能力矩阵：我们缺什么

| 能力 | 谁有 | 我们有吗 | 建议 |
|---|---|---|---|
| 感知色差 CIEDE2000 | Bitbead / g1111yn / ya-chang / Beadifier(可选) / MakeBead(可选) | ❌ 只有 Oklab | **做**：作为「精确模式」可选 |
| Oklab ΔE | 我们 / 拼豆Studio / color-thief v3 | ✅ | 保留为默认 |
| 采样分档（主色/平滑/自动） | Bitbead / ya-chang(4档) / g1111yn(3档) | ⚠️ 只有「卡通/真实」两档 | **重命名并扩展** |
| 色数上限在量化**之前** | g1111yn | ❌ | **抄**（见 §4.3） |
| 全局聚类 | 拼豆Studio / g1111yn / 社区小程序 | ❌ | 做「实验按钮」，非默认 |
| 边缘保护（不覆盖轮廓） | 拼豆Studio / ya-chang(Sobel) / 社区「连通性判结构」 | ❌ | 值得做 |
| 棋盘抑制 | 拼豆Studio | ❌ | **值得做，成本低** |
| 抖动（受控） | 大多有 | ❌ | 做但**默认关**、且**门控在平坦区** |
| 自动去背景 | 几乎都有 | ✅ | — |
| 库存/Stash 模式 | Beadify / MakeBead / Bitbead / BeadForge / g1111yn | ✅（我们有 inventory） | — |
| 施工进度记录 | Beadify / MakeBead / BeadForge | ✅ | — |
| **自动「当前该摆哪段」引导** | **无人做** | ⚠️ 颜色级 | **领先点，但要保守**（见 §2.4） |
| 换色次数可见 | MakeBead | ❌ | **低成本高价值** |
| 材料清单 +10% | MakeBead | ❌ | 低成本高价值 |
| 5 格加粗线 | MakeBead / 拼豆Studio | ⚠️ 只有 10 格线 | 低成本 |
| 分板 PDF（每板一页 + 该板用豆） | MakeBead / Beadify Pro / spritefuse / 拼豆创坊 | ❌ | 中成本 |
| 建议色数 | 拼豆Studio / Bitbead / BeadForge | ❌ | 低成本 |

---

# 第二部分 · 施工引导：各家怎么告诉用户先拼哪

## 2.1 引导方式全景

| 流派 | 代表 | 交互形态 | 是否「自动推荐」 | 换色次数 |
|---|---|---|---|---|
| **A. 逐行推进 + 当前行高亮** | Beadify（拼豆創坊，中文站）、spritefuse、大多数中文入门教程、MakeBead 新手页（「Work in rows, top to bottom」）、Beadify Crafting 的「Move across a row or small section」 | 画布上当前行/当前区域高亮，点格子记录 | 半自动（行是自动的，节奏是用户选的） | 78（MakeBead 草莓图） |
| **B. 一色一次** | Pixel Art Paradise、MakeBead、BeadsHub、MakeBead 新手页也写「一次只摆一种颜色」 | 图例选色 → 摆该色全部 → 换色 | 全自动（颜色是自动选的） | 6 |
| **C. 轮廓先行** | MakeBead（数据最优）、yayascreativestudio | 先摆剪影/外轮廓 | 全自动 | 6 |
| **D. 分层：轮廓→细节→大块** | MakeBead 明确推荐、pixel-beads（中文） | 分层排序 | 全自动 | 低 |
| **E. 分区/分块** | pindoupic、spritefuse（PDF 分板页）、perler-pattern-generator（切片导出）、MakeBead 分板 PDF | 按 29×29 板或 10×10 区块推进 | 半自动（块是自动的） | 中 |
| **F. 中心线 / 自下而上** | pindou.art（对称件从中心向两侧）、儿童教程（从底部往上） | 基准线扩散 | 自动 | 中 |
| **G. 只记录不引导** | Beadify Crafting（beadify.app）、MakeBead「开始制作」、BeadForge Craft Mode | 点击/拖拽/Shift 框选标记，显示完成数与百分比 | **不自动** | 由用户自选 |

**市场现实**：**所有主流商业工具都停在 G（只记录）**。Beadify 甚至明确写「Crafting records what is complete rather than choosing the rhythm for you」。

## 2.2 唯一的量化对比数据

MakeBead 草莓图（【实测】【官方文档】）：
| 摆法 | 换色次数 |
|---|---|
| 逐行 row by row | **78** |
| 一色一次 one color at a time | **6** |
| 轮廓优先 outline first | **6** |

> 换色次数是社区公认的**核心效率指标**：每次换色 = 换一碗豆 + 一次拿错色的机会 + 一次注意力切换 + 一次「我现在在哪」的重新定位。
> ⚠️ 注意：这是**单一图案**的数据点，**不是统计量**。不同图案差异会很大。

## 2.3 各家的防错习惯（低成本可产品化）

| 习惯 | 出处 | 我们能不能做 |
|---|---|---|
| 先按清单分色到小碗，**按清单顺序摆碗** | MakeBead、BeadsHub | ✅ 清单已有 |
| **相近色分开放两端**（Red/Cranapple、White/Pastel Yellow、Black/Dark Grey） | MakeBead（逐字举例） | ✅ 我们的色板有亮度排序，可自动分组 |
| 每色备料 **+10%** | MakeBead、Beadify（自动预留 10%） | ✅ 容易 |
| 图纸 **5 格加粗 + 10 格主线** | MakeBead、拼豆Studio | 🟡 我们只有 10 格 |
| 每 5~10 行核对一次 | BeadsHub、MakeBead | ✅ |
| 熨烫前四查：漏豆/错色/错位/歪豆 | MakeBead | ✅ 可做成 checklist |
| 分板 PDF（每板一页 + 该板用豆 + 总览页） | MakeBead、Beadify Pro、spritefuse | 🟡 我们只有单张 |
| **先按轮廓再填** | 全体共识 | ✅ |
| 熨烫纸 + 中温 + 边角先熨 + 冷却后翻面 | perlerst、perlerbeads.net | 📄 内容页 |

## 2.4 【推断】施工引导的产品决策

考虑到**没有任何主流工具做自动引导**，我们的策略应该是：

1. **不要替用户决定节奏** —— Beadify 的产品哲学（记录而非决定）是市场验证过的。
2. **但要把「当前该做什么」变得可见** —— 我们的现状（只高亮当前色、用户仍需满图找同一色）**比 G 还差**：G 类工具至少用户可以自己选一个色集中摆，而我们连这个都做不到（我们按「颜色」高亮整幅，实际上等价于 B）。
3. **最小可行改进 = 加「当前行高亮」+「当前色全部格子高亮」二选一 + 换色次数计数**。这三条都是低成本、零争议的。
4. **自动段级引导可以作为实验功能**，但要给「逐行 / 一色一次 / 轮廓优先」三个明确开关（这正是 MakeBead 交互式对比的三种）。

> 【推断】**「换色次数」是这个产品里最值得加的一个数字**：它是唯一一个能把「怎么摆更省事」量化给普通用户的指标，且已有公开参照值（78 vs 6）。

---

# 第三部分 · 学术与图像处理侧的固定调色板映射算法

## 3.1 先厘清：拼豆是 palette mapping，不是 palette extraction

| | 自由调色板提取（extraction） | 固定调色板映射（mapping）← **我们的场景** |
|---|---|---|
| 目标 | 从图里**提取** K 个代表色 | 把每个像素**映射**到既定的 K 色（品牌色号） |
| 典型算法 | median cut / octree / k-means / NeuQuant / MMCQ | 最近色搜索（+ 感知度量 + 抖动 + 边缘保护） |
| 能否用于拼豆 | ❌ 提取出的色**买不到** | ✅ 就是它 |
| 输出合法色号 | ❌ | ✅ |

> 【二手/通行表述】Wikipedia「Color quantization」： “If the palette is fixed, as is often the case in real-time color quantization systems such as those used in operating systems, color quantization is usually done using the ‘**straight-line distance**’ or ‘**nearest color**’ algorithm.” （[handwiki 镜像](https://handwiki.org/wiki/index.php?action=edit&oldid=4569051&title=Color_quantization)）
>
> 这解释了为什么所有拼豆工具都是最近色：**因为色板是固定的，free palette 那套（libimagequant/pngquant）整套不适用**。但 pngquant 的**几条局部技巧**可以移植（见 §3.5）。

## 3.2 感知度量：Oklab / CIELAB / CAM16 / CIEDE2000 的对比结论

### 3.2.1 色彩空间均匀性（【论文/官方】）

W3C 色彩研讨会 Chris Lilley 的对比（[slides](https://www.w3.org/Graphics/Color/Workshop/slides/lilley/lilley.html)），**RMS 越低越好**：

| 空间 | L RMS | C RMS | H RMS |
|---|---|---|---|
| **Oklab** | **0.20** | **0.81** | **0.49** |
| CIELab | 1.70 | 1.84 | 0.69 |
| IPT | 4.92 | 2.18 | 0.48 |
| Jz az bz | 2.38 | 1.79 | 0.43 |
| CAM16 | 0.00 | 0.00 | 0.59 |

> 「Oklab **ΔE is simple Euclidean distance (so, fast)**」+ 「OKLab hue linearity aids gamut mapping and OKLab hue uniformity aids gradients」。
> Oklab 已进入 **CSS Color Level 4/5**、**Photoshop 的默认渐变插值**、Unity/Godot 的取色器（[Ottosson 原文](https://bottosson.github.io/posts/oklab/)）。
> Munsell 色轮对比（[Kasson](https://blog.kasson.com/the-last-word/munsell-four-spaces)）：**CAM16-UCS 的等色相线最直，其次 Oklab，CIELAB 在蓝区弯曲最明显**。

### 3.2.2 结论

| 结论 | 依据 |
|---|---|
| **Oklab 优于 CIELAB**（尤其饱和蓝/红区），且是**纯欧氏距离 = 快** | W3C 均匀性表 + Ottosson |
| **ΔE00 仍是「精度优先」时的业界标准**（印刷/涂料/汽车/纺织 QC 指定用它） | [colorfyi](https://colorfyi.com/blog/what-is-delta-e) · [jarhalab](https://colors.jarhalab.com/wiki/color-difference-formulas) |
| **ΔE00 ≈ Oklab ΔE 的感知一致性**（Oklab 本身就是用 ΔE2000 拟合出来的） | [Lilley slides](https://www.w3.org/Graphics/Color/Workshop/slides/lilley/lilley.html)：「OKLab was developed by generating pairs of colors (in CAM16-UCS) which had either the same Lightness, or the same Hue, or the same Chroma, converting them to the new color space and then swapping the coordinate that was supposed to be the same in each pair and computing the difference using **deltaE 2000**」 |
| **ΔE00 在饱和蓝紫区最准，Oklab 在同区更便宜**；深色/近中性区 ΔE00 更稳 | [chromonym 文档](https://npmx.dev/package/chromonym/v/3.1.1)：「'deltaEok' … often a better nearest-match than ΔE2000 in saturated-blue regions, and cheaper to compute」 |
| **但「感知一致性」≠「最近色选对」** —— 有工程实测说 ΔE00 在 ~100 色板上收益有限 | hiro-sys 明确选了 CIE76：「While I considered CIEDE2000 (which offers higher precision), CIE76 provided practically perfect visual results for a ~100-color palette」【官方文档】 |

### 3.2.3 ΔE 阈值经验法则的出处

| ΔE00 | 判读 | 出处 |
|---|---|---|
| ≤ 1 | 肉眼不可分辨（JND） | [colorfyi](https://colorfyi.com/blog/what-is-delta-e) · [vectosolve](https://vectosolve.com/id/blog/vectorize-a-painting) |
| 1 ~ 2 | 训练有素者近距离才察觉 | 同上 |
| 2 ~ 3.5 | 并排比较时明显可见 | 同上 · [ScienceDirect 土壤色研究](https://www.sciencedirect.com/science/article/abs/pii/S2468170925000062)：「experienced observer could discern the difference when ΔE00 values are between 1 and 2. From 2 to 3.5, the difference is also observed by an inexperienced observer, while a clear difference is noticed when the ΔE00 values range from 3.5 to 5.」 |
| 3.5 ~ 5 | 明显不同 | 同上 |
| > 5 | 明显是两个颜色 | 同上 |

> 【重要提醒】这些阈值**来自印刷/涂料/纺织/土壤测色领域**，是在**两个色样并排比较**的条件下测的。**拼豆是「一堆豆子摆成图案」的比较条件，不是并排色样**。所以：
> - 「ΔE ≤ 1 可放心合并」这条规则在拼豆里**偏严** —— 两颗豆子并排时你能分辨，但一颗豆子和它周围的大片同色豆放一起，ΔE 1.5 的差别在实物上基本看不见。
> - 【推断】**在拼豆场景，合并阈值应该比通用规则更宽松（1.5~2.5 之间开始合并，>3.5 必保区分）**，因为「区分成本」是实物成本（一包豆子），不是「色差罚分」。
> - 【推断】Bitbead 的「Merge rare colours → 最近的邻居」**没有阈值**，是**纯频率驱动**。这其实是一种「用色数预算硬约束」的做法，与我们现在的「频率序贪心」接近。g1111yn 明确反对「先全量匹配再合并」，理由见 §3.6。

## 3.3 感知加权量化 + 迭代修正（Voronoi refinement 等）

### 3.3.1 libimagequant / pngquant 的四段式（【官方文档】）

[pngquant.org](https://pngquant.org) 原文：
> 「pngquant uses **modified version of Median Cut** quantization algorithm… Instead of splitting boxes with largest volume or number of colors, boxes are selected to **minimize variance from their median value**. Histogram is built with addition of a **basic perception model**, which gives less weight to noisy areas of the image. To improve color further, histogram is adjusted in a process similar to **gradient descent** (Median Cut is repeated many times with more weight on poorly represented colors). Finally, colors are corrected using **Voronoi iteration (K-means)**, which **guarantees locally optimal palette**. pngquant works in **premultiplied alpha** color space… When remapping, **error diffusion is applied only to areas where several neighboring pixels quantize to the same value, and which are not edges**. This avoids adding noise to areas which have high visual quality without dithering.」

### 3.3.2 edge-aware + 显著性 + 联合抖动（【论文】）

**Yang et al., "Efficient, Edge-Aware, Combined Color Quantization and Dithering", IEEE TIP 2015**（[清华 PDF](https://cg.cs.tsinghua.edu.cn/papers/TIP-2015-ColorQuantization.pdf) · [Cardiff 仓储](https://orca.cardiff.ac.uk/id/eprint/85892/1/EdgeAwareColorQuantization_small.pdf)）：
- 目标函数：`E = Σ_i t_i · ‖Σ_{j∈N_i} w'_ij (p(m_j) − c_j)‖²`，其中 `t_i` 是**显著性权重**，`w'_ij` 是**边缘感知滤波权重**（双边滤波）。
- **联合优化**调色板 P 与像素映射 M，迭代交替：固定 P 优化 M（用 **ICM**），固定 M 优化 P（解线性方程组）。
- **加速两招**：① 局部增量更新代价函数（查表）；② 只测试色板里与当前色**相似的少数几个**（预计算 top-n，n=10 for K=32）——朴素 O(KN) 降到接近 O(N)。
- 终止：像素改变比例 < t_m = 0.001；调色板改变比例 < t_p = 0.1。
- **多尺度框架**：5 层金字塔，从粗到细，上采样初始化。
- 初始化用**改版 median-cut**（不是随机），这是避免 ICM 卡在局部极小的关键。

> 【推断】这篇论文是「**边缘保护 + 联合抖动 + 迭代修正**」的方法论源头。但直接照搬到拼豆有两大问题：① 目标是像素观感，不是施工友好度；② 需要显著性检测 + 多尺度 + 迭代，在浏览器里对 44×33 的网格来说**开销与收益不成比例**。
> **可移植的只有两点**：(a) 「只在平坦区/非边缘处做误差扩散」；(b) 「预计算 top-n 相似色候选」加速。

### 3.3.3 k-means 初始化改进（【论文】）

- **k-means++**（Arthur & Vassilvitskii, SODA 2007）：每次新中心以「到已有中心的平方距离」为概率选取。
- **最远点初始化**（farthest-point / max-min）：从第一个点开始，每次加入**离已有中心最远**的点。**这是 k-means++ 的确定性变体**，被多个色卡工具采用：
  - PaletteExtractionKit（Swift）：「Pick initial centroids via a **farthest-point heuristic**: start with the first pixel, then repeatedly add whichever remaining pixel is **farthest (by Delta-E) from all centroids** picked so far… **deterministic**, and preserves the image's spatial distribution reasonably well」【源码文档】
  - secureonlinetools：「Seed and iterate… using **k-means++ seeding** — each new centre is picked with probability proportional to its squared distance… The random choices come from a **seeded pseudo-random generator**, so the process is **deterministic**: the same image and settings always give the same palette.」
  - 拼豆Studio：**K-means++ 选取调色板（Lab；边缘与显著性加权采样）**

> 【推断】**对我们尤其重要**：k-means 的随机初始化意味着「同一张图、同一参数，每次结果不同」。用户会以为「随机」。**必须用确定性初始化（最远点或 seeded k-means++）**，否则做 A/B 对比按钮时结果不可复现，实验就失去意义。

### 3.3.4 median cut / octree / NeuQuant / SQUID（【论文/官方】）

| 算法 | 关键机制 | 对拼豆的适用性 |
|---|---|---|
| **median cut**（Heckbert 1982） | RGB 立方体沿**最长轴**在**中位数**切开，递归到 K 箱，取均值 | ⭐ **可用作「色数上限」的前置步骤**（g1111yn 就是这么做的）。2026 年有权威回顾：Celebi & Pérez-Delgado, *Median cut color quantization algorithm: retrospective*, JOSA A 43(2):403-412, 2026（[Optica](https://opg.optica.org/abstract.cfm?uri=josaa-43-2-403)） |
| **改版 median cut**（pngquant） | 不按体积/数量切，按**最小化中位数方差**选盒 | 思想可移植，但 pngquant 目标是自由调色板 |
| **octree**（Gervautz & Purgathofer 1988） | RGB 三分量二进制化建 8 叉树，超量时合并最稀疏节点；**单遍 O(N)、内存 O(K)** | 适合大图实时；但作为「块内代表色」太粗 |
| **Wu color quantizer** | 3D 直方图 + **矩保持**（moment preserving）切分，32768 格 | quantette 的实现；**DSSIM 0.0401（16色）**，比 GIMP(0.0637) 好，比 k-means-Oklab(0.0263) 差 |
| **NeuQuant**（Anthony Dekker, 1994） | Kohonen SOM，**1D 神经元链**，每个输入向量拉动最近神经元（½ 距离）、邻居（¼）、再邻居（⅛） | 【社区/论文】**NeuQuant with larger codebooks sometimes wastes codebook entries**；GLA(k-means) 迭代足够多时码本更好，但 NeuQuant 更快。【Gamasutra](https://www.gamedeveloper.com/programming/image-compression-with-vector-quantization) |
| **SQUID** | 名称色空间（类似 NBS） | ⚠️ **本次调研未查到可靠的一手来源**（搜索返回的是色彩恒常性/gamut mapping 的无关内容）。**不做结论**。 |

## 3.4 开源实现的算法细节与适用性

| 库 | 算法 | 关键数据 | 适合固定色板映射吗 |
|---|---|---|---|
| **libimagequant**（Rust/C） | 感知加权直方图 → 改版 median cut → 反馈迭代 → **Voronoi(k-means) 修正** → **仅在同色非边缘区误差扩散** | 【官方】pngquant README | ❌ 色板是自由提取的。**但「只在平坦区扩散」「Voronoi 保证局部最优」两条思想可移植** |
| **quantette**（Rust） | sRGB / **CIELAB / Oklab** 三空间；**Wu**（快）+ **k-means**（准）；可选 SIMD(AVX2) + 多线程 | 【官方】**DSSIM（越低越好）**：16 色 GIMP 0.0637 / Wu-sRGB 0.0401 / **k-means-Oklab 0.0263**；64 色 0.0173 / 0.0126 / **0.0064**；256 色 0.0049 / 0.0033 / **0.0016** | ❌ 自由调色板。但 **DSSIM 口径可直接抄作我们的量化质量指标** |
| **imagequant**（= libimagequant 的 Rust 绑定） | 同上 | zenquant 基准：quantette(k-means) DSSIM 0.00050 / imagequant s1 d100 0.00056 / zenquant(Best) 0.00058 | ❌ 但**速度对比表**可参考 |
| **color-thief v3** | **MMCQ**（改版 median cut，5bit/通道 → 32768 桶）；**新增 OKLCH 路径**（L∈[0,1]、C∈[0,0.4]、H∈[0,360] → 0-255 整数） | 【源码摘要】 | ❌ 自由提取。但「**OKLCH 量化路径**」说明 Oklab 系在量化里已被验证 |
| **color-merge**（Rust crate） | ⭐ **阈值式合并**：收集唯一色 → 转 Lab → **贪心 first-fit 聚类** → 每簇选代表（MostFrequent / WeightedCentroid） | 【官方 docs.rs】复杂度 O(unique × clusters)；阈值 1–3 近同色、3–5 像素画清理、5–10 激进减色；Metric: DeltaE76 / **DeltaE2000**（~3× 慢） | ⭐ **这是「阈值式合并」的现成参考实现**，且它明确说「现有量化器都要给定目标色数，这个库用 ΔE 阈值代替」——**正好对应我们的「颜色合并程度」滑杆** |
| **pixelit** | 缩放 + `imageSmoothingEnabled=false` + RGB 欧氏最近色 | 【源码摘要】 | ❌ 太粗糙 |
| **libimagequant / pngquant** | 见上 | — | ❌ |

## 3.5 抖动（dithering）：算法对比 + 拼豆场景的代价

### 3.5.1 各算法适用性（【社区/二手共识】）

| 方法 | 观感 | 适合 | 代价 |
|---|---|---|---|
| **Bayer 有序抖动** | 规则十字纹，稳定可预测 | 像素画、精灵图、UI 纹理 | 大平面显出网格；不携带误差，色带仍在 |
| **Floyd–Steinberg** | 有机颗粒，过渡自然 | **照片、渐变、天空、肤色** | 噪点最多；误差沿扫描方向有偏置（需蛇形扫描修正） |
| **Atkinson** | 高对比、复古 Mac 味、边缘更锐 | 1-bit 硬阴影、图形化结果 | 只扩散 3/4 误差 → 细节丢失多 |
| **Sierra / Stucki / Burkes** | FS 家族，更细腻 | 通用 | 同 FS，邻域更大更慢 |
| **蓝噪声** | 无重复图案、最干净 | 高端 | 需预计算噪声表 |

出处：[turbodither](https://www.turbodither.com/learn/ordered-dithering-vs-error-diffusion) · [diffusededitor](https://diffusededitor.com/blog/error-diffusion-vs-ordered-dithering) · [ohdith](https://ohdith.com/blog/dithering-techniques-for-digital-artists/)

### 3.5.2 拼豆场景的代价（⭐ 本次调研最重要的一条）

| 实测数据 | 出处 |
|---|---|
| **抖动使孤立豆从 11 格涨到 350 格（96 格），耗时多 3.5 倍**；作者因此**删掉了 FS + Atkinson 实现** | [857god README](https://github.com/857god/pindou-bead-pattern) · [掘金](https://juejin.cn/post/7696791074137194559)【实测】 |
| 「误差扩散在屏幕上看着平滑，但在拼豆上**每一颗孤立噪点都是一次实打实的手工劳动，且拼出来比轻微色带更难看**」；默认关闭 | [g1111yn 设计文档 §8.3](https://github.com/g1111yn/Perler-Bead-Pattern-Generator/blob/main/docs/superpowers/specs/2026-08-09-pindou-pattern-generator-design.md)【官方文档】 |
| 抖动应**与结构隔离**：protected outline cells **neither receive nor diffuse error** | [Pixel Bead Studio dev.to](https://dev.to/west_dcaaa3a98181e80af749/turning-photos-into-buildable-pixel-bead-patterns-2h2c)【官方文档】 |
| 蛇形扫描（serpentine）避免方向性偏置 | 同上 |
| 误差应在 **linear RGB 空间**累加，不在 Lab 空间（「在感知空间累加误差会扭曲扩散权重，这是容易写错的地方」） | g1111yn §8.3【官方文档】 |
| **pngquant 的做法**：误差扩散**只在「相邻像素映射到同一色、且不在边缘」的区域**做 | [pngquant.org](https://pngquant.org)【官方文档】 |

### 3.5.3 【推断】抖动的产品决策

1. **默认关**——三方独立证据（857god 实测、g1111yn 设计、MakeBead 把抖动列为「解杂色手段」而非默认）。
2. **如果要开，必须加三道门控**：① 边缘保护格不参与误差扩散；② 只在「相邻格映射到同色」的非边缘区域扩散；③ 蛇形扫描。
3. **UI 上必须给出「代价预告」**：例如「开启抖动：孤立格将从 11 增至约 350，施工难度显著上升」。把 trade-off 明示给用户，而不是让他们自己踩坑。
4. **Bayer 不作为默认风格选项** —— 那是像素画审美（有序抖动是「故意的图案感」），不是拼豆。

## 3.6 结构保持 / 边缘感知量化 / 质量指标

### 3.6.1 边缘感知

| 方法 | 机制 | 出处 |
|---|---|---|
| **ICM 联合优化** | 固定调色板优化像素映射（ICM），固定像素映射优化调色板（解线性方程），多尺度加速 | [TIP 2015](https://cg.cs.tsinghua.edu.cn/papers/TIP-2015-ColorQuantization.pdf)【论文】 |
| **显著性加权** | 人眼关注显著区 → 把近似误差优先分配给显著区；`t_i` 权重进代价函数 | 同上 |
| **保护图（protection map）** | 「边缘强度 + 显著性生成保护图，作用于**调色板采样、ICM 保真度权重与误差扩散门控**」 | [拼豆Studio README](https://github.com/Aswellle/Pindou-Studio/)【官方文档】 |
| **连通性判结构** | 「**Coverage alone is not enough.** Random noise may occupy 20% of a cell, but it will not form a coherent local shape. **Connectivity helps distinguish an eye, border, or narrow stroke from compression noise.** The sampler also records an **outlineProtected** flag. Later stages are allowed to simplify ordinary surface cells, but they **cannot casually overwrite a cell selected to preserve structure**」 | [Pixel Bead Studio dev.to](https://dev.to/west_dcaaa3a98181e80af749/turning-photos-into-buildable-pixel-bead-patterns-2h2c)【官方文档】 |
| **Sobel 边缘保护去背景** | 角落采样 + 洪水填充 + Sobel 边缘保护 | [ya-chang README](https://github.com/ya-chang/bead-pattern-generator)【官方文档】 |
| **边缘分布最小化** | 可微量化中用 Sobel 算子最小化纹理损失 | [DCQ, ICLR 2026](https://arxivlens.com/PaperView/Details/dataset-color-quantization-a-training-oriented-framework-for-dataset-level-compression-8888-fcf8cd67)【论文】 |

### 3.6.2 量化质量评价指标（业界标准）

**Celebi, "A comparative study of color quantization methods using various image quality assessment indices", Artificial Intelligence Review 2024**（[Springer](https://rd.springer.com/article/10.1007/s00530-023-01206-7) · [作者 PDF](https://faculty.uca.edu/ecelebi/documents/MS_2024.pdf)）：
- 对比 10 种 CQ 方法（WU, BS, OC, MC, VB, VC, WAN, NQ, WUATCQ, BSITATCQ）× **8 个 IQA 指标**（MSE, MAE, PSNR, UQI, SSIM, MS-SSIM, VIF, SAM），每种方法 **400 张量化图**。
- **核心结论**：
  - 「**MSE 的结果与 PSNR、SAM 可比；SSIM、MS-SSIM、VIF 三者互相可比；但这两组之间结果不同**。」
  - 「UQI 的结果与其他指标不可直接比较。」
  - 「**建议 CQ 研究不要只报 MSE，还要报能反映视觉特征的指标，如 SSIM、MS-SSIM、VIF**。」
  - 「**用多个 IQA 指标**来判断哪个 CQ 方法更好。」
- 「MSE/MAE/PSNR 逐像素比较，**不考慮 HVS**，因此不一定与人眼感知一致；SSIM/MS-SSIM 考虑结构信息（相关性损失、亮度失真、对比度失真），**与 MSE 相比更一致地反映人眼感知**。」

**常用指标一览**：
| 指标 | 含义 | 浏览器可算性 |
|---|---|---|
| MSE / MAE | 逐像素误差 | ✅ 极易 |
| PSNR | `10·log10(255²/MSE)` | ✅ 极易（dB；>40 好，30–40 可察觉） |
| SSIM | 结构相似度（亮度/对比度/结构） | ✅ 11×11 高斯窗可分离卷积，Float32Array 足够快 |
| MS-SSIM | 多尺度 SSIM | ✅ 需金字塔 |
| UQI | 通用质量指数 | ✅ |
| VIF | 视觉信息保真度 | 🟡 实现较重 |
| SAM | 谱角映射（色度） | ✅ |
| **DSSIM** | 结构相似度**距离**（quantette/zenquant 用，越低越好） | ✅ 随 SSIM |
| **ΔE00 均值/中位/P95/最大** | 感知色差 | ✅ |
| **ΔE 直方图** | 「palette fidelity… mean ΔE below 5 ensures good reproduction」 | ✅ |

**专门给拼豆的指标**（业界没有，但社区/工具在用）：
| 指标 | 定义 | 出处 |
|---|---|---|
| **孤立豆率** | 四邻域全异色的格子数 / 总格数 | 857god、MakeBead |
| **色数** | 出现的不同色号数 | 全部工具 |
| **平均/中位/最大色差** | 块内代表色 vs 图纸色 | 857god `?autotest=1` |
| **换色次数** | 施工段序列里颜色变化次数 | MakeBead（78 / 6 / 6） |
| **连通块数 / 每色连通块数** | 决定施工难度 | 【推断】我们可自创 |
| **棋盘模式数** | 2×2 内出现对角异色的次数 | 拼豆Studio「棋盘抑制」【推断】可自创为指标 |
| **边界密度** | 相邻格异色的比例 | 我们已有 |

**【推断】浏览器内算 SSIM 的可行性**：44×33 = 1452 格，就算放大到 200×200 = 40000 格，11×11 高斯窗分离卷积也只有约 40000×2×11 ≈ 880K 次乘加，**在 JS 里 < 5ms**，完全可实时。DSSIM 需要一个**参考图**——对拼豆来说，参考应该是「原图按同样网格降采样后的、未经色板映射的版本」，这样量化误差才是唯一变量。

## 3.7 2023–2026 的新论文与开源实现

| 工作 | 年份 | 核心 | 对我们的价值 |
|---|---|---|---|
| **Forty years of color quantization: a modern, algorithmic survey**（Celebi, AI Review 56(12):13953-14034, 2023-04） | 2023 | 首个系统性现代 CQ 综述：可分辨色数、CQ 伪影、CQ 类型、数据结构、颜色空间与色差公式、**图像保真度评价**、image-independent vs image-dependent 算法、pixel mapping、开放问题 | ⭐ **必读基线文献**。我们做的一切（median cut / octree / k-means / NeuQuant / 感知加权 / 抖动）都在它的分类里。[ACM](http://portal.acm.org/doi/10.1007/s10462-023-10406-6) · [ResearchGate](https://www.researchgate.net/publication/370324066_Forty_years_of_color_quantization_a_modern_algorithmic_survey) |
| **Median cut color quantization algorithm: retrospective**（Celebi & Pérez-Delgado, JOSA A 43(2):403-412, 2026-01） | 2026 | Heckbert median cut 的权威回顾 + 对后续 VQ/聚类算法的影响分析 | 用 median cut 时可引 |
| **A comparative study of CQ methods using various IQA indices**（AI Review, 2024） | 2024 | 10 方法 × 8 IQA × 400 图 | ⭐ **指标方法论依据** |
| **Grey wolf optimization for color quantization**（Pérez-Delgado et al., CVIU 265:104659, 2026-02） | 2026 | 群智能优化做 CQ | 【推断】前沿但过重 |
| **Dataset Color Quantization (DCQ)**（ICLR 2026, arXiv 2602.20650） | 2026 | 色度感知聚类共享调色板 + Grad-CAM++ 注意力引导比特分配 + **Sobel 边缘分布最小化**保持纹理 | 【推断】思想先进但面向「训练用数据集」，拼豆场景**不需要**共享调色板，深度模型也不可用。**只有「边缘分布最小化」一条值得借鉴** |
| **VivID: A Visually Improved GIF Encoding Network Design**（IEEE TCSVT 2025） | 2025 | 多调色板提取器 + 可学习抖动图案 + **banding scorer**（条带伪影新指标，与主观感知相关） | ⭐ **banding scorer 的思路**对我们有用：抖动与否的争议本质是「条带 vs 噪点」的 trade-off，**需要一个能量化这个 trade-off 的指标** |
| **Deterministic Palette Quantization Using Resolution-Adaptive Spatial Partitioning**（Technical Disclosure Commons, 2026-07） | 2026 | 分块取**众数** + 识别主背景色加入调色板 + **k-d tree 映射到最近色** —— 明确用于「转换成固定调色板」 | 【推断】**与我们当前「卡通=精确众数」的思路最接近的现代专利**，但它用众数而非随机采样，正好印证我们「精确众数在照片上退化」的诊断 |
| **ColorCNN+ / ColorCNN**（Hou et al., IEEE TIP 2024 / CVPR 2020） | 2024 | 深度模型做颜色聚类；DCQ 论文批评它「引入突兀纹理/边缘不连续」 | ❌ 我们不做深度 |
| **PWLQ / AIQViT / LLM.int8()** 等量化论文 | 2024-2025 | **是神经网络权重量化，与图像颜色量化无关** | ⚠️ 搜索噪声，注意别混 |

**GitHub 上高质量 quantize 库**（2026-10 状态）：
| 库 | 语言 | 特点 | 许可/注意 |
|---|---|---|---|
| `amillh/quantette` | Rust | sRGB/CIELAB/**Oklab**，Wu + k-means，SIMD + 多线程，DSSIM 基准 | Apache-2.0 / MIT |
| `imazen/zenquant` | Rust | no_std + WASM SIMD，Butteraugli/SSIMULACRA2/DSSIM 三指标基准，**默认 256 色 + 默认抖动** | AGPL-3.0 或商业 |
| `imagequant`（= libimagequant 绑定） | Rust | imagequant | GPL v3 / 商业 |
| `KotoriK/neuquant-js` | JS | NeuQuant 端口，`palette()` / `indexed()` / `quantize()` / Stream | 免费 |
| `lokesh/color-thief` v3 | TS | MMCQ + **OKLCH 路径** + WebAssembly 量化器 + 语义 swatch | MIT |
| `color-merge` | Rust | **阈值式 ΔE 合并**（非目标色数） | 见 docs.rs |
| `maxcleme/beadcolors` | CSV/JSON | **19 套品牌色卡 1406 个色号**，含 HSL/Lab 字段（v2）/ 符号（v3） | MIT — **我们的色板数据可交叉校验** |

> ⭐ **beadcolors 是行业事实标准数据源**：Beadifier、MakeBead、BeadForge、ya-chang、g1111yn、kchong75 全部用它。**它有 v2（HSL + Lab）与 v3（+ symbol）格式**，意味着我们可以直接拿到**预计算的 Lab 值**做 CIEDE2000/Oklab 匹配，省掉每次转换。

---

# 第四部分 · 给我们的可落地建议

## 4.1 「固定 291 色品牌色板」约束下的最优实用流程

**【推断，基于 §3 全部证据的综合】**

```
原图
 ↓ 0. 预处理：裁剪 → 亮度/对比度（线性空间）→ 背景移除（洪水填充 + 边缘保护）
 ↓
 ↓ 1. 采样：网格切块，块内代表色估计
 ↓    ├─ A. 分箱众数（硬边缘 / 卡通）
 ↓    ├─ B. Oklab 均值（照片 / 渐变）
 ↓    └─ C. 最小感知误差（直接优化最终色差）
 ↓
 ↓ 2. 色数预算（若用户设了上限 N）：
 ↓    在 Lab/Oklab 里对采样结果做 median-cut / k-means++ → N 个代表色
 ↓    ★ 关键：量化在「匹配到色板」之前，不在之后
 ↓
 ↓ 3. 吸附到 MARD 291：在感知空间找最近色（Oklab ΔE 默认 / CIEDE2000 精确档）
 ↓
 ↓ 4. 空间精炼：区域合并（BFS，阈值聚类）+ 3×3 众数去孤点 + 棋盘抑制
 ↓
 ↓ 5. 可选：受控抖动（默认关；边缘保护格不参与；只在同色非边缘区；蛇形扫描）
 ↓
 ↓ 6. 输出图纸 + 色号 + 坐标 + 用量清单（+10% 备料）
```

### 两段式（先聚类 → 再吸附）到底要不要做？—— **要，但理由和常见理解不同**

| 常见理解 | 本次调研的结论 |
|---|---|
| 「两段式是为了省色数」 | ⚠️ **不准确**。291 色远多于目标色数（8–20），逐格最近色映射**本身**就只会用到 291 色里的一小部分。省色数不是两段式的功劳。 |
| 「两段式能提高观感」 | ✅ **对，但有条件**。g1111yn 明确说：**不要「先全量匹配再合并相近色」**，因为匹配阶段已经把相近色打散到不同豆号，合并时无法恢复全局最优【官方文档】。反过来说，**先聚类再匹配，得到的色数更少、更成块**。 |
| 「两段式是最新最优」 | ❌ **不新**。这是 median cut 的经典用法（g1111yn 用的就是 median-cut），学术上叫「**color reduction before palette mapping**」，pngquant 的改版 median cut 也是同一思路。 |

**【推断】两段式在我们这里的真正价值是三条**：
1. **「色数上限」这个功能必须有它**：用户说「最多 12 色」，如果先全量匹配再合并，得到的是「合并后的 12 色」，观感不如「先定 12 个代表色再匹配」。
2. **它给出「建议色数」**：把 median-cut 的 K 值当推荐值（Bitbead 说「8 to 20」是甜区）。
3. **它让色块更干净**：因为代表色是从整图分布来的，不是逐格独立的。

**代价**：聚类会引入全局耦合，改一个参数要重算全图 → **必须做「采样 → 匹配」分层缓存**，且 k-means 必须**确定性初始化**（否则用户看到结果跳变）。

## 4.2 值得做成「实验按钮」的 10 种量化策略

> 复杂度以 44×33 = 1452 格、291 色板计。`U` = unique color 数（远小于格数，实测照片降采样后通常几百以内）。

| # | 按钮名 | 算法一句话 | 预期观感 | 优点 | 缺点 | 实现难度 | 复杂度 | 前端可实时 |
|---|---|---|---|---|---|---|---|---|
| **1** | **分箱众数**（现「卡通」升级版） | RGB 各通道 16 级分箱 → 众数箱 → 箱内 Oklab 均值 | 色块干净、边界锐利 | 抗噪、不退化；已实现 | 细节丢失；16 级分箱略粗 | ⭐ 已有（`binnedDominantColor`） | O(N) | ✅ |
| **2** | **Oklab 均值**（现「真实」修正版） | 块内像素在 Oklab 求均值再转回 sRGB | 渐变自然、肤色准 | 感知均匀；已有 `oklabToRgb` | 均值色可能不在色板上 | ⭐ 改 3 行 | O(N) | ✅ |
| **3** | **通道中位数** | 块内各通道取中位数 | 抗噪点、照片更稳 | 极便宜；g1111yn 推荐 | 会丢失真实的光照梯度 | ⭐⭐ 20 行 | O(N) | ✅ |
| **4** | **最小感知误差（Oklab）** | 在 291 色里挑使块内**平均 Oklab 色差最小**的那颗 | 色差最小 | 直接优化最终指标 | 慢（O(块像素×291)）；会选到边界色 | ⭐⭐ 已有雏形 | O(Σ块像素×291) | ✅（1452×291 ≈ 42万次距离，可接受） |
| **5** | **最小感知误差（CIEDE2000）** | 同上，但用 ΔE00 | 色差最准 | 业界标准度量 | ΔE00 慢 3× | ⭐⭐⭐ | 同上 | ⚠️ 需 unique-color 去重优化 |
| **6** | **色数上限 + median-cut 两段式** | ① Lab/Oklab 里 median-cut 得 K 个代表色 ② 每个代表色吸附到最近可买色号 | 色块成团、色数可控 | 色数精确可控；g1111yn 背书 | K 需选；两簇可能吸到同一色号 | ⭐⭐⭐ 需新写 median cut | O(N log N) | ✅ |
| **7** | **K-means++ 两段式** | ① Lab 里 k-means++（最远点/确定性）得 K 代表色 ② 吸附色板 | 色块成团、过渡自然 | 确定性可复现；拼豆Studio 用同款 | 实现比 median cut 复杂 | ⭐⭐⭐⭐ | O(N·K·iters) | ✅（K≤20，N≤几千，很快） |
| **8** | **ICM 空间精炼** | 固定色板，用 ICM 迭代优化每格归属（含边缘感知权重） | 边缘锐利、块面干净 | 论文级质量（TIP 2015） | 实现重；需显著性/边缘权重 | ⭐⭐⭐⭐⭐ | O(N·K·iters) | ⚠️ 需 Worker |
| **9** | **受控抖动（3 档）** | FS 蛇形 / Atkinson / Bayer4×4，边缘保护格不参与，只在同色非边缘区扩散 | 渐变最平滑 | 消除色带 | ⚠️ **孤立豆可能从 11 涨到 350** | ⭐⭐⭐ | O(N) | ✅ |
| **10** | **结构保护采样** | 采样时识别连通结构（不是覆盖率），标记 outlineProtected，后续阶段不得覆盖 | 五官/细线不被简化掉 | 对人像/Logo 提升大 | 检测逻辑不平凡 | ⭐⭐⭐⭐ | O(N) | ✅ |

### 建议的按钮组织方式（不是 10 个平铺按钮）

> 【推断】10 个按钮会让用户懵。建议**两级**：

**一级（面向用户，3–4 个）**：
| 按钮 | 底层算法 | 说明文案（给普通用户） |
|---|---|---|
| **自动**（默认） | 按图片类型自动选：硬边缘/插画 → #1+去孤点；照片/渐变 → #2 或 #4 + 去孤点 | 「自动判断：Logo 和插画用主色，照片用平滑过渡」 |
| **色块干净** | #1 分箱众数 + #区域合并 + #去孤点 | 「色块边界锐利，适合卡通、Logo、插画」 |
| **照片写实** | #2 Oklab 均值 或 #4 最小感知误差 + 去孤点 | 「保留渐变与肤色，适合人像、风景」 |
| **少色省豆** | #6/#7 两段式 + 强制 K 色 | 「限制用色数，减少要买的豆子种类」 |

**二级（实验/高级面板）**：色差度量（Oklab ΔE / CIEDE2000 / ΔE76）、抖动（关 / FS / Atkinson / Bayer）、ICM 空间精炼、结构保护。

> 这与 Bitbead 的 `Sampling: Auto/Dominant/Smooth`（【官方文档】）和 MakeBead 的 `Max Colors` + `Advanced 面板`（【官方文档】）的成熟做法一致。

## 4.3 明确的「不做」清单

| 不做 | 理由 | 出处 |
|---|---|---|
| ❌ **默认开抖动** | 实测孤立豆 11 → 350、耗时 3.5× | 857god【实测】 |
| ❌ **Bayer 有序抖动作默认风格** | 那是像素画审美 | — |
| ❌ **自由调色板提取（median cut 提取 K 个非品牌色）** | 拼豆买不到 | 通行共识 |
| ❌ **深度量化（ColorCNN+ / DCQ / 扩散模型）** | 要网络与算力；且拼豆色板固定，DCQ 的「共享调色板」思路不适用 | DCQ 论文 + 【推断】 |
| ❌ **显著性检测**（完整模型） | 工程成本高；用 Sobel 边缘强度可替代 80% 收益 | 【推断】 |
| ❌ **k-d 树剪枝用 ΔE00** | **量纲不一致会稳定错配**（实测 418 色卡/300 次查询可复现） | 857god【实测】 |
| ❌ **随机初始化 k-means** | 结果不可复现，实验失去意义 | 【推断】 |

## 4.4 我们该做哪几个按钮（按实现难度 × 预期收益排序）

### 🥇 P0 —— 立刻做，1 天内，收益立竿见影

| # | 动作 | 难度 | 预期收益 | 依据 |
|---|---|---|---|---|
| **1** | **「真实」模式从 sRGB 均值改成 Oklab 均值** | ⭐ 改 3 行（`oklabToRgb` 已有） | 渐变/肤色观感立刻变好 | 【推断】基于 Oklab 均匀性数据 + 我们实测 sRGB 均值色差 7.49/5.06/8.29 而 Oklab 均值 7.48/5.05/8.30（几乎持平 → 说明**换空间本身收益有限，真正收益在别处**） |
| **2** | **给「真实」模式也提供「最小感知误差」选项** | ⭐⭐ 已有雏形 | 色差 7.49→7.37，孤立格 30.0%→27.0%（我们自己的实测） | 我们自己的实测数据 |
| **3** | **重命名「卡通/真实」→「主色 / 平滑 / 自动」**，并让「自动」按边缘密度+唯一色比例判定（抄 Bitbead 的 Sampling Auto） | ⭐⭐ UI 改动 + 简单统计 | 用户不再需要理解「卡通」到底什么意思 | 【推断】+ Bitbead【官方文档】 |
| **4** | **孤立豆清理独立成可调旋钮**（3×3 窗口众数），并**在 UI 上实时显示「当前孤立格 N 个（x.x%）」** | ⭐⭐ 已有 BFS，改判定 | 857god 实测 1.4%→0.2%；**这是全链路最值的单步** | 857god【实测】+ g1111yn §8.5【官方文档】 |

> ⚠️ 关于 #1 的诚实提醒：我们的实测显示 **Oklab 均值 vs sRGB 均值的色差几乎没差别**（7.48 vs 7.49）。所以「改成 Oklab 均值」的收益**主要在观感（过渡更自然）而非数字指标**。如果做按钮对比，应该**把观感截图**而不是只报色差数字。

### 🥈 P1 —— 一周内，中等收益

| # | 动作 | 难度 | 预期收益 | 依据 |
|---|---|---|---|---|
| **5** | **加「色数上限 → 两段式（median-cut）」按钮** | ⭐⭐⭐ 写 median cut（~80 行） | 「最多 N 色」功能从「合并」变成「预算」；色块成团 | g1111yn §8.4【官方文档】——**明确反对先匹配后合并** |
| **6** | **加「CIEDE2000 精确匹配」作为高级选项 + 用 Sharma 34 组数据做单元测试** | ⭐⭐⭐ 写 ΔE00（~60 行）+ 测试 | 色差最小化；且**我们能自证实现正确** | g1111yn README（用 34 组数据验证）+ Sharma 2005【论文】 |
| **7** | **加「棋盘抑制」** | ⭐⭐ 3×3 或 5×5 查对角异色 | 消除高频噪点，比去孤点更针对「棋盘格」 | 拼豆Studio【官方文档】 |
| **8** | **颜色合并从「频率序贪心」改为「阈值聚类」**，滑杆刻度按 ΔE 标注 | ⭐⭐⭐ 单链聚类（~50 行） | 避免连锁过度合并；滑杆语义可解释 | 【推断】+ color-merge crate 的阈值式设计【官方 docs.rs】 |
| **9** | **「颜色合并程度」滑杆加 ΔE 数值显示**（把 Oklab×100 明确标注为「感知色差 ΔE」） | ⭐ | 用户能理解滑杆 | 【推断】+ ΔE 阈值表【论文】 |

### 🥉 P2 —— 一个月内，需要 Worker

| # | 动作 | 难度 | 预期收益 | 依据 |
|---|---|---|---|---|
| **10** | **受控抖动开关**（默认关 + 边缘门控 + 同色非边缘区 + 蛇形扫描 + 强度滑杆 + **代价预告**） | ⭐⭐⭐⭐ | 满足「照片写实」用户；**必须预告孤立豆会暴涨** | pngquant【官方】+ g1111yn §8.3【官方】+ 857god【实测】 |
| **11** | **结构保护采样（outlineProtected）** | ⭐⭐⭐⭐ | 人像五官、Logo 细节不被后续清理破坏 | Pixel Bead Studio【官方文档】 |
| **12** | **ICM 空间精炼** | ⭐⭐⭐⭐⭐ | 论文级质量 | TIP 2015【论文】+ 拼豆Studio【官方文档】 |
| **13** | **Web Worker + 零拷贝**（量化不阻塞 UI） | ⭐⭐⭐ | 大图不卡 | 拼豆Studio【官方文档】+ 我们自己的 README Roadmap |

### 建议**先不做**

| 项 | 理由 |
|---|---|
| k-means++ 两段式 | median-cut 两段式已能验证「两段式是否值得」，若结论为是再升级到 k-means++（并**必须**确定性初始化） |
| 显著性检测 | Sobel 边缘强度可替代大部分收益 |
| 深度量化 | 不适合固定色板 + 前端跑不动 |

## 4.5 量化质量评价指标建议

### 4.5.1 我们应该采用的指标集（结合业界标准 + 拼豆特性）

| # | 指标 | 定义 | 目标值 | 依据 |
|---|---|---|---|---|
| **M1** | **孤立豆率** | 四邻域全异色的格数 / 非空格数 | **≤ 2%**（857god 声称可达 0.2%） | 857god【实测】+ MakeBead |
| **M2** | **平均感知色差 ΔE** | 块内原色 vs 映射后的豆色，取平均 | 越低越好；作为**相对指标** | 857god `?autotest=1` 口径（mean/median/max 三件套） |
| **M3** | **色数** | 不同色号数 | 8–20（Bitbead 建议）；「少色省豆」模式下更低 | Bitbead【官方文档】 |
| **M4** | **DSSIM / SSIM** | 图纸 vs 「原图按同网格降采样但未映射」的 SSIM | 越高越好 | Celebi 2024【论文】+ quantette【官方】 |
| **M5** | **PSNR**（sRGB 域） | 常规参考 | 越高越好；⚠️ 单独用不够 | Celebi 2024 明确要求「不要只报 MSE/PSNR」 |
| **M6** | **ΔE 分布的 P95 / 最大** | 长尾 | P95 应显著低于均值×2 | 【推断】+ grokipedia「mean ΔE below 5 ensures good reproduction」 |
| **M7** | **换色次数** | 施工段序列里颜色变化次数 | 越低越好；参照 78 → 6 | MakeBead【实测】 |
| **M8** | **边界密度 / 连通块数** | 相邻异色比例；每色连通块数 | 连通块数越少越好施工 | 【推断】我们可自创 |
| **M9** | **棋盘模式数** | 2×2 内对角异色的次数 | 越少越好 | 拼豆Studio「棋盘抑制」【推断】可自创为指标 |

### 4.5.2 怎么在浏览器里算

| 指标 | 实现 | 性能 |
|---|---|---|
| M1 / M3 / M7 / M8 / M9 | 纯网格遍历，O(N) | 1452 格 → **< 1ms** |
| M2 / M6 | 遍历时累加 ΔE（Oklab 缓存已有的 `oklabCache`） | 已有缓存 → **< 2ms** |
| M4 (SSIM) | 11×11 高斯窗，**可分离卷积**（11+11 次 1D 卷积），Float32Array | 44×33 → **< 0.5ms**；200×200 → **< 5ms** |
| M5 (PSNR) | MSE 后取对数 | < 0.2ms |

**建议**：在 `verify/` 下加一个 `quant-ab.mjs` 脚本，对固定 3 张真实照片 × 全部候选算法，跑完输出上表全部指标（M1–M9）+ 逐格指纹，产出 Markdown 对比表。**这就是我们的 A/B 实验台**（抄 857god 的「逐格 0 差异」回归验证思路【官方文档】）。

### 4.5.3 ⚠️ 指标使用的重要提醒

1. **SSIM/PSNR 必须有「同网格降采样但未映射」的参考图**，否则量化误差和降采样误差混在一起，指标无意义。
2. **色差指标要用「块内原色 vs 豆色」还是「原图 vs 图纸」？** 两者不等价：
   - 「块内平均色差」= 逐格失真（857god 的口径）。
   - 「原图 vs 图纸的 ΔE」= 端到端保真（含降采样损失）。
   > 【推断】建议**两个都报**，因为它们会给出不同排名：块内最小感知误差（#4）在前者最优，但端到端可能因降采样方式不同而落后。
3. **Celebi 2024 的核心提醒**：「用**多个** IQA 指标判断」—— 单一指标会误导（尤其 MSE/PSNR 与 SSIM 族给出的排名**不同**）。
4. **别把 ΔE 阈值表直接当验收线**：那些阈值来自并排色样比较，不是拼豆实物。验收线应该用**相对比较**（同一张图不同算法的排序）而非绝对阈值。

---

# 附录 A · 我们与「理想形态」的差距清单（可勾选）

- [ ] 「真实」模式改 Oklab 均值
- [ ] 「真实」模式提供「最小感知误差」选项
- [ ] 「卡通/真实」重命名为「主色/平滑/自动」
- [ ] 孤立豆清理独立旋钮 + 实时显示孤立格数
- [ ] 色数上限走「median-cut 两段式」
- [ ] CIEDE2000 精确匹配（+ Sharma 34 组单测）
- [ ] 棋盘抑制
- [ ] 颜色合并改阈值聚类 + ΔE 刻度标注
- [ ] 受控抖动（默认关 + 边缘门控 + 代价预告）
- [ ] 结构保护采样（outlineProtected）
- [ ] ICM 空间精炼
- [ ] Web Worker 零拷贝
- [ ] `verify/quant-ab.mjs` A/B 实验台（M1–M9 指标 + 逐格指纹）
- [ ] 施工侧：换色次数显示 / 当前行高亮 / 相近色分碗建议 / +10% 备料 / 5 格加粗线（详见 `ALGORITHM-REVIEW-2026-10-26.md`）

# 附录 B · 主要来源清单（按类型）

### 官方文档 / 第一方
- Beadifier 源码（MIT）：[github.com/maxcleme/beadifier](https://github.com/maxcleme/beadifier) — `src/app/utils/utils.ts`（`reduceColor`/`getClosestPaletteEntry`）、`src/app/model/matching/matching.model.ts`（Euclidean/CIE94/CIE2000）、`src/app/model/configuration/dithering-configuration.model.ts`
- Beadifier 演示：[beadifier.eremes.xyz](https://beadifier.eremes.xyz/)
- Beadify (Perler)：[beadify.app](https://beadify.app/) · [Crafting 模式](https://beadify.app/how-to-use-perler-bead-patterns) · [Hama preset](https://beadify.app/hama-bead-pattern-maker)
- Beadify (seed bead)：[beadifyapp.com](https://beadifyapp.com/) · [blog](https://beadifyapp.com/blog/how-to-use-beadify.html)
- MakeBead：[makebead.com](https://makebead.com/) · [About](https://makebead.com/about/) · [Hama 页面](https://makebead.com/zh-Hans/hama-bead-pattern-maker) · [施工教程（78/6/6 数据）](https://makebead.com/how-to-make-perler-beads/) · [Beadifier 对比](http://makebead.com/zh-Hans/beadifier-alternative) · [pixel-beads.net 对比](http://makebead.com/pixel-beads-alternative)
- Bitbead：[bitbead.pomodiary.com/en/generator](https://bitbead.pomodiary.com/en/generator) · [开放数据集](https://github.com/pomodiary/bitbead.app/tree/main/data) · [V2EX 作者帖](https://www.v2ex.com/amp/t/1232818)
- BeadForge：[guide](https://beadforge.com/guides/fuse-bead-pattern-generator-guide)
- 拼豆Studio：[github.com/Aswellle/Pindou-Studio](https://github.com/Aswellle/Pindou-Studio/)
- Perler-Bead-Pattern-Generator：[github.com/g1111yn/Perler-Bead-Pattern-Generator](https://github.com/g1111yn/Perler-Bead-Pattern-Generator) · [设计文档](https://github.com/g1111yn/Perler-Bead-Pattern-Generator/blob/main/docs/superpowers/specs/2026-08-09-pindou-pattern-generator-design.md)
- bead-pattern-generator (ya-chang)：[github.com/ya-chang/bead-pattern-generator](https://github.com/ya-chang/bead-pattern-generator)
- beadify (kchong75)：[github.com/kchong75/beadify](https://github.com/kchong75/beadify)
- iron-beads-designer：[dev.to 技术文章](https://dev.to/hirosys/i-built-a-fuse-bead-pattern-generator-using-kiro-and-claude-opus-deployed-on-aws-amplify-1p9o)
- pindou-bead-pattern：[github.com/857god/pindou-bead-pattern](https://github.com/857god/pindou-bead-pattern) · [掘金原文](https://juejin.cn/post/7696791074137194559)
- Pixel Bead Studio：[dev.to](https://dev.to/west_dcaaa3a98181e80af749/turning-photos-into-buildable-pixel-bead-patterns-2h2c)
- BeadPattern：[dev.to](https://dev.to/peacoke/how-we-built-a-100-in-browser-image-to-bead-pattern-generator-cie-lab-color-matching-zero-cost-3ggj)
- pixel-beads.net：[pixel-beads.net](https://www.pixel-beads.net/) · [instructions](http://www.pixel-beads.net/sites/instruction.html)
- pixelbeads.io：[pixel-art-converter](https://www.pixelbeads.io/zh-tw/pixel-art-converter)
- Perlerbeads Studio：[perlerbeads.io/help](http://perlerbeads.io/en/help) · [参考图叠加](https://perlerbeads.io/zh/blog/reference-image-overlay-technique)
- 拼豆圖紙產生器：[beads.dingdongxi.com](http://beads.dingdongxi.com/)
- perlerbeads.net：[Perler 制作器](https://perlerbeads.net/zh/perler-bead-pattern-maker)
- perlerbeadpattern.com：[tutorial](https://www.perlerbeadpattern.com/blog/tutorial)
- KBrown102：[perler-bead-generator](https://githubhelp.com/KBrown102/perler-bead-generator)
- Fuse Bead Patterns 对比：[fusebeadpatterns.art/guides/beadifier-alternative](https://fusebeadpatterns.art/guides/beadifier-alternative)
- beadcolors 数据：[github.com/maxcleme/beadcolors](https://github.com/maxcleme/beadcolors)

### 论文
- Celebi. *Forty years of color quantization: a modern, algorithmic survey.* AI Review 56(12):13953-14034, 2023 — [ACM](http://portal.acm.org/doi/10.1007/s10462-023-10406-6)
- Celebi & Pérez-Delgado. *Median cut color quantization algorithm: retrospective.* JOSA A 43(2):403-412, 2026 — [Optica](https://opg.optica.org/abstract.cfm?uri=josaa-43-2-403)
- Celebi. *A comparative study of color quantization methods using various image quality assessment indices.* AI Review, 2024 — [Springer](https://rd.springer.com/article/10.1007/s00530-023-01206-7) · [PDF](https://faculty.uca.edu/ecelebi/documents/MS_2024.pdf)
- Yang et al. *Efficient, Edge-Aware, Combined Color Quantization and Dithering.* IEEE TIP, 2015 — [清华 PDF](https://cg.cs.tsinghua.edu.cn/papers/TIP-2015-ColorQuantization.pdf)
- Sharma, Wu & Dalal. *The CIEDE2000 Color-Difference Formula: Implementation Notes...* Color Res. Appl. 30:21-30, 2005 — [PDF](https://www.hajim.rochester.edu/ece/sites/gsharma/ciede2000/ciede2000noteCRNA.pdf)
- Arthur & Vassilvitskii. *k-means++.* SODA 2007
- Wang et al. *VivID: A Visually Improved GIF Encoding Network Design.* IEEE TCSVT, 2025 — [OpenReview](https://openreview.net/forum?id=uhNrmgN56M)
- *Dataset Color Quantization.* ICLR 2026, arXiv 2602.20650 — [arXivLens](https://arxivlens.com/PaperView/Details/dataset-color-quantization-a-training-oriented-framework-for-dataset-level-compression-8888-fcf8cd67)
- *Deterministic Palette Quantization Using Resolution-Adaptive Spatial Partitioning.* 2026-07 — [TDC](https://www.tdcommons.org/dpubs_series/10979)
- Pérez-Delgado et al. *Grey wolf optimization for color quantization.* CVIU 265:104659, 2026

### 规范 / 标准
- Ottosson. *Oklab* — [bottosson.github.io](https://bottosson.github.io/posts/oklab/)
- Lilley. *Better than Lab?* W3C Color Workshop — [slides](https://www.w3.org/Graphics/Color/Workshop/slides/lilley/lilley.html)
- ISO/CIE 15715-1:2023（CIEDE2000 官方标准）；Sharma 2005 附 34 组参考数据

### 开源实现
- [quantette](https://github.com/amillh/quantette) · [zenquant](https://ghub.com/imazen/zenquant) · [libimagequant/pngquant](https://pngquant.org) · [color-thief v3](https://github.com/lokesh/color-thief) · [color-merge](https://docs.rs/crate/color-merge/latest) · [neuquant-js](https://github.com/KotoriK/neuquant) · [pixelit](https://github.com/giventofly/pixelit)

### 社区
- 掘金《拼豆小程序背后用了什么算法?》— [toutiao](https://m.toutiao.com/article/7662970293380481536)
- 掘金《自己搞了个照片转拼豆图纸的微信小程序》— [juejin](https://juejin.cn/post/7684997425409163270)
- 《拼豆图纸生成器 — 设计文档》— [g1111yn](https://github.com/g1111yn/Perler-Bead-Pattern-Generator/blob/main/docs/superpowers/specs/2026-08-09-pindou-pattern-generator-design.md)
- linux.do 讨论帖 — [topic/2805488](https://linux.do/t/topic/2805488)
- 《自助拼豆系统小程序软件开发介绍》— [11467](https://m.11467.com/product/d57164226.htm)
- 抖動算法综述 — [turbodither](https://www.turbodither.com/learn/ordered-dithering-vs-error-diffusion) · [diffusededitor](https://diffusededitor.com/blog/error-diffusion-vs-ordered-dithering)
- ΔE 阈值 — [colorfyi](https://colorfyi.com/blog/what-is-delta-e) · [jarhalab](https://colors.jarhalab.com/wiki/color-difference-formulas) · [vectosolve](https://vectosolve.com/id/blog/vectorize-a-painting)

---

## 附录 C · 本报告的可信度自评

| 结论类型 | 可信度 | 说明 |
|---|---|---|
| Beadifier 的算法实现 | **高** | 我直接读了源码（`utils.ts` / `matching.model.ts`） |
| MakeBead 的 78/6/6 换色数据 | **高** | 官方教程页可交互复现 |
| 857god 的孤立豆 11→350、1.4%→0.2% | **高** | 作者自己开源仓库 + 自检脚本可复现 |
| 各工具的功能矩阵 | **中高** | 多数来自官方页面；少数来自 MakeBead 的对比页（【二手】，2026-07 核对，可能已过期） |
| 学术结论（Oklab 均匀性、ΔE 阈值、ICM/边缘感知） | **高** | 有论文/标准出处 |
| 「两段式值得做」 | **中** | 有 g1111yn 的明确支持 + pngquant 思想，但**我们尚未在自己数据上验证** |
| 「Oklab 均值观感优于 sRGB 均值」 | **低-中** | 理论上成立（Oklab 更均匀），但**我们自己的实测色差几乎持平**（7.48 vs 7.49），收益主要在观感，需要截图验证 |
| 具体按钮的排序 | **中** | 基于难度与外部证据的工程判断，非实测 |
| SQUID 算法 | **未确认** | 搜索未返回可靠一手来源，**本报告不下结论** |
