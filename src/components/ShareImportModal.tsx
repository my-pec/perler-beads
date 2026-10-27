'use client';

/**
 * 分享码导入：输入 8 位码或完整分享链接，取回完整网格并交给编辑器。
 */
import React, { useEffect, useState } from 'react';
import { ApiError, getSharedProject } from '../lib/api';
import { deserializeGrid } from '../lib/project';
import type { LoadedProject } from './CloudProjectsModal';
import { useModalStack } from '../hooks/useModalStack';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onImported: (project: LoadedProject) => void;
}

/** 允许用户直接粘贴完整链接，也允许只填 8 位码 */
function extractCode(input: string): string {
  const text = input.trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    const fromQuery = url.searchParams.get('code');
    if (fromQuery) return fromQuery.trim().toUpperCase();
    const last = url.pathname.split('/').filter(Boolean).pop();
    if (last) return last.trim().toUpperCase();
  } catch {
    /* 不是 URL，按纯码处理 */
  }
  return text.toUpperCase();
}

export default function ShareImportModal({ isOpen, onClose, onImported }: Props) {
  useModalStack(isOpen);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setCode('');
    setError(null);
    setBusy(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, busy, onClose]);

  if (!isOpen) return null;

  const handleImport = async () => {
    const normalized = extractCode(code);
    // 私密作品用「基础码-密码段」的完整码
    if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}(-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6})?$/.test(normalized)) {
      setError('分享码应为 8 位字母或数字（私密作品请输入完整分享码）');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await getSharedProject(normalized);
      const grid = deserializeGrid(res.project.data);
      if (!grid) {
        setError('这份图纸的数据格式无法识别');
        return;
      }
      onImported({
        projectId: res.project.id,
        name: res.project.name || '分享的图纸',
        rows: grid.rows,
        w: grid.w,
        h: grid.h,
        shareCode: res.project.shareCode ?? normalized,
        mode: grid.mode,
        despeckle: grid.despeckle,
      });
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '导入失败，请检查分享码');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-sm flex-col overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-gray-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
          <h2 className="text-base font-semibold text-gray-800 dark:text-gray-100">分享码导入</h2>
          <button
            type="button"
            aria-label="关闭"
            onClick={onClose}
            disabled={busy}
            className="grid h-10 w-10 place-items-center rounded-full text-gray-400 transition hover:bg-gray-100 hover:text-gray-700 disabled:opacity-40 dark:hover:bg-gray-700 dark:hover:text-gray-200"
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

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            输入别人分享的 8 位码，或直接粘贴分享链接；私密作品请输入带密码段的完整码。
          </p>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleImport();
            }}
            placeholder="例如 7K3M9Q2A / 7K3M9Q2A-AB3XYZ"
            maxLength={200}
            className="h-11 w-full rounded-lg border border-gray-200 px-3 text-center text-lg font-semibold tracking-[0.2em] text-gray-900 outline-none focus:border-pink-400 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          />

          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="inline-flex min-h-[40px] items-center rounded-lg px-4 text-sm text-gray-600 transition hover:bg-gray-100 disabled:opacity-50 dark:text-gray-300 dark:hover:bg-gray-700"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={busy}
              className="inline-flex min-h-[40px] items-center rounded-lg bg-gradient-to-r from-pink-500 to-rose-500 px-5 text-sm font-medium text-white shadow transition hover:shadow-lg disabled:opacity-50"
            >
              {busy ? '导入中…' : '导入'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
