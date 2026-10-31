// 手机首页「多巴胺」版：按 WCAG 2.1 实测文字与底色对比度。
// 颜色全部取自 src/components/home/HomeLanding.module.css，半透明层先与底层渐变合成再算，
// 避免"看着挺清楚"其实不达标。改样式后重跑：npm run home:contrast
import fs from 'node:fs';

const CSS_FILE = 'src/components/home/HomeLanding.module.css';
const css = fs.readFileSync(CSS_FILE, 'utf8');

const parseHex = (s) => {
  const h = s.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
};

// 线性插值多段渐变：stops = [[位置0~1, [r,g,b]], ...]
function gradientAt(stops, t) {
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [p1, c1] = stops[i];
    const [p0, c0] = stops[i - 1];
    if (t <= p1) {
      const k = p1 === p0 ? 0 : (t - p0) / (p1 - p0);
      return c0.map((c, j) => c + (c1[j] - c) * k);
    }
  }
  return stops[stops.length - 1][1];
}

const over = (fg, alpha, bg) => (alpha === undefined ? fg : fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)));

const lin = (c) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const ratio = (a, b) => {
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

// 页面底色：.shell 的竖向渐变，t 为自上而下的位置
const SHELL = [
  [0, parseHex('#fff8f3')],
  [0.55, parseHex('#fff0f5')],
  [1, parseHex('#f3ecff')],
];
const shell = (t) => gradientAt(SHELL, t);

const HEADER = (t) =>
  over(gradientAt([[0, parseHex('#ffffff')], [1, parseHex('#fff0f6')]], t), t < 0.5 ? 0.9 : 0.75, shell(t));

// 名称, 前景色, 背景构造函数, 需要的最低比值, 备注, 该门槛成立所依赖的 CSS 片段
const CASES = [
  ['顶栏「豆格」字标', '#d6336c', () => HEADER(0.02), 4.5, '17px/700'],
  ['顶栏账号按钮', '#7a1440', () => parseHex('#ff9ebb'), 4.5, '13px/700，渐变最浅端'],
  ['顶栏更多按钮', '#7a5300', () => parseHex('#ffe9a8'), 4.5, '12px，渐变最浅端'],
  ['主标题渐变·玫红端', '#ee3d78', () => shell(0.42), 3.0, '30px/800 大字', 'font-weight: 800'],
  ['主标题渐变·珊瑚端', '#e8551f', () => shell(0.47), 3.0, '30px/800 大字', 'font-weight: 800'],
  ['主标题渐变·紫端', '#7c66f0', () => shell(0.52), 3.0, '30px/800 大字', 'font-weight: 800'],
  ['副标题', '#9d5478', () => shell(0.55), 4.5, '14px/500'],
  ['上传按钮（深莓字）', '#7a1440', () => parseHex('#ffb35c'), 4.5, '19px/800，渐变最浅端'],
  ['上传按钮·中段', '#7a1440', () => parseHex('#ff9f7a'), 3.0, '19px/800 大字档', 'font-size: 19px'],
  ['上传按钮·粉端', '#7a1440', () => parseHex('#ff7eb3'), 3.0, '19px/800 大字档', 'font-size: 19px'],
  ['快捷入口文字', '#a4375f', (t) => over(parseHex('#fff1eb'), 0.9, shell(t)), 4.5, '12px/600'],
  ['反馈条标题', '#7a1440', () => parseHex('#fff0f6'), 4.5, '14px/700，浅糖底起点'],
  ['反馈条副标题', '#7a1440', () => parseHex('#fff4e6'), 4.5, '12px，浅糖底终点'],
  ['反馈条图标（白）', '#ffffff', () => parseHex('#e0417c'), 3.0, '图形，深糖实心圆起点'],
  ['反馈条图标（白·终点）', '#ffffff', () => parseHex('#c2410c'), 3.0, '图形'],
  ['赞赏条文字', '#8d3a5f', (t) => over(parseHex('#ffffff'), 0.55, shell(t)), 4.5, '14px/600，半透白底'],
  ['赞赏条图标', '#a4375f', () => parseHex('#fff1d6'), 3.0, '图形，浅糖实心圆终点'],
  ['快捷入口图标', '#d6336c', () => parseHex('#ffe9c9'), 3.0, '图形，非文字'],
  ['图纸列表标题', '#7c4a63', (t) => over(parseHex('#ffffff'), 0.85, shell(t)), 4.5, '14px/600'],
  ['图纸列表右侧提示', '#a4375f', (t) => over(parseHex('#ffffff'), 0.85, shell(t)), 4.5, '11px/500，已去掉 opacity'],
  ['列表箭头', '#d9548c', (t) => over(parseHex('#ffffff'), 0.85, shell(t)), 3.0, '装饰图形'],
  ['关于/隐私折叠条', '#a4375f', (t) => over(parseHex('#ffffff'), 0.7, shell(t)), 4.5, '12px/600'],
  ['页脚小字', '#7d5a80', (t) => shell(t), 4.5, '11px，全站最小字号'],
];

let fail = 0;
const rows = [];
for (const [name, fg, bgFn, need, note, requires] of CASES) {
  const t = 0.6;
  const bg = bgFn(t);
  const r = ratio(over(parseHex(fg), 1, bg), bg);
  // 3:1 只适用于 WCAG 大字档（≥18.66px 粗体 / ≥24px）。标了大字的条目必须能在 CSS 里查到对应字号字重。
  const claimOk = !requires || css.includes(requires);
  const ok = r >= need && claimOk;
  if (!ok) fail++;
  rows.push({
    name,
    实测: r.toFixed(2),
    要求: need.toFixed(1),
    判定: ok ? 'PASS' : claimOk ? 'FAIL' : 'FAIL(字号不成立)',
    备注: note,
  });
}

const w = Math.max(...rows.map((x) => [...x.name].length)) + 2;
const pad = (s, n) => s + ' '.repeat(Math.max(0, n - [...String(s)].length));
console.log('手机首页多巴胺版 · 对比度实测（WCAG 2.1，4.5=正文 3=大字/图形）\n');
console.log(pad('项目', w) + pad('实测', 8) + pad('要求', 8) + pad('判定', 20) + '备注');
for (const x of rows) console.log(pad(x.name, w) + pad(x.实测, 8) + pad(x.要求, 8) + pad(x.判定, 20) + x.备注);

// 调色板一致性：整套粉色是暖色，检查是否还残留上一版冷灰/苹果蓝
const COOL = [
  ['rgba(213, 222, 245', '伞后光晕（冷蓝）'],
  ['rgba(41, 46, 65', '伞落地影（冷 Navy）'],
  ['#dedee3', '快捷入口分隔线（冷灰）'],
  ['#f0f0f3', '列表分隔线（冷灰）'],
  ['#0071e3', '焦点环（苹果蓝）'],
  ['rgba(230, 230, 235', '列表 hover（冷灰）'],
];
const leftovers = COOL.filter(([hex2]) => css.includes(hex2));
console.log('\n暖色板里残留的冷色调（不影响达标，影响"成套"）：');
if (!leftovers.length) console.log('  无');
for (const [hex2, label] of leftovers) console.log(`  ${hex2}  ${label}`);

console.log(`\n对比度：${rows.length - fail}/${rows.length} 达标，冷色残留 ${leftovers.length} 处`);
process.exit(fail ? 1 : 0);
