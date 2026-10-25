#!/usr/bin/env node
/**
 * beadRender 纯函数自测。
 *
 * 材质/阴影都是画布绘制指令，出错时不会报异常、只会画得难看，
 * 所以这里用一个假的 2D context 把每条绘制指令记下来做断言。
 * 编译方式沿用 canvas-ops-selftest：tsc 编到 verify/tmp 再 require。
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'verify', 'tmp', 'bead-render');
fs.rmSync(outDir, { recursive: true, force: true });

execFileSync(
  process.execPath,
  [
    path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'),
    path.join('src', 'utils', 'beadRender.ts'),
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

const render = require(path.join(outDir, 'beadRender.js'));

/** 记录所有绘制指令的假 context */
function makeCtx() {
  const calls = [];
  const ctx = {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: (...a) => calls.push(['fillRect', ...a]),
    strokeRect: (...a) => calls.push(['strokeRect', ...a]),
    beginPath: () => calls.push(['beginPath']),
    closePath: () => calls.push(['closePath']),
    arc: (...a) => calls.push(['arc', ...a]),
    ellipse: (...a) => calls.push(['ellipse', ...a]),
    moveTo: (...a) => calls.push(['moveTo', ...a]),
    lineTo: (...a) => calls.push(['lineTo', ...a]),
    stroke: () => calls.push(['stroke']),
    fill: () => calls.push(['fill']),
  };
  return ctx;
}

let passed = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✔ ${name}`);
  } catch (e) {
    failures.push(`${name}: ${e && e.message}`);
    console.log(`  ✖ ${name} — ${e && e.message}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || '断言失败');
}

console.log('▶ beadRender 自测');

// 1. 选项表
check('材质表有 7 项且 key 不重复', () => {
  assert(render.BEAD_MATERIALS.length === 7, `实际 ${render.BEAD_MATERIALS.length}`);
  const keys = new Set(render.BEAD_MATERIALS.map((m) => m.key));
  assert(keys.size === 7, '材质 key 有重复');
  assert(render.BEAD_MATERIALS.every((m) => m.label && m.hint), '材质缺 label/hint');
});

check('阴影表有 3 项：none / emboss / drop', () => {
  assert(render.BEAD_SHADOWS.length === 3, `实际 ${render.BEAD_SHADOWS.length}`);
  const keys = render.BEAD_SHADOWS.map((s) => s.key).sort().join(',');
  assert(keys === 'drop,emboss,none', `实际 ${keys}`);
});

check('背景表有 3 项', () => {
  assert(render.PREVIEW_BACKDROPS.length === 3);
});

// 2. 材质绘制
check('纯色 / 哑光不画任何纹理', () => {
  for (const key of ['solid', 'matte']) {
    const ctx = makeCtx();
    render.drawMaterial(ctx, key, 0, 0, 10, 10, 0, 0);
    assert(ctx.calls.length === 0, `${key} 仍有 ${ctx.calls.length} 条指令`);
  }
});

check('其余材质都会产生绘制指令', () => {
  for (const key of ['glitter', 'velvet', 'wood', 'frosted', 'stripe']) {
    const ctx = makeCtx();
    render.drawMaterial(ctx, key, 0, 0, 10, 10, 1, 2);
    assert(ctx.calls.length > 0, `${key} 没有绘制任何东西`);
  }
});

check('材质纹理不超出格子边界（画在格子内）', () => {
  const ctx = makeCtx();
  render.drawMaterial(ctx, 'velvet', 100, 200, 8, 8, 0, 0);
  for (const call of ctx.calls) {
    if (call[0] === 'fillRect') {
      const [, x, y, w, h] = call;
      assert(x >= 100 - 0.001 && y >= 200 - 0.001, '左上角越界');
      assert(x + w <= 108 + 0.001 && y + h <= 208 + 0.001, '右下角越界');
    }
  }
});

check('相同坐标的材质结果稳定（不会每帧乱跳）', () => {
  const a = makeCtx();
  const b = makeCtx();
  render.drawMaterial(a, 'glitter', 0, 0, 10, 10, 7, 9);
  render.drawMaterial(b, 'glitter', 0, 0, 10, 10, 7, 9);
  assert(JSON.stringify(a.calls) === JSON.stringify(b.calls), '两次绘制结果不同');
});

check('不同坐标的材质结果通常不同（有随机感）', () => {
  const a = makeCtx();
  const b = makeCtx();
  render.drawMaterial(a, 'glitter', 0, 0, 10, 10, 1, 1);
  render.drawMaterial(b, 'glitter', 0, 0, 10, 10, 2, 2);
  assert(JSON.stringify(a.calls) !== JSON.stringify(b.calls), '两次绘制完全相同');
});

// 3. 阴影
check('阴影 none 不绘制', () => {
  const ctx = makeCtx();
  render.drawShadow(ctx, 'none', 0, 0, 10, 10);
  assert(ctx.calls.length === 0, `仍有 ${ctx.calls.length} 条指令`);
});

check('浮雕画出四条边（高光 2 + 暗边 2）', () => {
  const ctx = makeCtx();
  render.drawShadow(ctx, 'emboss', 0, 0, 10, 10);
  const fills = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert(fills.length === 4, `期望 4 条 fillRect，实际 ${fills.length}`);
});

check('投影画一块偏移的暗块', () => {
  const ctx = makeCtx();
  render.drawShadow(ctx, 'drop', 0, 0, 10, 10);
  const fills = ctx.calls.filter((c) => c[0] === 'fillRect');
  assert(fills.length === 1, `期望 1 条 fillRect，实际 ${fills.length}`);
  const [, x, y] = fills[0];
  assert(x > 0 && y > 0, '投影没有偏移');
});

// 4. 背景
check('背景色按选项返回', () => {
  assert(render.backdropFill('light', false) === '#ffffff');
  assert(render.backdropFill('dark', false) === '#1f2937');
  assert(typeof render.backdropFill('checker', true) === 'string');
});

check('细节阈值常量是 3', () => {
  assert(render.MIN_DETAIL_SIZE === 3, `实际 ${render.MIN_DETAIL_SIZE}`);
});

console.log(`\n结果：${passed} 通过 / ${failures.length} 失败`);
if (failures.length) {
  failures.forEach((f) => console.log(`  - ${f}`));
  process.exit(1);
}
