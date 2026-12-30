/* =========================================================
   analytics.js ― グラフ用の集計担当
   ---------------------------------------------------------
   保存済みの記録（workouts の配列）を受け取り、
   「日付ごとの最高重量」などの数値を計算して返します。

   ・画面（HTML）には一切触りません。
   ・localStorage も直接読みません（記録は引数で受け取る）。
   こうしておくと、将来ほかの人の記録（SNS）やクラウドの記録でも、
   同じ関数でそのまま集計できます。

   【同じ日付に複数の記録がある場合の集計ルール】
   1日に何回保存していても、同じ種目を何回追加していても、
   その日の同じ種目のセットをすべてまとめて「1日分」として計算します。
   グラフの点は1日につき1つです（重複しません）。
   ========================================================= */
(function (global) {
  'use strict';

  // 種目名のルール（exercise-name.js）。index.html で先に読み込んでおく
  var ExerciseName = global.RepLogExerciseName;

  // グラフの表示項目
  var METRICS = {
    maxWeight: { label: '最高重量', unit: 'kg' },
    maxReps: { label: '最大回数', unit: '回' },
    volume: { label: '総負荷量', unit: 'kg' }
  };

  // 数値として正しいセットだけを取り出す（壊れたデータが混ざっていても止まらないように）
  // 重量0（自重）は正しい記録として残す
  function getValidSets(exercise) {
    if (!exercise || !Array.isArray(exercise.sets)) return [];
    return exercise.sets.filter(function (set) {
      return (
        set &&
        typeof set.weight === 'number' && Number.isFinite(set.weight) && set.weight >= 0 &&
        typeof set.reps === 'number' && Number.isFinite(set.reps) && set.reps > 0
      );
    });
  }

  /**
   * 記録に出てくる種目名の一覧（重複なし・最近やった順）
   * 空白だけが違う名前は1つにまとめる。表示名は次の順で決める
   *   1. preferredNames（定番種目など）に同じ種目があればその名前
   *   2. なければ、一番最近の記録で使った名前（空白を整えたもの）
   * @param {Array} workouts
   * @param {Array<string>} [preferredNames] 優先して使う名前の一覧
   */
  function getExerciseNames(workouts, preferredNames) {
    var sorted = (workouts || []).slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (a.createdAt || '') < (b.createdAt || '') ? 1 : -1;
    });
    var preferredByKey = {};
    (preferredNames || []).forEach(function (name) {
      preferredByKey[ExerciseName.toKey(name)] = name;
    });
    var names = [];
    var seenKeys = {};
    sorted.forEach(function (workout) {
      (workout.exercises || []).forEach(function (exercise) {
        if (!exercise || getValidSets(exercise).length === 0) return;
        var key = ExerciseName.toKey(exercise.name);
        if (!key || seenKeys[key]) return;
        seenKeys[key] = true;
        names.push(preferredByKey[key] || ExerciseName.toDisplayName(exercise.name));
      });
    });
    return names;
  }

  /**
   * 指定した種目のセットを日付ごとにまとめる（古い日付 → 新しい日付の順）
   * @returns [{ date: "2026-11-05", sets: [{weight, reps}, ...] }, ...]
   */
  function collectDailySets(workouts, exerciseName) {
    var byDate = {};
    (workouts || []).forEach(function (workout) {
      (workout.exercises || []).forEach(function (exercise) {
        // 空白の違いだけなら同じ種目として集計する
        if (!exercise || !ExerciseName.isSame(exercise.name, exerciseName)) return;
        var sets = getValidSets(exercise);
        if (sets.length === 0) return;
        if (!byDate[workout.date]) byDate[workout.date] = [];
        sets.forEach(function (set) {
          byDate[workout.date].push({ weight: set.weight, reps: set.reps });
        });
      });
    });
    return Object.keys(byDate)
      .sort()
      .map(function (date) {
        return { date: date, sets: byDate[date] };
      });
  }

  /**
   * その種目で使った重量の一覧（軽い順）と、それぞれのセット数
   * @returns [{ weight: 0, count: 6 }, { weight: 10, count: 3 }, ...]
   */
  function getWeightOptions(workouts, exerciseName) {
    var counts = {};
    collectDailySets(workouts, exerciseName).forEach(function (day) {
      day.sets.forEach(function (set) {
        counts[set.weight] = (counts[set.weight] || 0) + 1;
      });
    });
    return Object.keys(counts)
      .map(function (key) {
        return { weight: Number(key), count: counts[key] };
      })
      .sort(function (a, b) {
        return a.weight - b.weight;
      });
  }

  /**
   * 最大回数グラフで最初に選んでおく重量（一番多く使った重量。同数なら重い方）
   * 記録がなければ null
   */
  function getDefaultWeight(workouts, exerciseName) {
    var best = null;
    getWeightOptions(workouts, exerciseName).forEach(function (option) {
      if (!best || option.count > best.count || (option.count === best.count && option.weight > best.weight)) {
        best = option;
      }
    });
    return best ? best.weight : null;
  }

  /**
   * グラフ用のデータを作る
   * @param {Array}  workouts     保存済みの記録
   * @param {string} exerciseName 種目名
   * @param {string} metric       'maxWeight' | 'maxReps' | 'volume'
   * @param {Object} [options]    { weight: 数値 } … maxReps のとき、この重量のセットだけを対象にする
   *                              （weight が null / 未指定なら全重量が対象）
   * @returns [{ date: "2026-11-05", value: 60, setCount: 3 }, ...]（古い順）
   *          setCount はその日の計算に使ったセット数
   */
  function buildSeries(workouts, exerciseName, metric, options) {
    if (!METRICS[metric]) {
      throw new Error('不明な表示項目です: ' + metric);
    }
    var weightFilter = options && typeof options.weight === 'number' ? options.weight : null;
    var series = [];

    collectDailySets(workouts, exerciseName).forEach(function (day) {
      var sets = day.sets;
      var value;

      if (metric === 'maxWeight') {
        value = Math.max.apply(null, sets.map(function (s) { return s.weight; }));
      } else if (metric === 'maxReps') {
        if (weightFilter !== null) {
          sets = sets.filter(function (s) { return s.weight === weightFilter; });
        }
        if (sets.length === 0) return; // 指定重量のセットがない日は点を出さない
        value = Math.max.apply(null, sets.map(function (s) { return s.reps; }));
      } else {
        value = sets.reduce(function (sum, s) { return sum + s.weight * s.reps; }, 0);
        value = Math.round(value * 100) / 100; // 62.5kg などで小数の誤差が出ないように丸める
      }

      series.push({ date: day.date, value: value, setCount: sets.length });
    });

    return series;
  }

  global.RepLogAnalytics = {
    METRICS: METRICS,
    getExerciseNames: getExerciseNames,
    collectDailySets: collectDailySets,
    getWeightOptions: getWeightOptions,
    getDefaultWeight: getDefaultWeight,
    buildSeries: buildSeries
  };
})(typeof window !== 'undefined' ? window : globalThis);
