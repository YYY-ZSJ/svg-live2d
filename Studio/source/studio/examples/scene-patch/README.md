# 分场局部返修 · 林间回声

在仓库根目录运行，输出目录和交付文件都要取新名字。需要现有的 Node、Python、Playwright 和本地 Chrome。无损 ZIP 不依赖 FFmpeg。

```powershell
python -B -X utf8 studio/examples/scene-patch/replay.py --out .out/patch
node studio/cli.mjs scene-plan .out/patch/revised.scene.json --patch .out/patch/first.scene.json
node studio/cli.mjs scene-render .out/patch/revised.scene.json .out/patch/fix.zip --start 11 --end 19 --keep-background --supersample 2
node studio/cli.mjs scene-render .out/patch/revised.scene.json .out/patch/joined.zip --splice .out/patch/first.scene.json .out/patch/old.zip .out/patch/fix.zip
python -B -X utf8 studio/examples/scene-patch/check.py .out/patch .out/patch/fix.zip
Get-FileHash .out/patch/full.zip,.out/patch/joined.zip
```

第一行生成自研小狐的两幕工程，用[两处修改](revise.json)改第二幕的一句字幕和一处音效音量，然后导出整片对照与六个独立选区。已有两版影片和旧整包时，只需中间三条 Studio 命令。先按新旧工程查范围，再按建议分段导出，最后接回。末两行供小样独立复核，检查各帧和采样，再比对两份完整 ZIP 的摘要。

## 接回与再次返修

`scene-render 新片.json 完稿.zip --splice 旧片.json 旧整片.zip 补片.zip [补片2.zip …]` 会重查两版工程的差异。分段可乱序、可相邻、可扩大到整段，须覆盖所有建议区间且互不重叠。以下三块含一个单帧补片，结果应和上面的单块接回相同。

```powershell
node studio/cli.mjs scene-render .out/patch/revised.scene.json .out/patch/three.zip --splice .out/patch/first.scene.json .out/patch/old.zip .out/patch/patch-b.zip .out/patch/one.zip .out/patch/patch-a.zip
```

