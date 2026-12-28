# 只看要改的一小段笔触

复用[机器人回应](../artist-robot/README.md)的工程。在仓库根运行以下 PowerShell。先看挥手时软臂和头壳相交的位置，回到静止原画找灰线对应的路径。下面的控制柄在曲线外，按墨迹相交筛区域会漏掉它。

```powershell
$d = "./机器人回应"
$file = "$d/yellow.svgrig.json"
$case = "studio/examples/find-points"
'{"ids":["path6506-0-1-2-0"],"points":{"region":[80,417,5,5],"kind":"handle"}}' | node studio/cli.mjs ai $file find -
node studio/cli.mjs ai $file do "$case/clear.json" --out "$d/clear.svgrig.json" --html "$d/clear.html" --sheet "$d/clear.png" --audit --report "$d/clear-audit.json" --brief
'{"ids":["path6506-0-1-2-0"],"points":{"indices":[1]},"ends":true}' | node studio/cli.mjs ai "$d/clear.svgrig.json" find -
python -B -X utf8 "$case/measure_arm.py" "$d/clear.html"
```

首次回执为 `[1,1,"c1",199.92385,556.75208,82.18814,419.2174]`，依次是点号、段号、角色、本地 x、y 和原画 x、y。这里父级带平移。[改稿](clear.json)只把第 1 段的第一个柄移到本地 (227.92385, 593.75208)。重开后原画位置为 (110.18814, 456.2174)。两端坐标没动，肩端切线方向会变。该练习直接改静止轮廓，对所有时刻生效。

## 换一张图

- 先用 [parts](../find-parts/README.md) 或 `find` 找到路径 ID。`points` 仅与 `ids` 使用。传 `true` 取前 8 点，或传对象缩小范围。可同时查 `ends` 和 `detail`。
- `points.region` 是闭区间选框 `[左,上,宽,高]`，检验点本身，包含曲线外的柄。宽高须为正数。使用静止原画坐标，动作或屏幕上的框要先换回原画。可改传 `points.indices`，顺序按给定点号，1 至 24 个不重复的非负整数。二者只选一个。
- `kind:"point"` 只取节点，`kind:"handle"` 只取曲线柄。角色 `end` 包括起笔，`c1`、`c2` 和 `q` 对应三次或二次曲线柄，含平滑命令的隐式柄。闭合命令不增加点。编号与原有 `points` 一致，从 0 开始，可能与段号顺序不同。拆段、编辑平滑柄后重查编号。按段号和角色写入也要用本地坐标。
- `space` 默认 `both`，也可选 `local` 或 `svg` 只返回一对坐标。原画坐标显示到小数点后六位，筛框使用未舍入数值。无法测量的路径有 `pointError`。只看隐藏或 CSS 控制对象的原始路径数据时用 `local` 并省略选框。映射依据 [SVG 坐标系](https://www.w3.org/TR/SVG2/coords.html) 与[路径命令](https://www.w3.org/TR/SVG2/paths.html)。
- 每层 `pointCount` 是筛选后的总数，`points.limit` 从 1 到 24。把该层 `nextPoint` 传入 `points.cursor` 继续，末页省略 `nextPoint`。多层各自分页，下一次可只传未完的 ID。越界点号列在 `missingPoints`。外层 `cursor`、`limit` 只翻图层。

## 三幅公开 CC0 稿件的对照

下表每格按 UTF-8 字节 / `o200k_base` Token 计。两种调用均从相同工程读取，保留完整 `points` 命令以便需要全部数据时使用。

| 同一条路径 | 全量输入 | 全量回执 | 按框输入 | 按框回执 |
| --- | --- | --- | --- | --- |
| [胸片](../artist-wave/README.md) 21 点取 2 | 70 / 23 | 2,781 / 1,201 | 148 / 52 | 205 / 85 |
| [肖像](../artist-portrait/README.md) 6,298 点取 2 | 76 / 23 | 987,515 / 413,825 | 151 / 52 | 220 / 93 |
| [软臂](../artist-robot/README.md) 4 点取 1 | 84 / 34 | 554 / 240 | 160 / 63 | 174 / 75 |

胸片用 `{"ids":["native-path-26"],"points":{"region":[172,257,29,74],"kind":"point"}}` 找到第 6 和 7 段的末端。填色层和描边层一起按[精修配方](../artist-wave/polish.json)末尾八条命令拆段、对线。双底校样中 0 秒无像素变化，1.56 秒腋线多出的尖角消失。肖像的框 `[70,85,7,3]` 找到第 823 段的两个控制柄。

软臂第一次移动 (+24,+31)，1.37 秒仍擦壳。第二次从原稿移动 (+28,+37)。[复核脚本](measure_arm.py)在离线编辑器内测新稿，撤销一次再测原稿。取 30 fps 的 97 个时刻含循环终点，另加 0.94、1.52 和 1.855 秒。两条轮廓中心线沿弧长以 0.025 为步长采样，最近距离减去两笔半宽之和 10，负值表示两层笔画的几何范围相交。约 1.37 秒的结果从 −9.99 到 −0.36，再到 +2.80 个原画单位。固定肩端与头壳相交的 26 次全部保留，肩端在外而臂身另碰壳的次数从 51 降至 5 再到 0。这里只检查这两层的刚性运动，其他层仍会遮挡它们。最后一版已核对编辑器撤销、重做、保存重开，四个点与浏览器静止变换的最大坐标差小于 0.000004。

[实测记录](proof.json)含 22 次 CLI 调用合计与关键分项，包含试错、两版软臂和全量比对。一次选错机器人源文件返回三个缺失 ID，改用对应练习的黄色原稿。输入按紧凑命令参数加配方正文计，回执按进程实际输出计。大回执由本机验收脚本送入计数器。数值不含对话、看图或脚本开销。

另从黄色原稿新建工程，再按上面的步骤查柄、修改和重开，校样 PNG 的 SHA-256 与实作一致。工程建好后，三次 CLI 调用含配方共输入 736 字节、266 个 Token，回执 631 字节、257 个 Token。目录名长度会影响计数。
