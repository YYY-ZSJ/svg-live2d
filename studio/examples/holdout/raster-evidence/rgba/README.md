# 透明像素到可编辑的 SVG 路径

原图是 Larry Ewing（lewing@isc.tamu.edu）使用 The GIMP 绘制的 Tux。保留原作者署名及许可说明。原图、两个输出尺寸和通过条件在运行重建前登记。缩小尺寸仍是同一角色。[原作与使用许可](https://commons.wikimedia.org/wiki/File:Tux.png) · [原始文件](Tux.png) · [登记](registration.json)

旧版把用于语义识别的白底 RGB 也作为画稿颜色，造成透明空隙变成白色路径。现在只给有覆盖的像素建立几何，按原稿色调和 8 位覆盖率写入填充与透明度。模型判断的材质仍标记为候选。两秒角色绑定、隐藏几何和人体材质准确率不属于这项位图保真测试。

| 实际画面 | 旧版 alpha 有差异的像素 | 当前 alpha 有差异的像素 | 当前可见像素预乘 RGB 平均通道差 | 可编辑路径 |
| --- | ---: | ---: | ---: | ---: |
| 265×314 原图 | 40,180 | 0 | 0.6341 / 255 | 948 |
| 132×157 缩小图 | 10,748 | 0 | 1.8739 / 255 | 1,152 |

原图由本机 Studio 的文件选择入口导入。两幅图分别改色、撤销、重做、保存，再由独立播放器重开，RGBA 输出逐像素一致。全透明图产生空画幅。另用多色、带孔、含 256 级透明度的受控图验证透明度，全部像素一致。之前的不透明角色也重新做了原稿、改色和绑定回放。[可编辑工程](replay/editable.svgrig.json) · [同底色的旧版、原图、当前版本](replay/comparison.png) · [输出统计](replay/checks.json) · [不透明角色对照](replay/opaque-control.json)

从仓库根目录运行，使用已安装的本地结构解析器、Chrome 和 Git 中冻结的旧实现。

```powershell
python -B -X utf8 studio/test_raster_alpha.py ./rgba-replay
python -B -X utf8 studio/verify_raster.py ./opaque-control
```
