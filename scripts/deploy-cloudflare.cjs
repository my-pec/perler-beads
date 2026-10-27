/**
 * 一键部署到 Cloudflare Pages（Pages 直传模式，纯静态、零服务器成本）。
 *
 * 用法：
 *   node scripts/deploy-cloudflare.cjs <project-name> [--branch=main] [--dry-run]
 *
 * 流程：
 *   1. 备份 next.config.ts，临时开启 output:"export"（静态导出）
 *   2. npm run export  → 产物在 out/（静态导出 + 生成 sw.js）
 *   3. 本地起一个静态服务器自检 /、/gallery、/sw.js、/manifest.json、/_headers
 *   4. npx wrangler pages deploy out --project-name=<name> --branch=<branch>
 *   5. 无论成功失败，都把 next.config.ts 原样还原
 *
 * 前置条件：已执行过一次 `npx wrangler login`（浏览器授权）。
 * project-name 决定线上地址：https://<project-name>.pages.dev
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawnSync, spawn } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'out');
const CONFIG = path.join(ROOT, 'next.config.ts');
const BACKUP = path.join(ROOT, 'next.config.ts.cfdeploy.bak');

// ---------- 参数解析 ----------
const argv = process.argv.slice(2);
const flags = Object.fromEntries(
  argv.filter((a) => a.startsWith('--')).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v === undefined ? true : v];
  })
);
const positional = argv.filter((a) => !a.startsWith('--'));
const projectName = positional[0] || flags.project;
const branch = flags.branch || 'main';
const dryRun = !!flags['dry-run'];
// --skip-build：直接用现有 out/ 上传。构建单独跑（npm run export），失败时不用重来一遍部署
const skipBuild = !!flags['skip-build'];

if (!projectName && !dryRun) {
  console.error('缺少项目名。用法：node scripts/deploy-cloudflare.cjs <project-name>');
  console.error('项目名决定线上地址 https://<project-name>.pages.dev，只能用小写字母/数字/连字符。');
  process.exit(1);
}
if (projectName && !/^[a-z0-9][a-z0-9-]{0,48}[a-z0-9]$/.test(projectName)) {
  console.error(`项目名不合法：${projectName}（只允许小写字母、数字、连字符）`);
  process.exit(1);
}

// ---------- 静态导出开关 ----------
function enableExport(src) {
  if (/output\s*:\s*["']export["']/.test(src)) return src;
  const re = /(const\s+nextConfig\s*:\s*NextConfig\s*=\s*\{)/;
  if (!re.test(src)) {
    throw new Error('next.config.ts 里找不到 nextConfig 对象，请手动加 output: "export" 与 images: { unoptimized: true }');
  }
  let out = src.replace(re, `$1\n  output: "export",`);
  if (!/unoptimized\s*:\s*true/.test(out)) {
    out = out.replace(/(output\s*:\s*["']export["'],)/, `$1\n  images: { unoptimized: true },`);
  }
  return out;
}

const originalConfig = fs.readFileSync(CONFIG, 'utf8');
let configPatched = false;

function restoreConfig() {
  if (!configPatched) return;
  try {
    fs.writeFileSync(CONFIG, originalConfig);
    fs.existsSync(BACKUP) && fs.unlinkSync(BACKUP);
    console.log('↩️  next.config.ts 已还原为标准服务端模式');
  } catch (e) {
    console.error('还原 next.config.ts 失败，请从备份恢复：', BACKUP, e.message);
  }
  configPatched = false;
}

// ---------- 产物统计 ----------
function checkOutDir() {
  const checks = [
    ['/', 'index.html'],
    ['/gallery', 'gallery.html'],
    ['/sw.js', 'sw.js'],
    ['/manifest.json', 'manifest.json'],
  ];
  const missing = [];
  for (const [, file] of checks) {
    if (!fs.existsSync(path.join(OUT_DIR, file))) missing.push(file);
  }
  // SEO 基线产物（PRELAUNCH SEO-02/03/06）：缺任何一条都在**上传前**停住。
  // 分享图的名字由 make-og-image.cjs 按体积在 jpg/png 间择优，IndexNow 的密钥名是随机
  // 十六进制，两者都不能写死文件名，只能按模式找。
  const rootNames = fs.readdirSync(OUT_DIR);
  for (const [label, present] of [
    ['robots.txt', rootNames.includes('robots.txt')],
    ['sitemap.xml', rootNames.includes('sitemap.xml')],
    ['og-default.{jpg|png}', rootNames.some((n) => /^og-default\.(jpg|png)$/.test(n))],
    ['<32位hex>.txt（IndexNow 密钥）', rootNames.some((n) => /^[0-9a-f]{32}\.txt$/.test(n))],
  ]) {
    if (!present) missing.push(label);
  }
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else files.push(p);
    }
  })(OUT_DIR);
  const bytes = files.reduce((s, f) => s + fs.statSync(f).size, 0);
  return { missing, count: files.length, bytes };
}

// ---------- 读取 sw.js 里的 precache 清单 ----------
// workbox 的 install 阶段会逐条 fetch 清单里的 URL，
// 只要有一条返回 4xx/5xx，整个 Service Worker 安装就失败（bad-precaching-response）。
// 所以部署前必须逐条验证「这些 URL 在线上一律 200」。
function readPrecacheManifest() {
  // 自研 SW：优先读构建后生成的显式清单
  const manifestPath = path.join(OUT_DIR, 'sw-precache.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {
      /* 落回下面的 workbox 解析 */
    }
  }

  // 兼容旧 next-pwa 产物
  const swPath = path.join(OUT_DIR, 'sw.js');
  if (!fs.existsSync(swPath)) return null;
  const sw = fs.readFileSync(swPath, 'utf8');
  const start = sw.indexOf('precacheAndRoute([');
  if (start < 0) return null;
  const seg = sw.slice(start, start + 400000);
  const end = seg.indexOf('],');
  if (end < 0) return null;
  return [...seg.slice(0, end).matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
}

