# 将动作层里的槽位双色和透明度带回主轴

已有的 `bake.slots` 会处理选中槽位的换图及混合颜色。只想交接徽章时，预演可以短到下面两条命令。环境用 PowerShell，当前目录有创作工程和 Studio 命令行入口。

```powershell
node cli.mjs asset scene.json sequences dusk
'{"animation":"take","bake":{"slots":["badge"],"snapSteps":true}}' | node cli.mjs asset plan-export scene.json spine --stdin clips take
```

第一条按片段名查槽位 ID 和分量键数。第二条单独看目标动作中的键数。在正式交接前用 `issues` 检查没有选中的动作和量化误差。只含色键的槽位也能单独选择，工具不会给它添加空附件。没有动作层混色时，沿用原来的主轴直轨转换。

## 用原创徽章动画复跑

从仓库根目录进入一个新建的空目录。这个 3 秒信号动画复用[换装样例](ai-bake-slots.md)与[事件样例](ai-bake-events.md)，用本机生成的 SVG 和绑定数据，不下载外部素材。第二层反向双速叠加反光，另一层对暗端和透明度做淡入淡出。脚本保留原片段和源工程。

```powershell
New-Item -ItemType Directory .out/next/spine26/lantern | Out-Null
Push-Location .out/next/spine26/lantern
$cli = '../../../../studio/cli.mjs'
@'
import {lanternScene,tintOptions} from '../../../../studio/test_interop_tint_fixture.mjs';
import {pulseFixture} from '../../../../studio/test_interop_slot_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:scene}=lanternScene(),{model:art,options}=pulseFixture();
for(const [name,v] of Object.entries({scene,art,map:{...options,animation:'take'},bake:tintOptions}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
```

`bake.json` 启用槽位、绘序、修形和事件。命名为 `take` 的新主轴会保留一次完整表演。以下五次调用用于核对写入前后的内容。

```powershell
node $cli asset plan-export scene.json spine bake.json clips take
node $cli asset plan-export scene.json spine bake.json issues
node $cli asset export scene.json spine take.spine.json bake.json
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

外部文件里有 444 个色键。导回后 `tintValues` 是拆开的 1,859 个可编辑分量值，其中 `rgb2` 一个键对应亮端与暗端各三项，`alpha` 一个键对应一项。另有 33 个附件键、4 个绘序键、99 个修形键和 34 个事件。五次调用合计输入 412 字节、输出 3,106 字节，按 `o200k_base` 计为 92 和 1,054 个词元。另计 `bake.json` 的 121 字节、38 个词元和 `map.json` 的 318 字节、111 个词元。

## 对照透明度和色值

```powershell
'{"times":[0.25,0.375,0.5625,0.875,1.125,1.375,2.25,2.415],"region":[44,44,94,60]}' | node $cli ai replay.json see - --brief --compare scene.json --matte both --sheet colors.png --report colors.json
```

0.5625 秒的徽章在源稿中全透明。只带直接色轨时，导回的透明度通道仍有 0.9294。合入后回到 0。两种导法都保留了换图、绘序、修形和事件。用同样的八个时刻，按每帧 420 × 268 像素校样，直接色轨每帧有 5,766 到 66,267 个像素达到 4/255 的预乘通道差异阈值。合入后八帧都为 0，透明度的增减也都没有达到这一阈值。对比拼图可见区域的实际 RGB 通道，白底最大差 1/255，暗底最大差 2/255。

如需复现直接色轨对照，在生成目录里另存只停用两个着色层的结果。

```powershell
@'
import {lanternScene,tintOptions} from '../../../../studio/test_interop_tint_fixture.mjs';
import {openPulse} from '../../../../studio/test_interop_slot_fixture.mjs';
import {exportMixedSpine} from '../../../../studio/interop-asset-spine-bake.mjs';
import {writeFileSync} from 'node:fs';
const {model}=lanternScene();
model.animation.layers=model.animation.layers.filter(l=>!['dusk-in','reflection'].includes(l.id));
const {data}=exportMixedSpine(model,tintOptions);
writeFileSync('direct.json',JSON.stringify(openPulse(data).model),{flag:'wx'});
'@ | node --input-type=module
'{"times":[0.25,0.375,0.5625,0.875,1.125,1.375,2.25,2.415],"region":[44,44,94,60]}' | node $cli ai direct.json see - --brief --compare scene.json --matte both --sheet direct-color.png --report direct-color.json
Pop-Location
```

## 精度与交接范围

- `tintMaxError` 是亮暗两端各通道的抽检峰差，`alphaMaxError` 是透明度抽检峰差。采用 sRGB 端点，在黑色和白色之间线性映射，`rgb` 或 `rgb2` 按每分量 8 位写出。动画透明度走独立浮点键。颜色检查上限为 1/255，动画透明度为 1/1024。静态初始透明度与初始颜色共同使用 8 位。抽检包括主轴每秒 480 次、关键点、拟合段内与同批切换前后。
- 无法精确表示的颜色阶跃须显式允许 `snapSteps:true`。回执的 `tintSnapped`、`tintMaxShift`、`tintRawError` 分别给出对齐次数、最大时差与原时钟抽检偏差。偏移最大的槽位和时刻可查 `tintWorst`、`tintSourceTime`、`tintSnappedTime`。切换与其他事件、附件或修形之间有短暂独立状态而单精度不能分离时，预演拒写。可在源稿中将相应键对齐或拉开，或只选其他槽位。滑块驱动需要先转为直接键或动作层。
- `requireClean:true` 会阻止带损失提示的输出。原生材质效果、外部图集和事件声音的提示仍保留。当前只合并槽位着色，图层混合方式、时间安排和再次调整都在源工程中。导入后可编辑颜色单键并撤销，改写同名片段时会有提示。
- 本地独立读取器 4.2.22 和 4.2.121 分别在两套皮肤上测试顺播、跳转及重开再输出。每种读法核对 5,444 个槽位状态，包含 440 个隐藏和 6 个仍可取值的全透明状态。保留主轴直轨且停用两个着色层作对照时有 5,298 个超限。混合色导回后全部通过，亮端、暗端、透明度峰差分别约为 0.002184、0.002471、0.000476。外部验证读取实际通道和事件，未测试官方编辑器界面或不同平台的 GPU 着色器。

在 `studio` 目录执行 `node --test --test-concurrency=1 test_interop_asset_spine_tints.mjs test_interop_tint_clock.mjs`。执行 `node test_interop_tint_clock.mjs --extended` 复核 320 组正反变速样例，284 组共 148,767 个时刻在误差内，36 组包含不能分离的循环瞬态并拒写。可选离线交叉复核使用 `node interop-reader-tints.mjs <可信本地读取器目录>/dist/iife/spine-core.js`，工具本身不需要安装该读取器。详见[实测记录](../roadmap-evidence/asset-spine-tints.json)、[Spine 槽位颜色、暗色和独立透明度](https://esotericsoftware.com/spine-slots)和 [JSON 约定](https://esotericsoftware.com/spine-json-format)。
