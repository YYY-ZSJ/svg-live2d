# 封存样本 Animegirl

角色由 j4p4n 创作，来源为 Open Clip Art Library，授权为 CC0。保存的是 Commons 2018-06-27 的原始 SVG，字节 SHA-256 为 `666e96bafaa3e694ffac808faff72364b24b4fa8895f33066a05bdd60ad32377`。2026-12-05 在实现本轮自动 SVG 结构候选算法之前登记。使用完整角色测试；本轮算法开发使用鼠耳、粉发和水晶精灵，不用此图调参。[来源与许可](https://commons.wikimedia.org/wiki/File:Animegirl.svg)

评价应分别报告可见归属、置信度/拒判和运动。单张 SVG 中缺乏依据的隐藏轮廓维持未知；如依据本次观察修改算法，下次用新角色做独立检验。

## 首轮回放与下一张封存图

对 Animegirl 取 33 个从原始可见部位判读的点，首版 17 个一致、16 个拒判。另有 3 条手部细线被判作背景，点集没有覆盖这些错误。95 个可绘对象中 73 个为 unknown。指定动作后，自动候选选到了下方裙片，自动轴与局部指定的腰部轴不同，两者姿态 ROI 在 49 帧中单帧最多相差 1178 个像素（通道差大于 2）。同一确认轴上的旧刚性控制和新骨/蒙皮最多相差 1 个通道值。未测量人工修正时间。[同幅回放](first-pass/A-B-C.mp4) · [极限局部](first-pass/A-B-C.png) · [逐点评分](first-pass/results.json)

首版诊断后，Animegirl 转入开发/回归集。为检验粗材质投票能否弥补具体人体部位拒判，先登记 asrafil 的不同角色 Icecat anime girl，字节 SHA-256 为 `9ccb9d81f9fbefa31922b3f26895793f9007f0b42ffe2f9e26aaea89cdd491d6`。其许可为 Open Clip Art Library 的 CC0，测试前未查看本项目模型在此图的输出。[来源与许可](https://commons.wikimedia.org/wiki/File:Icecat_anime_girl.svg)

## 第二轮冻结结果

原角色 33 个可见评测点由 17 个正确、16 个拒判变为 18 个正确、15 个拒判。另一位作者的独立角色 Icecat 上，两种方法都判对 20/34，错误从 3 降到 0，拒判从 11 增到 14。旧版对象读取和当时保存的模型输出已复现这些数据。原始图层未提供隐藏面真值，人工操作工时尚未测量。[旧版逐点记录](material-evidence/initial-id-pass.json)

从裙面与皮肤接触边推断转轴没有带来预期收益。对相同 ±6° 动作，接触轴与指定轴之间的局部峰值差从 1178 像素增加到 1431 像素。工程将接触轴保留为可选证据；默认延用范围轴。选择任一候选都可以保存和撤销。[保留的失败对照](material-evidence/contact-axis-A-B-C.mp4) · [局部与数值](material-evidence/contact-axis-results.json)

## 可见对象的透明度复核

当衣服或头发上有半透明高光时，单次彩色对象图会混入几个对象的 ID。现版将对象编码拆成独立二值通道，按真实覆盖度读取主导图层，在两者接近时拒判。原算法与现版都使用同一帧 RGB。Animegirl 的 33 点上，仅细类投票为 18 对、0 错、15 拒，结合材质为 21 对、0 错、12 拒。Icecat 的 34 点则由 18 对、4 错、12 拒变为 21 对、0 错、13 拒。此时两张图均已参与调试，作为回归集。最新 49 姿态自动裙片与确认轴之间的 ROI 差异峰值为 1167 个像素。[逐点记录](material-evidence/material-comparison.json) · [最终三路回放](material-evidence/final-A-B-C.mp4) · [位图与遮罩实测](material-evidence/live-vision.json)

## 第三位作者

Magicgirl 的图像、评测点与代码摘要先封存，初次推理有 41 点中的 8 点正确。随后在同一图上验证局部确认的颜色建议。两次试验单独保存，便于比较覆盖率和剩余错分。[独立初测与局部确认](third/README.md)
