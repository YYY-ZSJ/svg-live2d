# 从一块画面找到一层可绑定对象

在仓库根运行。用 [oksmith 的公开 CC0 画稿](https://openclipart.org/detail/327517) 验证时，先将[原件](https://openclipart.org/download/327517/tbw5.svg) 放到 `source.svg`。其他作品请替换为自己的原画路径，按实际位置改框。以下是 PowerShell 示例。

```powershell
'{"parts":true}' | node studio/cli.mjs ai source.svg find -
'{"parts":true,"region":[0,220,190,248],"inside":true}' | node studio/cli.mjs ai source.svg find -
'{"parts":"g1131"}' | node studio/cli.mjs ai source.svg find -
```

- `parts:true` 省略只有一个具名子组的外包装。带 `inside:true` 的框会从上往下寻找整个落入框内的对象，遇到完整组就停止向下查。若只命中一个可展开组，会直接列出下一层。
- 已知组名用 `parts:"组 ID"`，只看其下一层具名对象。可用 `region` 筛选相交物件，或加 `inside:true` 要求完全包含。默认及最大每页 48 项。收到 `next` 后填入 `cursor`。不能同时传 `ids`、`q`、`tag`、`detail` 或 `ends`。
- `cols` 是列名，`rows` 是按原稿次序排列的行，同值列在 `common`。坐标是静止原画的几何外框 `[左,上,宽,高]`，显示到小数点后两位，选框按未取整的值判定。要精确续画可再查 `ids` 和 `ends`。
- `children` 表示下钻可见多少个 ID，`unnamed` 提醒当前层还有无法直接按 ID 选取的图元。`candidate:true` 表示能量到范围、未发现关联绑定或隐藏声明。它不能代替实际绑骨试算。`binding` 显示一个已有引用的类型和 ID，第三项若有则是继承来源。`boundBelow` 是已有引用的后代目标数。选一个层级即可，避免父组和子件被一起绑。
- `behind` 提示当前组和沿途祖先中的大范围后层。先绘对象与后续多件的外框都占同级范围宽高的至少 90%，且先绘对象未查到绑定时才提示。它可能是衬底、轮廓或原本就要保留的背景。用 `see` 看原稿和运动，必要时用 `pick` 核实实际画层，再决定要不要改。
- [SVG 绘制顺序](https://www.w3.org/TR/SVG2/render.html)和[几何外框](https://www.w3.org/TR/SVG2/coords.html#BoundingBoxes)只能提供线索。定义和明确 `display:none` 的节点按 Studio 静止测量规则跳过。`hiddenHint` 只看行内透明度和可见性线索。样式表、材质、蒙版、描边、剪裁和动态绘序可能改变可见范围。`css` 提醒有样式表，`check` 与 `unresolved` 提醒有量不到的轮廓。

## 实测

原件 SHA-256 为 `eb8c3a6a8051c9343ab20e98feb663003ff9d1563074451969e84cc729947a3e`。以原画 `[0,220,190,248]` 查可拆开的三个前臂部件，普通区域查询同时列出前臂、手掌和手指层。整组查询只列出袖口 `path1062`、手掌 `g1127` 和前袖 `path1129`。祖先层的 `path835` 被提为后层线索。它确实是整个人形的固定衬底，仍需看运动确认。

| 实际入参 | 调用 | 请求字节 / Token | 回执字节 / Token |
| --- | ---: | ---: | ---: |
| `{"tag":"g","region":[0,220,190,248],"inside":true,"detail":"table","limit":20}` | 1 | 139 / 44 | 723 / 364 |
| `{"parts":true,"region":[0,220,190,248],"inside":true}` | 1 | 106 / 36 | 355 / 137 |
| 已知组名 `{"parts":"g1131"}` | 1 | 68 / 23 | 355 / 137 |

把框加宽到 200 时还会命中另一组的衣线，结果保留整组和衣线供选择。再查一次 `parts:"g1131"`，两次合计请求 174 字节、59 Token，回执 739 字节、277 Token。框选并不总能一步完成。

[实测请求与回执](calls.json) 使用内联 JSON，按 `verify_cli_cost.py` 的 UTF-8 紧凑参数数组加换行及实际回执计数，编码为 `o200k_base`。上面的管道示例便于跨 PowerShell 版本输入，标准输入方式的字节数略有不同。表格只统计查询，未计看图和对话。
