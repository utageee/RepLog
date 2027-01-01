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
// failSetItem に関数を入れると、その条件に合う保存をわざと失敗させられる（容量不足などの再現用）
let failSetItem = null;
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => {
    if (failSetItem && failSetItem(key)) throw new Error('QuotaExceededError（テスト用）');
    memory.set(key, String(value));
  },
  removeItem: (key) => memory.delete(key),
  get length() { return memory.size; },
  key: (i) => [...memory.keys()][i] ?? null
};

// storage.js は種目名のルール（exercise-name.js）を使うので先に読み込む
require(path.join(__dirname, '..', 'js', 'exercise-name.js'));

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

// ---------- 前回の記録（getLatestExerciseRecord） ----------

test('前回記録：選択日より前で一番新しい同じ種目の記録を返す', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 50, reps: 10 }] }] });
  await storage.addWorkout({ date: '2026-11-05', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 8 }] }] });
  await storage.addWorkout({ date: '2026-11-07', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const record = await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-09');
  assert.deepEqual(record, { date: '2026-11-05', sets: [{ weight: 60, reps: 10 }, { weight: 60, reps: 8 }] });
});

test('前回記録：選択日と同じ日・後の日の記録は使わない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 50, reps: 10 }] }] });
  await storage.addWorkout({ date: '2026-11-05', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }] }] });
  await storage.addWorkout({ date: '2026-11-09', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 70, reps: 5 }] }] });
  const record = await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-05');
  assert.equal(record.date, '2026-11-01');
  assert.equal(record.sets[0].weight, 50);
  assert.equal(await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-01'), null);
});

test('前回記録：記録がない種目は null', async () => {
  memory.clear();
  const storage = loadStorage();
  assert.equal(await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-09'), null);
  await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  assert.equal(await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-09'), null);
});

test('前回記録：自重（重量0）の記録も取得できる', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 12 }, { weight: 0, reps: 10 }] }] });
  const record = await storage.getLatestExerciseRecord('懸垂', '2026-11-09');
  assert.deepEqual(record.sets, [{ weight: 0, reps: 12 }, { weight: 0, reps: 10 }]);
});

test('前回記録：受け取ったデータを書き換えても保存データは変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }] }] });
  const before = memory.get('replog.data.v1');
  const record = await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-09');
  record.sets[0].weight = 999;
  record.sets.push({ weight: 1, reps: 1 });
  assert.equal(memory.get('replog.data.v1'), before);
  const again = await storage.getLatestExerciseRecord('ベンチプレス', '2026-11-09');
  assert.deepEqual(again.sets, [{ weight: 60, reps: 10 }]);
});

test('前回記録：以前の形式で保存された既存データでも動く', async () => {
  memory.clear();
  // 機能追加前のアプリが保存したのと同じ形のデータを直接置く
  memory.set('replog.data.v1', JSON.stringify({
    version: 1,
    workouts: [{
      id: 'old-1',
      date: '2026-11-03',
      exercises: [{ name: 'ラットプルダウン', sets: [{ weight: 40, reps: 10 }] }],
      createdAt: '2026-11-03T10:00:00.000Z'
    }]
  }));
  const storage = loadStorage();
  const record = await storage.getLatestExerciseRecord('ラットプルダウン', '2026-11-09');
  assert.deepEqual(record, { date: '2026-11-03', sets: [{ weight: 40, reps: 10 }] });
  assert.equal((await storage.getWorkouts()).length, 1);
});

// ---------- 編集（updateWorkout） ----------

test('編集：内容が書き換わり、IDと作成日時は変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  const a = await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 40, reps: 8 }] }] });
  const updated = await storage.updateWorkout(a.id, {
    date: '2026-11-01',
    exercises: [{ name: 'ベンチプレス', sets: [{ weight: 42.5, reps: 8 }, { weight: 42.5, reps: 6 }] }, { name: '懸垂', sets: [{ weight: 0, reps: 7 }] }]
  });
  assert.equal(updated.id, a.id);
  assert.equal(updated.createdAt, a.createdAt);
  const list = await storage.getWorkouts();
  assert.equal(list.length, 1);
  assert.deepEqual(list[0], updated);
  assert.deepEqual(list[0].exercises[0].sets, [{ weight: 42.5, reps: 8 }, { weight: 42.5, reps: 6 }]);
});

test('編集：他の記録は1文字も変わらない・日付を変えると並び順も変わる', async () => {
  memory.clear();
  const storage = loadStorage();
  const ex = [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }];
  const a = await storage.addWorkout({ date: '2026-11-01', exercises: ex });
  const b = await storage.addWorkout({ date: '2026-11-05', exercises: ex });
  const c = await storage.addWorkout({ date: '2026-11-09', exercises: ex });
  await storage.updateWorkout(a.id, { date: '2026-11-20', exercises: ex });
  const list = await storage.getWorkouts();
  assert.deepEqual(list.map((w) => w.id), [a.id, c.id, b.id]);
  assert.deepEqual(list[1], c);
  assert.deepEqual(list[2], b);
});

test('編集：種目名の空白を整える', async () => {
  memory.clear();
  const storage = loadStorage();
  const a = await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const updated = await storage.updateWorkout(a.id, { date: '2026-11-01', exercises: [{ name: ' サイド　レイズ ', sets: [{ weight: 5, reps: 15 }] }] });
  assert.equal(updated.exercises[0].name, 'サイド レイズ');
});

test('編集：内容が正しくない・IDがない場合はエラーで、データは変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  const a = await storage.addWorkout({ date: '2026-11-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const before = memory.get('replog.data.v1');
  await assert.rejects(storage.updateWorkout(a.id, { date: '', exercises: [{ name: 'a', sets: [] }] }), /日付/);
  await assert.rejects(storage.updateWorkout(a.id, { date: '2026-11-01', exercises: [] }), /種目/);
  await assert.rejects(
    storage.updateWorkout('存在しないID', { date: '2026-11-01', exercises: [{ name: 'a', sets: [{ weight: 1, reps: 1 }] }] }),
    /見つかりません/
  );
  assert.equal(memory.get('replog.data.v1'), before);
});

