# 对方只改了耳坠，怎样带回这一组

`Ring` 和 `Charm` 共用转头输入。`Ring` 的输出参数是 `swing`。另一组 `Charm` 有 14° 静止角、23° 限角、循环初态、独立风和重力，混合权重由 `pitch` 控制。同事把包内 `dynamics.physics3.json` 的 `Ring.Output[0].Scale` 从 48 改成 12。

旧流程没有提示，重开后耳坠仍按倍率 48 播放。现在先查询这份包，再决定哪些组使用外改。默认保留原生链，原包和原工程均不改写。

## 先查改动，再按组导回

在 PowerShell 7.4 或以上版本使用仓库根目录。以下准备步骤只用于构造[原创复现样本](../test_cubism_conflict_fixture.mjs)。使用已有包时，从 `asset changed.zip issues` 开始，换成自己的 CLI、空白或目标工程、输入包和新输出名。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/physics-review-example | Out-Null
Push-Location .out/next/spine26/physics-review-example
$cli = '../../../../studio/cli.mjs'
@'
import {base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {revisedPhysics} from '../../../../studio/test_cubism_conflict_fixture.mjs';
import {writeFileSync} from 'node:fs';
writeFileSync('art.json',JSON.stringify(base().model),{flag:'wx'});
writeFileSync('changed.zip',Buffer.from(await (await revisedPhysics()).arrayBuffer()),{flag:'wx'});
'@ | node --input-type=module
```

```powershell
node $cli asset changed.zip issues
node $cli asset plan art.json changed.zip '{"requireClean":true}' issues
node $cli asset plan art.json changed.zip '{"physics3":["Ring"]}' issues
node $cli asset import art.json changed.zip fixed.json '{"physics3":["Ring"]}'
node $cli ai fixed.json find '{"kind":"pendulums","q":"Ring"}'
node $cli asset export fixed.json zip updated.zip
node $cli asset import art.json updated.zip replay.json '{"requireClean":true}'
node $cli ai replay.json find '{"kind":"pendulums","q":"Charm"}'
Pop-Location
```

1. `issues` 应定位 `Ring · Output[0].Scale 48→12，影响 swing`。多组可用 `issues Ring` 过滤。每组列出一处局部差异和一处共用差异，附变化总数。第一条严格预演返回 `ready:false`，直接严格导入也不会写文件。
2. 选择 `{"physics3":["Ring"]}` 将该组按标准文件的**整组**设置换算为可编辑的二维摆链。原生特有的限角、混合、预热和初态仍留在交接源包。第二条预演返回 `ready:true` 且 `issues:1`，确认接受这项近似后才另存。若要全部沿用原生链，去掉该选项。未选的 `Charm` 保留完整原生调校。
3. 找到两个 ID 说明链仍存在。重新打包时仍可见标准显示文件、标准物理副本的转换提示。本例有 7 项。新的自有清单已和新副本配对，严格导回 `replay.json` 为零提示。

## 实测和适用范围

在 `studio` 下执行 `node --test test_cubism_physics_review.mjs`。测试包含真实 ZIP 解包、严格拒写、原始文件不变、保存后撤销重做、原生增益再编辑、显式反向映射以及二次交接。两个自研 Web 实例分别以 `physicsClock:'timeline'` 定位和 `live` 连续推进。实时播放用 `update`，反复 `seek` 会清空惯性。

| 2 秒转头，240 Hz，含首尾 481 个时刻 | 修改前峰值 | 选用 Ring 后峰值 | 再次打包重开最大误差 |
| --- | ---: | ---: | ---: |
| swing | 18.628116 | 4.657029 | 0 |
| charm | 1.911130 | 1.911130 | 0 |

本机两种时钟下，未选组在每个时刻的改前改后误差均为零。最大改动出现在 1.15833 秒。原生主轴与 Web 主轴逐刻一致，实时连续播放与主轴在本样本上的最大分量差小于 5×10⁻¹⁴。上述八条命令按实际展开的 `node ../../../../studio/cli.mjs` 和参数逐条拼接，计入 UTF-8 文本、排除 shell 引号与行尾。输入 674 字节、161 tokens，输出 1625 字节、495 tokens，采用 `o200k_base`。前三次核对加一次另存为 78 tokens 输入、302 tokens 输出。

- 自有 ZIP 仍用无压缩存储。只有能生成标准副本时才在 `assets.json` 保存 `PhysicsSnapshot`。独立 `physics3` 不增加私有字段。对方也可编辑解包目录里的 JSON，直接把 `assets.json` 交给同一组命令。已用目录和 ZIP 分别读取同一份外改，两个文件的绑定、动画和历史均一致。请保留清单原件作核对依据。
- 按组 ID 对应，忽略 JSON 字段顺序、独立组顺序和显示标签。[计算帧率会影响物理结果](https://docs.live2d.com/zh-CHS/cubism-editor-manual/check-the-physics/)。共用 `Meta.Fps` 或有效外力改变时，每个相关组都会提示。选择时使用加前缀前的源组 ID。
- 改名、新增、删除、重名、无改动组无法直接替换。旧包缺快照时保留已有的原生链并提示，不能按组替换。缺映射、反馈或占用其他输出时，明确选中的整笔导入会被拒绝。只有标准文件的旧工程仍走原有[物理近似路径](ai-cubism-physics.md)。
- 以上测量针对自有可读 JSON 与 Studio 运行库。标准物理按小角度响应和衰减换算，其他模型、极端角度、外力和第三方运行画面需要单独核验。
