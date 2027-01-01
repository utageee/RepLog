/* =========================================================
   weight-analytics.js ― 体重グラフ用の集計担当
   ---------------------------------------------------------
   体重記録（{ date, weight } の配列）を受け取り、
   「日別の体重」と「週平均の体重」を計算して返します。

   ・画面（HTML）には一切触りません。
   ・localStorage も直接読みません（記録は引数で受け取る）。
     将来クラウドの記録でも、同じ関数でそのまま集計できます。

   【週平均のルール】
   ・月曜〜日曜を1週間とする
   ・その週に記録した日だけで平均する（記録のない日は0kgとして数えない）
   ・記録が1日もない週は、結果に含めない（0kgの点を作らない）
   ・平均は小数第1位に四捨五入する

   【日付の計算について】
   "YYYY-MM-DD" の文字から、世界標準時（UTC）の日数として計算します。
   端末の時差や夏時間の影響で日付が1日ずれないようにするためです。
   ========================================================= */
(function (global) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  // 集計に使える記録か（壊れた記録が混ざっていても止まらないように）
  function isUsableEntry(entry) {
    return (
      entry &&
      typeof entry.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(entry.date) &&
      typeof entry.weight === 'number' && Number.isFinite(entry.weight) && entry.weight > 0
    );
  }

  // "2026-12-28" → 1970年1月1日からの日数
  function toDayNumber(dateString) {
    var p = dateString.split('-').map(Number);
    return Math.round(Date.UTC(p[0], p[1] - 1, p[2]) / DAY_MS);
  }

  // 日数 → "2026-12-28"
  function fromDayNumber(dayNumber) {
    var d = new Date(dayNumber * DAY_MS);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  // その日を含む週の月曜日の日付
  function getWeekStart(dateString) {
    var day = toDayNumber(dateString);
    var weekday = new Date(day * DAY_MS).getUTCDay(); // 0=日曜, 1=月曜, … 6=土曜
    var daysSinceMonday = (weekday + 6) % 7;          // 月曜なら0、日曜なら6
    return fromDayNumber(day - daysSinceMonday);
  }

  // 65.4 → 654（小数第1位までの値を、誤差の出ない整数で扱う）
  function toTenths(weight) {
    return Math.round(weight * 10);
  }

  // 整数（10倍の値）の合計と日数から、小数第1位に四捨五入した平均を出す
  function averageOfTenths(sumTenths, count) {
    return Math.round(sumTenths / count) / 10;
  }

  /**
   * 日別の体重（古い順）
   * ・同じ日付の記録が複数あれば、その日の平均にする（通常は1日1件）
   * @returns [{ date: "2026-12-28", value: 65.4 }, ...]
   */
  function buildDailySeries(entries) {
    var byDate = {};
    (Array.isArray(entries) ? entries : []).forEach(function (entry) {
      if (!isUsableEntry(entry)) return;
      if (!byDate[entry.date]) byDate[entry.date] = { sum: 0, count: 0 };
      byDate[entry.date].sum += toTenths(entry.weight);
      byDate[entry.date].count += 1;
    });
    return Object.keys(byDate).sort().map(function (date) {
      return { date: date, value: averageOfTenths(byDate[date].sum, byDate[date].count) };
    });
  }

  /**
   * 週平均の体重（古い順）。記録がある週だけを返す
   * @returns [{ weekStart: "2026-12-28", weekEnd: "2027-01-03", value: 65.3, days: 3 }, ...]
   *          days は、その週に記録した日数
   */
  function buildWeeklyAverages(entries) {
    var byWeek = {};
    buildDailySeries(entries).forEach(function (point) {
      var weekStart = getWeekStart(point.date);
      if (!byWeek[weekStart]) byWeek[weekStart] = { sum: 0, days: 0 };
      byWeek[weekStart].sum += toTenths(point.value);
      byWeek[weekStart].days += 1;
    });
    return Object.keys(byWeek).sort().map(function (weekStart) {
      var week = byWeek[weekStart];
      return {
        weekStart: weekStart,
        weekEnd: fromDayNumber(toDayNumber(weekStart) + 6),
        value: averageOfTenths(week.sum, week.days),
        days: week.days
      };
    });
  }

  // "2026-12-28" の n 日後（n が負なら n 日前）の日付。カレンダー（calendar.js）でも使う
  function addDays(dateString, n) {
    return fromDayNumber(toDayNumber(dateString) + n);
  }

  global.RepLogWeightAnalytics = {
    getWeekStart: getWeekStart,
    addDays: addDays,
    buildDailySeries: buildDailySeries,
    buildWeeklyAverages: buildWeeklyAverages
  };
})(typeof window !== 'undefined' ? window : globalThis);
