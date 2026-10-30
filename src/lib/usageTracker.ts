/**
 * 匿名使用统计（第一方埋点）。
 *
 * 目标：回答「哪个模块用得多、每个模块停留多久、每天多少人用」。
 * 约束：**零预算**，所以不能接第三方（GA 国内不稳、百度统计要备案、Umami 云版要钱），
 * 只能在浏览器里自己算、自己发，落到我们自己的 D1。
 *
 * 三条设计原则：
 *
 *  1. **不影响主流程**。所有函数内部全包 try/catch，上报失败一律静默 ——
 *     拍一张图纸不该因为统计接口挂了而报错。后端挂了、断网、隐私模式拒写 localStorage
 *     都不能让这个模块抛异常。
 *
 *  2. **一次会话 = 一次页面加载，一条记录**。会话 ID 每次加载新生成，不跨刷新复用。
 *     上报的是**累计值不是增量**，后端按 session_id 覆盖写，所以节流上报、补报、
 *     重试都不会把时长叠成双倍。
 *
 *  3. **只算前台可见时间**。切到微信、锁屏、切标签页都要停表，否则「打开放着不管」
 *     会把平均时长拉到几小时，这块数据脏掉就再也救不回来（历史行没法重算）。
 *
 * 隐私：不存 IP、不存 UA、不存账号 ID。visitorId 是本地生成的随机串，与账号无关，
 * 用户清掉站点数据就换一个身份。已在 /privacy 明示。
 */

export type UsageModule = 'optimize' | 'preview' | 'beads' | 'edit' | 'gallery' | 'detail';
export type UsageAction = 'upload' | 'download' | 'share' | 'cloud';

const ENDPOINT = '/api/e';
const VID_KEY = 'perler.usage.vid';
/** 会话状态。同一标签页跨路由（首页 → 画廊 → 详情）要接续，不能各算一次 */
const SESSION_KEY = 'perler.usage.sess';
/** 与 src/lib/api.ts 的 TOKEN_KEY 保持一致；这里只判断「有没有值」，不读内容 */
const TOKEN_KEY = 'perler.auth.token';

/** 节流：最快 30 秒上报一次（一次会话通常只发 1~3 次） */
const FLUSH_MIN_INTERVAL = 30_000;

/**
 * 会话最长寿命 2 小时。
 * 超过就换一个新会话：标签页开一整天，中间去吃饭回来接着用，
 * 那是两次使用而不是一次连续 8 小时的使用，混在一起平均时长就没法看了。
 */
const SESSION_MAX_AGE = 2 * 3600 * 1000;

/** 与后端一致的截断上限，防止客户端时钟错乱把数据写花 */
const MAX_MODULE_MS = 6 * 3600 * 1000;
const MAX_COUNT = 2000;

const MODULES: UsageModule[] = ['optimize', 'preview', 'beads', 'edit', 'gallery', 'detail'];
const ACTIONS: UsageAction[] = ['upload', 'download', 'share', 'cloud'];

/** 22 位随机串（base36），与后端 /^[A-Za-z0-9_-]{8,40}$/ 对齐 */
function randomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('');
}

function emptyModuleMap(): Record<UsageModule, number> {
  return { optimize: 0, preview: 0, beads: 0, edit: 0, gallery: 0, detail: 0 };
}

function emptyActionMap(): Record<UsageAction, number> {
  return { upload: 0, download: 0, share: 0, cloud: 0 };
}

interface TrackerState {
  started: boolean;
  vid: string;
  sid: string;
  startedAt: number;
  ms: Record<UsageModule, number>;
  counts: Record<UsageModule, number>;
  actions: Record<UsageAction, number>;
  activeModule: UsageModule | null;
  /** 当前这段可见计时的起点；0 表示停表中 */
  activeSince: number;
  lastFlushAt: number;
  loggedIn: boolean;
}

const state: TrackerState = {
  started: false,
  vid: '',
  sid: '',
  startedAt: 0,
  ms: emptyModuleMap(),
  counts: emptyModuleMap(),
  actions: emptyActionMap(),
  activeModule: null,
  activeSince: 0,
  lastFlushAt: 0,
  loggedIn: false,
};

function isVisible(): boolean {
  return typeof document !== 'undefined' && document.visibilityState === 'visible';
}

/** 当前是否已登录。每次都实时读，这样「会话中途登录」也能反映到同一条记录里 */
function readLoggedIn(): boolean {
  if (state.loggedIn) return true;
  try {
    return Boolean(localStorage.getItem(TOKEN_KEY));
  } catch {
    return false;
  }
}

