# 从整幅 SVG 发现遮挡与笔触配对

在本地 Studio 展开「检查遮挡下的原生笔触」，点击「从整幅原稿寻找遮挡与端点」。扫描接受原稿和取景分辨率。它从有描边的开放路径取得端点与方向，查找实际画在路径上方、alpha 能解释至少两条源笔触终止位置的图形。绘制相同遮挡的组和子件合并列出。对排名靠前的至多六个遮挡候选，再逐笔移除源图形，测量可见墨迹，并用原有的连续遮挡区间配对器求解。证据相当的前件共同支持同一对端点时，工程可以保存这对连接及多个前件假设。检查预算外仍有可竞争的前件时，程序保留疑问。

选择「各领先前件一致支持的配对」或一个具体前件，点击「记录所选前件的配对」，即可在结构面板修正发纹归属、驱动轴和材质。前件候选、端点、原 SVG 路径和实际绘色观测可追踪。算法提出的配对仍需要语义复核。本轮只覆盖有独立开放源路径的原生 SVG。[冻结输入与门槛](protocol.json) · [完整结果和所有错误配对](results/scores.json)

| 完整作品 | 提供前件后的正确 / 错误 / 遗漏 | 整图自动的正确 / 错误 / 遗漏 | 合集中的正确 / 错误 / 遗漏 |
| --- | --- | --- | --- |
| JZA，4 次遮挡 | 8 / 1 / 5 | 8 / 2 / 5 | 10 / 7 / 3 |
| OpenMoji 卷发头像，3 次遮挡 | 1 / 0 / 2 | 1 / 0 / 2 | 1 / 0 / 2 |
| sammo241《annie》，3 次遮挡 | 2 / 1 / 1 | 2 / 1 / 1 | 2 / 1 / 1 |

合集汇总所有被测前件及可选配对。三件作品均低于冻结的召回与误配门槛。JZA 的手部出现了局部歧义，在手部整体与肤色片都能说明相同配对的两幅图中，保留了两个前件假设；在另一幅图中，肤色片的额外错误配对进入了自动结果。原先 JZA 纯 RGB 的三种方法各恢复 0/13 对可绑定连接，条件与本次使用原生几何的测量不同。[纯 RGB 基线](../jza-holdout/full-result/scores.json)

《annie》是独立作者的整身新角色，三个切分位置及评分规则先行登记。测试保留整幅画，按作者原生头发路径产生断开的可见描边和局部遮挡，完整源线只参加制备与评分。原画不加遮挡或切分时没有产生配对。在正候选和空候选两次 ID 重命名对照中，映射回原对象后的结果一致。[独立作者原画](annie.svg) · [切分样例](results/annie-inputs/arc-1/scene.svg)

在第一幅独立测试的真实编辑器中，前件字段留空，整图找到前件并给出两对候选。操作者对照原稿选择了其中正确的一对。默认把轮廓当中线时截面回折，随后显式给出轴根与轴梢。原作者灰色填块进入候选，没有获得唯一自动建议，手动确认后进入共同绑定。两种绑定都保持 ±14° 动作，49 帧加三次倒跳验证了默认原画、循环、实心前件和共同变形。两端极限时填色轮廓移动 2,696、2,632 像素；预登记的材质外缘减少门槛仍未达到，最不利极限由 431 减至 310 个新增越界墨迹像素。已记录人工选择和轴，没有真人操作计时。[可编辑工程](results/annie-replay/after.svgrig.json) · [局部确认前后的姿态](results/annie-replay/poses.png) · [2 秒回放](results/annie-replay/replay.mp4) · [编辑器与逐姿态证据](results/annie-replay/checks.json)

在仓库根目录使用新的输出目录。

```powershell
python -B -X utf8 studio/verify_whole_native_pairs.py ./整幅发纹
python -B -X utf8 studio/test_whole_native_editor.py ./整幅发纹 --video
node studio/cli.mjs serve studio/examples/continuation-evidence/whole-native/results/annie-replay/after.svgrig.json 0
node studio/cli.mjs native-pairs 工程.json ./整画端点.json --whole --pixel-size 864
```

命令返回 `rankedFronts`、已测量的 `reports`、`unmeasuredCompetitors` 和 `automatic`。当 `automatic` 有值时，可将它传给 `structure.nativePairImport`。多个前件仍有歧义时，`frontDiscovery.possibleForegrounds` 保存所有同分解释。旧工程仍可通过 `--foreground` 复核指定前件。

《annie》由 sammo241 发布在 Openclipart，按 CC0 使用。本目录的测试改编包括匿名描边切分、前件、绑定、截图及视频。原始 SVG 的 SHA-256 与来源见协议。[作者原作](https://openclipart.org/detail/171797/annie) · [Openclipart 许可](https://openclipart.org/share)
