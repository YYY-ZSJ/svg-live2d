# Wikipe-tan 独立输入

原画作者为 Kasuga，矢量重绘为 Editor at Large。这里采用 CC BY-SA 3.0，由 Wikimedia Commons 获取作者原始 SVG。随附原文件未修改；相关图像、派生工程及改动采用同一署名与相同方式共享许可。此前工程与已有研究记录未出现这个角色。视觉标注者为 Codex，观察了原图，标注时未查看识别结果。此例属于单一作者组合的一个角色。[原图、作者与许可](https://commons.wikimedia.org/wiki/File:Wikipe-tan_full_length.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)

坐标与画幅、材质判断、固定动作和局部 ROI 见 [reference.json](reference.json)。点级实验沿用 `verify_holdout.py`，保留基线评分器对未知背景的拒判口径。按原 SVG 颜色和对象编码匹配可见目标；不能计作从 RGB 单独推断了原有分层。所有正式对照从同一注册输入开始，人工组和轴的回放另列。

## 首次运行与失败记录

输入登记提交为 `740a5d2`。以下是该角色第一次运行识别器的原始结果。

| 方法 | 正确 | 错误 | 拒判 | 总点数 |
| --- | ---: | ---: | ---: | ---: |
| 细分类 | 27 | 13 | 22 | 62 |
| 材质投票 | 35 | 2 | 25 | 62 |

材质投票正确率 35/62（56.45%），低于预登记的单角色 65% 门槛。没有产生饰品候选，自动条件无法为指定发饰建骨。背景点沿用旧评分的拒判口径；每个类别均保留逐点记录。

| 可见材质 | 正确 | 错误 | 拒判 |
| --- | ---: | ---: | ---: |
| hair | 9 | 0 | 5 |
| face | 6 | 0 | 2 |
| skin | 3 | 0 | 4 |
| clothing | 17 | 0 | 1 |
| accessory | 0 | 2 | 7 |
| background | 0 | 0 | 6 |

人工依据是原 SVG 中的发饰组和原画判读的转轴。实际在界面创建控制映射、修改现有路径填色、撤销、重做、保存并关闭。重开编辑器和独立播放器后，对照原 SVG 的原生旋转。49 个姿态的两个入口 RGB 最大差 0；与独立原生旋转相比，单帧最多 4 个像素的通道差大于 2，最大通道差 4。原画隐藏面、人工操作时间与其余独立作者仍待验收。[首次推理原始结果](first-pass/score.json) · [可编辑工程](replay/wikipe.svgrig.json) · [极限帧](replay/extremes.png) · [工作流记录](replay/workflow.json)

```powershell
python -B -X utf8 studio/verify_holdout.py "$env:TEMP/wikipe-first" --case studio/examples/holdout/wikipe
python -B -X utf8 studio/examples/holdout/wikipe/check_workflow.py "$env:TEMP/wikipe-replay"
```

## 漏识别后的局部确认

从同一原稿重新执行识别后，饰品候选仍为 0。通过图层树选择原有饰品组，在界面指定归属和两个轴端点，预览、应用、撤销、重做，并在改色后保存重开。固定 24 fps 的 4 秒全程含接点共 97 帧，局部确认组与完全手工绑定组的逐帧 RGB 最大差为 0。一次局部确认直接覆盖该发饰。操作者为 Codex；真人工时为空。[归属与逐帧结果](replay/review.json) · [四个关键时刻](replay/review-poses.png)

```powershell
python -B -X utf8 studio/examples/holdout/wikipe/review_omission.py "$env:TEMP/wikipe-reviewed"
```
