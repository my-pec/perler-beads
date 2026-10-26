import React, { useEffect, useState } from 'react';
import { DownloadAction, GridDownloadOptions, WatermarkConfig } from '../types/downloadTypes';
import { MappedPixel } from '../utils/pixelation';
import {
  DEFAULT_IRONED_PREVIEW_OPTIONS,
  IRONED_PREVIEW_MATERIALS,
  IronedPreviewOptions,
  downloadIronedPreview,
} from '../utils/ironedPreview';
import { useModalStack } from '../hooks/useModalStack';
import { useEscapeToClose } from '../hooks/useEscapeToClose';

// 定义可选的网格线颜色
const gridLineColorOptions = [
  { name: '深灰色', value: '#555555' },
  { name: '红色', value: '#FF0000' },
  { name: '蓝色', value: '#0000FF' },
  { name: '绿色', value: '#008000' },
  { name: '紫色', value: '#800080' },
  { name: '橙色', value: '#FFA500' },
];

interface DownloadSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  options: GridDownloadOptions;
  onOptionsChange: (options: GridDownloadOptions) => void;
  onDownload: (opts?: GridDownloadOptions, action?: DownloadAction) => void;
  /** 已发布到画廊时显示分享码；未发布为 null */
  shareCode?: string | null;
  /** 打开「作品打卡」弹窗 */
  onOpenCheckIn: () => void;
  /** 当前图纸数据（烫豆预览图需要） */
  patternData?: MappedPixel[][] | null;
  /** 当前图纸尺寸（烫豆预览图需要） */
  patternDims?: { N: number; M: number } | null;
  /** 图纸水印设置（由页面统一持有并记住） */
  watermark: WatermarkConfig;
  onWatermarkChange: React.Dispatch<React.SetStateAction<WatermarkConfig>>;
}