/** 把累计状态写进 sessionStorage，供下一次导航（画廊 → 详情）接续 */
function persist(): void {
  try {
    // 还没 start 时不要写：否则一个空的 sid 会覆盖掉上一个页面的有效会话
    if (!state.started || !state.sid) return;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        sid: state.sid,
        t: state.startedAt,
        ms: state.ms,
        c: state.counts,
        a: state.actions,
      })
    );
  } catch {
    /* 隐私模式拒写：退化成「每次导航都是新会话」，数据偏高但不崩 */
  }
}

/**
 * 从 sessionStorage 恢复会话。成功返回 true。
 *
 * 为什么必须做：`/gallery`、`/gallery/detail` 是独立路由，每次跳转都是新的
 * JS 上下文。不接续的话，一个人「首页 → 画廊 → 详情」会被记成 3 个会话，
 * 会话数虚高、平均时长被砍成 1/3 —— 数据看着有其实不可用。
 */
function restore(): boolean {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const p = JSON.parse(raw) as {
      sid?: string;
      t?: number;
      ms?: Partial<Record<UsageModule, number>>;
      c?: Partial<Record<UsageModule, number>>;
      a?: Partial<Record<UsageAction, number>>;
    };
    if (!p.sid || !/^[A-Za-z0-9_-]{8,40}$/.test(p.sid)) return false;
    if (!p.t || Date.now() - p.t > SESSION_MAX_AGE || Date.now() < p.t) return false;

    state.sid = p.sid;
    state.startedAt = p.t;
    for (const m of MODULES) {
      state.ms[m] = Math.min(Number(p.ms?.[m]) || 0, MAX_MODULE_MS);
      state.counts[m] = Math.min(Number(p.c?.[m]) || 0, MAX_COUNT);
    }
    for (const a of ACTIONS) {
      state.actions[a] = Math.min(Number(p.a?.[a]) || 0, MAX_COUNT);
    }
    return true;
  } catch {
    return false;
  }
}

/** 把当前这段可见时间结算进累计值（会停表） */
function settle(): void {
  if (state.activeModule && state.activeSince) {
    const delta = Math.max(0, Date.now() - state.activeSince);
    const key = state.activeModule;
    state.ms[key] = Math.min(state.ms[key] + delta, MAX_MODULE_MS);
  }
  state.activeSince = 0;
  // 结算完立刻落盘：切模块之后用户可能直接关页面，
  // 不存的话这段时长就跟着内存一起没了。
  persist();
}

/** 取一份「含当前这段未结算时间」的快照，但不停表 */
function snapshotMs(): Record<UsageModule, number> {
  const out = { ...state.ms };
  if (state.activeModule && state.activeSince) {
    const delta = Math.max(0, Date.now() - state.activeSince);
    out[state.activeModule] = Math.min(out[state.activeModule] + delta, MAX_MODULE_MS);
  }
  return out;
}

function buildPayload() {
  const ms = snapshotMs();
  return {
    s: state.sid,
    v: state.vid,
    t: state.startedAt,
    u: Date.now(),
    d: { o: ms.optimize, p: ms.preview, b: ms.beads, e: ms.edit, g: ms.gallery, dt: ms.detail },
    c: {
      o: state.counts.optimize,
      p: state.counts.preview,
      b: state.counts.beads,
      e: state.counts.edit,
      g: state.counts.gallery,
      dt: state.counts.detail,
    },
    a: {
      up: state.actions.upload,
      dl: state.actions.download,
      sh: state.actions.share,
      cl: state.actions.cloud,
    },
    li: readLoggedIn() ? 1 : 0,
    dv: typeof window !== 'undefined' && window.innerWidth < 1024 ? 'mobile' : 'desktop',
  };
}

/**
 * 发一次上报。
 *
 * 用 `text/plain` 而不是 `application/json`：后者不是 CORS 简单请求，
 * 会触发 preflight，而 `sendBeacon` **不能做 preflight**，请求会被直接丢弃。
 * 后端读的是原始 body 再自己 JSON.parse，不依赖 Content-Type。
 */
function flush(): void {
  try {
    if (!state.started || !state.sid || !state.vid) return;

    const hasData =
      MODULES.some((m) => state.ms[m] > 0 || state.counts[m] > 0) ||
      ACTIONS.some((a) => state.actions[a] > 0);
    // 打开首页看一眼就走：没有模块切换也没有动作，这种上报纯占额度，跳过。
    // （流量统计交给 Cloudflare Web Analytics，那边不占我们的写入额度。）
    if (!hasData) return;

    const body = JSON.stringify(buildPayload());
    state.lastFlushAt = Date.now();

    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const sent = navigator.sendBeacon(
        ENDPOINT,
        new Blob([body], { type: 'text/plain;charset=UTF-8' })
      );
      if (sent) return;
    }

    // sendBeacon 队列满或被拦时退回 fetch，keepalive 让请求在页面卸载后仍能发完
    void fetch(ENDPOINT, {
      method: 'POST',
      body,
      headers: { 'content-type': 'text/plain;charset=UTF-8' },
      keepalive: true,
      credentials: 'same-origin',
    }).catch(() => {
      /* 统计失败不影响任何东西，静默 */
    });
  } catch {
    /* 同上 */
  }
}

