[English](../../README.md) · [Français](README.fr.md) · [Español](README.es.md) · [Português](README.pt.md) · [Deutsch](README.de.md) · [中文](README.zh.md) · **日本語** · [한국어](README.ko.md)

<p align="center"><img src="https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/brand/logo-256.png" width="112" height="112" alt="Dezaign Toolkit"></p>

# Dezaign Toolkit

アプリケーションの画面を**そのアプリ自身のリポジトリの中で**、プレーンな HTML・CSS・TypeScript（または JavaScript）のページとして、**どのコーディングエージェントでも**デザインできます。そして、控えめな性能のモデルでも実装できるよう最適化された形で開発に引き渡し、実装ミスやデザインとのずれを最小限に抑えます。

## 画面だけでなく、プロジェクト全体を設計する

プロジェクトや機能の準備は設計作業であり、3 つのレベルがあります。Dezaign Toolkit はその 3 つを 1 か所で扱います：

- **機能設計**：各機能が何をするか、そのルール、未解決の問題、作業計画を Markdown ドキュメントで（**Documents**）。
- **アーキテクチャ設計**：システムを図で描き、それを説明するアーキテクチャドキュメントを添えて（**Architecture**）。
- **UI 設計**：まずワイヤーフレーム、次に状態・トークン・テキストを備えた、実際に動く画面（**Wireframes**、**board**）。

これらのドキュメントは設計のドキュメントなので、設計と一緒に置かれます。機能ドキュメントにはそのワイヤーフレームとページがライブで表示され、アーキテクチャドキュメントにはその図が表示されます。エージェントが機能仕様、計画、アーキテクチャドキュメントを書くときはツールキットに置くので、設計の他の部分と同じように読み、コメントし、編集できます。プロジェクトがすでに別の場所（`docs/` フォルダー、wiki、Notion など）にドキュメントを置いている場合、エージェントは自分のやり方を押し付けず、あなたの作業方法に従います。

## このツールキットが生まれた理由

エージェントの提供元は、いまや独自のデザインツールを提供しています。Claude にはデザイン用のアーティファクトがあり、ほかのアシスタントにもそれぞれのツールがあります。快適ではありますが、**デザインはその 1 社の中に閉じ込められてしまいます**。別のモデル（OpenAI の Codex、Google の Antigravity、ローカルモデル…）で作業したくなったとき、デザインは置き去りになるか、作り直すしかありません。

Dezaign Toolkit は、デザインをコードと同じ場所、つまりリポジトリ内の `design/` フォルダーに置きます。中身は、どのエージェントも、どの人も読めるファイルだけです。

- **ロックインなし**：プレーンな Web ページで、フレームワークもビルドもアカウントも不要です（TypeScript はローカルサーバーがコンパイルします）。ファイルを読み書きできるエージェントなら何でもデザインに使え、誰でもブラウザーで開けます。
- **実装されることを前提に設計**：各ページには短い仕様（`page.md`）、マークアップ内のセクションマーカー、生の値の代わりのデザイントークン、キー経由のすべてのテキスト、状態・言語・ビューポートごとのスクリーンショット、正確な余白を示す計測ショットが付きます。開発セッションは数個のファイルと画像を読むだけで、推測なしにアプリ自身のフレームワークで画面を再構築できます。性能の低いモデルでも同様です。
- **変更が安い**：色は 1 つのトークン、テキストは 1 つのキー、10 ページで使う部品は 1 つのコンポーネントです。
- **何も失われない**：デザインオーナーのすべての決定は理由とともに記録され、すべてのデザイン変更はチケットとしてバックログに反映されます。

## どんなときに使うか

小さなプロジェクトなら、レイアウトの修正や画面の別案をエージェントに頼むのはすぐです。大きなプロジェクトではそうはいきません。画面の変更は開発フロー全体（ルール、レビュー、テスト）を通り、バックエンドやデータベースにまで及ぶことも少なくありません。そこで画面を何度も作り直すのは時間がかかり、本番のコードで修正を重ねるたびに、広く影響する副作用が生じかねません。

