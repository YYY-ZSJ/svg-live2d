# 把滑块控制的握持动作交给骨轨

先在 Studio 中调手腕、滑块窗口与叠加权重。定下表演后，用 `asset plan-export` 查看实际取样和损失，再把这次表演写成可编辑骨键。原工程保留交互控制。Spine 4.2 JSON 接收的是该时段的姿态，重开后可以单独修改某一个骨键。

## 先看多层实际姿态

示例从仓库的原创小场景开始。手腕角度选取 `phase` 中的时间，其输出参数 `drive` 再选取 `gain`。获得 `flex` 后，滑块 `hold` 倒放 `grip` 的窗口并循环折返。三只滑块的声明顺序恰好相反。反向两倍速的 `counter` 层同时转动上游手腕和下游手掌，还带正弦淡入淡出。

在仓库根目录打开 PowerShell。使用空目录，写入命令只接受新文件。

```powershell
New-Item -ItemType Directory .out/next/spine26/dial-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/dial-demo
$cli = '../../../../studio/cli.mjs'
@'
import {loopedDial,dialSpec} from '../../../../studio/test_interop_slider_fixture.mjs';
import {blankProject} from '../../../../studio/project-settings.mjs';
import {writeFileSync} from 'node:fs';
const scene=loopedDial().model,art=blankProject('copy',160,120),map={animation:'take'};
for(const [name,v] of Object.entries({scene,art,map,bake:dialSpec}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
'{"animation":"take","bake":{"bones":true,"events":true}}' | node $cli asset plan-export scene.json spine --stdin issues
```

第一条预演会在 0.1173333333333334 秒拒写。目标时钟需要将手部切换放在 0.11733333766460419 秒。若允许这个量级的时移，可沿用示例的 `bake.json`。

```json
{"animation":"take","bake":{"bones":true,"events":true,"snapSteps":true}}
```

`bones:true` 自动选出混合骨。要缩小范围可改为 `bones:["wrist","hand"]`。滑块的选时由实际控制值反查。普通主轴直轨和源片段保留原键。滑块只按值访问片段，不会触发片段里的 `click`。主轴的 `cue` 和反放层的五次 `tick` 都进入 `take`。

若要定位是哪一个局部键触发切换，在写文件前先运行这三条查询。

```powershell
node $cli ai scene.json find '{"kind":"sliders","q":"hold"}'
node $cli ai scene.json sample '{"times":[0.1173,0.1174],"sliders":["hold"],"digits":6}'
node $cli ai scene.json find '{"kind":"tracks","clip":"grip","q":"hand","at":0.28}'
```

第一条显示 `hold` 用 `flex` 驱动，窗口为 `[1,0]`。第二条的 `local` 从 0.280063 秒倒退到 0.279875 秒。第三条显示 `grip` 里手部在 0.28 秒从 −10° 阶跃到 40°。主轴正走时恰好反向跨过这一键。要改握持节奏，可改 `hold` 的输入范围。要改握姿，可改 `grip` 里的这枚角度键。

## 预演、写出、重开

