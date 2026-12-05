# 被手挡住的两段发丝能否接对

新增以手指间的可见空隙排除错连的对照。在事先冻结的独立作者 JZA 上，96 像素内从 7 对 4 错变为 7 对 2 错，仍漏 6 对。[输入、四组评分、真实工程与回放](jza-holdout/README.md)

现有 SVG 可能已经画好手后的笔触。Studio 现在能沿源路径的独立子路径测量被遮弧段，并让整笔随同一条曲线运动。完整源笔触和真实剪断版本保留各自的验收结果。[原生笔触与显露对照](native/README.md)

从 paulliu 的原作选取八条连续笔触，用开发角色的真实手形作三种遮挡，再加一个窄条对照。匹配器只看到匿名可见线段、遮挡 alpha 和视窗。各端使用同样的灰色，避免沿笔触颜色直接找回原路径 ID。作者画的隐藏采样单独保存，评分前未提供给两种方法。手形的位置由实验指定，原画和作者已参与研发。这个实验测的是给出可见线段之后的配对能力。原图到可见发丝的识别还需独立评估。[原始笔触及 CC0 来源](../hair-fork-evidence/README.md) · [手形出处](../hair-hand-evidence/README.md) · [输入及计分预登记](protocol.json)

从提交 `eef77b08ad547201aa1f94b54b5f69045eb5283f` 的独立归档运行。距离基线取同一遮挡边缘附近最近的空闲端点。已有方向与顺序方法比较可行的完整配对和放弃配对的代价。新增候选保留两端局部代价接近最优、仍待消歧的配对。距离、方向与画色是轮廓分组的可观察依据。遮挡下的实际笔触在一般单张立绘里依然未知。[轮廓分组的统计研究](https://pubmed.ncbi.nlm.nih.gov/12678582/)

| 遮挡条件 | 作者真实配对 | 最近端点，正确 / 错接 / 漏接 | 顺序法自动接受 | 自动加待选 |
| --- | ---: | --- | --- | --- |
| 窄条 | 5 | 3 / 2 / 2 | 5 / 0 / 0 | 5 / 0 / 0 |
| 手偏左 | 1 | 1 / 4 / 0 | 0 / 1 / 1 | 1 / 2 / 0 |
| 手偏右 | 1 | 0 / 1 / 1 | 0 / 0 / 1 | 0 / 0 / 1 |
| 手偏下 | 0 | 0 / 1 / 0 | 0 / 0 / 0 | 0 / 0 / 0 |

自动接受的 6 个连接里有 5 个正确，对 7 个真实连接的召回为 71.4%。保留其他可行配对后，显示的 8 个候选中有 6 个正确。所有正确配对中，推测三次曲线和隐藏原画采样的双向 Hausdorff 距离为 0.026–0.103 个分析像素。错误和漏接保留在分母。[逐配对结果](first-pass/scores.json)

## 局部制作与回放

打开“结构分析与局部确认”。选择候选，可在原图上查看两段实线、推测的虚线和共用同一端点的其他配对。选发根侧，预览，再“确认并绑定两段”。两张可编辑绘片沿同一条静止曲线弯曲，各自在原绘序显示。撤回会一起移走此决定生成的曲线和材质连接，撤销能恢复。两个相斥的候选不能同时确认。算法漏掉的连线可通过“从可见端点补建续线”，在原图点选两个端点、记录依据，再单独确认。测试中，手偏右的漏接用作者保留的真值辅助选择，计入人工条件。另一次结构分析后仍可查阅和撤回这项决定。

按预登记选择的窄条实例在 500 × 400、±14°、24 fps 下检查 49 帧和三次倒跳。两片共用网格逐点一致，两端姿态下，第一片分别有 326/322 个像素改变超过 8/255，第二片有 159/160 个。固定前件相差 0，静止画面与输入原 SVG 相差 0。单独将被剪去的原笔触加回比较页，至少一帧仍有 4 个像素相差超过 8/255。隐藏曲线控制运动，工程保留原可见笔触，新增色料应走显露检查及补全流程。[可编辑工程](first-pass/reviewed.svgrig.json) · [两秒视频](first-pass/reviewed.mp4) · [两端近景](first-pass/poses.png) · [重开、撤回及逐帧验证](first-pass/checks.json)

```powershell
python -B -X utf8 studio/prepare_continuation_cases.py ./重建输入
python -B -X utf8 studio/score_hair_continuations.py ./续线评分
python -B -X utf8 studio/test_continuation_play.py ./续线回放
node --test studio/test_continuation_history.mjs
node studio/cli.mjs pack ./续线回放/reviewed.svgrig.json ./续线编辑器.html editor
node studio/cli.mjs export-media ./续线回放/reviewed.svgrig.json ./续线.mp4 --width 500 --height 400 --fps 24
```

在候选工程副本上可执行同一组命令。命令端还可以通过 `structure.addContinuation` 提供 `ends`、判断依据 `note`，可选 `handles` 指定两枚原稿坐标控制柄。

```powershell
Copy-Item studio/examples/continuation-evidence/first-pass/candidates.svgrig.json ./续线练习.json
'{"op":"batch","commands":[{"op":"structure.connection","id":"hair/7cf9d088c483e3707834bb17","status":"confirmed","note":"已核对两个可见端点"},{"op":"structure.bindConnection","id":"hair/7cf9d088c483e3707834bb17","root":"part","parameter":"swing"}]}' | node studio/cli.mjs apply ./续线练习.json -
```
