# 五作者局部动作的交叉制作测评

作业从原始 SVG 导入的空绑定工程开始。每位操作者制作相同的五个局部动作，分四个条件重复。三个匿名代号共 60 份作业，每一轮轮换角色与条件。每个动作固定为两秒循环，主参数名 `registered-sway`，范围 −6° 至 +6°，依次在 0、0.5、1、1.5、2 秒到达 0、+6、0、−6、0。起始工程没有参考答案中的源件或转轴标注。题面给出目标材质、可观察区域和取景尺寸。[作者、原画及许可](examples/holdout/cohort-5/README.md) · [总体验收规约](../docs/结构验收.md)

在仓库根生成作业包。打开包内的 `editor.html`，从“修正工时与验收日志”载入本人的下一份作业 JSON，选择实际的操作方式并开始计时。然后用编辑器“打开”载入作业指定的 `start/角色.svgrig.json`。同一页面持续记录到成品复核结束。

```powershell
python -B -X utf8 studio/review_study.py prepare ./五作者作业 --operators P01 P02 P03
```

- 基线使用冻结的细部标签分支。全自动与局部确认均用相同的材质投票分支。保持计时运行，在有离线视觉权重的本机执行下列生成命令，再用同一编辑器打开输出的 `draft.svgrig.json`。程序使用原稿产生候选、选件和绑定，另保存推理用时。作业号见下载的任务或 `schedule.json`。
- 局部确认条件可修正最多四个不同来源对象。相同对象上的多次判断、按钮操作及撤销保留在原日志中。完整人工条件在原稿上直接制作与绑定这个动作。基线和全自动条件应直接复核输出。
- 在两端、回程和接点核对画面。保存最终工程，填写验收依据后点击“记录达标”或“记录未达标”，再下载日志。等待推理、复核和撤销均计入工时。离开工位可以暂停，暂停期间发生的编辑另有记录。失败和未完成也提交。
- 为每份作业建立 `交回/作业号/`。将日志命名为 `log.json`，最终工程命名为 `project.svgrig.json`。使用过推理的条件将本次的 `inference.json` 一并放入。离线包可编辑、记录工时和下载结果。实际模型推理及独立评分使用仓库源码和本机依赖。

```powershell
python -B -X utf8 studio/review_study.py infer ./五作者作业 P01-01-allorge-baseline ./本次推理
python -B -X utf8 studio/score_review_motion.py ./五作者作业 P01-01-allorge-baseline ./交回/P01-01-allorge-baseline/project.svgrig.json ./交回/P01-01-allorge-baseline/quality.json
python -B -X utf8 studio/report_review_study.py ./五作者作业 ./交回 ./工时报告.json
```

评分器单独读取已冻结的 B 参考工程。它用长边 1,024 像素采样 49 帧，核对两秒参数时序、两端实际运动、静止图和循环接点。局部成品检查要求 ROI 与全图上最大预乘通道差超过 8/255 的面积均至多 1%，中性画面和接点相同，并在两个极限都看到登记区域内的预期运动。原图没有给出隐藏面真值，另需按结构验收规约评估完整成品。

汇总保留缺交、未完成、成品失败、自动化操作和实际真人操作。每个“操作者 × 角色”配对比较达到相同局部成品标准后的完整人工和少量确认时间。缺少配对或有效操作者不足时，该项完整结论为空。未登记提交目录单列，不补入有利结果。机器演练的用时只检验工具。[逐案例原始四十九帧参照](examples/holdout/cohort-5/first-pass/README.md)
# 原画参考点复核

在 Studio 打开待验角色的原始 SVG，展开“原画参考点复核”。同时选择该角色的 `reference.json` 和 `original.png`。编辑器核对当前工程的源 SHA-256、画幅和原画 RGB 摘要，随后显示各材质点、动作根端、窗口及未评分的歧义点。可以按一类查看，导出当前可见标注为独立 SVG。切换原稿时清空参考视图。参考点只供这个观察窗口使用。

程序化观察与界面共用 `await studio.assessment.referenceView(reference, pngBlob)`，返回可检查和序列化的 SVG 元素。输入示例见[五作者登记](examples/holdout/material-blind-5/README.md)。断网编辑器中可运行 `python -B -X utf8 studio/test_reference_review.py -v`，覆盖图层筛选、像素摘要不匹配及工程切换。
