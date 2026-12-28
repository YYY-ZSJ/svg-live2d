# 动作停住后，让完整片尾参与循环

这里做一个“转动、停住、再转”的 1.25 秒动作。第 0.25 秒触发一次 `hit`，0.5 秒转到 40 度，后面还要停 0.75 秒。[Spine 的动画说明](https://esotericsoftware.com/spine-api-reference#Animation)中，动画时长通常取最后一键的位置。直接写出前三个时刻会让循环缩成半秒，三轮中也会多次误触发事件。

有现成工程时，单独运行 `node cli.mjs asset plan-export 工程.json spine clips` 查外部动作的实际单精度 `duration`，再用 `node cli.mjs asset 工程.json clips` 看原生片段。若要保留原主轴名称，省略下面示例中指定的 `animation`。

## 编辑一个片段的末姿态

从仓库根目录使用 PowerShell 7.4 或更高版本，在新目录生成原创工程。写出前检查时钟，重开后只把片段 `held` 在第 1.25 秒的角度改为 18 度，主轴 `take` 仍停在 40 度。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/spine-tail | Out-Null
Push-Location .out/next/spine26/spine-tail
$cli = '../../../../studio/cli.mjs'
@'
import {tailScene} from '../../../../studio/test_interop_tail_fixture.mjs';
import {blankProject} from '../../../../studio/project-settings.mjs';
import {writeFileSync} from 'node:fs';
const {model:show}=tailScene(),art=blankProject('reopen',160,120);
for(const [name,m] of Object.entries({show,art,map:{animation:'take'}}))
  writeFileSync(name+'.json',JSON.stringify(m),{flag:'wx'});
'@ | node --input-type=module

$spec = '{"animation":"take","requireClean":true}'
$spec | node $cli asset plan-export show.json spine --stdin clips
$spec | node $cli asset export show.json spine take.spine.json --stdin
node $cli asset take.spine.json clips
node $cli asset import art.json take.spine.json opened.json map.json
$edit = '{"ops":[{"op":"motion-key","clip":"SpineClip.held","name":"Spine.root.angle","time":1.25,"value":18}]}'
$edit | node $cli ai opened.json do - --brief --out changed.json
node $cli asset export changed.json spine again.spine.json
node $cli asset again.spine.json clips held
Pop-Location
```

`tailHolds:3` 表示两个源片段和主轴各补一个同值尾键。`firstTail` 会指向动作名和具体轨道。导出只在既有可保持的轨道中补一键，保留前段贝塞尔曲线和阶跃，新键在重新导入后可单独改。不会复制事件或物理复位，也不改动工程。

## 读数与边界

- `held` 和 `take` 的周期都是 1.25 秒。三次循环中，事件只在 0.25、1.5 和 2.75 秒触发。旧路径的 0.5 秒周期在同一观察时段触发了 8 次。
- `tick` 是一个 1.24 秒的阶跃片段。外部周期为 1.2400000095367432 秒，每轮约晚 9.54 纳秒。报告中的 `tailTarget`、`tailSeconds` 与 `tailMaxShift` 记录补键产生的最大时差。原生第 1.24 秒，外部仍在上一轮末姿态，到单精度端点才回到起点。循环越多，时钟误差会累积。
- 原始动作只有零时刻键时，Studio 使用一秒编辑空间并保留其来源。重导仍只有零时刻键且时长未改时，按原动作名写回零秒。首帧改值会保留，新加非零时刻键或改了时长则使用编辑后的原生时长。旧工程没有标记，按现有原生时长交付。
- 未合入的活动图层不能按静止推断。用 `asset plan-export` 的 `issues` 查看片段名，按实际内容选 `bake`。若只有事件或物理复位、没有可保持的键，或短尾与前一键落在同一单精度时刻，预演会报告。加 `requireClean:true` 阻止有提示的文件写出。显式要求合入主轴事件但没有轨道可保住时长时，直接拒写。

## 本机复核

用 `node studio/test_interop_spine_duration.mjs` 复验重开、撤销、重做和错误路径。可选的独立对照为 `node studio/interop-reader-duration.mjs <可信本机4.2版spine-core.js路径>`。脚本执行指定的 IIFE 文件，工程运行无需它。

[实测记录](../roadmap-evidence/asset-spine-duration.json)中，4.2.22 与 4.2.121 对首次导出与重开再导分别取样 901 个时刻。两版的最大角度差为 0 度。七次命令合计 输入 727 字节、183 tokens，输出 1,727 字节、614 tokens。数值核验覆盖骨姿态与事件，不含贴图渲染。
