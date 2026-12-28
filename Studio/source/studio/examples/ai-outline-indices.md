# 按点号联动眼白和眼线，再改一个眉形格点

![保留眼角和第二只手柄，只收回第一只手柄和眉毛联动幅度](../roadmap-evidence/ai-outline-indices.png)

本例只画[头像练习稿](face-plan.svg)的左眼局部。上排为首次写入，下排为返修。半秒时上眼睑抬起，之后眉毛才随两轴一起抬。图里的 `turn` 和 `smile` 是演示用局部驱动，其他面部部件保持原样。

## 五条指令

在仓库根目录用 PowerShell 7.4 及以上版本。首次执行用新目录。把 `--sheet` 和 `--out` 去掉可先试算。

```powershell
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
New-Item -ItemType Directory .out/next/spine26/eyelid-demo | Out-Null
Push-Location .out/next/spine26/eyelid-demo
$cli='../../../../studio/cli.mjs'
$file='../../../../studio/examples/face-plan.svg'
node $cli ai $file find '{"ids":["whiteL","upperL","browL"],"points":{"limit":5,"space":"svg"}}'
@'
{"revision":0,"paint":[
  {"ids":["whiteL","upperL"],"points":{"indices":[1,2],"by":[[-3,-7],[4,-3]],"key":{"parameter":"turn","at":1,"create":[-1,1]}}},
  {"id":"upperL","points":{"indices":[4],"by":[1,-7],"key":{"parameter":"turn","at":1}}},
  {"id":"upperL","points":{"indices":[4],"by":[0,4],"key":{"parameter":"smile","at":1,"create":true}}}],
 "ops":[{"op":"outline.set","value":{"id":"smileBrow","target":"browL","refs":[[1,"q"]],"axes":[{"parameter":"turn","keys":[-1,0,1]},{"parameter":"smile","keys":[0,1]}],"keys":[{"at":[1,1],"value":{"offsets":[[4,-12]]}}]}}],
 "timeline":{"duration":1,"loop":false},"keys":{"params":{"turn":[[0,0],[0.5,1],[1,1]],"smile":[[0,0],[0.5,0],[1,1]]}},
 "times":[0,0.5,1],"region":[132,203,118,110]}
'@ | node $cli ai $file do - --brief --sheet lift.png --out lift.json
$half='{"ids":["whiteL","upperL","browL"],"points":{"indices":[1],"space":"svg","outlines":true,"pose":{"turn":0.5,"smile":0.5}}}'
node $cli ai lift.json find $half
node $cli ai lift.json do '{"revision":1,"paint":[{"ids":["whiteL","upperL"],"points":{"indices":[1],"by":[-2,-4],"key":{"parameter":"turn","at":1}}}],"ops":[{"op":"outline.key","id":"smileBrow","at":[1,1],"value":{"offsets":[[4,-8]]}}],"times":[0.5,0.75,1],"region":[132,203,118,110]}' --brief --sheet lift-fixed.png --out lift-fixed.json
node $cli ai lift-fixed.json find $half
Pop-Location
```

## 先看哪一列

- `space:"svg"` 下每行是点号、段号、角色、画布 x、画布 y。`whiteL`、`upperL` 第 1 和 2 号是同一外缘的两只手柄，分别为 `c1` 和 `c2`。上眼线第 4 号是内缘的二次曲线柄。按点号选时不用框和命中数，需带上当前修订号。手柄即使重合也可以分开选。
- `paint.points.by` 用原画坐标位移。单对是同移，多对按 `indices` 的顺序一一对应。多层共用同一组点号和位移，各层按自己的逆变换落笔。点号不同的层分成多行。省略 `key` 就改静态原画，改过后重查点号。单轴补中键时，只覆盖选中点，其余点沿用当时插值。键位移从原图算，写零可撤回这个点在该格的偏移。
- `create:true` 建 0 到 1 的轴。跨零用 `create:[-1,1]`，每轴只在第一行建一次。多条独立轴的偏移相加。眉毛的 `outline.set` 是另一种情形，只在两轴的正端交角留一格。两轴各半时，角点贡献四分之一。原生格点的 `offsets` 用**本地**单位，顺序同 `refs`。首次新建可在有修订号时省略段序 `topology`，若本批已改该路径，要先落稿重查。整条替换要给出原段序，改一格用 `outline.key`。两条命令都能用 `ai help` 查看完整的可运行请求。

## 怎么核对

半位查询看的是指定参数值，不是时间。眼白和眼线的第 1 号手柄都从 (160.54, 240.54) 变成 (161.04, 242.04)。眉柄从 (188.14, 224.90) 到 (188.14, 225.77)。只改了 3 条原生命令，重开后源图、六个时间键保持原样，一笔撤销和重做均能恢复对应状态。

本机实测在两版分别取 101 个姿态，令 `t` 从 0 到 1 每次增加 0.01，`turn=min(1,2t)`，`smile=max(0,2t-1)`。眼白和眼线的上缘两端及两柄坐标在 202 次查询中均重合。这里核对的是轮廓，叠在两者之间的虹膜仍需验眼窗。

五条命令的紧凑 JSON 请求按 `o200k_base` 分别为 24、273、45、97、45 个词元，回执为 289、47、310、32、310。共 484 入、988 出，UTF-8 为 1,297 和 2,481 字节。口径不计图片、换行和 shell，按展开后的请求计。给两次查询加 `outlines:true` 是为了看各轴已有键，平时只看位置可去掉。

在 `studio` 运行 `node --test test_ai_outline_indices.mjs` 检查镜像缩放、重合控制柄、简写变序、独立叠加、双轴联动、换层、删除绑定和回滚。另用本机六层原画 1,657 个点写 5 组姿态，共 30 条输入、8,285 个点位移。单个 Node 进程两种做法各预热一次后交错各测五次。每行重演此前事务的中位耗时为 3,637.4 毫秒，连续轮廓键复用独立临时文档为 737.1 毫秒。每次都比对了命令、定位来源与最终草案。该数字只含 `prepareEdit`，不含打开文件、渲染和保存。
