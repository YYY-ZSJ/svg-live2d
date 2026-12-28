# 把多层骨动作和加权网格导回可编辑的主轴

在 Studio 目录用 PowerShell 先查骨 ID，再预演需要交接的片段。给合成动作一个新名字，保留原有命名片段。

```powershell
'{"kind":"bones"}' | node cli.mjs ai scene.json find -
'{"animation":"take","bake":{"bones":["arm"]}}' | node cli.mjs asset plan-export scene.json spine --stdin clips take
```

只需一条骨轨时点名选择。若预演指出跟随骨或 IK 另一段也会受影响，把提示中的 ID 加进数组。用 `"bones":true` 可以自动选择需要合并的骨、联动约束和相关父链，沿用其他骨原本能直接表达的键。省略 `bones` 保留此前的直接写出流程。完整动作还可以带上[网格修形](ai-bake-deforms.md)、[换装与绘序](ai-bake-slots.md)、[双色](ai-bake-tints.md)和[事件](ai-bake-events.md)。

## 在空目录复跑原创双层护腕

这段 3 秒动作有正放循环、双速倒放、正弦淡入淡出、加法叠层、分轴缩放与剪切、一条 IK、两套皮肤和加权修形。原生工程保留所有动作层。生成脚本还会生成一个只合入事件与修形的直接骨轨对照。

从仓库根目录运行下列命令，使用未创建过的示例目录。

```powershell
New-Item -ItemType Directory .out/next/spine26/arm-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/arm-demo
$cli = '../../../../studio/cli.mjs'
@'
import {armScene,armFixture,armSpec,directArm,openArm} from '../../../../studio/test_interop_arm_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:scene}=armScene(),{model:art,options}=armFixture();
const {model:direct}=openArm(directArm(scene));
for(const [name,v] of Object.entries({scene,art,direct,map:{...options,animation:'take'},bake:armSpec}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
```

`bake.json` 的内容是 `{"animation":"take","bake":{"bones":["arm"],"deforms":true,"events":true,"tolerance":0.0002,"boneTolerance":0.01,"snapSteps":true}}`。`map.json` 指向示例原画的两个图层和各自的网格边界。预演时先核对 `clips take` 和 `issues`，确认列出的精度与外部图片提示可接受后再写出。要求所有提示为空时，在选项顶层增加 `"requireClean":true`，本例会拒绝写出。

