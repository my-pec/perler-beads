/**
 * 品牌与部署配置
 *
 * 上线自有域名/产品前，只需修改本文件即可完成品牌替换。
 */

export const brand = {
  /**
   * 主品牌名（短名）
   *
   * 两层结构：短品牌名 + 品类词。参考站是「七卡瓦」+「拼豆底稿生成器 2.0」，
   * 我们之前两层都是品类词（「拼豆图纸生成器」+「拼豆底稿生成器」），
   * 所以页脚渲染成「拼豆图纸生成器 拼豆底稿生成器 © 2026」是病句。
   * 现在 name 是品牌、product 是品类，页脚读作「豆格 · 拼豆图纸生成器」。
   */
  name: '豆格',

  /** 副标题 / 品类词（页面副标题、导出图纸、页脚） */
  product: '拼豆图纸生成器',

  /** 版本后缀，例如「竖屏版」；留空则不显示 */
  edition: '',

  /** 一句话 slogan */
  tagline: '让像素创意属于每一个人',

  /** 导出图纸底部来源说明（留空则不绘制） */
  sourceNote: '豆格 · pindou.showai.online',

  /** 导出图纸中是否绘制二维码（默认关闭，避免误用作者/第三方二维码） */
  showQrInExport: false,

  /** 导出图纸中二维码图片地址（showQrInExport 为 true 时生效） */
  qrImageSrc: '/website_qrcode.png',

  /** 站点地址（用于导出图纸/完成卡片上的署名） */
  siteUrl: 'https://pindou.showai.online',

  /**
   * 对外联系邮箱 —— 隐私政策页与账号相关事务会展示它。
   *
   * ⚠️ 上线前请确认这个邮箱真实可用（能收信）。隐私政策里必须给出
   * 有效的联系方式，否则用户无法行使查阅 / 更正 / 删除个人信息的权利。
   */
  contactEmail: 'support@pindou.showai.online',

  /** 隐私政策 / 用户协议的最后更新日期（改内容时同步更新） */
  policyUpdatedAt: '2026-10-27',

  /** 页面底部的外链，留空数组即完全不渲染（当前不展示任何外链） */
  sourceLinks: [] as { label: string; href: string }[],

  /** 页面底部额外外链，留空数组即可完全去掉 */
  extraLinks: [] as { label: string; href: string }[],

  /** 是否显示“专业工作台”引导弹窗（默认关闭） */
  showProWorkbenchModal: false,

  /** 是否显示作者捐赠入口（默认关闭） */
  showDonation: false,
};
