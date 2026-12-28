# 把左眼轮廓键和手修中间位镜像到另一份原画

只借上眼线的动作。源工程还有眉毛轨，目标工程保留自己的笔触、层级和默认表情。已有工程从 `$move` 开始，省略 `from` 可以在当前工程里复制到另一侧。

在仓库根目录用 PowerShell 7 运行，示例目录须为新目录。先用 `paint` 给左眼三个柄写满幅，再把第二个柄的半幅手工改出一个转折。眼线和眉毛各有一条一秒的直线参数轨。

```powershell
$cli = (Resolve-Path studio/cli.mjs).Path
$face = (Resolve-Path studio/examples/face-plan.svg).Path
New-Item -ItemType Directory -Path .out/next/outline-demo | Out-Null
Push-Location .out/next/outline-demo
$left = @'
{"timeline":{"duration":1,"loop":false},"paint":[
  {"id":"upperL","points":{"region":[160,242,68,8],"kind":"handle","counts":[3],"by":[3.48,6.96],"key":{"parameter":"lid","at":1,"create":true}}},
  {"id":"upperL","points":{"region":[222,244,5,4],"kind":"handle","counts":[1],"by":[-1.74,5.22],"key":{"parameter":"lid","at":0.5}}},
  {"id":"browL","points":{"region":[185,225,5,5],"kind":"handle","counts":[1],"by":[0,-3.48],"key":{"parameter":"brow","at":1,"create":true}}}
],"keys":{"params":{"lid":[[0,0,"linear"],[1,1,"linear"]],"brow":[[0,0,"linear"],[1,1,"linear"]]}}}
'@
node $cli ai $face do $left --out left.json --brief
$move = '{"transfer":{"from":"left.json","parts":{"upperL":"upperR"},"parameters":{"lid":"rightLid"},"mirror":true,"create":true,"motion":"main","play":true}}'
node $cli ai $face do $move --brief
node $cli ai $face do $move --out right.json --html edit.html --brief
$half = '{"ids":["upperR"],"points":{"kind":"handle","space":"local","pose":{"rightLid":0.5}}}'
node $cli ai right.json find $half
node $cli undo right.json
node $cli ai right.json find '{"kind":"outlines"}'
node $cli redo right.json
node $cli ai right.json find $half
Pop-Location
```

`--brief` 试算返回 `outlines:1`、`clips:1`、`omitted:1` 和 `skipped:0`。未选的眉毛轨计入 `omitted`。四条编辑指令合为一次撤销。首次查点和重做后都应得到下面的局部坐标。打开 `edit.html` 拖到 0.5 秒可看实际动作。

| 控制柄 | 静止 | 半幅 | 满幅 |
| --- | --- | --- | --- |
| 第 1 段 c1 | 35, −51 | 33, −47 | 31, −43 |
| 第 1 段 c2 | −37, −49 | −35, −43 | −41, −41 |
| 第 2 段 q | −15, −48 | −17, −44 | −19, −40 |

`o200k_base` 本地计量只算压紧的请求 JSON 和返回 JSON，不含命令行、工程内容和推理。迁移试算输入 42、输出 56 个词元。半幅局部查询输入 28、输出 71 个词元。

## 换到自己的稿件

- `parts` 填 SVG 路径 ID。默认选同一目标的蒙皮、普通关键形和轮廓键。`outlines:false` 单独排除轮廓键，`forms:false` 排除两类关键形，`forms:false,outlines:true` 留下轮廓键。若只要几个柄的绑定且不带蒙皮，可在编辑器“跨工程关键形模板”中只选对应的轮廓键。保存的模板不带原稿、历史或声音。读模板时选择范围已经固定。
- `parameters` 可改轴名，`create:true` 才建立缺失的参数。参数轴按最小值和最大值映射，静止位在值域中的比例必须一致。映射同时保留中间格点、锁、影响窗口和循环标志。试算发现已有同目标同轴的单轴轮廓键时会报告冲突，`rebind:true` 只影响蒙皮，不能覆盖这项手修。
- 轮廓位移按目标与来源的局部宽高比分别缩放。`mirror:true` 只对局部位移的横向分量取反。父组已有负缩放时应先看局部点序，以免把同一镜像再做一次。零宽或零高的直线需要在工程迁移时通过 `sourceBounds` 和 `bounds` 指定有正宽高的局部参考框，按各自的部件 ID 填 `[x,y,宽,高]`。
- 对照 [SVG 2 路径数据规则](https://www.w3.org/TR/SVG2/paths.html#PathData)，Studio 按展开后的段序和控制柄角色匹配。相对指令可以转成绝对指令，`S/T` 可对应 `C/Q`，`H/V` 可对应 `L`。分段数、段型或闭合位置变化会拒写。同段型的反向重描或闭合路径换起点无法由段序判断语义，迁前应看两侧的 `points` 和中间位。网格可按既有材料规则另行迁移。
- 将 `upperR` 错填为 `browR` 可复现段序冲突。默认整批不写。`allowPartial:true` 允许跳过无法匹配项。只为失败关键形推导的新参数会被剔除，显式指定的映射或仍被动作使用的参数保留。

专测 `node --test studio/test_ai_transfer_outlines.mjs` 从保存的工程复开，在 65 个时刻核对三个柄，并覆盖同名网格与轮廓、多轴和冲突。运行 `python -B -X utf8 studio/test_outline_transfer.py` 可实测独立的宽 1.25 倍、高 0.75 倍目标，比较离线试放、下载重开和重做后的画面。
