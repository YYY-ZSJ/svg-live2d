# 只修绶带扣开合时的一阵风

[绶带扣样例](ai-latch.svgrig.json) 的父骨带镜像、非均匀缩放和切变。限角和两段外力作用在 `fold` 和 `end` 上，滑块 `dial` 在主轴 0.5003 至 0.5007 秒间驱动一次极快开合。本次只改 0.49 至 0.72 秒，保留前后正在播放的动作、物理状态与 `hit` 事件。

`dynamics.bake.isolate:true` 让试用的外力或物理预设仅在求值副本中生效。新建时只把两个骨的最终姿态轨和一层动作写回。关闭 `take-gust` 即可重新看到原有驱动。省略 `isolate` 时，显式填写的外力和预设照常写进整份工程，`from`、`to` 只限制烘焙范围。

## 操作

在仓库根目录使用 PowerShell 7.4 或以上版本，用一个新目录保留两次返修。已知骨与力的名称时，直接用 `$gust` 那两条命令试算并另存即可。先看 `trialForces` 和 `bake.refresh.beforeWorst`，确认受力坐标与改动最大时刻，才执行带 `--out` 的命令。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/spine26/wind-demo | Out-Null
Push-Location .out/next/spine26/wind-demo
$cli = '../../../../studio/cli.mjs'
$src = '../../../../studio/examples/ai-latch.svgrig.json'
$view = '{"times":[0.39,0.49,0.5005,0.72,0.75],"bones":["end"],"sliders":["dial"],"digits":6}'
$gust = '{"dynamics":{"bones":"end","count":2,"id":"drag","space":"parent","forceX":-1450,"bake":{"id":"gust","isolate":true,"from":0.49,"to":0.72,"tolerance":0.08}}}'
$again = '{"dynamics":{"bones":"end","count":2,"id":"drag","space":"parent","forceX":1200,"bake":{"id":"gust","isolate":true,"refresh":true,"tolerance":0.08}}}'

node $cli ai $src find '{"kind":"constraints","q":"drag"}'
$view | node $cli ai $src sample -
$gust | node $cli ai $src do - --brief
$gust | node $cli ai $src do - --brief --out gust.json
$view | node $cli ai gust.json sample -
$again | node $cli ai gust.json do - --brief --out again.json
node $cli undo again.json
$view | node $cli ai again.json sample -
node $cli redo again.json
$view | node $cli ai again.json sample -
Pop-Location
```

`sample` 里 `world.end` 的最后两项是末骨原点在角色画布的坐标。第一次改动把横向外力临时设为父坐标的 −1450，原有纵向力 90 保留。第二次用 1200 重录同一层。

| 主轴秒 | 原稿 | 首次返修或撤销第二次 | 第二次返修或重做 |
| --- | --- | --- | --- |
| 0.39 | 75.426977, 43.696725 | 相同 | 相同 |
| 0.49 | 72.380049, 50.798787 | 相同 | 相同 |
| 0.5005 | 95.184577, 87.389878 | 96.808094, 88.286852 | 94.236555, 86.911206 |
| 0.72 | 66.738290, 71.534223 | 相同 | 相同 |
| 0.75 | 66.306839, 74.319431 | 相同 | 相同 |

所有版本在 0.5005 秒的滑块局部时间都是 0.28 秒。修订号随保存、撤销和重做依次为 1、2、3、4。重开后仍只有一层 `take-gust`，可直接编辑它的 `final` 轨。

## 选哪一层

- 新建时给新片段名，省略 `layer` 会自动挂回。先确保所选骨和试用的已有约束在当前套装中启用。若同一骨同一时段已有最终姿态覆盖，先核对原层，避免多层争写。
- 唯一挂载、原速、满权、无淡变、无循环、无偏移的已有烘焙层，可以给原片段名和 `refresh:true`。省略起止即重录整层，重新从该层下方的原动作衔接。只更新长层内部的一段时，`refresh.bridgeBase:"current"` 表示保留当前动作作为两端的衔接对象，多次调整会沿用上次的过渡。需要反复比较不同力时，从同一底稿另存，或用下一项单独建层。
- 共用、变速或倒放的原烘焙层用 `"bake":{"id":"gust","instance":"two","isolate":true,"from":0.49,"to":0.72}`。这里 `two` 是原图层 ID，`gust` 是独立返修片段。源层在整个选区须满权覆盖，选区须避开片段外持帧。求值副本移除这次出场的所选最终姿态，读取其下的主轴驱动与临时外力，返回 `refresh.instance.local` 供核对。结果在主轴覆盖，不跟随旧层移动。再改这一次时保留 `instance` 和 `id`，加 `refresh:true`，骨与区间保持原样。其他引用和原片段留在原处。
- `space` 选外力方向，可用 `world`、`parent`、`bone`。`bake.space` 选姿态空间，新建默认 `world`，也可用 `local`。求值从主轴起点按试用设置积累惯性，已有驱动和时间键仍可覆盖静态外力。同一事务里另写的 `ops`、`cues` 等照常生效。

## 边界与误差

`from`、`to` 均为主轴秒。独立层含起点，遇到中途的终点即交还控制，覆盖到片尾时保留末姿态。原位替换长层内部时包含所选两端。默认在区间内各留一帧淡变，碰到整部动画起点或终点的那一侧免衔接。`bridgeFrames` 为非负整数，0 表示硬切。两端淡变不能占满窗口。

衔接先记录试力姿态，再利用原生淡变逐时混合并录成满权层。原型只用端点插值，0.5005 秒处对原稿的最大骨轴偏差达 67.88，几乎抹掉这次开合。现有实现会保留衔接帧内的短峰和真实阶跃。`bake.refresh.trial.error` 与 `bake.maxError` 分别对应两次录制，各用一半容差。无衔接只录一次。`beforeError` 表示改动幅度，`outsideError` 只检查区间外的若干保护时刻。超差、时间键无法分开、已有最终姿态争写时会拒绝。

独立复核在原稿和临时受力稿上分别取实时姿态，按同一主轴时刻混合，再与写回重开的动作比较。每种空间检查 738 个时刻，骨原点、沿骨轴末端和等长横轴末端的最大距离以原画单位计。世界空间峰差 0.02612，父局部空间 0.03406，目标 0.08。374 个窗口外时刻全部零差。另各顺播 241 帧，物理状态和窗口外骨矩阵逐项相同。有限取样不能保证任意连续时刻的误差上限。

从仓库根目录执行 `node --test --test-concurrency=1 studio/test_ai_dynamics_isolate.mjs` 可重跑七项专测。[本机计量](../roadmap-evidence/ai-dynamics-isolate.json) 记录了逐步成本。以 o200k_base 计算，试算和另存两次共输入 526 字节、176 tokens，输出 1818 字节、606 tokens。十次完整查询、返修和回滚共输入 1567 字节、521 tokens，输出 5237 字节、2098 tokens。
