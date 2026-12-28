# 水晶精灵 · 导出实际播放的转头、闭眼和事件

拿到分层的成稿后，先确定目标。交付某个原动作可用 `id`，只要主轴直接参数键可用 `main:true`。这次要交付叠上转头层后实际播出的参数与事件，用 `bake:true`。三个选项互斥。此过程在内存里试算，不重写角色、原轨或图层。

## 先让预演指出会漏掉哪一层

在仓库根目录的 PowerShell 运行。使用新目录，重跑时换新名字。若已有[上一个练习](ai-look.md)的 `actor.json` 和 `edit.json`，可以直接进入所在目录并设置同层级的 `$cli` 路径。文件迁移只需 Node，图片校样使用 Studio 现有的 Python 和 Chromium。

```powershell
New-Item -ItemType Directory -Path .out/next/mixed-lab/demo -ErrorAction Stop | Out-Null
Push-Location .out/next/mixed-lab/demo
$cli = '../../../../studio/cli.mjs'
Copy-Item -LiteralPath ../../../../studio/examples/crystal.svgrig.json -Destination actor.json
Copy-Item -LiteralPath ../../../../studio/examples/ai-look.motion3.json -Destination take.motion3.json
'{"id":"look","layer":"shot","start":1.4,"map":{"Openness":{"target":"blink","source":[0,1],"invert":true}},"requireClean":true}' | node $cli asset import actor.json take.motion3.json edit.json --stdin
'{"main":true,"requireClean":true}' | node $cli asset plan-export edit.json motion3 --stdin issues
```

最后一条应当返回 `ready:false`。直轨没有合入 `shot` 的转头和眨眼。保留原稿，换成完整混合表演的预演。

```powershell
$all = '{"bake":true,"requireClean":true}'
$all | node $cli asset plan-export edit.json motion3 --stdin
```

核对 `ready:true`、4 条参数曲线、1 个事件和循环标记。首次校验的最大误差 `firstError` 约 0.002162。补入 77 个时刻后，8029 次检查的 `maxError` 约 0.000984，最坏点在主轴约 2.564 秒的 `yaw`。这两个数是原生参数单位下的有限时刻误差。

## 交付整段并重看闭眼

```powershell
$all | node $cli asset export edit.json auto full.motion3.json --stdin
node $cli asset full.motion3.json events look
'{"layer":"replay","requireClean":true}' | node $cli asset import actor.json full.motion3.json reopened.json --stdin
'{"times":[1.4,1.45,1.8,1.9,2,2.1,2.2,2.55],"region":[0,0,256,256]}' | node $cli ai reopened.json see - --brief --compare edit.json --sheet replay.png
```

`look` 事件应在主轴 2 秒。打开 `replay.png`，每组上排为分层成稿，下排为回读结果。比较 1.9 秒半闭、2 秒全闭、2.1 秒回开的顺序，以及两端淡入和淡出。本机八帧的像素差计数依次为 0、37、34、4、3、23、16、4，取预乘颜色与透明度的最大通道差至少 4。独立核算文件里的线性与阶跃段，并在重开的工程中另取 7502 个时刻，两者分别与原主轴的最大参数误差都约为 0.000961。

## 只交付选区的转头和眼睑

```powershell
$face = '{"bake":{"from":1.4,"to":2.6,"channels":["yaw","blink"],"face":true},"requireClean":true}'
$face | node $cli asset plan-export edit.json motion3 --stdin
$face | node $cli asset export edit.json auto face.motion3.json --stdin
node $cli asset face.motion3.json params ParamEye
node $cli asset face.motion3.json events look
'{"layer":"local","start":1.4,"requireClean":true}' | node $cli asset import actor.json face.motion3.json local.json --stdin
'{"times":[1.8,2,2.2],"params":["yaw","blink"]}' | node $cli ai local.json sample -
Pop-Location
```

片段从 0 秒开始，时长约 1.2 秒，不循环。主轴的 `look` 事件落在片段约 0.6 秒。两条原生参数生成三条曲线，`yaw` 按量程转成 `ParamAngleX`，`blink` 反向转换为相同的左右开眼量。回到原来的 1.4 秒起播，2 秒应读到转头 15 度且闭合量约 1。独立复核 3002 个时刻，最大误差约 0.000980。

## 什么时候保留原工程

- 混合动作带出最终参数和事件文本。若要继续修改图层权重、反播、淡入淡出、眼口效果或摆链，保留源工程。用实际输出驱动另一个角色时，检查是否重复叠加目标端的滑块、驱动、物理或口型。整体校验使用干净参数工程。
- 默认保留 Studio 参数名和单位。可选 `face:true` 只按[已知映射](../cubism-parameters.mjs)换算，无法恢复已合并的左右差异。外层 `map` 只改 ID，优先于自动映射。部件、声音、骨或材质属性、结构化事件请核对 `issues` 与[交换边界](../interop.md#导出主轴混合表演)。
- 曲线最多补采 10 轮、4096 个时刻。遇到时段过密或复核超差时不写文件，先缩短 `from` 和 `to`。`requireClean:true` 也会拦住明确报告的迁移损失。有限检查不能代表连续误差上界。本例只在 Studio 中核对可读 JSON，未验证专有模型、工程和官方运行时。

## 实测调用成本

从同一份 `edit.json` 出发，直接导出整段需 1 次调用，命令和输入共 120 字节、30 个词元，回执 368 字节、127 个词元。加入预演共 2 次，输入 230 字节、58 个词元，回执 695 字节、244 个词元。原先[查事件、新建可编辑片段再导出](ai-look.md#交付主轴混合后的动作)需 3 次，输入 445 字节、120 个词元，回执 349 字节、110 个词元。新路径会多报告回读误差和补采结果。原路径可保留工程内的烘焙片段。

[13 次实际调用明细](../roadmap-evidence/asset-mixed.json)包含准备、直轨拒绝、预演、交付、回读、看图及选区验证。命令和输入合计 1663 字节、459 个词元，回执合计 2782 字节、982 个词元。计数用 o200k_base，图片和通过路径传递的资产另计。整段和选区文件分别为 52298 字节和 14476 字节。
