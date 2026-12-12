# 结构分析与自动绑定

### 智能体接手已有画稿

按[绑定与复查示例](../svg-live2d/references/08_智能体绑定与复查.md)直接检查源画和已有控制。部件漏检时可用 `structure.part` 补建，无需先运行视觉分析。用 `structure.analyze` 提取名称线索时，马尾、长发、后发和发辫能作为头发候选。仅有部件名称无法确定转轴。

智能体执行 `structure.part`、`structure.confirm`、`structure.reject` 或 `structure.connection` 时，在该条命令写入 `"reviewer":"agent"` 和非空的 `note`。来源保存为 `agent-review`，可在 `review-structure` 返回的历史、候选或连接记录中核对。已有交互操作沿用本地复核。用 `preview` 先试摆，确认源指纹和修订号仍相符后再保留变更。

再次点击“从 SVG 提取候选”或执行 `structure.analyze` 时，Studio 重新计算并合并复核记录。如果结果只有顶层 `sourceRevision` 不同，工程版本、历史游标和重做分支保持原样，文件命令也会保留原工程和 `.bak`。画稿、画幅、资源指纹或合并结果变化时仍可撤销和重做。此前保存的历史不会被自动清理。

### 可选的识别候选

在离线编辑器的“结构分析与局部确认”中可从原 SVG 的标签、中线和源几何提取候选。它记录使用了哪些标签。通过 `serve` 启动本地编辑器后，还能运行可见图像分析，或选择 PNG、JPEG、WebP 生成单独的可编辑工程。实际使用图像模型需要 Python、Playwright、Chrome 和已准备好的模型权重。工程内的离线编辑与播放可以独立运行。[依赖、许可与权重位置](release.md) · [识别模型](vision/weights.py)

如果视觉分析漏掉了整件饰品或衣物，可以在图层树选中原稿对象，在“从选区补建部件”填写归属及可选转轴，再预览和应用绑定。命令 `structure.part` 接受 `id, targets, kind, owner?, axis?, note?`，返回记录的部件 ID 为 `review/名称`。两端使用静止原图坐标。复核记录保留源指纹和所选对象；重新分析会保留手工补建的部件，改稿后重新绑定需要确认新依据。更改对象后再次应用绑定会移除该部件旧目标上的自动绑定。原画中被遮住的形状仍按未知记录。

已经在「肢体归属与随骨绑定」中标出的关节可作为局部转轴根点。在「从选区补建部件」里选择关节，再指定端点。对应命令可写成 `{"op":"structure.part","id":"shoe","kind":"accessory","targets":["shoe-paint"],"axis":{"rootJoint":"right_ankle","tip":[140,460]},"note":"原画确认"}`。部件会保存当时的根点、关节名及关节修订号。如果后来挪动了关节，再绑定前需以同一部件名保存新轴。已制作的动作可以继续回放。[两个完整角色的操作与结果](examples/holdout/footwear-context/missing-ankles/manual-binding/README.md)

```powershell
python -m pip install -r studio/vision/requirements.txt
python -m pip install playwright
python -X utf8 studio/import_svg.py studio/examples/holdout/Animegirl.svg ./分析源.json
node studio/cli.mjs analyze ./分析源.json ./候选.json --project ./角色与候选.json
node studio/cli.mjs analyze ./立绘.png ./图像候选.json --raster --max-side 640 --project ./重建工程.json
node studio/cli.mjs serve ./角色与候选.json 4173
```

可用 `PUPPET_MODEL_DIR` 指定权重目录。全身解析和姿态权重按源码列出的 URL 获取并校验 SHA-256。人脸专家存在时自动启用，`--general` 可强制只用全身模型。复现时应核对候选的 `reference.portraitExpert`。采样分辨率、外部权重和源文件都会影响结果。

## 可见结构、推断与确认

