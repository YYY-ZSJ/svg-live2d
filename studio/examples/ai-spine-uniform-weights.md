# 在两次 Spine 往返之间改整片网格的权重

金色护腕要随前臂抬起，蓝色护腕、备用动作和击中事件要原样保留。金色起初只随槽位骨 `base`。先分给 `arm` 40%，看四帧校样，回导后再调到 60%。[双层护腕样例](../test_interop_mesh_fixture.mjs)由仓库自带脚本生成，整个流程可独立运行。

## 已有工程时的一次修改

```json
{"revision":1,"ops":[{"op":"skin.weight","id":"SpineSkin.sleeve.SpineVariant-2e-special-2e-band","bone":"arm","weight":0.4}]}
```

把它送给 `node studio/cli.mjs ai work.json do - --brief` 试算，确认后加 `--out edited.json` 另存。`id` 用 `ai work.json find` 返回的蒙皮 ID，`revision` 用当前工程的修订号。

- 省略 `vertex` 会给**每个顶点**设置目标骨的归一化份额。每个点分别保持其余未锁定骨的相对比例。想保留局部渐变时请明确指定单个 `vertex` 或使用笔刷。
- 一处目标权重被锁、剩余份额不够或某点缺少分摊骨，整批拒绝。看 `at` 和错误中的顶点号。若某点只剩 `arm`，要降到 60%，可以先给该点的 `base` 分配 40%。
- [Spine JSON 的网格规范](https://esotericsoftware.com/spine-json-format#Skins)要求加权网格逐点列出影响骨、绑定坐标与权重。统一绑定到非槽位骨也需要这种布局。导出按同一顺序变换各动作的 Deform 偏移，回导后继续用相同指令改整片。

## 可复现的试算与回导

用 PowerShell 7.4 或更新版本，从仓库根目录开始。输出目录须尚不存在。穿戴金色护腕只放进试算，另存时保留工程原有的穿戴状态。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/weight-demo/take1 | Out-Null
Push-Location .out/next/weight-demo/take1
$cli = '../../../../studio/cli.mjs'
@'
import {writeFileSync} from 'node:fs';
import {meshFixture} from '../../../../studio/test_interop_mesh_fixture.mjs';
const {model,data,options}=meshFixture();
for(const [key,v] of Object.entries({art:model,'band.spine':data,settings:{...options,animation:'swing'}}))
  writeFileSync(key+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
node $cli asset import art.json band.spine.json work.json settings.json
$hit = '{"kind":"skins","q":"gold"}' | node $cli ai work.json find - | ConvertFrom-Json
if ($hit.total -ne 1) { throw '请先确认目标蒙皮' }
$paint = [ordered]@{op='skin.weight';id=$hit.items[0].id;bone='arm';weight=0.4}
$wear = [ordered]@{op='outfit.use';ids=@('SpineOutfit.special')}
$look = [ordered]@{ops=@($wear);times=@(0,0.25,0.4,0.7)}
$trial = [ordered]@{revision=$hit.revision;ops=@($paint,$wear);times=$look.times}
$edit = [ordered]@{revision=$hit.revision;ops=@($paint)}
$look | ConvertTo-Json -Depth 5 -Compress | node $cli ai work.json do - --brief --sheet old.png
$trial | ConvertTo-Json -Depth 5 -Compress | node $cli ai work.json do - --brief --sheet proposed.png
$edit | ConvertTo-Json -Depth 5 -Compress | node $cli ai work.json do - --brief --out edited.json
node $cli asset plan-export edited.json spine
node $cli undo edited.json
node $cli asset export edited.json spine undo.spine.json
node $cli redo edited.json
node $cli asset export edited.json spine edited.spine.json
node $cli asset edited.spine.json clips ripple
node $cli asset import art.json edited.spine.json copy.json settings.json
$look | ConvertTo-Json -Depth 5 -Compress | node $cli ai copy.json do - --brief --sheet copy.png
```

对照 `old.png` 和 `proposed.png` 的下排，0.4 秒的金色护腕应随前臂倾斜。上排蓝色护腕在两张图的同一时刻应保持相同姿态。`plan-export` 应有 1 槽、2 套皮肤、2 个网格、3 个动作及 2 条恢复的曲线。`ripple` 应有 6 个变形键。撤销后导出金色附件的 `vertices` 恢复为 8 项，重做后为 36 项。回导报告应有 4 条变形轨。

## 再改一次并核对四帧

本例回导到同一张原画，映射和蒙皮 ID 不变，`copy.json` 修订号仍为 1。下面的 `$trial` 和 `$edit` 共用 `$paint` 中的权重。

```powershell
$paint.weight = 0.6
$trial | ConvertTo-Json -Depth 5 -Compress | node $cli ai copy.json do - --brief --sheet revised.png
$edit | ConvertTo-Json -Depth 5 -Compress | node $cli ai copy.json do - --brief --out revised.json
node $cli asset export revised.json spine revised.spine.json
node $cli asset import art.json revised.spine.json again.json settings.json
$look | ConvertTo-Json -Depth 5 -Compress | node $cli ai again.json do - --brief --sheet again.png
if ((Get-FileHash proposed.png).Hash -ne (Get-FileHash copy.png).Hash) { throw '40% 校样不同' }
if ((Get-FileHash revised.png).Hash -ne (Get-FileHash again.png).Hash) { throw '60% 校样不同' }
Pop-Location
```

实测两个比例的试算和回导校样分别逐字节相同。额外把 `arm` 提到 100% 后只留下每点一根影响骨。锁住 2 号顶点再改整片时，错误定位到 `ops[1]` 和顶点 2，未创建输出文件。

| 实测范围 | CLI 次数 | 输入 token | 输出 token |
|---|---:|---:|---:|
| 已知 ID，只另存一次 40% | 1 | 64 | 21 |
| 从导入到 40% 回读，含撤销与重做 | 13 | 418 | 807 |
| 回读后调到 60%，含两次校样 | 5 | 252 | 312 |

使用 `o200k_base`，逐条统计展开为 `node ../../../../studio/cli.mjs` 的命令、紧凑 JSON 标准输入及去掉首尾空白的回执。首行包含在第二行内。未计样例生成脚本、图片、工程、研发阅读和测试消耗。此处只有一次刻意安排的权重返修，无人工逐点修补。

本例只验证骨架 JSON 与预先映射好的 SVG。外部图集仍由使用者准备，导出保留这条提示。可选的本地 Spine 4.2.22 与 4.2.121 读取器用同一护腕核过两个皮肤、三个动作、两种绑定角和重复改权重。累计 69,984 个顶点位置，最大单坐标差低于 0.000004 画布单位。样例生成、编辑、导出与常规测试都无需安装这两个读取器。
