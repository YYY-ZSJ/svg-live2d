# 披风急停，按画出来的衣摆控制烘焙误差

> 在 1.4 至 2.3 秒只烘焙披风最后一节，尖角偏移控制在 0.1 个原画单位内。保留前两节的实时物理。若 1.66 秒附近改坏，只修急停的一小段。

[披风工程](../example-cape.mjs) 的刚性尾片伸到骨轴之外。仅查骨根和两条轴端时峰差约 0.06692，画中尖角 `[17,106]` 的独立回放偏差却达 0.11342。给 `dynamics.bake` 加 `marks:["capeTail"]`，Studio 在同一批中试挂、定位超差点、收紧减键容差并再次回读，只为 `cloth3` 写最终姿态键。

```json
{"dynamics":{"bones":"cloth3","bake":{"id":"brake","space":"local","from":1.4,"to":2.3,"layer":true,"marks":["capeTail"]}}}
```

## 制作和看样

在仓库根目录用 PowerShell 7.4 以上版本运行。以下命令会在新目录生成一份可编辑样例。已有工程可直接从 `find` 开始，替换文件名、骨名、绘片和版本号。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$cli = (Resolve-Path studio/cli.mjs).Path
$dir = New-Item -ItemType Directory -Path ".out/next/marks-$(Get-Date -Format yyyyMMdd-HHmmss)"
node --input-type=module -e "import {cape} from './studio/example-cape.mjs'; import {writeFileSync} from 'node:fs'; writeFileSync(process.argv[1],JSON.stringify(cape()),{flag:'wx'})" "$dir/cape.json"
Push-Location $dir
node $cli ai help --find 衣摆漂移
node $cli ai help dynamics
node $cli ai cape.json find '{"kind":"skins","q":"cape","detail":true}'
node $cli ai cape.json see '{"times":[1.4,1.6,1.66,2.3]}' --sheet start.png --brief
$take = '{"revision":0,"dynamics":{"bones":"cloth3","bake":{"id":"brake","space":"local","from":1.4,"to":2.3,"layer":true,"marks":["capeTail"]}}}'
node $cli ai cape.json do $take --brief
node $cli ai cape.json do $take --out brake.json --sheet brake.png --brief
```

- `find` 给出 `capeTail` 的 `weights.cloth3=1`。对逐点蒙皮，`peakWeights` 列每根骨在各顶点的最大归一化份额，最多五根。各峰值可能在不同顶点，不能直接相加。需要查某一点时用[局部权重查询](ai-weight-pick.md)。
- `refinement.initialWorst` 定位第一次候选中偏差最大的对象和时刻。此例四角峰差 0.13072，减键预算自动收紧到 0.02348，保留键由 36 增到 73。最终 `marks.count` 为 4，`marks.maxError` 为 0.03563。总 `maxError` 还覆盖所选骨和[活动后代](ai-dynamics-follow.md)。
- 看 `brake.png` 上下两行，核对首尾、初次超差位置和最终偏差峰值。显式指定 `times` 可改校样时刻。默认 `fps` 为 30，核验另含 480 Hz 采样、动作关键时刻、相邻样点中点与阶跃邻侧。本段 435 个采样，回放复查 869 次。

## 局部返修和重开

只在示例副本执行第一条故障注入命令。片段内 0.26 秒对应主轴 1.66 秒。重烘使用主轴秒，另存后可直接重开检查，也可撤销和重做。

```powershell
node $cli ai brake.json do '{"revision":1,"ops":[{"op":"property-key","clip":"brake","id":"final-cloth3","time":0.26,"value":[-36,0,-35,1,1,0]}]}' --out bad.json --brief
$fix = '{"revision":2,"dynamics":{"bones":"cloth3","bake":{"id":"brake","from":1.56,"to":1.84,"refresh":true,"marks":["capeTail"]}},"region":[22,85,154,145]}'
node $cli ai bad.json do $fix --out fixed.json --sheet fixed.png --brief
$sample = '{"times":[1.66],"bones":["cloth3"],"digits":5}'
node $cli ai fixed.json sample $sample
node $cli undo fixed.json
node $cli ai fixed.json sample $sample
node $cli redo fixed.json
node $cli ai fixed.json sample $sample
node $cli pack fixed.json editor.html editor
node $cli pack fixed.json player.html player
Pop-Location
```

`fixed.png` 的局部校样显示原先的反折和修复结果。`refresh.beforeError` 量到刚性包围盒四角中最大的偏差约 45.37762，返修后约 0.03145。首尾两次 `sample` 的骨姿态应一致，中间一次保留错误姿态。试外力可另用 [isolate](ai-dynamics-isolate.md)，共享片段或变速层用 [instance](ai-ribbon-instance.md)。每次试算和刷新都要显式传入需要核验的 `marks`。

## 取点和验收边界

- `marks` 接受唯一的绘片或蒙皮 ID。默认查刚性绘片静态局部包围盒四角，网格查全部材料顶点，包括内部点。约束求解、权重、变形和接缝均按 Studio 的实际回放求值。
- 只在意某个挂坠时，可填 `marks:[{target:"tassel",point:[0,93]}]`。坐标取自绘片局部静止几何。网格点按所在三角形重心插值，越界会报告材料地址。单点核验只约束给出的点及原有的骨检查项。
- 误差按原画坐标计。采样有限，无法证明任意连续时刻、描边、滤镜、遮罩或最终像素都在同一误差内。请复看成片姿势和轮廓。复杂父组无法独立量测时会中止试算。
- 参考 [Spine 的物理约束](https://esotericsoftware.com/spine-physics-constraints)和[顶点权重](https://esotericsoftware.com/spine-weights)的制作概念。示例使用 Studio 自有格式和运行时。

运行 `node --test studio/test_ai_dynamics_marks.mjs`。测试独立重开 Studio Web SDK，按 1920 Hz 和额外边界时刻重新计算几何。表内前后两列是同一个材料点的峰差，未用烘焙回执代替实测。

| 工况 | 仅骨骼 | 加材料点 | 容差 |
| --- | ---: | ---: | ---: |
| 披风尖角 `[17,106]`，局部空间 | 0.11342 | 0.03102 | 0.10 |
| [反折长穗](bridged-tassel.mjs)手柄缩短至 8，圆坠仍在 93，世界空间 | 0.11419 | 0.00881 | 0.04 |
| [加权绣片](weighted-silk.mjs)内部顶点，含主轴或滑块驱动的 3 微秒 Deform | 4.63711 | 0.03700 | 0.10 |

另在离线 Chrome 重开编辑器和播放器，用真实 SVG 变换跟踪五个轮廓顶点。全片 120 Hz，急停段 1920 Hz，另加边界邻侧，共 2839 个不重复时刻。注入错误后峰差 40.07013，修后全片 0.02882，修复区间内 0.02759，窗外相对故障版保持不变。这里量的是五个轮廓顶点，包围盒四角的结果列在上文。

绣片的四个边角完全静止，中央宝石同时受两根骨和滑块变形控制。用 Chrome 在 1930 个时刻核验实际 SVG 三角片上的宝石中心，峰差从 4.63712 降至 0.03701，3 微秒变形窗口内从 3.88420 降至 0.000072。加材料点后保留了 64 个键，原先仅有 3 个键。在安装了 Playwright 与 Chrome 的环境，可在 `studio` 目录运行 `python -B -m unittest test_ai_dynamics_marks_browser` 复查 240 Hz 与阶跃邻侧。

本例两段共 13 次 CLI 调用，按 `o200k_base` 计请求 368、文本回执 1962 个词元。另存并出校样一次为 62 / 256，局部重烘并出校样一次为 68 / 322。口径为 `cli.mjs` 后参数以单空格连接，回执去首尾空白。计入帮助、查询、试算、注入错误、撤销与重做，未计初始样例生成、打包、图片、模型内部消耗及回归测试。
