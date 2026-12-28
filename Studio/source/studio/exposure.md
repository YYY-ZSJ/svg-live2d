# 局部显露与可编辑补片

先按[动作范围与补画](../svg-live2d/references/06_动作范围与补画.md)确认部件归属、局部遮挡、连接和绑定。原稿已有的表面优先复用。静态卡图无需为始终被遮住的区域补画。

1. 在「局部显露与补全」中选前件、随动后件组、后件内已有填色的路径。沿接触边圈选，记录判断依据。区域使用后件局部坐标。
2. 没有时间轴时可清空秒数。选一个或两个独立参数，点「加入单项和组合极限」，删除不可达的组合。多轴联动可以调好后点「加入当前参数组合」。命名姿态只保存参数，不改动画。每项从参考姿态开始，省略的参数不继承上一次试摆。
3. 制作动画后，点「按帧率重填全段与终点」，再追加换向、过冲、遮挡切换等需要细查的秒数。惯性、直接骨骼轨道和附件切换应按时间检查。命名姿态和时间可以同时使用。
4. 点「检查实际显露」。报告里的 `missingRegion` 为后件局部的缺口并集路径，红色显示，灰色为原圈选。用「查看姿态」预览命名姿态，用「返回编辑」退出。并集为空就不补。有缺口时先排除有意透空、裁剪和错绑，核对候选与原材质，预览后写明判断依据再应用。原生轮廓模式修改源路径，独立补片模式添加可编辑路径。两者都能撤销和重做。
5. 保存重开后点「按原范围复查」，再对照静止、两端、回程和导出成片。采样结果只覆盖指定区域、姿态和精度。缺口消失后仍须检查图案、描边、光影及透明边缘。

「保存检查条件」将圈选、对象归属、材料模式、参考姿态、采样时间、命名姿态和依据保存到工程的 `exposureStudies`。在新会话里从「工程中的检查条件」选取并载入，就能接着改动或重新检查。已有工程可从已应用的补片载入原条件。若源对象、动作长度或参数范围改变，载入时会指出要修正的字段。资料中的一次推测只有经过当前工程检查和单独确认后才会产生绘制修改。

在 `rule` 上可使用 `times`、`poses` 或两者。例如在粉发工程的 `exposure-pink.json` 中增加 `"poses":{"反向试摆":{"hem":22.44,"thigh":-16.83}}`。名称自定，数值需在本工程的参数范围内，间接驱动的轴需改用源参数。报告的 `samples` 区分时间点与具名参数。

程序可通过 `studio.dispatch({op:"exposure.saveStudy",rule})` 新增或按同一 ID 更新条件，用 `studio.dispatch({op:"exposure.removeStudy",id:rule.id})` 移除，用 `studio.snapshot().exposureStudies` 查询。文件 CLI 的 `preview`、`apply` 和文档历史执行相同命令。拒绝轮廓时，报告的 `rejectedContours` 给出采样格、局部坐标和触发条件。面板可把该点标在当前姿态的原稿上。[完整花袖工程、实际操作及回放](examples/exposure-evidence/cloth/contact-diagnosis/README.md)

粉发工程已经有一份来自裙摆回归的接触记录，可直接运行。

```powershell
python -X utf8 studio/exposure.py studio/examples/pink-costume.svgrig.json studio/exposure-pink.json ./粉发显露.json
python -X utf8 studio/test_exposure_range.py ./试摆验收
python -X utf8 studio/test_exposure.py ./曲边验收
python -X utf8 studio/test_exposure.py ./直边验收 --shape straight
```

浏览器端调用 `await studio.exposure(rule)` 得到报告，`studio.previewCommand({op:"exposure.apply",candidate:report,note:"确认依据"})` 可在提交前预览。`studio.dispatch` 接收同一命令，`{"op":"exposure.remove","id":"接触ID"}` 移除已确认的补片。命令行检查也可加 `--apply-to ./修正副本.svgrig.json --confirm "确认说明"`，仅在有候选时写出新文件。

## AI 从局部图复核补画