Dezaign Toolkit は、その反復をコードの外に出します。エージェントと一緒にフロントエンドだけを `design/` の中で、必要なだけ何度でも作り直せます。速く、アプリケーションへのリスクもありません。画面が固まったら、実装ミスをできるだけ減らすように作られたデザインをもとに、エージェントが一気に実装します。自信を持って開発フェーズに進めます。

製品のアイデアを試す、プロトタイプを作る、何かを作る前にクリックできるプロトタイプを見せる、といった用途にも使えます。

## 手に入るもの

- **ボード**（`npm run serve` を実行し、http://localhost:4300/ を開く）：すべてのページとコンポーネントを、1 枚のキャンバス上でライブ表示します。
- **ワイヤーフレーム**：デザインの前に、作りたい画面をシンプルなブロックや手描きでスケッチし（長方形・線・丸に見える線は構造化された要素になり、それ以外は手描きのまま）、各部分が何かをメモで伝えます。エージェントは JSON または画像として読み、本番のデザインを作ります。
- **アーキテクチャ**：シンプルな形（サービス、データベース、クラウド、サーバー、ユーザー、キュー、ゾーンなど）でシステムの図を描けます。形は 1 つずつ SVG ファイルで、エージェントが追加できます。エージェントは図を文章として読めます（`npx dezaign diagrams <id>`）。
- **ドキュメント**：プロジェクトの Markdown ドキュメント（機能、計画、アーキテクチャ）をツールキットで読み書きでき、中に図・ワイヤーフレーム・ページをライブで表示します。どの Markdown ビューアーでも画像が表示されます。
- **フォルダーとロール**：すべてをフォルダー（Web、モバイル、バックエンドなど）で整理でき、各自が自分のロールで使うパートだけを表示できます。
- **デリバリー**：デザインが専用のリポジトリにある場合、`npx dezaign deliver` が開発者のリポジトリへ pull request として送ります。相手側での変更を上書きすることはありません。
- **ライブページ**：ボタン、メニュー、ダイアログ、フォーム、フィルター、ナビゲーションがサンプルデータで実際に動くので、画像ではなく体験そのものを試せます。画面の各状態（空、エラー、読み込み中…）は、スクリーンショット用の固定状態にもなります。
- **フレーム**：ページをスマートフォン、タブレット、デスクトップウィンドウ、ブラウザーの中に表示します。サイズは自由に変えられ、ブレークポイントは 375 px から 4K まで対応します。幅と高さは入力するか、入力欄の矢印やキーボードで調整できます（↑ ↓ 1 px、Shift 10 px、Page Up / Down 100 px）。
- **編集モード**：デザイントークンで要素のスタイルを変更し、そのスタイルシートに保存できます。エージェントに頼む必要はありません。テキストも、デザインのすべての言語で変更できます。各テキストはキーなので、変更はそのキーを使うすべての場所に反映され、ページ外でも共有されているテキストは保存前に確認を求めます。
- **テーマ**：トークンの表示・編集・コピー、テーマの全体プレビュー、アプリのテーマの選択ができます。
- **レビューコメント**：任意の要素にコメントをピン留めできます。エージェントが修正して*解決済み*（*resolved*）にし、*完了*（*done*）にできるのはあなただけです。
- **計測モード**、**デザイン仕様**、全シナリオの**スクリーンショット**、そして**チェック**（`npx dezaign check`：ファイル、全言語のテキスト、トークンのみの使用）。
- ツールキット自体は英語、フランス語、スペイン語、ポルトガル語、ドイツ語、中国語、日本語、韓国語に対応しています（環境設定またはツールバーの「表示」メニューで選択）。既定はダーク、ライトも選べます。
- **ツールバー**は各ページに表示されます：ページとその状態、プレビュー・編集・計測・コメントのモード（P、E、M、C キー）、フレーム、このページのコメント、「表示」メニュー。丸いボタンに折りたためます。丸いボタンも、つまみをつかんだツールバーも、ウィンドウ内の好きな場所へドラッグできます。

