/**
 * 同源 API 代理：浏览器请求 /api/*，这个函数转发到后端 Worker。
 *
 * 为什么需要它（2026-10-25 查证后的结论）：
 *  1. Worker 的「Custom Domain」（api.xxx.com）**必须**整个域名是 Cloudflare 上的
 *     活跃 zone（NS 指向 Cloudflare），见 Workers 文档 Routing / Custom Domains。
 *  2. Pages 的「自定义域名」反过来：**子域名可以 DNS 放在别处**，在 DNSPod 加一条
 *     CNAME 指到 xxx.pages.dev 即可，不需要搬 NS（见 Pages 文档 Custom domains）。
 *  3. showai.online 的 NS 还在 DNSPod，www 上有别的站点，整体搬到 Cloudflare 会
 *     波及那个站点；而「只把子域名单独加成一个 zone」需要 Enterprise（Subdomain setup）。
 *
 * 所以：前端放在自定义子域名上，/api/* 由本函数转发到 Worker。
 * 浏览器全程只访问自己的域名 —— 不依赖 workers.dev 在国内的可达性，也顺带免掉 CORS。
 * 代价只有一跳（Pages 与 Worker 同在 Cloudflare 网络内），以及按 Workers 请求计免费额度。
 *
 * 本地联调时用 -—binding API_ORIGIN=http://127.0.0.1:8787 指到 wrangler dev。
 */

interface Env {
  /** 后端 Worker 的地址；线上不配，用下面的默认值 */
  API_ORIGIN?: string;
}

const DEFAULT_API_ORIGIN = 'https://perler-api.perlerapi.workers.dev';

// 这些头属于「这一跳」本身的连接信息，原样带过去会让上游看到错误的来源/协议。
const HOP_BY_HOP = [
  'host',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'content-length',
  'cf-connecting-ip',
  'cf-ray',
  'cf-ipcountry',
  'cf-visitor',
  'cf-worker',
  'x-forwarded-proto',
  'x-real-ip',
];

export const onRequest = async (context: {
  request: Request;
  env: Env;
}): Promise<Response> => {
  const req = context.request;
  const url = new URL(req.url);
  const base = (context.env.API_ORIGIN || DEFAULT_API_ORIGIN).replace(/\/+$/, '');

  const headers = new Headers(req.headers);
  // 原始用户 IP 必须在这里取：下面 HOP_BY_HOP 会把 cf-connecting-ip 删掉，
  // 而这一层（Pages Functions）看到的 cf-connecting-ip 才是真实用户 IP。
  // Worker 拿到的那一跳的 IP 已经是 Cloudflare 内部地址，拿来限流会误伤所有人。
  const clientIp = req.headers.get('cf-connecting-ip') || '';
  // 原始访问域名同样只在这一层看得到。Worker 那边看到的 host 是 worker 自己的域名，
  // 想判断「这个请求是不是本站发出的」只能靠转发这一条。
  // 不带过去的话，Worker 只能靠 ALLOWED_ORIGINS 白名单猜，
  // 而白名单漏配一个域名就会把全部真实用户误伤（2026-10-31 就漏了自定义域名）。
  const originHost = req.headers.get('host') || '';
  for (const name of HOP_BY_HOP) headers.delete(name);
  // 先删再接，避免客户端自己伪造 x-client-ip / x-origin-host 绕过校验
  headers.delete('x-client-ip');
  if (clientIp) headers.set('x-client-ip', clientIp);
  headers.delete('x-origin-host');
  if (originHost) headers.set('x-origin-host', originHost);

  const init: RequestInit = { method: req.method, headers, redirect: 'manual' };
  // GET/HEAD 不能带 body，其余方法原样透传（Request.body 是流，不占额外内存）
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = req.body;
  }

  try {
    const upstream = await fetch(`${base}${url.pathname}${url.search}`, init);
    // 直接返回上游 Response：状态码、Content-Type、Set-Cookie 全部原样，
    // 由 Cloudflare 运行时自己处理压缩/长度，避免二次解码出错。
    return upstream;
  } catch (e) {
    console.error('API 代理失败', req.method, url.pathname, e instanceof Error ? e.message : e);
    return new Response(
      JSON.stringify({
        error: 'upstream_unreachable',
        message: '后端暂时连不上，请稍后再试',
      }),
      {
        status: 502,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      }
    );
  }
};
