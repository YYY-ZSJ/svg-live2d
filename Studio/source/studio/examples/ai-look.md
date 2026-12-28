# 把转头和闭眼接进水晶精灵

把一段含非匀速转头、眼睑开合和事件的[原创动作](ai-look.motion3.json)接到现有[水晶精灵](crystal.svgrig.json)。先按名称找缺失的对应关系，确认哪一帧闭眼，再判断交付要用单张表情、可播放的参数动作，还是包含多份可读文件的迁移包。

在仓库根目录打开 PowerShell。使用空目录，重跑时换一个新名字。参数和文件迁移只需要 Node，图片校样使用 Studio 现有的 Python 和 Chromium 环境。

```powershell
New-Item -ItemType Directory -Path .out/next/look-lab/demo -Force | Out-Null
Push-Location .out/next/look-lab/demo
$cli = '../../../../studio/cli.mjs'
Copy-Item -LiteralPath ../../../../studio/examples/crystal.svgrig.json -Destination actor.json
Copy-Item -LiteralPath ../../../../studio/examples/ai-look.motion3.json -Destination take.motion3.json
node $cli asset help motion3 import
node $cli asset plan actor.json take.motion3.json issues
node $cli asset actor.json params blink
```

## 先核对开合的正负方向

默认预演能建立片段，`ready:true`，同时有一条提示。转头参数 `ParamAngleX` 已命中 `yaw`。第二条 `Openness` 是原动作的开眼量，1 表示睁眼。原画的 `blink` 表示闭合量，1 表示闭眼。只按同名或相同数值范围匹配会丢掉眨眼或把方向写反。

```powershell
$map = '{"id":"look","layer":"shot","start":1.4,"map":{"Openness":{"target":"blink","source":[0,1],"invert":true}},"requireClean":true}'
$map | node $cli asset plan actor.json take.motion3.json --stdin params
$map | node $cli asset import actor.json take.motion3.json edit.json --stdin
'{"times":[1.8,2,2.2],"params":["yaw","blink"]}' | node $cli ai edit.json sample -
'{"times":[1.8,2,2.2],"region":[0,0,256,256]}' | node $cli ai edit.json see - --brief --compare actor.json --sheet look.png
```

检查 `gain:-1` 和 `origin:1`，两者共同表示闭合量等于 1 减开眼量。动作在 1.4 秒进入主轴。片段内 0.6 秒对应主轴 2 秒，闭眼时工程的 `yaw` 是 15 度，`blink` 是 1。检查 `look.png` 中间一格与左右两格的眼睑及转头。原有控制键仍在主轴，导入只增加可编辑的 `look` 片段和 `shot` 层。

## 确认输出要保留的内容

```powershell
$still = '{"id":"look","time":0.6,"requireClean":true}'
$still | node $cli asset plan-export edit.json exp3 --stdin issues
$still | node $cli asset plan-export edit.json exp3 --stdin params Openness
```

`exp3` 预计会保留一个静态姿态。这里只设了两条曲线和一个事件，因此有三条提示。原始开眼量恢复到 0。若交付要求保留转头过程和事件，改用 `motion3`。如果实际只需静态表情，复核提示后可明确省略 `requireClean` 再写入 `.exp3.json`。

```powershell
$strict = '{"requireClean":true}'
$strict | node $cli asset plan-export edit.json motion3 --stdin clips
$strict | node $cli asset export edit.json auto look.motion3.json --stdin
node $cli asset look.motion3.json clips
node $cli asset plan-export edit.json zip issues
node $cli asset plan-export edit.json zip clips look
node $cli asset export edit.json auto actions.zip
node $cli asset import actor.json actions.zip reopened.json
node $cli asset reopened.json clips look
```

这份 ZIP 预演会提示显示信息 cdi3 只能保存 ID、名称和分组。Studio 另外保存迁移映射与可迁移的范围。此处确认只交换参数动作和辅助资料，接受该项说明后写包。回读到原角色，核对 `look` 仍有两条轨和一次 `look` 事件。ZIP 保留片段，主轴层的排布和 SVG 仍应从原生工程继续编辑。

## 交付主轴混合后的动作

只需要写出最终参数和文本事件时，用[直接导出混合动作](ai-mixed.md)的 `bake:true`。下面的手工流程适合还想在工程里单独编辑烘焙片段的场景。

只要原主轴直接参数键，可以在导出选项里写 `main:true`。这次还要叠上刚才的转头。先检查 `shot` 层有没有被遗漏，再查事件实际落在哪一秒。

```powershell
'{"main":true,"requireClean":true}' | node $cli asset plan-export edit.json motion3 --stdin issues
node $cli asset edit.json events look
```

预演提示 `shot` 尚未合入主轴直轨。事件本身的 `time` 是片段内的 0.6 秒，`first` 是主轴首次触发的 2 秒。用原生 `motion-bake` 将四个通道采到新片段。烘焙只采曲线，用 `motion-event` 保留本例的一次文本标记。若动作重复或反向播放，请按实际需要确认其他触发时刻。`first` 只代表首次命中。

```powershell
'{"ops":[{"op":"motion-bake","id":"mix","channels":["yaw","pitch","roll","blink"],"fps":120,"tolerance":0.001,"protectChanges":true},{"op":"motion-event","clip":"mix","id":"look","time":2}]}' | node $cli ai edit.json do - --brief --out baked.json
'{"id":"mix","requireClean":true}' | node $cli asset export baked.json auto mixed.motion3.json --stdin
node $cli asset mixed.motion3.json events look
Pop-Location
```

输出 `mixed.motion3.json` 是这四个原生参数名下的单次混合片段。不要把它与保留原动作开眼量的 `look.motion3.json` 混用。参数应匹配目标角色的名称和数值范围。烘焙的 `tolerance` 用于精简采样键。在独立 330 Hz 的 1321 个时刻复核，本例实际峰差约为转头 0.002112 度、俯仰 0.000765 度、侧倾 0.000746 度、闭眼 0.000743。数值仅覆盖本例和取样时刻。

[自动化验证](../test_interop_asset_motion.mjs)对两条原轨在片段内 241 个时刻各自取样，核对事件，检查一次撤销后主轴恢复。[命令行测试](../test_interop_asset_cli.py)覆盖严格模式拒写、标准输入和 500 条失败中的定向查询。动作概念参考 [Live2D SDK 动作说明](https://docs.live2d.com/en/cubism-sdk-manual/motion/)。上述过程只用 Studio 处理可读 JSON，未检验专有模型、专有工程或官方运行时。

## 调用成本

[22 次真实调用和逐项回执](../roadmap-evidence/asset-preview.json) 包含首次映射不完整、静态表情三条损失、迁移包显示信息提示、未合入的混合层和修正后导出。命令加请求合计 2394 字节、613 token，短回执合计 3838 字节、1224 token。最长一条回执 378 字节。混合动作文件本身 49433 字节，全程通过路径传递。文本使用 o200k_base 计数，源文件和校样图片另计。
