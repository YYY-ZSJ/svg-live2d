# 从可见材料判断肢体归属

Studio 可对单人原画中的上臂、前臂、大腿和小腿分别提出人物自身左、右侧的候选。实时编辑器的“肢体归属与随骨绑定”从当前静止原稿取样；离线编辑器可导入相同的观测。作者查看材料、属侧和备选轴，再预览或应用普通骨与蒙皮。登记的画面点还带有同一可见绘片内的局部观察。

测量只读取静止 RGB、浏览器在相同画幅下得到的可见绘片 ID，以及本地校验过的 RTMPose 与衣物解析结果。模型提供二维关节点和材料/细标签；每条轴取同侧相邻两点。对可见像素比较其到各关节段的距离、材料及解析器属侧。对整件的支持比例始终使用该绘片的全部可见像素作分母。跨多个肢体的衣片、模型漏掉的关节、透明叠画的混色和同一位置的前后深度，均可能需要局部确认。当前由原生 SVG 身份承接测量和编辑。一个整幅位图对象需要先经过分层才能分别绑定。使用原有可选模型缓存，权重不随项目分发。[RTMPose 论文](https://arxiv.org/abs/2303.07399) · [衣物解析器模型卡](https://huggingface.co/mattmdjaga/segformer_b2_clothes) · [权重摘要](../../vision/weights.py)

## 两幅原画的首测

旧五作者 A/B/C 工程中的关节点均来自同次 RTMPose 推理。Allorge、bogdan、Niabot、seyer8、stilg4r 每幅有 17 个字段，实际有坐标的各为 17、3、10、5、0，共 35/85。原有少量运动骨和已登记材质点无法作为新任务的逐肢体属侧真值。[旧试验](../holdout/cohort-5/README.md)

本组选择 Google Noto 的舞者、盘腿两幅不同单人 SVG，两幅合计一个作者来源。原稿含常规路径和样式，缺少可用的肢体语义名称。原作者绘制未改动，评估点、局部属侧、参考关节、跨关节负件和四个局部确认源对象由 Codex 在第一次模型推理前对照静止原图登记。没有独立画师复核或人工操作计时。二者是风格化人物图标，与细线动漫立绘存在域差异。[原稿上游固定版本](https://github.com/googlefonts/noto-emoji/tree/99701e07d3d1fe1bdbcdb14964547f0fd592966f/2D/svg) · [图像许可](NOTICE.txt) · [Apache 2.0 全文](LICENSE.txt) · [首测登记](reference.json)

以下各格依次列出正确、错误、弃判数。27 个局部点和 15 个可整件绑定的绘片分别评分，二者有重叠。源骨架输入为零。另一组对照单独给出每幅 12 个静态参考关节，评价可见关节已知时的下游环节。

| 方法 | 27 个局部点 | 15 个整件 | 5 个不宜整件随骨的负件 |
| --- | --- | --- | --- |
| 源名称 | 0 / 0 / 27 | 0 / 0 / 15 | 未评分 |
| 最近预测骨段 | 20 / 7 / 0 | 12 / 3 / 0 | 未评分 |
| 解析器属侧与同族最近骨段 | 4 / 2 / 21 | 4 / 7 / 4 | 未评分 |
| 首次独立推理，提交 `de9c4b6` | 13 / 4 / 10 | 4 / 0 / 11 | 5 件均弃判 |
| 首测时提供参考关节 | 16 / 0 / 11 | 4 / 0 / 11 | 未单列 |
| 根据首测改进后的开发回归 | 13 / 0 / 14 | 6 / 0 / 9 | 5 件均弃判 |
| 回归时提供参考关节 | 16 / 0 / 11 | 6 / 0 / 9 | 未单列 |
| 回归加四个局部修正源件 | 17 / 0 / 10 | 8 / 0 / 7 | 未单列 |
| 扣除四个直接修正源件后 | 12 / 0 / 10 | 4 / 0 / 7 | 未单列 |

盘腿图的双踝在首测中低于既有模型门槛，两个小腿候选从距离比较中消失。算法因此把四处交叉腿纹理交给对侧大腿。第二版在肘或膝存在、远端点缺失时，用相邻近端骨段长度估计未知段仍能触及的局部范围，对此处保留歧义。对踝部的另一项改动要求鞋的属侧标签和同侧踝关节近邻同时成立，使两只偏离中心线的鞋成为可用整件。开发回归里四个原假阳性全部弃判，两只鞋恢复；最近骨距离的覆盖仍然更高。盘腿处两处本就无法静态证实的点和五个跨关节源件单列。四件局部修正仅改变直接确认的对象，扣除后的得分与无修正相同。[首测结果及分项](first-run/summary.json) · [修正后分项](followup/summary.json) · [盘腿逐点证据](followup/lotus/results.json)

## 编辑与回放

在舞者工程，右腕的绿色袖口最初故意绑到错误腿骨。界面导入测量后，把它改接到关节点生成的右前臂控制；独立的左鞋另绑到左小腿。原始路径、CSS 与填色均留在 SVG。测了 49 个时刻和三次倒跳。±12° 时袖口相对独立旋转公式的最大差为 0.00000388 SVG 单位，袖口移动 2.884 单位，身体与静止对侧鞋漂移均为零。另一条动作输入使左鞋移动 5.263 单位。保存重开后原图默认态与循环端点逐像素还原。视频取前 48 帧，384 × 384、24 fps、2 秒。这段只演示所选袖口和鞋的绑定。连身衣源路径尚须拆分或通过多锚建模，方可随整条手臂运动。[可编辑工程](playback/cuff-and-shoe.svgrig.json) · [袖口局部](playback/cuff-poses.png) · [回放](playback/cuff.mp4) · [几何、像素与实时编辑器校验](playback/binding.json)

盘腿图中一只手掌的默认整件候选为空。实跑实时编辑器时，显式选“人物右前臂”、核对皮肤并勾选局部确认后才写入绑定。工程同时保存模型原选项为空、作者所选肢体、参考轴来源与源指纹。一般结构重分析保留记录。源几何或样式修改后须重新测量。[舞者模型观测](followup/dance/inference.json) · [盘腿模型观测](followup/lotus/inference.json)

## 新画风侧翻与原黑发角色

固定提交 `031e6ce` 的算法，随后在 `91924fe` 先登记 Twemoji 倒立角色的 13 个局部点、7 个源绘片和 3 个负件。Twemoji 属于不同于 Noto 的创作团队。原画缺少判定面朝镜头或背向镜头的足够细节，因此用画面里的四条肢体实例独立评分，并保留解剖属侧的不确定性。匹配时原画参考关节只用于评分。17 个预测关节都有坐标；8 条轴配对后，端点最大误差 1.568 个原画单位，画幅为 36 × 36。按定位到的真实实例，独立输出局部 8/13、整件 2/7，剩余全部弃判；三个跨关节或跨躯干负件都弃判。最近骨段在这幅图取得局部 13/13、整件 7/7；解析器属侧加骨距分别取得 3/13、3/7。此图的主要瓶颈是可见材料判断和保守的末端覆盖。[首次登记](transfer/protocol.json) · [完整分项](transfer/cartwheel-scores.json) · [Twemoji 原作及版权归属](https://github.com/jdecked/twemoji/blob/b6b55fef1e8636b540a6d016a4729ca8cdf2e60b/assets/svg/1f938.svg) · [CC BY 4.0](transfer/LICENSE-GRAPHICS)

既有黑发开发角色从登记的 17 MB 全幅原作重新推理。现有手和两腿的控制骨、源层名称、修正蒙皮均未作为推理输入。原 8 个位置中，7 个在 512px 分析画幅下实际落在所指源绘片上。按“手臂或腿”粗分类，距离基线 4 对 3 错，算法 2 对 5 弃。6 个可见膝带点只有 1 个得到腿部属侧，另一条腿的对照点得到相反属侧，整条膝带的连续属腿仍不能自动确认。该试验保留原有已确认的可编辑绑定；这里只公开来源摘要和匿名计数。[逐点匿名结果](transfer/private-anonymous.json) · [原接触与回放登记](../contact-evidence/README.md)

从仓库根运行。完整权重路径与环境见项目视觉模块说明。局部观察文件可以是原稿用户坐标的二维数组，例如 `[[38,22],[55,71]]`。[本地模型准备](../../vision/README.md)

```powershell
python -B -X utf8 studio/import_svg.py studio/examples/limb-ownership/emoji_u1f57a.svg dancer.json
node studio/cli.mjs limb-ownership dancer.json observation.json
node studio/cli.mjs pack dancer.json dancer-editor.html editor
node studio/cli.mjs serve dancer.json 4173
node studio/cli.mjs pack studio/examples/limb-ownership/playback/cuff-and-shoe.svgrig.json cuff-player.html player
python -B -X utf8 studio/test_limb_ownership.py .\肢体归属测量
python -B -X utf8 studio/test_limb_binding.py .\肢体归属测量\dance\inference.json .\肢体归属回放
python -B -X utf8 studio/test_limb_transfer.py .\肢体归属迁移
```

HTTP 查询 `structure.limbMeasure` 传当前 `expectRevision`。将结果作为 `structure.limbImport.value` 后，可用以下事务预览或应用。首次绑定空源件的 `replace` 值均为空。将其他绘片接到已存在的参考骨时，可显式传入 `bone`。每次应用均走正式的 `structure.bindContact`，保留旧蒙皮与曲线检查、历史和源身份。

```json
{"op":"structure.bindLimb","target":"native-path-25","segment":"right-forearm","kind":"clothing","replace":{"skin":null,"curve":null},"note":"确认绿色袖口位于人物右前臂末端"}
```
