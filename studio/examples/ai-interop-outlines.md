# 升眉动作交接前，查清哪条路径会少动

在 `studio` 目录中，已知原生工程和动作名时只需先试算一次。下例把 `actor.json` 的 `lift` 片段导出目标设为 motion3，按绘片 `ink` 过滤提示。

```powershell
'{"id":"lift","requireClean":true}' | node cli.mjs asset plan-export actor.json motion3 --stdin issues ink
```

`issues` 是全部提示数，`matched` 只统计命中关键词的提示。`ready:false` 时去掉最后的 `ink` 可以看其他原因。正式导出也要传 `requireClean:true`，有提示时不会创建文件。

原创样例里的 `rise` 同时使根骨转动 10°，把 `ink` 第一段三次曲线的首个手柄从 y=11 移到 y=3。Spine 4.2 保留骨角，motion3 保留参数曲线。两者都无法从这些数据还原原生 SVG 控制点绑定。若收件人需要继续编辑该轮廓，请随附原生工程。单独的加权 Spine PathAttachment 与 Deform 仍按原方式往返。

## 从仓库根目录复跑

PowerShell 7.4 以上。示例会新建测试目录，重复运行请更换目录名。示例使用本仓库代码生成工程，无需外部模型或 SDK。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/check-outline | Out-Null
Push-Location .out/next/spine26/check-outline
$cli = '../../../../studio/cli.mjs'
@'
import {eyebrow,linked} from '../../../../studio/test_interop_outline_fixture.mjs';
import {writeFileSync} from 'node:fs';
for(const [id,s] of [['ink',eyebrow()],['linked',linked()]])
  writeFileSync(id+'.json',JSON.stringify(s.model),{flag:'wx'});
'@ | node --input-type=module

'{"requireClean":true}' | node $cli asset plan-export ink.json spine --stdin issues ink
'{"id":"lift","requireClean":true}' | node $cli asset plan-export ink.json motion3 --stdin issues rise
'{"id":"away","requireClean":true}' | node $cli asset export ink.json motion3 look.motion3.json --stdin
'{"bake":{"channels":["look"],"fps":10},"requireClean":true}' | node $cli asset plan-export linked.json motion3 --stdin issues ink

# 第五条应拒写。第六条单独验证允许有损时仍能取出两条骨动作。
$PSNativeCommandUseErrorActionPreference = $false
'{"requireClean":true}' | node $cli asset export ink.json spine protected.spine.json --stdin
$code = $LASTEXITCODE
$PSNativeCommandUseErrorActionPreference = $true
if ($code -eq 0 -or (Test-Path protected.spine.json)) { throw '严格模式未拒写' }
node $cli asset export ink.json spine partial.spine.json
Pop-Location
```

前三条先定位升眉问题，再只交接不影响轮廓的 `away` 视线片段。第四条预演更隐蔽的情形，`look` 经过 `aim`、`dial` 和控制骨滑块，取出原有 `mixed` 片段的 `rise`。临时烘焙片段恰好也叫 `mixed`。报告仍可通过 `ink` 或 `look` 找到联动。最后两条分别验证严格拒写和自愿接受损失后另存。原稿始终不变。

## 取舍和复核

- Spine 整模、cdi3、绑定快照与迁移 ZIP 按绘片和轮廓轴报告。ZIP 在 `display` 列一次，内部片段与预设不重复报告。
- 单个 motion3、exp3、pose3、physics3 按所选通道筛查参数联动、滑块及摆链。报告描述丢失的绑定关系。具体姿势可能不发生位移，例如所选动作一直停在中立位。多条来源汇入同一轴时优先列直接命中，否则举出一条关联来源。
- 在 `studio` 中执行 `node test_interop_outline.mjs`。另有可信本机 4.2 读取器时可选执行 `node interop-reader-outlines.mjs 本地路径/spine-core.js`。读取器交叉核对世界矩阵，手柄差值由原生姿态与未变形 SVG 原始坐标比较。未做像素等价承诺。
- 六次 CLI 实测共输入 688 字节、168 tokens，输出 1349 字节、402 tokens。前三次分别为 349 字节、86 tokens 与 549 字节、166 tokens。逐条命令、计量方式及复核数字见 [资产迁移证据](../roadmap-evidence/asset-outline.json)。