| 字段 | 来源与使用 |
| --- | --- |
| `parts[].targets / visible` | 原生对象稳定 ID；RGB、独立可见颜色通道与原 SVG 用同一画幅。位图输入先在分析分辨率按材质、64 色色表和像素格点边界生成实际路径。 |
| `parts[].kind / owner` | 可见材质或部位和逻辑归属。身体、皮肤、脸、衣物、头发、饰物、背景和未知分别保存。模型票数不足时拒判。 |
| `parts[].completion`、`hairTracks` | 原有局部、不可见轮廓的假设、所依据的连接证据各自保存。头发穿过遮挡的曲线可能有多个解。 |
| `connections`、`occlusion` | 发根、主子束或跨段候选、静止 T 结点及其局部方向；运动遮挡由经配置的渲染规则执行。 |
| `axis / anchorCandidates` | 原始中线、推断人体关节轴、材质接触轴候选或初始化用的范围轴。应用时可指定独立运动父骨。 |
| `status / evidence / confidence / confirmation` | 来源、模型投票或拒判、局部复核记录和源指纹。修订号或源图不符的外部候选会被拒绝；旧工程可以在局部重新确认后继续绑定。 |

从彩色 SVG 读取部件时，以 24 位对象编码分八次绘制三组独立二值通道，保留透明渐变、图片、实例与遮罩的实际 alpha。在混色区域读取占主导的绘图对象，接近各半的覆盖或无效编码标为无依据。数值阈值与单元测试由读取器维护。几何控制、逻辑归属和局部前后关系可独立调整。[像素读取](vision_capture.py) · [真实 HTTP / CLI 与透明度验收](test_vision_service.py)

## 拟定并提交绑定

在「结构分析与局部确认」展开「局部候选与绑定影响」。选择左右候选后，两幅图使用同一局部画幅与参数。高亮只着色所选原图对象仍可见的部分；在前景遮住的位置，前景照常绘制。虚线表示来源给出的静止轴，实线显示实际刚性试绑轴。在范围纵轴只有几何依据时，面板标明其来源。候选附着点、基于颜色的建议、早先的归属与待定发束连接分别保留依据。列表指出已有绑定与候选试绑将写入的条目。出现现有蒙皮冲突时，面板显示不能试绑的具体原因。

拖动比较参数以及切换左右选项只影响临时副本。可采用其中一项，并自行选择是否同时提交试绑。两项处理共用一条版本和源指纹受保护的历史记录。保留待定的连接单独复核。“确认前的推断”保留来源当时已记录的转轴和逻辑父级。旧记录缺少转轴时，该归属对照使用当前轴。保存后，可查看确认说明、已撤回记录和关联对象。

```powershell
node studio/cli.mjs review-structure studio/examples/animegirl.svgrig.json path15325
node --test studio/test_structure_inspection.mjs
python studio/test_structure_comparison_ui.py
```

浏览器和实时会话可调用 `studio.reviewStructure(id)` 以及 `GET /api/review-structure?id=部件ID`。Animegirl 已参与研发，属于回归样本。其衣片 path15325 的范围轴与既有衣料接触候选，在相同 260 × 180 画幅中，中性姿态像素完全一致。−15°、7.5°、15° 时，预乘通道差超过 8/255 的像素分别为 1546、1093、1441。数值反映候选对回放的影响；单张立绘保留隐藏附着方式的不确定性。独立遮挡试件核对了前景颜色、保留待定连接、撤销重做和重开。

下例使用水晶精灵原 SVG 的稳定 ID。执行批次前可使用同一份 JSON 调用 `preview` 保存候选工程，或在界面点“预览绑定”。

```powershell
python -X utf8 studio/import_svg.py toolkit/example/character.svg ./绑定练习.json
'{"op":"structure.analyze"}' | node studio/cli.mjs apply ./绑定练习.json -
'{"op":"batch","commands":[{"op":"structure.confirm","id":"back_hair_R1","value":{"kind":"hair"},"note":"核对源图中的右侧后发束"},{"op":"structure.bind","id":"back_hair_R1","parameter":"swing"},{"op":"pose","values":{"swing":12}}]}' | node studio/cli.mjs apply ./绑定练习.json -
node studio/cli.mjs observe ./绑定练习.json ./绑定极限.png --pose '{}'
```