// ---------- 種目名の空白の違い ----------

test('前回記録：空白だけ違う種目名でも同じ種目として見つかる', async () => {
  memory.clear();
  // 以前の記録に空白の入った名前があるケース（データを直接置く）
  memory.set('replog.data.v1', JSON.stringify({ version: 1, workouts: [
    { id: 'x1', date: '2026-11-01', createdAt: '2026-11-01T10:00:00Z', exercises: [{ name: ' サイド　レイズ ', sets: [{ weight: 5, reps: 15 }] }] }
  ] }));
  const storage = loadStorage();
  const before = memory.get('replog.data.v1');
  for (const name of ['サイドレイズ', 'サイド レイズ', 'サイドレイズ　']) {
    const record = await storage.getLatestExerciseRecord(name, '2026-12-01');
    assert.equal(record && record.date, '2026-11-01', name);
  }
  assert.equal(await storage.getLatestExerciseRecord('サイド', '2026-12-01'), null); // 言葉が違えば別の種目
  assert.equal(await storage.getLatestExerciseRecord('　 ', '2026-12-01'), null);
  assert.equal(memory.get('replog.data.v1'), before); // 既存データは書き換えない
});

test('保存：これから保存する記録の種目名は空白を整える', async () => {
  memory.clear();
  const storage = loadStorage();
  const saved = await storage.addWorkout({ date: '2026-12-01', exercises: [{ name: '　EZ　 バーカール ', sets: [{ weight: 10, reps: 10 }] }] });
  assert.equal(saved.exercises[0].name, 'EZ バーカール');
  assert.equal((await storage.getWorkouts())[0].exercises[0].name, 'EZ バーカール');
});

// ---------- インポート（importWorkouts） ----------

const importSample = {
  app: 'RepLog',
  version: 1,
  workouts: [
    { date: '2026-05-24', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 30, reps: 10 }, { weight: 30, reps: 8 }] }] },
    { date: '2026-05-29', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 7 }] }] }
  ]
};

test('インポート：今ある記録を残したまま追加される', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-12-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const result = await storage.importWorkouts(importSample);
  assert.deepEqual(result, { added: 2, skipped: 0 });
  const list = await storage.getWorkouts();
  assert.deepEqual(list.map((w) => w.date), ['2026-12-01', '2026-05-29', '2026-05-24']);
  assert.ok(list.every((w) => typeof w.id === 'string' && w.id && typeof w.createdAt === 'string'));
  assert.equal(new Set(list.map((w) => w.id)).size, 3);
});

test('インポート：同じファイルを2回読み込んでも重複しない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.importWorkouts(importSample);
  const second = await storage.importWorkouts(importSample);
  assert.deepEqual(second, { added: 0, skipped: 2 });
  assert.equal((await storage.getWorkouts()).length, 2);
});

test('インポート：エクスポートしたファイルをそのまま読み込める（IDが同じものはスキップ）', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.importWorkouts(importSample);
  const exported = JSON.parse(JSON.stringify(await storage.exportData()));
  assert.deepEqual(await storage.importWorkouts(exported), { added: 0, skipped: 2 });
  // 別の端末（空の状態）に読み込むと全件入る
  memory.clear();
  const other = loadStorage();
  assert.deepEqual(await other.importWorkouts(exported), { added: 2, skipped: 0 });
  assert.deepEqual((await other.getWorkouts()).map((w) => w.id).sort(), exported.workouts.map((w) => w.id).sort());
});

