/**
 * 网络小工具：绕过本机代理对 workers.dev 的间歇性 TLS 故障。
 *
 * 现象：DNS 把 *.workers.dev 解析到 198.18.x.x（Clash 系代理的 fake-ip 池），
 * 但规则集里没给 workers.dev 配代理 → 连接直接断在 TLS 握手（ECONNRESET）。
 * 而 pages.dev 有规则，所以站点正常、API 时好时坏。
 *
 * 做法：先直连试一次；失败就用 Cloudflare DoH 查真实 IP，再把 dns.lookup 钉到那个 IP。
 * SNI / Host 头仍然是原域名，证书校验正常，只是不走代理。
 */
import dns from 'node:dns';

export async function ensureReachable(baseUrl) {
  const host = new URL(baseUrl).hostname;
  const probe = async () => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 8000);
    try {
      const res = await fetch(`${baseUrl}/api/health`, { signal: ctl.signal });
      return res.status < 500;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    if (await probe()) return { pinned: false, host, reason: '直连可用' };
  } catch {
    /* 下面钉 IP 重试 */
  }

  const ip = await resolveViaDoh(host);
  if (!ip) throw new Error(`DoH 也没解析出 ${host} 的地址，检查网络`);

  const origLookup = dns.lookup;
  dns.lookup = function (hostname, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    if (hostname === host) return origLookup(ip, options, callback);
    return origLookup(hostname, options, callback);
  };
  if (dns.promises && dns.promises.lookup) {
    const origP = dns.promises.lookup;
    dns.promises.lookup = function (hostname, options) {
      if (hostname === host) return origP(ip, options);
      return origP(hostname, options);
    };
  }

  if (!(await probe())) throw new Error(`钉到 ${ip} 后仍然连不上 ${host}`);
  return { pinned: true, host, ip, reason: '已钉到真实 IP' };
}

async function resolveViaDoh(name) {
  const q = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=A`;
  const res = await fetch(q, { headers: { accept: 'application/dns-json' } });
  const json = await res.json();
  const a = (json.Answer || []).find((r) => r.type === 1 && /^\d+\.\d+\.\d+\.\d+$/.test(r.data));
  return a ? a.data : null;
}
