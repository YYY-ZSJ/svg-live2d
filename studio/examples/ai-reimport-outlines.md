# 玉饰换稿后，控制柄还能抬起同样的距离吗

`reimport` 用于同一角色的 SVG 修订。原有参数、动作、手修键和历史随工程保留。跨角色复制绑定和动作请用 `transfer`。网格的 `keepSpace` 处理蒙皮坐标，路径锚点与控制柄用下文的 `refs`。

[原稿](ai-leaf.svg)给上边缘的控制柄绑一个 `rise` 参数。画家给出两份独立修订稿。

| 新稿 | 操作 | 画布坐标复核 |
| --- | --- | --- |
| [改名并换起点](ai-leaf-shift.svg) | 绘片 `leaf` 改名为 `jade`，路径坐标翻倍，父组缩半，闭合起点换到另一端。传 `map:"jade=leaf"`，先试算，再另存。 | `rise=0.5` 时，原来的第 1 段 `c1` 和新第 2 段 `c1` 均在 `(52,23)`。回执 `matched`，改 1 个地址，`space:true` 表示已换算键位移。 |
| [增段并改画](ai-leaf-redraw.svg) | 从旧工程另起分支，首次试存会拒写。查新稿局部点，指定 `refs:{"leaf":[[1,"c1",2,"c1"]]}`，另存后再查半位。 | 新稿第 2 段 `c1` 静止在 `(55,23)`，半位在 `(55,19)`，仍上提 4。回执 `manual`。 |

## 从仓库根目录复跑

使用 PowerShell 7.4 或更新版本，首次运行需确保输出目录尚不存在。若已有绑好的原稿，可从第一次 `find` 开始。第六条 CLI 命令专门检查失败时没有写出文件。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/spine26/leaf-demo | Out-Null
Push-Location .out/next/spine26/leaf-demo
$cli = '../../../../studio/cli.mjs'
$file = '../../../../studio/examples/ai-leaf'
$point = '{"ids":["leaf"],"points":{"pose":{"rise":0.5},"region":[47,17,14,15],"space":"svg"}}'
$revise = '{"reimport":{"from":"../../../../studio/examples/ai-leaf-shift.svg","map":"jade=leaf"}}'

'{"paint":[{"id":"leaf","points":{"region":[51,26,2,2],"kind":"handle","counts":[1],"by":[0,-8],"key":{"parameter":"rise","at":1,"create":true}}}]}' | node $cli ai "$file.svg" do - --brief --out rig.json
$point | node $cli ai rig.json find -
$revise | node $cli ai rig.json do - --brief
$revise | node $cli ai rig.json do - --brief --out shift.json
$point | node $cli ai shift.json find -

# 独立验证局部改画，首次应拒写。
$PSNativeCommandUseErrorActionPreference = $false
'{"reimport":{"from":"../../../../studio/examples/ai-leaf-redraw.svg"}}' | node $cli ai rig.json do - --brief --out blocked.json
$code = $LASTEXITCODE
$PSNativeCommandUseErrorActionPreference = $true
if ($code -eq 0 -or (Test-Path blocked.json)) { throw '增段未被拦住' }
'{"ids":["leaf"],"points":{"region":[47,17,14,15],"space":"svg"}}' | node $cli ai "$file-redraw.svg" find -
'{"reimport":{"from":"../../../../studio/examples/ai-leaf-redraw.svg","refs":{"leaf":[[1,"c1",2,"c1"]]}}}' | node $cli ai rig.json do - --brief --out leaf.json
$point | node $cli ai leaf.json find -
Pop-Location
```

## 冲突怎样处理

- `map` 每行写 `新 ID = 原 ID`。先看 `reimport.issues` 的原绘片 ID、参数和 `refs`。每个冲突先列出最多四个旧地址，其余在 `extraRefs`，每项为 `[原绘片 ID,段号,角色]`。有 `next` 时带上 `reimport.cursor` 续查。
- 用 `find` 的 `points` 局部查看新稿。行格式为 `[点号,段号,角色,x,y]`。对应表选第二列段号，从 0 起，`M` 占第 0 段。角色为锚点 `end`、三次控制柄 `c1/c2` 或二次控制柄 `q`。`Z` 无独立可写地址。坐标使用 SVG 画布单位，此处只检查轮廓参数和静态父组变换。
- 在 `reimport.refs` 下按**原绘片 ID** 列出全部已绑定点，逐行写 `[旧段号,旧角色,新段号,新角色]`。多套形态共用同一地址只写一次。缺行、重复目标、锚点与控制柄互换会拒写。换稿面板的轮廓对应框也能填这份对象。
- 选择 `skip:["leaf"]` 保留原绘片。若父组变换也要保留，改为跳过对应的父组，例如 `skip:["stem"]`。拓扑相同且确认要沿用旧段号和**旧局部位移**时才能用 `accept:["leaf"]`。若 `requiresRefs:true`，需解决对应或变换问题，或保留旧绘片。原画和绑定一同撤销、重做。

## 自动处理的范围

按[SVG 2 路径规范](https://www.w3.org/TR/SVG2/paths.html)展开隐式控制柄，按静止画布上的整条边、端点与控制柄核对。单条闭合折线、二次及三次曲线可在同段数且对应唯一时换起点或反向。反向时互换三次控制柄，计入实际的闭边。父组坐标变换时，键位移按新旧线性变换换算，平移只作用于静止原画。保留锁和手修键。

重复图案、零长闭缝两端各自绑定、开放路径或多子路径换序、改段数、弧线反向均可能需要明确对应。变换退化或 CSS 影响坐标而无法核验时，先整理原稿再换。试算和本例的复核对象是路径几何，颜色、描边方向、遮罩与最终像素仍须另看校样。

在 `studio` 下运行 `node test_reimport_outlines.mjs`。已有绑定的自动换稿 4 次调用共 174 个输入 token，284 个输出 token。含建绑、预期拒写、增段修正与查询共 9 次调用，输入 434、输出 663 个 token。按本机 `o200k_base` 统计 CLI 参数和紧凑 JSON 输入、实际命令回执，不含文件内容与脚本。[逐次计量和验收边界](../roadmap-evidence/reimport-outlines.json)。
