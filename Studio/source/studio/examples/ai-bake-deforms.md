# 把护腕返修烘成独立动作

蓝色护腕在挥击时要向外多伸一点。先在原动作上叠加一层修形，确认后有两种交付方式。给下一个原生镜头留一段可编辑片段，或者把修正后的整条主轴写进 Spine 4.2 JSON。两条路径都保留原工程的片段和混合层。

在仓库根目录的 PowerShell 执行以下步骤。示例使用仓库原创的两套护腕和本地 SVG，不需要外部 SDK。首次准备工程时生成空白映射底稿和循环反例。重跑请更换输出目录。

```powershell
New-Item -ItemType Directory .out/next/deform-lab/demo | Out-Null
Push-Location .out/next/deform-lab/demo
$cli = '../../../../studio/cli.mjs'
@'
import {meshFixture,importedMesh} from '../../../../studio/test_interop_mesh_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model,options}=meshFixture(),cycle=importedMesh();
cycle.model.animation.duration=3;cycle.model.animation.loop=false;
cycle.session.dispatch({op:'motion-layer',id:'repeat',clip:'SpineClip.ripple',loop:true});
for(const [name,item] of Object.entries({band:importedMesh('swing').model,art:model,map:{...options,animation:'take'},loop:cycle.model})){
  writeFileSync(name+'.json',JSON.stringify(item),{flag:'wx'});
}
'@ | node --input-type=module
```

## 只留下接触点附近的修形

先按[画布局部返修](ai-weight-deform.md)找到原画和材料位置。在 0.4 秒让画布点向右移动 3、向上移动 2 个原画单位。只调整前臂骨 `arm` 对这块材料的贡献。这里省略 `key`，所以会生成一条从 0.2 秒渐入、0.65 秒退出的加法层。

```powershell
'{"weights":{"from":0.2,"to":0.65,"deform":{"id":"blue","at":0.4,"pick":[120,62],"move":[3,-2],"radius":32,"bone":"arm"}}}' | node $cli ai band.json do - --brief --out edit.json
$take = '{"ops":[{"op":"motion-bake","id":"cuff","from":0.2,"to":0.65,"deforms":["blue"]}]}'
$take | node $cli ai edit.json do - --brief
$take | node $cli ai edit.json do - --brief --out library.json
'{"kind":"clips","q":"cuff"}' | node $cli ai library.json find -
```

`cuff` 从局部时刻 0 开始，长 0.45 秒，保留公共和分骨偏移。它已经含主轴原值、覆盖、叠加、淡变和滑块的实际贡献。新片段只入库，不自动再播放。重用时可在新镜头按覆盖层使用，保留匹配的网格拓扑，避免原动作和滑块再次叠加。可在属性帧编辑器里修改单个顶点和影响骨。仅烘焙修形不会带出骨骼运动、事件或声音。

- `deforms` 接受网格 ID 或唯一原画 ID 数组，设为 `true` 可取主轴、时段内启用层和滑块指向的全部修形轨。有独立动画的链接网格可单独选，继承修形的链接应选源网格。
- `from`、`to` 按主轴秒数，默认整段。可同时给原有的 `channels`、`bones`、`springs` 和 `space`。要在保留骨骼精度的同时单独指定修形误差，使用 `deformTolerance`。修形按当前工程求值，不接受外部录制的 `frames`。
- `fps` 默认 30，范围大于 0 且不超过 240。修形还会检查每秒 480 个时刻、切换边界和左右邻点，并在相邻采样间复核三个四分点。容差默认 0.001，取材料局部坐标的二维距离，必须为正。它衡量公共偏移和每根骨的有效偏移。缩放、骨骼约束、投影、接缝和防翻可能改变屏幕误差，仍要看局部校样。
- 采样最多 65,534 个时刻，共最多 8,388,608 个坐标标量。最多补采 10 轮、额外 4,096 个时刻。关键帧展开上限为 500,000 对坐标。超限或检查不通过时拆分时段或减少目标。检测基于有限取样。

## 让 Spine 文件保留合成结果