test('インポート：正しくない記録が1件でもあれば何も取り込まない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-12-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const before = memory.get('replog.data.v1');
  const bad = { workouts: [importSample.workouts[0], { date: '2026-06-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 30, reps: 0 }] }] }] };
  await assert.rejects(storage.importWorkouts(bad), /2件目の記録（2026-06-01）/);
  await assert.rejects(storage.importWorkouts({ hello: 1 }), /RepLogの記録ファイルではありません/);
  await assert.rejects(storage.importWorkouts({ workouts: [{ date: '6/1', exercises: [] }] }), /日付/);
  assert.equal(memory.get('replog.data.v1'), before);
});

// ---------- 壊れたデータの退避と救出 ----------

const KEY = 'replog.data.v1';
const brokenKeys = () => [...memory.keys()].filter((k) => k.startsWith(KEY + '.broken.'));
// console.error の表示と Date.now をテスト中だけ差し替える
async function quietly(fn) {
  const originalError = console.error;
  const originalNow = Date.now;
  let fakeNow = 1767000000000;
  console.error = () => {};
  Date.now = () => (fakeNow += 1000); // 呼ぶたびに1秒進む（毎回ちがう退避名になる条件で試す）
  try {
    return await fn();
  } finally {
    console.error = originalError;
    Date.now = originalNow;
  }
}

test('退避：正常なデータでは何も退避しない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-12-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  await storage.getWorkouts();
  await storage.exportData();
  assert.equal(brokenKeys().length, 0);
  assert.deepEqual(await storage.getBrokenBackups(), []);
});

test('退避：同じ壊れたデータを何度読み込んでも、退避は1つだけ', async () => {
  memory.clear();
  memory.set(KEY, '{壊れたJSON');
  const storage = loadStorage();
  await quietly(async () => {
    for (let i = 0; i < 5; i++) await storage.getWorkouts();
    await storage.exportData();
    await storage.getLatestExerciseRecord('ベンチプレス', '2026-12-01');
  });
  assert.equal(brokenKeys().length, 1);
  assert.equal(memory.get(brokenKeys()[0]), '{壊れたJSON');
  assert.equal(memory.get(KEY), '{壊れたJSON'); // 読み込むだけなら本体も書き換えない
});

test('退避：以前のバージョンで重複して退避済みでも、さらに増やさない', async () => {
  memory.clear();
  memory.set(KEY, 'broken');
  memory.set(KEY + '.broken.1000', 'broken');
  memory.set(KEY + '.broken.2000', 'broken');
  const storage = loadStorage();
  await quietly(() => storage.getWorkouts());
  assert.deepEqual(brokenKeys().sort(), [KEY + '.broken.1000', KEY + '.broken.2000']); // 既存は消さず、増やさない
});

test('退避：内容がちがう壊れたデータは、別々に退避される', async () => {
  memory.clear();
  memory.set(KEY, '壊れ方A');
  const storage = loadStorage();
  await quietly(async () => {
    await storage.getWorkouts();
    memory.set(KEY, '{"workouts":"配列ではない"}'); // JSONとしては読めるが形式がちがう
    await storage.getWorkouts();
  });
  const contents = brokenKeys().map((k) => memory.get(k)).sort();
  assert.deepEqual(contents, ['{"workouts":"配列ではない"}', '壊れ方A'].sort());
});

test('救出：退避データを元の文字のまま・古い順に取り出せる', async () => {
  memory.clear();
  const raw = '{"version":1,"workouts":[{"id":"a","date":"2026-11-01",  途中で切れた';
  memory.set(KEY + '.broken.1767000005000', 'あとの退避');
  memory.set(KEY + '.broken.1767000001000', raw);
  const storage = loadStorage();
  const backups = await storage.getBrokenBackups();
  assert.deepEqual(backups.map((b) => b.content), [raw, 'あとの退避']);
  assert.equal(backups[0].key, KEY + '.broken.1767000001000');
  assert.equal(backups[0].savedAt, new Date(1767000001000).toISOString());
  assert.equal(brokenKeys().length, 2); // 取り出しても削除しない
});

test('退避後：新しい記録を保存しても、退避データは自動で消えない', async () => {
  memory.clear();
  memory.set(KEY, '{壊れたJSON');
  const storage = loadStorage();
  await quietly(async () => {
    await storage.addWorkout({ date: '2026-12-30', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  });
  assert.equal((await storage.getWorkouts()).length, 1);
  assert.equal(brokenKeys().length, 1);
  assert.equal((await storage.getBrokenBackups())[0].content, '{壊れたJSON');
  // その後の編集・削除・インポート・エクスポートでも消えない
  const w = (await storage.getWorkouts())[0];
  await storage.updateWorkout(w.id, { date: w.date, exercises: [{ name: 'スクワット', sets: [{ weight: 85, reps: 5 }] }] });
  await storage.importWorkouts({ workouts: [{ date: '2026-12-01', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] }] });
  await storage.exportData();
  await storage.deleteWorkout(w.id);
  assert.equal(brokenKeys().length, 1);
  assert.equal(memory.get(brokenKeys()[0]), '{壊れたJSON');
});

test('退避に失敗したら処理を止め、壊れた元データを上書きしない', async () => {
  memory.clear();
  memory.set(KEY, '{壊れたJSON');
  const storage = loadStorage();
  failSetItem = (key) => key.startsWith(KEY + '.broken.');
  try {
    await quietly(async () => {
      await assert.rejects(storage.getWorkouts(), /退避できませんでした/);
      await assert.rejects(
        storage.addWorkout({ date: '2026-12-30', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] }),
        /退避できませんでした/
      );
      await assert.rejects(storage.importWorkouts({ workouts: [{ date: '2026-12-01', exercises: [{ name: 'a', sets: [{ weight: 1, reps: 1 }] }] }] }), /退避できませんでした/);
    });
  } finally {
    failSetItem = null;
  }
  assert.equal(memory.get(KEY), '{壊れたJSON'); // 元データは残っている
  assert.equal(brokenKeys().length, 0);
});

// ---------- 最終バックアップ日 ----------

test('最終バックアップ日：最初は null、記録すると読み出せる', async () => {
  memory.clear();
  const storage = loadStorage();
  assert.equal(await storage.getLastBackupAt(), null);
  const saved = await storage.setLastBackupAt('2026-12-20T03:00:00.000Z');
  assert.equal(saved, '2026-12-20T03:00:00.000Z');
  assert.equal(await storage.getLastBackupAt(), '2026-12-20T03:00:00.000Z');
  // 省略すると今の日時
  const before = Date.now();
  const now = await storage.setLastBackupAt();
  assert.ok(new Date(now).getTime() >= before);
});

test('最終バックアップ日：記録本体・エクスポート内容・退避データに影響しない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.addWorkout({ date: '2026-12-01', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  const dataBefore = memory.get(KEY);
  const exportBefore = (await storage.exportData()).workouts;
  await storage.setLastBackupAt('2026-12-20T03:00:00.000Z');
  assert.equal(memory.get(KEY), dataBefore);
  assert.deepEqual((await storage.exportData()).workouts, exportBefore);
  assert.equal('lastBackupAt' in (await storage.exportData()), false); // ファイルの中身は変えない
  assert.deepEqual(await storage.getBrokenBackups(), []); // 退避データと混ざらない
  // インポートしても変わらない
  await storage.importWorkouts({ workouts: [{ date: '2026-12-02', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] }] });
  assert.equal(await storage.getLastBackupAt(), '2026-12-20T03:00:00.000Z');
});

test('最終バックアップ日：読めない値は null として扱い、正しくない日時は保存しない', async () => {
  memory.clear();
  memory.set('replog.lastBackupAt', 'こわれた値');
  const storage = loadStorage();
  assert.equal(await storage.getLastBackupAt(), null);
  await assert.rejects(storage.setLastBackupAt('not-a-date'), /日時が正しくありません/);
  assert.equal(memory.get('replog.lastBackupAt'), 'こわれた値'); // 失敗しても上書きしない
});

