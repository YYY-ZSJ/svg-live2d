# 在原画上核对重合的踝点

Studio 在「肢体归属与随骨绑定 → 在原画上确认关节或取局部观察点」中显示鞋面复核所用的原始踝点。模型的观测保留来源、取景尺寸和置信度。保存局部确认、撤销、重做或重开工程后，仍能区分原观测和作者的位置。两个踝点相隔不超过一个取景像素时，鞋面复核提示侧别重合，暂停从这对坐标派生单侧鞋轴和双侧运动分区。存在投影重叠的姿态需要结合原画判断。[预登记条件和两幅原稿](protocol.json)

GDJ《Cartoon Child 2》的左右踝原始预测完全重合，落在画面右手附近。两踝分别距预先指定的足踝参照 278.70、236.16 像素。Studio 显示这个问题；在完整画面上校正两处后，两踝相距 83.00 像素。该阶段仍有一个明确失败：重新分析后，双脚都被误判为同侧正确的**鞋**。原生绘片实际连续覆盖光脚和小腿，较准确的关节位置并未解决材质误判。[GDJ 原始观测与校正后各阶段](results/gdj/result.json) · [可编辑工程](results/gdj/editable.zip)

bc78《Boy》是首测前登记的不同来源。原画人物倾斜，踝关节被黑靴遮住，事先按两处靴筒折向脚面的轮廓给定近似转轴。相同模型在长边 640 的原画预测两踝相距 144.96 像素，分别距人物右、左参考点 13.27、3.15 像素。两点均在登记的对角线 4% 范围内。重合诊断没有触发，左靴仍判为鞋、右靴继续待确认。校正两个靴内转轴后，材质结果同前。此例支持重合提示的对照，靴内真实关节仍为未知。[原作品](https://openclipart.org/detail/182844/boy) · [可见原稿与开放授权](https://openclipart.org/share) · [逐项结果](results/bc78/result.json)

两幅图均实测原画上的模型点、两次局部确认、撤销／重做、保存、独立离线重开和再次测量；重新测量后各保留原模型位置和校正依据。测试每幅使用两次脚本化的人工标注，真人耗时留空。该阶段两份压缩工程保留重测后的真实材质判断，GDJ 的错误也保留其中。

## 校正后复核肤色与实际运动

在 GDJ 已校正双踝的工程上，没有一片手部或脸部的自动上肢投票同时达到两次取景的 65%。Studio 的「核对原画中相同画色的表面」列出三个原生单绘片，分别命中脸与两条手臂。每项标出一个实际可见像素、源 ID、可见面积及 ΔE76。三个绘片的色差均为 0。只展示这些选择时，所有材料与侧别判断都和归档的旧工程相同。[输入和候选规则](color-review/protocol.json)

作者在真实 Studio 里选择原稿右侧手掌 `native-path-20` 并确认皮肤，随后重新复核。两块脚部绘片都回到待定，错误鞋轴撤去。这个过程中另有两处已确认的踝点。bc78 的黑靴没有给出肤色参照，原属侧和材质结果同前。界面已实测撤销、重做、下载与离线重开。[可见手掌的原画标记](color-review/results/source-witness.png) · [两例的候选和逐阶段实测](color-review/results/gdj.json)

再由作者分别确认 GDJ 的两块足部皮肤并设置人物右足的固定边。原生右脚与小腿共用一条路径。完整人物以相同画幅、2 秒、±8° 回放 25 帧；整片刚性转动时，上身、小腿与对侧脚的保护窗口最多出现 165 个通道差超过 8 的像素。启用局部权重后该数为 0，登记的足部窗口全部 25 帧均无通道差超过 8 的像素，独立极限 SVG 与播放器的最大通道差为 0。登记的手、双脚、两踝与固定边均为人工输入。当前结果限于此图和动作。[固定条件](color-review/motion.json) · [局部回放](color-review/results/motion.png) · [可编辑工程与极限 SVG](color-review/results/editable.zip)

```powershell
python -B -X utf8 studio/verify_footwear_landmarks.py "$env:TEMP\ankle-overlap"
python -B -X utf8 studio/verify_footwear_color_review.py "$env:TEMP\foot-color-review"
python -B -X utf8 studio/test_footwear_decisions.py
node --test studio/test_footwear_binding.mjs studio/test_skin_regions.mjs
```
