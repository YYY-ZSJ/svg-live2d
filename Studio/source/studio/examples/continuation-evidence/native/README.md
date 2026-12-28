# 原生 SVG 中被手挡住的发丝

在 Studio 打开工程，进入“检查遮挡下的原生笔触”。选手或其他前件，“后方描边路径”留空可搜索它下面的源笔触。也可单独选一笔，或复用“原图局部遮挡”已测得的一对前后件。橙线显示原稿在遮挡下实际画出的弧段。选发根端后，预览或应用整笔绑定。源路径与渐变继续可编辑。[示例工程](intact-hand.svgrig.json) · [两秒回放](motion.mp4) · [两侧极限](motion.png)

每段记录指向 SVG 对象 ID、该对象内第几个独立子路径、原始 `d` 摘要、材料到原图的坐标变换和原生弧长区间。浏览器单独渲染该笔触、前件和其他前方绘图。只有前方确有遮挡、后方原笔触实际有墨、同一子路径两边都有连续可见弧长时才记录。另一个 `M` 会起新子路径。去掉指定前件还会受到别的实心前件阻挡的区间保留为未判。边缘量化、半透明覆盖和纯透明着色都有单独记录。绑定时，控制曲线从目前工程的 `d` 重新生成，只派生变形所需的网格。[SVG 路径命令](https://www.w3.org/TR/SVG2/paths.html#PathDataMovetoCommands) · [SVG 原生弧长接口](https://www.w3.org/TR/SVG2/types.html#InterfaceSVGGeometryElement)

## 完整源数据与已剪断数据

在提交 `eef77b0` 登记的相同取景、八条 paulliu 原笔触和鼠耳原稿手形上复测。四种固定遮挡分别使用完整 `d`，以及已冻结的匿名剪断路径。两个输入都保留各自实际绘制的源笔触。完整源几何组也测试只给前件、从其 alpha 范围搜索下方路径，所有组均未提供配对标签。[输入和真值登记](../protocol.json) · [原作者和许可](../../hair-fork-evidence/README.md) · [手形来源](../../hair-hand-evidence/README.md)

| 固定遮挡 | 作者层里确有的区间 | 完整源测到 | 错报 | 剪断输入中仍可证实 |
| --- | ---: | ---: | ---: | ---: |
| 窄带 | 5 | 5 | 0 | 0 |
| 手偏左 | 1 | 1 | 0 | 0 |
| 手偏右 | 1 | 1 | 0 | 0 |
| 手偏下 | 0 | 0 | 0 | 0 |

实际切断或只给 RGB 时，隐藏弧线仍须走可见段推断、局部确认和显露检查。七处同源弧段的采样与冻结作者弧长采样最大双向距离为 0.00069 个分析像素。两者都使用浏览器的同一弧长定义，这个数字主要反映参考数值保留的小数位。画面在 500 × 400 像素取样，遮挡边缘定位受像素采样和抗锯齿影响。原生检测还跑过同色同组两条路径、一个 path 内两个 `M`、虚线留白、其他前件、反向绘序、CSS 接管几何和 50% 透明前件。这些条件均保留拒判。[逐弧段数值和负例](checks.json)

## 动起来以后

手形在独立骨上左右平移 58 个原稿单位。发丝按 ±14° 两秒循环，在 24 fps 共 49 个姿态和三次倒跳检查。默认画面、循环接点与源 SVG 逐像素相同。发根最大漂移低于 0.000001 个原稿单位，发梢最大位移为 7.33。界面预览、撤销重做、重新分析、保存重开和独立播放器均已运行。实际修改原笔触的贝塞尔控制点后，旧记录会提示重测；重测并重新绑定后，曲线控制和路径摘要都随新几何更新。

在同一手部动作中，将完整 SVG 与已剪断 SVG 的 119 个登记弧线邻近像素直接对照。中性姿态有 13 个像素的预乘色或 alpha 差超过 8/255，手移开时最多有 74 个。两份输入的边缘采样略有差别，保留中性差值作为基线。放大图可见剪断版的笔触在空白处中止，完整版保留作者原笔。[同一帧显露对照](reveal.png)

```powershell
python -B -X utf8 studio/test_source_strokes.py ./原生笔触验证
node studio/cli.mjs pack ./原生笔触验证/intact-hand.svgrig.json ./原生笔触验证/editor.html editor
node studio/cli.mjs source-stroke ./原生笔触验证/intact-hand.svgrig.json ./原生笔触验证/query.json ./原生笔触验证/measure.json
node studio/cli.mjs export-media ./原生笔触验证/intact-hand.svgrig.json ./原生笔触验证/motion.mp4 --width 500 --height 400 --fps 24
```

浏览器可用 `studio.sourceStroke({foreground:"screen",pixelSize:500})` 自动筛选，随后用 `studio.dispatch({op:"structure.strokeImport",value:result})` 保存。已有局部去层测量可传 `{localOrder:已测关系ID,pixelSize:500}`。对单条开放源路径，可发送 `{op:"structure.bindSourceStroke",id:result.id,target:"path4715",root:"start",parameter:"swing"}`。记录纳入同一套文档历史。封闭填色发束、共享 use 实例、滤镜或混合场景和低于测量分辨率的未见笔触，仍需其他几何或人工证据。四种遮挡使用同一开发原画，独立角色的语义识别需另行验收。