`node studio/cli.mjs exposure --help` 列出参数。在项目根目录运行下面的[印花衣料实例](examples/exposure-evidence/cloth/assistant-review/README.md)。普通检查使用 Studio 的 Python、Playwright 和 Chrome。局部像素比对还使用 NumPy 和 Pillow。

```powershell
New-Item -ItemType Directory -Path .out -Force | Out-Null
$cloth = 'studio/examples/exposure-evidence/cloth/assistant-review'
node studio/cli.mjs exposure "$cloth/input.json" "$cloth/rule.json" .out/held.json --brief
node studio/cli.mjs exposure "$cloth/input.json" .out/held.json .out/review.json --keep-visible --sheet .out/trial.png --metrics .out/trial.json --reference "$cloth/reference.json" --brief
```

先看 `trial.png`。这个图案按物件包围框平铺，补全折角会扩大包围框。已确认可见波纹应留在原位置，第二条才选用 `--keep-visible`。检查其他素材时应自行判断花纹该固定还是随形变化。工具不改原稿。

```powershell
node studio/cli.mjs exposure "$cloth/input.json" .out/review.json --apply-to .out/saved.json --confirm '搭片下两段直边属于同一块印花布，保留露出的波纹位置和上方薄纱。' --reference "$cloth/reference.json" --sheet .out/saved.png --metrics .out/saved-check.json --brief
node studio/cli.mjs exposure .out/saved.json '@textile' --reference "$cloth/reference.json" --sheet .out/detail.png --sample 6 --brief
```

- 按帧率检查整段时可写 `"fps":24`，也可用 `"from":0.5,"to":1.5,"fps":24` 指定区间。采样与面板共用导出时钟，包含终点。另列的 `times` 作为补采，时刻去重后再加命名姿态。完整报告保留展开的时间表，可原样用于复核。
- 接触规则可来自内联 JSON、文件、`-` 标准输入、上一轮完整报告或 `'@接触ID'`。从报告读取规则后会重新采样。若工程指纹或候选已变化，用旧报告直接另存会被拒绝。有歧义的同名接触记录需明确给出规则。
- `region:[左,上,宽,高]` 取**检查参考姿态的画幅坐标**。参考姿态从各参数默认值开始，叠加规则的 `rest`。`ai find` 按原画几何定位。两者位置相同时可以复用同一个框。默认绑定、骨骼或参数已移动物件时，先在参考姿态取景，不能照抄原画框。刚性变换下，程序把四角转换成后件局部 `roi` 并保存该多边形。非线性网格要直接圈定材料上的 `roi`。两种输入只给一种。
- `--sheet` 自动取覆盖所有姿态的局部镜头。弯曲网格保守地包含整个网格。可用 `--view X Y W H --width 360` 明确取景及采样宽度。无候选且无对照时展示静止和运动画面。有候选时展示输入和试放。另存时对照临时重开的真实工程。独立完整工程 `--reference` 仅用于同画幅、同姿态的像素比对，需自行确保材料和活动时间一致。
- `--metrics` 保留静止和所有姿态。`proof.peak` 按输入与独立稿的差异选取。无独立稿时按候选变化量或运动量选取。`proof.residual` 给出修后与独立稿的累计超差像素次。无候选时比较输入和独立稿。`indices` 只列前八个超差样本序号，`worst.index` 可直接传 `--sample` 换图。序号从 0 开始，先排升序时间，再列命名姿态。`maxAt` 是采样图上最大差异处的像素坐标。换图仍测全部样本。指定样本且提供独立稿时，最下行在透明度轮廓上用红色标出超差位置，精确数量以原采样图的统计为准。
- `light`、`dark`、`alpha` 分别统计白底、黑底、透明度绝对差大于 8/255 的像素，`over8` 是三者并集。`restChanged` 是静止全图被改变的像素数，`proof.restMaximum` 是局部静止画面变化的最大色阶。`missingUnion` 和 `unsupported` 按后件接触网格计数，与成图像素的单位不同。
- `ok:true` 表示检查运行完成。`candidate:null` 时查看 `withheld` 和缺口数，此时不会写出新工程。报告、证据、指标及另存目标都使用独立的新文件名。旧版 Python 三个位置参数仍可使用，已有报告不会再被覆盖。

## 单条接缝的只读校样

