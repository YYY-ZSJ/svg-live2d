# 前件两侧的原生 SVG 笔触

在本地 Studio 打开完整角色，展开「检查遮挡下的原生笔触」，选取挡在前面的对象，点击「从前件两侧的原稿端点寻找配对」。Studio 按当前取景测量前件的实际 alpha，查找后方独立的开放描边，再分别移除每一条候选路径，比较它对成品的像素贡献。只有可见端部附近连续贡献至少 4 个分析像素，才会送入配对器。既有匹配器沿推测曲线检查同一段连续遮挡，并给出得分较好的配对和其他可选关系。

结构面板可以查看两端原稿、隐藏段的推测曲线，选择发根侧，预览并「确认两片为发纹并绑定」。两个源 path 保持独立，可在同一个原稿坐标系里随曲线运动。选择前件属于操作输入，端点位置来自原 SVG，配对与隐藏走向属于算法推测，发纹归属和采用哪一对属于局部复核。复核结果、原稿指纹、描边与源坐标的对应保存在工程中。修改原稿后可重新测量。原件带有填色、是闭合轮廓、含多个子路径或使用难以独立测量的滤镜时，检查会列出不能判断的原因。隐藏段的绘色仍需单独处理。

## 冻结实验

先登记输入、前件、测试作品、三个切分位置、配对阈值和动作，再运行配对。实际输入只有完整 SVG、操作者选定的前件和分辨率。四个 JZA 画面沿用已有的 13 对原笔触真值。OpenMoji 卷发头像是本次发丝任务的新角色，用三个圆形前件挡住原生卷发外缘。仓库的肢体归属研究曾使用此图库的其他作品，本次独立性以角色为单位。作者原始完整线条仅用于制备输入和事后评分。预登记门槛为正确召回至少 80%，且接受的配对中错误最多占 8%。[固定协议](protocol.json) · [JZA 整图纯 RGB 基线](../jza-holdout/full-result/scores.json) · [已有 OpenMoji 肢体研究](../../limb-ownership/README.md)

| 完整原画 | 自动选出的正确 / 错误 / 遗漏 | 加入所有待选后的正确 / 错误 / 遗漏 |
| --- | --- | --- |
| JZA，4 个前件 | 8 / 1 / 5 | 10 / 6 / 3 |
| OpenMoji，3 个前件 | 1 / 0 / 2 | 1 / 0 / 2 |

两组均低于预登记门槛。作为阴性对照，另外把与背景同色的开放笔触放入独立角色，算法以实际成品贡献为零拒绝了这些端点。评分包括所有错误候选。两幅角色的演示各采用一对照作者原稿核过的候选，未测真人修正时间。[完整结果](results/scores.json) · [本地编辑器、保存重开与旧结果拒收](results/editor-service.json)

两份工程都已加入两秒的 ±14° 循环。原始取景、默认姿态、动起来的两条线、实心前件、共同材料网格、循环接点及三次倒跳分别核对。逐帧的 `missingPaintPixelsOver8` 记录与加入原作者隐藏墨线的参照之间的可见像素差，反映在当前动作下还缺多少绘色。[JZA 可编辑工程](results/jza/reviewed.svgrig.json) · [JZA 回放](results/jza/replay.mp4) · [JZA 逐帧记录](results/jza/checks.json) · [OpenMoji 可编辑工程](results/openmoji/reviewed.svgrig.json) · [OpenMoji 回放](results/openmoji/replay.mp4) · [OpenMoji 逐帧记录](results/openmoji/checks.json)

两例的默认姿态与输入逐像素相同，循环接点和实心前件的最大通道误差都是 0。JZA 和 OpenMoji 对照作者隐藏墨线，最多仍有 12 和 153 个像素相差超过 8/255。**OpenMoji 的整体材质在极限姿态未通过。** 黑色卷发外轮廓跟随曲线，独立的橙色发块仍在原位。576 × 576 的同视角下，可见黑线到原色块的最远距离由静止的 13.42 px 增至 43.01 px。以原描边半宽 8 px 加 1 px 抗锯齿余量测量，1.5 秒处新增 6,950 个越界墨线像素。该项为看过回放后的诊断，自动材质归属仍待验证。[正负极限姿态](results/openmoji/poses.png) · [原色块与墨线的实际测量](results/openmoji/material-check.json)

在仓库根目录复算，使用新的输出目录。第一组命令构造独立测试、核对七个整图输入并记录推断。第二组展示在已有工程中取得一份候选并送入统一命令接口，`front` 替换为该工程前件的真实 ID。可用 `node studio/cli.mjs serve 工程.json 0` 启动本地 Studio。

```powershell
python -B -X utf8 studio/verify_native_pairs.py ./原生笔触验证
python -B -X utf8 studio/test_native_pair_service.py ./原生笔触验证
python -B -X utf8 studio/replay_native_pairs.py ./原生笔触验证 --video
python -B -X utf8 studio/check_native_pair_material.py ./原生笔触验证
```

```powershell
node studio/cli.mjs native-pairs 工程.json 配对.json --foreground front --pixel-size 576
$report = Get-Content -Raw -Encoding utf8 配对.json | ConvertFrom-Json -Depth 100
@{op='structure.nativePairImport';expectRevision=$report.sourceRevision;value=$report} | ConvertTo-Json -Depth 100 | node studio/cli.mjs apply 工程.json -
```

OpenMoji 的《Woman: Curly Hair》使用 15.1.0 版彩色 SVG。原作及本目录的 OpenMoji 改编素材按 CC BY-SA 4.0 发布。改编包括裁成可见开放端、添加局部测试遮挡及阴性对照、绑定、截图和动画。JZA 原作和使用的测试手形的来源见各自登记文件。[OpenMoji 原始 SVG](https://github.com/hfg-gmuend/openmoji/blob/15.1.0/color/svg/1F469-200D-1F9B1.svg) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [JZA 素材登记](../jza-holdout/protocol.json)
