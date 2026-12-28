# 袖口返修 · 选到正在起作用的修形键

要改的是某个姿态中的局部形状。先看图，按画布位置查材料，再决定修改已有键还是临时叠一层。在命令行用 `ai 工程 weights` 查询，`ai 工程 do` 默认试算，`--out` 另存。离线编辑页的 `studio.ai.weights`、`preview` 和 `apply` 也接受相同请求。

从仓库根目录打开 PowerShell。下面只用仓库的原创样本，素材生成步骤执行一次。重跑请换新的目录。只处理 JSON 需 Node，生成对照图使用 Studio 现有的 Python 和 Chromium。

```powershell
New-Item -ItemType Directory -Path .out/next/retouch-lab/demo -ErrorAction Stop | Out-Null
Push-Location .out/next/retouch-lab/demo
$cli = '../../../../studio/cli.mjs'
@'
import {importedMesh} from '../../../../studio/test_interop_mesh_fixture.mjs';
import {elbowLesson} from '../../../../studio/example-elbow.mjs';
import {grip} from '../../../../studio/example-grip.mjs';
import {writeFileSync} from 'node:fs';
for(const [name,model] of [['band',importedMesh('swing').model],['scout',grip()],['arm',elbowLesson()]]){
  writeFileSync(name+'.json',JSON.stringify(model),{flag:'wx'});
}
'@ | node --input-type=module
```

## 让蓝色护腕在击中时向外伸一点

```powershell
'{"id":"blue","at":0.4,"pick":[120,62],"radius":32}' | node $cli ai band.json weights -
$band = '{"weights":{"deform":{"id":"blue","at":0.4,"pick":[120,62],"radius":32,"move":[3,-2],"bone":"arm","key":true}}}'
$band | node $cli ai band.json do - --brief
$band | node $cli ai band.json do - --brief --out key.json --sheet key.png
```

`deform.key` 确认主轴在 0.4 秒有修形键，`clock` 是单精度读取器实际识别的时间。画布点 `[120,62]` 落在两骨共同影响的区域。指定 `bone:"arm"` 只修改这一根骨在选区内的逐骨偏移。省略 `bone` 会修改公共偏移。原有权重、权重锁和其他衣装保持不变。

打开 `key.png` 比较中间一格护腕右边缘。这里 `move:[3,-2]` 表示向右 3、向上 2 个原画单位。前臂本身已旋转，直接把数值写到本地顶点会偏离目标。工具通过原生求值器实测两条局部方向，反算需要施加的修形，再复查该材料点是否到位。默认校样还会包含相邻键的边界。

```powershell
node $cli asset plan-export key.json spine issues
node $cli asset export key.json auto key.spine.json
node $cli asset key.spine.json events hit
```

