# 再叫一声 · 琥珀

她听见一个熟悉的声音。先看过去，侧耳分辨，认出来之后又把笑意收住了一下。最后安静地眨眼，回到原位。全长 7.6 秒，无声循环。

![琥珀从寻声到认出对方，再合眼回到起点](story.webp)

## 打开与改戏

在带成品的离线包里，双击 `watch.html` 观看，打开 `edit.html` 改戏。`amber.svgrig.json` 是含图形、控制器和历史的完整工程，`amber.motion.json` 只含 12 条参数轨。重载动作时要用已经装配好四个新增控制器的同一角色。

从仓库根目录运行以下 PowerShell 7 命令可重新生成。使用新目录名，已有路径不会覆盖。准备、试算、另存只需 Node.js。[制作说明](../../studio/AI制作.md)和[导出说明](../../studio/export.md)列出了校样及导出的本机环境。

```powershell
$d = 'amber-take'
node examples/portrait-acting/prepare.mjs $d
node studio/cli.mjs ai "$d/source.json" do "$d/script.json" --brief
node studio/cli.mjs ai "$d/source.json" do "$d/script.json" --out "$d/amber.svgrig.json" --html "$d/edit.html" --player "$d/watch.html" --brief
$m = "$d/amber.svgrig.json"
node studio/cli.mjs ai $m see '{"times":[0.49,1.56,2.54,3.33,4.02,5.94,6.05,7.6]}' --audit '{"fps":60}' --sheet "$d/check.png" --report "$d/check.json" --brief
```

想让她少迟疑一点，先查 3.33 秒附近的嘴角轨，将这一个键从 −0.13 改成 0.16。想重排整段节奏，可以直接修改 [acting.json](acting.json) 里的时间和值，并同步修改 `expect` 里的核对点。

```powershell
node studio/cli.mjs ai $m find '{"kind":"tracks","q":"corner","at":3.33}'
node studio/cli.mjs ai $m do '{"keys":{"params":{"corner":[[3.33,0.16]]}},"expect":[{"at":3.33,"values":{"corner":0.16}}]}' --out "$d/earlier.svgrig.json" --brief
node studio/cli.mjs ai $m do examples/portrait-acting/acting.json --out "$d/another.svgrig.json" --brief
```

另存参数动作、完整重载和导出影片各用一条命令。下面的重载会清空目标主轴并恢复片长和循环。只合入局部轨道时省略 `timeline.reset`。命令行导出使用 2 倍超采样，进度写入 `progress.json`。

```powershell
node studio/cli.mjs ai $m motion --out "$d/amber.motion.json"
@{timeline=@{reset=$true; duration=7.6; loop=$true};keys=@{from="$d/amber.motion.json"}} | ConvertTo-Json -Depth 4 -Compress | node studio/cli.mjs ai $m do - --out "$d/replay.svgrig.json" --brief
node studio/cli.mjs export-media $m "$d/amber.mp4" --width 1200 --height 1170 --fps 60 --supersample 2 --background 163344 --progress "$d/progress.json"
```

## 看图后改了什么

![首稿与定稿同一时刻的眉眼和嘴角对照](detail.webp)

- **目光先到，头再跟上。** [原有听声片段](../../studio/example-fox.mjs)在目光到位时恰好眨眼。新表演先睁眼追声，0.48 秒左右视线已走到左侧行程的 95%，0.70 秒转头才超过左侧行程的 5%。第一次只侧耳，第二次才抬头认人。
- **让犹豫有迹可循。** [金瞳版琥珀](../../studio/example-expression.mjs)原有的 `joy` 会同时影响眉眼和嘴角。副本增加 `tilt` 侧耳、`doubt` 单侧挑眉、`lift` 目光高低和 `corner` 抿唇与笑意。两眉改用完整的矢量笔触做局部变换，去掉了网格在曲线上留下的细缝。3.33 秒抿住嘴，3.76 秒先扬起嘴角，笑眼到 4.05 秒才最明显。
- **用眼皮遮住星芒。** 首稿压扁整颗虹膜，闭到一半就切换成闭眼。参考 [Live2D 的眼白剪贴示例](https://docs.live2d.com/en/cubism-editor-manual/clipping-mask/)，在 [装配脚本](prepare.mjs) 里给原眼组加两条透明测量路径和两条随眨眼显现的上睫线。Studio 的眼窗裁掉虹膜上缘，最后由原有闭眼线接住。试过一版下睫线，半闭时出现双重轮廓，定稿删掉了它。
- **让发梢慢下来。** 沿用原本三段发束摆链。认出对方时，转头最远点约在 2.68 秒，三段发束依次约在 2.77、2.83、2.90 秒到位。最后给发梢留出回稳时间，避免循环时骤停。

## 这次验了什么

在本机用 AI 看稿、安排动作和复查。角色已有绑定，用户没有代标点位或代改动作。这次检验已有角色的表演与回编，陌生立绘和自动绑定另行评估。

[实测摘要](proof.json)记录了命令用量、失败、重开和逐帧复查。60 fps 加关键时刻共查 560 个姿态，几何检查未报异常。临时隐藏两颗虹膜后，半睁的 5.93 秒和闭合的 6.05 秒分别有 6288 和 0 个像素发生明显变化。800 × 780 播放器首尾截图完全相同。新旧静止姿态相同，两个不同长度的循环在第 0 秒有 12 个像素不同。仅在隔离副本关闭摆链后，差异为零。

成片为 1200 × 1170 的 456 帧 H.264，逐帧核对时间戳并解码，静音轨峰值为零。压缩影片最后一帧与第一帧的 RGB 平均绝对差为 0.42 / 255。电脑同时跑其他任务时，首圈播放器曾有一次约 449 毫秒的回调间隔，第二圈最大间隔为 13 毫秒。核对节奏可用成片，判断单帧可直接在编辑器里定位。

[动作配方](acting.json)正文为 1378 个 `o200k_base` 词元。复用已装配角色时，一次另存命令及回执另计 121 个词元。上面的单键调整实测只改了一个键，含回执为 124 个词元。路径长度会影响计数。

首次制作和复核共 75 次 Studio 命令，含 27 次探索和 4 次被拒。先删眉部网格会使额头变形失去目标，须先解绑额头。与 4 秒旧稿同屏对照时须选共同时间。另两次混用了 `see` 的 `times` 与 `--audit` 的 `fps`，上面的命令展示了如何分开传入。另在新目录跑了 8 次复算，源工程、完整配方、定稿、独立动作和 8 帧校样都逐字节复现。原始命令输入、回执和按次读取的配方分别计量，计数不含图像、辅助程序、模型内部推理和产品研发成本。