在 `exposure` 加 `--seam`。给两件的 ID、一个窄框和检查时刻即可。选区跟随 `back` 移动，在该件材料坐标里比较静止参考和各个姿态。可直接用刚做完 `pin` 的工程，或复用已确认的轮廓检查条件。运行[换回袖扣支点的实作](examples/exposure-evidence/cloth/assistant-review/joint.md)后可按相同局部区域重查。

```powershell
'{"front":"sleeve","back":"upper","region":[56,33,10,14],"times":[0,0.5,1]}' | node studio/cli.mjs exposure .out/offset.json - .out/seam.json --seam --sheet .out/gap.png --brief
node studio/cli.mjs exposure .out/center.json .out/seam.json --seam --sample 1 --reference .out/offset.json --sheet .out/join.png --brief
node studio/cli.mjs exposure .out/saved.json '@textile' --seam --metrics .out/contour.json --brief
```

- 前两条独立检查一条袖口。第三条复用上节已保存的印花接触条件。`--seam` 只读，不接受 `--apply-to`、`--keep-visible` 或额外的全局 `--view`。取样长边用 `resolution` 指定，默认 192。`--width` 也可覆盖它，范围为 16 到 1024。
- `startEmpty` 是参考姿态中两件都没覆盖的网格数。`opened` 是在参考中有覆盖、当前两件叠合后 alpha 不超过 4/255 的格数。若整幅实际合成的 alpha 也不超过 4/255，计为 `transparent`，图上标红。仍有其他绘图的格子计为 `otherPaint`，标橙。另将仍有覆盖但两件叠合的 alpha 降低超过 8/255 的格子计为 `thinner`，标蓝。静止已有的空白不会被报成新增开口。
- `peak` 先按新增开口格数，再按透底、覆盖减弱和最大透明度降幅选择。`firstLocal` 指向后件局部坐标中首个新增开口格的中心。`--metrics` 保留逐姿态数字。独立对照也按同一后件局部坐标取样，需保留该 ID 与材料坐标系。
- 颜色提示只反映指定区域的覆盖变化。第三件可能位于缝的上面或下面。是否需要改画，应结合原画和动作意图判断。骨骼接触位置与 IK 误差另用 `ai help audit` 查看。

## 四种观察结果

在后件局部坐标生成固定采样网格。静止姿态中前件 alpha 至少为 254/255，且当前姿态前件 alpha 至多为 4/255 的单元属于显露检查范围。下表按每个实际采样姿态记录像素。

| 字段 | 观察到的结果 |
| --- | --- |
| `complete` | 前件离开，后件本身有不透明的绘图。 |
| `otherForeground` | 还有位于后件之上的其他绘图遮盖此处。 |
| `maskedGeometry` | 后件表现为空，但在诊断副本中解除裁剪与遮罩后显出已有几何。 |
| `missing` | 前件离开、其他前件未覆盖，后件在原渲染及解除裁剪后都没有足够覆盖。 |

另以 `partial` 记录半透明边界。`missingUnion` 是各采样姿态的缺失并集，单位为局部采样像素。只有与作者指定的后件材质相邻的连通区域才进入候选。孤立的区域计入 `unsupported`。采样误差决定了可观察的最小空洞大小。

补片轮廓由这些区域的有向边界构建，保留孔洞，拟合容差为 0.55 个采样像素。它继承后件的运动父级，使用材质局部坐标。对象包围框渐变会取源路径的包围框和原渐变变换，建立用户空间的编辑用渐变，并引用原色标。源图路径、颜色与裁剪继续保留。候选再经过一次静止姿态同分辨率的局部 RGBA 对照；若静止像素改变，会给出原因。确认记录包含证据、参数、采样时间、分辨率、输入指纹和 `inferred:true`。同一事务里先修改源图或动作，也会使旧候选失效。

## 已验证的范围

粉发裙摆沿用工程当前的裙摆 ±22.44、大腿 ±16.83 参数幅度。在原有裙边和大腿的指定接触区检查 0 至 4 秒的九个时刻，3 秒时已有后件覆盖 1,528 个显露采样像素，本次缺失并集为 0。此记录只涉及指定接触区及这些采样姿态。

