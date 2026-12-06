# 用遮挡边缘定位色纹，再核对真实底材

Studio 的「从整幅像素检查细线遮挡」提供两种观察方式。选择「沿遮挡边缘追踪色纹」，在完整画面检索或点击一个前件。蓝色折线来自几层紧贴遮挡边缘的实际颜色观测，橙色虚线表示根据两侧切向推测的连接。保存一条局部判断后，点击「临时移开前件核对原画」，即可对同一底材或透明孔洞作独立检查。[完整对照数据](results/scores.json)

## 固定条件与结果

原始 RGB 细线法冻结在 `6b0873a`。新的独立作者 rygle 及 gopher 的原作改编、完整相机、四次遮挡、三个登记真对和一个无对应的负例在 `0fe3a6c` 登记。遮挡边缘法在未对该角色运行前冻结为 `4c296ac`。这次将 FEN 用作算法开发，保留了它在上一轮独立测试中的全部失败。[预登记](protocol.json) · [rygle 原稿](rygle.svg) · [上一轮 FEN 独立结果](../rgb-ridges/README.md)

| 输入 | 旧法整图 | 遮挡边缘法整图 | 遮挡边缘法给前件一点 | 遮挡边缘法给真实遮罩 |
|---|---:|---:|---:|---:|
| JZA，已开发，13 真对 | 3／8／10 | 5／10／8 | 5／10／8 | 6／8／7 |
| FEN，已开发，4 真对 | 0／2／4 | 4／0／0 | 4／0／0 | 4／0／0 |
| rygle，首次留出，3 真对 | 0／1／3 | 1／12／2 | 1／0／2 | 1／0／2 |

顺序为正确、错误或未登记、漏检。独立 rygle 的完整画面中，眼部与面部有三处非登记候选，在四个试验放置中各出现一次，且无新增遮挡的原稿上也有三处。给一个前景点可排除这些无关脸部候选，仍漏掉两处较宽的灰色发影。人工点是从实际前件遮罩内部确定的脚本输入。这一作者的自动结果未达到 80% 召回和至多 8% 误配的预登记门槛。JZA 整图的五个正确几何对中，三个达到双端独立源片投票要求。FEN 的四个正确几何对均无法找到两个独立的白色源片。[rygle 首处的完整候选图](results/rygle-1-contour-contacts.png) · [同画面旧法](results/rygle-1-ridges.png) · [未加遮挡的负例](results/rygle-intact-contour-contacts.png)

在每个候选平色前件外侧，算法沿 2、5、9、14、21 分析像素的等距轮廓读取颜色。在多个距离上能持续对应的颜色区间，提供端点和局部方向。占据端点邻域多数的颜料缺少独立窄带依据。若两个端部的原画颜料在当前可见面上已经连通，隐藏桥只留为备选。在 FEN 的复合路径上，这能区分一条亮发纹和两条亮纹之间的黑色底材。宽带、肩面、五官和自然相交的轮廓仍会造成漏检或误配。实验固定了完整相机、前件预算、RGB 输入及同一评分程序，同时记录了全部备选。

## 原稿里已有的形状

RGB 端点、原生材质的存在、三次曲线的准确性分别记录。局部核对临时移开一个前件，在原始 SVG 中直接测量实际显露出来的颜色与覆盖。只在前件覆盖的区域内寻找连续像素路径，检查它是否抵达两侧原画色纹并经过内部。绿色路径保留原画支持的测量像素，属于这个相机下的一条可通行路线。多个路线都可能成立。滤镜、混合、共享实例和标记会给出当前无法隔离的诊断。

rygle 的第一处切口，两端均指向真实灰色路径 `path12553`。第一次原生核对发现预测三次曲线仅有 68.57% 的遮挡样点符合作者颜料，低于固定的 80% 门槛。工程保留这条失败曲线，再从实际揭开的源颜料查找连续像素。FEN 的切口则来自黑色复合路径的孔洞，移开前件后可以直接测量源 alpha。只有真实绘片支持充分的结果才启用「选中已核实的现有绘片」。[首轮核对失败原始记录](first-paint-check.json)

## 可编辑工程与移开前件的回放

| 完整原画 | 已核对来源 | 原前件内连通像素 | 连接两端的实际路线 | 原画对照 |
|---|---|---:|---:|---|
| rygle | 灰色路径 `path12553`，可从核对面板选中并编辑 | 145 | 35.314 px，端部最远 1.722 px | 移开时在原遮挡的 1,020 像素内，逐通道最大误差为 0。[工程](results/replay/rygle/reviewed.svgrig.json) · [视频](results/replay/rygle/reveal.mp4) · [数值](results/replay/rygle/checks.json) |
| FEN | 透明孔洞，源 alpha 可测 | 197 | 21.728 px，端部最远 0.598 px | 移开时在原遮挡的 812 像素内，逐通道最大误差为 0。[工程](results/replay/fen/reviewed.svgrig.json) · [视频](results/replay/fen/reveal.mp4) · [数值](results/replay/fen/checks.json) |

两次均从完整画面自动产生候选，随后由测试脚本按登记的真值选择一项，保存局部判断和原画核对。前件刚性平移 2.7 个半径，持续 2 秒并返回原位。默认画面与带前件输入的逐通道最大误差为 0，49 个顺序帧、三次倒跳及循环接点通过；撤销、重做、重开和过期报告拒绝均通过。rygle 再次扫描同一画面后仍保留原稿证据。两份视频均为 H.264、24 fps、48 帧。rygle 使用 520 × 455 原相机，编码在底边补 1 行至 456。前件移开后可以对照完整原稿，这是对来源和显示的检验。隐藏处的唯一画线仍然未知。

## 复现

在仓库根目录运行。新的像素试验使用 NumPy、OpenCV、Playwright 和 Chrome；视频导出使用 FFmpeg。

```powershell
python -B -X utf8 studio/verify_contour_contacts.py .out/contour-contacts
python -B -X utf8 studio/test_ridge_paint_service.py .out/contour-contacts/replay --video
node studio/cli.mjs rgb-pairs studio/examples/continuation-evidence/contour-contacts/results/replay/rygle/reviewed.svgrig.json .out/contact-scan.json --pixel-size 520 --method contour-contacts
```

Studio 和 Codex 共用 `structure.rgbPairs {method:"contour-contacts"}`、`structure.ridgeReview`、`structure.ridgePaint {review}` 与 `structure.ridgePaintImport {value}`。文件接口为 `node studio/cli.mjs ridge-paint 工程 输出 --review 已保存判断ID`。重新打开工程仍可复核局部决定和原稿证据，静止源 SVG 可以继续编辑。此试验没有测量真人修正时间。
