'use client';

/**
 * 预览模式设置（对齐参考站 2.0 的「预览」面板：材质 / 阴影 / 画面）。
 *
 * 只在预览模式下出现；改材质或投影会立刻重画画布。
 * 阴影这块参考站是「显示投影」开关 + 角度 + 距离，我们也按同样的结构做。
 *
 * section：手机上底栏是三个页签（材质 / 阴影 / 画面），一次只给一段；
 * 桌面右栏仍是完整一张卡（section='all'）。
 */
import React from 'react';
import {
  BEAD_MATERIALS,
  PREVIEW_BACKDROPS,
  type BeadMaterial,
  type BeadProjection,
  type PreviewBackdrop,
} from '../../utils/beadRender';

export type PreviewSection = 'all' | 'material' | 'shadow' | 'backdrop';

interface Props {
  material: BeadMaterial;
  projection: BeadProjection;
  backdrop: PreviewBackdrop;
  onMaterialChange: (value: BeadMaterial) => void;
  onProjectionChange: (value: BeadProjection) => void;
  onBackdropChange: (value: PreviewBackdrop) => void;
  /** 只渲染某一段（手机底栏分页用）；默认 'all' = 桌面完整卡 */
  section?: PreviewSection;
}

const GROUP_CLASS =
  'flex flex-wrap gap-1.5';

const ITEM_CLASS =
  'min-h-[32px] rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs text-gray-600 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:text-gray-300';

const ITEM_ACTIVE_CLASS =
  'min-h-[32px] rounded-lg border border-pink-400 bg-pink-50 px-2.5 py-1.5 text-xs font-medium text-pink-700 transition dark:border-pink-500/60 dark:bg-pink-950/30 dark:text-pink-300';

export default function PreviewSettingsCard({
  material,
  projection,
  backdrop,
  onMaterialChange,
  onProjectionChange,
  onBackdropChange,
  section = 'all',
}: Props) {
  const currentMaterial = BEAD_MATERIALS.find((m) => m.key === material);
  const showMaterial = section === 'all' || section === 'material';
  const showShadow = section === 'all' || section === 'shadow';
  const showBackdrop = section === 'all' || section === 'backdrop';

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-700 dark:bg-gray-800">
      {section === 'all' && (
        <>
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">预览设置</h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            预览模式只看成品效果，用来挑豆子、拍照或发朋友圈。
          </p>
        </>
      )}

      {showMaterial && (
        <div className={section === 'all' ? 'mt-3' : ''}>
          <p className="text-xs font-medium text-gray-700 dark:text-gray-200">材质</p>
          <div className={`${GROUP_CLASS} mt-1.5`}>
            {BEAD_MATERIALS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onMaterialChange(item.key)}
                title={item.hint}
                className={item.key === material ? ITEM_ACTIVE_CLASS : ITEM_CLASS}
              >
                {item.label}
              </button>
            ))}
          </div>
          {currentMaterial && (
            <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">{currentMaterial.hint}</p>
          )}
        </div>
      )}

      {showShadow && (
        <div className={section === 'all' ? 'mt-3' : ''}>
          {/* 整行都是开关的点击区：原来文字是 <p>，只有开关本体能点，
              手机上「显示投影」这行文字点了没反应很费解。
              内层用 <span> 而不是 <label>，避免 label 套 label。 */}
          <label className="flex cursor-pointer items-center justify-between">
            <span className="text-xs font-medium text-gray-700 dark:text-gray-200">显示投影</span>
            <span className="relative inline-flex cursor-pointer items-center">
              <input
                type="checkbox"
                className="peer sr-only"
                checked={projection.enabled}
                onChange={(e) => onProjectionChange({ ...projection, enabled: e.target.checked })}
              />
              <span className="h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:bg-blue-600 dark:bg-gray-700" />
            </span>
          </label>
          {projection.enabled && (
            <div className="mt-2 space-y-2 pl-1">
              <div className="flex items-center gap-3">
                <span className="w-8 shrink-0 text-[11px] text-gray-500 dark:text-gray-400">角度</span>
                <input
                  type="range"
                  min={0}
                  max={360}
                  step={15}
                  value={projection.angle}
                  onChange={(e) => onProjectionChange({ ...projection, angle: Number(e.target.value) })}
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-gray-200 accent-blue-600 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-700"
                />
                <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                  {projection.angle}°
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="w-8 shrink-0 text-[11px] text-gray-500 dark:text-gray-400">距离</span>
                <input
                  type="range"
                  min={2}
                  max={20}
                  step={1}
                  value={projection.distance}
                  onChange={(e) => onProjectionChange({ ...projection, distance: Number(e.target.value) })}
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-gray-200 accent-blue-600 [&::-webkit-slider-thumb]:h-5 [&::-webkit-slider-thumb]:w-5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow dark:bg-gray-700"
                />
                <span className="w-9 shrink-0 text-right text-[11px] tabular-nums text-gray-500 dark:text-gray-400">
                  {projection.distance}
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {showBackdrop && (
        <div className={section === 'all' ? 'mt-3' : ''}>
          <p className="text-xs font-medium text-gray-700 dark:text-gray-200">画面</p>
          <div className={`${GROUP_CLASS} mt-1.5`}>
            {PREVIEW_BACKDROPS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => onBackdropChange(item.key)}
                className={item.key === backdrop ? ITEM_ACTIVE_CLASS : ITEM_CLASS}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
