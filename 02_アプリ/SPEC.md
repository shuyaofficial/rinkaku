# アプリ仕様書 — 研修「輪郭」コースプレイヤー

- 版: v1.0（2026-07-04）
- 前提: DESIGN.md「紙（ライト）」モード準拠。データは `../01_コンテンツ/course-data.js`（global `COURSE`）。外部依存ゼロ。
- ファイル: `index.html`（画面骨格）＋ `app.css` ＋ `app.js`。`<script src="../01_コンテンツ/course-data.js">` を app.js より先に読む。COURSE 未定義時は「コースデータが見つかりません」カードを表示して停止。

## 画面（6種、SPA内部状態で切替。URLルーティング不要）

### 1. 表紙 home
- 中央: 研修名（h1 明朝）・tagline・メタ1行（`約90分 ・ 5章18レッスン` を num で）
- CTA: btn-primary 1つ。「はじめる」／進捗があれば「つづきから」（lastPos へ復帰）
- 章リスト（5行）: `01`（num）＋章題＋サブタイトル。右端に状態 — 未着手=薄墨「0/4」、進行中=朱 num「2/4」、修了=緑チェック「✓」。行クリックで章とびらへ
- 全章修了済なら章リスト上に修了カード（修了日付）＋ ghost「もう一度最初から」（進捗リセット、confirm付き）

### 2. 章とびら chapter
- 章番号を大きく（num）、章題（明朝 h1）、subtitle、intro
- 「この章のながれ」: レッスン題の一覧＋「批判と反論」「演習」「確認クイズ（3問）」
- btn-primary「レッスンを始める」→ 章内の最初の未読レッスン（全部済なら L1）

### 3. レッスン lesson
- ヘッダ（全画面共通）: 左に「輪郭」ワードマーク（クリックで表紙）、下辺に progress 3px（全体= 済レッスン/18）、右に位置 num「2-3」
- 本文ブロック描画:
  - `p` 段落 / `list` 箇条書き
  - `science` … 罫線1px囲み＋小ラベル「科学的根拠」＋太めタイトル＋本文
  - `example` … 小ラベル「現場の例」＋本文（背景 paper-raised）
  - `key` … レッスン末尾。左に朱の2px縦線、明朝でやや大きく。「この1行」ラベル
- フッタ: ghost「← 前へ」／ btn-primary「次へ →」。「次へ」で当該レッスンを既読化
- 章内の流れ: intro→L1→…→Ln→批判と反論→演習→クイズ→章末

### 4. 批判と反論 critique（章に1画面）
- 見出し「この章への批判」＋ claim（明朝・引用風）→ 区切り線 → 「それでも使う理由」＋ counter
- nav は レッスンと同じ（前へ/次へ）

### 5. 演習 exercise（章に1画面）
- title・steps（番号付き）・note
- チェックボックス1つ「今週、実務で1回やる」→ localStorage 保存（章単位）
- btn-primary「確認クイズへ」

### 6. クイズ quiz → 章末 → 修了 done
- 1問ずつ。設問→選択肢4つ（quiz-option）。数字キー1–4で選択可
- 選択で朱枠→btn-primary「回答する」→ フィードバック:
  - 正解: 選択肢を ok-soft 背景＋「そのとおりです。」＋ explain
  - 誤答: **赤や✕は使わない**。選んだ選択肢は墨色のまま打ち消し線、正解の選択肢を ok-soft で示し、explain
  - フィードバックは aria-live="polite"
- 3問終了で章末サマリ「3問中n問」＋ ghost「章リストへ」／btn-primary「次の章へ」（最終章なら「修了へ」）
- 再受験可（スコアは上書き）
- **修了 done**: 画面中央に closing.message（display明朝）、sub、修了日 num。ghost「表紙へ」。演出はフェードインのみ

## 状態（localStorage key: `rinkaku-01.v1`）

```js
{ lessonsDone: { "c1l1": true },        // 「次へ」押下で true
  quizScores:  { "c1": 3 },              // 章ごとの正答数（上書き）
  pledges:     { "c1": true },           // 演習の「今週やる」
  lastPos:     { screen: "lesson", chapter: "c1", lesson: "c1l2" },
  completedAt: "2026-07-04" }            // 全章修了時に一度だけ設定
```

- 更新は必ず新オブジェクト生成（スプレッド）→ `save()`。COURSE は一切変更しない
- 章修了 = 全レッスン既読 かつ quizScores に記録あり。全章修了で completedAt 設定→修了画面

## 操作・アクセシビリティ

- ← / → = 前へ/次へ（クイズ回答未確定中は無効）。1–4 = 選択肢。Enter = 主ボタン
- 画面切替時に見出しへフォーカス移動（`tabindex="-1"` + focus()）。全操作要素にフォーカスリング（DESIGN.md）
- 画面遷移は fade＋8px スライド 200ms（transform/opacity のみ）。`prefers-reduced-motion` で即時切替
- モバイル(375px)は同レイアウトが縮む（本文 max-width 760px、左右 padding 24px）

## 品質基準

- 各ファイル800行以内・関数50行以内・ネスト4以内・console エラーゼロ
- 朱の使用は1画面2箇所まで／btn-primary は1画面1つ（DESIGN.md）
- innerHTML への流し込みはテンプレート関数に集約し、COURSE 由来文字列のみ扱う
