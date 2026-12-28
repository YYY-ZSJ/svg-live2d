# 找出眼白和上下眼线

![左侧为完整原稿，右侧按查询顺序列出两侧眼白、上睑和下眼线，棋盘格呈现透明区域](../roadmap-evidence/ai-parts.png)

先让 AI 观察完整原画和拆出的绘片。上图里，00 和 03 是眼白，01 和 04 是两笔厚睫毛，02 和 05 是下眼线。睫毛和眼白需要分别设计形变。把编号对回 ID 后，再查这几条路径的控制柄。

在仓库根目录用 PowerShell 7 运行，输出文件用未占用的名字。

```powershell
node studio/cli.mjs ai help --find 分件图
node studio/cli.mjs ai studio/examples/face-plan.svg find '{"ids":["whiteL","upperL","lowerL","whiteR","upperR","lowerR"]}' --sheet eyes.png --brief
node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find '{"parts":"armature","unnamed":true}' --sheet hand.png --brief
node studio/cli.mjs ai studio/examples/artist-owl/night2.svg find --sheet book.png --brief
```

- 省略 `pages` 时，图号每页从 0 开始，与本页 `ids`、`rows` 或 `items` 顺序相同。空页返回 `sheet:null`。省略整个查询，默认列 12 件。有 `next` 再传 `cursor`，指定父组后优先看组内。
- 匿名图形的回执是 `[at,tag]`。例如手臂的两个圆分别是 `[[0],"circle"]` 和 `[[1],"circle"]`。确认 `revision` 后按 `at` 赋名。需要一起移动的连续同级件可在同批装骨前[编组](ai-groups.md)。
- 用 `region` 缩小搜索时，按静止画幅的几何范围选取。独显图保留原稿的裁剪、引用和透明度，细线重新按局部图幅栅格化。若原图使用依赖兄弟关系的样式、滤镜或混合，需再看合成图。动态结果用 `see` 或[画面贡献检查](ai-visible.md)。
- 已决定要查哪几笔后再去掉 `--brief`，或用 `ai help find points` 看点号。`find` 只读，图片不改变工程历史。

## 一次看完多页

陌生稿先用第一行。原画有多层分组时，先读回执里的 `parts` 和图中 ID，再按第二行查看选定的组。第三行演示用新的文件名接着查。

```powershell
node studio/cli.mjs ai studio/examples/artist-owl/night2.svg find '{"pages":4}' --sheet scene.png --brief
node studio/cli.mjs ai studio/examples/artist-owl/night2.svg find '{"parts":"nightSky","pages":3}' --sheet sky.png --brief
node studio/cli.mjs ai studio/examples/artist-owl/night2.svg find '{"parts":"nightSky","cursor":36,"pages":1}' --sheet rest.png --brief
```

- `pages` 需配合 `--sheet`，一次最多 4 页，默认每页 12 件。只传 `pages` 会自动穿过唯一的未绑定外组。`parts` 是实际查询的组，`total` 只统计该次筛选命中的件数。每页都保留同一修订的静止原画，SVG 动画冻结在 0 秒。
- `nightSky` 有 38 件。第二行依次输出 `sky.png`、`sky-02.png`、`sky-03.png`，图号为 00–11、12–23、24–35，回执给出 `next:36`。按同一筛选和修订传入 `cursor:36` 后，从 36 号开始。`range` 包含首尾，查完后省略 `next`，没有命中时返回 `pages:[]`，没有空白图。
- 编号对应本次筛选内的全局顺序。换组、换筛选或改稿后按图内 ID 重新定位。匿名件标明 `at` 和标签。`--brief` 只为图上截断或缺字的标题补 `labels`，每项是 `[编号,完整标题]`。需要坐标时再用 `ids` 精查，或去掉 `--brief` 获取每页明细。
- 所有实际输出的文件名都要空闲。遇重名或渲染失败，整批停止。写到一半发生冲突时，撤回本次已写且未被他人改动的图。

## 局部检索成本

以下均生成同样的 PNG，比较的是普通 `--sheet` 和额外使用 `--brief` 时的文本往返。[实际命令采集器](../verify_cli_cost.py)用 `o200k_base` 统计紧凑 JSON、短文件名、命令数组和回执。每格依次为请求 / 回执，各一次调用，图片另计。

| 素材与选择 | 完整 | 精简 |
| --- | ---: | ---: |
| 手臂两件匿名绘片 | 33 / 74 | 35 / 39 |
| [小鸮](artist-owl/README.md)场景前 12 件 | 31 / 310 | 33 / 71 |
| 猫脸左右眼六件 | 46 / 121 | 48 / 35 |
| [接力机器人](artist-run/README.md)原稿前 12 件 | 31 / 342 | 33 / 74 |

四组的完整与精简图片逐字节相同。精简页只保留选择所需的地址、版本和分页信息。材料归属仍要依据原稿、运动与局部校样判断。

另一次陌生稿实测中，猫头鹰的 `layer1` 有 39 件。原流程用三次分件图加一次全量表格，请求 133、回执 1,083 词元。将查询改为 `{"parts":"layer1","pages":3,"limit":13}`，配合 `--sheet parts.png --brief`，一次请求 43、回执 57 词元，三幅图内的编号与 ID 逐件核对通过。这个比较只计观察原稿时的文本往返，不含图片和后续精查坐标。
