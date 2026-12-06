# 第二组五位作者的首次回放

五幅原画和 312 个可判点在 `2708c7b` 封存，程序与权重为 `e3b27b4`，评分与样本对应关系在 `7e770c5` 封存。首次运行从该提交独立解包启动。原图、像素、权重、相机、动作和脚本均经摘要校验。[输入与歧义点](../freeze.json) · [推理登记](../algorithm.json) · [全部方法的计数](summary.json)

| 输入与方法 | 正确 | 错判 | 拒判 | 最弱作者正确 |
| --- | ---: | ---: | ---: | ---: |
| 原生绘片，原七作者融合模型 | 52.73% | 19.56% | 27.71% | 16.36% |
| 原生绘片，十二作者邻接模型 | 48.67% | 17.04% | 34.29% | 7.27% |
| 纯 RGB 重建，原七作者融合模型 | 52.28% | 22.11% | 25.61% | 14.55% |
| 纯 RGB 重建，十二作者邻接模型 | 57.80% | 31.46% | 10.74% | 18.18% |

原生输入去掉部件和祖先的语义名称后，两套模型逐点重现原分数。原生邻接模型在 OlKu 上仅判对 4/55。十二作者等权留一时观察到的收益未能在本组重现。既有局部画色传播使用每位四处已登记的确认，扣除直接确认对象后正确率为 39.38%、错判率为 33.50%。OlKu 附近相似画色传播新增 8 个正确、16 个错误。22 个完全透明的原稿点另列为直接观察。所有语义成绩都保留原分母。[按点复核原稿透明度](../source-coverage.json)

| 作者 | 原生邻接正确 / 错 / 拒 | 纯 RGB 邻接正确 / 错 / 拒 | 与参考相同的自动选件 | 相对人工单件参考的最大 ROI 差异像素 |
| --- | --- | --- | --- | ---: |
| mairin | 33 / 17 / 13 | 43 / 20 / 0 | 否 | 1,070 |
| frankes | 31 / 22 / 9 | 35 / 27 / 0 | 是 | 378 |
| anarres | 30 / 13 / 18 | 35 / 11 / 15 | 是 | 5,904 |
| OlKu | 4 / 0 / 51 | 10 / 29 / 16 | 否 | 3,740 |
| barnheartowl | 60 / 1 / 10 | 63 / 8 / 0 | 否 | 130 |

每位使用相同的两秒 ±6° 动作、长边 1024 和 49 个采样姿态。ROI 差异按最大 RGB 通道超过 8/255 计数。自动选到同一源件的两位仍有转轴误差。用于自动结构的交界预测在 19 个登记位置找对 0 处。每幅图的 `result.json` 均有三种输入、修正前后、混淆表与全部 49 个姿态的数值。也可直接查看五组极限回放。[mairin](mairin/motion.png) · [frankes](frankes/motion.png) · [anarres](anarres/motion.png) · [OlKu](olku/motion.png) · [barnheartowl](barnheartowl/motion.png)

```powershell
$trial = Join-Path $env:TEMP ('svg-contacts-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $trial | Out-Null
git archive --format=zip -o "$trial/source.zip" 7e770c5 -- studio
Expand-Archive "$trial/source.zip" "$trial/frozen"
$cohort = "$trial/frozen/studio/examples/holdout/material-blind-5b"
python -B -X utf8 "$trial/frozen/studio/verify_material_fusion_cohort.py" $cohort "$trial/first-pass" --algorithm "$cohort/algorithm.json"
```

G02、G03、G04 保留待验收。此后这五位作者用作开发和回归。真人修正用时及隐藏几何真值均未采集。
