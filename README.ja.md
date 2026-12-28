# SVG Live2D Studio

[简体中文](README.md) · [English](README.en.md) · **日本語** · [한국어](README.ko.md)

ブラウザーで SVG のキャラクターに表情や動きを付けられます。視線や口の形を調整し、手足にボーンを設定して、Web ページ、動画、Spine アニメーションに書き出せます。

**[Studio Alpha をダウンロード](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip)**　·　[単体エディター](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html)　·　[安定版 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)　·　[リリース情報と既知の問題](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)

[<img src="examples/previews/studio-v0.1.0-alpha.2.png" width="880" alt="Studio Alpha の編集画面。レイヤー、プレビュー、タイムライン、顔の向きやまばたき、視線の調整パネル">](examples/previews/studio-v0.1.0-alpha.2.png)

**v0.1.0-alpha.2**　`启动 Studio.html` に SVG をドラッグするか、「巡夜猫」で顔の向きや視線、まばたきを調整します。ZIP をすべて展開して `Studio/index.html` を開くと、7 つの作例と 6 種類のモデリングツールを使えます。

[ワークスペースを見る](examples/previews/studio-v0.1.0-alpha.2-workbench.png) · [AI での制作と修正](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/AI制作.md) · [制作 Skill](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/svg-live2d/SKILL.md) · [Web ランタイム](https://github.com/YYY-ZSJ/svg-live2d/blob/v0.1.0-alpha.2/studio/Web运行库.md) · [モデリングツール](#modeling) · [編集チュートリアル](#tutorial) · [Spine 4.2](#spine) · [ダウンロード一覧](#downloads)

## 『ゼンレスゾーンゼロ』千夏 · 6秒のループ

[<img src="examples/previews/sunna-v14.gif" width="247" alt="千夏が少し前に傾き、両手を重ねたまま肘を曲げる。背中の翼が揺れる">](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) [<img src="examples/previews/sunna-v14-detail.gif" width="300" alt="同じ場面の拡大。指先の動き、まばたき、毛束と一緒に揺れるヘアピン">](examples/previews/sunna-v14-detail.gif?raw=true)

全体では重心の移動と翼の揺れを、拡大では重ねた指先や毛束と一緒に動くヘアピンを見比べてください。千夏は完成映像の作例です。実際に編集するには、下のマフラーの作例から始められます。

**[高画質 MP4 を見る](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.mp4)** (1038 × 1516, 24 fps) · [フルサイズの GIF を開く](https://raw.githubusercontent.com/YYY-ZSJ/svg-live2d/main/examples/sunna-v14.gif) (640 × 934)

<a name="modeling"></a>

## 6 つのモデリングツール

Alpha 版は `Studio/index.html`、安定版は `index.html` を開き、「建模试摆」からツールを選びます。「衣装」で「抬臂」を動かして腕を上げ、袖口の縫い目の長さと画面上の幅、肘に寄るひだを見比べてみましょう。

[<img src="examples/previews/modeling-tools.png" width="850" alt="顔と髪、手、四肢と靴、胴体、衣装、肌の色合いを試せる 6 つのツール">](modeling/README.md)

**[6 つのスキルを入手](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)** · [別のキャラクターで再現する方法（中国語）](modeling/README.md) · [操作画面](modeling/preview/garments.png)

<a name="downloads"></a>

## ダウンロードと設定

> [Alpha 版リリース情報](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.1.0-alpha.2)　Chrome または Edge の新しいバージョンをご利用ください。編集は端末内で完結します。

| 用途 | 入手先 | 最初の操作 |
| --- | --- | --- |
| オフライン版 · Alpha | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2.zip) | `Studio/index.html` で新規作成または SVG の読み込みができます。単体エディターにも編集可能な作例が入っています。 |
| 単体エディター | [HTML](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SVG-Live2D-Studio-v0.1.0-alpha.2-editor.html) | ダウンロードした HTML ファイルをブラウザーで開きます。 |
| Alpha のソース | [ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/svg-live2d-0.1.0-alpha.2-source.zip) · [ソースを表示](https://github.com/YYY-ZSJ/svg-live2d/tree/v0.1.0-alpha.2) | このバージョンのソース、テスト、作例を収録。 [チェックサム](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.1.0-alpha.2/SHA256SUMS.txt) |
| Studio 正式版 | [ZIP を取得](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip) · 2026-12-18.1 | すべて展開してデスクトップ版 Chrome または Edge で `index.html` を開きます。ツール 6 種と編集用プロジェクト 7 点を収録。画面は中国語です。 |
| モデリングスキル 6 種 | [一括ダウンロード](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip) · 2026-12-18.1 | 6 個の `svg-live2d*` フォルダーを `.agents/skills/` にコピーします。作例を再生成するには、展開先で `modeling/` とスキルを同じ階層に置いてください。 |
| AI スキル単体 | [スキルの ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d.zip) · 2026-12-18.1 | 展開した `svg-live2d/` を `.agents/skills/` にコピーし、Codex で `$svg-live2d` を呼び出します。 |
| Spine 4.2 の作例 | [作例の ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-spine-examples.zip) · 2026-12-18.1 | 展開後、連番 PNG 版の `frames/skeleton.json` または編集可能なスケルトンの `rig/skeleton.json` をスケール 1 でインポートします。 |
| MDPro3 召喚演出スキル | [ZIP をダウンロード](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/mdpro3-summon.zip) · v1.0.0 | `.agents/skills/` に展開し、`$mdpro3-summon` で透過キャラクター、属性エフェクト、カード名、音声を MP4 に合成します。[導入とデモ（中国語）](mdpro3-summon/) |
| Windows x64 ポータブル版 | [ZIP を取得](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/svg-live2d-toolkit-windows-x64.zip) · 2026-12-05.1 | 展開後に `svg-live2d.cmd doctor` を実行。Python、Node.js、Chromium、FFmpeg が同梱されています。 |
| 作例と素材 | [マフラーの制作例](examples/chibi-neko/README.md) | Alpha 版では `Studio/projects/neko/assets/stilg4r.svgrig.json` を開きます。 |
| Studio 開発検証版 | [検証済みビルド](https://github.com/YYY-ZSJ/svg-live2d/actions/workflows/studio-release.yml?query=branch%3Amain+is%3Asuccess) | GitHub にログインし、main の最新の成功した実行から `studio-creator-…` を取得。展開後、Chrome または Edge で `index.html` を開きます。 |

[リリース情報とチェックサム](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/2026-12-18.1) · 開発検証版の保存期間は 14 日です。オフラインページは AI サービスに接続しません。

[安定版のチェックサム](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/SHA256SUMS.txt) · [ローカルでのビルド](studio/release.md) · [作品管理と出力](workflow/README.md) · [スキルのソース](svg-live2d/) · [コードの MIT ライセンス](LICENSE) · [素材と第三者の権利](docs/RIGHTS.md) · [過去の 7 キャラクター体験版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/studio-creator-3f04c9e/svg-live2d-studio-creator-3f04c9e.zip)

<a name="tutorial"></a>

## Chibi Neko のマフラーを揺らしてみよう

| 元の SVG | 2 秒のループ | 色を変えて再度開いた状態 |
| :---: | :---: | :---: |
| [<img src="studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg" width="205" alt="Chibi Neko · 元の SVG">](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) | [<img src="examples/chibi-neko/scarf.gif" width="205" alt="Chibi Neko · 2 秒のループ">](studio/examples/creation-evidence/stilg4r.mp4) | [<img src="examples/chibi-neko/reopened.png" width="205" alt="Chibi Neko · 色を変えて再度開いた状態">](examples/chibi-neko/README.md) |

首元は固定したまま、マフラーの先と一緒に縞模様、影、輪郭が動きます。縞を緑色に変えて保存し、開き直して左右の振れ幅を確認しましょう。

**[7 ステップの制作例（中国語）](examples/chibi-neko/README.md)** · [原画](studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) · [編集用プロジェクト](studio/examples/creation-evidence/stilg4r.svgrig.json) · [MP4](studio/examples/creation-evidence/stilg4r.mp4) · [再現スクリプト](studio/examples/creation-evidence/stilg4r-script.json)

<a name="spine"></a>

## マフラーの動きを Spine 4.2 に取り込む

上の編集用プロジェクトを開き、上部の「导出动画」をクリックします。各フレームを PNG で残すには「逐帧保真」、Spine でマフラーの動きを調整するには「可编辑骨架」を選びます。「导出文件」をクリックし、ZIP を展開して `skeleton.json` を Spine にインポートします。

<details>
<summary>新しい書き出し画面を見る</summary>

[<img src="examples/chibi-neko/studio-spine.png" width="820" alt="Chibi Neko のプロジェクトで連番 PNG と編集可能なスケルトンを選べる書き出し画面">](examples/chibi-neko/studio-spine.png)

</details>

右側の「导出画面与动画」からも両形式を選べます。既存の MP4、WebM、GIF、Studio の PNG 連番は、コマンドラインまたは Windows 版の同梱ツール `成片转Spine.cmd` でコマ送りのアニメーションに変換できます。 [コマンド、インポート手順と再現範囲（中国語）](studio/export.md#spine)

### パーツ分けや動きの設定をエージェントに任せる

> $svg-live2d でこの立ち絵を6秒のループにしてください。毛束ごとに揺れるタイミングをずらし、ヘアピンは毛束に追従させてください。まずはパーツ分けを確認したいです。

レイヤー分けした SVG や保存済みの `.svgrig.json` を渡して、動かす場所と固定する場所を伝えます。画像を読み、ローカルのファイルやツールを扱えるエージェントが、素材や関節を見分けて動きを設定し、毛束の分岐、手の後ろを通る髪、半透明の布を確認します。事前のマスク作成やモデルの重みの用意は不要です。

現行版の[ビルド手順](studio/release.md)、[4 種類の依頼文](svg-live2d/references/07_AI拆分与补画提示词.md)、[設定と動作確認の例](svg-live2d/references/08_智能体绑定与复查.md)もご覧ください。

## Studio で編集できるもの

[<img src="examples/mouse-head-studio/editor.png" width="720" alt="ネズミ耳の少女を開いた初期版の Studio。左にレイヤー、中央にキャンバスとタイムライン、右に頭と目のパラメーター。">](examples/mouse-head-studio/README.md)

[ネズミ耳の少女の作例と操作方法を見る](examples/mouse-head-studio/README.md)

- **ベクター原稿** — ベジェハンドルをドラッグして輪郭を整え、グラデーション、線、クリッピング、描画順を編集できます。毛束にハイライトや外縁の白線をまとめても、各パスは個別に選択できます。
- **リグと動き** — 肩、肘、首の付け根に支点を置き、毛先やイヤリングの揺れを少し遅らせます。タイムラインでまばたき、視線、呼吸、手の動きを組み合わせ、動作の両端でパーツの重なりを確認できます。
- **保存と書き出し** — `.svgrig.json` には SVG の原稿、リグ、動きが保存されます。開き直して編集や取り消し・やり直しができます。単体で開ける HTML エディターやプレーヤーのほか、透過 PNG、PNG 連番、GIF、MP4 に書き出せます。

## そのほかの作例

| レッドアイズのドラゴン | ナズーリン | ピンク髪の少女 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="180" alt="レッドアイズのドラゴン">](examples/steel-dragon.gif?raw=true) | [<img src="examples/previews/mouse-eared-girl.gif" width="180" alt="ナズーリン">](examples/mouse-eared-girl.gif?raw=true) | [<img src="examples/previews/pink-ribbon-girl.gif" width="180" alt="ピンク髪の少女">](examples/pink-ribbon-girl.gif?raw=true) |

### 牧瀬紅莉栖とテレビの壁

[<img src="examples/previews/kurisu-tv-wall.gif" width="196" alt="牧瀬紅莉栖とテレビの壁">](examples/kurisu-tv-wall.gif?raw=true) [<img src="examples/previews/kurisu-blink.gif" width="210" alt="まばたきの拡大">](examples/kurisu-blink.gif?raw=true)

6秒の間にゆっくりと2回まばたきし、背後のモニターはタイミングをずらして切り替わります。 [MP4](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-v7.mp4) · [編集用プロジェクト](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-05.1/kurisu-tv-wall-project-v7.zip)

紅莉栖の原画に記載された著作権表記は ©2009–2012 5pb. / Nitroplus です。

### ガンドラ

[<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="180" alt="ガンドラ">](examples/gandora.gif?raw=true) [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="340" alt="パーツ分けと加筆の図解">](svg-live2d/references/甘多拉图例.md)

8秒のループと6枚の分解図で、前脚に隠れた装甲をどう描き足したかを追えます。 [全体を見る](examples/gandora.gif?raw=true) · [パーツ分けと加筆の図解](svg-live2d/references/甘多拉图例.md)

## 立ち絵が動くまで

原画の100%再現を目指し、すべての絵を個別に編集できるベクターパスで描きます。ファイルサイズより陰影、グラデーション、質感を優先します。独立して動くグループを原画に重ねて位置を合わせたら、見えている部分に限って細かく色を採取できます。原画との誤差に応じて SVG のグラデーションの色停止点を調整し、ハイライトと影を別々の曲線で描きます。マスターにはビットマップ、画素を一つずつ並べた図形、自動色分解による下絵は使いません。

原寸の差分画像を確認し、SVG から細部を4倍で描画して、ノードと色を実際に変更します。ずれを修正したら同じ箇所を再確認し、残った差を記録します。[水晶の精霊の色調整と確認例（中国語）](工具集使用说明.md#材质与其他工具)

[パーツの所属 → 隠れ方 → 接続とバインド → 加筆範囲の特定 → 加筆 → 動作確認](svg-live2d/references/06_动作范围与补画.md)

6枚の資料と手前のパーツを外した原稿を確認します。静止画では隠れた部分は空白でも構いません。動画では手足、髪、布、小物を個別にも同時にも可動域の端まで動かします。奥の面ごとに露出する欠損だけをまとめて描き足し、出力を等速で3周確認します。

[ガンドラの翼の装甲を例に、下地・陰影・ハイライトを原画と見比べる](svg-live2d/references/翼甲校色对照.png) · [マスクと毛束の入力形式](svg-live2d/references/01_拆分与参考图.md)

## Windows で最初の動画を書き出す

ポータブルツールキットを展開したフォルダーで PowerShell を開きます。以下のコマンドで同梱の水晶の精霊から新しいプロジェクトを作り、MP4 に書き出せます。自分のキャラクターを使う場合は、同じ構成で `character.svg` と `rig.config.js` を差し替えます。

```powershell
.\svg-live2d.cmd doctor
.\svg-live2d.cmd init my-sprite
.\svg-live2d.cmd video my-sprite --out my-sprite/loop.mp4
.\svg-live2d.cmd gif my-sprite/loop.mp4 my-sprite/loop.gif
```

## ソースから作例を開く

Node.js 22 以降を使い、リポジトリのルートで実行します。1行目は水晶の精霊の原稿に含まれる参照を調べます。2行目で生成される `studio.html` をブラウザーで開いてください。原稿の仕上がりは4倍の比較画像やパスの試し編集でも確認できます。

```sh
node studio/cli.mjs diagnostics studio/examples/crystal.svgrig.json --pure-vector
node studio/cli.mjs pack studio/examples/crystal.svgrig.json studio.html editor
```

## 資料とリリース

詳細な技術資料は中国語です。配布パッケージの機能はリリースごとに異なります。現行のベクター原稿チェックは `main` にあります。

- [Studio 操作ガイド](studio/README.md) · [Windows ツールキット](工具集使用说明.md) · [ベクターで描く陰影](svg-live2d/references/05_按原画还原材质.md) · [機能と検証範囲](studio/功能矩阵.md)
- [オフライン作例](examples/studio-2d5/README.md) · [リリース一覧](https://github.com/YYY-ZSJ/svg-live2d/releases) · [7体の検証記録](studio/examples/export-evidence/creator-release7-contours.json)
- [開発記録](studio/研发进度.md) · [開発範囲](docs/MASTER_TASK.md) · [同梱ソフトのライセンス](toolkit/THIRD_PARTY.md)

<details>
<summary>過去の作例と既知の制限</summary>

7体の体験版では、可動域の端で Julio の髪の影や Sobek の袖の模様が一部ずれます。4体の検証版には、メッシュ下の輪郭編集や、ポニーテールの線画と塗りを同じ曲面に追従させた記録もあります。 [ネズミ耳キャラクターの初期版](examples/mouse-head-studio/README.md) · [4体の検証版](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/studio-creator-1ff7257) · [同梱ランタイムのバージョン](toolkit/windows-x64.json)

</details>

## コントリビューター

- **[YYY-ZSJ](https://github.com/YYY-ZSJ)** — プロジェクトのメンテナー。ツールの開発方針や動きの要件、原画の再現基準を定め、作画とアニメーションをレビューしています。
- **[OpenAI Codex](https://openai.com/codex/)** — AI 開発協力。Studio とスキルの実装、ベクター作画、リギング、レンダリング、回帰テスト、ドキュメント作成に参加しています。
