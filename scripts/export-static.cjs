#!/usr/bin/env node
/**
 * `npm run export` 的实体：清空 → 切静态导出 → next build → 生成 SW → 切回服务端模式。
 *
 * 为什么要包一层重试（只在 next build 这一句上）：
 * 这台机器上 `next build` 有约一半概率在启动 5 秒内抛
 *   uncaughtException [Error: EPERM: operation not permitted, open '...\.next\trace']
 * 或 Exporting 阶段 `EPERM: open '...\out\404.html'`。
 * 排查结论：
 *   - 与 Defender 无关（实时保护已关）、与 ACL 无关（文件可 append）、与沙箱无关
 *     （沙箱外复现、沙箱内也复现）；
 *   - 出错时 trace / 404.html 往往**已经写进去了**，说明是并发写者之间的瞬时竞争，
 *     不是权限缺失；
 *   - 原地重跑一次必过（实测多次）。
 * 所以：命中 EPERM 就整段重跑，最多 3 次，其它错误照常失败。
 * 之前把它当成「上一个构建没删干净」的特例去查了四个方向，全走了弯路，记在 KNOWN-ISSUES。
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MAX_ATTEMPTS = 3;

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: true, ...opts });
  return r.status === 0;
};

/** 只有 EPERM 才重试：编译错误、类型错误重跑一万次也没用，只会掩盖问题 */
const buildOnce = () => {
  const r = spawnSync('npx', ['next', 'build'], {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
  });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  // 用 spawnSync 捕获得拿不到实时输出（会攒到结束才吐），所以这里一次性打出去。
  // 需要看实时进度的场景请直接跑 `npx next build`。
  process.stdout.write(out);
  const transient = /EPERM/.test(out) && /(\.next[\\/]trace|out[\\/]404\.html)/.test(out);
  return { ok: r.status === 0, transient };
};

if (!run('node', ['scripts/clean-out.cjs'])) process.exit(1);
if (!run('node', ['scripts/use-static-export.cjs', 'on'])) process.exit(1);

let built = false;
try {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { ok, transient } = buildOnce();
    if (ok) {
      built = true;
      break;
    }
    if (!transient) {
      console.error(`\n✖ 构建失败（非 EPERM，不重试）`);
      break;
    }
    console.warn(`\n⚠ 命中瞬时 EPERM（第 ${attempt}/${MAX_ATTEMPTS} 次），重跑构建…`);
  }
  if (built && !run('node', ['scripts/build-sw.cjs'])) {
    console.error('✖ build-sw 失败');
  }
} finally {
  // 无论成败都必须切回来：留成 output:export 会让 `npm start` 与 dev 全部失效，
  // 而且 next.config.ts 会被误提交。
  run('node', ['scripts/use-static-export.cjs', 'off']);
}

process.exit(built ? 0 : 1);
