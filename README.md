<div align="center">

# ✦ Perler Beads Generator ✦

### 任意图片 → 拼豆底稿，一键生成

[![Mobile](https://img.shields.io/badge/移动端-perlerbeadsold.zippland.com-ff69b4?style=for-the-badge)](https://perlerbeadsold.zippland.com)
[![Desktop](https://img.shields.io/badge/桌面端-perlerbeads.zippland.com-8b5cf6?style=for-the-badge)](https://perlerbeads.zippland.com)
[![PRs Welcome](https://img.shields.io/badge/PRs-Welcome-brightgreen?style=for-the-badge)](https://github.com/Zippland/perler-beads/pulls)

开源的智能拼豆图纸生成器 — 自动颜色映射 · 多品牌色号适配 · 杂色清理 · 一键导出图纸与采购清单

**移动端**（竖屏）：快速生成图纸，适合手机使用 · **桌面端**（横屏）：完整工作台，适合电脑精细编辑

</div>

---

## 功能

- **智能像素化** — 基于主导色提取的像素化算法，消除传统均值池化导致的灰色毛边
- **多色板适配** — 内置 5 大品牌色号体系（MARD / COCO / 漫漫 / 盼盼 / 咪小窝），从 291 色全表里按色系勾选具体色号
- **自动颜色合并** — 频率序贪心合并 + 可调相似度阈值（按色替换，不看邻接关系）
- **背景智能移除** — 边界洪水填充算法自动识别并剥离外部背景
- **颜色排除与重映射** — 一键排除不想要的颜色，自动重映射到最近似可用色
- **手动精修** — 支持对单个像素格进行手动着色和修改
- **导出图纸** — 下载带色号标注和网格线的 PNG 图纸，可直接打印使用
- **导出采购清单** — 自动统计各颜色用量，生成采购清单图

## 快速开始

```bash
git clone https://github.com/Zippland/perler-beads.git
cd perler-beads
npm install
npm run dev
```

浏览器打开 `http://localhost:3000`。

## 技术栈

| 层 | 技术 |
|---|------|
| 框架 | Next.js (React) + TypeScript |
| 样式 | Tailwind CSS |
| 图像处理 | Canvas API（浏览器端） |
| 部署 | Cloudflare Pages（静态导出 + Workers 同源 /api） |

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

## 参与贡献

欢迎提交 Issue 和 Pull Request。

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/your-feature`)
3. 提交更改 (`git commit -m 'Add some feature'`)
4. 推送到分支 (`git push origin feature/your-feature`)
5. 创建 Pull Request

## 共创声明

本项目永久开源，由维护者无偿运营 [perlerbeadsold.zippland.com](https://perlerbeadsold.zippland.com) 供所有拼豆爱好者免费使用。

我们公开全部算法细节和源代码，目的是推动拼豆工具生态的共同进步。欢迎所有人学习、使用、改进。

**但请勿将本项目代码恶意抄袭后包装为闭源商业产品。** 这既伤害每一位贡献者的热情，也让整个拼豆工具生态失去继续开放的动力。

## 致谢

感谢所有提交 Issue、Pull Request 与反馈使用体验的拼豆玩家。

