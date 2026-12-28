# 在第 12 帧扣紧绶带，再把开合延后 10 毫秒

[绶带扣工程](ai-latch.svgrig.json) 用一个镜像、非均匀缩放并带切变的父骨，带动限角铰节 `fold` 和流苏 `end`。两节分别承受父空间和骨空间外力。参数 `clock` 驱动滑块 `dial`，把片段 `flip` 的 0.24 至 0.32 秒映到主轴约 0.5003 至 0.5007 秒。以 24000/1001 fps 从第 0 帧起算，第 12 帧正好在 0.5005 秒。

![从左至右为求解原动作、旧烘焙与修正烘焙。旧版流苏错误地向上伸直](../roadmap-evidence/ai-latch.png)

图中三列都取 0.5005 秒。从左到右依次为原动作、旧烘焙和修正后重开的片段。三列均使用运行库求出的世界矩阵和原画权重，再用 PyMuPDF 栅格化 SVG。每列 360 × 285 像素。与左列逐像素比较，中列有 6,467 个像素不同，右列有 1 个。这是无浏览器的骨架对照，未测试浏览器抗锯齿或影片编码。

## 从滑块查到骨姿态

在 `studio` 目录用 PowerShell 7 运行，输出文件名应尚未使用。可先从 `find` 拿到滑块定义，再按 `sample` 的 `columns` 和 `sliderFields` 读取时刻。第 12 帧应命中片段 0.28 秒。

```powershell
node cli.mjs ai examples/ai-latch.svgrig.json find '{"kind":"sliders"}'
$view = '{"times":[0.5,0.5005,0.501,0.5105],"sliders":["dial"],"bones":["end"],"digits":6}'
node cli.mjs ai examples/ai-latch.svgrig.json sample $view
$take = '{"dynamics":{"bones":"end","count":2,"bake":{"id":"shine","layer":true,"tolerance":0.08}}}'
node cli.mjs ai examples/ai-latch.svgrig.json do $take --brief
node cli.mjs ai examples/ai-latch.svgrig.json do $take --brief --out baked.json
node cli.mjs ai baked.json sample $view
```

`bones` 从末骨起沿父链取两节，默认记录约束后的世界矩阵。若希望按父骨继续编辑，可在 `bake` 内填 `"space":"local"`。试算只返回短回执。应用后可改 `shine` 的最终姿态轨，关闭 `take-shine` 层可恢复原驱动。片段事件不会随滑块触发，原主轴的 `hit` 仍仅触发一次。

## 单独移动开合，保留其他表演

沿用查到的滑块定义，只把两个输入端点同时加 0.01，在一次事务里重烘主轴 0.45 至 0.57 秒。滑块设置对整份工程有效，因此选区需覆盖所有受影响的出场。这个样例只有一次开合。

```powershell
$move = '{"ops":[{"op":"slider.set","value":{"id":"dial","clip":"flip","parameter":"clock","range":[0.5091,0.5141]}}],"dynamics":{"bones":"end","count":2,"bake":{"id":"shine","refresh":true,"from":0.45,"to":0.57,"tolerance":0.08}}}'
node cli.mjs ai baked.json do $move --brief
node cli.mjs ai baked.json do $move --brief --out fixed.json
node cli.mjs ai fixed.json sample $view
```

修后 `dial` 在 0.5005 秒读到片段起点，在 0.5105 秒读到 0.28。原片段、父骨和约束不变。整次移时和重烘可以一起撤销。对选骨的旧轨也检查原切换时刻，删除短动作时 `refresh.beforeWorst` 仍能定位消失的峰值。

| 核对项 | 原版或修前 | 当前实测 |
| --- | ---: | ---: |
| 世界烘焙在第 12 帧的骨轴偏差 | 68.70437 | 0.00004120 |
| 世界烘焙自行复核的峰值 | 0.04734，曾漏掉开合 | 0.05763 |
| 独立 SDK 重开后每种空间分别取样 1,617 次 |  | 世界 0.05763，局部 0.05471 |
| 移时后选区内的骨轴峰差 | 68.73217 | 0.04235 |
| 选区外的四个边界检查点 |  | 0 |

