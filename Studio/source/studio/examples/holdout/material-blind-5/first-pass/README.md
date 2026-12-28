# 五位新作者的首次材质与绑定实测

参考标注与素材在 `80e7072` 冻结，推理与权重在 `9781c12` 冻结，执行入口在 `e38d5a2` 冻结。五幅整图在原相机下重算白底 RGB，逐一验证原稿和参考摘要，再作三种输入的同条件比较。共 323 个可判点，沿用原规约的逐角色及等权门限。遮挡后真实形状与真人工时均无实测。[登记](../freeze.json) · [指标与混淆矩阵](summary.json)

| 输入和方法 | 等权正确 | 等权错误 | 等权拒判 | 最弱角色正确 |
| --- | ---: | ---: | ---: | ---: |
| 原生 SVG，原先的动漫复核 | 45.67% | 13.84% | 40.49% | 3.70% |
| 原生 SVG，双解析器融合 | 44.11% | 7.75% | 48.14% | 0.00% |
| RGB 矢量重建，原先的动漫复核 | 43.26% | 22.23% | 34.51% | 18.52% |
| RGB 矢量重建，双解析器融合 | 49.77% | 23.94% | 26.29% | 0.00% |

去掉所有对象与祖先的语义名称后，原生可见几何条件逐点得到了相同的分数。纯 RGB 条件仅从像素重建可编辑区域。按登记点进行至多四处局部纠正和画色传播后，扣除被直接纠正的对象，正确率为 32.39%，错判率为 17.73%。不同分母的结果保留在各角色的 `assisted.before` 和 `assisted.after`。这些局部确认由 Codex 按事先记录的位置重放。A 为既有复核，C 为自动融合。B 使用事前选定的单个源绘片及轴，只用于动作参照，完整人工作品和用时仍缺。

| 作者 | 原生融合正确 / 错 / 拒 | 纯 RGB 融合正确 / 错 / 拒 | 自动选件与局部人工动作参照 | 两者极限或中间帧最大的 ROI 差异像素¹ |
| --- | --- | --- | --- | ---: |
| Lovelylovely22 | 0 / 8 / 46 | 0 / 15 / 39 | 无可接受对象 | 3,816 |
| Peileppe | 46 / 3 / 11 | 46 / 9 / 5 | 不同件 | 5,900 |
| cirenovy | 35 / 7 / 29 | 44 / 27 / 0 | 不同件 | 717 |
| Mahua_Sarkar | 43 / 0 / 29 | 51 / 4 / 17 | 不同件 | 494 |
| argumento | 23 / 6 / 37 | 26 / 22 / 18 | 同一件，轴仍有偏差 | 734 |

¹ 固定长边 1024 像素、24 fps、两秒 ±6°，每幅 49 姿态含循环接点。计数条件为与 B 最大 RGB 通道差超过 8/255。19 处已标注的遮挡接触，现有局部结点只在一处找对前后。通用显露、全身绑定和项目完整交付继续保留未通过状态。[Lovelylovely22 回放](lovelylovely22/motion.png) · [Peileppe](peileppe/motion.png) · [cirenovy](cirenovy/motion.png) · [Mahua_Sarkar](mahua-sarkar/motion.png) · [argumento](argumento/motion.png)

从仓库根目录取出登记时的源码运行。脚本检查权重、源码和相机的摘要。需要本地已校验的动漫解析、自然人解析和姿态权重以及 Chrome。

```powershell
$trial = Join-Path $env:TEMP ('svg-blind-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $trial | Out-Null
git archive --format=zip -o "$trial/source.zip" e38d5a2 -- studio
Expand-Archive "$trial/source.zip" "$trial/frozen"
python -B -X utf8 "$trial/frozen/studio/verify_material_fusion_cohort.py" "$trial/frozen/studio/examples/holdout/material-blind-5" "$trial/first-pass"
```

本组自首次结果公开后只作回归用。任何据此修改的方法都应另取未见作者验证。

后续用相同的 323 个坐标单独测量原 SVG 的透明度。38 个点原稿完全透明，全部与登记的背景相符。另 285 个有原画颜料的点，按作者等权，原生融合正确 49.66%、错判 8.87%。若将直接观测的空白与模型预测合并，A 与 C 分别为 57.59%、56.02% 正确。空白读取给两种方法带来的增量相同。首次盲测沿用上表原始分数。[逐点覆盖和分母](../source-coverage.json)

```powershell
python -B -X utf8 studio/verify_material_source_facts.py studio/examples/holdout/material-blind-5 ./source-coverage.json
```