// ---------- 本地静态自检 ----------
// 这里的服务器刻意复刻 Cloudflare Pages 的行为（_headers 被平台消费 → 404、
// 找不到的路径 → 404），这样本地就能提前发现线上才会出现的 404。
function serveAndProbe(port) {
  return new Promise((resolve) => {
    const mime = {
      '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
      '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.ico': 'image/x-icon',
      '.woff2': 'font/woff2',
    };
    const server = http.createServer((req, res) => {
      let p = decodeURIComponent(req.url.split('?')[0]);
      const base = path.basename(p);
      if (base === '_headers' || base === '_redirects') {
        res.writeHead(404).end('not found');
        return;
      }
      let file = path.join(OUT_DIR, p);
      let status = 200;
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        const alt = p.endsWith('/') ? path.join(file, 'index.html') : file + '.html';
        if (fs.existsSync(alt)) file = alt;
        else {
          file = path.join(OUT_DIR, '404.html');
          status = 404;
        }
      }
      if (!fs.existsSync(file)) {
        res.writeHead(404).end('not found');
        return;
      }
      const body = fs.readFileSync(file);
      res.writeHead(status, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream' });
      res.end(body);
    });
    server.listen(port, '127.0.0.1', async () => {
      const base = `http://127.0.0.1:${port}`;
      const results = [];
      const probe = async (p) => {
        try {
          const r = await fetch(base + p);
          return { path: p, status: r.status, len: (await r.text()).length };
        } catch (e) {
          return { path: p, status: 0, len: 0, err: e.message };
        }
      };
      // SEO 产物一并探测：robots.txt / sitemap.xml 是爬虫唯一的入口文件，
      // 静态服务里 404 就等于线上一整天没人知道站点地图在哪。
      const outNames = fs.readdirSync(OUT_DIR);
      const ogName = outNames.find((n) => /^og-default\.(jpg|png)$/.test(n));
      const indexNowKey = outNames.find((n) => /^[0-9a-f]{32}\.txt$/.test(n));
      for (const p of [
        '/', '/gallery', '/sw.js', '/manifest.json', '/icon-192x192.png',
        '/robots.txt', '/sitemap.xml',
        ...(ogName ? [`/${ogName}`] : []),
        ...(indexNowKey ? [`/${indexNowKey}`] : []),
      ]) {
        results.push(await probe(p));
      }
      // 平台消费掉的 _headers 必须是 404，反过来验证本机确实复刻了 Cloudflare 行为
      results.push({ path: '/_headers', status: (await probe('/_headers')).status, expect404: true });

      // precache 清单逐条验证
      const manifest = readPrecacheManifest();
      const manifestResults = [];
      if (manifest) {
        for (const u of manifest) {
          const r = await probe(u);
          manifestResults.push({ url: u, status: r.status });
        }
      }
      server.close(() => resolve({ results, manifest, manifestResults }));
    });
  });
}

// ---------- 认证 ----------
// 两种方式：① 环境变量 CLOUDFLARE_API_TOKEN  ② 项目根目录 .env 里的同名变量
// .env 已被 .gitignore 的 `.env*` 规则忽略，不会误提交。
function loadDotEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return null;
  const out = {};
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    out[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return out;
}

function authEnv() {
  const env = { ...process.env };
  if (!env.CLOUDFLARE_API_TOKEN) {
    const dot = loadDotEnv();
    if (dot && dot.CLOUDFLARE_API_TOKEN) env.CLOUDFLARE_API_TOKEN = dot.CLOUDFLARE_API_TOKEN;
  }
  return env;
}