// ---------- 1件だけ壊れた記録 ----------

const goodA = { id: 'ga', date: '2026-12-01', createdAt: '2026-12-01T10:00:00.000Z', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 40, reps: 8 }] }] };
const goodB = { id: 'gb', date: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 42.5, reps: 6 }] }, { name: '懸垂', sets: [{ weight: 0, reps: 7 }] }] };
const invalidKinds = [
  null,
  'ただの文字',
  { id: 'n1', date: '2026-12-02', exercises: null },
  { id: 'n2', date: '2026-12-03', exercises: [null] },
  { id: 'n3', date: '2026-12-04', exercises: [{ name: 'ベンチプレス', sets: '60kg×10' }] },
  { id: 'n4', date: '2026-12-04', exercises: [{ name: 'ベンチプレス', sets: [{ weight: '60', reps: 10 }] }] },
  { id: 'n5', date: '12/4', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }] }] },
  { date: '2026-12-04', exercises: [{ name: 'IDなし', sets: [{ weight: 60, reps: 10 }] }] }
];
function seedWithInvalid() {
  memory.clear();
  memory.set(KEY, JSON.stringify({ version: 1, workouts: [goodA, ...invalidKinds, goodB] }));
  return memory.get(KEY);
}

test('壊れた記録：正常な記録だけを従来どおり返し、壊れた記録は別に取り出せる', async () => {
  const raw = seedWithInvalid();
  const storage = loadStorage();
  assert.deepEqual(await storage.getWorkouts(), [goodB, goodA]);
  assert.deepEqual(await storage.getInvalidWorkouts(), invalidKinds); // 保存されている形のまま
  assert.equal(memory.get(KEY), raw); // 読むだけでは何も変えない
  assert.equal(brokenKeys().length, 0); // データ全体の退避（B）とは別の扱い
});

test('壊れた記録：正常データだけなら従来と同じ（壊れた記録0件・エクスポートに余分な欄なし）', async () => {
  memory.clear();
  memory.set(KEY, JSON.stringify({ version: 1, workouts: [goodA, goodB] }));
  const storage = loadStorage();
  assert.deepEqual(await storage.getInvalidWorkouts(), []);
  const exported = await storage.exportData();
  // 体重の欄（bodyWeights）は常に入る。壊れた記録の欄（invalidWorkouts 等）は入らない
  assert.deepEqual(Object.keys(exported), ['app', 'version', 'exportedAt', 'workouts', 'bodyWeights']);
  assert.deepEqual(exported.workouts, [goodB, goodA]);
  assert.deepEqual(exported.bodyWeights, []);
});

test('壊れた記録：前回コピーは壊れた記録を飛ばして探す', async () => {
  seedWithInvalid();
  const storage = loadStorage();
  const record = await storage.getLatestExerciseRecord('ベンチプレス', '2026-12-31');
  assert.equal(record.date, '2026-12-05');
  const before5 = await storage.getLatestExerciseRecord('ベンチプレス', '2026-12-05');
  assert.equal(before5.date, '2026-12-01'); // 12/2〜12/4 の壊れた記録は使わない
});

test('壊れた記録：保存・編集・削除・インポートをしても、壊れた記録は消えずに残る', async () => {
  seedWithInvalid();
  const storage = loadStorage();
  const added = await storage.addWorkout({ date: '2026-12-10', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  await storage.updateWorkout('ga', { date: '2026-12-01', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 41, reps: 8 }] }] });
  assert.equal(await storage.deleteWorkout('gb'), true);
  const r = await storage.importWorkouts({ workouts: [{ date: '2026-11-01', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] }] });
  assert.deepEqual(r, { added: 1, skipped: 0 });
  assert.deepEqual(await storage.getInvalidWorkouts(), invalidKinds);
  const valid = await storage.getWorkouts();
  assert.deepEqual(valid.map((w) => w.date), ['2026-12-10', '2026-12-01', '2026-11-01']);
  assert.equal(valid.find((w) => w.id === 'ga').exercises[0].sets[0].weight, 41);
  assert.ok(valid.some((w) => w.id === added.id));
});

test('壊れた記録：壊れた記録は編集できず、そのIDの新しい記録も作られない', async () => {
  seedWithInvalid();
  const storage = loadStorage();
  await assert.rejects(
    storage.updateWorkout('n3', { date: '2026-12-04', exercises: [{ name: 'ベンチプレス', sets: [{ weight: 60, reps: 10 }] }] }),
    /見つかりません/
  );
  // 壊れた記録と同じIDを持つ記録をインポートしても、IDがぶつからない
  await storage.importWorkouts({ workouts: [{ id: 'n3', date: '2026-11-20', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 5 }] }] }] });
  const ids = JSON.parse(memory.get(KEY)).workouts.filter((w) => w && w.id).map((w) => w.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(await storage.getInvalidWorkouts(), invalidKinds);
});

