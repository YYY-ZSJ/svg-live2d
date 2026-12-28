# 作者原稿中的双袖、花瓣与服身

Tomas Sobek 的《Kokeshi doll》保留了完整的服身轮廓、两只描黑边的黄袖和分开绘制的白瓣红芯。袖片和印花之间还有一个在源图中静止的发髻图层。为了让两袖与印花同时摆动，工程保留两组在原绘序中的位置，分别用同一参数平移。头部和服身使用原坐标。输入以 CC0 发布，原作者注明其按 Inkscape 教程绘制。[原作者页面](https://openclipart.org/detail/244991/kokeshi-doll) · [许可](https://openclipart.org/share)

本角色没有参与同路径描边算法开发。预登记 `c0b9129` 固定作者 SVG、实际裁缺、左袖与服身的接触区、两只花袖和静止部位的十个锚点、相机与评分条件。补全算法固定在 `79ddbb6`。完整作者服身单独用于评分，Studio 只读取裁缺后的工程及确认的接触关系。动作在两秒内向右 10、向上 4 个原图单位后归位，共取 17 个姿态。[预登记与哈希](freeze.json)

| 条件 | 登记区域错位面积峰值 | 最大二值空洞 | 最大软 alpha 欠绘区 |
| --- | ---: | ---: | ---: |
| 裁缺输入 | 21.011% | 670 px | 646 px |
| 既有连通填片 | 59.719% | 215 px | 16 px |
| 多方向填色延续 | 15.939% | 7 px | 212 px |
| 同路径原生填色与实线 | 1.833% | 0 px | 43 px |

实际 Studio 面板接受了原生候选。移除、撤销和独立播放器重开均已复核。二值洞通过，显示错位面积与软欠绘仍超过登记门槛 1% 和 4 像素。三个横截面的几何边缘定位一致。区域外也有一项输入误差，布尔裁缺工具把原服身曲线重新分段，全幅静止图上已有 125 个像素差超过 8/255，最大 51/255；补全没有额外改变静止像素。没有将这次独立首测用于调参。[首次评分](first-run/left-sleeve/first-score.json) · [17 帧分项](first-run/left-sleeve/left-sleeve-roi.json) · [同条件回放](first-run/left-sleeve/left-sleeve-motion.mp4) · [可编辑工程](first-run/left-sleeve/left-sleeve.svgrig.json)

另将保存的工程装入新的独立播放器，把原作者 SVG 上的十个点投影到各姿态，再检查 616 × 1,257 输出中的真实颜色。双袖、白瓣、红芯、服身和发髻共 170 个观察全部通过，最大位置误差 0.000000043 原图单位，各点 RGB 最大差为 0/255。这里测的是确认过归属后的随动，来源与动作由 Codex 指定。没有真人修正用时。[逐帧锚点结果](anchors.json)

在另一位作者身上实现“合回一段三次曲线”以后，先以 `adf9e12` 登记本角色的追加局部确认和求解器 `a53e487`，再在相同输入上复查。求解器在遮挡与运动证据检查中拒绝该候选，保留裁缺输入，故这一独立条件仍有 21.011% 错位和 646 像素软欠绘。默认局部修复的 1.833% 首测仍可单独选择。这是已见首次结果的独立角色追加确认试验。[确认条件与版号](span-confirmation.json) · [拒判和逐项结果](confirmed-span/left-sleeve/first-score.json) · [同条件回放](confirmed-span/left-sleeve/left-sleeve-motion.mp4)

```powershell
python -B -X utf8 studio/test_cloth_patterned.py ./花袖首次复测 --source sobek-flower
python -B -X utf8 studio/verify_flower_motion.py studio/examples/exposure-evidence/cloth/sobek-flower/first-run/left-sleeve/left-sleeve.svgrig.json ./花袖锚点.json
python -B -X utf8 studio/test_cloth_patterned.py ./花袖单段确认 --source sobek-flower --current --confirm-span left-sleeve
```

首次评分在两项门槛超出时返回非零。重新运行其他版本的算法时用 `--current` 和单独的输出目录。

## 在确认过的范围内保留原稿并补绘

[当前可编辑工程](localized-span/left-sleeve/left-sleeve.svgrig.json) · [同条件回放](localized-span/left-sleeve/left-sleeve-motion.mp4) · [曲线及全幅检查](localized-span/left-sleeve/first-score.json) · [逐帧明细](localized-span/left-sleeve/left-sleeve-roi.json)

这是看过首次失败后，在同一件原稿上的开发复测。作者须在「局部显露与补全」确认切口两侧原属同一条三次曲线。测试中的判断由 Codex 作出。系统先检验所有相邻控制点、可见性和前后归属。原始路径和复原曲线的描边均在接触网格的分辨率下量测，按相同画幅、像素比和字体状态比较修前与修后。参见 [Canvas 描边命中](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-ispointinstroke)及 [SVG 描边的形状](https://www.w3.org/TR/SVG/painting.html#StrokeShape)。

合并曲线在整张静止画面造成 154 个像素变化，最高 51/255。此方案被拒。补绘只允许不透明的实色和同一路径实线、完整被遮挡的接触范围，且原材质不能另带蒙版、裁剪或滤镜。原路径保留原始 d，复原的路径只在接触区内显示。两个用户坐标遮罩重合一个采样间距，防止独立抗锯齿产生透明缝。再次逐通道验证静止画面。若不一致，仍拒绝应用。保存重开和移除撤销均已验证。

| 取景边长 | 17 姿态中区域超差面积峰值 | 区域内二值孔和软欠绘最大连通面积 | 静止全幅变化 |
| ---: | ---: | ---: | ---: |
| 128 | 0 | 0 / 0 | 0 |
| 256（登记条件） | 0.01851% | 0 / 0 | 0 |
| 384 | 0.00819% | 0 / 0 | 0 |
| 512 | 0.00463% | 0 / 0 | 0 |
| 1024 | 0.00116% | 0 / 0 | 0 |

在接触区外一圈显示像素以内，补绘相对裁缺输入仍有最多 38 个超阈值的边缘差异，越过该圈为 0。独立后件在整个 256 像素取景中与未裁缺原画有 371 个像素差异大于 8/255。登记的成品判定仅覆盖接触区。十个角色锚点共 170 次复核，颜色差均为 0。另将圈选范围上下各缩小 1.3 个单位，描边在第 67 列第 0 行触及采样边界，检查拒绝应用，标记定位、保存重开及 17 帧导出复核通过。[五尺寸逐帧表](localized-span/scales.json) · [锚点](localized-span/anchors.json) · [完整与窄窗](localized-span/diagnosis.json) · [重开及撤销](localized-span/saved-study.json)

```powershell
python -B -X utf8 studio/test_cloth_scales.py studio/examples/exposure-evidence/cloth/sobek-flower/localized-span/left-sleeve/left-sleeve.svgrig.json ./花袖多尺寸.json
python -B -X utf8 studio/verify_cloth_contact_points.py ./花袖诊断复测
python -B -X utf8 studio/verify_cloth_studies.py ./花袖重开复测
```
