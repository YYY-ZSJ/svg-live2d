# 备用动作中只改三处逐骨修形

同一个护腕有挥动动作 `swing` 和备用动作 `ripple`。主轴正在挥动，备用片段没有任何动作层或滑块引用。目标是让备用动作的两个顶点向外伸，同时保留主轴、另一根骨、另一套衣装和击中事件。

先用 `node studio/cli.mjs ai help --find 逐骨偏移` 获取可执行的 `query` 和 `do`。已有工程且知道顶点号时，可以直接用下面的 `$query` 和 `$edit`。要在播放画面上移动一个区域，可改用[按画布刷修形](ai-weight-deform.md)。

## 找到控制点和实际片段名

在仓库根目录使用 PowerShell 7。示例用自制的蓝色护腕和金色替换件，原始十个控制点都受两根骨影响。重跑时换新目录。

```powershell
New-Item -ItemType Directory -Path .out/next/offset-take/demo -ErrorAction Stop | Out-Null
Push-Location .out/next/offset-take/demo
$cli = '../../../../studio/cli.mjs'
@'
import fs from 'node:fs';
import {offsetFixture} from '../../../../studio/test_interop_offset_fixture.mjs';
const {model,data,options}=offsetFixture();
for(const [name,value] of [['art',model],['band.spine',data],['settings',{...options,animation:'swing'}]])
  fs.writeFileSync(name+'.json',JSON.stringify(value),{flag:'wx'});
'@ | node --input-type=module
node $cli asset import art.json band.spine.json work.json settings.json
'{"kind":"clips","q":"ripple"}' | node $cli ai work.json find -
'{"id":"blue","at":0.4,"pick":[102,86.5]}' | node $cli ai work.json weights -
'{"id":"blue","at":0.4,"pick":[116,75]}' | node $cli ai work.json weights -
$query = '{"id":"blue","clip":"SpineClip.ripple","bone":"arm","vertices":[3,4],"from":0.39,"to":0.46}'
$query | node $cli ai work.json weights -
```

`find` 给出 Studio 片段 ID `SpineClip.ripple`。两次 `pick` 在主轴 0.4 秒定位到 3 和 4 号顶点。它们和备用动作使用同一套网格。最后一次查询才切换到备用动作的局部时钟。

`keys` 每行是 `[秒,曲线,各顶点偏移]`，偏移顺序与 `vertices` 相同。这个时间窗只有两行。

| 片段秒 | 顶点 3 的 arm 偏移 | 顶点 4 的 arm 偏移 |
| --- | --- | --- |
| 0.4 | [0,2] | [0,1] |
| 0.45028000000000007 | [0,1.8549] | [0,0.92745] |

## 改三个数值对，重开并验证一次撤销

```powershell
$edit = '{"revision":1,"weights":{"offsets":{"id":"blue","clip":"SpineClip.ripple","bone":"arm","set":[[0.4,3,1,4],[0.4,4,2,1],[0.45028,3,1,3]]}}}'
$edit | node $cli ai work.json do - --brief
$edit | node $cli ai work.json do - --brief --out retouched.json
$query | node $cli ai retouched.json weights -
node $cli undo retouched.json
$query | node $cli ai retouched.json weights -
node $cli redo retouched.json
$query | node $cli ai retouched.json weights -
```

`set` 每行是 `[秒,顶点,dx,dy]`，写入**该键在材料局部坐标系中的目标偏移**。有 `bone` 时写该骨总偏移，底层只改对应的逐骨差值。省略 `bone` 时改所有影响骨共用的偏移，保留每根骨原有的差值。这里的数值与画布上的移动量、Spine 文件中的压缩分量采用不同坐标系。

这次试算将三处修改合成一条原生属性轨命令。独立片段按原有曲线和实际播放时钟检查 47 个时刻，没有检测到折叠。另存后修订号为 2，撤销到原偏移后为 3，重做后为 4。修改前的 `work.json` 始终只读。新偏移依次为 `[[1,4],[2,1]]` 和 `[[1,3],[0,0.92745]]`。

## 导回并重新导入

```powershell
node $cli asset plan-export retouched.json spine issues
node $cli asset export retouched.json auto retouched.spine.json
node $cli asset import art.json retouched.spine.json again.json settings.json
$query | node $cli ai again.json weights -
```