## スクリーンショット

サンプルデザインで動作するツールキットのスクリーンショット（`node scripts/readme-images.mts` で作成）。中のアプリケーションはサンプルです。

**ボード**：すべてのページとコンポーネントをライブで、ステータスと未対応コメント付きで表示。ドラッグで移動、ホイールでズーム。

![ボード](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/board.ja.png)

**デザインのページ**とフローティングツールバー：ページと状態、プレビュー・編集・計測・コメントのモード、フレーム、コメント、「表示」メニュー。

![デザインのページとフローティングツールバー](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/page.ja.png)

**編集モード**：左にレイヤー、右に変更先のクラスとファイルを示すインスペクター。ツールバーが未保存の変更を数え、保存します。

![編集モード](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/edit-mode.ja.png)

**計測モード**：固定した要素のボックスと値、それぞれのトークン。

![計測モード](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/measure-mode.ja.png)

**コメントモード**：要素をクリックして書くだけ。右にこのページのコメント。

![コメントモード](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comment-mode.ja.png)

**フレーム**：スマートフォン、タブレット、ウィンドウ、ブラウザーの中のページを、任意のブレークポイントで。

![フレーム](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/frame.ja.png)

**テーマ**：各トークンと値、ライブプレビュー、テーマの複製、アプリのテーマの選択。

![テーマ](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/themes.ja.png)

**コメント**：確認待ちを先頭に、ページごとにまとめ、各コメントの履歴付き。

![コメント](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/comments.ja.png)

**ワイヤーフレーム**：ブロックやフリーハンドで画面をスケッチし、各部分が何かをメモします。エージェントがそこから本物のデザインを作ります。

![ワイヤーフレーム](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/wireframes.ja.png)

**アーキテクチャ**：シンプルな図形でシステムを図にし、アーキテクチャドキュメントを添えます。エージェントは言葉で読めます。

![アーキテクチャ](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/architecture.ja.png)

**ドキュメント**：機能や計画を Markdown で書き、ページ上で直接編集。ワイヤーフレーム、図、ライブページを中に表示します。

