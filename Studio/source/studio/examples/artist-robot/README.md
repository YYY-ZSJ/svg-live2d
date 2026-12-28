# 看，左上角！

给初见的分层 SVG 做一次短表演。创作要求是先注意到左上方，再抬手回应，最后回到可循环的姿态。原稿的天线、头壳两侧和车轮贴着画边。先扩展取景留出挥手空间，保持原稿的轮廓、层序和配色。

原画为 anarres 的 [Friendly robot in yellow](https://openclipart.org/detail/289366/friendly-robot-in-yellow)，[Openclipart 授权说明](https://openclipart.org/share)为 CC0 1.0。以下命令取回核验过的原稿版本。下载内容改变时需要重查图层 ID 和支点。

## 从原画重放

在仓库根目录运行，使用 Studio 的 Node、Python 和 Chrome 环境。选择一个新的输出目录，`--sheet` 生成原画和动作对照，`--html` 生成可继续修改的编辑器。保留[动作请求](answer.json)即可重放，不需要导入既有动画。

```powershell
$d = "./机器人回应"
New-Item -ItemType Directory -Path $d -ErrorAction Stop | Out-Null
Invoke-WebRequest "https://openclipart.org/download/289366/friendly-robot-in-yellow.svg" -OutFile "$d/yellow.svg"
if ((Get-FileHash "$d/yellow.svg" -Algorithm SHA256).Hash -ne "7688d6450ac1dad98b3f54f34217814e8cce567c089c9ebbe2fadfe1df6e85a0") {throw "原稿版本不同"}
node studio/cli.mjs ai "$d/yellow.svg" do studio/examples/artist-robot/answer.json --out "$d/yellow.svgrig.json" --html "$d/编辑器.html" --sheet "$d/动作对照.png" --brief
node studio/cli.mjs pack "$d/yellow.svgrig.json" "$d/播放器.html" player
node studio/cli.mjs export-media "$d/yellow.svgrig.json" "$d/回应.mp4" --width 680 --height 890 --fps 30 --supersample 2
```

## 如何决定绑定和返修

用 `ai 原画.svg see --sheet 原画.png` 看图。以 `ai 原画.svg find` 框选双眼、头壳和手臂。对已有工程，`binding-brief` 的 `table:"ink"` 加 `region`、`inside:true` 会返回覆盖范围、颜色和父组。屏幕内两眼共用一组，手臂是背后的灰管与前面的圆钳两部分。六根骨刚性绑定十五个部件，掌心跟随抬臂，眼睛和笑口跟随头壳。三个局部控制可以单独修改。

| 时刻 | 看什么 |
|---|---|
| 0 / 3.2 秒 | 双眼朝前，圆钳放松，首尾相同 |
| 0.23 / 0.60 秒 | 眨眼，双眼中心向左 58、向上 26 像素，手仍在蓄势 |
| 1.32 / 1.45 秒 | 第一次挥手时手腕转出，点头回应 |
| 1.855 / 2.55 秒 | 第二次挥手后放松，眨眼收势 |

第一稿的灰管几乎完全藏到头后，1.32 秒的圆钳看起来贴在脸上。把整臂抬角从 85° 降到 56°，让手腕多转，再用一次短促点头露出肩侧。用 `ai 工程 see` 对照初稿和返修稿，固定看灰管和肩部，外扩 85 原画单位。在 410 × 390 的同一局部中，1.32 秒可见的原色灰管像素由 0 恢复到 2,366。颜色计数仅辅助定位，这里还目视核对了肩部遮挡和手掌间隙。

分步制作和单次重放均以 680 × 890、每边双倍采样、30 fps 输出。含末端的透明 PNG 序列 97 帧逐张字节相同，首尾一致，最小留白 42 像素。MP4 解码 96 帧，白底，时长 3.2 秒。完整工程的 `source` 与导入时相同。

## 操作量

第一次探索到两次返修共 28 次 CLI 调用，包含 11 次帮助和 4 次失败，输入 / 回执 6,041 / 12,471 字节、2,223 / 4,471 Token。早期按 SVG 标签查询、无编辑预览、查时间轴命令、在隔离进程定位 Chrome 各失败一次。后来增加的 `find` 标签筛选、`see` 和多刚体请求可减少试探。

同一绑定任务，逐条生成标准命令和多刚体短表都只调用一次。短表把请求从 2,149 降到 883 字节、761 降到 354 Token，回执从 25 增至 36 Token。静止对照图相同。已有决定后，用压缩的 `answer.json` 走标准输入，单次重放带工程、编辑器、命令和对照图，输入 / 回执 2,129 / 220 字节、888 / 75 Token。首次创作成本另计。以上均为零手动界面操作，AI 没有读取原画路径源码或完整工程 JSON。

计数用 `o200k_base`，仅统计压缩 JSON 命令参数数组、换行、标准输入及 UTF-8 标准输出和错误输出。路径和文件名会影响字节数。审图、查工具实现、验证脚本和逐帧解码不折算成 Token。