- 原包与补片只读。输出需用新路径。接回不启动浏览器和 FFmpeg，也不接受取景或选区参数。逐帧复制原 PNG 字节，按绝对采样位置分块复制双声道 PCM，用新工程生成全片索引、SRT 和 VTT。下一次用本次新工程和完稿包作为旧版。
- CLI 将来源摘要写入 `frames.json` 的 [ZIP 目录注释](https://docs.python.org/3/library/zipfile.html#zipfile.ZipInfo.comment)。核对工程内嵌播放器、浏览器版本、启动参数、画幅、透明度和采样配置，并逐项校验包内容。包里不附工程和本机路径。摘要用于检测错配与损坏，不能认证作者或检测外部字体替换。
- 首次使用时，请保留同一工具版本导出的原完整 ZIP 和原工程。旧版、浏览器导出的包或重新打包丢失注释的文件仍能按原方式读回，但缺少可信的对照，需先用当前版本重新导出整包。切点、重叠长度、帧率或画幅改变时，直接重出整片。

## 怎样定返修范围

`--patch` 只读两版工程，按已有时间轴和出场编排计算，不启动浏览器。也可以在 `scene-plan 计划.json 新片.scene.json` 后直接加 `--patch 旧片.scene.json`，一次完成返修和比较。旧片路径相对当前目录。

| 回执 | 用途 |
|---|---|
| `patch.video`、`patch.audio` | 分别是画面（含字幕文件）和声音的影片帧区间。首帧为 0，含入点，不含出点。 |
| `patch.ranges` | 两者并集。每个 `start`、`end` 可传给 `scene-render`。空数组表示无需重出。 |
| `ranges[i].samples` | 整段 ZIP 对应的 48 kHz 原片采样边界，即使只改了画面也会给出。有声音改动且区间和并集不同时，另给与 `audio` 逐项对应的 `audioSamples`。 |
| `patch.why`、`patch.replace` | 列出选区原因。遇到画幅、帧率、切点或重叠长度变化时，`replace:true` 要求整片替换，以免旧片残留。 |

这里第一幕 17 帧，第二幕叠进 7 帧，所以第二幕从第 10 帧开始。幕内 `[1,9)` 对应整片 `[11,19)`，采样区间为 `[17618,30430)`。时间坐标区分参考 [OpenTimelineIO 的片段与父时间线](https://opentimelineio.readthedocs.io/en/v0.18.1/tutorials/time-ranges.html)。

范围是安全覆盖估计。比较出场的实际动作层，改动骨骼、原画或动作时保留整次出场，覆盖物理回落。镜头和背景按整幕，单换转场方式按重叠区，字幕和音效取新旧时段。离散区间超过 8 段时，合并首尾之间的空隙并在 `why` 中说明。两版需使用同一引擎、浏览器、字体、背景开关和采样设置。外部绘制器或渲染设置发生变化时应重新导出整片。

- 默认输出透明 PNG。保留背景用 `--keep-background`，画幅、超采样、浏览器和字体应与整片一致。同一版可加 `--frames-dir .out/cache` 复用完整帧。换版后缓存按来源分开。
- `frames.json` 内的 `frame`、`time` 和 `audio.start/end` 都是整片坐标。包内 PNG 从 `frame-000001.png` 起。`mix.wav` 是 48 kHz 双声道 16 位 PCM，按整片两端各自取整再相减。拼接应替换对应的 PCM 采样，去掉各段 WAV 头。可参照 [FFmpeg 的 atrim 采样边界](https://ffmpeg.org/ffmpeg-filters.html#atrim)。
- 选区有字幕时附 `captions.srt` 和 `captions.vtt`，时间从选区开头算。画面是否烧字按工程显示设置。合并文字时按帧复位并合并跨段同句，避免累计毫秒舍入。
- 浏览器普通 ZIP 限 4 GiB 以内，含字幕至多 65,531 帧，无字幕 65,533 帧。长片请用命令行，按帧写图，每次最多读取 1,024 行索引，声音约 8 秒一块，按需启用 [ZIP64](https://docs.python.org/3/library/zipfile.html#zipfile.ZipFile)。压缩包目录仍随条目数增长。单个 WAV 必须小于 4 GiB，超出请分段。编辑器超过 60 秒的视窗先显示提示，放大后计算局部波形。

## 独立对照

[本机实测](evidence.json) 采用 240×136、2 倍超采样和 30000/1001 帧率，含非整帧入点、反放、淡入淡出和三层字幕。旧片与修订片只在第 11–18 帧发生变化。六段拼合后 25 张 PNG、40,040 对采样、13 帧字幕均与修订整片一致。第 13 帧单独取出为 `[20821,22422)`，正好 1,601 对采样。

`replay.py --tokens` 可选安装好的 tiktoken。统计只含 9 次 Studio 命令及回执，不计夹具生成、独立校验、上面另跑的单包或对话。环境变化可能改变文字栅格和 PNG 摘要。

还可以通过 [compare.py](compare.py) 独立复测小样。先运行上面的重放和[绶带扣改稿](../scene-instance/README.md)。下列每行都会导出旧片、修订整片和建议的补片，逐张比较 PNG 文件字节，逐帧比较 PCM 及 SRT、VTT 文字，调用接回命令并与修订整包逐字节比较，写出 `proof.json`。对照脚本会将小样读入内存，长片只需用前面的三条 Studio 命令。

```powershell
python -B studio/examples/scene-patch/compare.py .out/patch/first.scene.json .out/patch/revised.scene.json .out/patch-echo
python -B studio/examples/scene-patch/compare.py shared.scene.json back.scene.json .out/patch-ribbon
```

| 同一版工具复测 | 画面区间 | 声音区间 | 接回后一致的画面与采样对 | 查范围 | 接回 | 查、导、接合计 |
|---|---|---|---:|---:|---:|---:|
| 林间回声 | `[11,19)` | `[11,19)` | 25 帧、40,040 对 | 19 / 89 | 30 / 99 | 88 / 394 |
| 绶带扣 | `[13,37)` | 空 | 49 帧、98,000 对 | 19 / 73 | 30 / 105 | 88 / 371 |

最后三列为请求 / 回执词元。用 `compare.py --tokens` 和 `o200k_base` 实测，三次命令合计从已有旧包算起，包含导出一块补片。另两次整片导出仅供验收，首次学习和本机脚本未计入。文件名、路径和摘要不同，实际词元可能变化。

本次接回的整包与同版直出 ZIP 字节完全相同。林间回声的三块乱序补片也复现了同一结果。与此前无注释的两份参考整包逐项对照，82 个文件的内容保持一致，另用 FFmpeg 逐帧解码为 RGBA、逐采样解码为 PCM，摘要也一致。换播放器版本会改变来源摘要，应在同一版工具中比较。
