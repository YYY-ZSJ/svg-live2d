# 枝头侧听

制作 AI 拿到的是一张陌生原画和一句委托。j4p4n 于 2018 年发布了 [Parrot Colour](https://openclipart.org/detail/302549/parrot-colour)，采用 [Openclipart 的 CC0 许可](https://openclipart.org/share)。原文件在交给制作 AI 前已锁定。没有参考成片、现成绑定、人工选区或代画关键帧。这个案例检验 AI 能否用 Studio 做完一件作品。没有测试独立语义算法的自动识别率。

> 让栖在枝头的鹦鹉听见近处一声轻响，先警觉地看一眼，接着歪头确认，略收翅，尾羽慢半拍稳住，最后恢复安静。脚稳稳扣在原来的枝上，别让整棵枝跟着头晃。保留原画的笔触和层次，做成约 4 秒的无声自然循环。

## 复跑

在仓库根目录用 PowerShell 7 执行。把[原始 SVG](https://openclipart.org/download/302549) 另存为新目录中的 `source.svg`。配方只适配下列哈希的稿件。导出沿用 [Studio 环境](../../AI制作.md)，无需摄像头或麦克风。

```powershell
$cli = (Resolve-Path studio/cli.mjs).Path
$case = (Resolve-Path studio/examples/artist-parrot).Path
Set-Location -LiteralPath '替换为含有 source.svg 的新工作目录'
if ((Get-FileHash source.svg).Hash -ne '741ec355536c1eba84a3d8e099b766eec5e07d5ba4695de42bea27f160090f4a') { throw '原稿与已核验的版本不同' }
Copy-Item -LiteralPath "$case/pose.json","$case/detail.json","$case/audit.json" -Destination .
node $cli ai source.svg do pose.json --out first.json --brief
node $cli ai first.json do detail.json --out parrot.svgrig.json --html edit.html --player play.html --sheet compare.png --audit (Get-Content -Raw audit.json) --report audit-result.json --brief
```

打开 `edit.html` 试一次撤销和重做。第一步建立可继续调的主表演，第二步修翅、呼吸和眼神。`play.html` 独立播放。`compare.png` 按相同秒数比较两次提交。另存一张终稿姿态图和无音轨 MP4 可继续执行下列命令。

```powershell
node $cli ai parrot.svgrig.json see '{"times":[0,0.48,1.17,1.73,1.94,2.6]}' --sheet poses.png --brief
node $cli export-media parrot.svgrig.json studio.mp4 --width 1152 --fps 60 --supersample 2 --progress studio.progress.json
ffmpeg -v error -i studio.mp4 -map 0:v:0 -c:v copy -an -movflags +faststart parrot.mp4
```

官方 MP4 的默认 H.264 编码在首尾留下轻微亮度差。要使用同一套表演和超采样，减少编码带来的循环变化，可以从原生序列再做一版。FFmpeg 在首末两帧使用帧内编码，曲线、帧数和时刻不变。

```powershell
node $cli export-media parrot.svgrig.json prints.zip --width 1152 --fps 60 --supersample 2 --progress prints.progress.json
Expand-Archive -LiteralPath prints.zip -DestinationPath prints
ffmpeg -v error -framerate 60 -start_number 1 -i "prints/frame-%06d.png" -f lavfi -i "color=white:s=1152x1980:r=60" -filter_complex "[1:v][0:v]overlay=shortest=1:format=auto,format=yuv420p[v]" -map "[v]" -c:v libx264 -preset medium -qp 12 -bf 0 -g 240 -force_key_frames 'expr:eq(n,239)' -an -movflags +faststart master.mp4
```

## 怎样做出取舍

1. 用 `ai source.svg see --sheet original.png` 看整幅，`find` 只查 `[34,0,56,48]`。眼圈、喙和胸羽能在原画里看清，17 个路径里的 6 个大复合路径却横跨鸟和树枝。按色层旋转会带走枝叶。保留原画及绘制顺序，给 `g8078` 建一个 25 × 32 的局部加密网格，七个参数共同变形原生曲线。这里用不到人工分层、外部贴图、骨链或语义分类器。
2. `pose.json` 里两个转头形共用 `[53,14]` 附近的作用中心。第一版喙尖在笔刷边缘拖长，改为让眼圈和喙处在转动区内，在下颚补一次连续变形。颈后留过渡，避免把肩和枝梢带走。两次极值翻面由试算拦截。重排网格，另在画外平顺边缘后重新试算。
3. `detail.json` 只替换呼吸和收翅形，再加眼周聚焦。第 0.29 秒眼周先动，第 0.34 秒抬头，第 0.48 秒警觉，第 1.17 秒侧听。收翅在 1.73 秒最深，长尾在 1.94 秒跟到，2.60 秒有小幅回摆。快转后短暂停住的节奏参考[牡丹鹦鹉眼头运动研究](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0129287)，时间、角度均为本稿的表演选择。
4. `audit.json` 把 32 个原画点与固定位置对照，覆盖爪、树枝、花叶及翼尾交界。初查误把原画点当局部点，静止误差就达 106.998。改按局部点和原画点四列复测，1.73 秒的 `perch13` 和 `perch16` 超过 0.015。一次局部调整让后者更差。把网格边界移到翼尖和树枝之间后仍有 `perch13` 超限，再改翼尖、肩部的作用区，最后用 `space:"svg"` 按同样的原画点和容差复核。遇到异常可用 `ai audit-result.json issues` 查分组和峰值。保留零秒、重叠、极值、回程及重开校样，再看全片。
5. 一次撤销可以回看原网格上的收翅和眼神变化。`first.json` 已包含此前解决喙形、网格翻面和尾羽弯折的经验。两条复跑命令只度量重建成本。初次制作还包含读图与局部判断、试错和看图。[验证与用量](evidence.json)把探索、复跑、交付和附加检查分开记账。

## 用量与验收范围

按 `o200k_base` 实测，探索含试片共 23 次 Studio 调用。命令 3,279 个词元，配方 4,171，回执 4,132，合计 11,582。复跑两次分别建稿和局部返修，命令 336、配方 1,348、回执 197，合计 1,881。该口径不含读图、源码和文档查询、外部 QA 脚本、网页、对话与模型推理。复跑不需要外部建模脚本。

四秒循环含 7 个可编辑参数、68 个键和两次可撤销提交。17 条路径的 ID、顺序和 `d` 数据都与原稿相同。Studio 按每秒 60 次并补关键时刻，共查 278 个时刻和 8,896 个点次。固定点最大偏移低于 0.0005 个原画单位。网格检查和接触测量只能覆盖指定问题。喙形、眼圈、翼缘与枝叶的遮挡另看同帧校样。七张播放器截帧中，前后爪各自局部相对静止稿的最大平均通道差为 0.0063 和 0.0022 以内，右下树枝局部为 0.034 以内，均按 0 至 255 计。尽管固定点稳定，运动中局部像素仍有差异。

在 960 × 1650 透明底下，原 SVG 由 Chrome 独立绘制，与 Studio 导出的零秒 PNG 按预乘 RGBA 对照，变化像素为 0。白底播放器与透明底直接比较会把背景算成差异。离线编辑页实点保存、撤销、重做，再退回第一步并载入刚下载的文件。重开后第 1.73 秒与独立播放器相同。首尾和乱序复看也均为 0 像素差。测试机禁用 GPU 的无头浏览器在 4.893 秒观察到 69 次播放时钟更新，跨循环两次。这个数值不能代表其他设备的帧率。交付的视频按固定 60 fps 逐帧导出。

## 循环复核

以工具输出的 240 帧透明 PNG 核对秒数并在白底上分别比较两版编码。第一版 `parrot.mp4` 的首末两帧平均亮度差为 0.181，占全片最大相邻帧差的 21.2%，没有满足本案例另设的 8% 试验条件。保留第一版，使用相同 PNG 时刻和尺寸重编码得到 `master.mp4`。平均亮度差降到 0.0323，比值 3.84%，首末 SSIM 0.999894。终稿对原序列逐帧的 SSIM 平均值是 0.999514，最低 0.999439。比较按 FFmpeg 合成的白底 YUV 4:2:0 计算，文件为 H.264、无音轨，1152 × 1980，整 4 秒。

从解码帧测量局部暗色像素的重心位移，翼尖区在 1.733 秒到达峰值，尾梢在 1.933 秒到达峰值。取样范围固定，结果只用于核对拍点。播放器的末点 4 秒与零秒相同。视频采用前闭后开的区间，末帧在 239/60 秒，没有追加重复帧。
