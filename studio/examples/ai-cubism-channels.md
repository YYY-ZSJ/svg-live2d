# 把转头与耳坠摆动交接到空白工程

用 `asset` 把原生动作、显示分组和物理通道一起打包。先在空白工程中查参数绑定，再单独调整转头的峰值，确认重开后耳坠仍随头部转动。下例只使用仓库自建数据。

## 哪些内容会保留

耳坠样例的 `Head` 组包含三个原生参数。只有转头参数带动作键。

| 显示 ID | Studio 稳定通道 | 作用 |
| --- | --- | --- |
| `ParamAngleX` | `yaw` | 外部范围 −30 至 30 映射到 −1 至 1，驱动摆链 |
| `ParamAngleY` | `pitch` | 没有动作键，保留默认值 0.15、循环选项和时间精度 |
| `ParamEarring` | `swing` | 仅接收耳坠摆链的输出，量程 −80 至 80 |

原先的迁移包只为带动作规则的别名保存了外部量程。空白工程只能建出 `ParamAngleX`，物理文件里的 `yaw` 找不到对应通道。现在 Studio 在包内 `parameters.json` 按需记录 `studio` 字段，保存通道、原生量程与有依据的换算关系。[显示信息](https://docs.live2d.com/en/cubism-sdk-manual/cdi3json/)与 [physics3 参数引用](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/physics3.json.md)仍使用各自的标准结构。独立 cdi3、motion3、physics3 均与修复前逐项相同。

## 先预演，读回参数和摆链

从仓库根目录打开 PowerShell。使用尚未创建的工作目录。

```powershell
New-Item -ItemType Directory .out/next/spine26/earring-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/earring-demo
$cli = '../../../../studio/cli.mjs'
@'
import {earring,base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {writeFileSync} from 'node:fs';
for(const [name,session] of Object.entries({scene:earring(),blank:base()}))
  writeFileSync(name+'.json',JSON.stringify(session.model),{flag:'wx'});
'@ | node --input-type=module
node $cli asset plan-export scene.json zip issues
node $cli asset export scene.json zip first.zip
node $cli asset plan blank.json first.zip params
node $cli asset import blank.json first.zip replay.json
node $cli ai replay.json find '{"kind":"pendulums"}'
```

导出预演会提示单独的 cdi3 只保存显示信息，以及 physics3 对预热、循环初态等存在限制。导入预演里应能找到上表的三条对应关系和一条转头曲线映射。导入后查询得到 `Ring`，求解类型为 `planar`。没有实际参数范围的旧包依然可以导入已有匹配通道的模板，空白工程会明确报告缺项。

## 修改原生控制键后再交接

```powershell
node $cli ai replay.json find '{"kind":"tracks","clip":"turn","q":"yaw","at":1}'
$edit = '{"keys":{"clip":"turn","snap":0,"params":{"yaw":[[1,0.35,"linear"]]}}}'
node $cli ai replay.json do $edit --brief
node $cli ai replay.json do $edit --brief --out edit.json
node $cli asset export edit.json zip second.zip
node $cli asset import blank.json second.zip reopen.json
node $cli ai reopen.json find '{"kind":"tracks","clip":"turn","q":"yaw","at":1}'
Pop-Location
```

片段 `turn` 的 1 秒键从 1 变成 0.35，仍为线性出段。`snap:0` 要求该时刻已有键。两个包重开后都有三名组员和一条 `yaw → Ring → swing` 摆链。样例把片段放到 2 秒主轴，每秒检查 240 次，含两端共 481 刻。修改前后，耳坠参数绝对峰值分别为 18.628116 和 5.893410。每次导回的三个参数都与对应源稿逐点一致。

## 换角色时先确认输入方向

- 已有模板若给 `yaw` 改过名，会顺着原通道连接。空白模板按稳定通道建参数。目标已有参数不会因为迁移而改变量程。
- 需要改绑时可附 `map`，例如给有 `look` 和 `charm` 的目标模板传入下方选项。动作和摆链共同采用新方向。目标 `look` 的量程为 −1 至 1，`charm` 为 −40 至 40。

```json
{"map":{"ParamAngleX":{"target":"look","source":[-30,30],"invert":true},"ParamEarring":{"target":"charm","source":[-80,80],"invert":true}}}
```

- 跳过某个外部 ID 也会断开它的物理引用。若一个稳定通道被分到两个不同的目标，请在 `map` 中再指定该通道的物理目标，例如 `"yaw":"look"`。缺失输入时整条摆链会被跳过并给出原因。
- 上述数值只对比 Studio 原生求解。新包优先读取[原生摆链](ai-cubism-physics.md)。独立 physics3 按小角度频率和衰减近似，需要复核大角度、预热和风力。未验证外部编辑器和专有工程。这个包迁移可读数据，原画、变形器和完整主轴仍应保存为原生工程。

在 `studio` 目录执行 `node --test --test-concurrency=1 test_cubism_channel_zip.mjs test_cubism_assets.mjs test_cubism_physics.mjs`。11 条交接命令实测输入 989 字节、261 个 Token，输出 2,492 字节、759 个 Token。详见[原始对照](../roadmap-evidence/asset-cubism-channels.json)和[原生摆链启用后的复测](../roadmap-evidence/asset-cubism-pendulums.json)。

## 改名后先检查真实通道

角色里若把左右和俯仰的 ID 互换，模板还可能把 `yaw` 用作别的参数名。此时看名字会接错轨道。Studio 迁移包会让原生轨与显示信息使用同一稳定通道。导入后手补的轨道若只对应一个已知的外部显示 ID，也会按它的增益与方向反算。独立导出的 motion3 仍沿用当前 ID 或显式导出选项。

下面从仓库根目录创建自建样例，在目标模板上核对 0.5 秒的两枚键。

```powershell
New-Item -ItemType Directory .out/next/spine26/native-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/native-demo
$cli = '../../../../studio/cli.mjs'
@'
import {base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {writeFileSync} from 'node:fs';
const source=base({yaw:1,pitch:1}),template=base({yaw:1,pitch:1,other:1});
const keys=v=>[[0,0,'linear'],[.5,v,'linear'],[1,0]];
source.dispatch({op:'motion-clip',id:'wave',duration:1,tracks:{yaw:keys(.9),pitch:keys(-.8)}});
source.dispatch({op:'param.rename',map:{yaw:'pitch',pitch:'yaw'}});
template.dispatch({op:'param.rename',map:{yaw:'turn',pitch:'nod',other:'yaw'}});
for(const [name,s] of Object.entries({source,template}))
  writeFileSync(name+'.json',JSON.stringify(s.model),{flag:'wx'});
'@ | node --input-type=module
node $cli asset plan-export source.json zip params
node $cli asset export source.json zip pair.zip
node $cli asset plan template.json pair.zip params
node $cli asset import template.json pair.zip replay.json
node $cli ai replay.json find '{"kind":"tracks","clip":"wave","at":0.5}'
Pop-Location
```

预演中的显示信息和片段都应给出 `yaw → turn`、`pitch → nod`。重开后 `turn` 为 0.9，`nod` 为 −0.8，目标现名为 `yaw` 的第三个参数没有收到动作。导入显示信息会沿用来源标签，撤销时一并恢复。

若目标缺少原通道，还把同名 ID 用于另一个通道，预演会指明冲突。确实想改绑时，给 `asset plan` 和 `asset import` 追加同一份 `map`，例如 `{"map":{"yaw":"turn","pitch":"nod"}}`。两个外部参数都指向同一条普通轨会产生冲突提示。若多个显示 ID 共用同一通道，给原生新增轨改用外部名时请明确指定映射。

同一枚键在循环参数上可能沿较短方向运动。测试中，俯仰键从 0.8 变为 −0.7，改绑到没有开启循环的模板后，键间峰差约 1.062。导入时保留目标模板设置，`asset plan 模板.json 角色.zip issues` 会指出循环插值或时间精度差异。建议对照相邻时刻再决定是否换目标。

若目标使用单精度时钟，两枚原本不同的键也可能落在同刻。例如 0.25 秒和 0.2500000001 秒在 `float32` 中相等。`issues` 会给出文件、目标参数和两枚键的原时间。普通导入跳过这条轨，保留其余轨和事件。要避免写出不完整的交接文件，请先用 `asset plan 模板.json 角色.zip '{"requireClean":true}' issues`，将受影响的轨道改绑到双精度参数后再导入。

在 `studio` 执行 `node --test test_cubism_native_zip.mjs`。五条交接命令共输入 389 字节、92 个 Token，输出 1,523 字节、473 个 Token。见[原生改名和俯仰补键的实测](../roadmap-evidence/asset-cubism-native.json)。
