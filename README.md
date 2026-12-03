# RepLog

自分専用の筋トレ記録Webアプリです。HTML・CSS・JavaScriptだけで動きます。

## できること

- トレーニングの日付を選ぶ
- 種目を選ぶ（一覧にない種目は「その他」から自分で入力）
- 種目ごとに重量・回数をセット単位で入力（セットの追加・削除）
- 種目を選ぶと、選択中の日付より前の「前回の記録」を表示し、ボタン1つで入力欄にコピー
- 1日分のトレーニングを保存（ブラウザの localStorage に保存）
- 保存した履歴を一覧表示・削除
- 記録をJSONファイルにエクスポート

## ファイル構成

| ファイル | 役割 |
| --- | --- |
| `index.html` | 画面の骨組み |
| `css/style.css` | 見た目 |
| `js/storage.js` | データ保存の担当（localStorageの読み書き） |
| `js/app.js` | 画面の担当（入力・表示・ボタン操作） |
| `tests/storage.test.js` | `storage.js` の自動テスト |

`app.js` は `storage.js` の関数（`getWorkouts` / `addWorkout` / `deleteWorkout` / `exportData`）だけを使います。
クラウド保存に移行するときは `storage.js` の中身を書き換えます。

## 起動方法

`index.html` をダブルクリックしてブラウザで開きます。

## テスト

Node.js が入っていれば次のコマンドで保存処理をテストできます。

```
node tests/storage.test.js
```

## GitHub Pages で公開

1. このフォルダをGitHubリポジトリにアップロード
2. リポジトリの Settings → Pages → Branch を `main`、フォルダを `/ (root)` にして Save
3. 表示されたURLをスマホで開く

※ データはブラウザごとに保存されます。PCとスマホでは記録は共有されません。