/** 距上次上报够久才发，避免频繁切模块把请求额度打满 */
function maybeFlush(): void {
  if (!state.started) return;
  if (Date.now() - state.lastFlushAt < FLUSH_MIN_INTERVAL) return;
  if (!isVisible()) return;
  flush();
}

/**
 * 开始跟踪。在页面挂载时调用一次，重复调用会被忽略。
 *
 * 这里**不进入任何模块**：落地面（还没上传图片）不属于三个模块里的任何一个，
 * 把它算进「调整」会把时长统计污染成「首屏徘徊时间」。
 * 有作品之后由调用方 usageEnter(模块) 开始计时。
 */
export function startUsageTracking(): void {
  try {
    if (state.started) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    // 先试着接续上一次导航留下的会话（首页 → 画廊 → 详情 应该算同一个会话）。
    // 接不上（首次进入 / 超过 2 小时 / 隐私模式）才新建。
    const resumed = restore();
    if (!resumed) {
      state.sid = randomId();
      state.startedAt = Date.now();
    }
    state.loggedIn = readLoggedIn();

    // visitorId 跨会话复用；localStorage 被禁（隐私模式/无痕）时退回内存值，
    // 代价是每次刷新算一个新访客 —— 数据偏高但不会崩。
    try {
      const saved = localStorage.getItem(VID_KEY);
      if (saved && /^[A-Za-z0-9_-]{8,40}$/.test(saved)) {
        state.vid = saved;
      } else {
        state.vid = randomId();
        localStorage.setItem(VID_KEY, state.vid);
      }
    } catch {
      state.vid = randomId();
    }

    state.started = true;
    state.lastFlushAt = Date.now();
    // 接续成功的话立刻回写一次，把 startedAt 之类的基准固定下来
    persist();

    document.addEventListener('visibilitychange', () => {
      try {
        if (document.visibilityState === 'hidden') {
          settle();
          flush();
        } else if (state.activeModule) {
          state.activeSince = Date.now();
        }
      } catch {
        /* 静默 */
      }
    });

    // iOS Safari 上切走时 visibilitychange 有时不触发，pagehide 补一道。
    // 两个都发也没关系：后端是按 session_id 覆盖，不会重复累加。
    window.addEventListener('pagehide', () => {
      try {
        settle();
        flush();
      } catch {
        /* 静默 */
      }
    });

    // bfcache 恢复（手机返回键）：时间必须重新起表，否则会把中间那段
    // 「页面在后台冻着」的时间也算成停留。
    window.addEventListener('pageshow', (e) => {
      try {
        if (e.persisted && state.activeModule && isVisible()) {
          state.activeSince = Date.now();
        }
      } catch {
        /* 静默 */
      }
    });

    // 长时间停在同一个模块（比如埋头拼豆）时也要定期上报，
    // 否则用户直接杀掉 App 就丢掉整段时长。
    window.setInterval(maybeFlush, FLUSH_MIN_INTERVAL);
  } catch {
    /* 静默 */
  }
}

/** 切换模块：结算上一个模块的停留，开始给新模块计时 */
export function usageEnter(module: UsageModule): void {
  try {
    if (!state.started) return;
    // 编辑上色是拼豆里的子态：从 beads 切到 edit 时，两边都要计
    if (state.activeModule === module) return;

    settle();
    state.activeModule = module;
    state.counts[module] = Math.min(state.counts[module] + 1, MAX_COUNT);
    if (isVisible()) state.activeSince = Date.now();
    maybeFlush();
  } catch {
    /* 静默 */
  }
}

/** 记一次动作（上传/导出/分享/存云端/逛画廊） */
export function usageAction(action: UsageAction): void {
  try {
    if (!state.started) return;
    state.actions[action] = Math.min(state.actions[action] + 1, MAX_COUNT);
    persist();
    maybeFlush();
  } catch {
    /* 静默 */
  }
}

/** 登录状态变化时同步（不记账号，只记有没有登录） */
export function usageSetLoggedIn(loggedIn: boolean): void {
  try {
    if (!state.started) return;
    state.loggedIn = loggedIn;
  } catch {
    /* 静默 */
  }
}

/** 立刻上报一次（调试/验收用；正常流程走节流与自动补报） */
export function usageFlushNow(): void {
  settle();
  flush();
  if (state.activeModule && isVisible()) state.activeSince = Date.now();
}
