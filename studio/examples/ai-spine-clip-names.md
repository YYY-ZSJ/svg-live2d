# 同名动作要交出两份

原袖片 `SpineClip.loop` 来自外部的 `loop`，长 1.5 秒，有四帧联动的加权网格。后来在工程里新建了一个 ID 为 `loop` 的两秒骨动画。两者同台，还有两个套装、反向事件层、绘序和徽章序列。这个工程在旧实现中能导出，单独打开袖片时却只剩骨动画。

[Spine 运行库对动作名称的定义](https://esotericsoftware.com/spine-api-reference#Animation)要求同一骨架内名称唯一。合入时保留已有外部名，新片段使用空闲后缀。若 `loop_2` 已被另一个片段占用，就使用 `loop_3`。映射仅影响导出。工程里的片段 ID 和已有引用不会被改写。

## 短流程

已有工程直接从 `$mix` 开始，按需要选择实际参与的轨。下面是从仓库根目录生成本地自制示例并复跑的完整命令，用 PowerShell 7.4 及以上版本。所有输出写入新目录。声音字段只有事件路径，不读取音频。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/spine-names | Out-Null
Push-Location .out/next/spine26/spine-names
$cli = '../../../../studio/cli.mjs'
@'
import {ensembleScene,ensemblePlan} from '../../../../studio/test_interop_event_fixture.mjs';
import {pulseFixture} from '../../../../studio/test_interop_slot_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:show}=ensembleScene(),{model:art,options}=pulseFixture();
for(const [name,m] of Object.entries({show,art,map:{...options,animation:'take'}}))
  writeFileSync(name+'.json',JSON.stringify(m),{flag:'wx'});
'@ | node --input-type=module

$mix = '{"animation":"take","bake":{"bones":true,"deforms":true,"orders":true,"slots":true,"events":true,"tolerance":0.0002,"snapSteps":true}}'
$mix | node $cli asset plan-export show.json spine --stdin issues 重名
$mix | node $cli asset export show.json spine take.spine.json --stdin
node $cli asset take.spine.json clips loop
node $cli asset import art.json take.spine.json opened.json map.json
$edit = '{"ops":[{"op":"motion-key","clip":"SpineClip.loop_2","name":"Spine.base.angle","time":0.5,"value":12}]}'
$edit | node $cli ai opened.json do - --brief --out changed.json
node $cli asset export changed.json spine again.spine.json
node $cli asset again.spine.json clips loop
Pop-Location
```

- `issues 重名` 显示 `loop → loop_2`，旧的 `loop` 留给 `SpineClip.loop`。首次导出回执有 `renamed:1`。只有这个问题时，`requireClean:true` 也会让预演返回 `ready:false` 并阻止实际写入。省略过滤词可检查其他提示。
- 预演和实写均保留 7 个动作。用 `clips loop` 可核对原动作的 12 个变形键和 19 个附件键，新动作的 4 个骨键。导回后 ID 为 `SpineClip.loop_2`，后续写出仍叫 `loop_2`。修改示例把 0.5 秒的 Studio 角度从 36 改为 12 度，外部读回对应从 −36 改为 −12 度。
- 如果原先激活了某个外部动作，直接按原名写主轴仍会更新它。骨轨、约束或直接附件键改动在 `masterEdit` 里说明，原有绘序、事件、变形、槽位混色和合入附件替代仍按原规则列出问题。想交付原版与修改版两份，可用 `animation` 给新主轴另取名字。开启 `bake.bones` 时需要未被占用的主轴名。
- 若显式选择的主轴名与未激活的源片段相同，主轴用指定名，源片段另存。导回后只改某个源片段不会改动先前已合成的主轴。需要同步成片时，应在原生工程保留图层关系并重新合入。

`snapSteps:true` 允许单精度时钟调整。本样例有 9 次附件切换对齐，最大位移约 0.12 微秒。请同时检查 `issues` 和 `bake` 的误差数据。图集、原声及原生图层结构仍需单独保留。

## 复核

从仓库根目录运行 `node --test --test-concurrency=1 studio/test_interop_spine_names.mjs`。另有可选的离线对照命令 `node studio/interop-reader-animations.mjs <本机获准测试的spine-core.js路径>`。独立读回脚本只适用于可信的本机 4.2 IIFE 文件，Studio 的运行和导出无需这些文件。

[本机记录](../roadmap-evidence/asset-spine-names.json)含 4.2.22 和 4.2.121 的首次导出、重开再导和单键修改后再导。每版本每轮针对两套服装合计 1,442 个取样时刻，附件和绘序零差，每套触发 34 次且同刻次序相同。3,840 个可见袖片网格点与原生结果的最大距离为 0.01170 个画布单位。这是数值与骨架核对，不包含纹理渲染。七次命令的输入为 929 字节、251 tokens，输出为 3,159 字节、1,075 tokens。
