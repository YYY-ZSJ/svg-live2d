# 从原画的一小块倒查轮廓绑定

“把《回声》画面右眉靠外的两只柄再抬高 0.2，保留其余形状和原来的时序。”

先用 [《回声》的试作与返修](portrait-echo/brows.md#失败版与实测) 得到修订 4 的 `echo-check/fixed.json`。下面三条在仓库根目录用 PowerShell 7.4 或更新版本执行，另存用一个新文件名。

```powershell
node studio/cli.mjs ai echo-check/fixed.json find '{"ids":["path8518"],"points":{"region":[805,340,11,19],"space":"svg","outlines":true}}'
node studio/cli.mjs ai echo-check/fixed.json do '{"revision":4,"paint":[{"id":"path8518","points":{"region":[805,340,11,19],"kind":"handle","counts":[2],"by":[0,-8.5],"key":{"parameter":"listenArch","at":1}}}],"expect":[{"contours":"path8518","pair":[12,13],"parameter":"listenArch","values":[0,0.25,0.5,0.75,1],"minGap":0.2}]}' --brief --out echo-check/raised.json
node studio/cli.mjs ai echo-check/raised.json find '{"ids":["path8518"],"points":{"region":[805,340,11,19],"space":"svg","outlines":true,"pose":{"listenArch":0.5}}}'
```

1. 首次只查原画小框。第 1514 点是第 636 段的 `c1`，第 1519 点是第 638 段的 `c2`。都受 `listenArch` 驱动，77 个绑定点中命中 2 个，参数值 1 的原始局部位移均为 `[0,-8.3]`。另一条轴 `echoArch` 没有命中。
2. 这两点的本地单位和画布单位一致。从原稿给 `by:[0,-8.5]`，五档检查内外圈间隙，保留原来的最低要求 0.2。试算时省略 `--out`。其他工程须用实际查询的修订号、轴名和选择范围。
3. 重开半位。原画 y 值 350.69、349.66 分别变成 346.44、345.41。完整性复验从 5,258 个原画点中查得 118 个已绑点，每页 24 点共 5 页，逐点对照两条轴。只有这两只柄的键位移改变。原稿和时间轴相同，撤销和重做均能恢复对应版本。

已知框位置时，三步紧凑 JSON 请求和回执分别为 29 / 134、102 / 25、39 / 134 词元，共 170 入、293 出。按 `o200k_base` 统计，不计命令外壳、换行、首次看片、工程生成及另做的完整性复验。另测空框为 29 入、43 出。五档间隙只覆盖所查姿态，成片仍需看片。

## 换稿时找旧地址

沿用[玉饰换稿](ai-reimport-outlines.md)里的 `rig.json` 和 `shift.json`。在仓库根目录，用同一个原画框查半位。

```powershell
$q = '{"ids":["leaf"],"points":{"region":[51,26,2,2],"space":"svg","outlines":true,"pose":{"rise":0.5}}}'
node studio/cli.mjs ai .out/next/spine26/leaf-demo/rig.json find $q
node studio/cli.mjs ai .out/next/spine26/leaf-demo/shift.json find $q
```

映射 `jade=leaf` 沿用原工程 ID `leaf`。旧点号 1 对应第 1 段 `c1`，新点号 4 对应第 2 段 `c1`。新稿的父组缩半，局部键从 `[0,-8]` 变为 `[0,-16]`，画布上的半位均为 `(52,23)`。给 `reimport.refs` 的是两端的段号和角色。点号只用于当前版本的路径。控制柄的展开遵循 [SVG 2 路径规范](https://www.w3.org/TR/SVG2/paths.html)。

## 小框、指定点和分页

- `points.outlines:true` 只列已绑点。按 `region` 框选或按 `indices` 查指定点，省略两者可查全层。保留 `kind:"handle"` 或 `"point"` 可限控制柄或锚点。查未绑点时去掉 `outlines`。
- `pointCount` 按点去重。原选区点数不同会多报 `sourceCount`。此时先收窄选区再写入，`paint.points` 按框和种类选中全部原画点。`counts` 只核对数量。遇到多轴共享同一点，先查清轴名和键位。
- 每份绑定的 `bound` 是总点数，`hits` 是整个选区的命中数，`indices` 是当前页点号。`keys[].at` 与 `axes` 顺序一致，`offsets` 与 `indices` 顺序一致，保留零位移及锁定、自动生成标记。画布上的 `pose` 仍叠加所有轴，选点始终用静止坐标。这里不含蒙皮和动态父变换。
- `outlines:{"parameter":"listenArch","limit":4}` 可筛轴。每层每个点页默认合计列 4 个格点，最多 12 个，空格表占一个位置。先把 `nextOutline` 填入 `points.outlines.cursor` 取余下格点，再把 `nextPoint` 填入 `points.cursor` 换到下一组点，换组时清空格点游标。

查短帮助用 `node studio/cli.mjs ai help find outlines`。复验重合柄、隐式控制柄、四轴格点和换稿撤销用 `node --test studio/test_ai_outline_query.mjs`。