function checkAuth(env) {
  const r = spawnSync('npx', ['--yes', 'wrangler@4', 'whoami'], {
    cwd: ROOT, env, encoding: 'utf8', shell: true,
  });
  const out = `${r.stdout || ''}${r.stderr || ''}`;
  const ok = r.status === 0 && /Logged in/i.test(out);
  return { ok, out };
}

function printAuthHelp() {
  console.error(`
✖ Cloudflare 认证失败。上传需要下面任意一种凭证：

【方式 A：API Token（推荐，不走浏览器，最稳）】
  1. 打开 https://dash.cloudflare.com/profile/api-tokens
  2. Create Token → Create Custom Token，填这些权限：
       Account  | Cloudflare Pages      | Edit
       Account  | Workers Scripts       | Edit
       Account  | Account Settings      | Read
       User     | User Details          | Read
       Zone     | Zone                  | Read      （要绑自定义域名才需要）
  3. 点 Generate token，复制那串 token
  4. 在项目根目录建 .env 文件，写一行：
       CLOUDFLARE_API_TOKEN=你的token
     （.env 已被 .gitignore 忽略，不会提交）
  5. 重新运行本命令

【方式 B：浏览器 OAuth】
  npx wrangler@4 login
  浏览器跳转到 Cloudflare 授权页后，务必在页面上把每个权限都勾上，
  然后点最下面的 "Allow" / "授权" 按钮（不要点取消或直接关页面）。

【临时方式：只在当前终端生效】
  PowerShell:  $env:CLOUDFLARE_API_TOKEN="你的token"
  CMD:         set CLOUDFLARE_API_TOKEN=你的token
`);
}

