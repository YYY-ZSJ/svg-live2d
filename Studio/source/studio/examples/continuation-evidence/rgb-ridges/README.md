# 整幅像素中的发纹与候选遮挡

Studio 可以直接查看原稿像素中的两段可见色线、待复核的隐藏曲线和实际可见表面的 ID。点击原画可指定一个前件，记录认可、排除或仍有歧义的判断。有两条独立原生笔触通过第二次端点与原画贡献检查时，可以接入现有的身份确认和发束绑定。[可编辑工程](results/rgb-reviewed.svgrig.json) · [播放器导出的 2 秒回放](results/reviewed.mp4) · [同一局部的三个姿态](results/bound-poses.png)

## 封存与口径

用 `0f904bd` 登记独立作者 FEN 的原画、画幅、两个同色遮挡圆、三条发纹、端点误差和通过标准。用 `6b0873a` 冻结推断器，再运行 FEN。JZA 的四个完整画面沿用原实验，属于开发和回归数据。FEN 是一个新作者的一幅作品，两次遮挡都来自同一角色。[预登记和来源](protocol.json) · [JZA 旧整图试验](../jza-holdout/full-result/scores.json)

矩阵中的每个数值依次为**正确／错误或未登记／漏检**。这里对整幅画面所有提出的几何连接计数，未登记的脸部或衣料连线也进入错误数。JZA 旧试验在“可绑定源件”那一层的成绩仍为 **0／0／13**。把同一旧基线的原始几何候选也评分，会多出三个未登记连接。

| 条件 | JZA 四个遮挡，13 个真对 | FEN 两个遮挡，4 个真对 |
|---|---:|---:|
| 旧亮度边缘、19 类预测遮挡、原宽配对范围 | 0／3／13 | 0／0／4 |
| 新 RGB 整图，自动检索平色前件 | 3／8／10 | 0／2／4 |
| 给定真前件内的一个点，由像素找色块 | 3／8／10 | 0／0／4 |
| 给定完整真实前件遮罩 | 5／4／8 | 0／0／4 |

新 RGB 整图的 JZA 召回率为 23.1%，11 个接受项中有 8 个错误或未登记。FEN 的召回率为 0%。两个作者均未达到预登记的 80% 召回率及至多 8% 误配门槛。无额外遮挡的原画对照中，JZA 整图输出 0 个候选，FEN 输出 1 个未登记的眉眼到侧发候选。自动整图、给点和给遮罩条件的真值仅用于评分；给点条件采用真实前件内最深点，属于带先验的脚本选点。[逐画面、备选、重复项和源 ID 得票](results/scores.json) · [独立 FEN 极限局部所在的完整画面](results/fen-2.png)

## 所在环节

新的检测器比较每个像素在多个方向上与两侧样本的 RGB 差异，暗色、亮色分别细化。一个单调过渡的平面边界不会在同一通道同时比两侧更亮或更暗。候选前件来自量化后的连通色块，单次最多检查 96 个颜色箱与 64 个色块。每个候选遮挡均对本次局部重新追踪，颜色、切向及单段遮挡共同约束配对。结果会给出预算外色块数。这个实现适用于平涂单幅图；没有训练或调用一个能够理解任意衣物、人体或发型的模型。常规的曲线检测与已发表的工作有关。[Steger，IEEE TPAMI，1998](https://www.computer.org/csdl/journal/tp/1998/02/i0113/13rRUyfbwrN)

真实遮罩条件下，JZA 的 13 个目标有 9 个能在两侧分别找到符合位置标准的候选端点；其中 6 个可以通过方向与单段遮挡检查，5 个还符合笔色条件。FEN 的 4 个目标中，2 个两侧都找到端点，2 个缺一侧；即使两端均有可见线候选，也没有一对通过方向与单段遮挡检查。放宽前件搜索或仅修改最终排序无法弥补这些损失。[已封存输出上的事后阶段诊断](results/given-mask-diagnosis.json)

FEN 中的亮发纹是作者单一黑色复合路径上的孔洞。在白底整图内，孔洞与白色颜料可以有相同的颜色。当前工程可记录这里的候选和不确定性。要独立驱动，还需要可编辑的分片几何。JZA 三个正确整图几何对中，两个的可见中心线投票能分别落到两个正确源片；正式编辑回放对其中一对另行核对了原稿。

## 可编辑回放

在 JZA 完整的窄带画面上，Studio 整图给出四个候选。测试按作者对照选中 `ink-10` 和 `ink-5`，通过真实界面保存歧义，执行撤销、重做、重开，修改判断并验证重新结构分析后记录仍存在。随后点选前件，让原生 SVG 接口独立检查两片的实际颜料贡献和两端位置。脚本确认两片为发纹并建立同一参数的曲线绑定。身份和连接确认属于人工输入环节的脚本操作，未收集真人修正时间。[界面与播放器记录](results/editor.json)

完整相机为 864 × 634，24 fps。两秒循环固定在 ±14°。包含终点共检验 49 帧，另有三次倒跳。默认帧与原画像素差为零，首尾和倒跳复测像素差均为零。正负极限分别有 621 和 664 个像素的通道变化超过 8。MP4 由统一导出器生成，包含 48 帧。

## 复现

在仓库根目录运行。整图对照的旧模型需要已配置的本机 See-through 离线权重。新的像素分析、Studio 服务和静止原稿观察使用 Python、NumPy、OpenCV 与 Chrome；MP4 使用 FFmpeg。验证输出可指向新目录。

```powershell
python -B -X utf8 studio/verify_rgb_ridges.py .out/strand-rgb
python -B -X utf8 studio/verify_rgb_ridges.py .out/strand-rgb --diagnose-only
python -B -X utf8 studio/test_ridge_review_service.py .out/strand-rgb --video
node studio/cli.mjs serve studio/examples/continuation-evidence/rgb-ridges/results/rgb-reviewed.svgrig.json 4173
node studio/cli.mjs rgb-pairs studio/examples/continuation-evidence/rgb-ridges/results/rgb-reviewed.svgrig.json .out/scan.json --pixel-size 864
```

本地 Studio 的「从整幅像素检查细线遮挡」面板和 `structure.rgbPairs` 使用同一快照。传入可选 `point: [x,y]` 使用静止 SVG 坐标。保存单条候选用 `structure.ridgeReview`，字段包括 `value`、`decision`、`note`。再次编辑同一条保存判断时可使用 `id`。源指纹变化或提交旧快照均会得到可见错误。
