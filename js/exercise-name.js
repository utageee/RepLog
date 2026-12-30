/* =========================================================
   exercise-name.js ― 種目名のルールをまとめたファイル
   ---------------------------------------------------------
   「同じ種目かどうか」の判定を、保存・前回コピー・グラフ・画面の
   すべてでこのファイルの関数に統一しています。

   【統合するもの】空白の違いだけ
     ・前後の空白        "ベンチプレス " と "ベンチプレス"
     ・全角／半角スペース  "EZ　バーカール" と "EZ バーカール"
     ・スペースのあるなし  "ベンチ プレス" と "ベンチプレス"
   【統合しないもの】言葉や文字そのものの違い
     ・"ベンチ" と "ベンチプレス"、"ＥＺ" と "EZ"、大文字と小文字 など

   保存されている記録は書き換えません。比べるときにだけ使います。
   ========================================================= */
(function (global) {
  'use strict';

  // 半角スペース・タブ・全角スペース（　）などの空白
  var SPACES = /[\s　]+/g;

  /** 比較用の名前：空白をすべて取り除く */
  function toKey(name) {
    return typeof name === 'string' ? name.replace(SPACES, '') : '';
  }

  /** 表示・保存用の名前：前後の空白を削り、間の空白は半角1つにそろえる */
  function toDisplayName(name) {
    return typeof name === 'string' ? name.replace(SPACES, ' ').trim() : '';
  }

  /** 2つの種目名が同じ種目か（空白の違いは無視） */
  function isSame(a, b) {
    var keyA = toKey(a);
    return keyA !== '' && keyA === toKey(b);
  }

  global.RepLogExerciseName = {
    toKey: toKey,
    toDisplayName: toDisplayName,
    isSame: isSame
  };
})(typeof window !== 'undefined' ? window : globalThis);