const DownloadSettingsModal: React.FC<DownloadSettingsModalProps> = ({
  isOpen,
  onClose,
  options,
  onOptionsChange,
  onDownload,
  shareCode = null,
  onOpenCheckIn,
  patternData = null,
  patternDims = null,
  watermark: watermarkConfig,
  onWatermarkChange: setWatermarkConfig,
}) => {
  useModalStack(isOpen);
  useEscapeToClose(isOpen, onClose);
  // 将useState移到顶层，不管isOpen是什么值
  const [tempOptions, setTempOptions] = useState<GridDownloadOptions>({...options});
  const [codeCopied, setCodeCopied] = useState(false);
  // 烫豆预览图（成品图）设置
  const [previewOptions, setPreviewOptions] = useState<IronedPreviewOptions>({
    ...DEFAULT_IRONED_PREVIEW_OPTIONS,
  });
  const [previewPhase, setPreviewPhase] = useState<'idle' | 'generating' | 'ready' | 'error'>('idle');

  // 每次打开时同步最新的持久化选项，避免上次的临时修改残留
  useEffect(() => {
    if (isOpen) {
      setTempOptions({ ...options, showWatermark: options.showWatermark !== false });
    }
  }, [isOpen, options]);
  
  // 如果不是打开状态，仍然可以返回null
  if (!isOpen) return null;
  
  // 处理选项变更 - 使用更具体的类型而不是any
  const handleOptionChange = (key: keyof GridDownloadOptions, value: string | number | boolean) => {
    setTempOptions((prev: GridDownloadOptions) => ({
      ...prev,
      [key]: value
    }));
  };
  
  // 保存选项并立即使用新设置下载
  const handleSave = (action: DownloadAction) => {
    const nextOptions: GridDownloadOptions = {
      ...tempOptions,
      exportCsv: action === 'data',
      watermark: watermarkConfig,
    };
    // 更新父组件中的设置状态（虽然下载时不依赖这个更新）
    onOptionsChange(nextOptions);
    
    // 直接使用当前临时设置下载，不依赖状态更新
    onDownload(nextOptions, action);
    
    onClose();
  };
  
  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg overflow-hidden w-full max-w-md max-h-[90dvh] flex flex-col">
        <div className="p-5 overflow-y-auto overscroll-contain">
          <div className="flex justify-between items-center border-b dark:border-gray-700 pb-3 mb-4">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">下载图纸设置</h3>
            {/* 原来这个关闭键没有任何尺寸类，只有图标本身的 20×20，比全站另外 6 个
                「aria-label=关闭」（统一 grid h-9 w-9）小一圈，手机上几乎点不到。
                h-9 w-9 与同类保持一致，再用 ::after 把命中区撑到 44×44（不改视觉尺寸）。 */}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="relative grid h-9 w-9 place-items-center rounded-lg text-gray-500 transition after:absolute after:-inset-1 after:content-[''] hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-200"
            >
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
              </svg>
            </button>
          </div>
          
          <div className="space-y-4">
            {/* 作者署名 */}
            <div>
              <label htmlFor="downloadAuthorName" className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                作者署名
              </label>
              <input
                id="downloadAuthorName"
                type="text"
                maxLength={40}
                value={tempOptions.authorName ?? ''}
                onChange={(e) => handleOptionChange('authorName', e.target.value)}
                placeholder="@你的社交账号（可留空）"
                className="h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
              />
            </div>

            {/* 画廊分享码 */}
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
                画廊分享码
              </label>
              {shareCode ? (
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-center text-sm font-semibold tracking-[0.2em] text-gray-900 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100">
                    {shareCode}
                  </code>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(shareCode);
                        setCodeCopied(true);
                        setTimeout(() => setCodeCopied(false), 1500);
                      } catch {
                        /* 复制失败时让用户手动选中 */
                      }
                    }}
                    className="h-9 rounded-lg border border-gray-200 px-3 text-xs text-gray-700 transition hover:border-blue-300 hover:text-blue-600 dark:border-gray-600 dark:text-gray-200"
                  >
                    {codeCopied ? '已复制' : '复制'}
                  </button>
                </div>
              ) : (
                <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500 dark:bg-gray-900/50 dark:text-gray-400">
                  保存并「分享到画廊」后，这里会显示 8 位分享码。
                </p>
              )}
            </div>

            {/* 显示网格线选项 */}
            <div className="flex items-center justify-between">
              <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                显示网格线
              </label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  className="sr-only peer"
                  checked={tempOptions.showGrid}
                  onChange={(e) => handleOptionChange('showGrid', e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
            
            {/* 网格线设置 (仅当显示网格线时) */}
            {tempOptions.showGrid && (
              <div className="space-y-4 pl-2 border-l-2 border-gray-200 dark:border-gray-700 ml-1 pt-2 pb-1">
                {/* 网格线间隔选项 */}
                <div className="flex flex-col space-y-2">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    网格线间隔 (每 N 格画一条线)
                  </label>
                  <div className="flex items-center justify-between space-x-3">
                    <input 
                      type="range" 
                      min="5" 
                      max="20" 
                      step="1"
                      value={tempOptions.gridInterval}
                      onChange={(e) => handleOptionChange('gridInterval', parseInt(e.target.value))}
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                    />
                    <span className="flex items-center justify-center min-w-[40px] text-sm font-medium text-gray-900 dark:text-gray-100">
                      {tempOptions.gridInterval}
                    </span>
                  </div>
                </div>

                {/* 网格线颜色选择 */}
                <div className="flex flex-col space-y-2">
                  <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    网格线颜色
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {gridLineColorOptions.map(colorOpt => (
                      <button
                        key={colorOpt.value}
                        type="button"
                        onClick={() => handleOptionChange('gridLineColor', colorOpt.value)}
                        className={`h-10 w-10 rounded-full border-2 transition-all duration-150 flex items-center justify-center 
                                    ${tempOptions.gridLineColor === colorOpt.value 
                                      ? 'border-blue-500 ring-2 ring-blue-500 ring-offset-1 dark:ring-offset-gray-800' 
                                      : 'border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500'}`}
                        title={colorOpt.name}
                      >
                        <span 
                          className="block h-8 w-8 rounded-full"
                          style={{ backgroundColor: colorOpt.value }}
                        ></span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
            
            {/* 显示坐标选项 */}
            <div className="flex items-center justify-between">
              <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                显示坐标数字
              </label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  className="sr-only peer"
                  checked={tempOptions.showCoordinates}
                  onChange={(e) => handleOptionChange('showCoordinates', e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* 隐藏格内色号选项 */}
            <div className="flex items-center justify-between">
              <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                隐藏格内色号
              </label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  className="sr-only peer"
                  checked={!tempOptions.showCellNumbers}
                  onChange={(e) => handleOptionChange('showCellNumbers', !e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
            
            {/* 添加: 包含色号统计选项 */}
            <div className="flex items-center justify-between">
              <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                包含色号统计
              </label>
              <label className="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  className="sr-only peer"
                  checked={tempOptions.includeStats}
                  onChange={(e) => handleOptionChange('includeStats', e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* 水平镜像 */}
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                  水平镜像
                </label>
                <span className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  只影响导出结果，不改动画布
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={Boolean(tempOptions.mirrorHorizontal)}
                  onChange={(e) => handleOptionChange('mirrorHorizontal', e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* 添加水印 */}
            <div className="flex items-center justify-between">
              <div className="flex flex-col">
                <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                  添加来源水印
                </label>
                <span className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  在图纸网格左上角标注站点署名
                </span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only peer"
                  checked={tempOptions.showWatermark !== false}
                  onChange={(e) => handleOptionChange('showWatermark', e.target.checked)}
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>

            {/* 图纸水印：平铺 / 浮雕 + 自定义文字 */}
            <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <label className="flex items-center text-sm font-medium text-gray-700 dark:text-gray-300">
                  添加水印
                </label>
                <label className="relative inline-flex cursor-pointer items-center">
                  <input
                    type="checkbox"
                    className="peer sr-only"
                    checked={watermarkConfig.enabled}
                    onChange={(e) =>
                      setWatermarkConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                  />
                  <span className="h-6 w-11 rounded-full bg-gray-200 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:border after:border-gray-300 after:bg-white after:transition-all after:content-[''] peer-checked:after:translate-x-full peer-checked:after:border-white peer-checked:bg-blue-600 dark:bg-gray-700" />
                </label>
              </div>

              {watermarkConfig.enabled && (
                <div className="mt-3 space-y-2.5">
                  <div>
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">
                      水印样式
                    </label>
                    <div className="mt-1.5 grid grid-cols-2 gap-2">
                      {(
                        [
                          { value: 'tile', label: '平铺', hint: '斜向重复铺满' },
                          { value: 'emboss', label: '浮雕', hint: '居中雕刻感' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.value}
                          type="button"
                          onClick={() => setWatermarkConfig((prev) => ({ ...prev, type: item.value }))}
                          className={`rounded-lg border px-3 py-2 text-left transition-colors ${
                            watermarkConfig.type === item.value
                              ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                              : 'border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-600 dark:text-gray-200'
                          }`}
                        >
                          <span className="block text-sm font-semibold">{item.label}</span>
                          <span className="block text-[11px] opacity-70">{item.hint}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="watermarkText"
                      className="text-xs font-medium text-gray-600 dark:text-gray-300"
                    >
                      水印文字
                    </label>
                    <input
                      id="watermarkText"
                      type="text"
                      maxLength={40}
                      value={watermarkConfig.text}
                      onChange={(e) => setWatermarkConfig((prev) => ({ ...prev, text: e.target.value }))}
                      placeholder="自定义水印内容，如 @你的昵称"
                      className="mt-1 h-11 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900 placeholder-gray-400 focus:border-blue-500 focus:ring-blue-500 dark:border-gray-600 dark:bg-gray-700 dark:text-gray-100 dark:placeholder-gray-500"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 烫豆预览图：渲染一张「熨烫成品」效果图 */}
            <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-3 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-gray-700 dark:text-gray-300">
                  烫豆预览图
                </label>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  按材质渲染成品图
                </span>
              </div>

              {/* 材质 */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-gray-600 dark:text-gray-300">材质</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {IRONED_PREVIEW_MATERIALS.map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setPreviewOptions((prev) => ({ ...prev, material: m.key }))}
                      className={`inline-flex min-h-[40px] items-center justify-center rounded-lg border text-xs transition-colors ${
                        previewOptions.material === m.key
                          ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-blue-300'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300 dark:border-gray-600 dark:text-gray-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 熨烫圆边 */}
              <div className="flex items-center justify-between">
                <label className="flex items-center text-xs font-medium text-gray-700 dark:text-gray-300">
                  熨烫圆边
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={previewOptions.roundedEdge}
                    onChange={(e) => setPreviewOptions((prev) => ({ ...prev, roundedEdge: e.target.checked }))}
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {previewOptions.roundedEdge && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-medium text-gray-600 dark:text-gray-300">弧度</label>
                    <span className="text-xs tabular-nums text-gray-600 dark:text-gray-300">
                      {Math.round(previewOptions.edgeRadius * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={80}
                    step={5}
                    value={Math.round(previewOptions.edgeRadius * 100)}
                    onChange={(e) =>
                      setPreviewOptions((prev) => ({ ...prev, edgeRadius: Number(e.target.value) / 100 }))
                    }
                    className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                  />
                </div>
              )}

              {/* 投影 */}
              <div className="flex items-center justify-between">
                <label className="flex items-center text-xs font-medium text-gray-700 dark:text-gray-300">
                  显示投影
                </label>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    className="sr-only peer"
                    checked={previewOptions.showShadow}
                    onChange={(e) => setPreviewOptions((prev) => ({ ...prev, showShadow: e.target.checked }))}
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
                </label>
              </div>

              {previewOptions.showShadow && (
                <div className="space-y-2 pl-2 border-l-2 border-gray-200 dark:border-gray-700 ml-1 pt-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-gray-600 dark:text-gray-300">角度</label>
                      <span className="text-xs tabular-nums text-gray-600 dark:text-gray-300">
                        {previewOptions.shadowAngle}°
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      step={15}
                      value={previewOptions.shadowAngle}
                      onChange={(e) =>
                        setPreviewOptions((prev) => ({ ...prev, shadowAngle: Number(e.target.value) }))
                      }
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-medium text-gray-600 dark:text-gray-300">距离</label>
                      <span className="text-xs tabular-nums text-gray-600 dark:text-gray-300">
                        {Math.round(previewOptions.shadowDistance * 100)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={20}
                      step={1}
                      value={Math.round(previewOptions.shadowDistance * 100)}
                      onChange={(e) =>
                        setPreviewOptions((prev) => ({ ...prev, shadowDistance: Number(e.target.value) / 100 }))
                      }
                      className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer dark:bg-gray-700"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={previewPhase === 'generating'}
                onClick={async () => {
                  setPreviewPhase('generating');
                  const result = await downloadIronedPreview(patternData, patternDims, previewOptions);
                  setPreviewPhase(result === 'error' ? 'error' : 'ready');
                }}
                className="inline-flex min-h-[40px] w-full items-center justify-center rounded-lg border border-blue-300 text-xs text-blue-600 transition-colors hover:bg-blue-50 disabled:opacity-60 dark:border-blue-700 dark:text-blue-300 dark:hover:bg-blue-500/10"
              >
                {previewPhase === 'generating' ? '正在生成烫豆预览图…' : '生成并下载预览图'}
              </button>
              {previewPhase === 'ready' && (
                <p className="text-xs text-green-600 dark:text-green-400">
                  预览图已生成并已下载；没看到文件可再点一次「生成并下载预览图」。
                </p>
              )}
              {previewPhase === 'error' && (
                <p className="text-xs text-red-600 dark:text-red-400">
                  烫豆预览图生成失败，请稍后重试。
                </p>
              )}
            </div>
          </div>
          
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-200 rounded-lg transition-colors"
            >
              取消
            </button>
            <button
              onClick={() => handleSave('data')}
              className="px-4 py-2 bg-white hover:bg-gray-50 dark:bg-gray-800 dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
            >
              导出源数据
            </button>
            <button
              onClick={onOpenCheckIn}
              className="px-4 py-2 bg-white hover:bg-gray-50 dark:bg-gray-800 dark:hover:bg-gray-700 border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-200 rounded-lg transition-colors"
            >
              作品打卡
            </button>
            <button
              onClick={() => handleSave('pattern')}
              className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white rounded-lg transition-colors"
            >
              生成图纸
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default DownloadSettingsModal;
export { gridLineColorOptions }; 
