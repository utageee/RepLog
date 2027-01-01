/* =========================================================
   calendar.js ― トレーニングカレンダー用の計算担当
   ---------------------------------------------------------
   保存済みの筋トレ記録（workouts の配列）を受け取り、
   「月曜始まりの月間カレンダー」と「トレーニングした日数」を計算して返します。

   ・画面（HTML）には一切触りません。
   ・localStorage も直接読みません（記録は引数で受け取る）。
     カレンダー用のデータを別に保存せず、表示するたびに記録から作ります。
   ・体重記録は受け取らないので、体重だけの日はトレーニング日になりません。

   【数え方のルール】
   ・同じ日に記録が何件あっても、トレーニングした日は「1日」と数える
   ・週は月曜〜日曜（週の始まりの計算は weight-analytics.js の getWeekStart を再利用）

   【日付の計算について】
   "YYYY-MM-DD" の文字だけで計算します（new Date() の時差で日付がずれないようにするため）。
   ========================================================= */
(function (global) {
  'use strict';

  // 日付の計算（週の始まり・n日後）は体重グラフ用の関数を再利用する。index.html で先に読み込んでおく
  var DateUtil = global.RepLogWeightAnalytics;

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // その月の日数（うるう年も考える）。month は 1〜12
  function daysInMonth(year, month) {
    // 「翌月の0日」＝「その月の最終日」。UTC で計算するので時差の影響を受けない
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  /**
   * 記録から「トレーニングした日」の一覧を作る（重複なし・古い順）
   * ・同じ日に複数の記録があっても1日だけ
   * ・日付の形が正しくない記録は使わない
   * @returns ["2026-12-28", "2026-12-30", ...]
   */
  function getTrainingDates(workouts) {
    var seen = {};
    (Array.isArray(workouts) ? workouts : []).forEach(function (workout) {
      if (workout && typeof workout.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(workout.date)) {
        seen[workout.date] = true;
      }
    });
    return Object.keys(seen).sort();
  }

  // 日付の一覧を「含まれているか」をすぐ調べられる形にする
  function toLookup(trainingDates) {
    var lookup = {};
    trainingDates.forEach(function (date) { lookup[date] = true; });
    return lookup;
  }

  /**
   * その日を含む週（月〜日）にトレーニングした日数
   */
  function countTrainingDaysInWeek(trainingDates, dateString) {
    var lookup = toLookup(trainingDates);
    var weekStart = DateUtil.getWeekStart(dateString);
    var count = 0;
    for (var i = 0; i < 7; i++) {
      if (lookup[DateUtil.addDays(weekStart, i)]) count++;
    }
    return count;
  }

  /**
   * 月間カレンダーを作る（月曜始まり）
   * @param {number} year  例: 2027
   * @param {number} month 1〜12
   * @param {string[]} trainingDates getTrainingDates の結果
   * @returns {{
   *   year, month,
   *   trainingDaysInMonth: その月にトレーニングした日数,
   *   weeks: [{ weekStart: 週の月曜の日付, trainingDays: その週（月〜日）の実施日数,
   *             days: [{ date, day: 日にち, inMonth: その月の日か, trained: トレーニングした日か } ×7] }]
   * }}
   * ・前月・翌月の日も、週を埋めるために入る（inMonth: false）
   * ・週の実施日数は、月をまたぐ週でも月〜日の7日間で数える
   */
  function buildMonth(year, month, trainingDates) {
    var lookup = toLookup(trainingDates);
    var monthPrefix = year + '-' + pad2(month) + '-';
    var firstDate = monthPrefix + '01';
    var lastDate = monthPrefix + pad2(daysInMonth(year, month));

    var weeks = [];
    var weekStart = DateUtil.getWeekStart(firstDate);
    while (weekStart <= lastDate) { // "YYYY-MM-DD" は文字のまま大小比較すると日付の前後比較になる
      var days = [];
      var trainingDays = 0;
      for (var i = 0; i < 7; i++) {
        var date = DateUtil.addDays(weekStart, i);
        var trained = !!lookup[date];
        if (trained) trainingDays++;
        days.push({
          date: date,
          day: Number(date.slice(8, 10)),
          inMonth: date.indexOf(monthPrefix) === 0,
          trained: trained
        });
      }
      weeks.push({ weekStart: weekStart, trainingDays: trainingDays, days: days });
      weekStart = DateUtil.addDays(weekStart, 7);
    }

    var trainingDaysInMonth = trainingDates.filter(function (date) {
      return date.indexOf(monthPrefix) === 0;
    }).length;

    return { year: year, month: month, trainingDaysInMonth: trainingDaysInMonth, weeks: weeks };
  }

  /**
   * 月を前後にずらす（delta = -1 で前月、1 で翌月）。年もまたぐ
   * @returns {{year, month}}
   */
  function shiftMonth(year, month, delta) {
    var index = year * 12 + (month - 1) + delta;
    return { year: Math.floor(index / 12), month: (index % 12 + 12) % 12 + 1 };
  }

  global.RepLogCalendar = {
    daysInMonth: daysInMonth,
    getTrainingDates: getTrainingDates,
    countTrainingDaysInWeek: countTrainingDaysInWeek,
    buildMonth: buildMonth,
    shiftMonth: shiftMonth
  };
})(typeof window !== 'undefined' ? window : globalThis);
