# 手挡住发丝时，两个可见端点是否来自同一笔

JZA 的《Manga Girl》有七条青绿色开放发纹。保留笔触的粗细、透明度和画序，用同一手形的三个位置及一个窄条遮挡它们。算法只收到匿名可见轨迹、同色端点及前件的遮挡范围。作者原本画好的隐藏段独立存放，用于评分。先在开发图上冻结匹配器 `6070fbd`，再登记新作者、线条选择、遮挡和通过条件 `d1de41b`，最后封存输入 `dacc70b`。另一个来源 xox 的图只有闭合路径，这项实验无法取得所需开放笔触的真值。[原画与作者](https://openclipart.org/detail/169123/manga-girl) · [许可](https://openclipart.org/share) · [完整原生 SVG](manga-girl.svg) · [登记及指纹](protocol.json)

新增规则沿假设的三次曲线，以至多半个分析像素的步长采样前件。曲线从遮挡中间穿出再进入，会被剔除。两端各保留最多 6 像素的提取余量。端点方向、完整配对和放弃配对的评分沿用既有求解器。在同一条连续遮挡内穿向错误发丝仍可能通过。[开发前登记](../bridge-protocol.json) · [有关可见交点和轮廓补全的研究](https://pubmed.ncbi.nlm.nih.gov/11374204/)

| 自动配对条件 | 开发图 7 对，正确 / 错接 / 漏接 | 新作者 13 对，正确 / 错接 / 漏接 |
| --- | --- | --- |
| 覆盖比例，96 px | 5 / 1 / 2 | 7 / 4 / 6 |
| 单次连续遮挡，96 px | 6 / 0 / 1 | 7 / 2 / 6 |
| 覆盖比例，192 px | 6 / 2 / 1 | 8 / 3 / 5 |
| 单次连续遮挡，192 px | 7 / 1 / 0 | 8 / 1 / 5 |

JZA 在相同 96 px 范围达到登记的错接减少条件。扩大搜索距离后还漏 5 对。若把待选项也给制作者，能看到 10 对真的、6 对错的，仍缺 3 对。扩大范围的正确候选中，推测段与作者隐藏采样的最大双向距离为 4.23 个分析像素。识别正确的两端也可能来自弧形不同的隐藏笔画。数据分母包含没有配偶的端点。[四个遮挡逐项预测](first-pass/scores.json) · [开发图同条件预测](../single-interval/scores.json)

## 用源绘片实际制作

独立作者的第一次绑定在预览时失败。截面拟合用数值转换读 SVG 描边，拒绝了原作者的 `stroke-width:1px`。现已复用 SVG 用户单位和像素长度解析，原始样式保存在工程里。按登记顺序选择偏右手形的第一个推断，使用 Studio 确认并驱动 `ink-1` 和 `ink-6`，执行预览、撤回、撤销重做、保存重开，并在独立播放器检查 ±14°、500 × 400、24 fps 的两秒循环。两片共享网格在 49 个姿态和 3 次倒跳中一致，手形保持静止，根梢控制网格最大移动 9.69 个 SVG 单位。与额外放回作者原笔触的参照比较，最多还有 26 个像素相差超过 8/255。自动补画和真人时长尚未验收。[首次绑定失败](first-pass/before-binding.json) · [可编辑工程](first-pass/reviewed.svgrig.json) · [回放](first-pass/reviewed.mp4) · [极限姿态](first-pass/poses.png) · [逐帧检查](first-pass/checks.json)

开发角色在同样动作下，偏右手形处新找回的一对也已实绑，仍有最多 10 个像素超过上述显露阈值。原始遮挡只用来提出隐藏走向，对真实画色的补全另作记录。[开发工程](../single-interval/reviewed.svgrig.json) · [开发回放](../single-interval/reviewed.mp4)

在仓库根目录可复算两个来源。模型推理使用带本地视觉服务的 Studio；在“结构分析与局部确认”选择“遮挡两侧发丝配对”，结果保存在工程的 `structure.hairTracks`。首轮的可见轮廓由参考素材制备。完整原图的视觉分析另行计分。

```powershell
python -B -X utf8 studio/verify_hair_intervals.py ./开发续线 --replay
python -B -X utf8 studio/verify_hair_intervals.py ./独立续线 --inputs studio/examples/continuation-evidence/jza-holdout --replay
node studio/cli.mjs pack ./独立续线/reviewed.svgrig.json ./发丝编辑器.html editor
node studio/cli.mjs analyze-anime ./独立续线/reviewed.svgrig.json ./整图候选.json --hair-mode single-interval
```

## 整图识别的断点

在原角色的绘制位置放回匿名可见段，保留脸、发块、服装及其遮挡。固定整幅 864 × 634、同一前件及 13 对真连接。19 类解析器从四个完整画面抽出 185、181、170、174 条轮廓，关联到登记的可编辑发纹源件数均为 0。三种配对模式各得到 0 对正确、0 对已归属的错误和 13 对漏检。将准确的可见发纹交给匹配器、仅换成预测前件后也没有命中。预测前件和真实前件在四个局部的 IoU 分别为 0.0563、0.0002、0.0012、0.1620。给定正确掩膜和匿名轮廓得到的配对成绩见上表，这项差异能定位前件估计与源件关联的问题。[封存条件](full-scene-protocol.json) · [四幅输入与原图像素误差](full-scene/inputs.json) · [三模式逐部件结果](full-result/scores.json) · [完整角色可编辑工程](full-result/character.svgrig.json)

复算整图时输出到新目录。第二条命令在实际本地 Studio 中切换两个解析器，核对保存、撤销、重做、重开和无效参数的错误反馈。[本地编辑器记录](first-pass/service.json)

```powershell
python -B -X utf8 studio/verify_full_strand_scene.py ./整图续线
python -B -X utf8 studio/test_hair_interval_service.py ./整图服务.json
```
