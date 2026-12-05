# 单独绘制的发线如何跟随填色

doodleguy 和 spevi 在前一次首测中都选中了发束填色。转动填色以后，独立绘制的黑线依旧留在静止位置。本次将两人作为已见回归样本，保留原登记动作、参考转轴、画幅和视区。原 SVG、作者与许可记录随原数据发布。[原登记与许可](../../../examples/holdout/material-axis-2/README.md)

| 已见角色 | 只动填色 A | 自动整件建议 C | 人工选源笔触，使用边缘截面 D | 人工圈定线段和核对层 E |
|---|---:|---:|---:|---:|
| doodleguy | 6.290 px，129 | 6.290 px，129 | 0.000 px，0 | 0.000 px，0 |
| spevi | 3.420 px，160 | 3.420 px，160 | 0.947 px，34 | 0.128 px，4 |

每格为平均距离，以及距离超过 2 px 的观测数。每个角色有 7 个局部人工标注点，在 49 个姿态下各测量 343 次。每帧在相同姿态下临时隐藏对应的原笔触，将 RGB 变化超过 12 的位置记作该笔触实际贡献的像素。计算标注点随登记转轴运动后的预期位置到最近贡献像素的距离。落在任一贡献像素内即为零，有宽度的线条内部无法靠此指标区分亚像素偏移。[逐帧结果与负例坐标](doodleguy/frames.json) · [spevi 逐帧结果](spevi/frames.json)

- **A 与 C** 使用相同的填色、轴和 2 秒循环。C 只接入达到整件条件的独立线稿。两张真图的主要黑线都跨越所选部件，程序拒绝整件随动，C 因此保留 A 的破绽。夹具中的独立轮廓可通过整件条件。
- **D** 由人确认线稿对象。程序根据原画轮廓、两件的实际遮挡贡献及笔宽圈定局部。在 doodleguy 的发束与耳线接壤处，D 的范围还会带进耳线的一小段。七个发线点与五个固定耳线点都没有充分覆盖这个交界，放大图可以直接看到。
- **E** 对应人工确认结构条件。doodleguy 的头发、耳朵和全身轮廓都画在同一条 16 段实填路径 `path2996` 上。在靠耳朵的一侧沿发线圈选，保留其余笔触。spevi 确认两条黑线、三个窄的橙色片段，以及另一层与主体高度重合的同色填料。两件填料各有 99.1% 和 86.7% 的面积与对方重合，单独测量原件证实叠绘，运动归属由人确认。所有选择和编辑轮廓均保存在 E 工程。[doodleguy 圈选](doodleguy/review-region.json) · [spevi 圈选](spevi/review-region.json)

动作幅度为 ±6°，摄像机长边为 1024 px，正常、两端极限及循环接点均已实际播放。两个角色的中性帧与 A 完全一致，首末帧 RGB 完全一致。登记的脸部、下身和袖口保护区在该循环中均有 0 个 RGB 变化超过 8 的像素。E 仍有未解决的画面问题。doodleguy 头发移开后能看到原稿没有绘制的脸和发根间隙。spevi 的发梢附近仍有独立的短阴影和边线留在原位，4 次线心偏差超过 2 px。局部可见的原画不足以还原被挡住的真实形状。本次没有记录人工实际操作时间。

| 回放与可编辑交付 | doodleguy | spevi |
|---|---|---|
| A、C、D、E 的极限帧 | [查看](doodleguy/extremes.png) | [查看](spevi/extremes.png) |
| 同帧循环，左 A、右 E | [播放](doodleguy/comparison.gif) | [播放](spevi/comparison.gif) |
| 全轮廓候选及两向消融数 | [测量](doodleguy/native-evidence.json) | [测量](spevi/native-evidence.json) |

两个可编辑 E 工程可以在离线 Studio 中打开。夹具覆盖嵌套变换、渐变、独立线条、跨部件复合线、与轮廓相交的独立袖缝、曲线和两骨加权网格。两类材质映射在 6 个姿态的共享顶点误差均为 0 px，撤销、重做及保存重开的比较帧逐像素一致。另测改动主体骨权重后，整条线与局部实例的世界变换会一起更新。[工程压缩包](editable.zip) · [共享映射与界面结果](binding-check.json) · [实际编辑器](editor.png)

## 复现

以下命令在仓库根目录运行，需要本机 Chrome、既有 Python 图像测试环境和 Node。两项试验都使用本地原始 SVG。

```powershell
python -B -X utf8 studio/verify_ink_companions.py results/ink-motion
python -B -X utf8 studio/test_ink_companion_binding.py results/ink-binding
python -B -X utf8 studio/test_capability_surfaces.py
```
