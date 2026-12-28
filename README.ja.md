# <img src="examples/previews/v0.2.0/mark.svg" width="35" alt=""> SVG Live2D Studio

[简体中文](README.md) · [English](README.en.md) · **日本語** · [한국어](README.ko.md)

レイヤー付きの SVG や PSD にボーンを入れ、目線や表情をつけて、複数のカットをひとつのシーンにまとめます。キャンバス上で直接編集でき、AI が提案した変更も適用前に確認できます。現在の操作画面は中国語です。

**[ブラウザーで開く ↗](https://yyy-zsj.github.io/svg-live2d/)**　·　[作品を見る](https://yyy-zsj.github.io/svg-live2d/#showcase)　·　[Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip)　·　[オフライン Web 版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip)　·　[v0.2.0](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0)

[![SVG Live2D Studio のホーム画面。作品、サンプル、ポーズの試行にアクセスできます](examples/previews/v0.2.0/workbench.png)](https://yyy-zsj.github.io/svg-live2d/)

## 作品から編集を始める

[ギャラリー](https://yyy-zsj.github.io/svg-live2d/#showcase)には 19 本の動画があります。下のプレビューは無音です。画像をクリックすると各カテゴリーが開きます。動きを変えてみたいときは、[Studio の作例 17 本](https://yyy-zsj.github.io/svg-live2d/#showcase/examples)から 1 本選び、「进入编辑」を押してください。

| [琥珀 · 目を閉じてうなずく　/　パペット](https://yyy-zsj.github.io/svg-live2d/#showcase/puppet) | [星梟 · 登場　/　召喚演出](https://yyy-zsj.github.io/svg-live2d/#showcase/summon) |
|:---:|:---:|
| <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/puppet"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/amber-nod-still.webp"><img src="examples/previews/v0.2.0/amber-nod.webp" width="416" alt="琥珀 · 目を閉じてうなずく　/　パペット"></picture></a> | <a href="https://yyy-zsj.github.io/svg-live2d/#showcase/summon"><picture><source media="(prefers-reduced-motion: reduce)" srcset="examples/previews/v0.2.0/star-owl-still.webp"><img src="examples/previews/v0.2.0/star-owl.webp" width="416" alt="星梟 · 登場　/　召喚演出"></picture></a> |

<a name="tutorial"></a>

## 巡夜猫にまばたきをさせる

1. [ホーム](https://yyy-zsj.github.io/svg-live2d/)の「试调头像」を選ぶと、猫の顔がキャンバスに開きます。
2. `Ctrl + K` でホームに戻り、「AI 局部试算」から「眨眼示例」「试算」の順に選びます。
3. 2 秒地点のまぶたを確認します。「丢弃」で破棄、「应用此稿」で適用できます。元に戻す操作とやり直しも試せます。「保存工程」で `.svgrig.json` を保存すると、後から続きを編集できます。

[![2 秒地点でのまばたきと変更のプレビュー](examples/previews/v0.2.0/pose-preview.png)](https://yyy-zsj.github.io/svg-live2d/#portrait)

<a name="modeling"></a>

## 制作の流れ

| 工程 | できること |
| --- | --- |
| 原画 | SVG と 8 ビット RGB のレイヤー付き PSD を読み込み、パスや重なり順を調整します。ピクセルレイヤーはテクスチャとして残ります。 |
| 顔と髪 | 視線、まばたき、口の形、顔の向きにキーフォームを割り当て、髪に揺れを加えます。 |
| 全身 | 支点、ボーンの親子関係、制約、メッシュ、ウェイトを設定して、肘や袖のつながりを確認します。 |
| シーン | [24 件のサンプル](https://yyy-zsj.github.io/svg-live2d/#library)からキャラクターや複数カットの `.scene.json` を開けます。SVG とインタラクティブ HTML、デスクトップ版では MP4 と GIF も出力できます。 |
| AI との共同制作 | [41 件のツール](https://yyy-zsj.github.io/svg-live2d/#tools)と [8 つのスキル](https://yyy-zsj.github.io/svg-live2d/#skills)を検索し、一括変更を試してからキーポーズを見比べ、必要な部分だけ修正します。 |

<a name="downloads"></a>

## ダウンロード

| 版 | 起動方法 |
| --- | --- |
| [オンライン版](https://yyy-zsj.github.io/svg-live2d/) | 最近のデスクトップブラウザーで開きます。`/` で検索、`Ctrl + K` でキャンバスとホームを切り替えます。 |
| [オフライン Web 版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-web.zip) | ZIP をすべて展開し、最上位の `index.html` を開きます。素材のフォルダー構成はそのままにします。 |
| [Windows x64](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-windows-x64.zip) | 展開後、初回に `setup-windows.cmd` を実行します。配布元からブラウザーと動画用部品を約 425 MiB ダウンロードして検証します。以降は `打开 SVG Live2D Studio.cmd` で起動します。[キャッシュの利用方法](workbench/windows/setup-windows.md) |
| [単体エディター](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-editor.html) | HTML だけで SVG とキャラクターを編集できます。PSD、ギャラリー、デスクトップツールにはフル版が必要です。 |
| [制作スキル集](https://github.com/YYY-ZSJ/svg-live2d/releases/download/v0.2.0/SVG-Live2D-Studio-v0.2.0-skills.zip) | Studio の総合ガイド、キャラクター、手、四肢、胴体、衣装、肌、召喚演出。Studio コマンドの実行には本体が必要です。 |

[リリースノートと SHA-256 一覧](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0) · [Windows ガイド](工具集使用说明.md) · [マニュアル](https://yyy-zsj.github.io/svg-live2d/#guide)

### AI に依頼する

原画とともに「2 秒の位置でまばたき。口と髪は動かさず、前後の 3 コマを見せて」と、確認できる条件を指定します。Studio は検索、試行、取り消しを提供します。チャットモデルは付属しません。外部の AI に渡すファイルは自分で選んでください。

Windows 版のフォルダーで PowerShell を開くと、ツールの検索や葉のサンプルのプレビューができます。

```powershell
.\svg-live2d.cmd tools --json
.\svg-live2d.cmd ai help --find blink
.\svg-live2d.cmd make "Studio\source\studio\examples\ai-leaf.svg" --out "..\leaf-proof"
```

[AI コマンド](studio/AI制作.md) · [部分修正の例](studio/examples/ai-visible.md) · [モデリング練習](modeling/README.md)

<a name="spine"></a>

### 外部形式との連携

独自の編集、リギング、再生機能は Cubism や Spine の SDK なしで動作します。Spine 4.2 への出力ではコマ単位の再生と編集可能なスケルトンを選べます。外部 JSON は変換前に対応項目と失われる情報を確認してください。`.moc3` と `.cmo3` の完全な読み込みには未対応です。[出力](studio/export.md#spine) · [対応範囲](studio/interop.md)

## 開発に参加する

- [ワークベンチのソースとテスト](workbench/) · [公開サイトのファイル](https://github.com/YYY-ZSJ/svg-live2d/tree/gh-pages) · [エディター](studio/) · [機能一覧](studio/功能矩阵.md) · [検証と制約](studio/研发进度.md)
- [以前のマフラーと Spine のチュートリアル](https://github.com/YYY-ZSJ/svg-live2d/blob/2ac0bccc35a02acf103d72ca7387fd42661425fc/README.ja.md#tutorial) · [不具合の報告](https://github.com/YYY-ZSJ/svg-live2d/issues/new/choose)。バージョンと共有可能な最小限の再現手順を添えてください。
- 独自のプログラムコードは [MIT ライセンス](LICENSE) です。原画、ドキュメント、作例、外部コンポーネントは[個別の条件](docs/RIGHTS.md)をご確認ください。

---

**[YYY-ZSJ](https://github.com/YYY-ZSJ)** がプロジェクトの管理、制作方針と作品の確認を担当し、**[OpenAI Codex](https://openai.com/codex/)** が実装、制作、テスト、文書化に協力しています。