另有一组保留完整源几何的受控 SVG 对照。前后两片独立运动，第三件饰扣在局部遮挡，后片使用带变换的渐变。将曲边范围从原生后片中挖去后，25 个姿态的缺失并集为 8,524 个采样像素。补片用了 174 个编辑节点，重查空洞数为 0。与完整层的 48 帧对照中，任一 RGB 通道误差超过 8/255 的峰值从 3,437 个显示像素降至 75 个，静止画面逐像素一致。曲线边缘仍有采样、拟合及抗锯齿误差。相同几何改用蒙版制造空缺时，诊断识别出最多 7,196 个被遮罩单元，并保留原有几何。直边对照在同阈值下为 4,439 降至 0。验收脚本保存 JSON、确认后的可编辑工程、关键帧三栏对照图及经解码计帧的 H.264 回放。

前后件使用各自的局部绘序。可逆仿射后件和单射三角网格后件均可在运动中逆向采样材料，前件可选择完整变形表面。已验收的填充包括实心色、线性与径向渐变，以及使用用户坐标的图案。非线性后片用源三角的静止材料坐标贯穿整个回放；三角片折叠、重叠或接触点有多个逆解时，程序会拒绝生成补片。半透明纱、复杂滤镜、对象包围框图案、独立运动的材质子片和由新暴露区域推测的花纹均未通过成品验收。单张源图不能证明隐藏形状唯一，自动推定的边界仍需作者根据动作和画风确认。

仓库随附曲边和直边的离线回放、关键帧对照、逐帧数值、粉发采样记录，以及可继续编辑的曲边补片工程。[回归证据及来源](examples/exposure-evidence/README.md)

受控非线性衣片包含 8 个三角形，实际接触区涉及 7 片。在变形画布上实际点击三个位置，逆求材料点的最大坐标误差为 0.282 个 SVG 单位。固定 25 个采样姿态得到 8,525 个缺失采样单元，确认后重查为 0。独立完整源层的 48 帧对照中，通道差大于 8 的峰值由 3,471 降至 89 个显示像素。相同形状仅靠蒙版遮掉时峰值有 7,508 个单元被正确识别为有几何、受遮罩。运行 `python -B -X utf8 studio/test_exposure.py ./网格验收 --shape mesh` 可复现。[完整层同条件回放](examples/exposure-evidence/mesh.mp4) · [数值与采样范围](examples/exposure-evidence/mesh.json)

## 渐透明衣褶与现有衣纹的延续

将待修正的衣纹路径单独分组，在「局部显露与补全」选中「由两侧现存衣纹延续，可检查半透明材质」。也可给同一份 `studio.exposure(rule)` 规则加 `"coverage":"material-bridge"`。接口在采样副本中把材质填充设成白色，测量当前路径的覆盖范围；合成画面和确认后的源节点继续使用原始填充。已有透明渐变因此能与未画区域区分。描边、滤镜效果和祖先透明合成各有不同的覆盖含义，模式会检查使用条件。若路径自身的实际填色或透明度在被采样的姿态间变化，需要先把补片和材质接到同一控制上。

该模式只在曾由前件完整遮住、当前实际露出的局部材料坐标中提出补片。算法沿 48 个等角方向扫描相邻栅格。某点至少在一个方向上被两端现存的材质包围，且中途没有原图已可见的空白，才有衣纹延续依据。剩余区域会计入 `unsupported`。该假设适用于局部平顺、能找到延续段的衣纹。转折、自由花纹、多层纱、只有一端可见的纹样仍需局部确认或补画。补片的偶奇填充规则保留其自身的孔洞。单路径透明度、填充透明度和源渐变色标共同影响补片。静止姿态对修前画面的 RGBA 比较继续执行。

Niabot 的渐透明袖褶和 stilg4r 的围巾色带都保留了作者的完整底层。先封存原作、局部范围和动作，再给待补全算法输入实际缺失几何的工程。17 个姿态中，与作者图层的画面通道误差超过 8/255 的峰值，衣袖在缺失、原方法、新方法三种条件依次为 1,121、485、30 个显示像素，围巾为 4,026、9,070、276。两个完整原稿对照都未产生补片。安全移除、撤销、编辑器确认、保存重开及静止源像素检查见完整记录。[登记、独立真值与未解决误差](examples/exposure-evidence/cloth/README.md)

