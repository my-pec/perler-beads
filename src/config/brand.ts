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
   * 现在 name 是品牌、product 是品类，页脚读作「豆阁 · 拼豆图纸生成器」。
   *
   * 2026-10-31 改名「豆格 → 豆阁」，留一段事实给以后的人：
   * 同品类已有一个「豆格」（idouge.com，信阳维视云科技，豫ICP备2026004446号-3，
   * 已上架 App Store 与小程序），名字撞了。改成"豆阁"是老板拍板的决定，
   * 风险当时讲清楚过：两字同音 dòu-gé，商标近似判定看音形义，换字不改读音，
   * 搜索和口传也仍会被归到"豆格"那一边。第 9/42/35 类的正式商标检索还没做。
   * 有一点能证明不是攀附：本项目当初参照的是七卡瓦（perlerbeads.zippland.com），
   * 代码与文档里没有任何 idouge / pixbean / 豆格工坊 的痕迹，git 历史可查。
   */
  name: '豆阁',

  /** 副标题 / 品类词（页面副标题、导出图纸、页脚） */
  product: '拼豆图纸生成器',

  /** 版本后缀，例如「竖屏版」；留空则不显示 */
  edition: '',

  /** 一句话 slogan */
  tagline: '让像素创意属于每一个人',

  /** 导出图纸底部来源说明（留空则不绘制） */
  sourceNote: '豆阁 · pindou.showai.online',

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

  /* ───────────────── SEO / 分享卡片文案 ─────────────────
     集中在这里的原因同本文件顶部注释：品牌文案只此一处。
     各路由自己的 title/description 在 src/lib/seo.ts 的调用点上传，
     但模板串、OG 站点名这类全站共用的必须读这里的字段，不许写进 layout。 */

  /** 搜索结果摘要 / 分享卡片描述：一句话，控制在 80 字内，不堆关键词 */
  description:
    '上传照片一键生成拼豆图纸：自动像素化、匹配品牌色号、逐格标注色号与豆数，支持导出打印，也能照着摆完一整张。',

  /**
   * keywords meta。Google 明确不使用它，百度权重也极低，
   * 留着主要是给国内站长工具一个交代，以及承载从 <title> 摘掉的英文品类词。
   */
  keywords: ['拼豆图纸生成器', '拼豆底稿', '像素画生成器', 'perler beads pattern', 'hama 拼豆图纸', '豆阁'],

  /**
   * 全站默认分享图。由 `node scripts/make-og-image.cjs` 生成 ——
   * 当前产物是 .jpg 而不是 .png：PNG 量化后仍 111KB，超过微信抓图的 100KB 安全线，
   * 脚本自动退到 JPEG 81.5KB。**换格式必须同步改这里**，否则 og:image:type 与真实编码不一致。
   */
  ogImage: '/og-default.jpg',
  ogImageType: 'image/jpeg',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  ogImageAlt: '豆阁 · 拼豆图纸生成器：上传照片，一键生成像素画拼豆底稿',

  /** OG 用下划线（zh_CN），schema.org 用连字符（zh-CN），两者不能共用一个字段 */
  ogLocale: 'zh_CN',
  inLanguage: 'zh-CN',

  /** sitemap 的 lastModified / JSON-LD 的 dateModified：内容没实质变化就别改，改了全站一起动 */
  seoUpdatedAt: '2026-10-28',

  /**
   * 各站长平台的站点验证 token（PRELAUNCH SEO-07 / 决策 D-7）。
   * 留空字符串时 Next 不会输出对应标签，所以可以先合代码、拿到 token 再填。
   */
  siteVerification: {
    google: '',
    bing: '',
    baidu: '',
    yandex: '',
    /**
     * 其余引擎的验证标签：**键是 meta 的 name，值是 content**。
     *
     * 为什么做成自由映射、而不是像上面那样一个个加具名字段：
     * 搜狗 / 360 / 神马 / 头条给的标签名各家都不一样，而且几年就换一次，
     * 把别人的命名硬编码成我们的字段，等于给自己挖一个「平台一改名就失效」的坑。
     * 平台生成什么 name，原样贴进来就行；值留空会被整条跳过。
     *
     * 2026-11 已知的写法（**以平台实际给的代码为准**，这里只是备忘）：
     *   'sogou_site_verification'      搜狗（zz.sogou.com）
     *   '360-site-verification'        360 搜索（zhanzhang.so.com）
     *   'shenma-site-verification'     神马（zhanzhang.sm.cn）
     *   'bytedance-verification-code'  头条搜索（zhanzhang.toutiao.com）
     */
    other: {} as Record<string, string>,
  },

  /** 页面底部的外链，留空数组即完全不渲染（当前不展示任何外链） */
  sourceLinks: [] as { label: string; href: string }[],

  /** 页面底部额外外链，留空数组即可完全去掉 */
  extraLinks: [] as { label: string; href: string }[],

  /** 是否显示“专业工作台”引导弹窗（默认关闭） */
  showProWorkbenchModal: false,

  /** 是否显示作者赞赏入口。开着的是微信赞赏码（public/donation-qr.png），不接任何支付 */
  showDonation: true,
};