实时 `POST /api/command` 支持 `structure.vision`，返回基于当前文件的候选并保持磁盘工程原样；用 `structure.import` 提交。`structure.fromRaster` 接受 `title`、图像 `data` 的 base64、可选 `maxSide` 以及当前 `expectRevision`，返回一份新的可编辑工程。低置信部件可局部确认或拒绝，选择好的发束连接可用 `structure.connection` 登记。确认数据能随工程保存、撤销和重开。

真实实验固定了画幅、输入和动作，分别记录“准确、错误、拒判”。现有角色的动作、划分、独立点位、失败转轴与原图许可见随附记录。可见点评分不能衡量未提供的隐藏轮廓；真实画师修正时间尚待测量。[可见归属及转轴实验](examples/holdout/README.md) · [位图回放与改色证据](examples/holdout/raster-evidence/results.json)

## 根据少量确认提出材质建议

本机 Studio 中先确认一个或多个可见原稿部件，然后打开「结构分析与局部确认 → 用已确认部件复核归属」。选择「附近实色」或「原画视觉特征与实色」，点击「生成建议」。可以分别在画布定位每个建议绘片和它引用的确认部件，查看色差、视觉相似度与最近竞争类别的差值。勾选要采用的绘片后，点击「采用勾选的建议」。它们会以候选身份保存，供进一步确认、设轴与绑定。撤销一次会还原本次所选的全部绘片。改稿或切换工程后需重新生成建议。

