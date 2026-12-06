# 可见绘片的双解析器材质候选

这一版使用七位已参与开发的作者。输入是两套解析器在当前可见原生绘片的细类票数、画色、位置、尺度和相对于本图脸部的颜色差。工程名、对象 ID 和作者名不进入数值特征。ID 用于把结论交回可编辑对象。看不到绘片或分数低于 0.58 时保留未知，已经确认或拒绝的归属由编辑者掌握。这个步骤只处理可见材质，衣物挂在哪一侧肢体、两件是否接触以及遮挡后的形状另行检查。

训练使用静止参考点和作者等权的正则化多项逻辑回归，叠加固定的细类语义先验。0.58 是开发阈值，输出分数尚未校准成正确概率。评估每次排除一位作者，用其余六位拟合。上游、特征和阈值选择都参考过这七个角色，因此下表属于开发结果。独立作者按既有产品规约另测。[复核规约](../../../../docs/结构验收.md)

| 方法 | 正确点 / 435 | 错误 | 未知 | 作者等权正确 | 作者等权错判 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 自然人解析器 | 143 | 84 | 208 | 33.41% | 18.94% |
| 动漫解析器 | 247 | 100 | 88 | 56.83% | 22.99% |
| 双解析器与画色 | 333 | 27 | 75 | 76.41% | 6.14% |

stilg4r 角色只有 32/60 点正确，低于逐角色 65% 门槛。435 点保留全部拒判，未计真人修正时间。发布权重由七位开发作者共同拟合，SHA-256 为 `a134abde2be500f9fd6794f2cf0c46d50e5b77f5cdfae7694b46d3c685132782`。登记的新作者不参与训练。[逐点分数及每个原始输入的摘要](development.json) · [权重与特征顺序](../../../vision/material-fusion-v1.json)

从仓库根目录运行以下命令。训练使用已配置的本机视觉依赖，按输入 RGB 和上游模型的摘要复用合法缓存。复核用当前 SVG 工程及同一幅原稿的两套可见分类。

```powershell
python -B -X utf8 studio/train_material_fusion.py ./fusion-train
node studio/cli.mjs review-anime ./character.svgrig.json ./candidate.json --fusion
```

本机 Studio 的「复核肢体材质和局部摆轴」提供同一候选操作。HTTP 命令为 `{"op":"structure.animeRefine","fusion":true}`，提交时使用当前工程修订号。草案结果通过 `structure.import` 写入工程。在 wuhon 整图上，文件命令与本机界面产生相同的材质候选。此前确认的人脸保留。选中的原生饰品从未知变为候选，经过局部确认、绑定和保存。独立播放器重开后，9 个姿态的 RGB 与编辑器相同。两个极限的实际画面分别有 979 和 990 个像素的变化大于 8/255。过期原画与冲突的解析器选项均得到错误反馈。[工程](editor/editable-project.zip) · [回放](editor/fusion-replay.png) · [逐帧检查](editor/editor.json)

```powershell
python -B -X utf8 studio/test_material_fusion.py ./fusion-editor
```

本机「从图片生成矢量工程」可以直接勾选双解析器。两套模型都读取原始 RGB 样本，重建的绘制组仍由 SVG 路径组成。工程另存分析时的无损 RGB、区域索引和摘要，供未改原稿的工程在重开后复算。改动绘图或原观察数据时会提示重新分析。wuhon 的 136×192 平面图重建为 391 个可编辑路径、81 个区域，复算的逐件分数完全相同，原稿改色和重开通过。[实际导入与重开检查](editor/raster.json)

```powershell
node studio/cli.mjs analyze-anime ./original.png ./candidate.json --raster-project ./editable.svgrig.json --fusion
python -B -X utf8 studio/test_raster_fusion.py ./raster-fusion
```

后续五位新作者 323 点的首次盲测保留全部错误、拒判、候选选件及回放。原生 SVG 等权正确率为 44.11%，纯 RGB 为 49.77%。[独立作者及所有条件](../../../examples/holdout/material-blind-5/first-pass/README.md)
