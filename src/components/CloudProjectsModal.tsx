'use client';

/**
 * 云端图纸弹窗：保存当前网格 / 浏览、载入、删除已保存的图纸。
 *
 * 缩略图来自后端 `preview` 字段（调色板+索引），用 <ProjectPreview> 画，
 * 列表不用下载整张网格数据。
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ProjectPreview from './ProjectPreview';
import {
  ApiError,
  createProject,
  deleteProject,
  getProject,
  listProjects,
  type PlanLimits,
  type Project,
} from '../lib/api';
import type { AccountState } from '../hooks/useAccount';
import type { MappedPixel, PixelationMode, DespeckleMode } from '../utils/pixelation';
import { gridStats, deserializeGrid, type SaveBundle } from '../lib/project';
import { useModalStack } from '../hooks/useModalStack';

export interface LoadedProject {
  projectId: string;
  name: string;
  rows: MappedPixel[][];
  w: number;
  h: number;
  shareCode?: string | null;
  /** 保存时的处理模式；旧作品没有则为 undefined */
  mode?: PixelationMode;
  despeckle?: DespeckleMode;
}

interface Props {
  isOpen: boolean;
  initialMode: 'save' | 'list';
  /** 当前网格（保存用）；没有网格时为 null */
  bundle: SaveBundle | null;
  defaultName: string;
  /** 当前色卡代号，跟着图纸一起存 */
  paletteName: string;
  account: AccountState;
  onClose: () => void;
  onNeedLogin: () => void;
  onLoaded: (project: LoadedProject) => void;
  /** 保存成功后把新项目 id 交给页面，分享时复用同一份，避免重复占额度 */
  onSaved?: (project: { id: string; name: string }) => void;
}

