/**
 * 品牌与部署配置
 *
 * 上游项目：七卡瓦 拼豆底稿生成器（AGPL-3.0）
 * 上线自有域名/产品前，只需修改本文件即可完成品牌替换。
 * 注意：AGPL-3.0 要求保留原始版权声明，并在网络服务场景下向用户提供完整源码。
 */

export const brand = {
  /** 主品牌名（页面大标题、页脚、导出图纸标题栏） */
  name: '拼豆图纸生成器',

  /** 副标题 / 产品名（页面副标题、导出图纸） */
  product: '拼豆底稿生成器',

  /** 版本后缀，例如「竖屏版」；留空则不显示 */
  edition: '',

  /** 一句话 slogan */
  tagline: '让像素创意属于每一个人',

  /** 导出图纸底部来源说明（留空则不绘制） */
  sourceNote: '拼豆图纸生成器 · pindou.showai.online',

  /** 导出图纸中是否绘制二维码（默认关闭，避免误用作者/第三方二维码） */
  showQrInExport: false,

  /** 导出图纸中二维码图片地址（showQrInExport 为 true 时生效） */
  qrImageSrc: '/website_qrcode.png',

  /** 站点地址（用于导出图纸/完成卡片上的署名） */
  siteUrl: 'https://pindou.showai.online',

  /** 页面底部的开源与源码链接（AGPL 源码提供方式之一） */
  sourceLinks: [
    { label: '开源仓库（上游 AGPL-3.0）', href: 'https://github.com/Zippland/perler-beads' },
  ],

  /** 页面底部额外外链，留空数组即可完全去掉 */
  extraLinks: [] as { label: string; href: string }[],

  /** 是否显示“专业工作台”引导弹窗（默认关闭） */
  showProWorkbenchModal: false,

  /** 是否显示作者捐赠入口（默认关闭） */
  showDonation: false,
};

/** AGPL-3.0 版权声明（必须保留） */
export const licenseNotice = '本项目基于 AGPL-3.0 开源协议发布';
