# 借用原稿填色轮廓核对断开的描边

Studio 的「检查遮挡下的原生笔触」中，勾选「核对现有色片的轮廓」，保持前件和后方路径为空，运行整幅检查。程序找出画在端点前方的图形，逐笔移除源描边，确认两端都对可见画面有贡献。对于邻近的原生填色，程序检查两端可见墨线是否沿同一条 SVG 子路径，是否有一致的走向和法向偏移，以及连接是否只穿过一段实心前件。色片几何与贡献是原稿事实，遮蔽的墨线仍是推测。多个轮廓解释冲突时，工程保留候选。

当一段三次曲线对所测轮廓的误差超过 1.25 分析像素时，连接可保存带源对象、子路径和误差的分段几何。「结构分析与局部确认」可以查看源件，预览并确认两段发纹、另选控制轴及共同运动的填色。确认这段几何与确认该驱动哪块颜料是两个可追踪的操作。[算法与测量](../../../authored_outline_pairs.py) · [原生路径与子路径规范](https://www.w3.org/TR/SVG2/paths.html)

## 预登记的整图结果

固定整幅原稿、前件、相机、可见描边与运动，A 为前件加切向配对，B 加入已有填色的边界证据。表中依次是正确、误配、漏配。每位作者另跑完整未加测试遮挡的原画。B 在五张原画上均为 0 误配。冻结门槛为每位作者召回至少 80%，已接受配对中错误不超过 8%。每个被测前件、所有失败和条件可在原始结果中复查。[冻结协议](protocol.json) · [开发角色](development/scores.json) · [新作者首测](holdout/scores.json)

| 作者与作品 | A | B | B 达到该作者门槛 |
| --- | --- | --- | --- |
| JZA，四处遮挡 | 8 / 2 / 5 | 8 / 2 / 5 | 否 |
| OpenMoji，三处 | 1 / 0 / 2 | 3 / 0 / 0 | 是 |
| sammo241《annie》，三处 | 2 / 1 / 1 | 2 / 1 / 1 | 否 |
| ftolosa，一处 | 1 / 0 / 0 | 1 / 0 / 0 | 是 |
| juliovivian13，首次检查，三处 | 四次查询均因其他位置含滤镜中止，三处全漏 | 3 / 0 / 0 | 是 |

OpenMoji 第二处保留两条描边，单独移除橙色原件后，程序失去这条轮廓证据。仍能从切向提出正确的两端，但与隐藏原线的双向最远距离由 3.99 增至 7.07 像素。Julio 三处的对应距离依次为 0.30、0.37、0.36 像素，其中第一、三处的几何依据是复合色片 `path618`。完整原始描边只参与样本制备和评分。

## 完整角色的制作与回放

测试从真实 Studio 的整图扫描开始。操作者按原稿复核一对发纹，并因闭合或回折的控制中线各指定一次静止驱动轴。动作保持 ±14° 和 2 秒。每个绑定版本检查 49 个含首尾的姿态和三次倒序跳帧。两幅完整作品在静止姿态与原稿逐通道相同，实心前件保持相同像素，循环接点及倒序跳转一致。下面是相同极限姿态中新增的越界墨迹像素。容许距离来自原稿描边宽度，各自固定。

| 完整作品 | +14° 单独驱动描边 → 共同填色 | −14° 单独驱动描边 → 共同填色 | 改源描边颜色，重新打开后静止与 +14° 的差异 |
| --- | --- | --- | --- |
| OpenMoji | 1,272 → 538 | 3,170 → 408 | 8,915 像素 |
| Julio | 5,664 → 184 | 9,381 → 413 | 31,972 像素 |

Julio 的首次材质检查因眼部滤镜中止。局部测量现保留其他原画对象，临时隐藏目标并改变其黑白着色，检查缺少它时的实际画面差异及其经过合成后的可见贡献。四个候选进入逐件测量，源填色 `path612` 的两端边界支持为 20.5% 和 87.4%，只提供局部轮廓依据的 `path618` 为 1.2% 和 1.3%。系统保留了这两个候选，操作者最终确认 `path612`。源画、候选、人工选择与绑定随工程保存，旧候选在版本变化后会被拒绝。[原失败](replay/julio/initial-rejection.json) · [逐件贡献](replay/julio/measurement.json) · [编辑器操作](replay/julio/editor.json)

**Julio 的完整发型仍有材质错位。** 实际回放中，发际线出现两道边，头顶在一个极限姿态出现白隙。复合色片 `path618` 仍在原位。分别隐藏它，核对发生可见颜色变化的像素，其中在 +14° 与 −14° 新落在移动色片 `path612` 不透明轮廓外的有 17,659、10,562 个。这是整块复合色片的相对运动指标，里面也可能包含原设计的跨界细节。两段源墨线的外缘达标，完整发型仍需拆清复合色片中发纹、阴影与其他子路径的运动归属。[其他色片的实际贡献](replay/julio/other-paint.json) · [完整姿态对照](replay/julio/poses.png)

OpenMoji 的橙色色块由测量建议，操作者确认。两张工程均实际改过一段源笔触的颜色，验证了撤销重做、重新打开及继续播放。剩余越界仍计入结果。此实验覆盖原生分层 SVG，完整作品上的人工遮挡有原始描边可评分，真实照片和扁平位图的自动恢复另有未通过记录。操作由测试驱动实际界面执行，尚无真人修正时间。[OpenMoji 工程](replay/openmoji/after.svgrig.json) · [姿态对照](replay/openmoji/poses.png) · [回放](replay/openmoji/replay.mp4) · [逐帧指标](replay/openmoji/playback.json) · [Julio 工程](replay/julio/after.svgrig.json) · [姿态对照](replay/julio/poses.png) · [回放](replay/julio/replay.mp4) · [逐帧指标](replay/julio/playback.json)

## 复现

在仓库根目录运行，使用新的结果目录。

```powershell
python -B -X utf8 studio/verify_authored_outline_pairs.py ./轮廓结果/开发
python -B -X utf8 studio/verify_authored_outline_pairs.py ./轮廓结果/独立 --holdout
python -B -X utf8 studio/test_authored_outline_editor.py ./轮廓结果/制作 --author openmoji --video
python -B -X utf8 studio/test_authored_outline_editor.py ./轮廓结果/制作 --author julio --video
node studio/cli.mjs serve studio/examples/continuation-evidence/authored-outline/replay/julio/after.svgrig.json 0
node studio/cli.mjs native-pairs 角色.svgrig.json ./整图候选.json --whole --authored-outlines --pixel-size 864
```

服务结构化查询为 `structure.nativePairs`，使用 `whole: true`、`authoredOutlines: true`。将响应中的 `automatic` 送入 `structure.nativePairImport` 即可在结构面板复核。OpenMoji 15.1.0 原作与此目录对应改编按 CC BY-SA 4.0 发布。Julio 原作来自 Openclipart，适用 CC0。测试改编包含分段描边、局部前件、绑定与渲染。[OpenMoji 来源及署名](../native-pairs/README.md) · [Julio 作者原作](https://openclipart.org/detail/345834/julio-cesar-soares-vivian) · [Openclipart 许可](https://openclipart.org/share)
