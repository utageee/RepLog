/* =========================================================
   weight-analytics.js の自動テスト（Node.js で実行）
   実行方法:  node tests/weight-analytics.test.js
   テスト用の体重データだけを使います（実際の記録は使いません）。
   ========================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

require(path.join(__dirname, '..', 'js', 'weight-analytics.js'));
const W = globalThis.RepLogWeightAnalytics;

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// テスト用の記録を作る
const e = (date, weight) => ({ id: 'id-' + date, date, weight, createdAt: 'x', updatedAt: 'x' });

test('週の始まり（月曜）：月〜日は同じ週、次の月曜から別の週', () => {
  // 2026-12-28 は月曜、2027-01-03 は日曜
  assert.equal(W.getWeekStart('2026-12-28'), '2026-12-28');
  assert.equal(W.getWeekStart('2026-12-31'), '2026-12-28');
  assert.equal(W.getWeekStart('2027-01-03'), '2026-12-28'); // 日曜は前の月曜の週
  assert.equal(W.getWeekStart('2027-01-04'), '2027-01-04'); // 次の月曜
  assert.equal(W.getWeekStart('2026-12-27'), '2026-12-21'); // 前の日曜
});

test('週の始まり：月末・うるう年もずれない', () => {
  assert.equal(W.getWeekStart('2028-03-01'), '2028-02-28'); // 2028年はうるう年（2/29あり）
  assert.equal(W.getWeekStart('2026-03-01'), '2026-02-23');
});

test('日別：古い順に並べ、壊れた記録は使わない', () => {
  const entries = [
    e('2026-12-30', 65.1), null, e('2026-12-28', 65.4),
    { date: '2026-12-29', weight: '65' }, { date: '12/31', weight: 65 }, { date: '2026-12-31', weight: 0 },
    e('2026-11-03', 67)
  ];
  assert.deepEqual(W.buildDailySeries(entries), [
    { date: '2026-11-03', value: 67 },
    { date: '2026-12-28', value: 65.4 },
    { date: '2026-12-30', value: 65.1 }
  ]);
});

test('日別：記録がない・配列でないときは空', () => {
  assert.deepEqual(W.buildDailySeries([]), []);
  assert.deepEqual(W.buildDailySeries(undefined), []);
  assert.deepEqual(W.buildWeeklyAverages(null), []);
});

test('日別：同じ日付が複数あればその日の平均（通常は起きない）', () => {
  assert.deepEqual(W.buildDailySeries([e('2026-12-01', 65), e('2026-12-01', 66)]), [{ date: '2026-12-01', value: 65.5 }]);
});

test('週平均：記録した日だけで平均し、記録のない日を0として数えない', () => {
  // 12/28(月) 65.0・12/30(水) 65.6・1/3(日) 65.3 → (65.0+65.6+65.3)÷3 = 65.3
  const weeks = W.buildWeeklyAverages([e('2026-12-28', 65), e('2026-12-30', 65.6), e('2027-01-03', 65.3)]);
  assert.deepEqual(weeks, [{ weekStart: '2026-12-28', weekEnd: '2027-01-03', value: 65.3, days: 3 }]);
});

test('週平均：年をまたぐ週もまとめて1週（12/28〜1/3）', () => {
  const weeks = W.buildWeeklyAverages([e('2026-12-31', 64.8), e('2027-01-01', 65.2)]);
  assert.equal(weeks.length, 1);
  assert.equal(weeks[0].weekStart, '2026-12-28');
  assert.equal(weeks[0].value, 65);
});

test('週平均：日曜と次の月曜は別の週', () => {
  const weeks = W.buildWeeklyAverages([e('2027-01-03', 65), e('2027-01-04', 66)]);
  assert.deepEqual(weeks.map((w) => [w.weekStart, w.value, w.days]), [['2026-12-28', 65, 1], ['2027-01-04', 66, 1]]);
});

test('週平均：記録が1日もない週は結果に入れない（0kgの点を作らない）', () => {
  // 12/7の週と12/21の週に記録。12/14の週は記録なし
  const weeks = W.buildWeeklyAverages([e('2026-12-08', 66), e('2026-12-22', 65)]);
  assert.deepEqual(weeks.map((w) => w.weekStart), ['2026-12-07', '2026-12-21']);
  assert.ok(weeks.every((w) => w.value > 0));
});

test('週平均：1日だけの週はその日の値がそのまま平均', () => {
  assert.equal(W.buildWeeklyAverages([e('2026-12-09', 65.7)])[0].value, 65.7);
});

test('週平均：小数の誤差が出ず、小数第1位に正しく四捨五入する', () => {
  // 65.1 と 65.8 の平均は 65.45 → 65.5
  // （普通に小数で (65.1+65.8)÷2 を計算して丸めると、誤差のせいで 65.4 になってしまう）
  assert.equal(W.buildWeeklyAverages([e('2026-12-07', 65.1), e('2026-12-08', 65.8)])[0].value, 65.5);
  // 65.1 と 65.2 の平均は 65.15 → 65.2
  assert.equal(W.buildWeeklyAverages([e('2026-12-07', 65.1), e('2026-12-08', 65.2)])[0].value, 65.2);
  // 65.0・65.0・65.1 の平均は 65.0333… → 65.0
  assert.equal(W.buildWeeklyAverages([e('2026-12-07', 65), e('2026-12-08', 65), e('2026-12-09', 65.1)])[0].value, 65);
  // 0.1 + 65.2 のような誤差を含む値でも正しく扱う
  assert.equal(W.buildDailySeries([e('2026-12-07', 0.1 + 65.2)])[0].value, 65.3);
});

test('週平均：複数週は古い順', () => {
  const weeks = W.buildWeeklyAverages([e('2027-01-05', 64.5), e('2026-12-01', 67), e('2026-12-29', 65)]);
  assert.deepEqual(weeks.map((w) => w.weekStart), ['2026-11-30', '2026-12-28', '2027-01-04']);
});

test('受け取った記録の配列を書き換えない', () => {
  const entries = [e('2026-12-30', 65.1), e('2026-12-28', 65.4)];
  const copy = JSON.stringify(entries);
  W.buildDailySeries(entries);
  W.buildWeeklyAverages(entries);
  assert.equal(JSON.stringify(entries), copy);
});

(async () => {
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log('✓ ' + t.name);
    } catch (error) {
      failed++;
      console.log('✗ ' + t.name);
      console.log('   ' + error.message);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} 件成功`);
  process.exitCode = failed > 0 ? 1 : 0;
})();
