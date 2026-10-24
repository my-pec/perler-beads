/**
 * 一次性打补丁脚本：把七卡瓦旧版改造成「可自有部署」的形态。
 * 用法：node scripts/apply-selfhost-patch.cjs
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const apply = (rel, fn) => {
  const p = path.join(root, rel);
  const before = fs.readFileSync(p, 'utf8');
  const after = fn(before);
  if (after === before) {
    console.log('  ! 未发生变化:', rel);
    return;
  }
  fs.writeFileSync(p, after);
  console.log('  ✓ 已修改:', rel);
};

const must = (src, pattern, label) => {
  if (!pattern.test(src)) {
    console.log('  ✗ 未匹配到片段:', label);
    process.exitCode = 1;
  }
};

// ---------- page.tsx ----------
apply('src/app/page.tsx', (src) => {
  // 1) 引入品牌配置
  must(src, /import DownloadSettingsModal/m, 'import 锚点');
  src = src.replace(
    /import DownloadSettingsModal, \{ gridLineColorOptions \} from '\.\.\/components\/DownloadSettingsModal';/,
    "import DownloadSettingsModal, { gridLineColorOptions } from '../components/DownloadSettingsModal';\nimport { brand, licenseNotice } from '../config/brand';"
  );

  // 2) 默认颜色合并阈值：Oklab 距离 ×100 的语义下，30 会把照片压成 4 色
  must(src, /useState<number>\(30\)/, '阈值默认值');
  src = src.replace(
    /const \[similarityThreshold, setSimilarityThreshold\] = useState<number>\(30\);\r?\n(\s*)const \[similarityThresholdInput, setSimilarityThresholdInput\] = useState<string>\("30"\);/,
    "const [similarityThreshold, setSimilarityThreshold] = useState<number>(0);\r\n$1const [similarityThresholdInput, setSimilarityThresholdInput] = useState<string>(\"0\");"
  );

  // 3) 弹窗改为可配置 + 删除强制跳转
  must(src, /强制显示专业工作台弹窗/, '弹窗/跳转片段');
  src = src.replace(
    /  \/\/ 强制显示专业工作台弹窗[\s\S]*?\}, \[\]\); \/\/ 只在组件首次挂载时执行\r?\n/,
    [
      '  // 上游版本在这里做了两件事，自有部署下都已处理：',
      '  // 1) 每次进入页面强制弹出“专业工作台已上线”引导弹窗（现由 brand.showProWorkbenchModal 控制）',
      '  // 2) 非 localhost 主机名强制 window.location.replace 到 perlerbeadsold.zippland.com',
      '  //    —— 自有域名部署会把用户全部导走，故已删除。',
      '  useEffect(() => {',
      '    if (brand.showProWorkbenchModal) {',
      '      setShowDesktopModal(true);',
      '    }',
      '  }, []);',
      ''
    ].join('\r\n')
  );

  // 4) 头部品牌名 / 产品名
  must(src, /七卡瓦\r?\n/, '头部品牌名');
  src = src.replace(/\n(\s*)七卡瓦\r?\n/, '\n$1{brand.name}\r\n');
  src = src.replace(/\n(\s*)拼豆底稿生成器\r?\n(\s*)<span className="text-xs font-normal text-gray-400 dark:text-gray-500 tracking-widest ml-1 align-middle">竖屏版<\/span>/,
    '\n$1{brand.product}\r\n$2{brand.edition && <span className="text-xs font-normal text-gray-400 dark:text-gray-500 tracking-widest ml-1 align-middle">{brand.edition}</span>}');

  // 5) 链接行：改为源码 / 附加外链
  must(src, /链接行：专业工作台/, '链接行');
  src = src.replace(
    /\s*\{\/\* 链接行：专业工作台· 小红书 · GitHub \*\/[\s\S]*?\n(\s*)<\/div>\r?\n(\s*)\{\/\* 来源提示 \*\/\}/,
    [
      '',
      '          {/* 链接行：开源源码（AGPL-3.0 源码提供义务）+ 可配置外链 */}',
      '          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 text-xs">',
      '            {[...brand.sourceLinks, ...brand.extraLinks].map((link) => (',
      '              <a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 font-medium transition-colors">',
      '                {link.label}',
      '              </a>',
      '            ))}',
      '          </div>',
      '          {/* 来源提示 */}'
    ].join('\r\n')
  );

  // 6) 页脚：捐赠入口可配置，版权行改为品牌 + 许可证声明
  must(src, /请作者喝一杯奶茶/, '捐赠按钮');
  src = src.replace(
    /\s*\{\/\* Donation button styles are likely fine \*\/\}\r?\n(\s*)<button[\s\S]*?<\/button>\r?\n/,
    [
      '',
      '        {brand.showDonation && (',
      '        <button',
      '          onClick={() => setIsDonationModalOpen(true)}',
      '          className="mb-5 px-6 py-2.5 bg-gradient-to-r from-pink-500 to-rose-500 text-white rounded-full shadow-lg transition-all duration-300 hover:shadow-xl hover:translate-y-[-2px] flex items-center justify-center mx-auto"',
      '        >',
      '          <span>请作者喝一杯奶茶</span>',
      '        </button>',
      '        )}',
      ''
    ].join('\r\n')
  );
  src = src.replace(
    /七卡瓦 拼豆底稿生成器 &copy; \{new Date\(\)\.getFullYear\(\)\}/,
    '{brand.name} {brand.product} &copy; {new Date().getFullYear()} &middot; {licenseNotice}'
  );

  // 7) 大图保护：采样前把原图缩到 2000px 以内，避免超大照片卡死浏览器
  must(src, /originalCanvas\.width = img\.width; originalCanvas\.height = img\.height;/, '原图画布赋值');
  src = src.replace(
    /      originalCanvas\.width = img\.width; originalCanvas\.height = img\.height;\r?\n      pixelatedCanvas\.width = outputWidth; pixelatedCanvas\.height = outputHeight;\r?\n      console\.log\(`Canvas dimensions: Original \$\{img\.width\}x\$\{img\.height\}, Output \$\{outputWidth\}x\$\{outputHeight\}`\);\r?\n\r?\n      originalCtx\.drawImage\(img, 0, 0, img\.width, img\.height\);/,
    [
      '      // 大图保护：采样用的画布最长边限制为 2000px，避免超大照片占用过多内存导致页面卡死',
      '      const MAX_SAMPLE_SIZE = 2000;',
      '      const sampleScale = Math.min(1, MAX_SAMPLE_SIZE / Math.max(img.width, img.height));',
      '      const sampleWidth = Math.max(1, Math.round(img.width * sampleScale));',
      '      const sampleHeight = Math.max(1, Math.round(img.height * sampleScale));',
      '      originalCanvas.width = sampleWidth; originalCanvas.height = sampleHeight;',
      '      pixelatedCanvas.width = outputWidth; pixelatedCanvas.height = outputHeight;',
      '      console.log(`Canvas dimensions: Original ${img.width}x${img.height} (sampled ${sampleWidth}x${sampleHeight}), Output ${outputWidth}x${outputHeight}`);',
      '',
      '      originalCtx.drawImage(img, 0, 0, sampleWidth, sampleHeight);'
    ].join('\r\n')
  );
  src = src.replace(
    /          originalCtx,\r?\n          img\.width,\r?\n          img\.height,/,
    '          originalCtx,\r\n          sampleWidth,\r\n          sampleHeight,'
  );

  // 8) 上传文件大小上限提示
  must(src, /const processFile = \(file: File\) => \{/, 'processFile');
  src = src.replace(
    /  const processFile = \(file: File\) => \{\r?\n/,
    [
      '  const processFile = (file: File) => {',
      '    // 上传体积上限：超过 25MB 直接提示，避免浏览器内存被撑爆',
      '    const MAX_FILE_SIZE = 25 * 1024 * 1024;',
      '    if (file.size > MAX_FILE_SIZE) {',
      '      alert(`图片体积过大（${(file.size / 1024 / 1024).toFixed(1)}MB），请压缩到 25MB 以内再上传。`);',
      '      return;',
      '    }',
      ''
    ].join('\r\n')
  );

  return src;
});

