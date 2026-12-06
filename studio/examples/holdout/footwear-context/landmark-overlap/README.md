# 在原画上核对重合的踝点

Studio 在「肢体归属与随骨绑定 → 在原画上确认关节或取局部观察点」中显示鞋面复核所用的原始踝点。模型的观测保留来源、取景尺寸和置信度。保存局部确认、撤销、重做或重开工程后，仍能区分原观测和作者的位置。两个踝点相隔不超过一个取景像素时，鞋面复核提示侧别重合，暂停从这对坐标派生单侧鞋轴和双侧运动分区。存在投影重叠的姿态需要结合原画判断。[预登记条件和两幅原稿](protocol.json)

GDJ《Cartoon Child 2》的左右踝原始预测完全重合，落在画面右手附近。两踝分别距预先指定的足踝参照 278.70、236.16 像素。Studio 显示这个问题；在完整画面上校正两处后，两踝相距 83.00 像素。该阶段仍有一个明确失败：重新分析后，双脚都被误判为同侧正确的**鞋**。原生绘片实际连续覆盖光脚和小腿，较准确的关节位置并未解决材质误判。[GDJ 原始观测与校正后各阶段](results/gdj/result.json) · [可编辑工程](results/gdj/editable.zip)

bc78《Boy》是首测前登记的不同来源。原画人物倾斜，踝关节被黑靴遮住，事先按两处靴筒折向脚面的轮廓给定近似转轴。相同模型在长边 640 的原画预测两踝相距 144.96 像素，分别距人物右、左参考点 13.27、3.15 像素。两点均在登记的对角线 4% 范围内。重合诊断没有触发，左靴仍判为鞋、右靴继续待确认。校正两个靴内转轴后，材质结果同前。此例支持重合提示的对照，靴内真实关节仍为未知。[原作品](https://openclipart.org/detail/182844/boy) · [可见原稿与开放授权](https://openclipart.org/share) · [逐项结果](results/bc78/result.json)

两幅图均实测原画上的模型点、两次局部确认、撤销／重做、保存、独立离线重开和再次测量；重新测量后各保留原模型位置和校正依据。测试每幅使用两次脚本化的人工标注，真人耗时留空。该阶段两份压缩工程保留重测后的真实材质判断，GDJ 的错误也保留其中。

```powershell
python -B -X utf8 studio/verify_footwear_landmarks.py "$env:TEMP\ankle-overlap"
python -B -X utf8 studio/test_footwear_decisions.py
node --test studio/test_footwear_binding.mjs studio/test_skin_regions.mjs
```
