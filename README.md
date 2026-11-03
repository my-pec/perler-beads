<div align="center">

# ✦ 豆阁 · 拼豆图纸生成器 ✦

### 任意图片 → 拼豆图纸，一键生成

在线站点：**[pindou.showai.online](https://pindou.showai.online)**

自动颜色映射 · 多品牌色号适配 · 杂色清理 · 一键导出图纸与采购清单

</div>

---

> ⚠️ **来源与授权请先读这一节**（见文末「来源与授权」）。本项目的部分代码派生自上游仓库，
> 上游采用 AGPL-3.0 授权。重写计划与逐文件状态记录在 [`REWRITE-PLAN.md`](REWRITE-PLAN.md)。

## 功能

- **智能像素化** — 基于主导色提取的像素化算法，消除传统均值池化导致的灰色毛边
- **多色板适配** — 内置 5 大品牌色号体系（MARD / COCO / 漫漫 / 盼盼 / 咪小窝），从 291 色全表里按色系勾选具体色号
- **自动颜色合并** — 频率序贪心合并 + 可调相似度阈值（按色替换，不看邻接关系）
- **背景智能移除** — 边界洪水填充算法自动识别并剥离外部背景
- **颜色排除与重映射** — 一键排除不想要的颜色，自动重映射到最近似可用色
- **手动精修** — 支持对单个像素格进行手动着色和修改
- **导出图纸** — 下载带色号标注和网格线的 PNG 图纸，可直接打印使用
- **导出采购清单** — 自动统计各颜色用量，生成采购清单图
- **云端与账号**（本仓库自研）— 账号体系、云端图纸、社区画廊、管理后台、匿名使用统计、PWA 离线

## 快速开始

```bash
git clone <本仓库地址>
cd zippland-perler-beads
npm install
npm run dev          # 默认 http://localhost:3000
```

常用脚本：

| 命令 | 作用 |
|---|---|
| `npm run dev` | 本地开发 |
| `npm run export` | 静态导出到 `out/`（部署用的产物） |
| `npm run seo:check` | 元数据 / robots / sitemap / 分享图 验收 |
| `npm run home:check` | 手机首页实机检查（无头 Chrome，62 项） |
| `npm run home:contrast` | 手机首页配色对比度实测（WCAG 2.1） |
| `npm run deploy:cf` | 部署到 Cloudflare Pages |

## 技术栈

| 层 | 技术 |
|---|------|
| 框架 | Next.js (React) + TypeScript |
| 样式 | Tailwind CSS |
| 图像处理 | Canvas API（浏览器端，图片不上传服务器） |
| 后端 | Cloudflare Workers + D1（账号 / 云端图纸 / 画廊 / 反馈 / 使用统计） |
| 部署 | Cloudflare Pages（静态导出 + Pages Functions 同源 `/api`） |

## 核心算法

### 1. 初始颜色映射

对每个网格单元，提取原图对应区域内出现频率最高的像素 RGB 值（主导色），在 Oklab 空间里映射到当前色板中最接近的颜色（距离 ×100 以兼容 0–100 的阈值输入）。相比均值池化，主导色提取有效避免了色块边界处的灰色毛边问题。

### 2. 区域颜色合并

按颜色在图中出现的频率从高到低排序，依次检查每个低频颜色：若它与某个更高频颜色的 Oklab 距离小于阈值，就把**该颜色的所有格子**（不论位置）统一替换为那个高频颜色。距离在 Oklab 空间计算，阈值范围 0–100，默认 0（不合并）。

### 3. 背景移除

手动触发。统计图纸四边各格的颜色，取出现次数最多的那个作为背景色，再从所有边界格对该颜色执行洪水填充，把连通区域标记为「外部」。统计与导出时忽略外部格。

### 4. 颜色排除与重映射

当用户排除某颜色时，在当前存在且未被排除的颜色子集中寻找最近似替代色进行重映射。恢复颜色时触发完整的重处理流程。

### 调色板数据

色板数据定义在 [`src/app/colorSystemMapping.json`](src/app/colorSystemMapping.json)，包含 291 种标准颜色到 5 个品牌色号体系的完整映射。用户通过「色板编辑」按色系勾选具体色号，选择结果保存在 localStorage（`customPerlerPaletteSelections`），并写入 `customPaletteSelections` state。

## Roadmap

- [ ] CIEDE2000 (Delta E) 颜色距离算法，替代 RGB 欧氏距离
- [ ] Floyd-Steinberg 抖动，在有限色板下模拟更丰富的颜色过渡
- [ ] Web Workers 后台计算，优化大图性能
- [ ] 用户自定义调色板上传
- [ ] 微信小程序版本
- [ ] **派生代码重写**（见 [`REWRITE-PLAN.md`](REWRITE-PLAN.md)）

## 来源与授权

本项目的早期形态派生自上游开源仓库 **`Zippland/perler-beads`**（维护者站点为
`perlerbeads.zippland.com` / `perlerbeadsold.zippland.com`，产品名「七卡瓦」）。
上游 `LICENSE` 为**自定义前言 + GNU Affero General Public License v3.0** 全文。

因此：

- **上游的版权与 AGPL-3.0 授权条件继续适用于其代码的派生部分**，本仓库不主张那部分代码的原创；
  逐文件来源与状态见 [`NOTICE`](NOTICE) 与 [`REWRITE-PLAN.md`](REWRITE-PLAN.md)。
- 本项目**不是**上游仓库，也不由上游维护者运营。本仓库的部署、账号体系、云端、画廊、后台、
  统计与手机界面均为自研，联系方式与站点信息以本 README 与站内「隐私政策」为准。
- 自研部分（上述 67 个文件）的授权状态待定；在派生部分重写完成之前，整个程序作为
  一个整体仍受上游 AGPL-3.0 条件约束。

**给使用者的一句话**：图片的读取、取色、生成和导出全部在你的浏览器里完成，不会上传服务器；
只有你主动点「保存到云端」时，图纸的网格数据才会进入你自己的账号。

## 致谢

感谢上游 `Zippland/perler-beads` 的作者与贡献者提供了最初的实现；
感谢所有提交反馈、帮助改进图纸质量的拼豆玩家。
