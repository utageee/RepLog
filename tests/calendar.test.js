/* =========================================================
   calendar.js の自動テスト（Node.js で実行）
   実行方法:  node tests/calendar.test.js
   テスト用の筋トレ記録だけを使います（実際の記録は使いません）。
   ========================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// calendar.js は weight-analytics.js の日付の関数を使うので先に読み込む
require(path.join(__dirname, '..', 'js', 'weight-analytics.js'));
require(path.join(__dirname, '..', 'js', 'calendar.js'));
const C = globalThis.RepLogCalendar;

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// テスト用の筋トレ記録を作る
const w = (date, createdAt) => ({
  id: 'id-' + date + (createdAt || ''),
  date,
  exercises: [{ name: 'ベンチプレス', sets: [{ weight: 40, reps: 8 }] }],
  createdAt: createdAt || date + 'T10:00:00.000Z'
});
const weekStarts = (m) => m.weeks.map((wk) => wk.weekStart);

test('トレーニング日：同じ日に複数の記録があっても1日と数える（古い順・重複なし）', () => {
  const workouts = [w('2027-01-05'), w('2027-01-03', 'a'), w('2027-01-05', 'b'), w('2027-01-05', 'c'), w('2027-01-03', 'd')];
  assert.deepEqual(C.getTrainingDates(workouts), ['2027-01-03', '2027-01-05']);
  const month = C.buildMonth(2027, 1, C.getTrainingDates(workouts));
  assert.equal(month.trainingDaysInMonth, 2);
});

test('トレーニング日：壊れた記録や配列でないものは無視して止まらない', () => {
  assert.deepEqual(C.getTrainingDates([null, { date: '1/5' }, { date: 20270105 }, w('2027-01-06')]), ['2027-01-06']);
  assert.deepEqual(C.getTrainingDates(undefined), []);
});

test('月の日数：うるう年の2月も正しい', () => {
  assert.equal(C.daysInMonth(2027, 1), 31);
  assert.equal(C.daysInMonth(2027, 2), 28);
  assert.equal(C.daysInMonth(2028, 2), 29);
  assert.equal(C.daysInMonth(2026, 11), 30);
});

test('月曜始まり：2027年1月（1日が金曜）は前月末の月曜12/28から始まり、5週', () => {
  const m = C.buildMonth(2027, 1, []);
  assert.deepEqual(weekStarts(m), ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
  const first = m.weeks[0].days;
  assert.deepEqual(first.map((d) => d.day), [28, 29, 30, 31, 1, 2, 3]);
  assert.deepEqual(first.map((d) => d.inMonth), [false, false, false, false, true, true, true]);
  assert.equal(m.weeks[4].days[6].date, '2027-01-31'); // 最後は日曜の1/31
  assert.ok(m.weeks.every((wk) => wk.days.length === 7));
});

test('月曜始まり：2027年2月（1日が月曜・28日）はちょうど4週', () => {
  const m = C.buildMonth(2027, 2, []);
  assert.deepEqual(weekStarts(m), ['2027-02-01', '2027-02-08', '2027-02-15', '2027-02-22']);
  assert.ok(m.weeks.flatMap((wk) => wk.days).every((d) => d.inMonth));
});

test('月曜始まり：2027年8月（1日が日曜）は6週。うるう年の2028年2月は29日まで入る', () => {
  const aug = C.buildMonth(2027, 8, []);
  assert.equal(aug.weeks.length, 6);
  assert.equal(aug.weeks[0].weekStart, '2027-07-26');
  assert.equal(aug.weeks[0].days[6].date, '2027-08-01');
  const feb = C.buildMonth(2028, 2, []);
  const febDays = feb.weeks.flatMap((wk) => wk.days).filter((d) => d.inMonth).map((d) => d.day);
  assert.equal(febDays.length, 29);
  assert.equal(febDays[28], 29);
});

test('月またぎ：月の実施日数はその月の日だけ。週の実施日数は月をまたいで月〜日で数える', () => {
  // 11/30(月)〜12/6(日) の週に、11/30・12/2・12/6 の3日
  const dates = C.getTrainingDates([w('2026-11-30'), w('2026-12-02'), w('2026-12-06'), w('2026-11-15')]);
  const nov = C.buildMonth(2026, 11, dates);
  const dec = C.buildMonth(2026, 12, dates);
  assert.equal(nov.trainingDaysInMonth, 2); // 11/15・11/30
  assert.equal(dec.trainingDaysInMonth, 2); // 12/2・12/6
  const novLast = nov.weeks[nov.weeks.length - 1];
  assert.equal(novLast.weekStart, '2026-11-30');
  assert.equal(novLast.trainingDays, 3);
  assert.equal(dec.weeks[0].weekStart, '2026-11-30');
  assert.equal(dec.weeks[0].trainingDays, 3); // どちらの月で見ても同じ週は同じ回数
  // 前月の日も「トレーニングした日」の印がつく（色分けのため）
  assert.equal(dec.weeks[0].days[0].trained, true);
  assert.equal(dec.weeks[0].days[0].inMonth, false);
});

test('年またぎ：12/28〜1/3 の週は1週としてまとめて数える', () => {
  const dates = C.getTrainingDates([w('2026-12-29'), w('2026-12-31'), w('2027-01-02'), w('2027-01-04')]);
  assert.equal(C.countTrainingDaysInWeek(dates, '2026-12-28'), 3);
  assert.equal(C.countTrainingDaysInWeek(dates, '2027-01-03'), 3); // 日曜から見ても同じ週
  assert.equal(C.countTrainingDaysInWeek(dates, '2027-01-04'), 1); // 次の月曜からは別の週
  const dec = C.buildMonth(2026, 12, dates);
  const jan = C.buildMonth(2027, 1, dates);
  assert.equal(dec.trainingDaysInMonth, 2);
  assert.equal(jan.trainingDaysInMonth, 2);
  assert.equal(dec.weeks[dec.weeks.length - 1].trainingDays, 3);
  assert.equal(jan.weeks[0].trainingDays, 3);
});

test('記録がない月：実施日数0・印なしでもカレンダーは作れる', () => {
  const dates = C.getTrainingDates([w('2027-01-10')]);
  const m = C.buildMonth(2027, 3, dates);
  assert.equal(m.trainingDaysInMonth, 0);
  assert.ok(m.weeks.length >= 4);
  assert.ok(m.weeks.every((wk) => wk.trainingDays === 0));
  assert.ok(m.weeks.flatMap((wk) => wk.days).every((d) => d.trained === false));
  const empty = C.buildMonth(2027, 3, C.getTrainingDates([]));
  assert.equal(empty.trainingDaysInMonth, 0);
});

test('前月・翌月：年をまたいで切り替えられる', () => {
  assert.deepEqual(C.shiftMonth(2027, 1, -1), { year: 2026, month: 12 });
  assert.deepEqual(C.shiftMonth(2026, 12, 1), { year: 2027, month: 1 });
  assert.deepEqual(C.shiftMonth(2027, 5, 1), { year: 2027, month: 6 });
  assert.deepEqual(C.shiftMonth(2027, 5, -1), { year: 2027, month: 4 });
  assert.deepEqual(C.shiftMonth(2027, 1, -13), { year: 2025, month: 12 });
});

test('受け取った記録を書き換えない', () => {
  const workouts = [w('2027-01-05'), w('2027-01-05', 'b')];
  const copy = JSON.stringify(workouts);
  C.buildMonth(2027, 1, C.getTrainingDates(workouts));
  C.countTrainingDaysInWeek(C.getTrainingDates(workouts), '2027-01-05');
  assert.equal(JSON.stringify(workouts), copy);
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
