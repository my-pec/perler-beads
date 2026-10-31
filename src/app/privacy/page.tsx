import Link from 'next/link';
import { brand } from '@/config/brand';
import { pageSeo } from '@/lib/seo';

/**
 * 原来这里手写的是 `隐私政策 | ${brand.name}`。根 layout 加了 title.template
 * （`%s | 品牌名`）之后，那个手写的后缀会被再拼一次，渲染成「隐私政策 | 豆阁 | 豆阁」。
 * 改走 pageSeo 只给短标题，后缀交给模板统一处理。
 */
export const metadata = pageSeo({
  title: '隐私政策',
  description: `${brand.name}（${brand.product}）的隐私政策：我们收集哪些信息、如何保存、以及你如何查阅与删除。`,
  path: '/privacy',
});

/**
 * 隐私政策页。
 *
 * 写的是**代码里真实的行为**（逐项对着实现核对过），不是套模板：
 *  · 图片只在本机处理 —— 因为所有像素化都在浏览器 canvas 里做，后端没有接收图片的接口
 *  · 云端图纸存的是「色号网格 JSON」，不是原图
 *  · 登录失败会记邮箱与 IP 用于限流，窗口外的行会被清掉
 *  · 没有接任何第三方统计/广告 SDK，只有一份自建的匿名功能统计
 *    （模块停留时长 + 动作计数，不含图片、账号、IP，180 天自动删）
 *
 * 法规依据：《个人信息保护法》《网络数据安全管理条例》要求处理者
 * 明示处理目的、方式、种类、保存期限，并提供查阅、更正、删除与注销的途径。
 */

interface Section {
  title: string;
  body: React.ReactNode;
}

