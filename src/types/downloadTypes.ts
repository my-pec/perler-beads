// 下载网格的选项类型定义
export type DownloadAction = 'pattern' | 'data';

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
};
