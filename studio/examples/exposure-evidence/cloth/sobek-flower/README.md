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

```powershell
python -B -X utf8 studio/test_cloth_patterned.py ./花袖首次复测 --source sobek-flower
python -B -X utf8 studio/verify_flower_motion.py studio/examples/exposure-evidence/cloth/sobek-flower/first-run/left-sleeve/left-sleeve.svgrig.json ./花袖锚点.json
```

首次评分在两项门槛超出时返回非零。重新运行其他版本的算法时用 `--current` 和单独的输出目录。
