// 下载网格的选项类型定义
export type DownloadAction = 'pattern' | 'data';

/** 水印样式：平铺（斜向重复铺满）/ 浮雕（居中雕刻感） */
export type WatermarkType = 'tile' | 'emboss';

export type WatermarkConfig = {
  /** 是否绘制水印 */
  enabled: boolean;
  /** 水印样式 */
  type: WatermarkType;
  /** 水印文字 */
  text: string;
};

export type GridDownloadOptions = {
  showGrid: boolean;
  gridInterval: number;
  showCoordinates: boolean;
  showCellNumbers: boolean;
  gridLineColor: string;
  includeStats: boolean;
  exportCsv: boolean; // 兼容旧调用；新界面改用「导出源数据」按钮
  /** 作者署名，画在图纸标题栏副标题里 */
  authorName?: string;
  /** 水平镜像（不影响画布内容，只影响导出结果） */
  mirrorHorizontal?: boolean;
  /** 是否绘制来源水印；默认 true，兼容旧调用 */
  showWatermark?: boolean;
  /** 图纸上的可视水印（平铺 / 浮雕 + 自定义文字） */
  watermark?: WatermarkConfig;
};
