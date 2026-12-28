# 只烘绶带折节，同时检查活动末端

[绶带扣](ai-latch.svgrig.json) 的根骨带镜像、非均匀缩放和剪切。限角、两段骨物理及 0.4 毫秒的滑块动作叠加。只给折节 `fold` 烘焙局部姿态，末端 `end` 仍要响应自己的实时物理。此前把容差设成 0.04 个原画单位时，折节回读峰差 0.02992，独立检查末端却达到 0.04586。

## 试算和另存

在仓库根目录用 PowerShell 7.4 或更高版本运行。用新目录保留原稿。已有工程只需把 `$src` 换成工程路径，按需修改骨名和主轴秒数。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/spine26/follow-demo | Out-Null
Push-Location .out/next/spine26/follow-demo
$cli = '../../../../studio/cli.mjs'
$src = '../../../../studio/examples/ai-latch.svgrig.json'
$take = '{"dynamics":{"bones":"fold","bake":{"id":"catch","space":"local","tolerance":0.04,"layer":true,"from":0.49,"to":0.95}}}'
$take | node $cli ai $src do - --brief
$take | node $cli ai $src do - --brief --out catch.json
'{"times":[0.525,0.95],"bones":["end"],"digits":6}' | node $cli ai catch.json sample -
node $cli undo catch.json
node $cli redo catch.json
Pop-Location
```

- 先看回执中的 `dynamics.bake`。第一次试挂的 `refinement.initialWorst` 指向 `end`，峰差约 0.04586。程序据此只调整 `fold` 的减键容差，10 个键变为 14 个。回放复查后的 `maxError` 为 0.01230。
- `followers.count` 是除所选骨外，当前装束下还需观察的活动后代数量。其峰差由 `followers.maxError` 给出。总峰差和 `worst` 同时覆盖所选骨与这些后代。装束切换后请对新组合重新试算。主轴中间才出现的槽位替换也按当前装束依赖检查。
- 只写 `catch` 和 `take-catch`，不为后代添轨。单独的临时外力仍可用 [isolate](ai-dynamics-isolate.md)。只烘上节并指定硬切时，先试挂受力姿态，再叠在原驱动上验证活跃子骨。分两步时 `refresh.trial.error` 和最终 `maxError` 各用一半预算。
- 若后续只需修一段，重开 `catch.json`，用 `{"dynamics":{"bones":"fold","bake":{"id":"catch","refresh":true,"from":0.57,"to":0.82,"tolerance":0.04}}}` 再试算。示例验收先给局部角度手动加 12°，重烘后原生 SDK 单独复查 1210 次，峰差由约 12.60 降至 0.02825，区间外差异低于 10⁻¹²。

## 对照及边界

本例的约束顺序对照参考了 [Spine 约束顺序说明](https://esotericsoftware.com/spine-constraints)和[物理约束说明](https://esotericsoftware.com/spine-physics-constraints)。使用项目自带代码执行，保留源约束顺序。以下数字来自原生 SDK 重开后单独变换骨根及两条轴端的测量。误差单位均为原画单位。

| 工况 | 局部空间修前 → 修后 | 世界空间修前 → 修后 |
| --- | ---: | ---: |
| 原生三节绶带 | 0.04586 → 0.01229 | 0.03524 → 0.03524 |
| 路径移动目标后做 IK，再施加物理 | 0.06169 → 0.01202 | 0.09287 → 0.00958 |
| 先施加物理和 IK，最后移动目标 | 0.04582 → 0.01217 | 0.02355 → 0.02355 |
| 只在 0.52505 至 0.52530 秒显示的长饰片顶端 | 0.07771 → 0.00016 | 0.06256 → 0.00333 |
| 子骨显示缩放放大至 2.5 倍 | 0.06999 → 0.01209 | 0.05294 → 0.01337 |

执行 `cd studio` 和 `node test_ai_dynamics_follow.mjs` 可复跑。烘焙检查 480 Hz 网格、输出时刻、关键边界和相邻采样中点，按需补采。独立测试的每个工况重放 1204 次，含 1196 个不重复时刻，覆盖 960 Hz 网格、滑块开合和换装峰值、切点两侧与乱序回看。**有限采样无法保证任意未采样瞬间或皮肤像素的误差上界。** 其余工况、失败位置与命令成本见[实测记录](../roadmap-evidence/dynamics-follow.json)。
