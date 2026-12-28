# 让袖套换帧、徽章换装和网格变形按同一条主轴播放

只需要袖套的换帧时，用 `{"animation":"take","bake":{"slots":["sleeve"]}}`。预演会列出未合入的其他槽位和动作层。把 `slots` 改成 `true` 可以合入所有受序列、换装参数、附件键或动作层色键控制的槽位。启用的混合色轨会一起带回，详见[槽位双色与透明度示例](ai-bake-tints.md)。要连同图层前后顺序、网格修形一起交接，可以同时指定 `orders` 和 `deforms`。

- 用 `asset 工程.json sequences` 查槽位、控制参数和片段。一个参数联动多个槽时会逐槽列出。用 `asset 工程.json clips` 看已有的附件键、绘序键和修形键数量。
- 选择基础附件名，目标皮肤可以按这个名字换图。示例中的徽章在默认皮肤下用红色图，另一套皮肤下用银色图。临时隐藏的槽会写成空附件。
- 给合成动作另起一个名字。仍可编辑原工程里的每一层。导出时保留原命名片段，重名时主轴优先，回执会指出被替代的附件键。回读得到原生可编辑换装轨，可以继续加直接附件键。

如果是完全用 Studio 创建的槽位，原画已绑定同一根刚性骨骼后，直接给出每张原画的区域尺寸。例如双层信号灯可用 `{"animation":"take","regions":{"lamp":{"width":32,"height":32},"lit":{"width":32,"height":32}},"bake":{"slots":true}}`。缺少区域尺寸会在预演时定位到相应的槽位。图集坐标与区域偏移仍需匹配实际图稿。

## 用仓库夹具复跑

从仓库根目录以 PowerShell 执行。示例图形和动画均为项目原创。每次试验使用新目录，命令不会覆盖已有成片或工程。

```powershell
New-Item -ItemType Directory .out/next/spine26/pulse | Out-Null
Push-Location .out/next/spine26/pulse
$cli = '../../../../studio/cli.mjs'
@'
import {pulseFixture,pulseScene} from '../../../../studio/test_interop_slot_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:art,options}=pulseFixture();
const {model:pulse}=pulseScene(),{model:short}=pulseScene(2.5);
for(const [name,v] of Object.entries({pulse,short,art,map:{...options,animation:'take'}}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
```

`spark` 让四帧共享加权网格的袖套循环两次。`turn` 调整前后顺序，`veil` 在 0.75 到 1.25 秒间短暂接管两个槽位，包含淡入淡出、隐藏和切换。徽章自身还有一条反向播放的三帧序列。主轴在 0.375 秒有一次 `hit` 事件。先预演查看时钟能否精确对应。

```powershell
'{"animation":"take","bake":{"slots":true}}' | node $cli asset plan-export pulse.json spine --stdin
```

源工程里有些切换落在两个可表示的单精度时刻之间。默认预演会拦下这些时刻。在核对偏移和损失后，可对这个示例使用 `snapSteps:true`。以下五次调用依次定位片段、列出损失、写入、用原画回读、按片段复核键数。

