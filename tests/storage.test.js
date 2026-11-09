/* =========================================================
   storage.js の自動テスト（Node.js で実行）
   実行方法:  node tests/storage.test.js
   ブラウザの localStorage の代わりに、メモリ上の偽物を使います。
   ========================================================= */
'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');

// --- localStorage の偽物 ---
const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key)
};

function loadStorage() {
  const file = path.join(__dirname, '..', 'js', 'storage.js');
  delete require.cache[require.resolve(file)];
  require(file);
  return globalThis.RepLogStorage;
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('最初は記録が0件', async () => {
  memory.clear();
  const storage = loadStorage();
  assert.deepEqual(await storage.getWorkouts(), []);
});

test('保存した記録を読み出せる', async () => {
  memory.clear();
  const storage = loadStorage();
  const saved = await storage.addWorkout({
    date: '2026-11-09',
    exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 8 }] }]
  });
  assert.ok(saved.id);
  const list = await storage.getWorkouts();
  assert.equal(list.length, 1);
  assert.equal(list[0].exercises[0].name, 'ベンチプレス');
  assert.deepEqual(list[0].exercises[0].sets, [{ weight: 60, reps: 10 }, { weight: 60, reps: 8 }]);
});

test('読み込み直しても（ページ更新を想定）記録が残る', async () => {
  memory.clear();
  let storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-08', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 12 }] }] });
  storage = loadStorage(); // スクリプトを読み込み直す
  const list = await storage.getWorkouts();
  assert.equal(list.length, 1);
  assert.equal(list[0].exercises[0].name, '懸垂');
});

test('日付の新しい順に並ぶ', async () => {
  memory.clear();
  const storage = loadStorage();
  const ex = [{ name: 'レッグプレス', sets: [{ weight: 100, reps: 10 }] }];
  await storage.addWorkout({ date: '2026-11-01', exercises: ex });
  await storage.addWorkout({ date: '2026-11-09', exercises: ex });
  await storage.addWorkout({ date: '2026-11-05', exercises: ex });
  const dates = (await storage.getWorkouts()).map((w) => w.date);
  assert.deepEqual(dates, ['2026-11-09', '2026-11-05', '2026-11-01']);
});

test('削除できる', async () => {
  memory.clear();
  const storage = loadStorage();
  const ex = [{ name: 'ラットプルダウン', sets: [{ weight: 40, reps: 10 }] }];
  const a = await storage.addWorkout({ date: '2026-11-01', exercises: ex });
  await storage.addWorkout({ date: '2026-11-02', exercises: ex });
  assert.equal(await storage.deleteWorkout(a.id), true);
  const list = await storage.getWorkouts();
  assert.equal(list.length, 1);
  assert.equal(list[0].date, '2026-11-02');
  assert.equal(await storage.deleteWorkout('存在しないID'), false);
});

test('不正な日付や種目なしは保存しない', async () => {
  memory.clear();
  const storage = loadStorage();
  await assert.rejects(storage.addWorkout({ date: '', exercises: [{ name: 'a', sets: [] }] }));
  await assert.rejects(storage.addWorkout({ date: '2026-11-09', exercises: [] }));
  assert.equal((await storage.getWorkouts()).length, 0);
});

test('エクスポートデータに全件が含まれ、JSONに変換できる', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-09', exercises: [{ name: 'プリチャーカール', sets: [{ weight: 12.5, reps: 10 }] }] });
  const data = await storage.exportData();
  assert.equal(data.app, 'RepLog');
  assert.equal(data.workouts.length, 1);
  const parsed = JSON.parse(JSON.stringify(data));
  assert.equal(parsed.workouts[0].exercises[0].sets[0].weight, 12.5);
});

test('壊れたデータがあっても動き、元データは退避される', async () => {
  memory.clear();
  memory.set('replog.data.v1', '{壊れたJSON');
  const storage = loadStorage();
  const original = console.error;
  console.error = () => {}; // テスト中のエラー表示を抑える
  try {
    assert.deepEqual(await storage.getWorkouts(), []);
  } finally {
    console.error = original;
  }
  const backupKeys = [...memory.keys()].filter((k) => k.startsWith('replog.data.v1.broken.'));
  assert.equal(backupKeys.length, 1);
  assert.equal(memory.get(backupKeys[0]), '{壊れたJSON');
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