预演仅提示 JSON 引用外部图集。这个示例已提供自制角色原画和网格映射，未随 JSON 输出图集。重新导入后，两根骨的有效偏移均与导出前一致。导回时若出现“同名片段变形被当前主时间轴替代”，请核对导出的主动作。要修改主轴就省略 `clip`。另存前可用 `asset plan-export` 查看全部提示。

### 检查失败时是否留有半份改稿

以下第二行指定的 0.41 秒没有既有键。整批应拒绝写入，报错定位 `weights.offsets.set[1]`，最后检查返回 `False`。

```powershell
'{"weights":{"offsets":{"id":"blue","clip":"SpineClip.ripple","bone":"arm","set":[[0.4,3,1,4],[0.41,4,4,2]]}}}' | node $cli ai work.json do - --brief --out rejected.json
Test-Path rejected.json
Pop-Location
```

## 时钟、范围与保护

- `vertices` 是当前 Studio 网格的零起控制点序号，一次 1 到 16 个。查询的 `from`、`to` 包含两端，可设相同秒数。默认每页最多 5 个键，`limit` 最大 12，下一页传 `cursor:next`。
- 单次 `weights.offsets.set` 最多 128 行。只改已有键，保留插值和原始键时刻。导入时采用单精度的轨道允许 `0.45028` 对应表中第二行，两个输入若指向同一实际键和同一顶点则拒绝。外部曲线可能已在导入时细分为线性键。当前操作保留 Studio 中实际存在的键和曲线。
- 提交时建议带查询返回的 `revision`，防止顶点编号或时钟被其他修改改变。默认会整批拒绝写入的情况有固定点、接缝保护点、保形从属点、缺少指定影响骨、越界和未解决的翻面。明确要改保护点时可用 `keepPins:false`。从属点需要先选上游控制点。
- 共享附件若有独立修形轨，可以用自己的 ID，坐标来自主件。继承主件修形的附件会提示主件 ID。参阅 Spine 的[修形键](https://esotericsoftware.com/spine-keys#Deform-keys)与[共享网格](https://esotericsoftware.com/spine-meshes#Linked-meshes)说明。
- 该操作在 `weights` 中单独使用，外层 `weights.from`、`to`、`fps` 控制姿态预检。默认每秒 30 次，额外保留关键变化，最多 513 次。给 `clip` 时按片段局部秒检查独立动作，回执 `layers`、`sliders` 是主轴上的引用数量。所有引用都会读到改后的曲线，仍需按主轴实测混合和约束。省略 `clip` 时按主轴秒预检。主轴校样不会自动播放未启用的片段。

另用 Studio 原生握刀示例检查了滑块时钟。把 `power-up` 片段第 1 秒的袖口顶点 0 改到 [0.1,0] 后，主轴第 0、0.8、1.6 和 2.6 秒的实测位移依次为 0、0.055758、0.1 和 0.015794。峰值发生在滑块到顶的主轴第 1.6 秒。

[独立读取器和指令计量证据](../roadmap-evidence/ai-weight-offsets.json)记录了 17 次调用，包含一次预期失败。共输入 2,086 字节、662 个 token，回执 4,829 字节、1,764 个 token。只计算第 5 至 7 条查询、试算和另存，输入 560 字节、209 个 token，回执 1,346 字节、513 个 token。 本机 4.2.22 与 4.2.121 两套独立读取器分别复测了改前、改后两轮，每轮 726 组姿态、5,082 个顶点。导回与原生姿态最大坐标分量差小于 0.00000157，未选范围与原稿的差小于 0.00000006，金色替换件差为 0。

```powershell
node --test --test-concurrency=1 studio/test_ai_weight_offsets.mjs
```

若已有可用的本机 Spine 4.2 独立读取器，将 `$reader` 指向该版本的 `dist/iife/spine-core.js`。以下为可选的数字对照，日常编辑与运行无需加载此文件。

```powershell
node studio/interop-reader-mesh.mjs $reader --offsets .out/next/offset-take/demo/retouched.json .out/next/offset-take/demo/retouched.spine.json
```
