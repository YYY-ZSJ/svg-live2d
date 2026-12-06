# 原生绘片相邻边界与可见材质

在白底原画的同一分辨率上，用八次 ID 绘制读取每个可判像素的源对象。两个不同绘片水平或垂直相接时，各按接触像素边数累计对方的六类材质票数。透明区、无法辨认来源的像素和同一绘片内部均跳过。累计票与原有解析器分值、画色、几何共同拟合。相接只能作为材质候选的依据，归属、运动继承和绘制顺序仍分别记录。已有确认和拒绝优先于新建议。[实现](../../../vision_paint_contacts.py)

12 位开发作者含已公开首测失败的五位，共 758 个标注点，其中 656 个可定位到有特征的绘片。对每位作者，训练和标准化都只读取另外 11 位作者的标注。相同训练集、阈值 0.58 和画面下，逐作者等权正确率由 62.21% 升至 63.56%，错判率由 7.14% 降至 6.89%。Lovelylovely22 仍为 0/54 正确。逐点原始错误保留，G02 继续待验收。[开发逐点与计数](development.json)

在本机 Studio 的结构分析中启用材质融合，再在「材质依据」选择「绘片及相邻边界」。原生 SVG 和点阵矢量重建都支持这一选项。实时命令使用 `{"op":"structure.animeRefine","fusion":"adjacent"}`，点阵导入使用 `structure.fromRaster` 的同名选项。默认模式和已保存的既有决定可继续使用。

```powershell
python -B -X utf8 studio/train_material_contacts.py ./contact-training
node studio/cli.mjs review-anime ./character.svgrig.json ./candidates.json --adjacent-paints
python -B -X utf8 studio/test_material_fusion.py ./contact-editor --adjacent-paints
```

训练需本机已有可校验的 See-through、自然人解析与姿态权重，以及 Chromium。邻接计算只依赖这些既有输入和 NumPy。图像分割中利用空间与画色关系有成熟工作，本实现按原生 SVG 可见绘片计数，编辑器继续保存源路径。[关于空间与画色的参考](https://proceedings.neurips.cc/paper/2011/hash/beda24c1e1b46055dff2c39c98fd6fc1-Abstract.html)
