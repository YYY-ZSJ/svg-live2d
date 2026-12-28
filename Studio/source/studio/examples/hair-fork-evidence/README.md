# H04 原生渐变发束的分叉与透明接缝

[打开可编辑工程](joint-coverage/hair.svgrig.json) · [看两秒循环](joint-coverage/fork.mp4) · [看三种姿态](joint-coverage/extremes.png) · [同一帧的接缝放大，左为独立裁片，右为共享材质](delivery/joint-before-after.png)

实验使用 paulliu 创作的《Anime Girl with Background》。裁取角色画面右侧的一束蓝紫色发梢，保留原稿三个路径、两组父变换及其引用的渐变。path2058 包含底色和描边，path8296 在完整原稿中为内线，登记裁片内单独渲染的最大 alpha 为 0，path26924 使用从不透明衰减到全透明的高光。完整 SVG、作者、来源、视窗、动作和原始测点在首次回放前以提交 3161e83 封存。该作者当时未参与本项目的绑定调试，此后计入开发回归。素材的可见分叉、归属、局部中线、截面和动作范围由 Codex 对原图作局部判读。数学求解生成弧长截面、网格、绑定和逐帧变形。隐藏几何没有真值。[作者原作](https://openclipart.org/detail/176114/anime-girl-with-background) · [来源的 CC0 声明](https://openclipart.org/share) · [原 SVG](paulliu-anime-girl.svg) · [实验条件](fixture.json) · [事前哈希](freeze.json)

## 相同条件下的回放

相机为 SVG 根坐标 [393,128,80,80]，实际输出 1024×1024。风力从 0 到 +1，再到 −1，末帧回到 0。主束和两支梢端的角度驱动分别为 +24、+16、−19 度。两秒以 24 fps 导出 48 张展示帧，并独立检查第 49 个循环接点。同一原图额外用 2048×2048 原生 SVG 渲染采样透明边缘与材质。表中 alpha 的量程为 0–255。

| 方法 | 中立最大预乘通道差 | 低于 244 的关节样本 / 4,753 | 最低 alpha | 记录 |
| --- | ---: | ---: | ---: | --- |
| 原方法，三块独立源裁片 | 83 | 4,005 | 135.22 | [初次失败](first-pass/metrics.json) |
| 仅隔离三块源裁片并作加色实验 | 61 | 2,658 | 157.72 | [对照](additive-study/metrics.json) |
| 二值化源裁片所有权 | 0 | 24 | 6.42 | [对照](binary-study/metrics.json) |
| 同一原稿、拓扑相连，浏览器分别栅格化各三角边 | 0 | 19 | 17.25 | [开发中途的实测](continuous-sheet/metrics.json) |
| 同一原稿、拓扑相连，像素中心半开归属 | 0 | 0 | 255 | [完整实测](joint-coverage/metrics.json) |

第一种方法在父、子的几何截面已经重合时仍然出现淡线。各自抗锯齿的源裁片叠加使接缝处透明度降低。只焊接网格后，还在完全不透明原画的关节内部发现单个 alpha=0 的像素。由同一套顶点和像素中心边界规则生成相邻片的采样范围后，所有已登记的完全不透明测点回到 255。实现按设备分辨率派生掩码，绘制时仍采样作者 SVG。这里采用已有的半开三角形覆盖原则。SVG 的 crispEdges 属于渲染提示。[SVG 2 的 shape-rendering](https://www.w3.org/TR/SVG2/painting.html#ShapeRendering) · [三角形共享边的像素覆盖规则](https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules)

6,370 个整段分叉测量的最大误差为 1.28×10⁻¹³ SVG 单位，根部最大误差为 5.69×10⁻¹⁴，首段夹角偏差上限 0.00248°，梢端最大行程 23.497。735 次独立底色和高光定位采样的预乘通道差 P95 为 0.369/255，最大为 0.589/255。1,078 次半透明轮廓穿越无漏检，P95 为 0.1943 显示像素，最大为 0.2649。全程没有三角翻折，中立与原生素材、循环首尾均逐像素一致。[全部姿态指标](joint-coverage/metrics.json)

## 单独检查透明高光

额外的诊断只显示作者高光 path26924，以同一三角的完整仿射变换直接渲染原路径作为独立基准。8 个三角内部重心位置在原画的 alpha 为 32.51–236，7 个姿态共 56 次。对比相同屏幕位置、相同像素大小的原生 SVG，预乘通道差 P95 为 0.670/255，最大为 0.954/255。

与 2048 的亚像素参考相比，这 56 次测量 P95 为 50.53/255，最大为 59.31/255。即使处于中立，最大差也有 42.71/255。这里包含被窄高光边缘部分覆盖的显示像素，像素足迹和方向会影响 alpha。另从原稿选取 48 个透明渐变内部点，筛选条件是上下左右偏移一个显示像素的 alpha 总范围不超过 8；336 次测量的预乘通道差 P95 为 1.398/255，最大为 1.815/255。两组样本和选取条件一同保留。[透明高光实验](delivery/coverage.json)

## 编辑、保存和发行

在「参数形状、骨骼与附件」内选择「曲线发束与分叉」。建模条目的「主束和子束同属一块完整材质」调用 curve.set。其 target 对应一个完整的源 SVG 对象，主束与子束各有可修改的控制点、增益和 parent.span；可选的 sheet.trim.start、sheet.trim.end 在静止 SVG 根空间指定材料分界折线。舞台按视窗重算派生覆盖。静态姿态 SVG 携带当次导出分辨率的内部掩码；放大成品应从可编辑工程按目标分辨率重新导出。

实际通过 Studio 将右梢增益从 −19 改为 −8，撤销、重做、保存并用独立播放器重开。原稿源树保持相同，七个时刻中两次极限姿态分别有 1,002、974 个像素差超过 2/255，中立和循环的像素差为零。命令行 display PNG 在原窗口和 517×409 的另一个局部视窗，各自三个时刻与播放器窗口逐像素一致。另把绘图放入镜像的局部坐标系并对它的静止内容作逆变换；546×481 的三姿态与原项目逐像素相同，没有误报翻折。[编辑历史与裁切对照](delivery/delivery.json) · [裁切样张](delivery/crop.png)

网页 Canvas PNG 在三个时刻与显示结果的最大预乘通道差分别为 47、73、59/255。相同 SVG 在 Chromium 直接显示及作为普通 img 显示的实测均与播放器一致；canvas.drawImage、CPU 绘图和 ImageBitmap 的边缘栅格化仍出现差异。早期 first-pass 和 additive-study 记录的 ordinaryPlayer 字段实际测的是 Canvas PNG；后续报告中的 playerDisplayMax 与 playerExportMax 分别记录真正播放器和网页 PNG。CLI 可选择浏览器合成器生成单帧透明 PNG。[PNG 导出选项](../../export.md)

## 复现

从仓库根目录使用一个未被占用的输出文件名。测试目录可换成本机临时目录。

~~~powershell
node studio/test_curve_sheet.mjs
python -X utf8 studio/test_hair_fork_authored.py ./H04-baseline --assembly separate --scope material
python -X utf8 studio/test_hair_fork_authored.py ./H04-material --assembly sheet --scope material
python -X utf8 studio/test_curve_sheet_coverage.py ./H04-ink
python -X utf8 studio/test_curve_sheet_delivery.py ./H04-delivery
node studio/cli.mjs pack studio/examples/hair-fork-evidence/joint-coverage/hair.svgrig.json ./hair-edit.html editor
node studio/cli.mjs pack studio/examples/hair-fork-evidence/joint-coverage/hair.svgrig.json ./hair-play.html player
node studio/cli.mjs export-media studio/examples/hair-fork-evidence/joint-coverage/hair.svgrig.json ./hair-peak.png --width 1024 --height 1024 --time 0.5 --rasterizer display
~~~

基线材料回归会以退出码 1 保留首个失败。材料回归同时输出网页 PNG 差异；省略 --scope material 会将网页 Canvas PNG 一并设为退出码门槛。两个中途对照目录保留当时的回放和数值，continuous-sheet 与 joint-coverage 使用同一份工程数据，当前运行时会应用新的像素归属。

## 适用边界

共同材质模式要求一个已经确认的完整 SVG 绘图对象、一条主束、父束末端的已登记连接与可验证的静止截面。系统拒绝跨对象冒接、多根仅相交、面积重叠、分界截空或静止截面错位；颜色和几何相近不会触发合并。独立的发丝、穿过手的前后绘片、透明衣物叠层应保持单独目标与局部绘序。原稿同一绘图中合法叠加的底色及笔触仍按作者绘序复合。允许树状末端分叉；任意中段连接、自动推断谁属于同一材料、运动中的自交穿插判定和未见角色上的自动绑定仍需单独验证。

本例实测环境为桌面 Chrome 158.0.8127.108。主测试使用设备像素比 1，另用相同浏览器模拟设备像素比 2，在同样的 1024 物理像素下五个姿态逐像素一致。两块独立的半透明测试颜色在四个姿态下均按原绘序合成，alpha 为 192/255。回放按每秒 24 帧采样，含截图读回的单帧耗时记录在数值文件中。没有进行多设备实时帧率测量，也没有人工修正用时记录。

## 高光与内线的位置测量

保留完整的原始路径和裁片，分别只显示登记的两支材料。高光的 40 个原稿截面锚点在 49 帧共定位 1,960 次，P95 为 0.330、最大 0.477 显示像素，没有漏点或同向多解。故意错开 5 像素的对照最大为 5.494，超出 2 像素线。另一支原画内线在本裁片完全透明，不能给出位移值。该次两支笔触的联合验收仍未通过。[登记](delivery/ink-position-protocol.json) · [含不可测结果的逐笔数据](delivery/ink-positions.json)
