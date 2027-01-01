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

   体重記録は筋トレ記録とは別のキー（replog.bodyweight.v1）に保存します。
   形は下の「体重記録」の部分を参照してください。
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
      backupBrokenData(raw, BROKEN_PREFIX);
      console.error('保存データを読み込めませんでした。退避しました。', error);
      return createEmptyData();
    }
  }

  // ---------- 壊れたデータの退避 ----------
  // 退避先の名前は "replog.data.v1.broken.退避した時刻（ミリ秒）"（以前から同じ形式）
  var BROKEN_PREFIX = STORAGE_KEY + '.broken.';

  // 最後にエクスポート（バックアップ）した日時の保存先。記録本体とは別の場所にする
  var LAST_BACKUP_KEY = 'replog.lastBackupAt';

  // 週の目標回数（カレンダー用）の保存先。記録本体とは別の場所にする
  var WEEKLY_GOAL_KEY = 'replog.weeklyGoal';
  var WEEKLY_GOAL_DEFAULT = 4;
  var WEEKLY_GOAL_MIN = 1;
  var WEEKLY_GOAL_MAX = 7;

  // 退避済みデータの保存名（キー）の一覧を、古い順に返す
  // prefix：どのデータの退避か（筋トレ記録なら BROKEN_PREFIX、体重なら WEIGHT_BROKEN_PREFIX）
  function listBrokenKeys(prefix) {
    var storageArea = global.localStorage;
    var keys = [];
    for (var i = 0; i < storageArea.length; i++) {
      var key = storageArea.key(i);
      if (key && key.indexOf(prefix) === 0) keys.push(key);
    }
    return keys.sort(function (a, b) {
      return Number(a.slice(prefix.length)) - Number(b.slice(prefix.length));
    });
  }

  // 壊れたデータを退避する
  // ・まったく同じ内容がすでに退避されていれば、新しく退避しない（重複防止）
  // ・退避できなかったらエラーにする。読み込みがエラーになれば、その後の保存処理も止まるので、
  //   壊れた元データが新しいデータで上書きされて失われることがない
  function backupBrokenData(raw, prefix) {
    var alreadySaved = listBrokenKeys(prefix).some(function (key) {
      return global.localStorage.getItem(key) === raw;
    });
    if (alreadySaved) return;
    try {
      global.localStorage.setItem(prefix + Date.now(), raw);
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

  // =========================================================
  // 体重記録（筋トレ記録とは別の場所に保存する）
  // ---------------------------------------------------------
  // 保存するデータの形（キー：replog.bodyweight.v1）:
  // {
  //   version: 1,
  //   entries: [
  //     { id: "lq3x9a-4f2k", date: "2026-12-31", weight: 65.4,
  //       createdAt: "2026-12-31T05:00:00.000Z", updatedAt: "2026-12-31T05:00:00.000Z" }
  //   ]
  // }
  // ・1日につき1件（同じ日付は更新する）
  // ・記録のない日はデータを作らない（0kg として扱わない）
  // =========================================================
  var WEIGHT_STORAGE_KEY = 'replog.bodyweight.v1';
  var WEIGHT_DATA_VERSION = 1;
  var WEIGHT_BROKEN_PREFIX = WEIGHT_STORAGE_KEY + '.broken.';
  var WEIGHT_MIN = 20;
  var WEIGHT_MAX = 300;

  function createEmptyWeightData() {
    return { version: WEIGHT_DATA_VERSION, entries: [] };
  }

  // 体重データ全体を読み込む。壊れていたら筋トレ記録と同じように退避してから空で始める
  function readWeightData() {
    var raw = global.localStorage.getItem(WEIGHT_STORAGE_KEY);
    if (!raw) {
      return createEmptyWeightData();
    }
    try {
      var data = JSON.parse(raw);
      if (!data || !Array.isArray(data.entries)) {
        throw new Error('体重データの形式が正しくありません');
      }
      return data;
    } catch (error) {
      backupBrokenData(raw, WEIGHT_BROKEN_PREFIX);
      console.error('体重データを読み込めませんでした。退避しました。', error);
      return createEmptyWeightData();
    }
  }

  function writeWeightData(data) {
    global.localStorage.setItem(WEIGHT_STORAGE_KEY, JSON.stringify(data));
  }

  // 体重の値をチェックする。正しければ小数第1位にそろえた数値を返し、だめならエラー
  // ・小数第2位以上がある値（例：65.25）は勝手に丸めずエラーにする
  function checkWeight(weight) {
    if (typeof weight !== 'number' || !Number.isFinite(weight)) {
      throw new Error('体重を数字で入力してください');
    }
    if (weight < WEIGHT_MIN || weight > WEIGHT_MAX) {
      throw new Error('体重は' + WEIGHT_MIN + '.0〜' + WEIGHT_MAX + '.0kgの範囲で入力してください');
    }
    var tenTimes = Math.round(weight * 10);
    if (Math.abs(weight * 10 - tenTimes) > 1e-6) {
      throw new Error('体重は小数第1位まで入力してください（例：65.4）');
    }
    return tenTimes / 10;
  }

  function checkDate(date) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      throw new Error('日付が正しくありません');
    }
    return date;
  }

  // 体重記録1件が正常な形か。壊れた記録は画面には渡さないが、保存データからは消さない
  function isValidWeightEntry(entry) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) return false;
    try {
      checkDate(entry.date);
      checkWeight(entry.weight);
      return true;
    } catch (error) {
      return false;
    }
  }

  // 日付の新しい順に並べる（同じ日付は1件だけの決まりなので、日付だけで並べる）
  function sortWeightsNewestFirst(entries) {
    return entries.slice().sort(function (a, b) {
      if (a.date === b.date) return 0;
      return a.date < b.date ? 1 : -1;
    });
  }

  // 指定した日付の（正常な）体重記録を探す。なければ null
  function findWeightByDate(entries, date) {
    for (var i = 0; i < entries.length; i++) {
      if (isValidWeightEntry(entries[i]) && entries[i].date === date) return entries[i];
    }
    return null;
  }

  // ---------- インポート（取り込み）の共通処理 ----------

  // チェック済みの筋トレ記録を data に追加する（今ある記録は消さない）。data を書き換えるだけで保存はしない
  // ・同じIDの記録、または「日付＋種目＋セット」がまったく同じ記録はスキップする
  function mergeWorkouts(data, incoming) {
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
    return { added: added, skipped: skipped };
  }

  // ファイルの体重記録を全件チェックし、必要な項目だけを取り出す。おかしければエラー（何件目かを入れる）
  // ・ファイルの中に同じ日付が2件あり、値が違うときはエラー（どちらが正しいか決められないため）
  // ・まったく同じ値の重複は1件にまとめる
  function normalizeImportedWeights(list) {
    var byDate = {};
    var result = [];
    list.forEach(function (entry, index) {
      var label = '体重の' + (index + 1) + '件目';
      if (!entry || typeof entry !== 'object') throw new Error(label + 'の形式が正しくありません');
      if (typeof entry.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(entry.date)) {
        throw new Error(label + 'の日付が正しくありません');
      }
      label += '（' + entry.date + '）';
      var weight;
      try {
        weight = checkWeight(entry.weight);
      } catch (error) {
        throw new Error(label + '：' + error.message);
      }
      if (byDate[entry.date] !== undefined) {
        if (byDate[entry.date] !== weight) {
          throw new Error(label + '：同じ日付の体重がファイルの中に複数あり、値が違います');
        }
        return;
      }
      byDate[entry.date] = weight;
      result.push({
        id: typeof entry.id === 'string' && entry.id ? entry.id : null,
        date: entry.date,
        weight: weight,
        createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : null,
        updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : null
      });
    });
    return result;
  }

  // チェック済みの体重記録を weightData に追加する（今ある記録は消さない・上書きしない）
  // ・同じ日付の記録がすでにあり、同じ値 → skipped
  // ・同じ日付の記録がすでにあり、違う値 → 今の値を残す（conflicts）
  function mergeWeights(weightData, incoming) {
    var usedIds = {};
    weightData.entries.forEach(function (entry) {
      // 壊れた記録も残す。IDがあれば、新しい記録と同じIDにならないよう予約だけする
      if (entry && typeof entry.id === 'string' && entry.id) usedIds[entry.id] = true;
    });
    var added = 0;
    var skipped = 0;
    var conflicts = 0;
    incoming.forEach(function (w) {
      var existing = findWeightByDate(weightData.entries, w.date);
      if (existing) {
        if (existing.weight === w.weight) skipped++;
        else conflicts++;
        return;
      }
      var id = w.id || createId();
      while (usedIds[id]) id = createId();
      var now = new Date().toISOString();
      weightData.entries.push({
        id: id,
        date: w.date,
        weight: w.weight,
        createdAt: w.createdAt || now,
        updatedAt: w.updatedAt || w.createdAt || now
      });
      usedIds[id] = true;
      added++;
    });
    return { added: added, skipped: skipped, conflicts: conflicts };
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
      var result = mergeWorkouts(data, incoming);
      if (result.added > 0) writeData(data);
      return result;
    },

    /**
     * バックアップファイルから、筋トレ記録と体重記録をまとめて取り込む（今ある記録は消さず、追加だけする）
     * @param {Object|Array} input ファイルの中身（{ workouts: [...], bodyWeights: [...] }）。
     *        体重の欄がない昔のファイルや、記録の配列だけでもよい
     * @returns {{ workouts: {added, skipped}, bodyWeights: {added, skipped, conflicts} }}
     *
     * ・筋トレも体重も先に全件チェックし、1件でも正しくなければ何も取り込まずにエラーにする
     * ・同じ日付の体重がすでにあるとき：同じ値ならスキップ、違う値なら今の値を残す（conflicts に数える）
     * ・invalidWorkouts / invalidBodyWeights の欄（壊れた記録の控え）は読まない
     */
    importBackup: async function (input) {
      var workoutList = Array.isArray(input) ? input : input && input.workouts;
      var weightList = Array.isArray(input) ? undefined : input && input.bodyWeights;
      if (workoutList !== undefined && !Array.isArray(workoutList)) {
        throw new Error('筋トレ記録の欄の形式が正しくありません');
      }
      if (weightList !== undefined && !Array.isArray(weightList)) {
        throw new Error('体重の欄の形式が正しくありません');
      }
      if (!Array.isArray(workoutList) && !Array.isArray(weightList)) {
        throw new Error('RepLogの記録ファイルではありません');
      }
      workoutList = workoutList || [];
      weightList = weightList || [];
      if (workoutList.length === 0 && weightList.length === 0) {
        throw new Error('ファイルに記録がありません');
      }

      // 先に全件チェック（ここでエラーになれば保存データには一切触らない）
      var incomingWorkouts = workoutList.map(normalizeImportedWorkout);
      var incomingWeights = normalizeImportedWeights(weightList);

      // 体重データが壊れていて退避できない場合は、ここでエラーになり筋トレ記録も書き込まない
      var data = readData();
      var weightData = readWeightData();

      var workoutResult = mergeWorkouts(data, incomingWorkouts);
      var weightResult = mergeWeights(weightData, incomingWeights);
      // 別々の場所に書き込む。もし2つ目で失敗しても、1つ目に「追加」されるだけで既存の記録は消えない
      if (workoutResult.added > 0) writeData(data);
      if (weightResult.added > 0) writeWeightData(weightData);
      return { workouts: workoutResult, bodyWeights: weightResult };
    },

    // ---------- 体重記録 ----------

    /** 体重記録を日付の新しい順で全件取得（壊れた記録は含めない） */
    getBodyWeights: async function () {
      return clone(sortWeightsNewestFirst(readWeightData().entries.filter(isValidWeightEntry)));
    },

    /** 壊れていて使えない体重記録の一覧（保存されている形のまま）。読むだけで、削除はしない */
    getInvalidBodyWeights: async function () {
      return clone(readWeightData().entries.filter(function (entry) {
        return !isValidWeightEntry(entry);
      }));
    },

    /**
     * 指定した日付の体重記録を1件取得（読むだけ）
     * @returns 体重記録、なければ null
     */
    getBodyWeightByDate: async function (date) {
      var found = findWeightByDate(readWeightData().entries, date);
      return found ? clone(found) : null;
    },

    /**
     * その日の体重を保存する。同じ日付の記録がなければ追加し、あれば体重を更新する
     * @param {{date: string, weight: number}} input
     * @returns {{entry: Object, created: boolean}} 保存した記録と、新しく追加したか（false なら更新）
     */
    saveBodyWeight: async function (input) {
      var date = checkDate(input && input.date); // 正しくなければここでエラー（データは変わらない）
      var weight = checkWeight(input.weight);
      var data = readWeightData();
      var now = new Date().toISOString();
      var existing = findWeightByDate(data.entries, date);
      if (existing) {
        existing.weight = weight;
        existing.updatedAt = now;
        writeWeightData(data);
        return { entry: clone(existing), created: false };
      }
      var entry = { id: createId(), date: date, weight: weight, createdAt: now, updatedAt: now };
      data.entries.push(entry);
      writeWeightData(data);
      return { entry: clone(entry), created: true };
    },

    /**
     * 保存済みの体重記録を編集する（日付も変えられる）
     * ・変更先の日付に別の記録があればエラー（1日1件の決まりを守るため。何も変えない）
     * ・id と作成日時（createdAt）はそのまま残す
     */
    updateBodyWeight: async function (id, input) {
      var date = checkDate(input && input.date);
      var weight = checkWeight(input.weight);
      var data = readWeightData();
      var target = null;
      for (var i = 0; i < data.entries.length; i++) {
        if (isValidWeightEntry(data.entries[i]) && data.entries[i].id === id) {
          target = data.entries[i];
          break;
        }
      }
      if (!target) {
        throw new Error('編集する体重記録が見つかりません（削除された可能性があります）');
      }
      var sameDate = findWeightByDate(data.entries, date);
      if (sameDate && sameDate !== target) {
        throw new Error('その日の体重はすでに記録されています');
      }
      target.date = date;
      target.weight = weight;
      target.updatedAt = new Date().toISOString();
      writeWeightData(data);
      return clone(target);
    },

    /** IDを指定して体重記録を削除。削除できたら true */
    deleteBodyWeight: async function (id) {
      var data = readWeightData();
      var before = data.entries.length;
      data.entries = data.entries.filter(function (entry) {
        return !(entry && entry.id === id); // 壊れた記録（null など）が混ざっていても止まらない
      });
      if (data.entries.length === before) return false; // 見つからなければ何も書き込まない
      writeWeightData(data);
      return true;
    },

    /**
     * 退避されている壊れたデータの一覧（古い順）。読むだけで、削除はしない
     * 筋トレ記録と体重記録、両方の退避データを含む
     * @returns [{ key: 保存名, kind: 'workouts' または 'bodyWeights',
     *             savedAt: 退避した日時（ISO形式）または null, content: 元の文字そのまま }]
     */
    getBrokenBackups: async function () {
      function toBackup(prefix, kind) {
        return function (key) {
          var time = Number(key.slice(prefix.length));
          return {
            key: key,
            kind: kind,
            savedAt: Number.isFinite(time) && time > 0 ? new Date(time).toISOString() : null,
            content: global.localStorage.getItem(key)
          };
        };
      }
      var list = listBrokenKeys(BROKEN_PREFIX).map(toBackup(BROKEN_PREFIX, 'workouts'))
        .concat(listBrokenKeys(WEIGHT_BROKEN_PREFIX).map(toBackup(WEIGHT_BROKEN_PREFIX, 'bodyWeights')));
      return list.sort(function (a, b) {
        return (a.savedAt || '') < (b.savedAt || '') ? -1 : (a.savedAt || '') > (b.savedAt || '') ? 1 : 0;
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

    /**
     * 週の目標回数（カレンダー用）を取得
     * @returns {number} 1〜7。まだ設定していない・読めない値なら 4（初期値）
     */
    getWeeklyGoal: async function () {
      var value = Number(global.localStorage.getItem(WEEKLY_GOAL_KEY));
      if (!Number.isInteger(value) || value < WEEKLY_GOAL_MIN || value > WEEKLY_GOAL_MAX) {
        return WEEKLY_GOAL_DEFAULT;
      }
      return value;
    },

    /**
     * 週の目標回数を保存する。記録本体には触らない
     * @param {number} goal 1〜7の整数
     */
    setWeeklyGoal: async function (goal) {
      if (!Number.isInteger(goal) || goal < WEEKLY_GOAL_MIN || goal > WEEKLY_GOAL_MAX) {
        throw new Error('週の目標は' + WEEKLY_GOAL_MIN + '〜' + WEEKLY_GOAL_MAX + '回の整数で設定してください');
      }
      global.localStorage.setItem(WEEKLY_GOAL_KEY, String(goal));
      return goal;
    },

    /**
     * エクスポート用にデータ全体を取得
     * ・workouts（筋トレ記録）の形は以前と同じ。古いアプリでも筋トレ記録はそのまま復元できる
     * ・bodyWeights（体重記録）は追加の欄。古いアプリは読み飛ばす
     */
    exportData: async function () {
      var data = readData();
      var weightData = readWeightData();
      var result = {
        app: 'RepLog',
        version: data.version,
        exportedAt: new Date().toISOString(),
        // 正常な記録。この部分だけでインポート（復元）できる
        workouts: sortNewestFirst(validOnly(data.workouts)),
        bodyWeights: sortWeightsNewestFirst(weightData.entries.filter(isValidWeightEntry))
      };
      // 壊れた記録は別の欄に、保存されている形のまま入れる（インポートでは読み飛ばされる）
      var invalid = data.workouts.filter(function (w) { return !isValidWorkout(w); });
      if (invalid.length > 0) result.invalidWorkouts = invalid;
      var invalidWeights = weightData.entries.filter(function (entry) { return !isValidWeightEntry(entry); });
      if (invalidWeights.length > 0) result.invalidBodyWeights = invalidWeights;
      return result;
    }
  };

  global.RepLogStorage = RepLogStorage;
})(typeof window !== 'undefined' ? window : globalThis);
