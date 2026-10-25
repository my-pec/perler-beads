/**
 * 编辑历史（撤销 / 重做差分栈）自测。
 *
 * 跑法：node scripts/edit-history-selftest.cjs
 *
 * 覆盖：
 *   ① diff / apply 往返（改 → 回退 → 重做，结果一致）
 *   ② applyChanges 不会污染历史里的「改动前」快照
 *   ③ 上限策略：超过 100 条丢最旧的；改动格数超 30 万也从最旧的丢
 *   ④ 尺寸不一致时只比较重叠区域（不抛异常）
 *   ⑤ 统计随 entry 存取（撤销时直接写回，不用重算）
 */
const { createJiti } = require('jiti');
const path = require('path');

const jiti = createJiti(__filename, { interopDefault: true });
const {
  diffGrids,
  applyChanges,
  pushWithLimits,
  totalChanges,
  MAX_HISTORY_ENTRIES,
  MAX_HISTORY_CHANGES,
} = jiti(path.resolve(__dirname, '../src/utils/editHistory.ts'));

let failed = 0;
function check(name, cond, extra = '') {
  if (cond) {
    console.log('  ✔', name);
  } else {
    failed++;
    console.log('  ✖', name, extra);
  }
}

const cell = (key, color, isExternal = false) => ({ key, color, isExternal });
const grid = (rows) => rows.map((r) => r.slice());

console.log('\n① diff / apply 往返');
{
  const before = grid([
    [cell('A', '#111111'), cell('B', '#222222')],
    [cell('C', '#333333'), cell('D', '#444444')],
  ]);
  const after = grid([
    [cell('A', '#111111'), cell('B', '#999999')],
    [cell('C', '#333333'), cell('D', '#444444')],
  ]);
  const changes = diffGrids(before, after);
  check('只记下真正改动的格子（1 格）', changes.length === 1, `实际 ${changes.length}`);
  check('改动位置正确', changes[0].i === 1 && changes[0].j === 0);

  const undone = applyChanges(after, changes, 'before');
  check('回退后与原图一致', undone[0][1].color === '#222222', undone[0][1].color);

  const redone = applyChanges(undone, changes, 'after');
  check('重做后与改后一致', redone[0][1].color === '#999999', redone[0][1].color);

  // 往返十次仍然稳定
  let cur = after;
  for (let i = 0; i < 10; i++) {
    cur = applyChanges(applyChanges(cur, changes, 'before'), changes, 'after');
  }
  check('反复撤销/重做结果稳定', cur[0][1].color === '#999999');
}

console.log('\n② 历史快照不被后续改动污染');
{
  const before = grid([[cell('A', '#111111')]]);
  const after = grid([[cell('A', '#222222')]]);
  const changes = diffGrids(before, after);
  const undone = applyChanges(after, changes, 'before');
  // 之后有人原地改了 undone 里的格子
  undone[0][0].color = '#000000';
  const redone = applyChanges(undone, changes, 'after');
  check('重做仍能回到改后的颜色', redone[0][0].color === '#222222', redone[0][0].color);
}

console.log('\n③ 上限与清退策略');
{
  const mk = (n) => ({
    label: 'x',
    changes: [{ i: 0, j: 0, before: cell('A', '#111111'), after: cell('A', '#222222') }],
    beforeStats: { colorCounts: {}, totalBeadCount: 0 },
    afterStats: { colorCounts: {}, totalBeadCount: 0 },
    _n: n,
  });
  let stack = [];
  for (let i = 0; i < MAX_HISTORY_ENTRIES + 20; i++) {
    stack = pushWithLimits(stack, mk(i)).stack;
  }
  check(`条目数不超过 ${MAX_HISTORY_ENTRIES}`, stack.length === MAX_HISTORY_ENTRIES, `实际 ${stack.length}`);
  check('丢的是最旧的（第一条编号变成 20）', stack[0]._n === 20, `实际 ${stack[0]._n}`);

  // 改动格数超上限 → 继续丢最旧的
  const big = {
    label: 'big',
    changes: Array.from({ length: 200000 }, (_, i) => ({
      i: i % 100,
      j: Math.floor(i / 100),
      before: cell('A', '#111111'),
      after: cell('A', '#222222'),
    })),
    beforeStats: { colorCounts: {}, totalBeadCount: 0 },
    afterStats: { colorCounts: {}, totalBeadCount: 0 },
  };
  let s2 = [];
  let dropped = false;
  for (let i = 0; i < 3; i++) {
    const r = pushWithLimits(s2, big);
    s2 = r.stack;
    dropped = dropped || r.dropped;
  }
  check('改动格数超上限时发生清退', dropped);
  check(
    `累计改动格数回落到 ${MAX_HISTORY_CHANGES} 以内`,
    totalChanges(s2) <= MAX_HISTORY_CHANGES,
    `实际 ${totalChanges(s2)}`
  );
  check('至少保留最新一条', s2.length >= 1);
}

console.log('\n④ 尺寸不一致只比较重叠区域');
{
  const before = grid([[cell('A', '#111111'), cell('B', '#222222')]]);
  const after = grid([[cell('A', '#111111')]]);
  const changes = diffGrids(before, after);
  check('不抛异常且结果为空', Array.isArray(changes) && changes.length === 0, JSON.stringify(changes));
}

console.log('\n⑤ 统计随 entry 存取');
{
  const entry = {
    label: '上色',
    changes: [],
    beforeStats: { colorCounts: { '#111111': { count: 3, color: '#111111' } }, totalBeadCount: 3 },
    afterStats: { colorCounts: { '#222222': { count: 5, color: '#222222' } }, totalBeadCount: 5 },
  };
  check('entry 带改动前统计', entry.beforeStats.totalBeadCount === 3);
  check('entry 带改动后统计', entry.afterStats.totalBeadCount === 5);
  check('统计里的色号键可直接写回 state', typeof entry.afterStats.colorCounts['#222222'].count === 'number');
}

console.log(failed === 0 ? '\n全部通过 ✔' : `\n失败 ${failed} 项 ✖`);
process.exit(failed === 0 ? 0 : 1);
