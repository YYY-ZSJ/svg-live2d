# 在屈肘的画面上找网格、锁住局部再落笔

这一例把前臂笔迹范围内的上臂份额向 0.11 调整，同时保留肘部原来的过渡。三片材料分别是外袖、衬里和金边。它们在画面上覆盖同一个落点。直接在动作最弯的位置量和画，不需要先查出顶点编号。

从仓库根目录用 PowerShell 生成一份[织金袖练习稿](../example-elbow.mjs)。校样需要项目现有的 Python 和 Chromium 环境。重复练习时换一个新目录。

```powershell
New-Item -ItemType Directory -Path .out/next/paint-lab/demo -Force | Out-Null
Push-Location .out/next/paint-lab/demo
$cli = '../../../../studio/cli.mjs'
node --input-type=module -e "import {elbowLesson} from '../../../../studio/example-elbow.mjs';import {writeFileSync} from 'node:fs';writeFileSync('sleeve.json',JSON.stringify(elbowLesson()),{flag:'wx'})"
$frames = '{"times":[0,0.5,1,2],"region":[15,10,85,82]}'
$frames | node $cli ai sleeve.json see - --brief --sheet sleeve-original.png
```

## 先判断会改到什么

看 `sleeve-original.png` 第三格，按 `region` 把肘部中央换算成画布点 `[56,48]`。它在 1 秒处，手臂弯到 120°。先省略 `id` 找所有覆盖该点的可编辑网格，再查看外袖上准备保护的范围。

```powershell
'{"at":1,"pick":[56,48]}' | node $cli ai sleeve.json weights -
$probe = '{"id":"sleeve","at":1,"pick":[56,48],"radius":12,"bone":"upper"}'
$probe | node $cli ai sleeve.json weights -
'{"id":"sleeve","at":2,"material":[50.20677,0.02555318]}' | node $cli ai sleeve.json weights -
```

- 第一条应列出 `woven`、`lining`、`trim`。`woven` 绑定的 SVG 目标是 `sleeve`，两种名字都可用。列表按网格覆盖判断，不能据此断定某片画稿在最上层。
- 第二条得到材料点约 `[50.20677,0.02555]`。上臂份额约 0.4924，下臂约 0.5076。画布半径 12 命中 6 个顶点，上臂锁为 0。`pinned` 提示默认会保留的接缝或防翻固定点，`locks` 只列当前命中范围内已有的锁。
- 第三条在反向弯曲时复看同一材料点。用上一步返回的完整 `material` 数对可以保持定位精度。复看同一屏幕位置时用 `pick`，跟踪同一片布时用 `material`。

## 试一下保护，再决定保留多大的改动

把三层的肘部上臂权重锁住。沿前臂横跨一笔，目标值设为 0.11。下例先以严格模式检查，若需要缩小改动则整批拒绝，先前的锁也不会写入。

```powershell
$edit = '{"weights":{"lock":{"id":"sleeve","at":1,"pick":[56,48],"radius":12,"bone":"upper","locked":true,"also":["lining","trim"]},"stroke":{"id":"sleeve","at":1,"bone":"upper","path":[[82,49],[46,66]],"radius":14,"weight":0.11,"also":["lining","trim"]}},"times":[0,0.5,1,2],"region":[15,10,85,82]}'
$strict = $edit | ConvertFrom-Json
$strict.weights | Add-Member -NotePropertyName strict -NotePropertyValue $true
$strict | ConvertTo-Json -Compress -Depth 8 | node $cli ai sleeve.json do - --brief --out rejected.json
$edit | node $cli ai sleeve.json do - --brief --sheet sleeve-review.png
```

初次试刷最受限制的是 1 秒处外袖第 77 号面。虽然没有翻面，边向量改动已经过大。取消严格模式后的试算将**实际权重改动**缩到约 15.28%，按这个比例复测后才给出可保存的结果。共锁住 18 点，改变 63 点，91 个检查时刻未见残余翻面。主要观察 `sleeve-review.png` 下排的肘部、前臂外沿以及金边和衬里能否同步。改动过小可以改落笔位置再试。

## 另存、复核和解锁

```powershell
$edit | node $cli ai sleeve.json do - --brief --out layered.json --commands weights-native.json --html layered.html
$probe | node $cli ai layered.json weights -
$frames | node $cli ai layered.json see - --brief --compare sleeve.json --sheet sleeve-repeat.png
'{"weights":{"lock":{"id":"sleeve","at":1,"pick":[56,48],"radius":12,"bone":"upper","locked":false,"also":["lining","trim"]}}}' | node $cli ai layered.json do - --brief
Pop-Location
```

外袖测点的 `bone.locked` 从 0 变成 6，局部份额保持原值。最后一条只试算局部解锁，不改变刚保存的工程。若想退回整次编辑，在 `layered.html` 撤销一次即可。`--commands` 为等价回放保留原生命令，日常可省略。

## 坐标、范围和限制

- `pick` 接受画布单点，缺省时刻为 0 秒。`lock` 和 `stroke` 的 `path` 带 `at` 时，坐标、半径和连续笔迹在那一刻的画布上计算，`also` 中每片也按自己的最终位置命中。`path` 省略 `at` 时沿用[静止材料笔刷](ai-weights.md)。半径必须为正。
- 只查一个点时，`weights` 为其所在面片各顶点归一权重的重心插值，和局部矫正、约束对实际姿态的贡献不同。省略 `radius` 时，`hits` 和锁数统计插值所用顶点。给出半径后，统计实际笔刷覆盖范围。若无命中，先看 `nearest.distance` 再选半径。
- `seams` 列出所在网格最近的接缝站。`side` 区分来源和目标，`other` 是另一片，`distance` 到最近配对顶点。双向接缝的 `sourceShare` 为来源主导比例，`amount` 是该站受参数驱动后的贴合强度。
- 候选列表可用 `cursor` 和 `limit` 翻页。指定部件后，权重和锁各列最多 5 根骨。要看特定骨请传 `bone`。网格交叠、退化、侧对镜头、姿态隐藏或外层网格也在非仿射变形时，切换到清晰姿态，或直接用材料坐标。这里判断材料网格和绑定可见性，不推断裁剪、半透明像素或其他图层遮挡下的取色结果。
- 只上锁不会改变动作，所以 `samples` 为 0。刷权重时会复核整段主轴或显式的 `weights.from` 至 `weights.to`，长片超出 513 个时刻需分段。回执覆盖离散取样。另见[独立坐标与原生事务测试](../test_ai_weight_pick.mjs)。

## 独立对照

实际编辑器里取三张表面的 165 个画布点，按点到笔迹线段的最近距离复算柔边覆盖、锁和保形比例。第一次复算漏掉了 9 个只有上臂正权重的顶点，最大差达 0.090827。只有一根非零骨时，直接减小它的份额没有接收方。这 9 点另外核对为完全不动。需要改变这些点时，先给目标骨增加正份额。其余点复算最大差约为 1.31 × 10⁻⁸，锁定差异为 0。

[实际 10 次调用、拒写和复测](../roadmap-evidence/ai-weight-pick.json) 包括校样、重开和试解锁。含画框的请求为 292 字节、109 token。等价的六条原生命令为 12697 字节、5592 token。两条路径生成的工程逐字节一致。单独锁定这三层的请求为 41 token，展开后为 98 token。文本使用 o200k_base 计数，图片另计。
