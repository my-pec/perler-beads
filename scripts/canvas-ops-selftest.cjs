#!/usr/bin/env node
/**
 * canvasOps 纯函数自测。
 *
 * 这些逻辑直接改用户的画布内容，边界最容易出错（九宫格锚点、缩小时裁切、10/300 限制），
 * 所以在 UI 之外单独跑一遍。做法是用项目自带的 tsc 把 TS 编成 CommonJS 到 verify/tmp
 * （verify/ 已在 .gitignore 里），再用 require 断言。
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'verify', 'tmp', 'canvas-ops');
fs.rmSync(outDir, { recursive: true, force: true });

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),

    path.join('src', 'utils', 'canvasOps.ts'),
    '--outDir', outDir,
    '--module', 'commonjs',
    '--target', 'es2022',
    '--moduleResolution', 'node',
    '--lib', 'es2022,dom',
    '--skipLibCheck',
    '--esModuleInterop',
  ],
  { cwd: root, stdio: 'inherit' }
);

const ops = require(path.join(outDir, 'canvasOps.js'));

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    const result = fn();
    if (result === false) throw new Error('returned false');
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures.push(`${name}: ${err.message}`);
    console.log(`FAIL  ${name} -> ${err.message}`);
  }
}
function eq(actual, expected, label) {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${label || 'value'} 期望 ${e}，实际 ${a}`);
}

const white = { key: 'T01', color: '#FFFFFF', isExternal: false };
const empty = { key: 'ERASE', color: '#FFFFFF', isExternal: true };

console.log('\n[比例预设]');
check('默认四比例：29×29 / 29×22 / 22×29 / 29×16', () => {
  const list = ops.aspectPresets();
  eq(list.map((p) => [p.key, p.w, p.h]), [
    ['1:1', 29, 29],
    ['4:3', 29, 22],
    ['3:4', 22, 29],
    ['16:9', 29, 16],
  ]);
});

console.log('\n[尺寸限制]');
check('clampSide 10/300 边界与取整', () => {
  eq(ops.clampSide(1), 10);
  eq(ops.clampSide(999), 300);
  eq(ops.clampSide(29.6), 30);
  eq(ops.clampSide(Number.NaN), 29);
});

console.log('\n[空白画布]');
check('29×29 空白网格是白豆且按行优先', () => {
  const grid = ops.createBlankGrid(29, 29, white);
  eq([grid.length, grid[0].length], [29, 29]);
  eq(grid[0][0], white);
  eq(grid[28][28], white);
  if (grid[0][0] === white) throw new Error('应复制格子而不是共享引用');
});

console.log('\n[扩缩与锚点]');
function numbered(h, w) {
  return Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => ({ key: `${y},${x}`, color: '#000000', isExternal: false }))
  );
}

check('扩大 12×12→16×16，左上锚点保持原位、新格为填充色', () => {
  const src = numbered(12, 12);
  const out = ops.resizeGrid(src, 16, 16, 0, empty);
  eq(out[0][0].key, '0,0');
  eq(out[11][11].key, '11,11');
  eq(out[15][15].key, 'ERASE');
  eq(out[0][15].key, 'ERASE');
  eq(src[0][0].key, '0,0');
});

check('扩大 12×12→16×16，右下锚点贴住右下角', () => {
  const out = ops.resizeGrid(numbered(12, 12), 16, 16, 8, empty);
  eq(out[15][15].key, '11,11');
  eq(out[4][4].key, '0,0');
  eq(out[0][0].key, 'ERASE');
});

check('居中锚点四舍五入（12→16 时偏移 2）', () => {
  const out = ops.resizeGrid(numbered(12, 12), 16, 16, 4, empty);
  eq(out[2][2].key, '0,0');
  eq(out[13][13].key, '11,11');
});

check('缩小 20×20→12×12，左上锚点保留左上内容', () => {
  const out = ops.resizeGrid(numbered(20, 20), 12, 12, 0, empty);
  eq([out.length, out[0].length], [12, 12]);
  eq(out[0][0].key, '0,0');
  eq(out[11][11].key, '11,11');
});

check('缩小 20×20→12×12，右下锚点保留右下内容', () => {
  const out = ops.resizeGrid(numbered(20, 20), 12, 12, 8, empty);
  eq(out[0][0].key, '8,8');
  eq(out[11][11].key, '19,19');
});

check('宽高不等：12×10→16×12，左上锚点', () => {
  const out = ops.resizeGrid(numbered(10, 12), 16, 12, 0, empty);
  eq([out.length, out[0].length], [12, 16]);
  eq(out[9][11].key, '9,11');
  eq(out[10][0].key, 'ERASE');
});

check('目标尺寸越界时按 10/300 收敛', () => {
  const small = ops.resizeGrid(numbered(12, 12), 1, 1, 0, empty);
  eq([small.length, small[0].length], [10, 10]);
  const big = ops.resizeGrid(numbered(12, 12), 999, 999, 4, empty);
  eq([big.length, big[0].length], [300, 300]);
  eq(big[Math.round((300 - 12) / 2)][Math.round((300 - 12) / 2)].key, '0,0');
});

console.log('\n[画布像素尺寸]');
check('29×29 -> 500×500', () => {
  eq(ops.computeCanvasPixelSize(29, 29, 1440), { width: 500, height: 500 });
});
check('29×16 保持比例', () => {
  const { width, height } = ops.computeCanvasPixelSize(29, 16, 1440);
  eq(width, 500);
  eq(height, Math.round(500 * 16 / 29));
});
check('150 列时按 6px/格放大，且受视口与 1200 上限约束', () => {
  eq(ops.computeCanvasPixelSize(150, 100, 1440).width, 900);
  const narrow = ops.computeCanvasPixelSize(150, 100, 390);
  eq(narrow.width, 600);
  eq(narrow.height, 400);
  const huge = ops.computeCanvasPixelSize(300, 300, 5000);
  eq(huge.width, 1200);
});

console.log('\n[缩放]');
check('缩放 1 倍等于基准尺寸', () => {
  const base = ops.computeCanvasPixelSize(100, 100, 1440);
  const z = ops.computeZoomedCanvasSize(100, 100, 1440, 1);
  eq(z.cssW, base.width);
  eq(z.cssH, base.height);
});
check('缩放 2 倍宽高都翻倍，位图与 CSS 1:1', () => {
  const z = ops.computeZoomedCanvasSize(100, 100, 1440, 2);
  eq(z.cssW, 1000);
  eq(z.cssH, 1000);
  eq(z.bitmapW, z.cssW);
  eq(z.bitmapH, z.cssH);
});
check('缩放 0.5 倍宽高减半', () => {
  const z = ops.computeZoomedCanvasSize(100, 100, 1440, 0.5);
  eq(z.cssW, 250);
  eq(z.cssH, 250);
});
check('容器比基准窄时按容器收（保持原来的自适应观感）', () => {
  const z = ops.computeZoomedCanvasSize(300, 300, 1440, 1, 400);
  eq(z.cssW, 400);
});
check('容器窄 + 放大 2 倍 = 容器宽 × 2', () => {
  const z = ops.computeZoomedCanvasSize(300, 300, 1440, 2, 400);
  eq(z.cssW, 800);
});
check('位图最长边不超过 2400（超出等比缩小）', () => {
  const z = ops.computeZoomedCanvasSize(100, 100, 1440, 8);
  eq(z.cssW, 4000);
  if (z.bitmapW > ops.MAX_CANVAS_BITMAP_PX) throw new Error('位图宽度 ' + z.bitmapW);
  if (z.bitmapH > ops.MAX_CANVAS_BITMAP_PX) throw new Error('位图高度 ' + z.bitmapH);
});
check('clampZoom 夹在 0.3–8', () => {
  eq(ops.clampZoom(0.01), 0.3);
  eq(ops.clampZoom(99), 8);
  eq(ops.clampZoom(1.5), 1.5);
  eq(ops.clampZoom(Number.NaN), 1);
});

console.log('\n[镜像]');
check('水平镜像不修改原数组', () => {
  const src = numbered(2, 3);
  const out = ops.mirrorRows(src);
  eq(out[0].map((c) => c.key), ['0,2', '0,1', '0,0']);
  eq(src[0].map((c) => c.key), ['0,0', '0,1', '0,2']);
  eq(ops.mirrorRows(null), null);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  process.exitCode = 1;
}
