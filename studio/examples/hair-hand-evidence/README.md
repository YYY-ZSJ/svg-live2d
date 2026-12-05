# 同一束头发在手前和手后

[共同绘制表面](hair-hand.svgrig.json)保留鼠耳原稿后发 `hair_back_L2` 的底色与 15 条可编辑笔触。将原手 `hand_right` 移到两处穿插的构图，分别指定两处有限区域的前后顺序。原轮廓、透明线、渐变、源中线均来自开发原画。这次编排由制作人指定。可查看[原 SVG](source.svg)、[动作视频](hair-hand.mp4)、[三个姿态](hair-hand.png)和[可执行命令](commands.json)。

在建模面板的“原画中线与绘制表面”中，可以选择一条已给出的中线，指定共同绘制组，按该组全部笔触拟合，再编辑任一原始笔触。另一份[独立绘片工程](separate-layers.svgrig.json)让主片与细线组分别绘制，通过同一中线曲面共享每个材料点。[独立绘片命令](separate-commands.json)

以 1024 × 768 像素，在 ±14° 范围用 24 fps 核对 49 帧、两次极限及三次倒跳。两种工程各自与关闭遮罩、直接采用前后两种原生 SVG 绘序的分区参照逐像素相同，切换绘序的两端分别影响 42,108 和 47,098 个像素。两片各顶点的最终位置相差 0，重开和组织父的撤销重做均保持画面。两种画法之间，单独绘制的透明线与整组一次绘制相比，最坏一帧有 9 个像素的预乘通道差超过 8/255，最大 31/255。需要复现原稿混色的相邻笔触可以采用共同绘制组。[全量数值](checks.json)

```powershell
python -B -X utf8 studio/test_hair_fragments.py ./发束验收
node studio/cli.mjs pack ./发束验收/hair-hand.svgrig.json ./发束编辑器.html editor
node studio/cli.mjs export-media ./发束验收/hair-hand.svgrig.json ./发束.mp4 --width 512 --height 384 --fps 24
```


## 可见内纹的逐帧定位

在同一原画、原网格和原动作上，分别隔离原画最后四支可编辑内纹。以 2048×1536 的原生静止 SVG 寻找 108 个带方向的透明度穿越点，再在实际 1024×768 的变形画面逐帧定位。原路径 13、14、15、16 的定位漏次数分别为 45/1960、131/2058、30/882、0/392。找到的位置最大偏差分别为 4.402、7.983、5.844、1.671 显示像素。三支内纹超出 2 像素线。多解、静止即漏测的样本，以及水平故意偏移 5 像素的阴性条件均保留。需要进一步鉴别亚像素覆盖和实际形变误差。[登记](ink-position-protocol.json) · [完整逐笔坐标、漏点及对照](ink-positions.json)

```powershell
python -B -X utf8 studio/test_visible_ink_motion.py ./鼠耳内纹定位.json
```
