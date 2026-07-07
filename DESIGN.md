---
version: alpha
name: 輪郭 / RINKAKU — 自作研修プロダクト設計言語
description: 研修アプリSPA・HTMLスライド・冊子・プロダクトレポートを貫く共通デザイン言語。紙の教科書の落ち着き × キーノートの緊張感。
colors:
  # ライトモード（紙）: アプリ・冊子・レポート
  paper: "#FAF8F3"
  paper-raised: "#FFFFFF"
  ink: "#1C1A17"
  ink-sub: "#59544B"
  ink-faint: "#8C867A"
  line: "#E4DFD4"
  accent: "#C2431F"
  accent-soft: "#F7E8E1"
  ok: "#237A57"
  ok-soft: "#E4F0EA"
  # ダークモード（舞台）: スライド
  stage: "#111015"
  stage-raised: "#1B1A21"
  stage-ink: "#F2EFE8"
  stage-ink-sub: "#A8A296"
  stage-line: "#2E2C35"
  stage-accent: "#E8683C"
typography:
  display:
    fontFamily: "Hiragino Mincho ProN", "Yu Mincho", serif
    fontSize: clamp(40px, 7vw, 84px)
    fontWeight: 600
    lineHeight: 1.25
  h1:
    fontFamily: "Hiragino Mincho ProN", "Yu Mincho", serif
    fontSize: clamp(28px, 4vw, 44px)
    fontWeight: 600
    lineHeight: 1.35
  h2:
    fontFamily: "Hiragino Mincho ProN", "Yu Mincho", serif
    fontSize: clamp(21px, 2.6vw, 28px)
    fontWeight: 600
    lineHeight: 1.45
  body:
    fontFamily: "Hiragino Sans", "Noto Sans JP", sans-serif
    fontSize: clamp(15px, 1.6vw, 17px)
    fontWeight: 400
    lineHeight: 1.9
  caption:
    fontFamily: "Hiragino Sans", "Noto Sans JP", sans-serif
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.6
  num:
    fontFamily: "SF Mono", ui-monospace, monospace
    fontSize: inherit
    fontWeight: 500
    lineHeight: 1
rounded:
  sm: 4px
  md: 10px
  lg: 16px
  pill: 999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 32px
  xl: 64px
  xxl: 96px
components:
  btn-primary:
    backgroundColor: "{colors.accent}"
    textColor: "#FFFFFF"
    rounded: "{rounded.pill}"
    padding: 12px 28px
  btn-ghost:
    backgroundColor: transparent
    textColor: "{colors.ink}"
    border: "1px solid {colors.line}"
    rounded: "{rounded.pill}"
  card:
    backgroundColor: "{colors.paper-raised}"
    border: "1px solid {colors.line}"
    rounded: "{rounded.md}"
    padding: "{spacing.lg}"
  progress:
    height: 3px
    trackColor: "{colors.line}"
    fillColor: "{colors.accent}"
  quiz-option:
    border: "1px solid {colors.line}"
    rounded: "{rounded.md}"
    selectedBorder: "1.5px solid {colors.accent}"
    correctBackground: "{colors.ok-soft}"
    incorrectTreatment: "墨色のまま打ち消し線＋正解側を ok で示す（赤・✕の懲罰表現を使わない）"
  slide:
    aspect: "16 / 9"
    backgroundColor: "{colors.stage}"
    textColor: "{colors.stage-ink}"
    padding: "6% 8%"
---

## Overview

**輪郭（RINKAKU）** — ぼやけた話に、輪郭を与える。旗艦研修のテーマ（構造化）そのものを設計言語にする。

- 誰向けか: 若手〜中堅のビジネスパーソン。研修=退屈という先入観を持つ人に「上質な道具」として届く見た目。
- 与える印象: 紙の教科書の静けさ、キーノートの緊張感。**説明が要らない画面**であること。
- 判断基準: 「スティーブ・ジョブズはこれで納得するか」。要素をひとつ削れるなら削る。装飾は最後の一滴。

2つのモードを使い分ける（両方を1ファイルに混在させない）:

| モード | 使う成果物 | 背景 | 文字 |
|---|---|---|---|
| **紙（ライト）** | アプリ・冊子・プロダクトレポート | {colors.paper} | {colors.ink} |
| **舞台（ダーク）** | スライド | {colors.stage} | {colors.stage-ink} |

## Colors