```powershell
node $cli asset plan-export scene.json spine bake.json clips take
node $cli asset plan-export scene.json spine bake.json issues
node $cli asset export scene.json spine take.spine.json bake.json
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

本机两轮结果相同。预演列出 3 根骨的 415 个键，其中 `arm` 写出 409 个分轴键，`base` 和 `aim` 分别保留 3 个键。另有 135 个修形键和 3 个事件。重开的 `SpineClip.take` 有 4 条参数轨、6 条属性轨。用 `node $cli asset replay.json params Spine.arm.angle` 可以单查旋转参数和键数。改动主轴的一个旋转键后可以撤销、重做、再次导出，源片段不变。

五次调用合计输入 412 字节、输出 2,430 字节，按 `o200k_base` 计为 92 和 810 个词元。另计配方文件 131 字节、42 个词元和映射文件 188 字节、60 个词元。文件生成、单独查询和审片另算。

## 三个可对照的结果

原画里的 IK 已参与最终姿态。将结果转换为局部骨键后，只在 `take` 里把已求解的 IK 权重写成零。定义仍可编辑，原片段继续使用该约束。两种本机独立读取器 4.2.22 和 4.2.121 在每条路径上各检查两套皮肤共 2,058 帧、6,174 份世界矩阵和 8,232 个顶点。

| 读取路径 | 骨轴峰差 | 网格顶点峰差 |
| --- | ---: | ---: |
| 直接写出原骨轨 | 16.795681 | 16.357071 |
| 合成骨轨后又求解一次 IK | 13.452980 | 12.918576 |
| 合成骨轨并关闭该动作中已解算的 IK | 0.005980 | 0.005962 |
| 重开再交接 | 0.005980 | 0.005962 |

骨轴误差按画布距离计，比较骨原点、沿 X 轴和 Y 轴各走一个骨长的三个点。预演在更密的时间网格上得到 0.006703 的峰差，位于 `arm` 的 0.165625 秒。表中独立读取器使用 240 Hz、输出骨键和事件以及相邻单精度时刻。网格峰差在 1.2875 秒。未合入的两根骨矩阵分量差均低于 0.000001。

```powershell
$view = '{"times":[0.125,0.375,0.5,0.875,1.2875,1.4375,2.25,2.4],"region":[37,20,130,83]}'
$view | node $cli ai direct.json see - --brief --compare scene.json --matte both --sheet direct-bones.png --report direct-bones.json
$view | node $cli ai replay.json see - --brief --compare scene.json --matte both --sheet mixed-bones.png --report mixed-bones.json
Pop-Location
```

原生浏览器在白、暗底分别校样。每帧 420 × 268 像素，8 帧累计 900,480 个位置，预乘 RGBA 任一通道相差至少 4/255 的位置从 96,277 减到 174 个。合成后各帧差异数为 0、0、0、0、122、0、24、28，白底和暗底的 RGB 峰差均为 29/255。图像仍有栅格差异。两版第三方读取器核验文件中的实际运动、事件和网格顶点，未测试官方编辑器界面或第三方 GPU 着色器。

## 何时需要调整

- `boneTolerance` 默认 0.01，单位为世界骨轴的画布距离。`tolerance` 仅控制修形局部偏移。`fps` 默认为 30，最大 240。内部另有 480 Hz 和关键时刻保护，每段至多 65,534 次取样，同时受矩阵数量限制。有限抽检仍需结合画面判断，长片可按动作分段。
- `snapSteps:true` 允许阶跃对齐相邻单精度时刻。看 `boneRawError`、`boneMaxError` 和 `boneMaxShift` 分别判断原时钟误差、对齐后误差和最大时间偏移。相邻事件、换装或绘序的先后被改变时会拒写。同一骨在 0.3、0.3000001、0.3000002 秒间旋转 78° 后复原，合并采样会漏掉 50.346 个画布单位的峰值，预演会指出中间时刻。相同间隔下的 0.001° 峰值仍可通过，回执保留实际误差。
- 上臂在跟随约束之后再转 80°，若直接提前回填，会令 75% 跟随的挂件多转 60°。用 `bones:true` 或把挂件一同选中。多骨 IK 和多骨路径也要覆盖完整写入链。支持在新动作里停用已求解的 IK、变换跟随、路径和物理。4.2.22 忽略骨物理定义，4.2.121 能读取。示例两版均通过最终姿态核验。
- 加权镜像路径在关键帧间突然转向时，默认超差会拒写。显式允许时移可试[保留路径急转](ai-bake-path-turns.md)。物理步进与循环阶跃产生不能分离的瞬态时仍会拒写。先检查提示中的时间，拆分急转、错开切换，或留在 Studio 中继续编辑。滑块控制所选骨时可[按主轴实际选时导回](ai-bake-sliders.md)。衣装会改变所选约束、缩放穿零或同名动作覆盖时也会提示处理方法。未选中的层和外部格式无法表达的原生字段会列在 `issues`，原工程始终保留。
- 从 `studio` 目录运行 `node --test --test-concurrency=1 test_interop_asset_spine_bones.mjs test_interop_bone_clock.mjs`。可选独立复核使用 `node interop-reader-bones.mjs <可信本地读取器目录>/dist/iife/spine-core.js`。日常制作与交接无需安装读取器。详见[实测记录](../roadmap-evidence/asset-spine-bones.json)、[Spine 骨骼变换](https://esotericsoftware.com/spine-bones)和 [JSON 数据结构](https://esotericsoftware.com/spine-json-format)。
