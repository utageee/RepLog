# RepLog

自分専用の筋トレ記録Webアプリです。HTML・CSS・JavaScriptだけで動きます。

## できること

- トレーニングの日付を選ぶ
- 種目を選ぶ（一覧にない種目は「その他」から自分で入力）
  - 過去に記録した種目は「記録した種目」として自動で選択肢に追加
  - 種目名の前後の空白や全角・半角スペースの違いは同じ種目として扱う（保存済みの記録は書き換えない）
- 種目ごとに重量・回数をセット単位で入力（セットの追加・削除）
- 種目を選ぶと、選択中の日付より前の「前回の記録」を表示し、ボタン1つで入力欄にコピー
- 1日分のトレーニングを保存（ブラウザの localStorage に保存）
- 保存した履歴を一覧表示・編集・削除（編集は記録画面に読み込んで直し、元の記録を上書き）
- 履歴画面の上に、月曜始まりのトレーニングカレンダーを表示
  - 筋トレ記録がある日に色をつける（同じ日に複数の記録があっても1日と数える。体重だけの日は数えない）
  - 前月・翌月の切り替え、月間のトレーニング日数、日付をタップしてその日の記録（種目・重量・回数・セット）を確認
  - 週の目標回数（初期値は週4回・1〜7回）を設定し、各週（月〜日）の実施日数／目標と今週の達成状況を表示。休息日を失敗として扱う表示や、連続記録の表示はしない
  - カレンダーは筋トレ記録から毎回作り、別には保存しない（保存するのは週の目標回数だけ）
- 記録をJSONファイルにエクスポート（体重記録も `bodyWeights` の欄に入る。筋トレ記録の形は以前と同じ。履歴画面に最終バックアップ日を表示。7日以上たつか未バックアップなら注意を表示）
- JSONファイルから記録を読み込み（今ある記録は消さずに追加。同じ内容の記録はスキップ。体重記録も読み込み、同じ日の体重がすでにある場合は今の値を残す）
- 保存データが壊れていた場合は元データを別の場所に退避し、履歴画面の警告からテキストファイルとして保存できる（同じ内容は重複して退避しない・自動では削除しない）
- 一部の記録だけ形式が正しくない場合は、その記録を消さずに残したまま履歴・分析・前回の記録から外し、履歴画面に件数を表示する。注意欄からJSONファイルとして保存でき、エクスポートでは別の欄（`invalidWorkouts`）に入る（読み込み時はこの欄を使わない）
- 「分析」タブで種目別の成長グラフを表示（最高重量・最大回数〈重量指定可〉・総負荷量）
  - 同じ日付に複数の記録がある場合は、その日のセットをすべてまとめて1日分として計算
  - グラフ描画には Chart.js（CDNから読み込み）を使用。オフライン時はグラフの代わりに数値の一覧のみ表示
- 「体重」タブで日付ごとの体重（kg・小数第1位まで）を記録・編集・削除（筋トレ記録とは別に保存）
  - 同じ日付の体重は1件だけ。記録済みの日を選ぶと今の値を表示し、違う値で保存するときは確認してから更新
  - 入力できるのは20.0〜300.0kg。小数第2位以上は丸めずにエラーで知らせる
  - 体重の推移グラフを「日別」「週平均」で切り替えて表示（週平均は月曜〜日曜の1週間で、記録した日だけで平均。記録のない日や週は0kgとして扱わない）

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` | 画面の骨組み |
| `css/style.css` | 見た目 |
| `js/exercise-name.js` | 種目名のルール（空白の違いを無視して同じ種目か判定する） |
| `js/storage.js` | データ保存の担当（localStorageの読み書き。筋トレ記録は `replog.data.v1`、体重記録は `replog.bodyweight.v1` に別々に保存） |
| `js/analytics.js` | グラフ用の集計担当（画面や保存には触らない） |
| `js/weight-analytics.js` | 体重グラフ用の集計担当（日別・週平均。画面や保存には触らない） |
| `js/calendar.js` | トレーニングカレンダーの計算担当（月曜始まりの月表示・実施日数。画面や保存には触らない） |
| `js/app.js` | 画面の担当（入力・表示・ボタン操作） |
| `tests/storage.test.js` | `storage.js` の自動テスト |
| `tests/analytics.test.js` | `analytics.js` の自動テスト |
| `tests/weight-analytics.test.js` | `weight-analytics.js` の自動テスト |
| `tests/calendar.test.js` | `calendar.js` の自動テスト |

`app.js` は `storage.js` の関数（`getWorkouts` / `getInvalidWorkouts` / `addWorkout` / `updateWorkout` / `deleteWorkout` / `getLatestExerciseRecord` / `importBackup` / `getBodyWeights` / `getInvalidBodyWeights` / `getBodyWeightByDate` / `saveBodyWeight` / `updateBodyWeight` / `deleteBodyWeight` / `getBrokenBackups` / `getLastBackupAt` / `setLastBackupAt` / `getWeeklyGoal` / `setWeeklyGoal` / `exportData`）だけを使います。
クラウド保存に移行するときは `storage.js` の中身を書き換えます。

## 個人データについて

`private/` フォルダは `.gitignore` で Git の対象外にしています。体重や過去記録などのファイルはここに置き、GitHub に公開しないでください。

## 起動方法

`index.html` をダブルクリックしてブラウザで開きます。

## テスト

Node.js が入っていれば次のコマンドで保存処理・集計処理をテストできます。

```
node tests/storage.test.js
node tests/analytics.test.js
node tests/weight-analytics.test.js
node tests/calendar.test.js
```

## GitHub Pages で公開

1. このフォルダをGitHubリポジトリにアップロード
2. リポジトリの Settings → Pages → Branch を `main`、フォルダを `/ (root)` にして Save
3. 表示されたURLをスマホで開く

※ データはブラウザごとに保存されます。PCとスマホでは記録は共有されません。
