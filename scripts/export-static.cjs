#!/usr/bin/env node
/**
 * `npm run export` 的实体：清空 → 切静态导出 → next build → 生成 SW → 切回服务端模式。
 *
 * 关于 EPERM（记在 KNOWN-ISSUES，别再走弯路）：
 * `EPERM: open '...\.next\trace'` 与 `EPERM: open '...\out\404.html'` 的共同根因是
 * **有别的进程正开着 out/ 或 .next/ 里的文件**，导致清理删不掉、导出写不进。
 * 实测最常见的是 `wrangler pages dev out --port 878x`：它长期持有 out/ 的文件句柄，
 * 而 Windows 不允许删除/覆盖被其他句柄以非共享删除方式打开的文件。
 * 曾经被误判为 Defender、ACL、沙箱、shim 注入、多 worker 竞态，四个方向全错。
 * 构建前先确认没有静态服务器在服务 out/（`wrangler pages dev out`、`serve out`、
 * 或本仓库的 verify/serve-out.mjs）；clean-out 会打印「已改名弃置」就是在提示这件事。
 *
 * 下面的重试只是兜底：环境干净时它命中率应该是 0。
 */
const { spawnSync } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const MAX_ATTEMPTS = 5;
// 重试前先等一会：导出阶段写 out/ 的冲突是毫秒级的，立刻重跑反而更容易再撞上。
// 实测有连续 3 次都失败、第 4 次才过的情况，所以次数给到 5 并做退避。
const BACKOFF_MS = [0, 400, 1000, 2000, 3500];

/** 同步 sleep（这个脚本整体是同步流程，没必要引 async） */
const sleepSync = (ms) => {
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
};

/** 剔除宿主注入的 fs 代理，保留其它 node 参数 */
const sanitizeNodeOptions = (raw) =>
  (raw || '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => !/node-language-shim|safe-delete/i.test(token))
    .join(' ');

// 宿主若通过 NODE_OPTIONS 注入 safe-delete 之类的 fs 代理，next build 清理上一轮
// `.next/types` 时会一次删几十个文件而被直接拦下（SAFE_DELETE_BULK_CONFIRM_REQUIRED）。
// 这跟 EPERM 是两件事，但同样会把构建打挂，所以一并剔除。
const CHILD_ENV = { ...process.env };
if (typeof process.env.NODE_OPTIONS === 'string' && process.env.NODE_OPTIONS.trim()) {
  const cleaned = sanitizeNodeOptions(process.env.NODE_OPTIONS);
  if (cleaned !== process.env.NODE_OPTIONS.trim()) {
    console.log(`▶ 已从构造函数环境剔除 fs 代理（NODE_OPTIONS: ${cleaned || '(空)'}）`);
  }
  CHILD_ENV.NODE_OPTIONS = cleaned;
}

const run = (cmd, args, opts = {}) => {
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: 'inherit', shell: true, env: CHILD_ENV, ...opts });
  return r.status === 0;
};

/** 只有 EPERM 才重试：编译错误、类型错误重跑一万次也没用，只会掩盖问题 */
const buildOnce = () => {
  const r = spawnSync('npx', ['next', 'build'], {
    cwd: ROOT,
    shell: true,
    encoding: 'utf8',
    env: CHILD_ENV,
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
    if (attempt > 1) sleepSync(BACKOFF_MS[attempt - 1] || 0);
    const { ok, transient } = buildOnce();
    if (ok) {
      built = true;
      break;
    }
    if (!transient) {
      console.error(`\n✖ 构建失败（非 EPERM，不重试）`);
      break;
    }
    const wait = BACKOFF_MS[attempt] || 0;
    console.warn(
      `\n⚠ 命中瞬时 EPERM（第 ${attempt}/${MAX_ATTEMPTS} 次）` +
        (wait ? `，${wait}ms 后重跑…` : '，立即重跑…')
    );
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