test('壊れた記録：エクスポートは正常な記録と壊れた記録を分け、そのファイルで復元できる', async () => {
  seedWithInvalid();
  const storage = loadStorage();
  const file = JSON.parse(JSON.stringify(await storage.exportData()));
  assert.deepEqual(file.workouts, [goodB, goodA]);
  assert.deepEqual(file.invalidWorkouts, invalidKinds);
  // 空のブラウザに復元：正常な記録はすべて戻り、エラーにならない
  memory.clear();
  const fresh = loadStorage();
  assert.deepEqual(await fresh.importWorkouts(file), { added: 2, skipped: 0 });
  assert.deepEqual(await fresh.getWorkouts(), [goodB, goodA]);
  assert.deepEqual(await fresh.getInvalidWorkouts(), []); // 壊れた記録はファイルに残るだけで、アプリには戻さない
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

// ---------- 体重記録 ----------

const WKEY = 'replog.bodyweight.v1';
const weightBrokenKeys = () => [...memory.keys()].filter((k) => k.startsWith(WKEY + '.broken.'));
// 筋トレ記録が入った状態を作る（体重の操作で変わらないことを確かめるため）
function seedWorkoutsForWeightTest() {
  memory.clear();
  memory.set(KEY, JSON.stringify({ version: 1, workouts: [goodA, goodB] }));
  return memory.get(KEY);
}

test('体重：最初は0件。保存すると別の場所に入り、筋トレ記録は1文字も変わらない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  const storage = loadStorage();
  assert.deepEqual(await storage.getBodyWeights(), []);
  const r = await storage.saveBodyWeight({ date: '2026-12-30', weight: 65.4 });
  assert.equal(r.created, true);
  assert.equal(r.entry.date, '2026-12-30');
  assert.equal(r.entry.weight, 65.4);
  assert.ok(r.entry.id && r.entry.createdAt && r.entry.updatedAt);
  const saved = JSON.parse(memory.get(WKEY));
  assert.equal(saved.version, 1);
  assert.equal(saved.entries.length, 1);
  assert.equal(memory.get(KEY), workoutsRaw);
  assert.deepEqual(await storage.getWorkouts(), [goodB, goodA]);
});

test('体重：同じ日付に保存すると1件のまま更新される（id・作成日時はそのまま）', async () => {
  memory.clear();
  const storage = loadStorage();
  const first = await storage.saveBodyWeight({ date: '2026-12-30', weight: 65.4 });
  const second = await storage.saveBodyWeight({ date: '2026-12-30', weight: 64.9 });
  assert.equal(second.created, false);
  assert.equal(second.entry.id, first.entry.id);
  assert.equal(second.entry.createdAt, first.entry.createdAt);
  const list = await storage.getBodyWeights();
  assert.equal(list.length, 1);
  assert.equal(list[0].weight, 64.9);
  assert.equal((await storage.getBodyWeightByDate('2026-12-30')).weight, 64.9);
  assert.equal(await storage.getBodyWeightByDate('2026-12-29'), null);
});

test('体重：日付の新しい順に返し、戻り値を書き換えても保存データは変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-28', weight: 66 });
  await storage.saveBodyWeight({ date: '2026-12-31', weight: 65.5 });
  await storage.saveBodyWeight({ date: '2026-11-03', weight: 67.2 });
  const list = await storage.getBodyWeights();
  assert.deepEqual(list.map((e) => e.date), ['2026-12-31', '2026-12-28', '2026-11-03']);
  list[0].weight = 999;
  assert.equal((await storage.getBodyWeights())[0].weight, 65.5);
});

test('体重：正しくない値はエラーになり、何も保存しない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-30', weight: 65 });
  const before = memory.get(WKEY);
  const bad = [
    [{ date: '2026-12-30', weight: 65.25 }, /小数第1位まで/],
    [{ date: '2026-12-30', weight: 19.9 }, /20\.0〜300\.0kg/],
    [{ date: '2026-12-30', weight: 300.1 }, /20\.0〜300\.0kg/],
    [{ date: '2026-12-30', weight: 0 }, /20\.0〜300\.0kg/],
    [{ date: '2026-12-30', weight: '65' }, /数字で/],
    [{ date: '2026-12-30', weight: NaN }, /数字で/],
    [{ date: '2026-12-30' }, /数字で/],
    [{ date: '12/30', weight: 65 }, /日付が正しくありません/],
    [null, /日付が正しくありません/]
  ];
  for (const [input, message] of bad) {
    await assert.rejects(storage.saveBodyWeight(input), message);
  }
  assert.equal(memory.get(WKEY), before);
});

test('体重：境界の値と小数第1位は保存できる（計算の誤差で弾かない）', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-01', weight: 20 });
  await storage.saveBodyWeight({ date: '2026-12-02', weight: 300 });
  await storage.saveBodyWeight({ date: '2026-12-03', weight: 0.1 + 65.2 }); // 65.30000000000001 になる計算
  await storage.saveBodyWeight({ date: '2026-12-04', weight: 72.3 });
  const byDate = Object.fromEntries((await storage.getBodyWeights()).map((e) => [e.date, e.weight]));
  assert.deepEqual(byDate, { '2026-12-01': 20, '2026-12-02': 300, '2026-12-03': 65.3, '2026-12-04': 72.3 });
});

test('体重：編集で体重と日付を変えられる。変更先の日付に記録があればエラーで何も変えない', async () => {
  memory.clear();
  const storage = loadStorage();
  const a = (await storage.saveBodyWeight({ date: '2026-12-01', weight: 66 })).entry;
  await storage.saveBodyWeight({ date: '2026-12-02', weight: 65.8 });
  const edited = await storage.updateBodyWeight(a.id, { date: '2026-12-03', weight: 65.6 });
  assert.equal(edited.id, a.id);
  assert.equal(edited.createdAt, a.createdAt);
  assert.deepEqual((await storage.getBodyWeights()).map((e) => [e.date, e.weight]), [['2026-12-03', 65.6], ['2026-12-02', 65.8]]);
  // 同じ日付のままの編集はできる
  await storage.updateBodyWeight(a.id, { date: '2026-12-03', weight: 65.5 });
  const before = memory.get(WKEY);
  await assert.rejects(storage.updateBodyWeight(a.id, { date: '2026-12-02', weight: 65 }), /すでに記録されています/);
  await assert.rejects(storage.updateBodyWeight('ないID', { date: '2026-12-09', weight: 65 }), /見つかりません/);
  await assert.rejects(storage.updateBodyWeight(a.id, { date: '2026-12-03', weight: 65.55 }), /小数第1位まで/);
  assert.equal(memory.get(WKEY), before);
});

