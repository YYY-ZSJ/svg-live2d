# 听见时，先动一边眉毛

《回声》的黑色发丝、眉毛和脸缘画在同一条路径，六十六圈共 2,172 段。画面右眉先抬起，0.445 秒到最高点。左眉在 0.56 秒追上，幅度约一半。1.59 秒双眉归位。保留原来的转头、眨眼和嘴形。

## 试做与重开

先按[原稿重建](README.md#从原画重建)得到修订 2 的 `echo-run/echo.svgrig.json`。在仓库根目录运行。写入使用新文件，原工程不变。

```powershell
$base = 'echo-run/echo.svgrig.json'
$dir = 'studio/examples/portrait-echo'
node studio/cli.mjs ai $base do "$dir/brows.json" --brief
node studio/cli.mjs ai $base do "$dir/brows.json" --out echo-run/arch.json --html echo-run/arch.html --player echo-run/watch.html --brief
node studio/cli.mjs ai echo-run/arch.json see '{"region":[518,291,354,170],"times":[0,0.315,0.445,0.56,0.78,1.68]}' --sheet echo-run/brows.png --brief
```

要另试半闭眼返修，就把同一份原稿交给 [blink.json](blink.json)。它只改三档眼线及配套开孔的 18 个柄，按原画单位上移 2，414 个未选点保持原位。另存后重点看第 104、105 和 117 帧。该方案与挑眉是两个独立变体。

## 拆成局部问题

1. 先看校样，必要时用 `ai … pick` 查可见笔触。图层名 `path8518` 不说明画了什么。用下面两行查原画中的包含关系和分区命中数。
2. 第一行的 `pairs` 返回小圈 21 位于圈 20 内。`opposite` 只说明绕向相反。还要核对填充规则、重叠笔触和实际颜色。第二行的 `pointCounts` 是 `[8,5,5,23]`，`overlap` 为 0。框含边界，同一点重复入框会拒写。多层照 `ids` 顺序填入 `counts`，每层一行。
3. 把移量、参数轴、时间键和验收条件一起交给 [brows.json](brows.json)。每框的 `by` 从原画算，补键或返修不会把上次位移再加一次。可用编辑器的「SVG 对象与资源 → 路径节点与分段 → 轮廓键」试摆单点。编辑器的手填数值用路径本地坐标。
4. 最后一行复查时间轴。单查某条轴可改用 `parameter` 加 `values`。两条轴叠加时优先查实际时刻和成片。点号与间隙都在静态父变换后的画布测量，不含后续蒙皮、裁剪与动态父变换。

```powershell
node studio/cli.mjs ai $base find '{"contours":"path8518","region":[584,395,9,5],"nested":true}'
node studio/cli.mjs ai $base find '{"ids":["path8518"],"points":{"regions":[[562,391,20,30],[582,391,7,10],[589,386,12,10],[601,378,24,11]]}}'
node studio/cli.mjs ai echo-run/arch.json find '{"contours":"path8518","pair":[20,21],"times":[0,0.445,0.56,0.78,1.68]}'
```

形变存相对原稿的点偏移，多个通道可以叠加。借鉴 [Cubism 形状混合](https://docs.live2d.com/en/cubism-editor-manual/blend-shape/) 的差分思路。Studio 自行保存和求值。参照 [SVG 2 的路径插值条件](https://www.w3.org/TR/SVG2/paths.html#TheDProperty)，用展开简写后的段序和每个控制点角色核对拓扑。改段序后必须重查。相同段序也不能保证语义相同。

## 失败版与实测

[首版](brows-trial.json)带有保护，直接保存应被拦下。左眉只动眉峰时，半幅已经贴边，四分之三幅内孔穿出。右眉没有穿出，但内孔几乎吃掉外沿。[修复](brows-repair.json)给两端补不同幅度，不改时序。

| 原画内外圈 | 首稿最窄处 | 段号 | 修正后五档最小间隙 |
| --- | ---: | --- | ---: |
| 左眉 20、21 | −0.368708 | 1429、1439 | 0.303234 |
| 右眉 12、13 | 0.011988 | 641、645 | 0.302567 |

用 `expect` 检查每条轴的 0、0.25、0.5、0.75、1。负值表示在外，`edge` 表示在容差范围内。这里容差为 0.05，最低间隙 0.2，另留半个容差。遇到有自交的复杂圈请分段和放大看图，五档结果不担保所有连续时刻。

```powershell
python studio/examples/portrait-echo/replay.py $base echo-check
```

脚本在新目录先验证拒写，再单独保留未加间隙保护的失败稿，应用修复，核对成品的所有点偏移与单步配方相等，最后两次撤销并重做。加 `--tokens` 可使用已安装的 tiktoken 复核 [o200k_base 实测](evidence.json)。通常使用不需要该库。

| 操作范围 | CLI 次数 | 输入词元 | 回执词元 |
| --- | ---: | ---: | ---: |
| 首访试作，含探索、失败、返修与输出 | 76 | 7,208 | 14,373 |
| 已知两处位置，查两对轮廓和八框命中数 | 3 | 175 | 356 |
| 从修订 2 写成稿，含配方和两条五档保护 | 1 | 495 | 31 |
| 保留反例、复核、撤销和重做 | 11 | 1,460 | 744 |

首访由 AI 看图做一次返修，含一次不支持的查询和两次主动反例。首访的查点用了 39 次、回执 10,625 词元。后三行沿用已确定的选区与节奏，不能当作陌生立绘的首次制作成本。独立眼线试作的逐点请求 459 词元，选框请求 67，含查询与保存分别是 1,533 和 599。所有数字按公开 CLI 输入输出计量，未计读图、思考、外部分析与视频解码。