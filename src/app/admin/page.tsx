'use client';

/**
 * 管理后台：站点概览 + 社区作品治理。
 *
 * 能力：查看统计、搜索作品、公开/下架、隐藏/取消隐藏、删除、查看注册用户。
 * 没有 token 或 token 失效时一律回 /admin/login。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { brand } from '../../config/brand';
import {
  adminDeleteFeedback,
  adminDeleteProject,
  adminListFeedback,
  adminListProjects,
  adminListUsers,
  adminSession,
  adminSetHidden,
  adminSetVisibility,
  adminStats,
  adminUsage,
  adminUpdateFeedback,
  clearAdminToken,
  fetchAdminFeedbackImage,
  getAdminToken,
  type AdminFeedback,
  type AdminProject,
  type AdminStats,
  type AdminUsage,
  type FeedbackStatus,
} from '../../lib/api';

interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: number;
  projectCount: number;
}

function formatTime(ts: number | null): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString('zh-CN', { hour12: false });
}

/** 分钟 → 人类可读。统计页里全是分钟数，直接显示「186 分」没人算得出几小时 */
function fmtDuration(minutes: number): string {
  if (!minutes) return '0';
  if (minutes < 1) return '<1 分';
  if (minutes < 60) return `${Math.round(minutes)} 分`;
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return m > 0 ? `${h} 时 ${m} 分` : `${h} 时`;
}

function fmtSeconds(seconds: number): string {
  if (seconds < 1) return '0 秒';
  if (seconds < 60) return `${Math.round(seconds)} 秒`;
  return fmtDuration(Math.round(seconds / 60));
}

const FEEDBACK_CATEGORY_LABEL: Record<string, string> = {
  bug: '遇到问题',
  feature: '功能建议',
  data: '图纸/色号',
  other: '其他',
};

const FEEDBACK_STATUS_LABEL: Record<string, string> = {
  new: '待处理',
  read: '已查看',
  replied: '已回复',
  closed: '已关闭',
};

const FEEDBACK_STATUS_STYLE: Record<string, string> = {
  new: 'bg-pink-100 text-pink-700 dark:bg-pink-950/50 dark:text-pink-300',
  read: 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300',
  replied: 'bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-300',
  closed: 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400',
};

/**
 * 作品行的三个治理按钮。表格（桌面）与卡片（手机）共用，避免两套逻辑漂移——
 * 之前只在最右列、24px 高、要横滚 360px 才够得到。
 */
function ProjectActions({
  project,
  busy,
  runAction,
  stretch,
}: {
  project: AdminProject;
  busy: boolean;
  runAction: (id: string, action: () => Promise<unknown>, confirmText?: string) => Promise<void>;
  /** 卡片里用：三个按钮等分通栏；表格里用：按内容宽度 */
  stretch?: boolean;
}) {
  return (
    <div className={stretch ? 'flex gap-1.5' : 'flex flex-wrap gap-1.5'}>
      <button
        disabled={busy}
        onClick={() => runAction(project.id, () => adminSetVisibility(project.id, !project.isPublic))}
        className={`rounded-lg border border-gray-200 hover:border-pink-300 hover:text-pink-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 ${
          stretch ? 'min-h-[44px] flex-1 text-xs' : 'px-2 py-1'
        }`}
      >
        {project.isPublic ? '下架' : '公开'}
      </button>
      <button
        disabled={busy}
        onClick={() => runAction(project.id, () => adminSetHidden(project.id, !project.isHidden))}
        className={`rounded-lg border border-gray-200 hover:border-amber-300 hover:text-amber-600 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 ${
          stretch ? 'min-h-[44px] flex-1 text-xs' : 'px-2 py-1'
        }`}
      >
        {project.isHidden ? '取消隐藏' : '隐藏'}
      </button>
      <button
        disabled={busy}
        onClick={() =>
          runAction(
            project.id,
            () => adminDeleteProject(project.id),
            `确定要删除「${project.name}」吗？此操作不可撤销。`
          )
        }
        className={`rounded-lg border border-gray-200 text-red-600 hover:border-red-300 disabled:opacity-50 dark:border-gray-700 dark:text-red-400 ${
          stretch ? 'min-h-[44px] flex-1 text-xs' : 'px-2 py-1'
        }`}
      >
        删除
      </button>
    </div>
  );
}