选中能导出到槽位的网格。在 `edit.json` 中原动作叫 `swing`。给混合后的主轴另取 `take` 这个名字，避免替换原动作。第一次预演列出普通迁移的限制，第二次预演才合入修形。

```powershell
node $cli asset plan-export edit.json spine issues
$mix = '{"animation":"take","bake":{"deforms":["blue"],"tolerance":0.00015}}'
$mix | node $cli asset plan-export edit.json spine --stdin
$mix | node $cli asset export edit.json auto take.spine.json --stdin
node $cli asset take.spine.json events hit
node $cli asset import art.json take.spine.json replay.json map.json
```

`take` 保留主轴直接骨骼轨、金色换装修形和 0.4 秒的 `hit` 事件，事件参数 `int` 仍为 7。原动作和加法层的源片段另存。导出时未选择的网格沿用主轴直轨。片段层和滑块里的其他网格、参数、材质、事件和表演未合入时会列入 `issues`。保留原工程可继续编辑组合关系。资产烘焙只支持完整主轴，局部时段请用前面的 `motion-bake`。

这份文件仍需外部图集和图片。演练用 `art.json` 的现成绘片及 `map.json` 的材质对应关系重新打开。若指定网格没有可导出的槽位，预演会指出哪个网格缺失，并提示检查 `regions`、`meshBounds` 和 `meshBones`。这项检查也适用于部分网格有映射、部分缺失的工程。

```powershell
$view = '{"times":[0.28,0.4,0.48,0.57],"region":[93,28,54,67]}'
$view | node $cli ai replay.json see - --brief --compare band.json --sheet movement.png
$view | node $cli ai replay.json see - --brief --compare edit.json --sheet check.png
```

打开 `movement.png` 看右下角在 0.4 秒向外伸出的幅度。再打开 `check.png`，上排是修形后的主轴，下排是重新导入的动作。本机放大校样分别有 0、1、25、1 个像素发生变化。官方 Spine 4.2.22、4.2.121 两个本地读取器独立检查三段动作、两套换装，每版本每轮共 5,766 组姿态。画布坐标分量最大偏差从约 3.99 降至 0.000147。拆面、拆边并做非对齐保形重拓扑后，每轮共查 167,214 个点，最大偏差相同。官方读取器仅用于对照。

## 处理循环阶跃和单精度时刻

金色护腕反例重复播放三次。在主轴 2.40000000596 秒发生的变化可能无法准确写到单精度关键帧。默认严格检查原时钟，不能达到容差会拒绝。只有明确接受单精度相邻时刻的差异时，才使用 `snapSteps:true` 重新预演。

```powershell
'{"bake":{"deforms":["gold"]}}' | node $cli asset plan-export loop.json spine --stdin issues
'{"animation":"take","bake":{"deforms":["gold"],"snapSteps":true}}' | node $cli asset plan-export loop.json spine --stdin
'{"animation":"take","bake":{"deforms":["gold"],"snapSteps":true},"requireClean":true}' | node $cli asset export loop.json auto blocked.spine.json --stdin
Pop-Location
```

最后一步预期拒写。检查 `rawMaxError` 和 `rawTime`，原时钟最大局部偏差为 2.5，发生在约 1.400000006 秒。相邻单精度时刻 `restoredAt` 约 1.400000095 秒可以还原该姿态。切换锚点取样最大移动量 `maxShift` 为 0.0000000894 秒。对齐后 `maxError` 约为 0.00000447。对齐本身会提示损失。相邻时刻跨事件、挤掉同刻独立姿态、两处切换无法分开时，显式放行也会失败。

整套演练 14 次调用，命令、请求和映射合计 2,023 字节，598 个 o200k_base 词元。短回执合计 4,531 字节，1,568 个词元。单次原生片段请求 84 字节、34 个词元。逐项提交同样的 151 个键需要 27,948 字节、12,776 个词元，两个工程逐字节相同。计量方法、已知限制和复验数据见[实测记录](../roadmap-evidence/asset-spine-mixed.json)。