误差单位为 SVG 原画单位，取骨原点、末端及等长横轴三点的最大距离。局部轨同样按重新组合出的世界姿态验收。将对照流程放在独立目录中执行，8 次 CLI 共输入 1,365 字节、450 个 token，输出 3,785 字节、1,484 个 token。具体命令、计量口径和回放数据见[验收记录](../roadmap-evidence/ai-latch.json)。

## 改外力方向，在同一次操作中重烘

从第一步的 `baked.json` 继续。两节的物理约束分别名为 `drag.fold` 和 `drag.end`。这次改为沿各自父骨的轴受力，只写横向分量。保留纵向 90、限角、阻尼及全部时间键。选区设为 0.4 到 0.6 秒，在内侧各留一个 30 fps 的衔接帧。

```powershell
node cli.mjs ai baked.json find '{"kind":"constraints","q":"drag"}'
$wind = '{"dynamics":{"bones":"end","count":2,"id":"drag","space":"parent","forceX":-1450,"bake":{"id":"shine","refresh":true,"from":0.4,"to":0.6,"bridgeFrames":1,"tolerance":0.08}}}'
node cli.mjs ai baked.json do $wind --brief
node cli.mjs ai baked.json do $wind --brief --out wind.json
node cli.mjs ai wind.json sample '{"times":[0.4,0.5005,0.6],"bones":["end"],"digits":6}'
node cli.mjs ai wind.json do '{"dynamics":{"bones":"end","forceX":null}}' --brief
```

最后一条只试算复原末节的横向外力。`baseForces` 列出前三条约束修改后的静态值，`constraints` 给出总数。数值 0 写零，`null` 删去该项并沿用原生默认值，未列出的项不动。只有一条物理约束时可省略 `id`，多条时指定链前缀或单骨完整约束名。要新增物理，可在同一层填 `"preset":"ribbon"` 和新的 `id` 前缀。

- `dynamics.space` 选用 `world`、`parent` 或 `bone`，控制 `forceX` 和 `forceY` 的坐标系。默认沿世界轴。镜像会反转对应的轴，轴的缩放不会成倍放大外力。风和重力仍沿世界轴叠加。
- `dynamics.bake.space` 选择世界矩阵 `world` 或局部姿态 `local`。重烘时省略即可沿用已有片段的记录空间。
- 外力静态值对整条主轴生效，已有的约束属性轨仍可覆盖它。重烘区间仅限制成片键的替换范围。要让外力本身只在一段时间内起效，请使用约束属性轨上的 `forceX` 或 `forceY` 键。
- 本例衔接后的核心区间约为 0.4333 到 0.5667 秒。SDK 复核 244 次，最大偏差从试算前的 5.97229 降为 0.05006。衔接帧做线性过渡，误差限不覆盖这两段。区间外 8 次比较最大偏差约 7.07 × 10⁻¹⁴。改约束和重烘可一起撤销。详见[外力复验记录](../roadmap-evidence/ai-latch-force.json)。

```powershell
node --test --test-concurrency=1 test_ai_dynamics_force.mjs
```

## 误差和时钟边界

- `boneSliders`、`boneSliderKeys`、`boneSliderProbes` 分别记录关联的滑块数、补入或标为切换的主轴时刻数、反查时的实际求值次数。无关联滑块时不增加这些字段。
- 反查沿依赖顺序处理，检查滑块区间端点、关键帧、循环和反向切换。遇到周期参数，先展开输入键，再由滑块设置循环。超过 262,144 次反查时应缩短主轴区间或减少循环。片段时间精度导致两侧无法分开时，调整 `from` 或分段录制。
- `maxError` 只代表实际复核的时刻。极短的非单调折返若在同一个探测子区间内跨过又返回，仍可能漏检。可在折返点补一个控制键，或按实际交付帧率额外取样。可参考 [Blender 的 Bake Action](https://docs.blender.org/manual/en/dev/editors/nla/editing/strip.html) 对驱动和约束求解结果的处理。本工程的反查和回放只依赖自有运行库。

```powershell
node --test --test-concurrency=1 test_ai_dynamics_slider.mjs
```
