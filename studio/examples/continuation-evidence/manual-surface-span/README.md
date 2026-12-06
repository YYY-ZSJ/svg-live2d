# 在完整原画上核对被挡住的绘片

打开本地 Studio 的「在原画上点三处核对连接」。先点前件，再分别点遮挡外侧的两个可见像素。在放大的视图里可以改放单个点，也可以直接输入原画坐标。「核对三处原画」显示三点的实际绘片、两端能否贯通，以及从作者原稿量到的连续路线。没有自动候选时也能使用。保存时可以写下依据、标为待定或驳回。正例可直接选中原 SVG 绘片，随后编辑原图或使用建模面板。[Studio 操作截图](replay/xox/studio-review.png)

## 准确率与来源

xox 的完整渐变肖像在实现前登记。三处正例的判据是路线上的像素至少 95% 对应独立原稿中的指定绘片，且全部在原前件的覆盖区内。另三项分别检查同一复合路径上隔开的色条、两种不同绘片、完整原图上没有遮挡的情况。六项均通过才达到这组局部辅助检查的门槛。该作者此前只做过开放路径数量筛选。[预登记、素材 SHA-256 和固定坐标](protocol.json) · [作者原作](https://openclipart.org/detail/176252/anime-style-girl) · [CC0 许可](https://openclipart.org/share)

| 完整原画取景 | 第一次独立测量 | 修正后在同一素材复验 |
| --- | --- | --- |
| 左侧亮纹 | 28/28 个样点对应原绘片 | 28/28 |
| 右侧阴影 | 28/28 | 28/28 |
| 额前细高光 | 16/21，另有 4 个落到底色片，1 个归属不明 | 21/21 |
| 同 ID 的两条平行色带 | 待定 | 待定 |
| 两端来源不同 | 区分出两个源件 | 区分出两个源件 |
| 完整原稿控制 | 待定 | 待定 |

第一次独立结果为 **5/6**。褪去目标色后相邻抗锯齿像素也会改变，旧检测将这些像素算入细高光。修正后，在临时画布上保持其他所有绘片及作者滤镜，将所选绘片保留原透明度先着黑、再着白。两次响应与显隐测量一起限定其主要贡献像素。在有嵌套平移与旋转的渐变绘片上，贡献滤镜使用原稿画幅在该绘片局部坐标里的边界。已有原稿提供颜色、alpha 和来源，算法计算前件影响区及连通路径。三处点击由操作者指定，发束语义保留未知。同一素材复验为 **6/6**。三个正例上，现有纯 RGB 整图轮廓法都没有给出与两端同时相距不超过 3 像素的候选。[独立首测](first-pass/scores.json) · [后验复验与逐点原稿对照](colour-response/scores.json)

## 真实编辑器与回放

脚本通过鼠标点选三幅完整角色，保存判断、撤销、重做、重新打开，再执行结构分析。已存记录保留了原稿指纹、三点及测量依据。修改原稿后界面提示重新测量，命令端拒绝把旧观察再次写成当前证据。xox 额外保存了同源但不贯通的负例，删除并撤销后重开可读。无真人判断用时记录。

| 原作及介入 | 实测连通路线 | 前件移开后的回放 | 可编辑结果 |
| --- | --- | --- | --- |
| xox，左侧亮纹，三点 | 27.828 px | 616 个原遮挡像素与完整作者 SVG 逐通道相同 | 原生 `path2255` 改紫色填充，28,818 个静止像素变化超过 8 色阶。[工程](replay/xox/edited.svgrig.json) · [回放](replay/xox/edited.mp4) · [局部对照](replay/xox/edited-reveal.png) |
| adam_lowe，之前漏检的第二处遮挡，三点 | 26.314 px | 448 个原遮挡像素逐通道相同 | 原生渐变绘片 `path12691` 改填充后有 480 个静止像素变化超过 8 色阶。[工程](replay/schoolgirl/edited.svgrig.json) · [回放](replay/schoolgirl/edited.mp4) · [局部对照](replay/schoolgirl/edited-reveal.png) |
| FEN，发纹间的透明开口，三点 | 22.728 px | 812 个原遮挡像素逐通道相同 | 两个端点的原始 alpha 均为 0，界面保留透明判断。[工程](replay/fen/reviewed.svgrig.json) · [回放](replay/fen/reviewed.mp4) |

三次回放分别检查了 49 个时间点、3 次倒跳与循环接点，三个导出的 MP4 均为 2 秒、24 fps、48 帧。两幅改色工程的默认画面以及移开前件后的原遮挡区域，都与独立作同样编辑的原 SVG 逐通道相同。当前选中的是已有源对象，xox 的 `path2255` 自身包含大片相连和分离的颜料，局部识别一条路线不赋予其独立图层身份。[xox 数值](replay/xox/checks.json) · [adam_lowe 数值](replay/schoolgirl/checks.json) · [FEN 数值](replay/fen/checks.json)

## 命令

从仓库根目录运行。像素检查需要本地 Python、Playwright 和 Chrome，视频导出及检查需要 FFmpeg 和 ffprobe。测量文件使用新的输出路径。已有项目记录可离线查看。

```powershell
node studio/cli.mjs serve studio/examples/continuation-evidence/manual-surface-span/replay/xox/reviewed.svgrig.json 4173
python -B -X utf8 studio/verify_native_surface_spans.py .out/span-registration
python -B -X utf8 studio/test_surface_span_service.py .out/span-studio --video
'[[461.6,445.6],[458.4,469.6],[461.6,420.0]]' | Set-Content -Encoding utf8NoBOM .out/span-points.json
node studio/cli.mjs surface-span studio/examples/continuation-evidence/manual-surface-span/replay/xox/reviewed.svgrig.json .out/span-result.json --points .out/span-points.json --pixel-size 640
```

本地服务的 `structure.surfaceSpan` 接收 `points` 和 `pixelSize`，返回数据可用 `structure.spanReview` 的 `value`、`decision`、`note` 保存。更新已有记录时传 `id`，移除时传 `id` 和 `remove:true`。坐标使用静止原 SVG 的用户单位。对只有一张扁平图片、没有可单独揭开的源件，或者原件确实缺失的情况，目前保留待定。全自动发束配对仍按原先的独立成绩评价。[全自动结果](../semantic-contacts/README.md)
