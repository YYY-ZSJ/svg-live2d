# 局部显露回归

曲边和直边条件均使用 `studio/test_exposure.py` 生成的受控原生 SVG。两种条件各有一份完整后件作为隐藏几何真值，另各有一份完整几何被蒙版裁去的混淆对照。A、B、C 使用同一前后件动作、相机及分辨率。两个视频都是 24 fps、48 帧、2 秒。粉发数据来自已用于调参的角色，这次仅采样工程内原有裙摆动作。[曲边回放](curved.mp4) · [直边回放](straight.mp4) · [粉发工程](../pink-costume.svgrig.json)

| 条件 | 关键局部 | 数值与逐帧结果 |
| --- | --- | --- |
| 曲边缺口，原渐变材质 | [同帧 A/B/C 对照](curved.png) | [逐帧误差与分类](curved.json) |
| 直边缺口，原渐变材质 | [同帧 A/B/C 对照](straight.png) | [逐帧误差与分类](straight.json) |
| 非线性后衣片，原渐变材质 | [同帧三栏](mesh.png) · [48 帧回放](mesh.mp4) | [坐标、分类和逐帧差异](mesh.json) · [可编辑补片](mesh.svgrig.json) |
| 粉发裙边，完整大腿 | [接触区域及采样范围](../../exposure-pink.json) | [九个姿态的实际 SVG alpha](pink.json) |
| 两位独立作者的完整衣袖与围巾 | [原作、预登记和回放](cloth/README.md) | [渐透明衣褶](cloth/sleeve.json) · [衣纹边的位置](cloth/scarf.json) |

打开曲边条件下保存的工程，可选中 `garment-contact-completion` 继续改轮廓。`exposures` 记录确认说明、采样条件和推定来源。受控试件和素材由验收脚本生成。粉发原图及裙腿归属使用现有工程中的作者记录。[可编辑补片工程](curved.svgrig.json) · [源采样与复现说明](../../exposure.md)

在仓库根目录运行以下命令可重新生成各组证据。

```powershell
python -X utf8 studio/test_exposure.py ./显露验收/曲边
python -X utf8 studio/test_exposure.py ./显露验收/直边 --shape straight
python -X utf8 studio/test_exposure.py ./显露验收/网格 --shape mesh
python -X utf8 studio/exposure.py studio/examples/pink-costume.svgrig.json studio/exposure-pink.json ./显露验收/粉发.json
```