test('体重：削除できる。見つからないIDなら false で何も書き込まない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  const storage = loadStorage();
  const a = (await storage.saveBodyWeight({ date: '2026-12-01', weight: 66 })).entry;
  await storage.saveBodyWeight({ date: '2026-12-02', weight: 65.8 });
  assert.equal(await storage.deleteBodyWeight(a.id), true);
  assert.deepEqual((await storage.getBodyWeights()).map((e) => e.date), ['2026-12-02']);
  const before = memory.get(WKEY);
  assert.equal(await storage.deleteBodyWeight('ないID'), false);
  assert.equal(memory.get(WKEY), before);
  assert.equal(memory.get(KEY), workoutsRaw); // 筋トレ記録は変わらない
});

test('体重：筋トレ記録の保存・編集・削除・インポートをしても、体重記録は変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-01', weight: 66 });
  const weightRaw = memory.get(WKEY);
  const w = await storage.addWorkout({ date: '2026-12-10', exercises: [{ name: 'スクワット', sets: [{ weight: 80, reps: 5 }] }] });
  await storage.updateWorkout(w.id, { date: '2026-12-10', exercises: [{ name: 'スクワット', sets: [{ weight: 85, reps: 5 }] }] });
  await storage.importWorkouts({ workouts: [{ date: '2026-11-01', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] }] });
  await storage.deleteWorkout(w.id);
  await storage.exportData();
  assert.equal(memory.get(WKEY), weightRaw);
});