/** 状态徽标（公开/私密 + 已隐藏），表格与卡片共用 */
function StatusBadges({ project }: { project: AdminProject }) {
  return (
    <>
      <span className="mr-1 rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">
        {project.isPublic ? '公开' : '私密'}
      </span>
      {project.isHidden && (
        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] text-red-600 dark:bg-red-950 dark:text-red-400">
          已隐藏
        </span>
      )}
    </>
  );
}

/**
 * 一条反馈的卡片。
 *
 * 单独拆出来是因为它有自己的「回复草稿」状态：列表里可能有几十条，
 * 状态全放父组件会互相干扰。
 *
 * 回复方式：把回复内容存进 D1，同时给一个 mailto 链接直接打开邮件客户端
 * —— 现在没配邮件服务，这样零成本就能把回复发出去；等配了邮件服务
 * 再把「发信」挪到后端就能自动发。
 */
function FeedbackCard({
  item,
  onUpdated,
  onDeleted,
}: {
  item: AdminFeedback;
  onUpdated: (next: AdminFeedback) => void;
  onDeleted: (id: string) => void;
}) {
  const [reply, setReply] = useState(item.reply || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // 截图按需加载：列表只带元数据（几百字节），点「查看截图」才拉二进制。
  // 一页 50 条反馈，如果每条都自动加载截图，就是几十 MB 的流量。
  const [imageUrls, setImageUrls] = useState<Array<{ id: string; url: string }> | null>(null);
  const [imageLoading, setImageLoading] = useState(false);

  // 卸载 / 换一批图时释放 object URL，否则每看一次图漏一份内存
  useEffect(() => {
    return () => {
      imageUrls?.forEach((x) => URL.revokeObjectURL(x.url));
    };
  }, [imageUrls]);

  const loadImages = async () => {
    if (imageUrls || imageLoading || item.images.length === 0) return;
    setImageLoading(true);
    setErr(null);
    try {
      const loaded: Array<{ id: string; url: string }> = [];
      for (const img of item.images) {
        loaded.push({ id: img.id, url: await fetchAdminFeedbackImage(item.id, img.id) });
      }
      setImageUrls(loaded);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '截图加载失败');
    } finally {
      setImageLoading(false);
    }
  };

  const patch = async (body: { status?: FeedbackStatus; reply?: string }) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await adminUpdateFeedback(item.id, body);
      if (res.feedback) onUpdated(res.feedback);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '保存失败');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('删除这条反馈？删除后不可恢复。')) return;
    setBusy(true);
    setErr(null);
    try {
      await adminDeleteFeedback(item.id);
      onDeleted(item.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '删除失败');
      setBusy(false);
    }
  };

  // mailto 预填回复内容，管理员点一下就能用系统邮件客户端发出去。
  // 品牌名走 brand，不写死——写死的话下次改名，用户收到的回复信里还是旧名字。
  const mailto = item.email
    ? `mailto:${item.email}?subject=${encodeURIComponent(
        `回复你在${brand.name}的反馈`
      )}&body=${encodeURIComponent(
        `你好，\n\n关于你反馈的「${FEEDBACK_CATEGORY_LABEL[item.category] || '其他'}」：\n\n${
          reply || '（在这里写回复内容）'
        }\n\n—— ${brand.name} · ${brand.product}\nhttps://pindou.showai.online`
      )}`
    : null;

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3.5 dark:border-gray-800 dark:bg-gray-900">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
            FEEDBACK_STATUS_STYLE[item.status] || FEEDBACK_STATUS_STYLE.new
          }`}
        >
          {FEEDBACK_STATUS_LABEL[item.status] || item.status}
        </span>
        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600 dark:bg-gray-800 dark:text-gray-300">
          {FEEDBACK_CATEGORY_LABEL[item.category] || item.category}
        </span>
        <span className="text-[11px] text-gray-400">
          {item.fromRegistered ? '登录用户' : '游客'}
        </span>
        <span className="text-[11px] text-gray-400">{formatTime(item.createdAt)}</span>
        <span className="ml-auto flex items-center gap-2">
          {['new', 'read', 'replied', 'closed'].map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy || item.status === s}
              onClick={() => patch({ status: s as FeedbackStatus })}
              className={`rounded-md px-1.5 py-0.5 text-[11px] transition ${
                item.status === s
                  ? 'text-gray-300 dark:text-gray-600'
                  : 'text-blue-600 hover:underline dark:text-blue-400'
              }`}
            >
              {FEEDBACK_STATUS_LABEL[s]}
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            onClick={remove}
            className="rounded-md px-1.5 py-0.5 text-[11px] text-red-600 hover:underline disabled:opacity-50 dark:text-red-400"
          >
            删除
          </button>
        </span>
      </div>

      <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-800 dark:text-gray-100">
        {item.content}
      </p>

      {item.images.length > 0 && (
        <div className="mt-2">
          {!imageUrls ? (
            <button
              type="button"
              onClick={() => void loadImages()}
              disabled={imageLoading}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 text-[11px] text-gray-600 transition hover:border-pink-300 hover:text-pink-600 disabled:opacity-60 dark:border-gray-700 dark:text-gray-300"
            >
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M3 5h18v14H3zM3 15l5-5 4 4 3-3 6 6" />
              </svg>
              {imageLoading ? '加载截图中…' : `查看截图（${item.images.length}）`}
            </button>
          ) : (
            <div className="flex flex-wrap gap-2">
              {imageUrls.map((img, i) => (
                <a
                  key={img.id}
                  href={img.url}
                  target="_blank"
                  rel="noreferrer"
                  title="点开看原图"
                  className="block overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700"
                >
                  {/* 对象 URL 无法走 next/image 优化，这里就是要原样显示 */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.url} alt={`截图 ${i + 1}`} className="h-20 w-20 object-cover" />
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
        <span>联系方式：{item.email || '（未留）'}</span>
        {item.pageUrl && (
          <span className="max-w-full truncate">来源：{item.pageUrl.replace(/^https?:\/\//, '')}</span>
        )}
        {item.repliedAt && <span>已回复于 {formatTime(item.repliedAt)}</span>}
      </div>

      <div className="mt-2.5">
        <textarea
          value={reply}
          onChange={(e) => setReply(e.target.value)}
          rows={2}
          placeholder="写回复（保存后可用下面的邮件按钮直接发出）"
          className="w-full resize-none rounded-lg border border-gray-200 px-2.5 py-2 text-xs leading-relaxed outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => patch({ reply })}
            className="inline-flex min-h-[34px] items-center rounded-lg bg-gray-900 px-3 text-xs font-medium text-white disabled:opacity-50 dark:bg-gray-100 dark:text-gray-900"
          >
            {busy ? '保存中…' : '保存回复'}
          </button>
          {mailto && (
            <a
              href={mailto}
              className="inline-flex min-h-[34px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-200"
            >
              用邮件回复
            </a>
          )}
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(reply);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              } catch {
                setErr('复制失败，请手动选中复制');
              }
            }}
            className="inline-flex min-h-[34px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-700 dark:border-gray-700 dark:text-gray-200"
          >
            {copied ? '已复制' : '复制回复'}
          </button>
          {!item.email && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400">
              用户没留邮箱，只能在这里记录回复
            </span>
          )}
        </div>
      </div>

      {err && (
        <p className="mt-2 rounded-lg bg-red-50 px-2 py-1.5 text-[11px] text-red-600 dark:bg-red-950/40 dark:text-red-400">
          {err}
        </p>
      )}
    </div>
  );
}

export default function AdminPage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [usage, setUsage] = useState<AdminUsage | null>(null);
  const [usageDays, setUsageDays] = useState(30);
  const [projects, setProjects] = useState<AdminProject[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [feedbacks, setFeedbacks] = useState<AdminFeedback[]>([]);
  const [feedbackCounts, setFeedbackCounts] = useState<Record<string, number>>({});
  const [feedbackFilter, setFeedbackFilter] = useState<'' | FeedbackStatus>('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const toLogin = useCallback(() => {
    clearAdminToken();
    router.replace('/admin/login');
  }, [router]);

  /** 只刷新反馈列表（切换筛选时用，不必重拉整页数据） */
  const loadFeedback = useCallback(async (status: '' | FeedbackStatus) => {
    setFeedbackFilter(status);
    try {
      const f = await adminListFeedback(status, 100, 0);
      setFeedbacks(f.feedback);
      setFeedbackCounts(f.counts);
    } catch (e) {
      setError(e instanceof Error ? e.message : '反馈加载失败');
    }
  }, []);

  /** 使用统计单独拉：它挂了不该把整个后台打成错误页（统计是最不关键的那块） */
  const loadUsage = useCallback(async (days: number) => {
    setUsageDays(days);
    try {
      setUsage(await adminUsage(days));
    } catch (e) {
      console.warn('使用统计加载失败', e);
    }
  }, []);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const [s, p, u, f] = await Promise.all([
        adminStats(),
        adminListProjects(q, 100, 0),
        adminListUsers(100),
        adminListFeedback('', 100, 0),
      ]);
      setStats(s.stats);
      setProjects(p.items);
      setUsers(u.items);
      setFeedbacks(f.feedback);
      setFeedbackCounts(f.counts);
      setFeedbackFilter('');
      // 不 await：统计是附加信息，让它慢慢拉，别拖慢作品/用户列表的呈现
      void loadUsage(30);
    } catch (e) {
      const status = e instanceof Error && 'status' in e ? (e as { status: number }).status : 0;
      if (status === 401) {
        toLogin();
        return;
      }
      setError(e instanceof Error ? e.message : '数据加载失败');
    } finally {
      setLoading(false);
    }
  }, [toLogin, loadUsage]);

  useEffect(() => {
    if (!getAdminToken()) {
      toLogin();
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        await adminSession();
        if (cancelled) return;
        setReady(true);
        await load('');
      } catch {
        if (!cancelled) toLogin();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runAction = async (id: string, action: () => Promise<unknown>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(id);
    setError(null);
    try {
      await action();
      await load(query);
    } catch (e) {
      const status = e instanceof Error && 'status' in e ? (e as { status: number }).status : 0;
      if (status === 401) {
        toLogin();
        return;
      }
      setError(e instanceof Error ? e.message : '操作失败');
    } finally {
      setBusyId(null);
    }
  };

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    void load(query.trim());
  };

  if (!ready) {
    return <main className="flex min-h-dvh items-center justify-center text-sm text-gray-500">正在校验管理会话…</main>;
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center gap-3 border-b border-gray-200 pb-4 dark:border-gray-800">
        <h1 className="text-lg font-semibold">管理员后台</h1>
        <Link
          href="/"
          className="inline-flex min-h-[36px] items-center px-1 text-xs text-gray-500 hover:underline dark:text-gray-400"
        >
          返回首页
        </Link>
        <button
          onClick={() => {
            clearAdminToken();
            router.replace('/admin/login');
          }}
          className="ml-auto inline-flex min-h-[36px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300"
        >
          退出登录
        </button>
      </header>

      {stats && (
        <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: '注册用户', value: stats.users },
            { label: '云端图纸', value: stats.projects },
            { label: '画廊公开', value: stats.published },
            { label: '已隐藏', value: stats.hidden },
            { label: '近 7 天新增', value: stats.newThisWeek },
          ].map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900"
            >
              <p className="text-xs text-gray-500 dark:text-gray-400">{card.label}</p>
              <p className="mt-1 text-xl font-semibold">{card.value}</p>
            </div>
          ))}
        </section>
      )}

      {/* ── 使用情况（匿名埋点，src/lib/usageTracker.ts）────────────────────
          口径提醒：visitors 是「按浏览器去重的设备数」，不是人数；
          时长只统计页面在前台的时间。看数字前先看这两句，否则很容易误判。 */}
      {usage && (
        <section className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-gray-700 dark:text-gray-200">
              使用情况
              <span className="ml-2 text-[11px] font-normal text-gray-400">
                保留 {usage.retentionDays} 天 · {usage.range.from} ~ {usage.range.to}
              </span>
            </h2>
            <div className="flex gap-1">
              {[7, 30, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => void loadUsage(d)}
                  className={`min-h-[32px] rounded-lg border px-2.5 text-xs transition-colors ${
                    usageDays === d
                      ? 'border-pink-300 bg-pink-50 text-pink-600 dark:border-pink-500/40 dark:bg-pink-500/10 dark:text-pink-300'
                      : 'border-gray-200 text-gray-500 hover:border-pink-200 hover:text-pink-600 dark:border-gray-700 dark:text-gray-400'
                  }`}
                >
                  {d} 天
                </button>
              ))}
            </div>
          </div>

          {usage.totals.sessions === 0 ? (
            <p className="mt-3 rounded-xl border border-dashed border-gray-300 px-3 py-6 text-center text-xs leading-relaxed text-gray-400 dark:border-gray-700">
              这段时间还没有统计数据。
              <br />
              有真实访问后才开始累积（每个会话最多 30 秒报一次，只记匿名模块时长与动作，不记图片与账号）。
            </p>
          ) : (
            <>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  { label: '访客（设备）', value: usage.totals.visitors, hint: '按浏览器去重' },
                  { label: '会话数', value: usage.totals.sessions, hint: '每次打开算一次' },
                  { label: '总时长', value: fmtDuration(usage.totals.minutes), hint: '前台可见时间' },
                  { label: '平均时长', value: `${usage.totals.avgMinutes} 分`, hint: '每个有效会话' },
                ].map((card) => (
                  <div
                    key={card.label}
                    className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900"
                  >
                    <p className="text-xs text-gray-500 dark:text-gray-400">{card.label}</p>
                    <p className="mt-1 text-xl font-semibold">{card.value}</p>
                    <p className="mt-0.5 text-[11px] text-gray-400">{card.hint}</p>
                  </div>
                ))}
              </div>

              {/* 每日访客柱状图：只画有人来的日子，空白由 X 轴首尾日期交代 */}
              <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-baseline justify-between">
                  <p className="text-xs text-gray-500 dark:text-gray-400">每日访客</p>
                  <p className="text-[11px] text-gray-400">
                    单日最高 {Math.max(...usage.daily.map((d) => d.visitors), 0)} 人
                  </p>
                </div>
                <div className="mt-2 flex h-24 items-end gap-[2px]">
                  {usage.daily.map((d) => {
                    const peak = Math.max(...usage.daily.map((x) => x.visitors), 1);
                    const h = Math.max(3, Math.round((d.visitors / peak) * 92));
                    return (
                      <div
                        key={d.day}
                        className="min-w-[2px] flex-1 rounded-t bg-pink-400/70 hover:bg-pink-500"
                        style={{ height: `${h}px` }}
                        title={`${d.day}：${d.visitors} 人 / ${d.sessions} 个会话 / ${fmtDuration(d.minutes)}`}
                      />
                    );
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[11px] text-gray-400">
                  <span>{usage.daily[0]?.day}</span>
                  <span>{usage.daily[usage.daily.length - 1]?.day}</span>
                </div>
              </div>

              <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <p className="text-xs text-gray-500 dark:text-gray-400">模块时长占比</p>
                <div className="mt-2.5 space-y-2.5">
                  {usage.modules.map((m) => (
                    <div key={m.key}>
                      <div className="flex items-baseline justify-between gap-2 text-xs">
                        <span className="font-medium text-gray-700 dark:text-gray-200">{m.label}</span>
                        <span className="text-gray-400">
                          {Math.round(m.share * 100)}% · {fmtDuration(m.minutes)} · 进 {m.enters} 次 · 每次{' '}
                          {fmtSeconds(m.avgSeconds)}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
                        <div
                          className="h-full rounded-full bg-pink-400"
                          style={{ width: `${Math.max(1, Math.round(m.share * 100))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                  时长只算页面在前台的时间：切到微信、锁屏都不计。所以这里比「打开到关闭」的跨度小，是正常的。
                  「每次」= 平均每次切进这个模块停留多久，比总时长更能说明这个模块好不好用。
                  「逛画廊 / 看作品详情」是独立页面，单独计一项。
                </p>
              </div>

              <div className="mt-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
                <div className="flex items-baseline justify-between">
                  <p className="text-xs text-gray-500 dark:text-gray-400">关键动作</p>
                  <p className="text-[11px] text-gray-400">
                    导出率 {Math.round(usage.totals.downloadRate * 100)}%（会话里真的导出了的比例）
                  </p>
                </div>
                {/* 4 个动作（画廊已挪到上面的模块占比里，那才是它该在的位置） */}
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {usage.actions.map((a) => (
                    <div key={a.key} className="rounded-lg bg-gray-50 px-2 py-1.5 dark:bg-gray-800">
                      <p className="text-[11px] text-gray-500 dark:text-gray-400">{a.label}</p>
                      <p className="text-base font-semibold">{a.count}</p>
                    </div>
                  ))}
                </div>
                {usage.devices.length > 0 && (
                  <p className="mt-2 text-[11px] text-gray-400">
                    设备分布：
                    {usage.devices
                      .map((d) =>
                        `${d.device === 'mobile' ? '手机' : d.device === 'desktop' ? '桌面' : '未知'} ${d.sessions}`
                      )
                      .join(' · ')}
                    个会话
                  </p>
                )}
              </div>
            </>
          )}
        </section>
      )}

      {error && (
        <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </p>
      )}

      {/* 用户反馈：游客也能提交，内容只有这里（管理员）能看到 */}
      <section className="mt-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">
            用户反馈
            {(feedbackCounts.new || 0) > 0 && (
              <span className="ml-2 rounded-full bg-pink-100 px-2 py-0.5 text-[11px] font-medium text-pink-700 dark:bg-pink-950/50 dark:text-pink-300">
                {feedbackCounts.new} 条待处理
              </span>
            )}
          </h2>
          <div className="ml-auto flex flex-wrap gap-1">
            {(
              [
                ['', '全部'],
                ['new', '待处理'],
                ['read', '已查看'],
                ['replied', '已回复'],
                ['closed', '已关闭'],
              ] as Array<[string, string]>
            ).map(([value, label]) => (
              <button
                key={value || 'all'}
                type="button"
                onClick={() => void loadFeedback(value as '' | FeedbackStatus)}
                className={`inline-flex min-h-[30px] items-center rounded-lg border px-2.5 text-[11px] transition ${
                  feedbackFilter === value
                    ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-700 dark:text-gray-300'
                }`}
              >
                {label}
                {value && feedbackCounts[value] ? ` ${feedbackCounts[value]}` : ''}
              </button>
            ))}
          </div>
        </div>

        {feedbacks.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-gray-200 px-3 py-6 text-center text-xs text-gray-400 dark:border-gray-700">
            暂时没有反馈
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {feedbacks.map((f) => (
              <FeedbackCard
                key={f.id}
                item={f}
                onUpdated={(next) =>
                  setFeedbacks((prev) => prev.map((x) => (x.id === next.id ? next : x)))
                }
                onDeleted={(id) => setFeedbacks((prev) => prev.filter((x) => x.id !== id))}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-6">
        <form onSubmit={submitSearch} className="flex flex-wrap items-center gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索作品名 / 邮箱 / 分享码"
            className="w-full max-w-xs rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-950"
          />
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center rounded-lg bg-gray-900 px-3 text-xs font-medium text-white dark:bg-gray-100 dark:text-gray-900"
          >
            搜索
          </button>
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                void load('');
              }}
              className="inline-flex min-h-[40px] items-center rounded-lg border border-gray-200 px-3 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300"
            >
              清除
            </button>
          )}
        </form>

        {/* 桌面：表格。手机上隐藏——720px 宽的表格在 390 屏上要横滚两倍，操作按钮还在最右列 */}
        <div className="mt-4 hidden overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm lg:block dark:border-gray-800 dark:bg-gray-900">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="border-b border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <tr>
                <th className="px-3 py-2 font-medium">作品</th>
                <th className="px-3 py-2 font-medium">作者</th>
                <th className="px-3 py-2 font-medium">分享码</th>
                <th className="px-3 py-2 font-medium">状态</th>
                <th className="px-3 py-2 font-medium">创建时间</th>
                <th className="px-3 py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    加载中…
                  </td>
                </tr>
              )}
              {!loading && projects.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center text-gray-500">
                    没有符合条件的作品
                  </td>
                </tr>
              )}
              {projects.map((p) => (
                <tr key={p.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                  <td className="px-3 py-2">
                    <p className="font-medium text-gray-800 dark:text-gray-100">{p.name}</p>
                    <p className="text-[11px] text-gray-400">
                      {p.gridSize || '—'} · {p.palette || '无色板'} · {p.beadCount} 颗
                    </p>
                  </td>
                  <td className="px-3 py-2 text-gray-600 dark:text-gray-300">{p.ownerEmail || '—'}</td>
                  <td className="px-3 py-2 font-mono text-gray-600 dark:text-gray-300">{p.shareCode || '—'}</td>
                  <td className="px-3 py-2">
                    <StatusBadges project={p} />
                  </td>
                  <td className="px-3 py-2 text-gray-500">{formatTime(p.createdAt)}</td>
                  <td className="px-3 py-2">
                    <ProjectActions project={p} busy={busyId === p.id} runAction={runAction} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 手机：卡片列表。作品名 + 状态一行，作者/分享码两列，操作按钮通栏三等分（44 高） */}
        <div className="mt-4 space-y-2 lg:hidden">
          {loading && (
            <p className="rounded-xl border border-gray-200 bg-white py-6 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              加载中…
            </p>
          )}
          {!loading && projects.length === 0 && (
            <p className="rounded-xl border border-gray-200 bg-white py-6 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              没有符合条件的作品
            </p>
          )}
          {projects.map((p) => (
            <div
              key={p.id}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{p.name}</p>
                  <p className="mt-0.5 text-[11px] text-gray-400">
                    {p.gridSize || '—'} · {p.palette || '无色板'} · {p.beadCount} 颗
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap justify-end">
                  <StatusBadges project={p} />
                </div>
              </div>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <div className="min-w-0">
                  <dt className="text-gray-400">作者</dt>
                  <dd className="truncate text-gray-600 dark:text-gray-300">{p.ownerEmail || '—'}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-gray-400">分享码</dt>
                  <dd className="truncate font-mono text-gray-600 dark:text-gray-300">{p.shareCode || '—'}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-gray-400">创建时间</dt>
                  <dd className="text-gray-500">{formatTime(p.createdAt)}</dd>
                </div>
              </dl>
              <div className="mt-2.5">
                <ProjectActions project={p} busy={busyId === p.id} runAction={runAction} stretch />
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h2 className="text-sm font-semibold">注册用户</h2>
        <div className="mt-3 hidden overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm lg:block dark:border-gray-800 dark:bg-gray-900">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="border-b border-gray-200 text-gray-500 dark:border-gray-700 dark:text-gray-400">
              <tr>
                <th className="px-3 py-2 font-medium">邮箱</th>
                <th className="px-3 py-2 font-medium">昵称</th>
                <th className="px-3 py-2 font-medium">图纸数</th>
                <th className="px-3 py-2 font-medium">注册时间</th>
              </tr>
            </thead>
            <tbody>
              {users.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-center text-gray-500">
                    还没有注册用户
                  </td>
                </tr>
              )}
              {users.map((u) => (
                <tr key={u.id} className="border-b border-gray-100 last:border-0 dark:border-gray-800">
                  <td className="px-3 py-2 text-gray-700 dark:text-gray-200">{u.email}</td>
                  <td className="px-3 py-2 text-gray-500">{u.displayName || '—'}</td>
                  <td className="px-3 py-2 text-gray-500">{u.projectCount}</td>
                  <td className="px-3 py-2 text-gray-500">{formatTime(u.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 手机：用户卡片（邮箱一行、昵称/图纸数/注册时间两列） */}
        <div className="mt-3 space-y-2 lg:hidden">
          {users.length === 0 && (
            <p className="rounded-xl border border-gray-200 bg-white py-6 text-center text-xs text-gray-500 dark:border-gray-800 dark:bg-gray-900">
              还没有注册用户
            </p>
          )}
          {users.map((u) => (
            <div
              key={u.id}
              className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900"
            >
              <p className="truncate text-sm text-gray-700 dark:text-gray-200">{u.email}</p>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                <div>
                  <dt className="text-gray-400">昵称</dt>
                  <dd className="truncate text-gray-500">{u.displayName || '—'}</dd>
                </div>
                <div>
                  <dt className="text-gray-400">图纸数</dt>
                  <dd className="text-gray-500">{u.projectCount}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-gray-400">注册时间</dt>
                  <dd className="text-gray-500">{formatTime(u.createdAt)}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
