# 只返修骨动画的一小段，交付时保留其他曲线

转台角色已有两个动作。主轴 `swipe` 里，基骨先来回偏转，再转到下一姿态。第一段两端角度相等，中间还会越过端点。备用动作 `shelf/return` 带独立的骨尖旋转。工程另有非均匀缩放、剪切、延迟开始的平移和单骨 IK。

## 一笔改掉偏转

从仓库根目录使用 PowerShell 7.4 或更高版本。前半段只读源动作并保留一份未改稿，后半段修改主轴在 0.2425 秒处的一个角度。已有工程可从 `plan-export` 开始。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/spine-curves | Out-Null
Push-Location .out/next/spine26/spine-curves
$cli = '../../../../studio/cli.mjs'
@'
import {curveFixture} from '../../../../studio/test_interop_curve_fixture.mjs';
import {blankProject} from '../../../../studio/project-settings.mjs';
import {writeFileSync} from 'node:fs';
const raw=curveFixture(),art=blankProject('reopen',160,120);
for(const [name,m] of Object.entries({'raw.spine':raw,art,map:{animation:'swipe'}}))
  writeFileSync(name+'.json',JSON.stringify(m),{flag:'wx'});
'@ | node --input-type=module

node $cli asset raw.spine.json clips
node $cli asset import art.json raw.spine.json opened.json map.json
node $cli asset plan-export opened.json spine clips
node $cli asset export opened.json spine take.spine.json
$edit = '{"ops":[{"op":"motion-key","name":"Spine.base.angle","time":0.2425,"value":-12}]}'
$edit | node $cli ai opened.json do - --brief --out changed.json
'{"requireClean":true}' | node $cli asset export changed.json spine again.spine.json --stdin
node $cli asset again.spine.json clips
Pop-Location
```

`clips` 里，`boneKeys` 是骨帧数，`boneCurves` 按轴统计贝塞尔段，只在有曲线时出现。双轴平移、缩放和剪切在回编后分别交付 X 和 Y，帧数可能改变。首次外部导出两段动作合计 17 帧，9 段仍有控制柄。旧工程没有保存控制信息，本例会写出 100 个逐点键。

修改后主轴有 24 个键和 7 段曲线，备用动作仍有 2 个键和 1 段曲线。`curveEdits:1` 和 `firstCurveEdit` 指出逐点回退的位置。0.2425 秒外部旋转为 12 度，连同 8 度初始角合计约 20 度。0.5 秒开始的下一段仍保留原柄，备用动作原样保留。若想并排交付修改版与原版，用 `animation` 指定其他主轴名。

## 什么会保留

- Studio 的编辑仍使用十个采样区间。导入时额外保存原骨曲线的控制点、起止值和必要的比例信息。只有段首、所有中点、段尾和中间各段的插值方式全部匹配，导出时才还原这条轴的控制柄。改两段共用的端点会让两段分别使用当前键。已明确选中烘焙的骨不走旧柄恢复。旧工程仍按现有键导出。
- 平移的首键在 0.125 秒。回执里的 `lateStarts:2` 表示两条轴都保留了这个起点。Studio 内部用零时中性阶跃维持此前的静止姿态。导出时，若这个自动占位键仍是原值和阶跃、下一键仍在原来时刻，则去掉占位键。这样外部叠放时保留下层的位移。原本就有的零时刻键、改过的前置插值和新加的早期键不会被当成占位。
- 保留范围是已映射的骨旋转、平移、比例和剪切。默认由工程携带交接信息，输出的 4.2 JSON 仅含标准字段。此处不保证其他通道、所有混合器、任意图层或衍生资产的控制柄可逆。

## 独立复核

运行 `node studio/test_interop_spine_curves.mjs` 核对重开、改名、局部修改、撤销重做与旧工程。可选的 `node studio/interop-reader-curves.mjs <可信本机4.2版spine-core.js路径>` 用现有 IIFE 读取原样、首导、重导与修订动作。Studio 自身无需加载该库。

[实测记录](../roadmap-evidence/asset-spine-curves.json)覆盖 4.2.22 与 4.2.121。每个动作取样 241 个时刻，核对约束后的矩阵、骨根和骨尖。两版首导与重导的骨点最大偏差为 0 个画布单位。为下层额外设置平移 (11, −3) 时，原占位键造成 11.4018 个单位的峰值偏差，修复后为 8.88178e-16。局部改键后，首段骨点最大位移为 3.69080 个单位，未选动作和当前动作后半段的骨点偏差均为零。七次命令合计输入 635 字节、160 tokens，输出 1,714 字节、607 tokens。这里只核对动作数值，不含贴图渲染。