test('体重：壊れた記録が混ざっていても、正常な記録だけ使い、壊れた記録は消さずに残す', async () => {
  memory.clear();
  const broken = [null, { id: 'b1', date: '2026-12-05', weight: '65' }, { id: 'b2', date: '12/6', weight: 65 }, { date: '2026-12-07', weight: 65 }];
  const good = { id: 'g1', date: '2026-12-01', weight: 66, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
  memory.set(WKEY, JSON.stringify({ version: 1, entries: [broken[0], good, broken[1], broken[2], broken[3]] }));
  const raw = memory.get(WKEY);
  const storage = loadStorage();
  assert.deepEqual(await storage.getBodyWeights(), [good]);
  assert.deepEqual(await storage.getInvalidBodyWeights(), broken);
  assert.equal(memory.get(WKEY), raw); // 読むだけでは変えない
  // 壊れた記録と同じ日付（12/5）にも新しく保存でき、壊れた記録は残る
  await storage.saveBodyWeight({ date: '2026-12-05', weight: 65.1 });
  await storage.updateBodyWeight('g1', { date: '2026-12-01', weight: 66.2 });
  await assert.rejects(storage.updateBodyWeight('b1', { date: '2026-12-05', weight: 65 }), /見つかりません/);
  await storage.deleteBodyWeight('ないID');
  assert.deepEqual(await storage.getInvalidBodyWeights(), broken);
  assert.deepEqual((await storage.getBodyWeights()).map((e) => [e.date, e.weight]), [['2026-12-05', 65.1], ['2026-12-01', 66.2]]);
  assert.equal(weightBrokenKeys().length, 0); // データ全体の退避とは別の扱い
});

test('体重：データ全体が壊れていたら退避し、警告用の一覧に「体重」として出る。自動では消えない', async () => {
  memory.clear();
  const workoutsRaw = JSON.stringify({ version: 1, workouts: [goodA] });
  memory.set(KEY, workoutsRaw);
  memory.set(WKEY, '{"version":1,"entries":[{"id":"x","date":"2026-12-0');
  const storage = loadStorage();
  await quietly(async () => {
    assert.deepEqual(await storage.getBodyWeights(), []);
    await storage.getBodyWeights(); // 何度読んでも退避は1つ
    assert.equal(weightBrokenKeys().length, 1);
    assert.equal(memory.get(weightBrokenKeys()[0]), '{"version":1,"entries":[{"id":"x","date":"2026-12-0');
    const backups = await storage.getBrokenBackups();
    assert.equal(backups.length, 1);
    assert.equal(backups[0].kind, 'bodyWeights');
    assert.equal(backups[0].content, '{"version":1,"entries":[{"id":"x","date":"2026-12-0');
    // 壊れた後も新しく保存でき、退避データは残る。筋トレ記録には影響しない
    await storage.saveBodyWeight({ date: '2026-12-31', weight: 65 });
    assert.equal((await storage.getBodyWeights()).length, 1);
    assert.equal(weightBrokenKeys().length, 1);
    assert.equal(brokenKeys().length, 0);
    assert.equal(memory.get(KEY), workoutsRaw);
  });
});

test('体重：形が違うデータ（entries が配列でない）も退避してから空で始める', async () => {
  memory.clear();
  memory.set(WKEY, JSON.stringify({ version: 1, entries: 'こわれた' }));
  const storage = loadStorage();
  await quietly(async () => {
    assert.deepEqual(await storage.getBodyWeights(), []);
    assert.equal(weightBrokenKeys().length, 1);
  });
});

test('体重：退避に失敗したら処理を止め、壊れた体重データを上書きしない', async () => {
  memory.clear();
  memory.set(WKEY, '{壊れた体重');
  const storage = loadStorage();
  failSetItem = (key) => key.startsWith(WKEY + '.broken.');
  try {
    await quietly(async () => {
      await assert.rejects(storage.saveBodyWeight({ date: '2026-12-31', weight: 65 }), /退避できませんでした/);
    });
  } finally {
    failSetItem = null;
  }
  assert.equal(memory.get(WKEY), '{壊れた体重');
});

test('退避一覧：筋トレと体重の退避データを古い順にまとめて返す（種類つき）', async () => {
  memory.clear();
  memory.set(KEY + '.broken.1767000003000', '筋トレ2');
  memory.set(WKEY + '.broken.1767000002000', '体重1');
  memory.set(KEY + '.broken.1767000001000', '筋トレ1');
  const storage = loadStorage();
  const backups = await storage.getBrokenBackups();
  assert.deepEqual(backups.map((b) => [b.kind, b.content]), [['workouts', '筋トレ1'], ['bodyWeights', '体重1'], ['workouts', '筋トレ2']]);
});

// ---------- バックアップ（筋トレ＋体重） ----------

// テスト用の体重記録
const wA = { id: 'w1', date: '2026-12-01', weight: 66, createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' };
const wB = { id: 'w2', date: '2026-12-08', weight: 65.4, createdAt: '2026-12-08T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z' };

test('バックアップ：エクスポートに筋トレ記録と体重記録の両方が入る（新しい順）', async () => {
  memory.clear();
  memory.set(KEY, JSON.stringify({ version: 1, workouts: [goodA, goodB] }));
  memory.set(WKEY, JSON.stringify({ version: 1, entries: [wA, wB] }));
  const storage = loadStorage();
  const file = await storage.exportData();
  assert.equal(file.version, 1);
  assert.deepEqual(file.workouts, [goodB, goodA]);
  assert.deepEqual(file.bodyWeights, [wB, wA]);
  assert.ok(!('invalidBodyWeights' in file));
});

test('バックアップ：壊れた体重記録はエクスポートの別の欄に、保存されている形のまま入る', async () => {
  memory.clear();
  const broken = [null, { id: 'b1', date: '2026-12-05', weight: 65.25 }];
  memory.set(WKEY, JSON.stringify({ version: 1, entries: [wA, broken[0], broken[1]] }));
  const storage = loadStorage();
  const file = await storage.exportData();
  assert.deepEqual(file.bodyWeights, [wA]);
  assert.deepEqual(file.invalidBodyWeights, broken);
});

test('バックアップ：エクスポートしたファイルを空のブラウザに読み込むと、筋トレも体重も元どおりになる', async () => {
  memory.clear();
  memory.set(KEY, JSON.stringify({ version: 1, workouts: [goodA, goodB] }));
  memory.set(WKEY, JSON.stringify({ version: 1, entries: [wA, wB] }));
  const file = JSON.parse(JSON.stringify(await loadStorage().exportData()));
  memory.clear();
  const fresh = loadStorage();
  const r = await fresh.importBackup(file);
  assert.deepEqual(r, { workouts: { added: 2, skipped: 0 }, bodyWeights: { added: 2, skipped: 0, conflicts: 0 } });
  assert.deepEqual(await fresh.getWorkouts(), [goodB, goodA]);
  assert.deepEqual(await fresh.getBodyWeights(), [wB, wA]); // id・作成日時・更新日時も元どおり
});

test('バックアップ：同じファイルを2回読み込んでも増えない', async () => {
  memory.clear();
  const storage = loadStorage();
  const file = { app: 'RepLog', version: 1, workouts: [goodA], bodyWeights: [wA, wB] };
  await storage.importBackup(file);
  const r = await storage.importBackup(file);
  assert.deepEqual(r, { workouts: { added: 0, skipped: 1 }, bodyWeights: { added: 0, skipped: 2, conflicts: 0 } });
  assert.equal((await storage.getBodyWeights()).length, 2);
  assert.equal((await storage.getWorkouts()).length, 1);
});

test('バックアップ：同じ日付で値が違う体重は上書きせず、今の値を残して件数を返す', async () => {
  memory.clear();
  const storage = loadStorage();
  const mine = (await storage.saveBodyWeight({ date: '2026-12-01', weight: 64.8 })).entry;
  const r = await storage.importBackup({ workouts: [], bodyWeights: [wA, wB] }); // wA は 12/1・66kg
  assert.deepEqual(r.bodyWeights, { added: 1, skipped: 0, conflicts: 1 });
  const list = await storage.getBodyWeights();
  assert.deepEqual(list.map((e) => [e.date, e.weight]), [['2026-12-08', 65.4], ['2026-12-01', 64.8]]);
  assert.equal(list[1].id, mine.id);
});

test('バックアップ：体重の欄がない昔のファイルも、今までどおり読み込める', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-01', weight: 66 });
  const weightRaw = memory.get(WKEY);
  const oldFile = { app: 'RepLog', version: 1, exportedAt: '2026-11-01T00:00:00.000Z', workouts: [goodA, goodB] };
  const r = await storage.importBackup(oldFile);
  assert.deepEqual(r, { workouts: { added: 2, skipped: 0 }, bodyWeights: { added: 0, skipped: 0, conflicts: 0 } });
  assert.equal(memory.get(WKEY), weightRaw); // 体重記録は変わらない
  // 記録の配列だけのファイルも読み込める
  memory.clear();
  const r2 = await loadStorage().importBackup([goodA]);
  assert.equal(r2.workouts.added, 1);
});

test('バックアップ：体重だけのファイルも読み込め、筋トレ記録は変わらない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  const storage = loadStorage();
  const r = await storage.importBackup({ bodyWeights: [wA] });
  assert.deepEqual(r.bodyWeights, { added: 1, skipped: 0, conflicts: 0 });
  assert.equal(memory.get(KEY), workoutsRaw);
});

