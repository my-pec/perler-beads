'use client';

import React, { useRef } from 'react';

export interface ReferenceLayer {
  id: string;
  name: string;
  src: string;
  opacity: number;
  visible: boolean;
  locked: boolean;
}

interface LayersCardProps {
  mainSize: string;
  mainVisible: boolean;
  mainLocked: boolean;
  onToggleMainVisible: () => void;
  onToggleMainLocked: () => void;
  referenceLayers: ReferenceLayer[];
  onAddReferenceFiles: (files: FileList | null) => void;
  onToggleReferenceVisible: (id: string) => void;
  onToggleReferenceLocked: (id: string) => void;
  onDuplicateReference: (id: string) => void;
  onRemoveReference: (id: string) => void;
  /** 图层上移 / 下移 */
  onMoveReference: (id: string, direction: 'up' | 'down') => void;
  onReferenceOpacityChange: (id: string, opacity: number) => void;
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
  active,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-6 w-6 items-center justify-center rounded transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${
        active
          ? 'text-blue-600 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-900/40'
          : 'text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:text-gray-500 dark:hover:bg-gray-700 dark:hover:text-gray-200'
      }`}
    >
      {children}
    </button>
  );
}

const EyeIcon = ({ off }: { off?: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
    {off && <path strokeLinecap="round" strokeLinejoin="round" d="M3 3l18 18" />}
  </svg>
);

const LockIcon = ({ open }: { open?: boolean }) => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    {open ? (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 017-2.65" />
    ) : (
      <path strokeLinecap="round" strokeLinejoin="round" d="M8 11V7a4 4 0 118 0v4" />
    )}
  </svg>
);

const CopyIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
  </svg>
);

const TrashIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 6h18M8 6V4h8v2m-9 0l1 14h8l1-14" />
  </svg>
);

const PlusIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
  </svg>
);

const ArrowUpIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19V5M5 12l7-7 7 7" />
  </svg>
);

const ArrowDownIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M19 12l-7 7-7-7" />
  </svg>
);

export default function LayersCard({
  mainSize,
  mainVisible,
  mainLocked,
  onToggleMainVisible,
  onToggleMainLocked,
  referenceLayers,
  onAddReferenceFiles,
  onToggleReferenceVisible,
  onToggleReferenceLocked,
  onDuplicateReference,
  onRemoveReference,
  onMoveReference,
  onReferenceOpacityChange,
}: LayersCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <section className="w-full rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">图层</h2>
        <span className="text-[11px] text-gray-400 dark:text-gray-500">
          {1 + referenceLayers.length} 层
        </span>
      </div>

      {/* 主体图层 */}
      <div className="flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-2 py-2 dark:border-gray-600 dark:bg-gray-700/70">
        <span className="grid h-7 w-7 flex-shrink-0 place-items-center rounded border border-gray-200 bg-white text-[10px] font-semibold text-gray-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-300">
          主
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-medium text-gray-800 dark:text-gray-100">主体</span>
          <span className="block truncate text-[10px] text-gray-400 dark:text-gray-500">{mainSize}</span>
        </span>
        <IconButton label={mainVisible ? '隐藏主体' : '显示主体'} onClick={onToggleMainVisible} active={!mainVisible}>
          <EyeIcon off={!mainVisible} />
        </IconButton>
        <IconButton label={mainLocked ? '解锁主体' : '锁定主体'} onClick={onToggleMainLocked} active={mainLocked}>
          <LockIcon open={!mainLocked} />
        </IconButton>
      </div>

      {/* 参考图层 */}
      <div className="mt-2 space-y-2">
        {referenceLayers.map((layer) => (
          <div
            key={layer.id}
            className="rounded-lg border border-gray-200 px-2 py-2 dark:border-gray-600"
          >
            <div className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={layer.src}
                alt=""
                className="h-7 w-7 flex-shrink-0 rounded border border-gray-200 object-cover dark:border-gray-600"
                draggable={false}
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs text-gray-800 dark:text-gray-100">
                  {layer.name}
                </span>
                <span className="block text-[10px] text-gray-400 dark:text-gray-500">参考图</span>
              </span>
              <IconButton
                label={layer.visible ? '隐藏参考图' : '显示参考图'}
                onClick={() => onToggleReferenceVisible(layer.id)}
                active={!layer.visible}
              >
                <EyeIcon off={!layer.visible} />
              </IconButton>
              <IconButton
                label={layer.locked ? '解锁参考图' : '锁定参考图'}
                onClick={() => onToggleReferenceLocked(layer.id)}
                active={layer.locked}
              >
                <LockIcon open={!layer.locked} />
              </IconButton>
              <IconButton label="复制参考图" onClick={() => onDuplicateReference(layer.id)}>
                <CopyIcon />
              </IconButton>
              <IconButton
                label="上移参考图"
                onClick={() => onMoveReference(layer.id, 'up')}
                disabled={referenceLayers.indexOf(layer) === referenceLayers.length - 1}
              >
                <ArrowUpIcon />
              </IconButton>
              <IconButton
                label="下移参考图"
                onClick={() => onMoveReference(layer.id, 'down')}
                disabled={referenceLayers.indexOf(layer) === 0}
              >
                <ArrowDownIcon />
              </IconButton>
              <IconButton
                label="删除参考图"
                onClick={() => onRemoveReference(layer.id)}
                disabled={layer.locked}
              >
                <TrashIcon />
              </IconButton>
            </div>
            <div className="mt-1.5 flex items-center gap-2 pl-9">
              <span className="text-[10px] text-gray-400 dark:text-gray-500">透明度</span>
              <input
                type="range"
                min="0.1"
                max="1"
                step="0.05"
                value={layer.opacity}
                onChange={(event) => onReferenceOpacityChange(layer.id, Number(event.target.value))}
                className="h-1 flex-1 cursor-pointer appearance-none rounded bg-gray-200 dark:bg-gray-600"
                aria-label="参考图透明度"
              />
              <span className="w-8 text-right text-[10px] tabular-nums text-gray-400 dark:text-gray-500">
                {Math.round(layer.opacity * 100)}%
              </span>
            </div>
          </div>
        ))}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(event) => {
          onAddReferenceFiles(event.target.files);
          event.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-500 transition-colors hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-400 dark:hover:border-blue-500/60 dark:hover:text-blue-300"
      >
        <PlusIcon />
        添加参考图
      </button>
      <p className="mt-2 text-[10px] leading-relaxed text-gray-400 dark:text-gray-500">
        参考图只用于临摹，保存在当前浏览器会话里，不会上传或存进云端。
      </p>
    </section>
  );
}
