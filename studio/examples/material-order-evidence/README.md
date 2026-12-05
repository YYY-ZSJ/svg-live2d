# 同材质绘图临时移除后的可见遮挡

[双层袖口可编辑工程](layered-cuff/editable.svgrig.json)包含前后一致的袖面、同轮廓印花、皮肤和第三件遮挡。只移除单一路径会漏掉袖面前后的关系。按当前衣料归属一起移开两件后，找到左侧前后接触；右侧有另一块不透明材料夹在两层之间，系统保留拒判。四件的材质为人工确认。命令与浏览器在关闭、重开、确认、撤回和修改材质后的失效均已实际检查。[观测数据](layered-cuff/measurement.json) · [浏览器记录](layered-cuff/checks.json)

五位此前登记并已用于开发的作者共 18 个已知前后接点。取相同原图、长边 640、原登记的 14 像素圆域，在区域内按不同材质方向计数。两个新条件使用同一次自动动漫解析和独立人体材质复核。自动推理看不到登记接点和正确材质。历史三方交点法找到 0/18。相同类别下分别移开单一源绘图找到 1/18，预期盘内提出一个方向，正确一个；按材质成组移除找到 2/18，盘内提出三个方向，正确两个。盘外区域未逐一标注。18 个参考都是正例，不提供对未知接触的全图精度。[各作者计数](development/summary.json)

按当前分类，6 处参考位置没有足够的前件可见贡献、4 处没有足够的后件贡献；6 处在邻近边界去掉指定类时，实际显色增量或相连面积不足。每例保存所有行区间、推断归属、拒判和逐区观测，供再次核查来源。新动作下的深度和缺失的隐藏画稿仍需独立依据。

| 作者 | 原图登记区域 | 逐点归属、方向和未通过原因 |
| --- | --- | --- |
| Lionel Allorge | [原图](development/allorge/regions.png) | [数值](development/allorge/scored.json) |
| Bogdan | [原图](development/bogdan/regions.png) | [数值](development/bogdan/scored.json) |
| Niabot | [原图](development/niabot/regions.png) | [数值](development/niabot/scored.json) |
| seyer8 | [原图](development/seyer8/regions.png) | [数值](development/seyer8/scored.json) |
| stilg4r | [原图](development/stilg4r/regions.png) | [数值](development/stilg4r/scored.json) |

程序、成果与各原图的再发布条件分别见[运行说明](../../structure-native-orders.md)和[原作者、出处与许可](../holdout/cohort-5/README.md)。

```powershell
python -B -X utf8 studio/verify_material_orders.py ./五作者材质遮挡
```