## 修复原生衣纹轮廓

在同一面板中选择「修复原生衣纹轮廓」，或使用 `studio.exposure({...rule,coverage:"material-contour"})`。对完整内孔和有两侧曲线证据的切口，界面显示实际显露的材质像素数。预览后通过 `exposure.apply` 和确认说明写入原路径。默认只在新补区依据登记采样间距做精确曲线细分，`contourMode:"unsplit"` 可执行单段对照。确认前会核查接触区以及长边至多 1024 像素的全画幅静止 RGBA。有点索引绑定或后续被编辑的轮廓会给出处理提示。[两例原画及对照](examples/exposure-evidence/cloth/native-contour/README.md) · [第三作者首测和拒判原因](examples/exposure-evidence/cloth/third-author/README.md)

作者将外轮廓单独绘制时，可在「已确认共用此边的独立描边」指定对象，命令字段是 `rule.outline`。两端的位置、邻近控制点、绕向和采样动作中的相对局部坐标均需吻合。当前支持实色、平端、无虚线和标记的一条开描边。确认后填色和描边一起写入，同一条撤销命令可恢复两者。已有控制点绑定和后续有冲突的编辑会得到提示。[缺失裙边的两项实际对照](examples/exposure-evidence/cloth/third-author/README.md)

当两条原生直边之间存在已确认的单一折角，可在同一面板勾选折角，或传入 `contourMode:"corner"`。顶点由两侧的前向射线求交得到。程序核对原有接触区域、动作证据及默认画面；五度以内的近似平行方向、反向求交和曲边均会拒判。[第四作者披风的首测与局部确认](examples/exposure-evidence/cloth/cape/README.md)

原生轮廓能在同一条源路径上延续填色和实色实线，检查描边两侧是否也落在确认过的遮挡内。若作者能确认缺口两侧原属同一条三次贝塞尔曲线，可在面板勾选该项，或向 `studio.exposure` 传入 `coverage:"material-contour"` 和 `contourMode:"source-span"`。该选项会复核相邻段的全部控制点并检查默认成品。预览报告含后件坐标下的几何误差，确认后可撤销并恢复原来的源分段。[复杂衣料的三个条件与操作实例](examples/exposure-evidence/cloth/patterned-kimono/README.md)

原生轮廓补全直接使用原填色路径的图案或渐变。面板显示材质 ID 以及是否依赖对象包围框，确认记录保存有效的平铺单位、图案内容单位和视口依据。对使用对象包围框且修后包围框改变的材质，检查会提示先固定材质坐标；使用用户单位或补全后包围框相同的材质继续作运动与静止像素检查。图案可通过局部 `href` 继承。当源缺口之后还有以相对 `m` 开头的子路径，内孔补全也会保留下一子路径原来的位置。[五种半透明材质、旋转反例和逐帧回放](examples/exposure-evidence/cloth/paint-frames/README.md)

当轮廓包围框变化、并希望保留修前的纹样位置时，勾选「固定可见材质坐标」或给显露规则传入 `paintFrame:"keep-visible"`。补全会为这条路径生成引用原材质的独立渐变或图案，保存用于换算的源框。撤销和移除修正会恢复原始路径及填色样式。全图静止像素检查与姿态采样继续生效。[可运行命令、可编辑样例及两种完整轮廓的实测差异](examples/exposure-evidence/cloth/paint-frames/fixed/README.md)

原生轮廓模式会区分 SVG 组的不透明度与前件自身的透明度。共有半透明组中的不透明前件可在组内完全遮住底布，每个姿态的 `groupOpacity` 保存实际组层级和数值；预览、成品和保存的 SVG 继续使用作者的组效果。前件本身透光且默认姿态处处只有部分覆盖时，会报告证据不足。另一种独立绘制补片的模式仍要求单独核查透明祖先。[嵌套组、参数、网格、可见发纹及未通过的条件](examples/exposure-evidence/cloth/group-opacity/README.md)
