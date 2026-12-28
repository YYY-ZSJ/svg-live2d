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

## 整件末端复核与双手道具

实时界面可勾选“按整件可见轮廓复核袖口、手和鞋”，CLI 对应 `--terminals`。同一源绘片至少 80% 的可见像素要落在有明确间距的同一腕端或踝端邻域，且至少 30% 有可靠人体或衣料响应。与其他肢体冲突超过 10% 或仍可能被缺失末段覆盖的区域会限制扩展。近端延伸、另一肢体和显式非肢体材料不接受额外投票。保存的 `terminalEvidence` 给出轮廓支持像素、可靠材料像素、冲突数和实际补入票数。已存在的同源同轴前臂控制可复用。

在已测 Noto 两图上，整件从 6/15 变为 7/15，局部均为 13/27。Twemoji 侧翻的整件从 2/7 变为 4/7，局部从 8/13 变为 9/13；上述新增选择都与登记归属一致。黑发原作的 7 个可见接触点仍为 2 对 5 弃。由此得到的覆盖增加属于开发回归。[Noto 完整分项](terminal/noto.json) · [侧翻分项](terminal/cartwheel.json) · [黑发匿名分项](terminal/black-anonymous.json)

第三个创作来源为 OpenMoji 的双手举重作品。在提交 `cfee2cf` 预登记后，以两种方法读取同一次静止像素和姿态张量。各能输出 12/17 个有坐标的关节，但 12 个登记局部均弃判；距离基线在 12 处中有 7 处定位到正确肢体实例。原画同一条路径覆盖双腿，另有一条线同时经过双臂。三个跨体绘片及六个杠铃绘片都没有被两种方法错误接到单侧肢体。此例没有可直接单骨绑定的整件正样本。这里保留了全弃判的原始结果。[逐项成绩](prop/scores.json) · [两法之一的可导入原始结果](prop/terminalSurface.json) · [OpenMoji 原作和贡献者](https://github.com/hfg-gmuend/openmoji/blob/d638d9896acc2c850af92ad85ffeaab9d3f8c398/color/svg/1F3CB.svg) · [CC BY-SA 4.0](prop/LICENSE.txt)

舞者的手部底色含 1,152 个可见像素，其中 463 个有可靠材料证据。实时界面提出与绿色袖口同属右前臂，作者确认手和指部色块两个源绘片后，工程复用了已有骨。2 秒 49 姿态下，腕缝的最大分离从 3.5336 降到 0 个 SVG 单位，指部色块与手部的分离也为零。新旧工程在原姿态逐像素相同，新工程循环首尾相同。同一 +12° 关键帧的手腕局部有 8,236 像素发生大于 8 通道级的变化。两件的确认计为创作操作。[完成接缝的可编辑工程](terminal/hand-and-cuff.svgrig.json) · [同动作局部比较](terminal/hand-seam.png) · [逐关节与像素统计](terminal/seam.json)

## 在盘腿原图上纠正两个踝点

在实时编辑器展开“肢体归属与随骨绑定”，打开“在原画上确认关节或取局部观察点”。选择人物自身的左右侧，在静止原稿上点中关节并记录判断依据。可将需要复查的位置加入局部观察点，再次测量。工程保存确认位置、原始模型位置与响应，以及每条参考轴采用了哪一个人工端点。修改源图、画幅或两点位置后须重新测量才能应用后续绑定。离线编辑器支持保存确认及导入由 CLI 对同一工程生成的观测。[实际编辑界面](joint-review/joint-review.png) · [含两处踝点和右足独立动作的工程](joint-review/lotus-two-joints.svgrig.json)

对之前登记的盘腿原图，在九种取景和镜像条件下，左踝响应为 0.238–0.312，右踝为 0.227–0.302，均低于模型的 0.35 门槛。两处登记的踝点在原图上分别为 (46, 104) 和 (87, 102)。代入它们后，可以建立两个小腿控制轴。五个交叉小腿局部在两种条件下均为 0 对、0 错、5 弃；最近骨段基线从 0 对 5 错变为 2 对 3 错。由 Codex 在界面额外确认一个右踝皮肤源片后，49 个姿态下其局部最大位移为 7.6294 个 SVG 单位，躯干漂移为零。两处关节点和一处源片计入人工输入；没有真实画师操作时间。[九种取景逐点测量](joint-review/crops.json) · [归属、保存重开、撤销重做与回放统计](joint-review/checks.json)

程序化操作使用同一事务，例如：

```json
{"op":"structure.limbJoint","name":"right_ankle","xy":[87,102],"note":"对照原图中跨过另一条腿的踝端"}
```

传 `xy:null` 可撤下该关节。HTTP 调用 `structure.limbMeasure` 时可传 `points:[[82,101],[47,102]]`，再用 `structure.limbImport` 导入观测。对于仍然弃判的整件，可在原画上确认后显式传 `reviewAlternative:true`、`segment`、`kind` 和确认依据给 `structure.bindLimb`。工程会保留模型当时的空选项。

## 同一可见绘片的局部接触

在实时面板勾选“检查局部观察点是否位于连接两端关节的同一可见绘片”。原画上测得的前臂或小腿两端需落在相同源对象的同一个四连通区域。再检查中线覆盖、整个连通区域相对骨长的宽度和长度、可靠材质与已有的同侧和竞争投票。结果中 `local[].spanEvidence` 记下支撑这些局部票的像素数。整件绑定继续使用原有的独立证据。[预登记条件](span/protocol.json) · [逐点结果及跨肢体的负例](span/scores.json)

以下为已参与开发的四幅原画。倒立角色的 13 个局部从 9 对、4 弃变为 11 对、2 弃，均由模型给出关节；最近骨距离在该图 13 对。Noto 舞者维持 13/14 正确，盘腿纯自动仍 0/13。盘腿提供左右两踝后，5 个交叉小腿点由全弃变为 3 对、2 弃，全图 13 个登记点由 2 对变为 5 对；新增的三个点全在左踝直接点中的源片。扣除两个踝点直接命中的绘片，两法的其余 9 点均为 2 对、7 弃。举重画面仍为 0/12。各图既有整件候选全部保持。

舞者连身衣的一个可见连通区同时包住 5 条骨的两端，另一件上衣还包住右上臂两端。其小腿中线覆盖都是 100%，但第 98 百分位的横向距离分别达骨长的 1.76 和 2.30 倍，超过登记的 0.30 倍。举重图同一描边包住两侧上臂。上述绘片均未得到新增的局部或整件绑定。这个对照保留了仅看两端重合时的错误证据。

选择有局部证据的源片及位置，填写依据后可预览并确认“局部随动”。浏览器在静止原 SVG 中取得源件材料坐标。新网格用四角和动点构成四个三角形；已有网格需要对应顶点，并沿用其他顶点的原权重。可以选择原本无权重处跟随的参考骨。盘腿图 (71, 111) 在 ±8°、49 姿态下位移 4.6291 个原画单位，四个网格角与躯干最大漂移小于 0.000001，未发现折叠。另需确认一个局部绑定，工程中早先的两个踝点和右踝源片也有各自记录。[可编辑工程](span/lotus-local-pin.svgrig.json) · [同相位局部对照](span/local-pin.png)

这张盘腿图保留了一处外观失败。前侧填色随动后，与独立的交叉线相对移动，显出了原来盖住的区域。在 546 × 192 的同一裁片逐帧比较，+8° 时有 20 个原本近不透明的像素变成近透明，−8° 有 73 个，最大连通空洞为 73 像素。原姿和循环端点没有像素差。材料点绑定和历史通过了验证，交叉线的实际运动归属及后件补全仍待确认。[49 帧透明度与绑定检查](span/motion.json)

CLI 使用 `limb-ownership ... --terminals --local-span --points points.json`，HTTP 测量传 `localSpan:true`。导入后可向 `structure.bindLimb` 传 `pin:{"point":[71,111]}`。这个位置来自同一工程的局部材料观测。若既有网格缺少对应的材料顶点，界面会提示应补的顶点。

对同一原动作重新检查后，扩展主网格以容纳完整阴影，单独确认了交叉线和后件的推测材质。修正工程的 49 帧中，封闭缺口由最多 73 像素降至 0；随阴影运动的外轮廓最多使 278 个原来不透明的像素通向外部。各条件的原总指标及独立 Firkin 全身工程另有记录。[局部修正、工程和对照](span/surface-extension/README.md)

## 独立手球原稿首测

第四个创作来源是 Microsoft Fluent Emoji 的单人手球原稿。提交 `234fa4b` 先冻结 18 个局部、2 个鞋面、4 个整件负例以及用于评分的空间参考轴，再从该提交的独立归档运行 `78e0b29` 的算法。源文件中的多块肤色共享一个 path，另一个 path 把躯干色块、护腕和护膝合在一起。没有给分析器提供人工标记、原骨或作者部件名。参考轴只用于将侧视图的投球、伸手、前腿和后腿与模型预测配对。[原始 SVG](handball/handball.svg) · [作者上游](https://github.com/microsoft/fluentui-emoji/blob/1ffb34c752ecf5d402f04cfb4b392c77f57c54bc/assets/Person%20playing%20handball/Default/Flat/person_playing_handball_flat_default.svg) · [MIT 授权](handball/LICENSE.txt) · [首测登记](handball/protocol.json)

同一静止图中，模型给出了 17/17 个关节，8 条骨段都在登记的端点偏差范围内。原本的末端算法及加入可见连通支撑后都得到 15 对、1 错、2 弃；最近骨段为 17 对、1 错。两只鞋都接到正确的小腿，4 件负例均未被整件接到肢体。新增方法在这位独立作者上没有增加正确局部。错误位于 (17.5, 19.2)，这里可见的是前景浅灰短裤，局部 81 个像素却有 80 票投给位于其后的大腿。伸手一侧前臂和持球一侧护腕还各有一个弃判。此例保留了单张画无法从相邻骨的投影距离直接推断可见表面归属的问题。[逐点评分与竞争基线](handball/scores.json) · [原始可导入观测](handball/inference.json)

### 用原有后件复核一次真实错绑

实时面板可勾选“去掉争议前件，复核显露绘片和前景材料的属侧”。对应 CLI 参数为 `--visible-overlap`，实时查询传 `visibleOverlap:true`。当局部属侧与前件主体票冲突，程序暂时去掉前件，直接测量后件的颜色贡献。只有后件已经有可用的对应肢段、前件同一可见连通区的其他材料通过原有投票门槛，并且局部确有足够的去层增量时，才记录替代候选。混合模式、源滤镜、marker 等无法可靠观测的场景会弃判。[开发回归条件](handball/overlap-protocol.json)

手球错点去层后，81 个可见像素全部露出原有深灰裤片。浅灰前件的同一连通区内，另外 4,691 个对该后件没有显著响应的像素有 3,530 票投给前侧大腿，支持率 75.25%。通过这个局部复核，手球从 15 对、1 错、2 弃变为 16 对、0 错、2 弃。其余四幅已测原稿以及盘腿给两踝条件的逐点结果均未改变。修订发生在检查过本张首测错误之后，计入开发成绩。[六个条件的对照](handball/overlap/scores.json) · [原始局部票与去层依据](handball/overlap/inference.json)

同一裤面点在 UI 确认一次后，使用同样的原 SVG、网格、画幅和前后两骨各 ±8° 的动作测了 97 个姿态。按旧候选绑定时，点只随后腿移动 0.078879 原画单位；按新候选绑定时，只随前腿移动 0.163620，均与相应骨的解析旋转位移一致。深灰后件、躯干和四个网格角最大漂移小于 0.000001。图中蓝十字为静止位置，红环为该帧实测材料点。[旧候选工程](handball/overlap/before.svgrig.json) · [已确认工程](handball/overlap/front-shorts.svgrig.json) · [同帧放大比较](handball/overlap/front-and-rear.png) · [运动核验](handball/overlap/motion.json)

## 复现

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
python -B -X utf8 studio/test_limb_prop.py .\双手杠铃
python -B -X utf8 studio/test_limb_terminal_motion.py .\腕缝回放
python -B -X utf8 studio/verify_limb_ankle_views.py .\盘腿纠正\crops.json
python -B -X utf8 studio/test_limb_joint_review.py .\盘腿纠正
python -B -X utf8 studio/test_limb_span.py .\连通局部
python -B -X utf8 studio/test_limb_span_motion.py .\连通局部回放
python -B -X utf8 studio/test_limb_handball.py .\手球首测
python -B -X utf8 studio/test_limb_overlap.py .\裤面去层
python -B -X utf8 studio/test_limb_overlap_motion.py .\裤面归属回放
```

HTTP 查询 `structure.limbMeasure` 传当前 `expectRevision`。将结果作为 `structure.limbImport.value` 后，可用以下事务预览或应用。首次绑定空源件的 `replace` 值均为空。将其他绘片接到已存在的参考骨时，可显式传入 `bone`。每次应用均走正式的 `structure.bindContact`，保留旧蒙皮与曲线检查、历史和源身份。

```json
{"op":"structure.bindLimb","target":"native-path-25","segment":"right-forearm","kind":"clothing","replace":{"skin":null,"curve":null},"note":"确认绿色袖口位于人物右前臂末端"}
```
