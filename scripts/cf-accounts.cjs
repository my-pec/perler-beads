/**
 * 列出当前 API Token 能访问的 Cloudflare 账号（名字 + Account ID）。
 * 用途：确认「我现在到底用的是哪个账号」，建 API Token 时核对。
 *
 * 用法：
 *   node scripts/cf-accounts.cjs
 *
 * 凭证来源（按优先级）：
 *   1. 环境变量 CLOUDFLARE_API_TOKEN
 *   2. 项目根目录 .env 里的 CLOUDFLARE_API_TOKEN
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

function readToken() {
  if (process.env.CLOUDFLARE_API_TOKEN) return process.env.CLOUDFLARE_API_TOKEN;
  const envPath = path.join(ROOT, '.env');
  if (fs.existsSync(envPath)) {
    const m = fs.readFileSync(envPath, 'utf8').match(/^\s*CLOUDFLARE_API_TOKEN\s*=\s*(.+?)\s*$/m);
    if (m) return m[1].replace(/^["']|["']$/g, '');
  }
  return null;
}

(async () => {
  const token = readToken();
  if (!token) {
    console.error('没有找到 CLOUDFLARE_API_TOKEN。');
    console.error('请在项目根目录 .env 里写一行：CLOUDFLARE_API_TOKEN=你的token');
    console.error('或先执行 npx wrangler@4 login（浏览器授权）。');
    process.exit(1);
  }

  const res = await fetch('https://api.cloudflare.com/client/v4/accounts', {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.json();

  if (!body.success) {
    console.error('✖ 请求失败：', JSON.stringify(body.errors, null, 2));
    process.exit(1);
  }

  console.log(`\n这个 Token 能访问 ${body.result.length} 个账号：\n`);
  for (const acc of body.result) {
    console.log(`  账号名   : ${acc.name}`);
    console.log(`  Account ID: ${acc.id}`);
    console.log(`  类型     : ${acc.type}`);
    console.log(`  创建于   : ${acc.created_on}`);
    console.log('');
  }
  console.log('→ 建 API Token 时，请在这个账号下创建，并在创建页面确认 Account 资源选对了账号。');
})().catch((e) => {
  console.error('✖ 网络或解析错误：', e.message);
  process.exit(1);
});
