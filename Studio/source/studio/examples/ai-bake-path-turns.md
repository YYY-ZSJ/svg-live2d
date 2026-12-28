# 将加权路径的突然转向写回动作

若角色本来沿路径转身，先用 `asset plan-export` 检查原始姿态，再决定是否接受相邻时间刻的偏移。原生求解和原有直轨不变。全程只使用仓库内的合成导向与三个跟随骨。

## 先确认急转是否存在于原稿

这个样例的镜像加权导向没有塌陷。上段骨 `a` 原本朝向 −7°。在 0.79566637 秒附近，路径相邻两点的连线从 173.0000044° 变到 172.9999970°。相对角越过半圈，最短转向从接近 −180° 切换到接近 +180°。路径只混入约 65.49% 的旋转量，最终骨轴从 −124.8805° 变为 +110.8805°。连线长约 28.56，曲线总长约 108.09，位置和弧长在这两刻连续。

直接用本机 4.2.22、4.2.121 读取原始路径，二者都在这两个相邻单精度刻之间转向。`c` 骨在 0.74500249 秒附近也发生一次。若想让它平滑转弯，应调整原片段的朝向或旋转混合。有关路径间距、骨方向及旋转混合，参见 [Spine 路径约束说明](https://esotericsoftware.com/spine-path-constraints)。

## 从工程副本预演

在仓库根目录打开 PowerShell，目录名使用未创建过的名字。

```powershell
New-Item -ItemType Directory .out/next/spine26/rail-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/rail-demo
$cli = '../../../../studio/cli.mjs'
@'
import {belt} from '../../../../studio/test_interop_arm_fixture.mjs';
import {blankProject} from '../../../../studio/project-settings.mjs';
import {writeFileSync} from 'node:fs';
const scene=belt(true),art=blankProject('rail',320,216);
const bake={animation:'take',bake:{bones:['a','b','c'],snapSteps:true}};
const map={animation:'take',origin:[160,108]};
for(const [name,v] of Object.entries({scene,art,map,bake}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
'{"animation":"take","bake":{"bones":["a","b","c"]}}' | node $cli asset plan-export scene.json spine --stdin issues
```

默认会报告 0.7953125 秒的骨轴偏差 43.216，并拒绝交接。若决定保留原稿的急转，在 `bake.json` 里按样例明确写入 `snapSteps:true`。这只允许将可定位的跳变放到相邻的单精度刻。

```powershell
node $cli asset plan-export scene.json spine bake.json clips take
node $cli asset plan-export scene.json spine bake.json issues
node $cli asset export scene.json spine take.spine.json bake.json
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
Pop-Location
```

`issues` 会同时给出原时钟和对齐后的误差，列出前三处急转和总数。本例输出如下。

| 骨 | 原生秒数 | 写出秒数 |
| --- | ---: | ---: |
| c | 0.7450024892874395 | 0.7450025081634521 |
| a | 0.7956663724921098 | 0.7956663966178894 |

最大偏移约 24.13 纳秒。原时钟的世界骨轴峰差为 63.9892，位于跳变和输出刻之间。对齐后峰差为 0.006117 个画布单位。保留旧片段和两根引导骨的 6 个直轨键，另外三根骨共写入 1,504 个键。重开后更改 `Spine.a.angle` 的一个非跳变键，再交接、撤销或重做，原片段和急转两侧仍保持原样。

五条资产命令合计输入 412 字节、输出 2,209 字节，对应 `o200k_base` 的 92、780 个词元。另计配方 68 字节、22 个词元和映射 39 字节、11 个词元。生成工程、未对齐时的诊断与独立核验另计。

## 何时会拒写

- 设置顶层 `requireClean:true` 会拒收本例，因为两次切换都发生时移。另一事件落在跳变共用的单精度间隔内，或者两次动作变成同刻，也会拒写。已在同刻发生且仍能同时表达的事件可保留。
- 工具只对明确选中的路径受控骨查找突变。大幅运动先与左右速度比较，再检查相邻双精度时刻是否真的不连续。有限采样未能分离的急转、过密变化、额外探测超过 4,096 次或实际回放偏差超限都会拒写。相邻作者关键点被时钟合并时，继续按原时刻检查窄峰。
- 在 `studio` 运行 `node --test test_interop_path_steps.mjs`。独立验证可用 `node interop-reader-path-bake.mjs <可信本地读取器目录>/dist/iife/spine-core.js`。两版各核对 1,351 刻、24,318 份矩阵，包含原始导向、合成后和重开再导出三条路径。合成后与重开后的峰差均为 0.006120。仅核对数值，未核验第三方编辑器或渲染设备。详见[脱敏实测数据](../roadmap-evidence/asset-spine-path-cuts.json)和[骨轨与护腕交接](ai-bake-bones.md)。