const SECTIONS: Section[] = [
  {
    title: '一、一句话总结',
    body: (
      <>
        <p>
          {brand.name}是一个<strong>在你自己浏览器里完成图片处理</strong>的拼豆图纸生成器。
          你上传的图片<strong>不会上传到我们的服务器</strong>——它从头到尾只留在你的设备上。
          只有当你主动注册账号并保存图纸时，我们才会收到极少量必要的信息。
        </p>
      </>
    ),
  },
  {
    title: '二、不注册账号时',
    body: (
      <>
        <p>
          你可以完全不注册就使用全部核心功能（上传图片、出图、预览、导出）。
          这种情况下<strong>我们不会收到你的任何个人信息</strong>，服务器只会在访问时记录
          Cloudflare 平台层面的常规日志（IP、时间、路径），用于安全和故障排查。
        </p>
      </>
    ),
  },
  {
    title: '三、你的图片是怎么处理的',
    body: (
      <>
        <p>
          图片的解码、切块取色、颜色映射、预览渲染、导出，<strong>全部在你的浏览器内完成</strong>。
          我们没有任何接口接收图片文件，也没有存储图片的位置。
        </p>
        <p>
          唯一会让图纸数据离开你设备的动作是<strong>你主动点「保存到云端」或「分享到画廊」</strong>。
          此时上传的是<strong>色号网格数据</strong>（每个格子是哪个色号、第几行第几列），
          <strong>不是你的原始照片</strong>。原始照片始终留在本机。
        </p>
      </>
    ),
  },
  {
    title: '四、注册账号时我们会收到什么',
    body: (
      <>
        <ul>
          <li>
            <strong>邮箱地址</strong> —— 作为账号标识与登录凭据。
          </li>
          <li>
            <strong>密码的哈希值</strong> —— 用 PBKDF2-SHA256（10 万次迭代、随机盐）单向计算。
            我们<strong>不保存、也无法还原你的明文密码</strong>。
          </li>
          <li>
            <strong>昵称</strong>（选填）—— 仅用于界面显示与作品署名。
          </li>
          <li>
            <strong>登录失败记录</strong> —— 邮箱与访问 IP，仅用于防止暴力猜密码。
            记录只保留 10 分钟窗口，超期的会在后续请求中被自动清除。
          </li>
          <li>
            <strong>你主动保存的云端图纸</strong> —— 色号网格数据、图纸名称、尺寸、缩略图。
          </li>
        </ul>
        <p>
          我们<strong>不收集</strong>：真实姓名、身份证号、手机号、地理位置、通讯录、相册、
          设备指纹、剪贴板、你的其它浏览记录。
        </p>
        <p>
          另外，你<strong>提交反馈时（不需要登录，游客也能提交）</strong>，我们会保存：
          反馈内容、你<strong>选填</strong>的邮箱（只在希望被回复时填写）、提交时所在的页面地址、
          浏览器标识（User-Agent，用于定位兼容性问题）、提交 IP（<strong>仅用于防止脚本刷屏</strong>，
          10 分钟内超过 5 条会暂时拒绝）。
          如果你<strong>主动附了截图</strong>，截图会先在浏览器里压缩（最长边 1400 像素）再上传，
          最多 3 张，和反馈内容一起保存。
          反馈内容与截图<strong>只有管理员能看到，不会公开</strong>，也不会展示给其他用户。
        </p>
      </>
    ),
  },
  {
    title: '五、浏览器本地保存了什么',
    body: (
      <>
        <p>
          为了让你下次打开还能接着用，以下数据保存在你浏览器的 localStorage /
          sessionStorage 里，<strong>不会自动上传</strong>：
        </p>
        <ul>
          <li>登录凭据（JWT 令牌，用于保持登录状态，最长 30 天）</li>
          <li>你的色板选择、库存记录、水印设置、导出署名</li>
          <li>未保存的草稿（刷新后提示是否恢复）</li>
        </ul>
        <p>
          这些内容你可以随时用浏览器「清除网站数据」删掉，删除后不影响你已经导出的图纸。
        </p>
      </>
    ),
  },
  {
    title: '六、我们不做的事',
    body: (
      <>
        <ul>
          <li>
            <strong>没有第三方统计或广告 SDK</strong>：页面不加载 Google Analytics、百度统计、
            友盟、Clarity 之类的脚本，也不做用户画像。
          </li>
          <li>
            <strong>有一份自建的匿名使用统计</strong>：只记录「哪个功能待了多久、点了几个动作」
            （例如「拼豆模块 12 分钟、导出 1 次」），用来判断该先改进哪里。
            不含图片内容、不含账号、不存 IP、不用 Cookie，也不做跨站追踪——保留期限见第八节。
          </li>
          <li>
            <strong>不出售、不出租、不交换</strong>你的个人信息。
          </li>
          <li>
            <strong>不会把你的图纸或邮箱用于任何营销推送</strong>。
          </li>
          <li>
            <strong>不用你的作品训练任何模型</strong>。
          </li>
        </ul>
      </>
    ),
  },
  {
    title: '七、数据存放在哪里、谁在托管',
    body: (
      <>
        <p>
          账号、图纸与订单数据存放在 <strong>Cloudflare</strong>（Pages / Workers / D1 数据库），
          服务区域为<strong>亚太区</strong>。Cloudflare 是境外服务商，
          因此你的账号信息<strong>可能被存储于你所在国家或地区之外</strong>。
          如果你不接受这一点，可以不注册账号——不注册也能使用全部出图与导出功能。
        </p>
        <p>
          除法律要求或为保护本站与用户安全所必需，我们不会把数据提供给其它第三方。
        </p>
      </>
    ),
  },
  {
    title: '八、保存多久',
    body: (
      <>
        <ul>
          <li>
            <strong>账号信息</strong>：直到你主动注销账号。
          </li>
          <li>
            <strong>云端图纸</strong>：直到你删除该图纸或注销账号。
          </li>
          <li>
            <strong>登录失败记录</strong>：10 分钟窗口，过期自动清除。
          </li>
          <li>
            <strong>匿名使用统计</strong>：保留 <strong>180 天</strong>，到期自动删除。
            它只含匿名的模块时长与动作计数（不含图片、账号、IP），
            删掉之后也无法再关联到任何具体的人。
          </li>
          <li>
            <strong>订单记录</strong>：交易事实按法律法规要求的期限保留，
            但注销账号时会<strong>抹去与个人身份关联的字段</strong>（邮箱、用户 ID），
            只留下不含个人信息的交易流水。
          </li>
        </ul>
      </>
    ),
  },
  {
    title: '九、你的权利',
    body: (
      <>
        <p>依据《个人信息保护法》，你对你的个人信息享有以下权利：</p>
        <ul>
          <li>
            <strong>查阅与复制</strong>：登录后可在账号菜单看到当前权益与已保存图纸。
          </li>
          <li>
            <strong>更正</strong>：可修改昵称；如需修改邮箱，请通过下方联系方式提出。
          </li>
          <li>
            <strong>删除</strong>：可以逐张删除云端图纸，或直接注销账号一次性删除全部数据。
          </li>
          <li>
            <strong>撤回同意</strong>：注销账号即视为撤回对账号相关处理的同意。
          </li>
          <li>
            <strong>注销账号</strong>：见下一节。
          </li>
        </ul>
      </>
    ),
  },
  {
    title: '十、怎么注销账号',
    body: (
      <>
        <p>
          登录后点开右上角账号菜单 → <strong>注销账号</strong> → 输入当前密码确认即可。
          <strong>注销立刻生效、不可撤销</strong>。
        </p>
        <p>注销时会一并删除：</p>
        <ul>
          <li>你的账号（邮箱、密码哈希、昵称）</li>
          <li>你保存在云端的所有图纸</li>
          <li>你的会员权益记录</li>
        </ul>
        <p>
          订单流水会以<strong>不含个人信息</strong>的形式保留（用于对账与法定留存）。
          你提交过的<strong>反馈会解除与账号的关联</strong>（保留内容是为了追溯已修复的问题，
          且只有管理员可见）。如果你希望连反馈一起删除，可以用注册邮箱写信提出。
          已经导出到你本地的图片、图纸与分享出去的链接不受影响。
        </p>
        <p>
          如果无法登录（例如忘记密码），可以用注册邮箱写信给
          <a href={`mailto:${brand.contactEmail}`}>{brand.contactEmail}</a>{' '}
          申请注销，我们核实后会处理。
        </p>
      </>
    ),
  },
  {
    title: '十一、未成年人',
    body: (
      <>
        <p>
          本站不面向 14 周岁以下儿童单独提供服务。若你是未成年人，
          请在监护人同意与指导下使用；需要注册账号时请让监护人知情。
        </p>
      </>
    ),
  },
  {
    title: '十二、政策变更',
    body: (
      <>
        <p>
          本政策如有实质性变更，会更新本页顶部的日期并在站内提示。
          继续使用即表示你接受更新后的政策。
        </p>
      </>
    ),
  },
  {
    title: '十三、联系我们',
    body: (
      <>
        <p>
          与个人信息相关的任何问题、请求或投诉，请写信至：
          <a href={`mailto:${brand.contactEmail}`}>{brand.contactEmail}</a>
        </p>
        <p>我们会在 15 个工作日内答复。</p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <main className="min-h-dvh bg-white px-5 py-10 sm:px-6 sm:py-14 dark:bg-gray-900">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1 text-sm text-gray-500 transition hover:text-pink-500 dark:text-gray-400"
        >
          ← 回到 {brand.name}
        </Link>

        <h1 className="mt-6 text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
          隐私政策
        </h1>
        <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
          {brand.name} · {brand.product}　最后更新：{brand.policyUpdatedAt}
        </p>

        <div className="mt-8 space-y-8">
          {SECTIONS.map((s) => (
            <section key={s.title}>
              <h2 className="text-base font-semibold text-gray-900 dark:text-gray-100">
                {s.title}
              </h2>
              <div
                className="mt-2 space-y-2 text-sm leading-relaxed text-gray-600 dark:text-gray-300
                  [&_a]:text-pink-600 [&_a]:underline [&_a]:decoration-dotted [&_a]:underline-offset-2
                  dark:[&_a]:text-pink-400
                  [&_li]:relative [&_li]:pl-4 [&_li]:before:absolute [&_li]:before:left-0 [&_li]:before:text-pink-400 [&_li]:before:content-['·']
                  [&_strong]:font-semibold [&_strong]:text-gray-800 dark:[&_strong]:text-gray-100
                  [&_ul]:space-y-1.5"
              >
                {s.body}
              </div>
            </section>
          ))}
        </div>

        <div className="mt-12 border-t border-gray-200 pt-6 text-xs text-gray-400 dark:border-gray-700 dark:text-gray-500">
          <p>
            本政策自 {brand.policyUpdatedAt} 起生效。如与法律法规冲突，以法律法规为准。
          </p>
        </div>
      </div>
    </main>
  );
}