// ---------- imageDownloader.ts：导出图纸的品牌内容 ----------
apply('src/utils/imageDownloader.ts', (src) => {
  must(src, /from '\.\/colorSystemUtils';/, 'import 锚点');
  src = src.replace(
    /import \{ getDisplayColorKey, getColorKeyByHex, ColorSystem \} from '\.\/colorSystemUtils';/,
    "import { getDisplayColorKey, getColorKeyByHex, ColorSystem } from './colorSystemUtils';\nimport { brand } from '../config/brand';"
  );
  // 标题栏品牌名
  must(src, /ctx\.fillText\('七卡瓦', titleStartX, mainTitleY\);/, '标题品牌名');
  src = src.replace(/ctx\.fillText\('七卡瓦', titleStartX, mainTitleY\);/, 'ctx.fillText(brand.name, titleStartX, mainTitleY);');
  // 二维码来源
  must(src, /const secondaryText = '@七卡瓦';/, '副标题');
  src = src.replace(/const secondaryText = '@七卡瓦';/, "const secondaryText = brand.sourceNote;");
  // 统计区水印
  must(src, /const statsWatermarkText = '图纸来源：小红书@七卡瓦';/, '统计水印');
  src = src.replace(/const statsWatermarkText = '图纸来源：小红书@七卡瓦';/, 'const statsWatermarkText = brand.sourceNote;');
  // 二维码图片：默认不绘制
  must(src, /qrCodeImage\.src = '\/website_qrcode\.png';/, '二维码');
  src = src.replace(/qrCodeImage\.src = '\/website_qrcode\.png';/, "qrCodeImage.src = brand.qrImageSrc;");
  return src;
});

