import Link from 'next/link';
import type { Metadata } from 'next';
import { brand } from '@/config/brand';

/**
 * 404 页不参与收录。
 *
 * 只在 HTML 层面声明 noindex，**没有**在 robots.txt 里 Disallow `/404` ——
 * 屏蔽即不抓取，爬虫不抓就读不到这行 noindex，robots 反而会把一个明确的信号变成盲区。
 * 静态导出下这个导出会不会真的进 out/404.html 待 SEO-05 实测。
 */
export const metadata: Metadata = {
  title: '页面不存在',
  description: `你要找的页面在 ${brand.name} 上不存在，可能是链接过期或地址输错了。`,
  robots: { index: false, follow: true },
};

/** 用 5×7 点阵拼出 404，呼应拼豆主题（5×5 的「4」在圆点渲染下难以辨认） */
const GLYPHS: Record<string, string[]> = {
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '0': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
};

const DOT_ROWS: string[] = [0, 1, 2, 3, 4, 5, 6].map((r) =>
  '404'
    .split('')
    .map((ch) => GLYPHS[ch][r])
    .join('.')
);

/** 三个字符各用一种品牌色，比随机杂色更清晰 */
const DOT_COLORS = ['bg-orange-400', 'bg-pink-400', 'bg-violet-400'];

export default function NotFound() {
  return (
    <main
      className="flex min-h-dvh flex-col items-center justify-center bg-gray-50 px-6 py-16 text-center dark:bg-gray-900"
      style={{ paddingTop: 'max(4rem, env(safe-area-inset-top))', paddingBottom: 'max(4rem, env(safe-area-inset-bottom))' }}
    >
      <div className="flex flex-col items-center gap-8">
        {/* 点阵 404 */}
        <div
          className="grid gap-1"
          style={{ gridTemplateColumns: `repeat(${DOT_ROWS[0].length}, minmax(0, 1fr))` }}
          aria-hidden="true"
        >
          {DOT_ROWS.flatMap((row, r) =>
            row.split('').map((ch, c) =>
              ch === '#' ? (
                <span
                  key={`${r}-${c}`}
                  className={`h-2.5 w-2.5 rounded-full sm:h-3 sm:w-3 ${
                    DOT_COLORS[c < 6 ? 0 : c < 12 ? 1 : 2]
                  }`}
                />
              ) : (
                <span key={`${r}-${c}`} className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
              )
            )
          )}
        </div>

        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
            这个页面拼不出来
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-gray-500 dark:text-gray-400">
            你要找的地址不存在，可能是链接输错了，或者作品已经被作者删除。
            <br className="hidden sm:block" />
            回到首页重新开始吧，你之前的图纸不会受影响。
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/"
            className="rounded-xl bg-orange-500 px-8 py-3 text-sm font-semibold text-white transition hover:bg-orange-600"
          >
            回到首页
          </Link>
          <Link
            href="/gallery"
            className="rounded-xl border border-gray-200 bg-white px-8 py-3 text-sm font-semibold text-gray-700 transition hover:border-pink-300 hover:text-pink-600 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:border-pink-500"
          >
            看看社区画廊
          </Link>
        </div>

        <p className="pt-4 text-xs text-gray-400 dark:text-gray-500">
          {brand.name} · {brand.tagline}
        </p>
      </div>
    </main>
  );
}