- **朱 {colors.accent}** は唯一のアクセント。用途は「今、触るべきもの／今、大事な一語」だけ。1画面に朱の使用箇所は原則2つまで。面積で使わず、点で使う。
- 背景は生成り {colors.paper}。純白 {colors.paper-raised} はカード・回答欄など「一段浮く面」専用。
- 正解・達成は {colors.ok}。**誤答に赤を使わない**: 選んだ誤答は墨色のまま打ち消し、正解を緑で示す。学びの場に懲罰の色は要らない。
- ダーク面では朱を {colors.stage-accent} に持ち上げる（暗背景での視認性補正）。
- グラデーション・シャドウの多用・半透明の重ね技は禁止。色数はこのパレットで完結させる。

## Typography

- **見出しは明朝**（Hiragino Mincho ProN）。大きく・少ない字数で。スライドの主張は display サイズで1行〜2行、体言止めか言い切り。
- **本文はゴシック**（Hiragino Sans）。行間 1.9、1行 40字前後（max 66ch）。長文は冊子側に寄せ、アプリ・スライドでは削る。
- 数値・進捗・時間は {typography.num}（等幅 + `font-variant-numeric: tabular-nums`）。
- 外部フォント読込は全ファイル禁止。システムフォントのみ。
- 強調は太字より「朱の一語」か「余白」で行う。マーカー・下線・イタリックは使わない。

## Layout

- 8px グリッド。セクション間 {spacing.xl}〜{spacing.xxl}。詰まったら要素を減らす（余白を削らない）。
- アプリ・冊子・レポートの本文コンテナは **max-width 760px** 中央寄せ・1カラム。サイドバーは作らない（進捗・目次はヘッダ1本と折りたたみで足りる）。
- スライドは 16:9 固定。1スライド1メッセージ。箇条書きは最大3点、それ以上は分割。
- ブレークポイント: 375 / 768 / 1280。モバイルでも同じ設計が縮むだけ、という状態を保つ。

## Elevation & Depth

- 奥行きは**罫線 {colors.line} と背景差**で表す。box-shadow は使うとしても `0 1px 2px rgba(0,0,0,.04)` の1種のみ。
- ダーク面では {colors.stage-raised} の面差と {colors.stage-line} の罫線のみ。発光・グロー禁止（showcase-dynamic とは別の世界観）。

## Shapes

- カード・入力・選択肢は {rounded.md}。ボタンとチャプターピルは {rounded.pill}。
- 図解は線画: 1.5px の実線、角は直角基調。矢印は「→」文字か細線。イラスト・アイコンフォント・絵文字は使わない。

## Motion

- 遷移は 150–300ms / ease-out / **transform と opacity のみ**。レイアウトを動かさない。
- 動きの役割は3つだけ: ①画面遷移の方向を伝える ②回答への即応 ③修了の一拍。飾りのアニメーションは作らない。
- `prefers-reduced-motion: reduce` で全モーション即時表示に切替（必須）。

## Components

- **btn-primary**: 朱地・白字・ピル。1画面に1つまで（主導線）。それ以外は btn-ghost。
- **progress**: 高さ3pxの細線。ヘッダ直下に常駐。数字（3/12 など）を {typography.num} で添える。
- **quiz-option**: 選択で朱の1.5px枠。確定後は correct/incorrect の規約どおり。解説は選択肢の直下に静かに展開。
- **slide**: 左上にチャプター番号（num）、中央に明朝の主張、下部に一言の補足。ロゴ・ページ飾り・ヘッダフッタ装飾は置かない。
- **修了画面**: 紙面中央に修了の一文＋日付のみ。紙吹雪等の演出はしない。静かな達成感。

## Do's and Don'ts

**Do**
- 迷ったら削る。見出しを短くする。余白を増やす。
- 全成果物で同じトークン名（CSS変数 `--paper` `--ink` `--accent` …）を使う。
- フォーカスリング（`outline: 2px solid {colors.accent}; outline-offset: 2px`）を全操作要素に。
- 冊子は `@media print` で罫線とインクのみの紙面に落ちること。

**Don't**
- 外部CDN・外部フォント・アイコンフォント・絵文字。
- グラデーション、グロー、ガラスモーフィズム、パララックス。
- 誤答への赤・✕・ブザー的表現。
- 1画面に朱を3箇所以上。btn-primary を2つ以上。
- ダークとライトの混在ページ、モードの中間色の発明。
