/* =========================================================
   analytics.js の自動テスト（Node.js で実行）
   実行方法:  node tests/analytics.test.js
   ========================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// analytics.js は種目名のルール（exercise-name.js）を使うので先に読み込む
require(path.join(__dirname, '..', 'js', 'exercise-name.js'));
require(path.join(__dirname, '..', 'js', 'analytics.js'));
const A = globalThis.RepLogAnalytics;
const N = globalThis.RepLogExerciseName;

// テスト用の記録（保存形式は storage.js と同じ）
const workouts = [
  { id: '1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', exercises: [
    { name: 'ベンチプレス', sets: [{ weight: 50, reps: 10 }, { weight: 55, reps: 6 }] },
    { name: '懸垂', sets: [{ weight: 0, reps: 8 }, { weight: 0, reps: 6 }] }
  ] },
  // 同じ日（11/05）に2回保存したケース ＋ 1回の中で同じ種目を2回追加したケース
  { id: '2', date: '2026-11-05', createdAt: '2026-11-05T09:00:00Z', exercises: [
    { name: 'ベンチプレス', sets: [{ weight: 60, reps: 8 }] },
    { name: 'ベンチプレス', sets: [{ weight: 50, reps: 12 }] }
  ] },
  { id: '3', date: '2026-11-05', createdAt: '2026-11-05T18:00:00Z', exercises: [
    { name: 'ベンチプレス', sets: [{ weight: 62.5, reps: 3 }] },
    { name: '懸垂', sets: [{ weight: 0, reps: 10 }, { weight: 5, reps: 6 }] }
  ] },
  // 保存順と日付順が違うケース
  { id: '4', date: '2026-11-03', createdAt: '2026-11-10T10:00:00Z', exercises: [
    { name: 'ベンチプレス', sets: [{ weight: 50, reps: 11 }] }
  ] }
];

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

test('種目名の一覧（重複なし・最近やった順）', () => {
  assert.deepEqual(A.getExerciseNames(workouts), ['ベンチプレス', '懸垂']);
  assert.deepEqual(A.getExerciseNames([]), []);
});

test('同じ日付の記録は1日分にまとめ、日付の古い順に並ぶ', () => {
  const days = A.collectDailySets(workouts, 'ベンチプレス');
  assert.deepEqual(days.map((d) => d.date), ['2026-11-01', '2026-11-03', '2026-11-05']);
  // 11/05 は2回の保存 + 同じ種目2回分 = 3セット
  assert.equal(days[2].sets.length, 3);
});

test('最高重量：その日の全セットの最大', () => {
  const s = A.buildSeries(workouts, 'ベンチプレス', 'maxWeight');
  assert.deepEqual(s.map((p) => [p.date, p.value]), [
    ['2026-11-01', 55], ['2026-11-03', 50], ['2026-11-05', 62.5]
  ]);
});

test('最大回数：重量を指定するとその重量のセットだけで比較し、ない日は点を出さない', () => {
  const s = A.buildSeries(workouts, 'ベンチプレス', 'maxReps', { weight: 50 });
  assert.deepEqual(s.map((p) => [p.date, p.value]), [
    ['2026-11-01', 10], ['2026-11-03', 11], ['2026-11-05', 12]
  ]);
  const s60 = A.buildSeries(workouts, 'ベンチプレス', 'maxReps', { weight: 60 });
  assert.deepEqual(s60.map((p) => [p.date, p.value]), [['2026-11-05', 8]]);
});

test('最大回数：重量を指定しないと全重量が対象', () => {
  const s = A.buildSeries(workouts, 'ベンチプレス', 'maxReps');
  assert.deepEqual(s.map((p) => p.value), [10, 11, 12]);
});

test('総負荷量：重量×回数の合計（同じ日の複数記録も合算）', () => {
  const s = A.buildSeries(workouts, 'ベンチプレス', 'volume');
  // 11/01: 50*10 + 55*6 = 830 / 11/03: 550 / 11/05: 60*8 + 50*12 + 62.5*3 = 1267.5
  assert.deepEqual(s.map((p) => p.value), [830, 550, 1267.5]);
});

test('自重種目：0kgは記録ありとして扱い、回数を正しく出す', () => {
  const s = A.buildSeries(workouts, '懸垂', 'maxReps', { weight: 0 });
  assert.deepEqual(s.map((p) => [p.date, p.value]), [['2026-11-01', 8], ['2026-11-05', 10]]);
  const w = A.buildSeries(workouts, '懸垂', 'maxWeight');
  assert.deepEqual(w.map((p) => p.value), [0, 5]);
  assert.deepEqual(A.getWeightOptions(workouts, '懸垂'), [{ weight: 0, count: 3 }, { weight: 5, count: 1 }]);
  assert.equal(A.getDefaultWeight(workouts, '懸垂'), 0); // 0 を「なし」と扱わない
});

test('既定の重量：一番多く使った重量（同数なら重い方）', () => {
  // ベンチ: 50kg×3セット、55・60・62.5 は1セットずつ
  assert.equal(A.getDefaultWeight(workouts, 'ベンチプレス'), 50);
  assert.equal(A.getDefaultWeight(workouts, '記録なし'), null);
});

test('記録1件でもデータが作れる・0件なら空配列', () => {
  const one = [{ id: 'x', date: '2026-11-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] }];
  assert.deepEqual(A.buildSeries(one, 'スクワット', 'maxWeight'), [{ date: '2026-11-01', value: 80, setCount: 1 }]);
  assert.deepEqual(A.buildSeries(one, 'デッドリフト', 'maxWeight'), []);
  assert.deepEqual(A.buildSeries([], 'スクワット', 'volume'), []);
});

test('壊れたセットは無視する／元の記録は書き換えない', () => {
  const data = [{ id: 'y', date: '2026-11-01', exercises: [
    { name: 'スクワット', sets: [{ weight: 80, reps: 5 }, { weight: 'abc', reps: 5 }, null, { weight: 90 }] }
  ] }];
  const before = JSON.stringify(data);
  assert.deepEqual(A.buildSeries(data, 'スクワット', 'maxWeight').map((p) => p.value), [80]);
  assert.equal(JSON.stringify(data), before);
});

// ---------- 種目名のルール（exercise-name.js） ----------

test('種目名：比較用の名前は空白（半角・全角）をすべて取り除く', () => {
  assert.equal(N.toKey(' ベンチ　プレス '), 'ベンチプレス');
  assert.equal(N.toKey('\tEZ  バーカール'), 'EZバーカール');
  assert.equal(N.toKey(null), '');
});

test('種目名：表示用の名前は前後を削り、間の空白を半角1つにそろえる', () => {
  assert.equal(N.toDisplayName('　EZ　 バーカール '), 'EZ バーカール');
  assert.equal(N.toDisplayName('ベンチプレス'), 'ベンチプレス');
  assert.equal(N.toDisplayName(undefined), '');
});

test('種目名：空白の違いだけなら同じ、言葉や文字が違えば別', () => {
  assert.equal(N.isSame('ベンチプレス', ' ベンチ　プレス'), true);
  assert.equal(N.isSame('ベンチ', 'ベンチプレス'), false);
  assert.equal(N.isSame('EZバーカール', 'ＥＺバーカール'), false); // 全角英字は統合しない
  assert.equal(N.isSame('', '　'), false); // 空の名前どうしは同じ扱いにしない
});

// ---------- 表記揺れのある記録の集計 ----------

const spacedWorkouts = [
  { id: 's1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', exercises: [
    { name: 'ベンチ プレス', sets: [{ weight: 40, reps: 8 }] },
    { name: 'サイドレイズ', sets: [{ weight: 4, reps: 15 }] }
  ] },
  { id: 's2', date: '2026-11-05', createdAt: '2026-11-05T10:00:00Z', exercises: [
    { name: 'ベンチプレス ', sets: [{ weight: 41, reps: 7 }] },
    { name: 'サイド　レイズ', sets: [{ weight: 5, reps: 15 }] }
  ] },
  { id: 's3', date: '2026-11-05', createdAt: '2026-11-05T18:00:00Z', exercises: [
    { name: '　ベンチプレス', sets: [{ weight: 45, reps: 3 }] }
  ] }
];

test('種目一覧：空白だけ違う名前は1つにまとめ、定番があれば定番の名前を使う', () => {
  assert.deepEqual(A.getExerciseNames(spacedWorkouts, ['ベンチプレス']), ['ベンチプレス', 'サイド レイズ']);
  // 定番の指定がなければ、一番最近の記録の名前（空白を整えたもの）
  assert.deepEqual(A.getExerciseNames(spacedWorkouts), ['ベンチプレス', 'サイド レイズ']);
});

test('集計：空白だけ違う名前の記録も同じ種目のグラフに入る', () => {
  const s = A.buildSeries(spacedWorkouts, 'ベンチプレス', 'maxWeight');
  assert.deepEqual(s.map((p) => [p.date, p.value, p.setCount]), [['2026-11-01', 40, 1], ['2026-11-05', 45, 2]]);
  assert.deepEqual(A.buildSeries(spacedWorkouts, 'サイドレイズ', 'maxWeight').map((p) => p.value), [4, 5]);
});

test('不明な表示項目はエラー', () => {
  assert.throws(() => A.buildSeries(workouts, 'ベンチプレス', 'unknown'));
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