颜色比较使用 CIELAB、空间距离与竞争色差。视觉特征模式将每片原画实际可见的像素汇集到 DINOv2 特征格上，比较同图中已经确认的源件。置信分值表示相似度。该模式需要已有 Python 视觉依赖，首次准备权重可执行 `python studio/vision/weights.py dinov2-small.onnx`。复核运行时从本地读取已校验的模型。带有原始观测的 RGB 重建工程在原像素上比较。[特征模型](https://github.com/facebookresearch/dinov2) · [固定权重及来源](vision/weights.py)

文件命令 `node studio/cli.mjs review-paint ./已确认工程.json ./建议.json --method context` 生成可检查的候选文件。实时分析命令为 `structure.reviewPaint`，其 `method` 可取 `color` 或 `context`。用 `structure.applyPaintSuggestions` 提交时，`value` 传入本次候选结果，`parts` 仅列实际选择的部件 ID。工程修订、源指纹、源件与种子失败时整笔回滚。

第三位作者的独立原图共 41 个点。没有确认时，材质合并版判对 8 个、错 13 个、拒判 20 个。另做四个对象的局部确认，排除这些对象上的全部点后，剩余 34 点的正确数由 8 升至 17，剩余 5 错和 12 个拒判。这组辅助结果只衡量同图操作。[预登记与两个实验](examples/holdout/third/README.md) · [权重准备](vision/README.md)


## 原画上的局部材质标记

点选整图检查材质时，可在「结构分析与局部确认 → 检查原画覆盖」看到该点所属源件的连通可见像素。高亮依据是本次取景中由同一原生绘片主导的八连通像素。一个连通区域可能跨越脸、颈或衣物。选材质、填写原稿依据后，「记录此点材质」只确认所点位置。可在同一个原件上保存多个判断，撤销、撤回或重开后复查。不同点的判断与整件候选冲突时，默认整件绑定会给出局部蒙皮的处理入口提示。整件去层与材质传播也会排除冲突归属。

`坐标.json` 是静止 SVG 用户坐标列表。以下 PowerShell 命令查询原稿并保存首个可见像素的判断。撤回时把 `id` 设为已存标记 ID，`kind` 设为 `null`。查询 `studio.reviewStructure(部件ID)` 可读取相关点的依据，改稿后工程保留旧记录和原图指纹。

```powershell
node studio/cli.mjs source-samples 角色.json 观测.json --points 坐标.json --islands
$paintSample = Get-Content -Raw -Encoding utf8 观测.json | ConvertFrom-Json
@{op="structure.paintWitness"; value=$paintSample; sample=0; kind="skin"; note="原画颈侧可见皮肤"} |
  ConvertTo-Json -Depth 100 | node studio/cli.mjs apply 角色.json -
```

## 发丝连接的可见端与隐藏路径

从可见发丝分析中查看自动配对、其他可行配对和已拒绝配对。确认后可用 `structure.bindConnection` 选择发根侧，各绘片共同沿原稿弧长运动；使用 `structure.connection` 撤回会移走此决定产生的绑定。漏配可以点选或用 `structure.addContinuation` 指定两端，并记录推断依据。原稿编辑后，过期端点需要重新分析和复核。两个绘片保留各自的稳定 ID 和源绘序，控制曲线可编辑。[配对成绩、完整操作和重放](examples/continuation-evidence/README.md)


## 复合路径中的填色和孔洞

在「结构分析与局部确认 → 检查复合路径的填色和孔洞」指定原稿路径和子路径序号，或从画布取选中的路径。子路径按原稿 `M` / `m` 的顺序从零编号。点击面板里的原画，可按画面位置找到子轮廓，无须手数。弹出的列表保留嵌套、边界相邻的多个解释，允许手动选择。这里检查原稿几何，点击处实际可见的画色要继续按「测量这条子路径」核实。程序也可用 `await studio.sourceStroke({contour:"path618",point:[x,y],pixelSize:864})` 取得相同候选。编辑器用同一画幅分别渲染完整原稿、省略该子路径及隐藏整条路径三种情况。蓝色表示省略后失去的绘片贡献，橙色表示省略后新出现的绘片贡献，紫色表示其他画色变化。默认比较黑白底上的预乘颜色，阈值为 8/255。可据此辨认孔洞、依赖相邻轮廓的填色，以及当前视图中被挡住的部分。

填写「新绘片 ID」后，Studio 会核对直接绑定，并按输入的测量尺寸检查整张静止原画。能安全迁移且所有像素差值在 2/255 内时，才提供「保存为独立绘片」。返回的批量命令带有原稿指纹和修订检查，支持整体撤销重做。

| 原稿控制 | 分离后如何编辑 |
| --- | --- |
| 只有父组在动 | 两片留在同一父组，不重复绑定 |
| 整件单骨或多骨权重 | 自动给新片建立独立蒙皮，权重沿用原片。可在两片上分别调整 |
| 变形器驱动的普通材料网格、逐顶点权重网格 | 以 `meshLink.set` 共用主网格。在原对象编辑变形器或顶点权重，两片一起更新，绘画路径仍可分别编辑 |
| 关键形、直接绘序、材质轨、局部补片、受区域约束的网格等 | 无法安全迁移时不生成事务。先看报告的 `separation.reason`，按提示把共同控制移到父组或解除相应依赖，拆分后重新绑定 |

执行后按实际角度和输出尺寸复查，并放大核对抗锯齿。静止通过、顶点对齐都不能证明运动中每个边缘像素不变。

```js
const report = await studio.sourceStroke({
  contour: "path618", subpath: 12, pixelSize: 864, splitId: "reviewed-hair-shade"
});
if (report.separation?.command) await studio.dispatch(report.separation.command);
```

把相同查询写入 `query.json`，再运行 `node studio/cli.mjs source-stroke 工程.svgrig.json query.json 报告.json` 可取得同一结果。查询可省略 `splitId`，该模式只观察原稿。截图中局部轮廓可见，并不能确定它应跟随的运动表面。
