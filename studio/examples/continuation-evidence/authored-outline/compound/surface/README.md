# 暗部与发束共用同一张变形网格

[原画、作者和前次分离](../README.md) · [三个版本同帧对照](poses.png) · [原稿画色贡献图](contribution.png) · [逐帧结果](checks.json) · [拒绝与取消用例](controls.json)

## 在编辑器里复做

打开 [已接续的原稿](../../replay/julio/after.svgrig.json)。在「检查复合路径的填色和孔洞」里选择暗部 `path618`，「测量长边像素」设为 864，在「整片随动的主体路径」填写 `path612`。点「检查整片随动」，逐项查看覆盖、贡献和孔洞。预览后可退出、确认，已确认的可以撤销或单独解除。原始 SVG 保留，主体用曲线或网格控制时可继续改动，暗部也能独立调色。

原稿里这片暗部的 18 条子路径共覆盖 97,764 像素，6 个像素处主体透明度不超过 8/255，均贴着一像素边缘。整片在成图上有 94,102 像素可见贡献，落在主体透明区的为 0，部分透明边缘内的为 872。分别移除时有 6 条子路径未测得独立可见贡献。**是否应该一起运动仍由作者确认**。主体外有可见画色、遮挡背后有脱离的形状、试绑改变当前画色超过 2/255、已有其他绑定或检查后又编辑了工程，均不能直接应用。

命令接口可调用 `await studio.sourceStroke({contour:'path618',surfaceOwner:'path612',pixelSize:864})`。核对返回的 `total`、`rows`、`overlay` 和 `rest`，确认后才执行 `studio.dispatch(result.command)`。以下命令从 studio 目录执行，第一条重建本例可编辑工程，第二条在真实编辑器中重新检查并回放。

```sh
node cli.mjs preview examples/continuation-evidence/authored-outline/replay/julio/after.svgrig.json examples/continuation-evidence/authored-outline/compound/surface/apply.json group.svgrig.json
python verify_surface_review.py verification
```

## 同一版播放器的回放结果

三份工程均为 864 × 864，24 fps，2 秒，含终点共 49 个姿态。蓝色圆形为登记的前景遮挡。旋转是测试用的 ±14° 摆动，原画没有作者标注的运动轨迹。每格按 +14° / −14° 列出像素数。「新增」按画面坐标排除中性帧已有的未完全覆盖像素。「透明处」只计主体透明度 ≤ 8/255 且暗部改变画色的位置。

| 方案 | 新增的未完全覆盖 | 透明处仍有暗部画色 |
| --- | ---: | ---: |
| 仅发束变形 | 17,611 / 10,542 | 17,312 / 10,420 |
| 分离一条暗部轮廓后随动 | 12,038 / 5,625 | 11,571 / 5,242 |
| 整片共用网格 | 844 / 828 | 0 / 0 |

整片随动在第 5、19 帧各有 1 个可见像素进入透明区，全部 49 帧超出一像素边缘的为 0，仍有 93,463 至 95,094 像素暗部贡献。中性帧对原工程全通道最大差为 0。三份工程首尾闭合，跳回第 36、12、0 帧与顺放逐像素一致。保存后独立重开改色，中性和两端各有 96,850、97,743、96,152 像素变化超过 8/255。

[历史播放器复核](../player-comparison.json) 使用同一份原画。旧版记录的 17,659 / 10,562 可在 `4cda854` 和 `2515efd` 重现。统一三角形边界像素归属后，`1b53af4` 和 `4c122b4` 的值为 17,611 / 10,542。两版分别保留验收基线。

设计所参考的 [Cubism 父子关系](https://docs.live2d.com/en/cubism-editor-manual/system-of-parent-child-relation/) 与 [Spine 网格](https://en.esotericsoftware.com/spine-meshes) 讨论了变形的传递和网格复用。这里用 Studio 原生的画色测量和共享网格，运行时无需外部 SDK。