export default function CloudProjectsModal({
  isOpen,
  initialMode,
  bundle,
  defaultName,
  paletteName,
  account,
  onClose,
  onNeedLogin,
  onLoaded,
  onSaved,
}: Props) {
  useModalStack(isOpen);
  const [mode, setMode] = useState<'save' | 'list'>(initialMode);
  const [name, setName] = useState(defaultName);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [limits, setLimits] = useState<PlanLimits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loggedIn = !!account.user;

  // 页面每次渲染都会传来新的 onNeedLogin 闭包；存进 ref，
  // 免得 refresh 的身份每帧都变、把下面的「打开时重置」effect 反复触发。
  const needLoginRef = useRef(onNeedLogin);
  useEffect(() => {
    needLoginRef.current = onNeedLogin;
  }, [onNeedLogin]);

  const refresh = useCallback(async () => {
    if (!loggedIn) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listProjects(50);
      setProjects(res.projects);
      setLimits(res.limits);
    } catch (e) {
      if (e instanceof ApiError && e.isAuthError) {
        needLoginRef.current();
        return;
      }
      setError(e instanceof ApiError ? e.message : '加载失败，请稍后再试');
    } finally {
      setLoading(false);
    }
  }, [loggedIn]);

  // 每次打开重置状态（只在打开/初始页签变化时跑，不能跟着 refresh 一起重跑）
  useEffect(() => {
    if (!isOpen) return;
    setMode(initialMode);
    setName(defaultName);
    setError(null);
    setNotice(null);
    if (initialMode === 'list') void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialMode, defaultName]);

  // Esc 关闭
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const stats = bundle ? gridStats(bundle.data) : null;
  const overQuota = !!limits && !!bundle && projects.length >= limits.maxProjects;

  const handleSave = async () => {
    if (!bundle) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createProject({
        name: name.trim() || defaultName,
        gridSize: `${bundle.data.w}x${bundle.data.h}`,
        palette: paletteName,
        data: bundle.data,
        preview: bundle.preview,
      });
      onSaved?.({ id: created.project.id, name: created.project.name });
      setNotice('已保存到云端');
      await refresh();
      setMode('list');
    } catch (e) {
      if (e instanceof ApiError && e.isAuthError) {
        onNeedLogin();
        return;
      }
      setError(e instanceof ApiError ? e.message : '保存失败，请稍后再试');
    } finally {
      setSaving(false);
    }
  };

  const handleLoad = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const res = await getProject(id);
      const grid = deserializeGrid(res.project.data);
      if (!grid) {
        setError('这份图纸的数据格式无法识别（可能是旧版本保存的）');
        return;
      }
      onLoaded({
        projectId: id,
        name: res.project.name,
        rows: grid.rows,
        w: grid.w,
        h: grid.h,
        shareCode: res.project.shareCode ?? null,
        mode: grid.mode,
        despeckle: grid.despeckle,
      });
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '载入失败，请稍后再试');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (p: Project) => {
    if (!window.confirm(`删除「${p.name}」？删了就找不回来了。`)) return;
    setBusyId(p.id);
    setError(null);
    try {
      await deleteProject(p.id);
      setProjects((prev) => prev.filter((x) => x.id !== p.id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '删除失败，请稍后再试');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="flex max-h-[86dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 标题栏 */}
        <div className="flex items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">
              {mode === 'save' ? '保存到云端' : '我的图纸'}
            </h2>
            {loggedIn && (
              <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-500 dark:bg-gray-700 dark:text-gray-400">
                {projects.length}
                {limits ? ` / ${limits.maxProjects}` : ''}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            aria-label="关闭"
            className="grid h-9 w-9 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 dark:hover:bg-gray-700 dark:hover:text-gray-200"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z"
                clipRule="evenodd"
              />
            </svg>
          </button>
        </div>

        {/* 未登录 */}
        {!loggedIn ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-gray-600 dark:text-gray-300">登录后才能把图纸存到云端</p>
            <button
              onClick={() => {
                onClose();
                onNeedLogin();
              }}
              className="mt-5 rounded-full bg-gradient-to-r from-pink-500 to-rose-500 px-6 py-2 text-sm font-medium text-white shadow-lg transition hover:shadow-xl"
            >
              去登录
            </button>
          </div>
        ) : (
          <>
            {/* 切换页签 */}
            <div className="flex gap-1 border-b border-gray-100 px-5 pt-3 dark:border-gray-700">
              {(
                [
                  ['save', '保存当前图纸'],
                  ['list', '我的图纸'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => {
                    setMode(key);
                    setError(null);
                    setNotice(null);
                    if (key === 'list') void refresh();
                  }}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm transition ${
                    mode === key
                      ? 'border-pink-500 font-medium text-pink-600 dark:text-pink-400'
                      : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
              {error && (
                <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
                  {error}
                </p>
              )}
              {notice && (
                <p className="mb-3 rounded-lg bg-green-50 px-3 py-2 text-xs text-green-700 dark:bg-green-950/40 dark:text-green-400">
                  {notice}
                </p>
              )}

              {mode === 'save' &&
                (bundle && stats ? (
                  <div className="space-y-4">
                    <div className="flex items-center gap-4 rounded-xl bg-gray-50 p-3 dark:bg-gray-900/50">
                      <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg bg-white dark:bg-gray-800">
                        <ProjectPreview preview={bundle.preview} className="h-full w-full object-contain" />
                      </div>
                      <div className="text-xs text-gray-600 dark:text-gray-300">
                        <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                          {bundle.data.w}×{bundle.data.h}
                        </p>
                        <p className="mt-1">
                          {stats.beads} 颗 · {stats.colors} 色 · {paletteName}
                        </p>
                        <p className="mt-1 text-gray-400">数据约 {(JSON.stringify(bundle.data).length / 1024).toFixed(1)}KB</p>
                      </div>
                    </div>

                    <label className="block text-sm text-gray-700 dark:text-gray-200">
                      图纸名称
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        maxLength={100}
                        className="mt-1.5 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900"
                      />
                    </label>

                    {overQuota && (
                      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:bg-amber-950/40 dark:text-amber-400">
                        免费版最多保存 {limits?.maxProjects} 份，已经满了。删掉一份再存，或升级。
                      </p>
                    )}

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        onClick={onClose}
                        disabled={saving}
                        className="rounded-lg px-4 py-2 text-sm text-gray-600 transition hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
                      >
                        取消
                      </button>
                      <button
                        onClick={handleSave}
                        disabled={saving || !bundle || overQuota}
                        className="rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 py-2 text-sm font-medium text-white shadow transition disabled:opacity-50"
                      >
                        {saving ? '保存中…' : '保存'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="py-10 text-center text-sm text-gray-500">还没有生成图纸，先上传一张图片。</p>
                ))}

              {mode === 'list' &&
                (loading ? (
                  <p className="py-10 text-center text-sm text-gray-500">加载中…</p>
                ) : projects.length === 0 ? (
                  <p className="py-10 text-center text-sm text-gray-500">
                    还没有保存过图纸。生成一张后点「保存到云端」。
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {projects.map((p) => (
                      <div
                        key={p.id}
                        className="group overflow-hidden rounded-xl border border-gray-100 bg-white transition hover:border-pink-200 hover:shadow-md dark:border-gray-700 dark:bg-gray-900/40"
                      >
                        <div className="flex h-28 items-center justify-center bg-gray-50 p-2 dark:bg-gray-900">
                          {/* canvas 是替换元素，object-contain 才能等比撑满又不拉变形 */}
                          <ProjectPreview
                            preview={p.preview}
                            className="h-full w-full object-contain"
                          />
                        </div>
                        <div className="px-2.5 py-2">
                          <p className="truncate text-xs font-medium text-gray-800 dark:text-gray-100" title={p.name}>
                            {p.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-gray-400">
                            {p.gridSize} · {new Date(p.updatedAt).toLocaleDateString('zh-CN')}
                          </p>
                          <div className="mt-1.5 flex gap-1.5">
                            <button
                              onClick={() => handleLoad(p.id)}
                              disabled={busyId === p.id}
                              className="flex-1 rounded-md bg-gray-100 py-1.5 text-[11px] text-gray-700 transition hover:bg-pink-500 hover:text-white disabled:opacity-50 dark:bg-gray-700 dark:text-gray-200"
                            >
                              {busyId === p.id ? '…' : '载入'}
                            </button>
                            <button
                              onClick={() => handleDelete(p)}
                              disabled={busyId === p.id}
                              className="rounded-md bg-gray-100 px-2 py-1.5 text-[11px] text-gray-500 transition hover:bg-red-500 hover:text-white disabled:opacity-50 dark:bg-gray-700 dark:text-gray-300"
                            >
                              删除
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
