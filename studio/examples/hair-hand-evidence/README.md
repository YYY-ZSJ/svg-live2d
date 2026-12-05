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


相同密度的原生 SVG 仿射小视窗复现了 206 个水平漏测中的 203 个。另有 3 个只在 Studio 消失，14 个只在独立对照消失。按距三角边至少 1 像素、距锚点至多 2 像素取样，四支笔的 alpha 绝对差第 95 百分位分别为 28、6、3、19，最大值为 86、25、11、42（满量程 255）。多个水平取样窗跨越不同材质三角，细笔自身也会出现多次穿越。此对照用于定位误差来源，原 2 像素线保留。[取样协议](ink-density-protocol.json) · [逐支逐帧诊断](ink-density.json)

```powershell
python -B -X utf8 studio/test_ink_density.py ./原笔触同密度诊断.json
```


**全画幅复核与矢量导出。** 在四个各自差异最大的原画点，改用实际 1024×768 的完整视窗，只对原画作该三角的仿射，再读取同一组 5、14、10、11 个内点。原采样与完整视窗的最大 alpha 差全为 0；小视窗与完整视窗相差 86、25、11、42。先前的这四个峰值由对照取景产生，此结果只覆盖登记的极值帧与点。[完整视窗逐项对照](vector-ink/full-view.json)

新选项按原画贝塞尔曲线与各条实际网格边的交点精确拆段。实色笔触的姿态导出保留原 ID 和可编辑的 d。在原材质组实测 15 支笔，保存重开和撤销重做通过，编辑过的笔触导出后独立打开与运行时逐像素一致。渐变退回 SVG 采样并在建模面板说明原因。用同一 108 个锚、同一组 49 姿态比较，分段绘制漏测 220/5,292（原采样 206），四支笔峰差 6.764、7.998、5.901、1.529 像素，前三支仍超出 2 像素。分段画法作为单独的姿态路径输出选项，默认仍使用原方式。[已编辑工程](vector-ink/edited-ink.svgrig.json) · [编辑和导出验收](vector-ink/editor.json) · [同条件定位](vector-ink/positions.json) · [采样明细](vector-ink/density.json)

```powershell
node --test studio/test_mesh_bezier.mjs
python -B -X utf8 studio/test_mesh_path_editor.py ./发纹编辑
python -B -X utf8 studio/test_ink_full_view.py ./全视窗原画对照.json
python -B -X utf8 studio/test_visible_ink_motion.py ./分段矢量定位.json --render path
```


扩展到同一批全部 49 帧和 108 个锚后，全画幅原生仿射也缺少原渲染的全部 206 个水平交点。四支原笔各自有 19,002、21,515、8,403、4,923 个符合三角内部与锚距约束的像素，alpha 峰差分别为 0、0、0、1/255。跨过三角的搜索窗仍包含非仿射变化。第二支的法向搜索会遇到多条邻线，仍有 6.731 像素最大匹配差；原先三支超限的定位成绩完整保留。[全画幅 5,292 次诊断](full-viewport-density.json)

```powershell
python -B -X utf8 studio/test_ink_density.py ./完整视窗原画.json --full
```