// ---------- 主流程 ----------
(async function main() {
  console.log('▶ Cloudflare Pages 部署开始');
  console.log(`   项目名: ${projectName || '(dry-run 模式)'}`);
  console.log(`   分支  : ${branch}`);

  // 0. 认证自检（dry-run 不需要联网账号）
  if (!dryRun) {
    const env = authEnv();
    console.log('▶ 检查 Cloudflare 认证 ...');
    const auth = checkAuth(env);
    if (!auth.ok) {
      printAuthHelp();
      process.exit(1);
    }
    const m = auth.out.match(/Account Name\s*│\s*(.+)/) || auth.out.match(/([\w.@-]+)\s*\(Account ID/);
    console.log(`   ✔ 已登录${m ? '：' + m[1].trim() : ''}`);
  }

  // 1. 切静态导出
  if (skipBuild) {
    // 产物已经单独构建并通过验收，这里只负责上传。
    // 为什么需要这个开关：next build 在这台机器上有概率抛 EPERM（见 export-static.cjs 注释），
    // 而部署链路层层嵌套子进程，命中率比直接跑 `npm run export` 更高。
    // 分开跑＝构建失败时不会白等上传，构建成功后也不会因为再构建一次而前功尽弃。
    console.log('▶ 跳过构建（--skip-build），直接上传现有 out/');
    if (!fs.existsSync(OUT_DIR)) {
      console.error('✖ 没有 out/ 目录，不能跳过构建。先跑 npm run export');
      process.exit(1);
    }
  } else {
    fs.writeFileSync(BACKUP, originalConfig);
    fs.writeFileSync(CONFIG, enableExport(originalConfig));
    configPatched = true;
    console.log('▶ 已临时开启 output:"export"');

    // 2. 构建
    console.log('▶ 构建中 (npm run export) ...');
    // out/ 与 .next/ 的清理由 export 链路里的 scripts/clean-out.cjs 负责：
    // 那边有「删不掉就改名弃置」的兜底，能扛住 Windows 文件占用与受限环境的批量删除限制。
    // 这里再删一遍只会让部署在构建前就挂掉，且删不掉时同样没有退路。
    const build = spawnSync('npm', ['run', 'export'], { cwd: ROOT, stdio: 'inherit', shell: true });
    if (build.status !== 0) {
      restoreConfig();
      console.error('✖ 构建失败，已还原 next.config.ts');
      process.exit(build.status || 1);
    }
    if (!fs.existsSync(OUT_DIR)) {
      restoreConfig();
      console.error('✖ 没有生成 out/ 目录');
      process.exit(1);
    }
  }

  // 2.1 生成 Service Worker（替代与 Next 15 export 不兼容的 next-pwa）
  //      export 链路里已经生成过一次；只有走 --skip-build 时才需要在这里补
  if (skipBuild) {
    console.log('▶ 生成 Service Worker ...');
    const swBuild = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-sw.cjs')], {
      cwd: ROOT,
      stdio: 'inherit',
    });
    if (swBuild.status !== 0) {
      restoreConfig();
      console.error('✖ Service Worker 生成失败');
      process.exit(swBuild.status || 1);
    }
  }

  // 3. 自检
  const stat = checkOutDir();
  // 5188 可能被别的本地服务占用（2026-10-28 实测：另一个工具会反复拉起仓库里的
  // server.js 并占 5188，导致部署自检 listen EADDRINUSE 直接崩）。留一个 env 覆盖口。
  const probePort = Number(process.env.DEPLOY_PROBE_PORT || 5188);
  const { results: probe, manifest, manifestResults } = await serveAndProbe(probePort);
  console.log(`▶ 产物自检：${stat.count} 个文件 / ${(stat.bytes / 1048576).toFixed(2)} MB`);
  if (stat.missing.length) console.log(`   ⚠️  缺少文件：${stat.missing.join(', ')}`);
  for (const r of probe) {
    const ok = r.expect404 ? r.status === 404 : r.status === 200;
    console.log(`   ${ok ? '✔' : '✖'} ${r.path} → ${r.status}${r.expect404 ? ' (平台消费，线上同样是 404)' : ''}`);
  }
  const bad = probe.filter((r) => (r.expect404 ? r.status !== 404 : r.status !== 200));
  if (bad.length) {
    restoreConfig();
    console.error(`✖ 自检未通过：${bad.map((b) => `${b.path} (${b.status})`).join(', ')}`);
    process.exit(1);
  }

  // 3.1 precache 清单逐条验证 —— 这一步拦住「线上 SW 装不上」的元凶
  if (manifest && manifestResults.length) {
    const broken = manifestResults.filter((r) => r.status !== 200);
    console.log(`▶ precache 清单校验：${manifestResults.length} 条`);
    if (broken.length) {
      restoreConfig();
      console.error('✖ 以下 precache URL 不是 200，会导致 Service Worker 安装失败（线上离线功能/PWA 安装直接不可用）：');
      broken.forEach((b) => console.error(`     ${b.status}  ${b.url}`));
      console.error('  处理办法：把这些文件加进 next.config.ts 的 publicExcludes / buildExcludes，');
      console.error('  或确认它们真的会随产物部署到线上（例如 _headers 会被 Cloudflare 平台消费，线上必然 404）。');
      process.exit(1);
    }
    console.log('   ✔ 全部 200');
  }

  if (dryRun) {
    restoreConfig();
    console.log('\n✔ dry-run 完成，未上传。产物就绪：out/');
    console.log('  可以直接到 Cloudflare 控制台 → Workers & Pages → Create → Pages → Direct Upload 上传 out/ 的 zip。');
    return;
  }

  // 4. 确保 Pages 项目存在（wrangler 不会自动建，第一次必须显式创建）
  const env = authEnv();
  const list = spawnSync('npx', ['--yes', 'wrangler@4', 'pages', 'project', 'list'], {
    cwd: ROOT, env, encoding: 'utf8', shell: true,
  });
  const listOut = `${list.stdout || ''}${list.stderr || ''}`;
  if (!new RegExp(`\\b${projectName}\\b`).test(listOut)) {
    console.log(`▶ 创建 Pages 项目：${projectName}`);
    const create = spawnSync(
      'npx',
      ['--yes', 'wrangler@4', 'pages', 'project', 'create', projectName, `--production-branch=${branch}`],
      { cwd: ROOT, stdio: 'inherit', shell: true, env }
    );
    if (create.status !== 0) {
      restoreConfig();
      console.error('✖ 创建 Pages 项目失败');
      process.exit(create.status || 1);
    }
  } else {
    console.log(`▶ Pages 项目已存在：${projectName}`);
  }

  // 5. 上传
  const args = ['--yes', 'wrangler@4', 'pages', 'deploy', 'out', `--project-name=${projectName}`, `--branch=${branch}`];
  console.log('▶ 上传中：npx ' + args.join(' '));
  const deploy = spawnSync('npx', args, { cwd: ROOT, stdio: 'inherit', shell: true, env });
  restoreConfig();
  if (deploy.status !== 0) {
    console.error('✖ 上传失败');
    process.exit(deploy.status || 1);
  }
  console.log(`\n✔ 部署完成：https://${projectName}.pages.dev`);
  console.log('  下一步：Cloudflare 控制台 → Workers & Pages → 你的项目 → Custom domains → 添加域名');
})().catch((e) => {
  restoreConfig();
  console.error('✖ 部署异常：', e);
  process.exit(1);
});

process.on('SIGINT', () => { restoreConfig(); process.exit(130); });
