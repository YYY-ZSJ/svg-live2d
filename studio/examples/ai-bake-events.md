# 把动作层实际触发的事件带到主轴

在 Spine 的短命令里加 `"bake":{"events":true}`。这会取一次完整主轴实际触发的事件，保留同刻顺序。导出只操作临时副本，原工程中的片段、层入口、触发阈值和变速都还在。给目标动作另起名字，例如 `"animation":"take"`，可以同时保留原命名片段。

- 只交接提示点时，用 `{"animation":"take","bake":{"events":true}}`。主轴要有能保留真实片长的尾键。只有开场事件、片尾留白的工程可以同时合入原有的附件、绘序或变形轨。工具不会添加虚假的末尾事件。
- 动作层的事件可与[换图、绘序及网格形变](ai-bake-slots.md)合并。用 `asset 工程.json events` 找源事件的局部时间和第一次主轴触发时刻，预演时用 `events take` 查看最终触发顺序，`issues` 查看损失。
- `eventKeys` 是单周期总次数。`eventCoincident` 是每个触发时刻除第一条以外的条数之和。`eventLayers` 只计实际触发的层。启用的层带有事件却没有触发时，`eventSilentLayers` 和 `firstSilentLayer` 可以定位到入口、播放范围或权重门槛。

## 一段带双速回放的信号动画

在仓库根目录打开 PowerShell，使用空目录复跑。动画和原画为本仓库原创。音频路径仅用来核对事件字段，不读取或播放声音。

```powershell
New-Item -ItemType Directory .out/next/spine26/cues | Out-Null
Push-Location .out/next/spine26/cues
$cli = '../../../../studio/cli.mjs'
@'
import {cueScene} from '../../../../studio/test_interop_event_fixture.mjs';
import {pulseFixture} from '../../../../studio/test_interop_slot_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:cue}=cueScene(),{model:art,options}=pulseFixture();
for(const [name,v] of Object.entries({cue,art,map:{...options,animation:'take'}}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
```

`beat` 有五个键，其中两个同帧命中。主轴将这个片段正向循环三次，在局部叠一层反向双速和一层淡入淡出。另一层 `quiet` 的有效权重始终低于门槛。旧流程合入换图、绘序和网格修形后，主轴只剩 1 次自身命中。合入事件后可以按主轴前两条之后的 7 条查看同刻顺序。

```powershell
$take = '{"animation":"take","bake":{"events":true,"slots":true,"orders":true,"deforms":true,"tolerance":0.0002,"snapSteps":true}}'
$take | node $cli asset plan-export cue.json spine --stdin events take 7 2
$take | node $cli asset plan-export cue.json spine --stdin issues
$take | node $cli asset export cue.json spine take.spine.json --stdin
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

第一条预演应返回 0.375 秒的 7 个 `hit`。整数依次为 `3, 7, 8, 7, 8, 7, 8`，主轴在前，接着按层顺序返回各层的一对命中。1 秒的正向循环缝先退出再进入，0.5625 秒的反放缝按反向出口和入口处理。3 秒片尾只取退出键，下一周期的进入键留给播放器。Spine 动作文件记录一个周期，是否继续循环由播放方设置。导回 Studio 时保留目标工程的循环设置。

回读的 `take` 长 3 秒，含 34 个事件、33 个附件键、4 个绘序键和 65 个修形键。上面五次调用实测输入 771 字节、输出 3,115 字节，按 `o200k_base` 各为 210 和 1,050 个词元。复用的绑定文件另计 318 字节、111 个词元。要单独复查声音路径或事件定义，额外执行下面的查询。

```powershell
node $cli asset replay.json events fx/latch.wav 1
Pop-Location
```

## 交接边界

- 原生支持正逆播放、循环入口、片段权重和 `eventMinWeight`。事件只保留实际命中，来源层、播放方向和原生键 ID 不能作为独立字段写入目标轨。可在回读的主轴逐键改载荷并撤销，原片段仍能独立编辑。
- 示例指定 `snapSteps:true` 是为了允许 9 次附件换帧对齐。本例 34 个事件都能精确表示。普通小数时刻不能精确写入单精度时钟时，默认预演会阻止保存。显式允许后回执给出提前次数和最大绝对偏移。原本分离的两个事件仍禁止合并。保留的主轴直接槽位与绘序键也会检查冲突。另选 `deforms` 时，还会核对事件前后两侧的网格偏移。
- 整数、浮点和字符串按事件定义与键值回读。声音路径属于同名事件的公共定义，各键可设音量和左右平衡。重复名称却给出不同声音路径、未知载荷字段、重新编号和外部贴图会列入 `issues`。要求没有任何提示时加 `requireClean:true`。声音文件、图集和贴图需另外准备。
- 一次主轴查询触发超过 10,000 条事件，或循环载荷展开超过 96 MiB 时，预演会要求缩短主轴或精简载荷。长录制整条导入只做一次事件轨历史变更。240 键的实测文件从 5,893,461 字节降至 98,774 字节。另测 8,192 键逐次核对、重开、单键修改、撤销和重做。
- 本机原生 SDK 在两个周期逐步推进至第 6 秒，共 69 次回调，包含下一周期入口。两个离线 4.2 读取器分别核对 789 次更新时间，跳转整段、连续前进、重新导入再输出均匹配。外部编辑器界面、实际音频播放和超长跨周期跳时未在这个案例中验证。

在 `studio` 下执行 `node --test --test-concurrency=1 test_interop_event_import.mjs test_interop_asset_spine_events.mjs test_interop_event_clock.mjs`。可选的独立复核命令为 `node interop-reader-timed-events.mjs <可信的本地读取器目录>/dist/iife/spine-core.js`。Studio 自身运行不需要这个读取器。详见[本次数据](../roadmap-evidence/asset-spine-events.json)、[Spine 事件与声音定义](https://esotericsoftware.com/spine-events)和 [JSON 中的事件轨](https://esotericsoftware.com/spine-json-format)。
