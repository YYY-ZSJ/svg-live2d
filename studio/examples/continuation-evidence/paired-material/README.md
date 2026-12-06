# 原生墨线与独立填色的共同绑定

在 Studio 的「结构分析与局部确认」中选取已确认并绑定的原生双片发纹，打开「共同运动的填色」。点击测量、核对候选的两端支持度、预览，再应用。原来的发束驱动、时间曲线和 SVG 源件均可继续编辑。编辑原稿或更改工程版本后，须重新测量。对于闭合的发块轮廓，也可在同一面板填写静止 SVG 坐标下的驱动轴根、梢及选择依据。

算法沿两条源线分别检查实际笔墨贡献，并在法线两侧检查候选路径的独立 alpha 和成品绘色。只有两端都沿着同一填色的实画边界，且得分明显领先，面板才预选候选。操作者仍需确认归属。确认记录写入连接的 `review.materials`。原发束曲线保存 `materialField`，附加源件通过 `rig.meshLinks` 引用同一曲线。静止状态的二维网格预先绑定到曲线弧长位置及可见的其他接触边缘，曲线驱动保持可编辑。这项实验证据覆盖独立开放墨线与单独填色路径。前件和发纹来自已确认的输入，隐藏处的走势仍是推断。[冻结协议](protocol.json) · [闭合轮廓首次失败与补充条件登记](first-pass.json)

| 完整作品 | 同姿态越过填色的新增墨迹，修复前 → 后 | 两端最低填色支持 | 结果 |
| --- | --- | --- | --- |
| OpenMoji 卷发头像，576 × 576，−14° | 6,950 → 514（减少 92.6%）；最远距离 43.01 → 13.45 px，静止为 13.42 px | 橙色发块 98.2% | 通过预登记的外缘门槛；肩部接触仍有破绽 |
| ftolosa 完整角色，611 × 864，+14° | 204 → 146（减少 28.4%）；最远距离 16.12 → 3.16 px，静止为 3.16 px | 紫色马尾 86.0% | 低于预登记的 80% 门槛 |

两例都保留原角度和时间，在 49 帧及三次倒跳中检查实心前件、三件共用的形变、折叠、循环和默认原画。两例的默认姿态、循环接点及实心前件的最大像素误差均为 0。两条墨线均有可见移动，两次极限姿态下独立填色的轮廓也均有位移。完整材料确认经本地 Studio 的草案、撤销、重做、保存以及独立重开；已绑定的填片、陈旧证据和误选墨线均有明确反馈。JZA 的一对内部发纹没有唯一填色建议，其仅有候选在第二端的实画边界支持为 0。[编辑器记录 · OpenMoji](results/openmoji/editor.json) · [编辑器记录 · ftolosa](results/ftolosa/editor.json) · [JZA 阴性记录](results/jza-interior.json)

OpenMoji 的右侧卷发外缘和橙色块现已一起移动。肩部仍需单独的遮挡和边缘处理。正向极限时，少量黑发梢画在蓝色衣肩前面；反向极限时，橙色发块与衣肩之间露出一截原稿没有描边的底边。逐像素检查还记录了向内越界的墨线，+14° 时由 5,768 减至 203 像素，−14° 时由 6 增至 268 像素。保留两项变化供复核。[前后 × 静止及两端姿态](results/openmoji/poses.png) · [修后可编辑工程](results/openmoji/after.svgrig.json) · [原回放](../native-pairs/results/openmoji/replay.mp4) · [修后回放](results/openmoji/after.mp4) · [测量记录](results/openmoji/playback.json)

ftolosa 首次进入本次材质研究。输入保留完整角色和原相机。测试制备将作者原生紫色马尾的填色与墨线分成独立路径，并按冻结协议添加一个不透明前件。给出前件后，算法找对唯一连接。旧发束绑定遇到闭环时拒绝自动生成中线，随后的对照才由操作者给出同一条直轴。两个条件的几何、取景、驱动轴和 ±14° 动作完全相同。线宽在此相机约为 0.79 px，满 alpha 的像素和抗锯齿墨迹的距离会随亚像素位置改变。该样本的数值门槛保持失败，且没有取得真人修正时间。[原作](ftolosa.svg) · [处理后的全图](results/ftolosa/input/scene.svg) · [前后姿态](results/ftolosa/poses.png) · [修前工程](results/ftolosa/before.svgrig.json) · [修后工程](results/ftolosa/after.svgrig.json) · [修前回放](results/ftolosa/before.mp4) · [修后回放](results/ftolosa/after.mp4) · [逐姿态测量](results/ftolosa/playback.json)

在仓库根目录运行以下命令。验证会启动本地编辑器并用浏览器实际操作，两例均从原始输入重建。在新的输出目录导出，ftolosa 的 MP4 使用 612 × 864 画布，最右侧补一列以适应编码；像素测量使用注册的 611 × 864。

```powershell
python -B -X utf8 studio/verify_paired_materials.py ./整图材质回放 --video
node studio/cli.mjs capabilities structure.pairMaterials
node studio/cli.mjs serve studio/examples/continuation-evidence/paired-material/results/openmoji/after.svgrig.json 0
```

对一个已绑定的发纹连接，以下命令产生新的测量文件。用 `structure.pairMaterials {id,evidence,targets,note}` 保存局部决定，再用 `structure.bindConnection {id,materialsOnly:true}` 更新既有绑定。可合在一份 `batch` 中运行 `preview` 和 `apply`。传入空的 `targets` 可撤下这组填色。

```powershell
node studio/cli.mjs pair-materials studio/examples/continuation-evidence/native-pairs/results/openmoji/reviewed.svgrig.json ./测量.json --connection hair/724a13267299d5b63b703040 --pixel-size 576
```

OpenMoji 原作和本目录的对应截图、工程、动画改编按 CC BY-SA 4.0 发布。ftolosa 的《Anime curso inkscape》来自 Openclipart 的 CC0 素材，源文件摘要和实验变更见协议。[OpenMoji 原作与许可](../native-pairs/README.md) · [ftolosa 原作](https://openclipart.org/detail/265898/anime-curso-inkscape) · [Openclipart 许可](https://openclipart.org/share)
