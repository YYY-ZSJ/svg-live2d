# 原生绘片覆盖与原画拾取

Studio 的局部拾取、视觉分析输入和遮挡测量现在共用相同的绘片观测。把目标暂着成黑白后，只测它在整幅画中实际贡献的颜色。纯色保留 CSS 颜色中的 alpha，线性和径向渐变沿用作者的坐标、变换和每个色标的透明度。需要过滤器的对象在自身坐标系中计算可视范围。源 SVG 与原图的 RGB、alpha 均可独立读取。[SVG 渐变和模板](https://www.w3.org/TR/SVG2/pservers.html#PaintServerTemplates) · [滤镜区域坐标](https://www.w3.org/TR/filter-effects-1/#FilterElement)

用 `c0112e0` 和修复后的相同相机测量。表中“漏掉”指独立对照贡献至少 212/255、主导绘片 ID 却未命中的像素。“边缘超差”统计贡献误差大于 2/255 的所有像素。

| 源绘片 | 强贡献像素 | 漏掉，修复前 → 后 | 边缘超差，修复前 → 后 |
| --- | ---: | ---: | ---: |
| 嵌套平移下的渐变色块（含孔） | 980 | 980 → 0 | 5,432 → 0 |
| 高度为零的几何路径，渐变描边 | 175 | 175 → 0 | 1,020 → 0 |
| 继承色标与透明度的径向渐变 | 386 | 0 → 0 | 0 → 0 |
| 原作者 Schoolgirl 的旋转渐变绘片 `path12691` | 460 | 460 → 0 | 831 → 0 |

三个夹具上最终贡献值最大误差为 0，原作者绘片为 2/255。原画独立参考只修改颜料的 RGB，保留几何、遮挡、描边及透明度。此处检验源件身份，材质和人体类别仍由独立实验评价。[旧观测](before.json) · [新观测](after.json)

实际 `source-samples` 入口另测了三个位置。15% 红罩叠蓝底由误选薄罩改为选中蓝底，50% 混色由误选薄罩改为待核对，零高绘线由误选底色改为选中原线。前后三点的画色、整图 alpha 摘要和源图指纹相同。[旧拾取](sample-before.json) · [新拾取](sample-after.json)

```powershell
python -B -X utf8 studio/test_native_gradient_planes.py ./gradient-before.json --prior-probe c0112e0
python -B -X utf8 studio/test_native_gradient_planes.py ./gradient-after.json
python -B -X utf8 studio/test_source_samples.py
python -B -X utf8 studio/test_material_orders.py
python -B -X utf8 studio/verify_native_surface_spans.py ./native-surface-regression
```
