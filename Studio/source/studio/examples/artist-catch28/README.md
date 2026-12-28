# 羽尖上的星光

> 它先发现上方飘来的东西，眼神跟上，伸手或挥翼接住，稍顿，带着一点得意回头眨眼，停稳能接回第一帧。

选用 Schade 于 2016 年 4 月发布的 [happy owl](https://openclipart.org/detail/247292/happy-owl)。Openclipart 的[许可页](https://openclipart.org/share)注明 CC0 1.0。猫头鹰在树枝上用单爪站稳，双羽接住星星，向观众单眼眨一下，再把星星送回夜空。静音循环 7.2 秒。

## 重放

另存[原始 SVG](https://openclipart.org/download/247292) 为本地文件。仓库不附下载原画。脚本会在写入之前核对 SHA-256，避免把本稿的轮廓号用于不同图稿。

`92ab3f5facfc673fac710af19fce4613b31606efaca8bc47b8c72077c6bd0d6c`

准备[本地 Studio 环境](../../AI制作.md)，在含 `studio/` 的目录运行，输出选新目录。重放使用 Node、Python 和本地浏览器。另导影片时需要 FFmpeg。

```powershell
python -B -X utf8 studio/examples/artist-catch28/replay.py ./247292.svg --out .out/catch
node studio/cli.mjs export-media .out/catch/star.svgrig.json .out/catch/star.mp4 --width 1536 --fps 60 --supersample 2
```

先看 `player.html` 或 `story.png`，局部看 `catch.png`、`eyes.png` 和 `repair.png`。用 `studio.html` 或 `star.svgrig.json` 继续编辑。脚本在副本上撤销最后一批，再重做并核对两边的完整工程内容，修订号和历史记录除外。

## 制作时只读当前步骤

1. `ai 原稿.svg see --sheet source.png` 看整幅，`find --sheet parts.png --brief` 看分件。画面上橙色小羽和右翅分开，实际共用一条填色路径。`find '{"contours":"path3085"}'` 能定位两段。固定景物和星体见 [night.json](night.json)，改表演可跳过。
2. [cut.json](cut.json) 按子路径拆羽，按段号拆出胸腔和胸腔描边，用 `space:"svg"` 写闭合弧线。[mask.json](mask.json) 在新修订上抽出脸盘的负形。转头时颈部带动头壳，眼睛和喙在壳内侧移。
3. [rig.json](rig.json) 建 11 根骨，左右眼分别用 `blinkL` 和 `blinkR`。沿眼窗绘制等宽睫线。抓握时星星跟随受力一侧的翅膀，飞入和离开时才改变相对位移。
4. [gesture.json](gesture.json) 按 30 帧节拍打键。第 66 帧接住，站枝的脚爪固定，肩膀先下沉再回弹。第 110–118 帧闭上画面右侧的眼睛。第 162 帧抛出。眼中反光与羽尖暖光由同一轴控制。
5. [repair.json](repair.json) 只改后爪、指羽、前景飞羽与接星时的闭眼。初稿后爪的两个检查点共 855 次超过留空边界，峰值 31.645 个画布单位。抬爪后复核支撑和离枝。2.35 秒的初稿露出细缝，修订后第 68–71 帧保持全闭。
6. 重开后按 60 帧率检查全段三个站定点和三个离枝点，接星区间再查两个接触点。画面上的第 132–324 帧对应动作节拍的第 66–162 帧。后爪检查用该处树枝上方的 `maxY:675`，仅适用于这一构图。
7. 核验闭眼时的眼底填色。精简配方的第一版漏了渐变，脚爪和接触均通过，看片才发现黑眼。第 141 帧在 1088 × 1088 画幅里，移除 `goldMask` 时错误稿只有 1,072 个像素发生可见变化，修正后有 5,727 个。重放取 3,000 为本稿的最低贡献像素，另存闭眼局部图。

## 复查和成本

```powershell
node studio/cli.mjs ai .out/catch/catch.json issues '{"kind":"contacts"}'
node studio/cli.mjs ai .out/catch/star.svgrig.json see '{"region":[246,180,244,171],"times":[2.25,2.35,2.4,3.8]}' --sheet .out/catch/eyes-detail.png
```

从陌生原画到第一份修正后的工程共 127 次 Studio 调用，含 36 次帮助和 17 次失败。失败中有查询语法、在眼窗装配后改路径拓扑、跨过未选键修改曲线等。首次制作时，另一位 AI 补充了短帮助、原生拆片和等宽睫线，核对后再采用。没有人工改画或代打键。这是 AI 实作，不能以此推断无人识别算法的准确率。

`o200k_base` 实测命令参数 5,704 词元，程序生成并重复送入的标准输入 51,954，原始回执 20,111。另计 15 份本机创作脚本和保留草案 11,419 词元。未包含对话、网页、文档与读图。重放可选 `--meter`，需要本地已有 tiktoken 与分词缓存。运行 `python studio/verify_cli_cost.py .out/catch/meter`，配方与命令分列。

同稿在新目录里用 11 次调用完成重放、撤销重做和三项校验。实测命令参数 953、回执 588 词元，路径不同会改变计数。六份配方另计 15,018 词元，固定夜景与道具占 9,083。制作稿与重放的 37 条轨道、636 个键和所有骨架值一致，8 个时刻的同帧校样均未检出差异。双羽握星最大偏差低于 0.000075，站枝的脚爪低于 0.000004 个画布单位。