这一步有两条已知提示。导出的 `swing` 使用当前主轴修形覆盖同名片段，图集和图像需另备。检查 `hit` 事件仍在 0.4 秒且 `int` 为 7。本机 Spine 4.2.22 和 4.2.121 两个读取器各自核对了改前、改后两轮，每轮 726 组姿态、2904 个顶点，最大坐标分量差约 0.00000193。另一套衣装保持不变。另见官方[修形键说明](https://esotericsoftware.com/spine-keys#Deform-keys)。

## 找到巡卫蓄力时真正控制袖口的滑块

想让巡卫握刀到顶时，袖口的红金条向里弯。先看 `pose.png` 第三格。试着叠加修形层，确认是否有其他控制器覆盖。

```powershell
'{"times":[0,0.8,1.6,2.6],"region":[100,80,160,140]}' | node $cli ai scout.json see - --brief --sheet pose.png
'{"weights":{"deform":{"id":"sleeve","at":1.6,"pick":[182,149],"radius":22,"move":[-5,2]}}}' | node $cli ai scout.json do - --brief --out rejected.json
```

第二条应返回失败，`rejected.json` 不会写出。腕部滑块的 `power-up` 片段会在动作层之后以满权重覆盖此前的修形。查两个姿态的实际片段时钟。

```powershell
'{"id":"sleeve","at":0.8,"pick":[182,149],"radius":22}' | node $cli ai scout.json weights -
'{"id":"sleeve","at":1.6,"pick":[182,149],"radius":22}' | node $cli ai scout.json weights -
```

看 `deform.active`。主轴 0.8 秒对应片段约 0.53846 秒，落在两个修形键之间。到主轴 1.6 秒才命中片段的第 1 秒。把 `key` 写成片段名，可以精修这个已有键。

```powershell
'{"weights":{"deform":{"id":"sleeve","at":1.6,"pick":[182,149],"radius":22,"move":[-5,2],"key":"power-up"}},"times":[0,0.8,1.6,2.6],"region":[100,80,160,140]}' | node $cli ai scout.json do - --brief --out trim.json --sheet trim.png
```

在 `trim.png` 检查金边与握刀姿势。回执的 `shared:true` 表示所有引用这个片段的地方都会受到影响。这里 0 秒未变，0.8 和 2.6 秒也能看出插值变化。默认复查整段主轴。若为长动作显式指定 `weights.from`、`to`，只限制复查区间，片段仍然共享。同一片段在多个不同局部时刻同时生效时，先换到能唯一定位的时刻。

## 只在屈肘顶点附近联动三层布料

同一画布点同时覆盖底布、金边和缝线。单动底布会让边缘错位。省略 `key`，用 `also` 将三片材料在同一时刻分别定位，合成一个可编辑的加法片段和一个正弦渐变层。

```powershell
'{"weights":{"from":0.8,"to":1.2,"deform":{"id":"sleeve","at":1,"pick":[56,48],"radius":17,"move":[3,-2],"also":["lining","trim"]}}}' | node $cli ai arm.json do - --brief --out patch.json --commands layer.json
'{"times":[0.8,0.9,1,1.2],"region":[26,20,74,74]}' | node $cli ai patch.json see - --brief --compare arm.json --sheet patch.png
Pop-Location
```

`patch.png` 两端与原稿一致，0.9 秒渐入，1 秒叠加到峰值。三片各改 13 个点。一次撤销恢复旧工程。省略 `from` 和 `to` 时，持续范围是峰值前后各 1 帧，按 `weights.fps` 计算，默认 30。可用 `clip` 命名新片段。增量层保留在 Studio 原生工程。需要复用时可生成独立片段。对于具备可导出槽位的网格，另见[把修形合入 Spine 主轴并回读校样](ai-bake-deforms.md)。

## 判定能否采用

- `pick` 使用原画画布坐标。也可以给查询得到的 `material`，让同一片材料跨时刻定位。半径和位移都以画布为准。先根据姿态识别可见部件，网格覆盖无法证明此处的图形像素一定可见。
- 仅支持可编辑网格蒙皮。默认跳过固定点、接缝站和保形细分的派生点。显式设 `keepPins:false` 可编辑被固定的点，派生点仍随原控制点插值。增量层一次最多 8 片。投影侧对镜头、隐藏、折叠、逆映射不唯一、笔迹无独立顶点或没有目标骨的有效份额时，先调整时刻、半径、目标骨或网格。
- 以 `weights.final` 核对 `moved`、最大落点 `error` 和 `unresolved`。只有指定的 `at` 秒补偿落点，其他时刻按原有插值、混合或淡变计算。最多补偿 4 轮，最终落点差超过 0.0001 个画布单位或预检仍有折叠则拒绝。预检含时段边界、关键变化、阶跃两侧和均匀采样，最多 513 个时刻。后续物理或接触修正改变落点也会被检查。
- [离线浏览器测试](../test_ai_weight_deform_browser.py)按 60 Hz 复测上面三个角色及双骨 IK 的镜像投影样本。编辑页与播放器各查 616 个时刻。两个完全侧向的时刻跳过材料逆算，剩余 614 个时刻的落点坐标分量相差小于 0.000000001。有限采样未发现未解决的折叠。

[实测记录](../roadmap-evidence/ai-weight-deform.json)包含 13 次调用和一次滑块覆盖拒写。命令与输入合计 1827 字节、593 个词元，回执 4213 字节、1514 个词元。仅三层返修请求为 133 字节、52 个词元。把 `layer.json` 中的两条原生命令作为紧凑的 `ops` 请求再调用，输入 3109 字节、1496 个词元，两份 24894 字节的工程逐字节相同。采用 o200k_base 计数，校样、输入工程和额外的对照验证另计。
