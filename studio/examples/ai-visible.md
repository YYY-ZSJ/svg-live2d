# 接力杖遮住了眼睛，该改哪四帧

![上排杖头先后挡住两只眼睛，下排只改杖骨，眨眼保留](../roadmap-evidence/ai-visible.png)

两只钳子握着接力杖，IK 和脚底接触都能通过。杖头却在翻腕时扫过脸。先用眼白作为观察对象，让 Studio 测出有无接力杖时，两片眼白各自对合成画面的贡献。AI 看过同一刻的图，决定让杖从胸前掠过，留出眨眼动作。

## 在本地复跑

按[心跳接力](artist-run/README.md)的步骤生成 `relay-run/relay.svgrig.json`，或使用工作台中的同一工程。下列 PowerShell 7 命令在仓库根目录执行，输出放进新的目录。故障副本只引入旧杖姿，保留成片眼皮，和历史首稿分开核算。

```powershell
$cli = (Resolve-Path studio/cli.mjs).Path
$base = (Resolve-Path relay-run/relay.svgrig.json).Path
$bad = Get-Content studio/examples/artist-run/occlusion.json -Raw
New-Item -ItemType Directory eye-check | Out-Null
Push-Location eye-check
Copy-Item -LiteralPath $base -Destination film.json
node $cli ai film.json do $bad --out fault.json --brief
```

查 `ai help --find 遮眼`。先缩到翻腕这段，审片与返修共用同一份检查条件。

```powershell
$check = '{"from":5.2,"to":5.47,"fps":30,"watch":{"ids":["path4171","path4173"],"front":"baton","maxLoss":0.02,"pixels":[1920,1080]}}'
node $cli ai fault.json see --audit $check --sheet bad.png --report bad.json --brief
node $cli ai bad.json issues '{"kind":"watch","id":"path4173","at":"peak"}'
```

`see` 完成读取后看 `audit.passed`。画面左边的眼白在第 159 帧损失 93.48%，右边在第 160 帧损失 98.40%。后者的 `box` 为 `[1033,305,83,42]`，单位是 1920 × 1080 输出像素。`peakError` 给出超过门限的量，实测比例看 `loss`。第 157 帧已有遮挡，插值受后面的姿态影响。

```powershell
$fix = '{"keys":{"fps":30,"curve":"pchip","bones":{"staff":{"times":[158,159,160,161],"x":[535,554,575,598],"y":[337,336,334,332],"angle":[-57,-60,-64,-68]}}}}'
node $cli ai fault.json do $fix --audit $check --sheet fix.png --report checked.json --out ok.json --brief
$eyes = '{"times":[5.233333333333333,5.3,5.333333333333333,5.366666666666666],"region":[357,72,284,175]}'
node $cli ai ok.json see $eyes --compare fault.json --audit $check --brief --sheet proof.png
Pop-Location
```

只有 `staff` 的横向、纵向和角度在第 158–161 帧改键，其余动画数据逐项相同。检查窗内含关键帧的 12 个取样时刻全部通过，重新打开 `ok.json` 复查，两片眼白的前景损失都为 0。眨眼时最少仍分别测到 27 和 26 个贡献像素。上图是 `proof.png`。副本用于教学，保留原片独立的翻腕曲线。改轨后仍需验全段、握持点和手肘。

## 如何解释检查结果

- `watch.ids` 选正在观察的绘片。`pixels:[宽,高]` 固定取样画幅，省略时按工程画幅。校样的 `region` 用原画坐标，不改变检查区域。只适用于 Studio 自有渲染，`--stage` 的自绘结果需另验。
- `pixels` 计数来自同一姿态的两次成像。比较原图和隐去该绘片后的图，预乘 RGBA 最大通道差大于 8 的像素计入。`minPixels` 用于查图层消失或信号太弱。完全同色、闭眼、出画都可能为零。
- 指定 `front` 时再用去掉前景的版本做同样比较。只在无前景时有贡献的像素上，累加大于 8 级的色差降幅并除以这些像素原有的色差总和。其他位置新增颜色不能抵消遮挡。`loss` 是画面色差贡献损失比例，无法据此推断几何遮挡面积或前后关系。背景改色、滤镜和混合也能改变贡献。选择前景时先看合成顺序。
- 没有参照信号会记 `loss:null` 和 `unmeasured` 次数。指定 `maxLoss` 时无参照也拒写。只看统计先省略两个门限。`issues` 的 `kind:"watch"` 可分页，指定一个 ID 和 `at:"peak"` 查损失最高的时刻。没有正损失时查像素最少的时刻。合并检查多个取样区间时保留原始时间，出入画与有意闭眼另验。
- `do` 检查不通过时退出码为 2，原件与指定成品不会写入，只保留请求的报告和校样。自动选图会为异常取相邻时刻。关键键与网格取样仅差一个浮点间隔、贡献和异常都相同时会让出重复的图片位置，详细报告仍保留两条记录。

## 复验成本

按 [Calls](../verify_cli_cost.py) 口径，以 `o200k_base` 实测紧凑 JSON、上面的短文件名、命令参数数组和实际回执。查、定位、返修、重开四次分别消耗请求 / 回执 88 / 313、31 / 85、161 / 157、133 / 154，共 413 / 709。制作故障副本另用 117 / 27。未计图像、思考与运行时内部数据。全程无人工界面操作。