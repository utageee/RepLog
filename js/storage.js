/* =========================================================
   storage.js ― データ保存の担当
   ---------------------------------------------------------
   画面（app.js）はここにある関数だけを使ってデータを読み書きします。
   将来クラウド保存に移行するときは、このファイルの中身だけを
   書き換えればよいようにしています。

   どの関数も Promise を返します（async 関数）。
   今は localStorage なので一瞬で終わりますが、クラウドだと
   通信に時間がかかるため、最初から「待つ」前提の形にしています。

   保存するデータの形:
   {
     version: 1,
     workouts: [
       {
         id: "lq3x9a-4f2k",
         date: "2026-11-09",
         exercises: [
           { name: "ベンチプレス", sets: [ { weight: 60, reps: 10 }, ... ] }
         ],
         createdAt: "2026-11-09T05:00:00.000Z"
       }
     ]
   }
   ========================================================= */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'replog.data.v1';
  var DATA_VERSION = 1;
  // 種目名のルール（exercise-name.js）。index.html で先に読み込んでおく
  var ExerciseName = global.RepLogExerciseName;

  function createEmptyData() {
    return { version: DATA_VERSION, workouts: [] };
  }

  // localStorage からデータ全体を読み込む
  function readData() {
    var raw = global.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createEmptyData();
    }
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.workouts)) {
        throw new Error('データの形式が正しくありません');
      }
      return data;
    } catch (error) {
      // 壊れたデータは消さずに別の場所へ退避してから、空の状態で始める
      backupBrokenData(raw);
      console.error('保存データを読み込めませんでした。退避しました。', error);
      return createEmptyData();
    }
  }

  // ---------- 壊れたデータの退避 ----------
  // 退避先の名前は "replog.data.v1.broken.退避した時刻（ミリ秒）"（以前から同じ形式）
  var BROKEN_PREFIX = STORAGE_KEY + '.broken.';

  // 最後にエクスポート（バックアップ）した日時の保存先。記録本体とは別の場所にする
  var LAST_BACKUP_KEY = 'replog.lastBackupAt';

  // 退避済みデータの保存名（キー）の一覧を、古い順に返す
  function listBrokenKeys() {
    var storageArea = global.localStorage;
    var keys = [];
    for (var i = 0; i < storageArea.length; i++) {
      var key = storageArea.key(i);
      if (key && key.indexOf(BROKEN_PREFIX) === 0) keys.push(key);
    }
    return keys.sort(function (a, b) {
      return Number(a.slice(BROKEN_PREFIX.length)) - Number(b.slice(BROKEN_PREFIX.length));
    });
  }

  // 壊れたデータを退避する
  // ・まったく同じ内容がすでに退避されていれば、新しく退避しない（重複防止）
  // ・退避できなかったらエラーにする。読み込みがエラーになれば、その後の保存処理も止まるので、
  //   壊れた元データが新しいデータで上書きされて失われることがない
  function backupBrokenData(raw) {
    var alreadySaved = listBrokenKeys().some(function (key) {
      return global.localStorage.getItem(key) === raw;
    });
    if (alreadySaved) return;
    try {
      global.localStorage.setItem(BROKEN_PREFIX + Date.now(), raw);
    } catch (error) {
      throw new Error('壊れた保存データを退避できませんでした。データを守るため処理を中止しました（' + error.message + '）');
    }
  }

  // データ全体を localStorage に書き込む
  function writeData(data) {
    global.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  // 重複しにくいIDを作る（時刻 + ランダム文字）
  function createId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  // 新しい順（日付の新しい順 → 同じ日なら作成が新しい順）に並べる
  function sortNewestFirst(workouts) {
    return workouts.slice().sort(function (a, b) {
      if (a.date !== b.date) {
        return a.date < b.date ? 1 : -1;
      }
      return a.createdAt < b.createdAt ? 1 : -1;
    });
  }

  // 呼び出し側が戻り値を書き換えても保存データに影響しないようコピーを返す
  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  // ---------- インポート用 ----------

  // 読み込んだ記録1件が正しい形かチェックし、必要な項目だけを取り出す
  // おかしなところがあればエラーを投げる（何件目のどこが悪いかをメッセージに入れる）
  function normalizeImportedWorkout(workout, index) {
    var label = (index + 1) + '件目の記録';
    if (!workout || typeof workout !== 'object') throw new Error(label + 'の形式が正しくありません');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(workout.date)) throw new Error(label + 'の日付が正しくありません');
    label += '（' + workout.date + '）';
    if (!Array.isArray(workout.exercises) || workout.exercises.length === 0) {
      throw new Error(label + 'に種目がありません');
    }
    var exercises = workout.exercises.map(function (exercise) {
      var name = exercise && typeof exercise.name === 'string' ? exercise.name.trim() : '';
      if (!name) throw new Error(label + 'に種目名がない種目があります');
      if (!Array.isArray(exercise.sets) || exercise.sets.length === 0) {
        throw new Error(label + 'の「' + name + '」にセットがありません');
      }
      var sets = exercise.sets.map(function (set) {
        var ok = set &&
          typeof set.weight === 'number' && Number.isFinite(set.weight) && set.weight >= 0 &&
          Number.isInteger(set.reps) && set.reps > 0;
        if (!ok) throw new Error(label + 'の「' + name + '」に正しくないセットがあります');
        return { weight: set.weight, reps: set.reps };
      });
      return { name: name, sets: sets };
    });
    return {
      id: typeof workout.id === 'string' && workout.id ? workout.id : null,
      date: workout.date,
      exercises: exercises,
      createdAt: typeof workout.createdAt === 'string' ? workout.createdAt : null
    };
  }

  // ---------- 壊れた記録の判定 ----------
  // 記録1件が正常な形か。インポートと同じ基準に加えて、編集・削除に必要なIDがあること
  // 壊れた記録は画面には渡さないが、保存データからは消さない
  function isValidWorkout(workout) {
    if (!workout || typeof workout.id !== 'string' || !workout.id) return false;
    try {
      normalizeImportedWorkout(workout, 0);
      return true;
    } catch (error) {
      return false;
    }
  }

  function validOnly(workouts) {
    return workouts.filter(isValidWorkout);
  }

  // 「日付＋種目＋セット」が同じなら同じ記録とみなすための文字列
  function workoutContentKey(workout) {
    return JSON.stringify([
      workout.date,
      workout.exercises.map(function (ex) {
        return [ex.name, ex.sets.map(function (s) { return [s.weight, s.reps]; })];
      })
    ]);
  }

  // 新規保存・編集で共通の入力チェック。保存する種目の配列（コピー）を返す
  // これから保存する内容だけ、種目名の空白を整える（他の既存記録は変更しない）
  function prepareExercises(workout) {
    if (!workout || !/^\d{4}-\d{2}-\d{2}$/.test(workout.date)) {
      throw new Error('日付が正しくありません');
    }
    if (!Array.isArray(workout.exercises) || workout.exercises.length === 0) {
      throw new Error('種目がありません');
    }
    var exercises = clone(workout.exercises);
    exercises.forEach(function (exercise) {
      exercise.name = ExerciseName.toDisplayName(exercise.name);
    });
    return exercises;
  }

  var RepLogStorage = {
    /** 保存済みトレーニングを新しい順で全件取得（壊れた記録は含めない） */
    getWorkouts: async function () {
      return clone(sortNewestFirst(validOnly(readData().workouts)));
    },

    /**
     * 壊れていて表示できない記録の一覧（保存されている形のまま）。読むだけで、削除はしない
     */
    getInvalidWorkouts: async function () {
      return clone(readData().workouts.filter(function (w) {
        return !isValidWorkout(w);
      }));
    },

    /**
     * 1日分のトレーニングを保存
     * @param {{date: string, exercises: Array}} workout
     * @returns 保存されたトレーニング（id・作成日時つき）
     */
    addWorkout: async function (workout) {
      var exercises = prepareExercises(workout);
      var data = readData();
      var saved = {
        id: createId(),
        date: workout.date,
        exercises: exercises,
        createdAt: new Date().toISOString()
      };
      data.workouts.push(saved);
      writeData(data);
      return clone(saved);
    },

    /**
     * 保存済みのトレーニングを編集する（日付と種目・セットを書き換える）
     * ・id と作成日時（createdAt）はそのまま残す
     * ・他の記録には触らない
     * @param {string} id 編集する記録のID
     * @param {{date: string, exercises: Array}} workout 新しい内容
     * @returns 編集後のトレーニング
     */
    updateWorkout: async function (id, workout) {
      var exercises = prepareExercises(workout); // 内容が正しくなければここでエラー（データは変わらない）
      var data = readData();
      var target = null;
      for (var i = 0; i < data.workouts.length; i++) {
        var w = data.workouts[i];
        // 編集できるのは正常な記録だけ（壊れた記録が混ざっていても止まらない）
        if (isValidWorkout(w) && w.id === id) {
          target = w;
          break;
        }
      }
      if (!target) {
        throw new Error('編集する記録が見つかりません（削除された可能性があります）');
      }
      target.date = workout.date;
      target.exercises = exercises;
      writeData(data);
      return clone(target);
    },

    /** IDを指定してトレーニングを削除 */
    deleteWorkout: async function (id) {
      var data = readData();
      var before = data.workouts.length;
      data.workouts = data.workouts.filter(function (w) {
        return !(w && w.id === id); // 壊れた記録（null など）が混ざっていても止まらない
      });
      writeData(data);
      return data.workouts.length < before; // 削除できたら true
    },

    /**
     * 指定した種目の「直近の過去記録」を1件取得（読み取り専用・保存データは変更しない）
     * beforeDate より前の日付だけを対象にする（同じ日付の記録は含めない）
     * @param {string} exerciseName 種目名（例: "ベンチプレス"）
     * @param {string} beforeDate   基準の日付（例: "2026-12-03"）
     * @returns {{date: string, sets: Array}|null} 見つからなければ null
     */
    getLatestExerciseRecord: async function (exerciseName, beforeDate) {
      if (!ExerciseName.toKey(exerciseName) || !/^\d{4}-\d{2}-\d{2}$/.test(beforeDate)) {
        return null;
      }
      // 新しい順に並べて、条件に合う最初の記録を探す
      var workouts = sortNewestFirst(validOnly(readData().workouts)); // 壊れた記録は使わない
      for (var i = 0; i < workouts.length; i++) {
        var workout = workouts[i];
        // "YYYY-MM-DD" 形式の文字列は、そのまま大小比較すると日付の前後比較になる
        if (!(workout.date < beforeDate)) continue;
        var exercises = Array.isArray(workout.exercises) ? workout.exercises : [];
        for (var j = 0; j < exercises.length; j++) {
          var exercise = exercises[j];
          // 空白の違いだけなら同じ種目として扱う
          if (exercise && ExerciseName.isSame(exercise.name, exerciseName) &&
              Array.isArray(exercise.sets) && exercise.sets.length > 0) {
            // コピーを返すので、受け取った側が書き換えても保存データは変わらない
            return clone({ date: workout.date, sets: exercise.sets });
          }
        }
      }
      return null;
    },

    /**
     * 記録をまとめて取り込む（今ある記録は消さず、追加だけする）
     * @param {Object|Array} input エクスポートしたファイルの中身（{ workouts: [...] }）または記録の配列
     * @returns {{added: number, skipped: number}} 追加した件数と、重複のため追加しなかった件数
     *
     * ・1件でも正しくない記録があれば、何も取り込まずにエラーにする（中途半端に入らないように）
     * ・同じIDの記録、または「日付＋種目＋セット」がまったく同じ記録はスキップする
     *   （同じファイルを2回読み込んでも重複しない）
     */
    importWorkouts: async function (input) {
      var list = Array.isArray(input) ? input : input && input.workouts;
      if (!Array.isArray(list)) {
        throw new Error('RepLogの記録ファイルではありません');
      }
      if (list.length === 0) {
        throw new Error('ファイルに記録がありません');
      }
      // 先に全件チェック（ここでエラーになれば保存データには一切触らない）
      var incoming = list.map(normalizeImportedWorkout);

      var data = readData();
      var usedIds = {};
      var usedKeys = {};
      data.workouts.forEach(function (w) {
        if (!isValidWorkout(w)) {
          // 壊れた記録はそのまま残す。IDがあれば、新しい記録と同じIDにならないよう予約だけする
          if (w && typeof w.id === 'string' && w.id) usedIds[w.id] = true;
          return;
        }
        usedIds[w.id] = true;
        usedKeys[workoutContentKey(w)] = true;
      });

      var added = 0;
      var skipped = 0;
      incoming.forEach(function (w) {
        var key = workoutContentKey(w);
        if ((w.id && usedIds[w.id]) || usedKeys[key]) {
          skipped++;
          return;
        }
        var id = w.id || createId();
        while (usedIds[id]) id = createId(); // 念のためIDの重複を避ける
        data.workouts.push({
          id: id,
          date: w.date,
          exercises: w.exercises,
          createdAt: w.createdAt || new Date().toISOString()
        });
        usedIds[id] = true;
        usedKeys[key] = true;
        added++;
      });

      if (added > 0) writeData(data);
      return { added: added, skipped: skipped };
    },

    /**
     * 退避されている壊れたデータの一覧（古い順）。読むだけで、削除はしない
     * @returns [{ key: 保存名, savedAt: 退避した日時（ISO形式）または null, content: 元の文字そのまま }]
     */
    getBrokenBackups: async function () {
      return listBrokenKeys().map(function (key) {
        var time = Number(key.slice(BROKEN_PREFIX.length));
        return {
          key: key,
          savedAt: Number.isFinite(time) && time > 0 ? new Date(time).toISOString() : null,
          content: global.localStorage.getItem(key)
        };
      });
    },

    /**
     * 最後にバックアップ（エクスポート）した日時を取得
     * @returns {string|null} ISO形式の日時。まだない・読めない値なら null
     */
    getLastBackupAt: async function () {
      var value = global.localStorage.getItem(LAST_BACKUP_KEY);
      if (!value || !Number.isFinite(new Date(value).getTime())) return null;
      return value;
    },

    /**
     * バックアップ（エクスポート）した日時を記録する。記録本体には触らない
     * @param {string} [isoString] 省略すると今の日時
     */
    setLastBackupAt: async function (isoString) {
      var value = isoString || new Date().toISOString();
      if (!Number.isFinite(new Date(value).getTime())) {
        throw new Error('日時が正しくありません');
      }
      global.localStorage.setItem(LAST_BACKUP_KEY, value);
      return value;
    },

    /** エクスポート用にデータ全体を取得 */
    exportData: async function () {
      var data = readData();
      var result = {
        app: 'RepLog',
        version: data.version,
        exportedAt: new Date().toISOString(),
        // 正常な記録。この部分だけでインポート（復元）できる
        workouts: sortNewestFirst(validOnly(data.workouts))
      };
      // 壊れた記録は別の欄に、保存されている形のまま入れる（インポートでは読み飛ばされる）
      var invalid = data.workouts.filter(function (w) { return !isValidWorkout(w); });
      if (invalid.length > 0) result.invalidWorkouts = invalid;
      return result;
    }
  };

  global.RepLogStorage = RepLogStorage;
})(typeof window !== 'undefined' ? window : globalThis);