```powershell
node $cli asset plan-export scene.json spine bake.json clips take
node $cli asset plan-export scene.json spine bake.json issues
node $cli asset export scene.json spine take.spine.json bake.json
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

预演返回 174 个骨键，其中混合骨键 172 个，未选择的挂件直轨 2 个。写出的回执含以下数字。

- `boneSliders` 为 3。滑块带来 `boneSliderKeys` 21 个额外或升级为切换的时间点，`boneSliderProbes` 5,003 次实际求值。
- `boneSnapped` 为 12。最大时移约 0.078 微秒，位于手部 1.1425581395348838 秒。原时钟的 `boneRawError` 为 20.52121 个画布单位，对齐后的 `boneMaxError` 为 0.005919。需要严格同步时，保留原生工程或调整控制键。加 `requireClean:true` 会在有损失时拒绝写入。
- 重开会提示 `phase` 和 `gain` 无可用动画轨。这两个片段只写原生参数，驱动出的手部姿态已进入 `take`。对应控制器及参数片段仍在 `scene.json`。用 `node $cli asset plan art.json take.spine.json map.json issues` 可单独核对回读提示。

## 只修一个骨键

将预期的 0.32 秒吸附到附近已有键。先核对 `snapped.first`，需要的实际时刻是 0.3235294117647058 秒。保留线性出段。修改另存到 `edit.json`，原工程和首次重开副本原样保留。

```powershell
node $cli ai replay.json find '{"kind":"tracks","q":"hand","at":0.34}'
$edit = '{"keys":{"snap":0.02,"params":{"Spine.hand.angle":[[0.32,18,"linear"]]}}}'
node $cli ai replay.json do $edit --brief
node $cli ai replay.json do $edit --brief --out edit.json
node $cli asset export edit.json spine edit.spine.json
node $cli asset import art.json edit.spine.json reopen.json map.json
node $cli ai reopen.json find '{"kind":"tracks","q":"hand","at":0.34}'
Pop-Location
```

手部 88 个键中的目标值从 15.762229° 改成 18°，其余键与 6 次事件经过重开逐项一致。要改整段的手感，在源稿中改 `slider.set` 的 `range` 或 `window` 后重新预演。相反，单次表演中的局部问题可以直接改交接后的骨键。

## 复查范围与边界

| 公开样例 | 每版取样时刻数 | 直轨峰差 | 混合后峰差 | 重开再交接峰差 |
| --- | ---: | ---: | ---: | ---: |
| 反向三层滑块和手部叠层 | 2,040 | 18.930994 | 0.005453 | 0.005453 |
| 滑块循环，上游手腕和手部同时叠层 | 2,121 | 19.238002 | 0.005918 | 0.005918 |
| 金羽巡卫的限角手腕与蓄力骨 | 3,639 | 62.913257 | 0.006217 | 0.006217 |

两版本机读取器 4.2.22 和 4.2.121 各核对 159,102 份矩阵。表中比较原生与各读取路径在相同单精度时刻的世界骨轴距离。除 960 Hz 网格，还查每个输出键和相邻两个时刻。金羽巡卫仅交接 `wrist`、`power`，换刃、袖口修形与材质都列在损失里。没有验证第三方编辑器或像素渲染。

滑块自身可以循环，控制参数若使用周期量程，需要先展开为普通参数键。反查保留主轴、原片段局部键、变速层与可定位的阈值。每四分之一采样间隔检查一次，仍属有限采样。超过 262,144 次反查时请拆分动作。两个独立切换无法分离、事件先后颠倒或邻近采样吞掉超过容差的峰值都会拒写。

在 `studio` 目录运行 `node --test --test-concurrency=1 test_slider.mjs test_interop_slider_bones.mjs test_interop_bone_clock.mjs`。可选独立复核命令为 `node interop-reader-slider-bones.mjs <可信本地读取器目录>/dist/iife/spine-core.js`。日常制作与交接无需安装该读取器。

[本机实测记录](../roadmap-evidence/asset-spine-bone-sliders.json)包含五条交接命令和六条局部返修命令的分项用量。离线按 o200k_base 计量，前者输入 92、输出 915 个 Token，后者输入 181、输出 506 个 Token。两个选项文件另计 26 个 Token。样例生成、额外诊断、测试和读取器不计入这两组。

## 只改握拳力度

仍用开头的 `scene.json`，在 `Pop-Location` 前执行这一组命令。新工程叫 `soft.json`。查询只读指定的滑块、叠层和两个时刻。

```powershell
$found = node $cli ai scene.json find '{"kind":"sliders","q":"hold"}' | ConvertFrom-Json
node $cli ai scene.json find '{"kind":"layers","q":"counter"}'
$probe = '{"times":[0.1173,0.1174],"sliders":["hold"],"digits":6}'
node $cli ai scene.json sample $probe
$item = $found.items[0]
$item.mix = 0.65
@{revision=$found.revision; ops=@(@{op='slider.set'; value=$item})} |
    ConvertTo-Json -Depth 8 -Compress | node $cli ai scene.json do - --out soft.json --brief
node $cli ai soft.json sample $probe
```

`hold` 的局部时间从 0.280063 秒退至 0.279875 秒，跨过原片段 0.28 秒的阶跃。返修后 `weight` 从 0.8 降到 0.65。驱动值、比例、选时和时间轴逐项相同。[实测请求统计](../roadmap-evidence/ai-slider-probe.json)从已经建好的小场景开始，内联五次 CLI 请求，按 `o200k_base` 共 225 个输入词元、341 个返回词元。上面为了复用读到的对象，修改命令改从 PowerShell 管道传入。统计不含建稿、图片、文档与外部测试。