![ドキュメント](https://raw.githubusercontent.com/arnoldatse/dezaign-toolkit/main/docs/images/documents.ja.png)

## スキルとエージェント

リポジトリには、エージェントに必要なものが `.agents/`（[Agent Skills](https://agentskills.io) 標準のフォルダー）に含まれています。

| 項目 | エージェントに教えること |
|---|---|
| `.agents/skills/design-toolkit` | ツールキットの仕組み：フォルダー構成、`design.json`、コンポーネント・ページ・状態、ライブページ、テキスト、ランタイム、ボード、フレーム、編集モード、テーマ、コメント、仕様、コマンド |
| `.agents/skills/design-prototyping` | あなたとデザインする方法：ブリーフから承認までのデザインセッション、`DECISIONS.md` に記録するあなたの決定、デザイン作業ごとに 1 つの変更ファイル、あなたが目にする前のレビュー、**バックログへの引き渡し**（開発タスクを定義・管理しているツールでチケットを作成または更新：GitHub Issues、Jira、Linear、Notion、Trello… エージェントが接続しているもの）、そして開発セッションが承認済みの画面を実装する方法 |
| `.agents/agents/design-guardian.md` | デザイン依頼のたびに起動される読み取り専用のレビュアー：依頼どおりか、すべてのビューポートと言語で正しく見えるか、各変更が適切なレベルで行われているか、開発者が実装できるか |

## インストール

必要なもの：git、Node.js 26 以降、スクリーンショット用の Chrome または Edge（何もダウンロードされません）。TypeScript はツールキットに含まれます。

1. プロジェクトのリポジトリのルートで**インストールします**：

   ```sh
   npx dezaign-toolkit init
   ```

   `design/` を作成します。中身はあなたのデザインだけで、ツールキット本体（サーバー、画面、ツール）は `node_modules` に残ります。スクリプト（`package.json` に `npm run design`、`npm run design:check`… を追加。Flutter、Python、Go など JavaScript 以外のプロジェクトでは専用の `design/package.json` を作成し、`design/` から実行）、`.gitignore` の行、エージェントツール用の skills とレビューエージェント、`AGENTS.md` / `CLAUDE.md` への短い説明を追加します。何も上書きせず、コミットもしません。オプション：`--empty`（サンプルページなし）、`--yes`（質問なし）、`npx dezaign help`。

2. `design/design.json` に**アプリを記述**します：名前、デザインオーナー `owner`（あなたの名前）、プラットフォーム、言語（デフォルトの言語を先頭に）、ビューポートとブレークポイント。ビジュアルアイデンティティは `design/ui/tokens/tokens.css` に書きます。 `target` には、アプリのフロントエンドの作り方（例：`Flutter 3`、`Angular 20`、`SwiftUI`）を書きます。各ページとコンポーネントが、あなた自身のルールを上書きすることなく、その技術での実装方法を説明するようになります。

3. **skills とレビューエージェント**は `init` が各ツールの読む場所にインストールします：`.agents/skills/`（Codex と `.agents/` 規約に従うツール）、`.claude/skills/` と `.claude/agents/`（Claude Code）、`.codex/agents/`（Codex、TOML 形式）。その他のツール：`npx dezaign skills --agents claude,codex`、または `.agents/` からコピーしてください。ツールは変わるので、正確なフォルダーはお使いのツールのドキュメントで確認してください。

   **レビューエージェントのモデルを設定します**：ツールキットを特定のプロバイダーに依存させないため、エージェントファイルにはモデルを指定していません。推論力の高いモデルを選んでください。コードは得意でも先読みが苦手なモデルで動くデザインセッションを導く役割だからです。執筆時点（2026 年 12 月）の最低ライン：Claude Opus 5.5、Gemini 4 Neon、GPT-6.2 Sol。その他のプロバイダーでは同じ水準のモデルを選びます。普段からより高性能なモデルを使っているなら、それでも構いません（詳細：スキル `design-prototyping` の「Setting up」）。

4. リポジトリの指示ファイル（`AGENTS.md`、`CLAUDE.md`、`GEMINI.md`…）で**エージェントに伝えます**。

   ```md
   ## Design
   デザインは `design/`（Dezaign Toolkit）にあります。デザイン作業の前、および画面を実装する前に、スキル `design-toolkit` と `design-prototyping` を読んでください。
   デザインオーナー：<あなたの名前>。
   バックログ：<開発タスクを管理しているツールとプロジェクト>。デザインチケットは <カラムまたはステータス> に、<言語> で書きます。
   共有メモリ：<デザインの決定をコピーする場所、または「なし」>。
   ```

5. 新しいエージェントセッションを開き（スキルとエージェントは通常、起動時に読み込まれます）、最初の画面のデザインを依頼します。自分のページができたら、サンプルページ（`home`、`settings`）は削除してください。 リポジトリにすでにアプリがある場合、セットアップの後にまず `design/` でそのデザインを作ることを提案します。コードとドキュメント（リポジトリ内、またはエージェントが使うツール：Notion、Jira、Trello など）をもとに、視覚的な不具合はコピーせず修正したうえできれいに作り直すので、以後の変更はしっかりした土台から始められます。

**デザインを専用のリポジトリに置く場合**は、`design.json` に `"delivery": { "repository": "<開発者のリポジトリ>" }` を設定し、`npx dezaign deliver ui` を実行します（スキル `design-toolkit` の「Delivering the design」）。

**更新**は `npm install --save-dev dezaign-toolkit@latest`（ツールキットを含む `package.json` のフォルダで実行します。JavaScript ではないプロジェクトでは `design/`）、続いて `npx dezaign migrate`（古いバージョンで作ったデザイン）と `npx dezaign skills`（新しい skills）。デザインには触れません。**すでにツールキットを `design/` にクローンしている場合**は、`npx dezaign-toolkit adopt` でこのインストール方式に切り替えます（デザインは残し、ツールキットのコピーを削除）。**ツールキットの利用は npm 経由です**（または `npx dezaign-toolkit adopt`）。このリポジトリのチェックアウトはツールキット自体の開発用です。`npm ci` の後に `npm run serve` を実行します（サンプルデザインは `content/` にあります）。**JavaScript と JSON のデザインはそのまま動きます**（`migrate` はテキストを TypeScript に変換します）。プロジェクトに独自の `tsconfig.json` がある場合は、そこで `design/` を除外してください（`exclude` がまだない場合は、`dist` などの出力フォルダーも指定してください）。また `/lib/dom.js` はツールキットのファイルになったため、独自の `design/ui/lib/dom.js` は配信されなくなります。

## 日常的に使うコマンド

リポジトリ内のどこからでも（またはスクリプト `npm run design`、`npm run design:check`… で）：

```sh
npx dezaign serve                 # http://localhost:4300/ : board、すべてのページにツールバー
npx dezaign serve --port 4400     # 別のポート（または -p 4400、PORT=4400）
npx dezaign check                 # ファイル、登録、各言語のテキスト、トークンのみ
npx dezaign shoot                 # すべてのシナリオ・言語・ビューポートのスクリーンショット（design/*/screenshots/）
npx dezaign shoot pages/home --lang fr --viewport mobile
npx dezaign wireframes            # オーナーのワイヤーフレーム。<id> で 1 つを読む順に
npx dezaign diagrams              # アーキテクチャ図。<id> で 1 つを言葉で、shapes で図形
npx dezaign documents             # Markdown ドキュメントと、その中に表示されるキャンバス
npx dezaign deliver ui documents  # パート（ui、architecture、documents、または all）を送る。pull ui で取り戻す
npx dezaign status                # まだ backlog にない変更、未解決のコメント、引き継ぐ決定
npx dezaign comments              # 未解決のレビューコメント（check、anchor、clean）
npx dezaign migrate               # 古いバージョンで作ったデザインを最新にする
npx dezaign skills                # skills とレビューエージェントを再インストール（更新後）
```

デザインが `design/` 以外のフォルダーにある場合は、`init` が追加したスクリプトか `npx dezaign --content <folder> <command>` を使ってください。

## フォルダー構成

| 場所 | 内容 |
|---|---|
| `design/` | **あなたのデザイン**：`design.json`（登録簿）、`ui/`（`tokens/`、`styles/`、`components/`、`pages/`、`i18n/`、`spec/`、`DECISIONS.md`、`changes/`、`wireframes/`、そしてスペース）、`architecture/`（図、図形、ドキュメント）、`documents/`、`comments.json`。`screenshots/` フォルダーは生成物で、コミットしません |
| `node_modules/dezaign-toolkit/` | ツールキット：board、エディターと各画面、ランタイム（ツールバー、編集・計測・コメントモード）、ツール（Node。依存は `playwright-core` と `typescript`）。リポジトリにもアプリケーションにもコピーされません |
| `.agents/`、`.claude/`、`.codex/` | エージェントツール用の skills とレビューエージェント |

**デザインを共有する**には `design/` をコピーします。

## バグの報告、改善の要望

ツールキットで動かないものがある、または必要な機能がない場合は、[リポジトリ](https://github.com/arnoldatse/dezaign-toolkit/issues/new/choose)で issue を作成してください：**Bug report** または **Improvement**。先に同じものがないか確認し、非公開の内容（顧客、機密の画面、トークン）は貼らないでください。小さな例で十分です。

エージェントも同じことをします。あなたと作業しているエージェントが、ツールキットの更新でしか直せない問題を見つけると、issue を書いてあなたに見せ、同意を得てから作成します（skill `design-toolkit`、「When the toolkit itself is at fault」）。

## ライセンス

[MIT](../../LICENSE) © 2026 Arnold Atse
