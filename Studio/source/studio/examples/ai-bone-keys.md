# 从静止位置抬手，再改一键

`ai help --find 骨骼关键帧` 只取这一种写法。这里用[拾星手臂底稿](ai-arm.svgrig.json)做一秒的刚体试摆。柔性蒙皮与 IK 另见[装骨和防翻](ai-arm.md)。

在仓库根目录，先试算再另存。示例以 PowerShell 7 运行。下列命令用独立文件名，不会改动底稿。

```powershell
$start = 'studio/examples/ai-arm.svgrig.json'
$lift = '{"rig":[{"id":"arm","root":[20,40],"targets":["sleeve"]},{"id":"palm","parent":"arm","root":[130,45],"targets":["hand"]}],"keys":{"times":[0,0.25,0.5,0.75,1],"bones":{"arm":{"dAngle":[0,-8,-16,-12,0],"dy":[0,-1,-3,-1,0]},"palm":{"dAngle":[0,6,18,10,0],"dx":[0,1,null,2,0],"dy":[0,-5,-7,-4,0]}}}}'
$lift | node studio/cli.mjs ai $start do - --brief
$lift | node studio/cli.mjs ai $start do - --out short.json --brief
node studio/cli.mjs ai short.json find '{"kind":"bones","detail":"table"}'
$look = '{"times":[0,0.5,1],"bones":["palm"],"digits":6}'
node studio/cli.mjs ai short.json sample $look
node studio/cli.mjs ai short.json do '{"keys":{"snap":0.005,"bones":{"palm":{"dAngle":[[0.502,21]]}}}}' --out fixed.json --brief
node studio/cli.mjs ai fixed.json sample $look
```

## 读坐标

装配时 `root` 用 SVG 原画坐标。掌根在原画上是 (130, 45)，相对于父骨的静止位置为 (110, 5)。`dy:-7` 的含义是在静止位置上加 −7，写入的局部 y 等于 −2。若父骨转动，子骨的局部轴也会随之转动。在另一个[父骨转了 90° 的用例](../test_ai_rig.mjs)中，子骨沿局部 x 增加 2，世界落点由 (130, 45) 移到 (130, 47)。

- `x`、`y`、`angle` 是局部绝对值。`dx`、`dy`、`dAngle` 每个数都从静止值起算。平移用图稿单位，旋转用度数。同批同轴只选一种写法。
- `scaleX`、`scaleY`、`shear` 使用局部值。`scale` 用相对静止姿态的比例。穿过零的缩放会被拦截。
- 平值列与参数的 `columns` 可共用 `times`。写 `null` 跳过这个时刻，已有键不动。需要逐键曲线时，在对应通道改用 `[[0,0,"smooth"],[0.5,12],[1,0]]`。可在其他通道继续用列。
- 轨道按骨、通道和时间轴匹配，沿用原有自定义轨名及同刻曲线。无轨时建为 `骨ID.通道`。可用 `clip` 选片段，`snap` 只改已有时刻。多个层共用片段时，每个引用层都会受影响。`firstPose` 只适用于主轴参数。
- 回到原画静止状态需要写相应的零偏移键。以上坐标是 Studio 的写入规则。其他工具的轴和角度约定应分别核对，可参看 [Spine 局部坐标说明](https://esotericsoftware.com/spine-tools#Axes) 和 [JSON 中父级与初始姿态](https://esotericsoftware.com/spine-json-format#Bones)。

## 复验和计量

成稿首尾掌根均为 (130, 45)。吸附后的中间刻仍落在 (126.629404, 4.343911)，世界角从 2° 变为 5°。试算 17 个时刻。两骨、两片、五条轨共 24 个键，与按静止局部值展开的五条 `property-set` 生成的工程逐字节相同。对 `[1,null,0]` 的退化缩放，回执定位 `keys.bones.palm.scaleY[2]`，没有写文件。

[八次调用和保存结果](../roadmap-evidence/ai-bone-keys.json)按 `verify_cli_cost.Calls` 和 `o200k_base` 计命令行、输入和回执，实测用临时目录中的 `start.json` 及内联紧凑 JSON。单次另存从 364 入、32 出降到 177 入、38 出。单键吸附 51 入、62 出。含帮助、试算、查骨、两次取样和一次拒写共 582 入、588 出。未计构思、读图和模型内部开销。