test('バックアップ：1件でも正しくなければ、筋トレも体重も何も取り込まない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  const storage = loadStorage();
  await storage.saveBodyWeight({ date: '2026-12-20', weight: 66 });
  const weightRaw = memory.get(WKEY);
  const newWorkout = { date: '2026-12-15', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] };
  const cases = [
    [{ workouts: [newWorkout], bodyWeights: [wA, { date: '2026-12-09', weight: 65.25 }] }, /体重の2件目（2026-12-09）：体重は小数第1位まで/],
    [{ workouts: [newWorkout], bodyWeights: [{ date: '12/9', weight: 65 }] }, /体重の1件目の日付が正しくありません/],
    [{ workouts: [newWorkout], bodyWeights: [null] }, /体重の1件目の形式が正しくありません/],
    [{ workouts: [newWorkout], bodyWeights: [{ date: '2026-12-09', weight: 500 }] }, /20\.0〜300\.0kg/],
    [{ workouts: [newWorkout], bodyWeights: [{ date: '2026-12-09', weight: 65 }, { date: '2026-12-09', weight: 66 }] }, /ファイルの中に複数/],
    [{ workouts: [{ date: '2026-12-15', exercises: [] }], bodyWeights: [wA] }, /1件目の記録（2026-12-15）に種目がありません/],
    [{ workouts: [newWorkout], bodyWeights: 'こわれた' }, /体重の欄の形式/],
    [{ workouts: 'こわれた', bodyWeights: [wA] }, /筋トレ記録の欄の形式/],
    [{ workouts: [], bodyWeights: [] }, /ファイルに記録がありません/],
    [{ app: 'ほかのアプリ' }, /RepLogの記録ファイルではありません/],
    ['ただの文字', /RepLogの記録ファイルではありません/]
  ];
  for (const [file, message] of cases) {
    await assert.rejects(storage.importBackup(file), message);
  }
  assert.equal(memory.get(KEY), workoutsRaw);
  assert.equal(memory.get(WKEY), weightRaw);
});

test('バックアップ：ファイル内の同じ日付・同じ値の体重は1件にまとめる', async () => {
  memory.clear();
  const storage = loadStorage();
  const r = await storage.importBackup({ bodyWeights: [{ date: '2026-12-09', weight: 65 }, { date: '2026-12-09', weight: 65.0 }] });
  assert.deepEqual(r.bodyWeights, { added: 1, skipped: 0, conflicts: 0 });
  const e = (await storage.getBodyWeights())[0];
  assert.ok(e.id && e.createdAt && e.updatedAt); // id などがないファイルでも作られる
});

test('バックアップ：壊れた体重記録の控え（invalidBodyWeights）は読み込まない。今ある壊れた記録は残る', async () => {
  memory.clear();
  const broken = [{ id: 'w1', date: '2026-12-05', weight: '65' }];
  memory.set(WKEY, JSON.stringify({ version: 1, entries: broken }));
  const storage = loadStorage();
  // 壊れた記録と同じIDを持つ記録を読み込んでも、IDがぶつからない
  const r = await storage.importBackup({ bodyWeights: [wA], invalidBodyWeights: [{ date: '2026-12-31', weight: 70 }] });
  assert.deepEqual(r.bodyWeights, { added: 1, skipped: 0, conflicts: 0 });
  assert.deepEqual(await storage.getInvalidBodyWeights(), broken);
  const ids = JSON.parse(memory.get(WKEY)).entries.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual((await storage.getBodyWeights()).map((e) => e.date), ['2026-12-01']);
});

test('バックアップ：体重データが壊れていて退避もできないときは、筋トレ記録も取り込まない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  memory.set(WKEY, '{壊れた体重');
  const storage = loadStorage();
  failSetItem = (key) => key.startsWith(WKEY + '.broken.');
  try {
    await quietly(async () => {
      await assert.rejects(
        storage.importBackup({ workouts: [{ date: '2026-12-15', exercises: [{ name: '懸垂', sets: [{ weight: 0, reps: 8 }] }] }], bodyWeights: [wA] }),
        /退避できませんでした/
      );
    });
  } finally {
    failSetItem = null;
  }
  assert.equal(memory.get(KEY), workoutsRaw);
  assert.equal(memory.get(WKEY), '{壊れた体重');
});

test('バックアップ：これまでの importWorkouts は体重の欄があっても今までどおり（体重は触らない）', async () => {
  memory.clear();
  const storage = loadStorage();
  const r = await storage.importWorkouts({ workouts: [goodA], bodyWeights: [wA] });
  assert.deepEqual(r, { added: 1, skipped: 0 });
  assert.equal(memory.get(WKEY), undefined);
});

// ---------- 週の目標回数（カレンダー） ----------

test('週の目標：まだ設定していなければ4回。設定すると保存され、何も書き込まないで読める', async () => {
  memory.clear();
  const storage = loadStorage();
  assert.equal(await storage.getWeeklyGoal(), 4);
  assert.equal(memory.size, 0); // 読むだけでは何も保存しない
  assert.equal(await storage.setWeeklyGoal(3), 3);
  assert.equal(await storage.getWeeklyGoal(), 3);
  assert.equal(memory.get('replog.weeklyGoal'), '3');
});

test('週の目標：1〜7の整数以外はエラーで、保存されている値は変わらない', async () => {
  memory.clear();
  const storage = loadStorage();
  await storage.setWeeklyGoal(5);
  for (const bad of [0, 8, 3.5, '4', null, undefined, NaN]) {
    await assert.rejects(storage.setWeeklyGoal(bad), /1〜7回の整数/);
  }
  assert.equal(await storage.getWeeklyGoal(), 5);
  await storage.setWeeklyGoal(1);
  await storage.setWeeklyGoal(7);
  assert.equal(await storage.getWeeklyGoal(), 7);
});

test('週の目標：読めない値が入っていたら初期値4として扱う', async () => {
  memory.clear();
  const storage = loadStorage();
  for (const raw of ['こわれた', '0', '9', '2.5', '']) {
    memory.set('replog.weeklyGoal', raw);
    assert.equal(await storage.getWeeklyGoal(), 4);
  }
});

test('週の目標：設定しても筋トレ記録・体重記録は変わらず、バックアップの形も変わらない', async () => {
  const workoutsRaw = seedWorkoutsForWeightTest();
  memory.set(WKEY, JSON.stringify({ version: 1, entries: [wA] }));
  const weightRaw = memory.get(WKEY);
  const storage = loadStorage();
  await storage.setWeeklyGoal(6);
  assert.equal(memory.get(KEY), workoutsRaw);
  assert.equal(memory.get(WKEY), weightRaw);
  const file = await storage.exportData();
  assert.deepEqual(Object.keys(file), ['app', 'version', 'exportedAt', 'workouts', 'bodyWeights']);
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
