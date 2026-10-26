#!/usr/bin/env node
/**
 * 构建前清空 out/ 与 .next/。
 *
 * 为什么需要：Next 的静态导出不会删掉上一次构建留下的旧文件，
 * out/ 里残留的 dev chunk（/_next/static/development/*、pages/_app 等）
 * 会被 build-sw.cjs 扫进 precache 清单，部署后 SW 白白缓存一堆死资源。
 * 清空后再构建，precache 清单只包含本次产物。
 *
 * 为什么不能直接 rmSync：
 * - Windows 上常有残留的构建进程占着文件，删不掉会让整个构建失败；
 * - 受限环境（沙箱 / 安全删除保护）会拒绝批量删除一次性超过阈值的目录。
 * 两种情况的处理方式一致：**改名弃置**。本次构建只需要一个干净的目录，
 * 旧目录叫什么名字、之后谁删，都不影响产物，没必要让构建挂掉。
 */
const fs = require('fs');
const path = require('path');

/**
 * 清空一个目录。删不掉就改名（out → out.stale-<时间戳>），绝不因此中断构建。
 * @param {string} dir 绝对路径
 * @param {string} label 日志里显示的名字
 */
function clearDir(dir, label) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
    console.log(`✔ 已清空 ${label}`);
    return;
  } catch (e) {
    const parked = `${dir}.stale-${Date.now()}`;
    try {
      fs.renameSync(dir, parked);
      console.log(
        `⚠ ${label} 未能删除（${e.code || e.message}），已改名为 ${path.basename(parked)} 弃置`
      );
      // 改名成功说明「目录里有文件被别的进程开着」，而导出阶段仍会去写同名文件，
      // 极可能在 EPERM 上失败。这不是可以静默忽略的情况，必须说清楚。
      console.log(
        `   ↳ 通常是有静态服务器正服务该目录（wrangler pages dev out / serve out / verify/serve-out.mjs）。` +
          `\n     导出阶段大概率报 EPERM，建议先关掉它再构建；弃置目录可稍后手工清理。`
      );
    } catch (e2) {
      // 改名也失败（目录被占死）：保留原目录继续构建，最坏结果是 SW 多缓存几个死资源
      console.log(`⚠ ${label} 未能清理（${e2.code || e2.message}），继续构建`);
    }
  }
}

const ROOT = path.resolve(__dirname, '..');
clearDir(path.join(ROOT, 'out'), 'out/');
// .next 被删时 Next 15 会报 "ENOENT: .next/diagnostics/build-diagnostics.json"，
// 所以同样要保证它「要么被清空、要么被挪开」，不能留在原地。
clearDir(path.join(ROOT, '.next'), '.next/');
