# 把提眉预设交给另一位作者，仍能按原 ID 修改

一份角色工程里有三个片段。提眉 `lift` 是可直接保存的静态预设，停留 `wave` 是普通参数动作，应声 `answer` 是增加了贝塞尔、阶跃和文字事件的表情。另一个工程需要复用这组表演，再把提眉强度从 0.8 调到 0.36。

## 先看交接清单

从仓库根目录在 PowerShell 7.4 或更高版本运行。示例只生成三个片段和一个空白目标。若只需返修已有包里的预设，从查询 `first.zip clips` 开始。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/preset-replay | Out-Null
Push-Location .out/next/spine26/preset-replay
$cli = '../../../../studio/cli.mjs'
@'
import {presets} from '../../../../studio/test_cubism_preset_fixture.mjs';
import {base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {writeFileSync} from 'node:fs';
for(const [name,s] of Object.entries({show:presets(),art:base()}))
  writeFileSync(name+'.json',JSON.stringify(s.model),{flag:'wx'});
'@ | node --input-type=module

node $cli asset plan-export show.json zip issues
node $cli asset export show.json zip first.zip
node $cli asset first.zip clips
node $cli asset import art.json first.zip opened.json
$edit = '{"ops":[{"op":"expression-set","id":"lift","values":{"brow":0.36}}]}'
$edit | node $cli ai opened.json do - --brief
$edit | node $cli ai opened.json do - --brief --out changed.json
node $cli asset export changed.json zip second.zip
node $cli asset import art.json second.zip replay.json
node $cli asset replay.json clips lift
Pop-Location
```

- 预演显示一项关于 cdi3 的说明。它只描述显示名和分组。此处确认这项范围后，按原生清单交接参数和片段。工作台工程里的原画、变形绑定和主轴摆放请另存。
- 在 ZIP 上查 `clips` 可见三条记录。清单中的 `native` 指定 Studio 重新打开时的片段类型。提眉的标准文件是 exp3，带事件和时间键的应声使用 motion3，两者均标为 `expression`。停留是 `motion`。导回工程后只有表情预设显示 `native: "expression"`。
- `expression-set` 按所给参数值重新保存整个预设。只改动态预设中的一键时，可用 `{"keys":{"clip":"answer","params":{"brow":[[0.5,0.42,"step"]]},"snap":0}}`，避免替换整条曲线。取静态快照可用 `node $cli asset export opened.json exp3 still.exp3.json '{"id":"answer","time":0.5}'`。

## 外部改稿的优先级

原生静态预设使用一个零时线性键，外部改过 exp3 的 Value 时按新值读回。含时序或事件的预设以 motion3 保存，文件中的端点、控制柄与事件文字直接参与回读。把混合改成相加或相乘，改变淡入淡出、循环、帧率、联动，或发现原生标记与内容冲突时，预演会定位片段并保留外部混合规则。可用 `asset plan art.json first.zip issues` 查看原因，确认后再写入新工程。不同片段可保留各自的外部参数别名。

这些标记在自有 `assets.json` 中。标准 exp3 只能交接选定时刻的静态值和外部混合规则，单独读回不会声称能恢复预设身份。没有原生标记的旧包仍按原有外部规则导入。文字以外的事件数据会提示损失。

## 同一摆放重新取样

运行 `node studio/test_cubism_native_presets.mjs`。示例的 `onStage` 对两份工程重新摆放同一个图层，线性淡入 0.5 秒、淡出 0.25 秒、权重 0.75。由此第 0.125 秒的眉参数为 0.15。修改后同一时刻应为 0.0675。若像旧路径一样把片段当成外部动作，正弦淡入会把原数值降到约 0.08787。

[本机实测](../roadmap-evidence/asset-cubism-presets.json)使用自有运行库和制作台求值器，逐一检查三个片段和提眉叠加应声的结果。每组 241 个时刻，两次交接前后的最大参数差均为零。返修改动只影响提眉以及使用它的组合。九次命令合计输入 758 字节、191 tokens，输出 1,801 字节、533 tokens。这里没有运行专有编辑器或加载模型二进制。