```powershell
$take = '{"animation":"take","bake":{"slots":true,"orders":true,"deforms":true,"tolerance":0.0002,"snapSteps":true}}'
node $cli asset pulse.json clips loop
$take | node $cli asset plan-export pulse.json spine --stdin issues
$take | node $cli asset export pulse.json spine take.spine.json --stdin
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

这次回读的 `take` 为 3 秒，含 33 个附件键、4 个绘序键、42 个修形键和 1 个主轴事件。共 9 次换图需要向后对齐，最坏一次从 1.1875000000000002 秒移到 1.1875001192092896 秒。另在 58 个切换前后时刻联合复核修形，最大局部偏移误差约 0.00000967。五次调用合计输入 596 字节、输出 2,306 字节，按 `o200k_base` 为 155 和 774 个词元。复用的 `map.json` 另计 318 字节、111 个词元。

## 对照旧结果

短对照采用同一工程前 2.5 秒。旧选项仅合入绘序和修形。每秒采 240 次，含首尾共 601 个时刻里有 407 处袖套或徽章与原稿不同。第一次在 0.25 秒，应见 `spark04`，旧结果仍是 `spark03`。完整 3 秒的旧选项还可能把仅用于换图的密集阶跃算进修形时钟，误报尾帧冲突。

```powershell
$old = '{"animation":"take","bake":{"orders":true,"deforms":true,"tolerance":0.0002,"snapSteps":true}}'
$old | node $cli asset export short.json spine old.spine.json --stdin
node $cli asset import art.json old.spine.json old.json map.json
$view = '{"times":[0.25,0.625,0.95,1,1.375,2.25],"region":[44,44,94,60]}'
$view | node $cli ai old.json see - --brief --compare short.json --sheet only-mesh.png --report only-mesh.json
$view | node $cli ai replay.json see - --brief --compare pulse.json --sheet slots.png --report slots.json
Pop-Location
```

每个时刻的上排是原主轴，下排是回读工程。0.95 秒应当只见薄荷绿徽章，1 秒应当只见灰色袖套。旧合成在这两个时刻仍显示蓝袖和红徽章。六处旧校样分别有 66,237、0、62,703、63,378、57,839、59,472 个像素不同。新校样六处差异全部为零。

## 交接前的检查

- `slotMaxShift` 是绝对偏移的最大值，单位为秒。`slotSourceTime` 和 `slotSnappedTime` 对应最坏一次的源时刻和实际写入时刻，`slotWorst` 给出槽位。`slotEarlier` 记录提前换图次数。普通离散键取不早于变化的第一个可表示时刻。原生序列会保证在名义帧点已显示新图，以免 24 帧每秒等速率整整晚换一帧。
- 若切换会吞掉瞬时中间态、改变所选槽位与绘序或事件的先后、越过主轴末帧，预演会拒绝。合入修形时还会在每个换图或绘序时刻的前一瞬和切换当下分别重算偏移，回执记录 `switchChecks` 和 `switchMaxError`。先错开切换或延长末帧，再查看 `issues`。所有有损提示仍会触发 `requireClean:true` 的拒写。
- 参数换装支持保持、反向保持、单调连续段和单一连续淡变。折返贝塞尔、重叠的连续混合、独立通道混合、滑块或摆链驱动，请先转成槽位直接键。若同一参数还控制 IK、路径或形变，回执会保留其他部分尚未合入的提示。
- `fps` 用于骨与修形，`tolerance` 以网格局部偏移计，真实世界顶点需独立核对。分层骨轨可另加 [`"bones":true`](ai-bake-bones.md)，用 `boneTolerance` 检查世界骨轴，材质不随之展平。需要保留片段触发的事件时，增加 [`"events":true`](ai-bake-events.md)。示例主轴事件的时间、名称、整数保留，回读会重新生成原生键 ID。这里只交接骨架 JSON 与已有画稿映射，图集和贴图需单独准备。

本机用 4.2.22 和 4.2.121 两个独立读取器对照。每版分别核对任意跳转、顺序播放和重开再导出，每种各检查两套皮肤共 5,902 个时刻。实际附件、绘序与事件均无差异，每种 15,832 次可见加权网格顶点比较的世界误差峰值约 0.00001214 个画布单位。另有 1,200 组变速组合，其中 904 组共 500,347 处可表示时刻比对通过，293 组会吞掉过短的中间态，3 组会改变跨槽先后，后两类都拒绝写入。

在 `studio` 下用 `node --test --test-concurrency=1 test_interop_asset_spine_slots.mjs test_interop_slot_clock.mjs test_interop_slot_layers.mjs test_parameter_constraint_references.mjs` 复核原生路径。可用 `node test_interop_slot_layers.mjs --extended` 重跑 1,200 组变速循环、淡变与空附件切换。需要外部交叉检查时，用 `node interop-reader-slots.mjs <可信的本地读取器目录>/dist/iife/spine-core.js`。项目运行无需安装第三方 SDK。完整数据见[本次核验记录](../roadmap-evidence/asset-spine-slots.json)。附件切换和皮肤回退语义可对照 [Spine 键说明](https://esotericsoftware.com/spine-keys) 和 [Spine 皮肤说明](https://esotericsoftware.com/spine-skins)。
