# 一份表情经外部返修后，保住相邻两段动作

编辑者在 Studio 给 `glance` 做了两个通道，`yaw` 控制转头，`pitch` 控制俯仰。在 0.5 秒交接时，标准 exp3 的 `ParamAngleX` 是约 14.0533。另一位作者只把这个值改成 12。原曲线相邻键在 0.2 秒和 0.8 秒，中间没有 0.5 秒这个键。

之前直接读回自有包会采用旧时间键，外改的数值就被盖住。新包只给带时间键的参数在 `assets.json` 额外保存 `Snapshot`，记录静态表情的交接时刻、数值和混合方式。标准 exp3 的内容保持独立，外部可直接编辑。

## 看改动，再另存

从仓库根目录用 PowerShell 7.4 或更高版本运行。前几行只用于构造有实际外改的原创示例。复用已有包时可直接从 `asset revised.zip params` 开始。示例中的包用 Studio 支持的无压缩 ZIP 存储，文件条目的 CRC 会重新计算。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/revise-expression | Out-Null
Push-Location .out/next/spine26/revise-expression
$cli = '../../../../studio/cli.mjs'
@'
import {base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {revisedExpression} from '../../../../studio/test_cubism_conflict_fixture.mjs';
import {writeFileSync} from 'node:fs';
writeFileSync('art.json',JSON.stringify(base().model),{flag:'wx'});
writeFileSync('revised.zip',Buffer.from(await (await revisedExpression()).arrayBuffer()),{flag:'wx'});
'@ | node --input-type=module

node $cli asset revised.zip params ParamAngleX
'{"requireClean":true}' | node $cli asset plan art.json revised.zip --stdin issues
node $cli asset import art.json revised.zip work.json
$q = '{"kind":"tracks","clip":"glance","q":"yaw","at":0.5}'
$q | node $cli ai work.json find -
'{"id":"glance","time":0.5}' | node $cli asset export work.json exp3 picked.exp3.json --stdin
'{"time":0.5}' | node $cli asset export work.json zip again.zip --stdin
node $cli asset import art.json again.zip next.json
$q | node $cli ai next.json find -
Pop-Location
```

1. `params` 显示外部值 12 和原记录的 4 键。严格预演指向 `expressions/1.exp3.json` 的 `ParamAngleX`，要求复核 0.5 秒相邻区间，返回 `ready:false`。把 `requireClean:true` 留在正式导入也会拒绝写入。上例确认提示后，非严格导入到一个新文件。原包不变。
2. `find` 查到 5 键。新增键的内部值是 0.4，换回角度仍为 12。未改俯仰通道。单独导出的 exp3 只是选定时刻的静态结果，回执会说明时间内容的损失。
3. 再交接时，新的时间键和新取样值一起进入清单。再读回这份 ZIP 已无冲突提示，也不会重复插键。

## 曲线和边界

- 数值落在已有时间键时，更新该值。落在线性或阶跃段内部时，保留原来的插值方式。落在三次曲线内部时，先按控制柄反解时间，再分割曲线，移动新增点和它两侧的控制柄，使外侧端点切线不变。相邻段内的姿态会随改动变化。
- 若时间柄交叉或端点变成同值，必要时会拆出额外键来表达原弧度，回执列出数量。时间、范围、单精度时钟或控制柄不允许合入时，保留原时间键并指明原因。
- 从相加改为相乘等混合变更会改变数值含义。只对该参数采用外部文件的新混合和新静态值，其他参数的时间键保留。原记录仍在源包。
- 没有快照的旧包仍读取原时间键并提示无法自动核对。单独的 exp3 文件不含这些自有数据。只有原始标准文件时，无法推断此前的时间键。

## 复验

运行 `node studio/test_cubism_expression_conflict.mjs`，覆盖真实 ZIP、改值与插值、二次交接、撤销重做、外部改混合、精度冲突和严格拒写。固定种子的 2,000 条曲线包含 1,001 条交叉时间柄，起止与新增点的切线均在测试容差内。

[实测记录](../roadmap-evidence/asset-cubism-revision.json)来自自有 Web 运行库和上例实际文件。1 秒内以每秒 240 次取样，含两端共 241 个时刻。98 个区间外或边界样本的偏差均为零，未选的 `pitch` 和重开后的 `yaw` 最大误差均为零。目标区间内的峰值变化 0.0684433 出现在 0.5 秒。八次命令合计输入 732 字节、198 tokens，输出 1,914 字节、672 tokens。没有调用专有编辑器或模型二进制。

## 循环角和单精度时钟

从动作片段取静态表情时，主控制通道使用工程参数的循环范围和时间精度。乘法、加法和两眼共用一条控制时的副眼仍按各自标量轨道读值。复核命令为 `node studio/test_cubism_parameter_clock.mjs`。

在示例的 `turn` 片段里，转角范围为 ±180 度，从 170 度到 −170 度会走最短弧，半程为 180 度。另一个开关在 0.3 秒仍取 0，到单精度的 0.30000001192092896 秒才取 1。返修刚好靠近此类跳变的值时，若实际时钟的回读与修改目标不符，工具会给出可选时刻并保留源键。在精确的跳变时刻再次交接，即可命中原键。

对实际工程，形如 `node $cli asset plan-export source.json exp3 '{"id":"turn","time":0.5}' params` 的命令可以预览取样。单独的 motion3 仍按原键交付。若交接的是跨界的循环片段，先看 `issues` 并核对目标的参数范围与循环设置。自有迁移包可保留参数设置。当前主轴烘焙不接受循环参数。

[时钟实测](../roadmap-evidence/asset-cubism-clock.json)覆盖自有运行库在工程和重开版本的各 244 个时刻，包括阶跃前后。两项参数的最大误差均为零。