// ---------- CompletionCard.tsx ----------
apply('src/components/CompletionCard.tsx', (src) => {
  must(src, /七卡瓦拼豆底稿生成器/, '完成卡片文案');
  src = src.replace(/import /, "import { brand } from '../config/brand';\nimport ", 1);
  src = src.replace(/'七卡瓦拼豆底稿生成器'/g, '`${brand.name}${brand.product}`');
  return src;
});

// ---------- layout.tsx：元信息 + 去掉 Vercel Analytics ----------
apply('src/app/layout.tsx', (src) => {
  must(src, /@vercel\/analytics\/next/, 'analytics import');
  src = src.replace(/import \{ Analytics \} from "@vercel\/analytics\/next";\r?\n/, '');
  src = src.replace(/\s*<Analytics \/>\r?\n/, '\n');
  must(src, /title: "七卡瓦拼豆底稿生成器 \| Perler Beads Generator",/, 'metadata title');
  src = src.replace(
    /title: "七卡瓦拼豆底稿生成器 \| Perler Beads Generator",\r?\n(\s*)description: "[^"]*",/,
    'title: `${brand.name} | Perler Beads Generator`,\n$1description: "上传图片，调整精细度，一键生成像素画图纸，简单实用的像素画生成工具",'
  );
  src = src.replace(
    /import type \{ Metadata, Viewport \} from "next";/,
    'import type { Metadata, Viewport } from "next";\nimport { brand } from "../config/brand";'
  );
  src = src.replace(/title: "拼豆生成器",/, 'title: brand.name,');
  return src;
});

// ---------- manifest.json ----------
apply('public/manifest.json', (src) => {
  src = src.replace(/"name": "[^"]*"/, '"name": "拼豆图纸生成器"');
  src = src.replace(/"short_name": "[^"]*"/, '"short_name": "拼豆图纸"');
  src = src.replace(/"description": "[^"]*"/, '"description": "上传图片一键生成拼豆像素画图纸"');
  return src;
});

console.log('补丁执行完成');
