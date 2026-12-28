# 参数形状、骨骼与曲线

在 Studio 的「参数形状、骨骼与附件」中选择一种建模条目。新建会带入当前 SVG 对象。选择已有的骨骼、网格或曲线后，展开「图上编辑骨点与网格」，可以拖动骨根、骨端、中线节点或网格顶点。每次放开鼠标产生一条可撤销的文档命令。图中显示静止参考姿态，播放器使用同一份工程中的动画参数。

点击「展开骨点与网格大图」或父子变形器中的「展开修形大图」，可在主舞台操作同一个局部编辑器。滚轮以指针为中心缩放，中键拖动平移，H 切换手形，0 回到局部全图。按住右上方「按住看效果」可以查看角色当前姿态，松开回到原局部。用「返回舞台」或 Esc 恢复原来的主镜头。调整视角不产生撤销记录。

[粉发少女的完整工程](examples/pink-costume.svgrig.json) · [主束分叉的可编辑夹具](modeling-fork.svgrig.json)

## 在图上制作两个参数的组合修形

在画布选中要变形的 SVG 对象，选择「参数关键形状」，展开「创建二维关键形状与控制笼」。填入两个不同参数的 ID，各自的格点值按递增顺序填写。创建时会复用已有参数、材质网格和权重。新对象通过静止局部边界生成控制笼。参数、网格和形状作为一个可撤销的 batch 提交，使用 param.set、skin.set、form.set。

在二维格点表中选择一组横、纵参数值，拖动局部画布上的控制点。拖动时原 SVG 的色块和内部线条会一起预览，松开提交一次 form.key。空心格点使用中性修正，实心表示该位置已有关键形状。「清除当前格点修形」可撤销。「在角色上应用格点姿态」会同时设置所选参数，把该格点放入角色全部骨骼与变形器的组合中查看。三轴和四轴形状沿另外的参数值显示二维切片。密集格点按当前位置显示附近九行、九列，可以用轴列表跳转。

在仓库根运行 `node --test studio/test_modeling_form_grid.mjs` 与 `python studio/test_modeling_grid_ui.py`。浏览器从空工程创建两级局部变换与 3 × 3 格点，拖点前后的材料预览相差约 1950 个像素，差值阈值为 8/255。六个双轴组合的顶点与独立双线性结果吻合，280 × 200 的峰值回放与保存重开的播放器像素一致。此项验证使用人工选定的对象和新建规则网格。成熟编辑器的参数联动操作可参见 [Cubism 参数面板](https://docs.live2d.com/en/cubism-editor-manual/palametorpalatte/)。

### 编辑后重新求值

运行 `python studio/test_derived_cache_ui.py`。同一个已打开的编辑器依次改变嵌套绘制父级、渐变色标、裁剪路径、同 URI 的 PNG 内容及静止网格。每次修改后重新打包独立播放器，在 300 × 200 像素下比较五个往返采样时刻，涵盖静止、动作峰值与回跳。六种工程状态的 30 组编辑器与播放器图像逐像素一致，六个静止态亦与独立编写的原生 SVG 一致。各次修改在动作峰值分别改变 20962、14374、7258、588、1141 个像素，差值阈值为 8/255。变形后材料点与独立根坐标计算最大相差 2.87e−14 单位，连续五次撤销、重做均恢复对应图像。试件采用一个二维材料面、一个旋转父组和一个 PNG 资源。

## 工程字段

|命令|工程位置|编辑与执行|
|---|---|---|
|skeleton.set / reparent / remove|rig.bones|骨根的 x、y、angle 在父骨静止局部系中。长度沿本骨局部正 x 轴，角度为度。可独立驱动 x、y、angle。更换运动父骨时可保留静止世界位姿。|
|constraint.set / move / remove|rig.constraints|按列表顺序求单骨或双骨 IK、路径跟随、局部旋转范围、父局部或 SVG 根坐标变换复制。可混合、重排，并比较 IK 求解时与最终的端点距离。|
|skin.set / auto / rebind / weight / remove|rig.skins|整件刚性或多骨混合、逐顶点权重、三角网格。按骨距生成权重时可限制候选骨和影响数。重新贴合边界保留三角索引、顶点数及形状格点。|
|form.set / key / remove|rig.forms|1 至 4 个参数轴。格点可设置移动、旋转、缩放、透明度、可见性和每个网格顶点的局部位移。多参数用多线性格点插值，可仅在组合极限添加修正。|
|curve.set / fromSpine / remove|rig.curves|用三个以上 SVG 静止坐标的中线节点建立弧长表。各控制站由参数驱动转角。子束通过主束的弧长位置和截面区间连接。可从源码中的 data-spine 初始化。|
|slot.set / select / remove|rig.slots|附件 ID 对应 SVG 对象 ID。可选择附件或用参数阈值换装，已隐藏的备选附件也能显示。|
|order.set / remove|rig.orders|在指定闭区间重排同一父级的选定绘制片段。其它兄弟保留原槽位，离开区间恢复源顺序。|

通用骨控制使用 skeleton.set。原头部层级、投影、眼睑等配置由 binding.set 编辑，两组控制可以同时使用。所有命令都可放入 batch，可通过 expectRevision 检查工程版本。

## 同时使用骨骼和关键形状

下面的命令在粉发工程中为头顶蝴蝶结添加一个转头和侧倾同时到达极限时生效的修正。在复制的工程上执行可以直接看到变化。

```powershell
Copy-Item studio/examples/pink-costume.svgrig.json "$env:TEMP/pink-study.json"
'{"op":"form.set","value":{"id":"bow-correction","target":"bow","pivot":[650,168],"axes":[{"parameter":"yaw","keys":[0,12]},{"parameter":"roll","keys":[-3,0]}],"keys":[{"at":[12,-3],"value":{"angle":7,"move":[3,0]}}]}}' | node studio/cli.mjs apply "$env:TEMP/pink-study.json" -
node studio/cli.mjs pack "$env:TEMP/pink-study.json" "$env:TEMP/pink-editor.html" editor
node studio/cli.mjs pack "$env:TEMP/pink-study.json" "$env:TEMP/pink-player.html" player
node studio/cli.mjs undo "$env:TEMP/pink-study.json"
node studio/cli.mjs redo "$env:TEMP/pink-study.json"
```

骨骼先在父局部累积 FK，按约束重算受影响的目标。材质点从静止位置出发，依次应用关键形状、局部弹性、蒙皮和连接修正。独立绑定的子对象抵消已继承的骨变化。绘序、附件可见性和局部遮罩在图形求值后作用。轮廓、图案、线条、渐变和原裁剪一起通过同一片仿射。源码路径和资源 ID 保存在 source.svg。

对静止三角，程序以源图直接显示。发生非仿射变形时，运行时为每个三角创建引用原 SVG 子树的绘制片，并保留源 SVG 编辑入口。若模型运行时报告 folded，请检查折叠三角、动作极限和网格。独立骨绑定的附件可放在同级绘制片段中。曲线半宽需覆盖要参与变形的实际图形，过窄的横截面会裁去超出区域，宽度应在编辑时检查。

## 画骨链与移动 IK 目标

在「参数形状、骨骼与附件」选择「骨骼」，打开「在静止原稿上建立骨链」。指定名称和运动父骨，再依次点选骨根、关节和末端。一笔提交的所有骨段共享一条历史记录。命令中的点位于静止 SVG 根坐标，写入工程前会逐段换算到各自的运动父骨坐标。

```json
{"op":"skeleton.chain","parent":"base","ids":["upper","lower"],"points":[[25,50],[57,53],[92,64]]}
```

在「骨骼约束」下打开「在舞台上编辑 IK 目标」，选择一根骨或相连的父子骨，确定目标使用 SVG 根坐标或另一根骨骼。点击舞台或直接拖动圆环，即可在当前姿态更新目标。青色显示受控骨和末端，虚线连接求值后的末端与最终目标；不可达时仍显示实际误差。面板可以改变弯曲方向、混合程度和约束执行次序。蒙皮画布会列出当前顶点实际参与求值的骨及归一化权重。建链点、目标和权重可继续在工程中修改。[示例工程](examples/chain-evidence/chain.svgrig.json) · [可达及越界目标对照](examples/chain-evidence/ik-stage.png) · [Spine 的 IK 操作参考](https://esotericsoftware.com/spine-ik-constraints)

### 在某一帧扶住物体

在「潮汐钟楼」选骨骼约束 `touch`。打开「在舞台上编辑 IK 目标」，已有动画的约束默认进入「在当前帧打键」。时间轴移动时圆环和表单跟随目标键。拖动圆环时预览手臂，松开只写目标 X、Y，按 Esc 取消。若目标骨之后又被另一条约束推动，圆环按 IK 求解时的坐标换算，红虚线仍表示最终距离。

* 只改目标或混合时选「只记目标」或「只记权重」。点「记录当前 IK」会同时保存目标、权重和该骨链可用的弯向、距离、拉伸、压缩及面积选项。主轴和片段中的这些开关均用 0、1 保持键。单骨允许压缩，双骨可设置弯向和软伸直。默认的「保留关节偏移」中，拉伸优先于软伸直，保持面积优先于等比缩放。
* 在空白权重轨上把混合设为 0，0.50 秒用「接管至 1」，3.25 秒用「释放至 0」。过渡默认六帧，帧率取自「跨轨关键帧与曲线」。24 fps 的接管在 0.75 秒完成，30 fps 在 0.70 秒完成。中间已有键时会停止并保留原键，起止点的键按指定权重更新。一次操作对应一次撤销。
* 「轴线对齐」适用于需要把腕关节放在首骨轴上的装置。首骨非等比或启用拉伸且混合权重大于零时，次骨局部纵向偏移按零计算。软伸直使用切线连续的二次过渡，过渡带宽与次骨横向比例有关。此模式只在首骨等比、软伸直为零时允许超出末端。求解方式保存在静止约束中，不随开关键切换。
* 2.00 秒时，关闭拉伸、软伸直距离设为 32，点试摆，末端与手柄相距约 26.6582。返回原姿态后恢复拉伸和面积保持。双骨拉伸沿实际关节连线，可处理偏置、竖直关节。子骨完整继承。可以在骨骼属性帧给首骨分别写横向缩放、纵向缩放和剪切，手掌依然沿着目标移动。

运行 `node --test studio/test_ik_keys.mjs` 和 `python studio/test_ik_keys_browser.py` 可复测按帧切换、舞台拖动和发行页对照。

运行 `node --test studio/test_modeling_chain.mjs` 与 `python studio/test_modeling_chain_ui.py`。后者在旋转、缩放与剪切的运动父骨和不等比 SVG 视口中用真实指针创建双骨，在目标骨移动的姿态直接拖动并撤销、重做。样例目标可达残差为 1.42e−14 SVG 单位，越界残差为 58.3754 单位；五个循环时刻与保存重开的播放器逐像素一致。可用 `--evidence 目录` 重新生成工程、截图和数值。[实测记录](examples/chain-evidence/check.json)

## 发束和分叉

如果不同中线驱动的是同一块完整的 SVG 材质，可在每条曲线的「原画中线与绘制表面」内选择同一个目标，勾选「主束和子束同属一块完整材质」后保存。命令对应 `curve.set` 的 `value.sheet.material = 'continuous'`。先保存主束，再保存以 `parent.at = 1` 连接其末端的子束。父/子使用同一组接缝顶点和透明度采样。两支截面在静止时面积相交时，可在平行截面模式用 `sheet.trim.start` 或 `sheet.trim.end` 指定根 SVG 坐标中的源分界折线。不同材料和前后交叉保留各自的绘制对象。[真实作者的渐变分叉、完整工程与失败对照](examples/hair-fork-evidence/README.md)

curve.fromSpine 接受目标 SVG 原有的 data-spine。给定 localToRoot 时，导入器按这份静止仿射矩阵换算中线，以支持带 CSS 变换的图层。曲线保存的中线、半宽和误差均使用 SVG 根静止坐标。驱动站的 u 为归一化静止弧长，u=0 的截面固定。宽度数据为 [u, 半宽]。子束的 parent.at 指向主束的弧长站，parent.span 在 [-1,1] 的主束截面上选取共享区间。夹具的两个子束分别使用 [-1,0] 和 [0,1]。

中线使用原模板已有的 Catmull-Rom 和弧长思路。Studio 将每段转换成三次贝塞尔，按控制包络到弦的距离细分。绑定时再按授权动作范围和角度变化增加固定材料站。回放只更新这些站点的局部方向和位置。子束继承主束截面的移动和旋转，两个边端点则与屏幕上的实际主束截面配对。源图层、骨父级和逻辑主子束可以分别指定。通用模板的刚性 MLS 保留为局部对照。[通用模板](../svg-live2d/template/puppet.js) · [曲线求值](skin-curve.mjs)

以下实验使用合成的同一主束和两支子束。在相同的静止/运动中线和 41 个参数姿态上，独立刚性 MLS 的最大接缝为 1.2754 个 SVG 单位，显式共享截面为 0。源 Catmull-Rom 取 903 个独立参考采样，容差 0.13 时实测最大曲线到折线距离为 0.0903。另将 100 单位直束弯曲 60°，与解析圆弧比较，容差 0.8、0.12、0.018 的最大误差分别为 0.5234、0.1082、0.0167。这些结果只覆盖对应曲线、角域和样本。[误差实验](test_modeling_curve_quality.mjs)

## 验证

```powershell
node studio/test_modeling.mjs
node studio/modeling-fork-build.mjs
node studio/test_modeling_curve_quality.mjs
python -X utf8 studio/test_modeling_browser.py --output "$env:TEMP/modeling-frames"
python -X utf8 studio/test_modeling_pick.py --output "$env:TEMP/fork-picking.json"
python -X utf8 studio/observe.py render studio/modeling-fork.svgrig.json "$env:TEMP/fork.mp4" --fps 24
python -X utf8 studio/verify_pink.py "$env:TEMP/pink-evidence"
```

浏览器专项检查包括嵌套骨蒙皮、两个参数共同修形、独立 CSS 层级和 use 实例、附件显示、共享骨与弹性、可见裁剪、分叉接缝、拖动骨端与多参数格点、修改顶点权重和回跳。分片由同一目标坐标中的像素覆盖决定内部共享边的归属，外轮廓沿用源笔画的抗锯齿。已采样的分叉网格内部接缝颜色与静止材质的最大通道差为 1。[浏览器记录](modeling-evidence/browser.json) · [分叉回放对照](modeling-evidence/fork.png) · [织物回放对照](modeling-evidence/costume.png)

离线编辑器在分叉两端极限共测试 8 次点击。图中的每个活动分片可以选回其绑定的 SVG 源组，遮罩外的点击可选中下方纸面。选中下支后编辑源组透明度改变 4,868 个像素，撤销恢复原图。4 秒播放器回放共 96 帧，循环接点的 PNG 完全相同。[分叉成片](modeling-evidence/fork.mp4) · [点击验证](modeling-evidence/picking.json) · [曲线误差](modeling-evidence/curve-quality.json)

粉发工程的独立原始 SVG、默认姿态及循环接点在固定 561 × 701 视口的最大像素差均为 0。前腿爱心在 96 帧中有 12,044 个网格取样可见，52 个由真实裙面覆盖。前梢改绑手腕时，在正负极限检查的活动遮罩误差小于 0.00004 屏幕像素。[粉发成片](examples/pink-evidence/combined.mp4) · [关键姿态](examples/pink-evidence/poses.jpg) · [裙边与爱心](examples/pink-evidence/hem-heart.jpg) · [实测记录](examples/pink-evidence/verification.json)

粉发工程沿用人工分层原画和人工骨点，38 条中线取自源 SVG。分叉示例是人工构造的数值夹具。完整创作质量、隐藏原形和未见角色自动识别需要独立数据验证。

## 检查约束顺序与最终 IK 误差

打开「参数形状、骨骼与附件」，选择「骨骼约束」和一条 IK。面板显示当前帧求解时和最终的目标、末端、距离，单位为根 SVG 用户坐标。后续约束移动目标、末端或它们的祖先时，面板按执行顺序列出产生位移的约束。选择「提前执行约束」或「推后执行约束」可调整顺序，支持撤销。已有 API `constraintError[id]` 返回最终距离；完整快照位于 `studio.observe().modeling.ik[id]`。

```js
studio.dispatch({op:'constraint.move', id:'reach', index:1}) // 目标位置从 0 开始
studio.observe().modeling.ik.reach
```

同一可编辑夹具在固定 400 × 360 视口实点「推后执行约束」，重新排序后末端距离从 14.1421 降至 0，两个姿态有 14,411 个像素的通道差超过 2。保存重开的编辑器与播放器逐像素一致，撤销和重做都恢复对应画面。[图像对照](modeling-evidence/ik-order.png) · [编辑器实测](modeling-evidence/ik-editor.json)

更换运动父骨时，面板默认保留选中骨和后代的静止世界位置与方向。结构化命令为 `{"op":"skeleton.reparent","id":"driver","parent":"mount","keepWorld":true}`，新父级使用 `null` 可移到根。`keepWorld:false` 则保留原父局部数值。已建立的参数驱动继续在新父级局部系中求值；两根祖先有不同动画时，动作会随新层级改变。跨两个旋转父级的数值测试中，选中骨和子骨的静止世界矩阵最大差为 2.23 × 10⁻¹⁶。改变有效双骨 IK 链时须同时重新配置对应约束。

在 `fec3b3c` 上，单骨先命中 (10, 0)，后续约束把目标移动到 (0, 10)，最终距离实际为 14.1421，原诊断给出 0。反过来让目标和末端随共同祖先同步转动，最终实际重合，原诊断却给出 14.1421。现在两个案例的读数分别为 14.1421 和 0。回归也覆盖移动目标祖先、移动末端祖先、先后移走再移回和无关约束。[修改前](modeling-evidence/ik-order-before.json) · [修改后](modeling-evidence/ik-order-after.json)

跨运动父级复制时可设置 `space:'world'`，平移偏移用 SVG 根轴，旋转用度；支持选择 `x`、`y`、`angle`，并通过 `mix` 混合。缺省 `space:'local'` 继续使用各自父骨局部值。角度限位也按 `mix` 混合。声明执行顺序及局部/世界空间的区分参考 Spine 的相应功能说明。本实现使用二维平移和转角。[空间与混合实验](modeling-evidence/constraint-space.json) · [Spine 约束顺序](https://esotericsoftware.com/spine-constraints) · [Spine 变换约束](https://esotericsoftware.com/spine-transform-constraints)

```powershell
node studio/test_skeleton_order.mjs
node studio/test_skeleton_space.mjs
python -X utf8 studio/test_skeleton_editor.py "$env:TEMP/ik-order"
```

## 沿可编辑 SVG 路径布骨

在「骨骼约束」中展开「沿 SVG 路径放置骨骼」，指定源路径，按画面上的排列顺序追加骨骼，设置起点、间距、跟随方向和混合，然后保存。SVG 路径可保持原有填色、描边和层级。骨骼依原运动父级求值，列表顺序决定各骨在路径上的位置。编辑路径控制点会重建弧长表。

```js
studio.dispatch({op:'constraint.set',value:{id:'route',type:'path',path:'guide',bones:['pinA','pinB'],
  positionMode:'percent',position:0,spacingMode:'percent',spacing:8,rotate:'tangent',
  translateMix:1,rotateMix:0.8,drivers:{position:[{parameter:'travel',gain:1}]}}})
studio.observe().modeling.paths.route
```

|设置|求值|
|---|---|
|位置 `fixed / percent`|根 SVG 距离或弧长百分数。负值允许反向行进。|
|间距 `fixed / percent / length / proportional`|连续骨之间使用指定距离、弧长百分数、前骨长加偏移，或按照各前骨长度比例分配指定总跨度百分数。|
|旋转 `tangent / chain / none`|朝切线、朝向下一骨根，或保留现有角度；角度偏移、旋转混合与移动混合可独立配置。|
|端点与来源|开放路径沿端切线外推，闭合路径取模循环。硬拐点在对应弧长处取向外段。源图中独立的单子路径可作为导向；导向也可以随独立刚性骨和头部投影移动。多子路径、零弧长、受控骨反过来驱动导向、蒙皮网格或动力形变导向会收到具体错误。|

在“参数形状、骨骼与附件”选择“骨骼约束”，展开“沿 SVG 路径放置骨骼”。可复制源线为独立三次导向，或新建一段曲线。直线和二次曲线会精确升阶，椭圆按每段不超过 45° 转为三次近似。先选择跟随骨，再点“按未跟随的骨骼自动配权”。选中单个锚点或手柄可以微调某根骨的权重。保存后勾选“舞台拖点写入当前路径帧”，将时间移到需要修正的位置，拖青色锚点或橙色手柄，松手统一写一键。Esc 放弃本次拖动。已有片段在驱动同一路径时可在“骨、附件与绘序属性帧”切到对应片段，单独编辑路径修形。

`guide.vertices` 使用静止 SVG 根坐标，`curve` 省略时为折线，`cubic` 为一个起点加每段三点。可选 `closed` 表示回到起点。逐点权重为 `weights`。与多骨边界一样，各点还可有 `bindOffsets` 和独立的分骨修形。控制点数量不变时，编辑器更新主轴和片段的拓扑记录，保留相对位移。已有修形时，改变点数需先另建约束。依赖排序会把驱动骨的约束排在路径约束前面，循环会列出关联的约束 ID。

`rotate: "chainScale"` 使每根骨指向下一采样点并伸缩至该点。“末骨也对准下一个采样点”对应 `fitLast`。例如 `example-river.mjs` 中八片尾甲的间距设为 12.5%，末段也占八分之一弧长。四秒采样 481 个姿态，最大接缝误差小于 1.3 × 10⁻¹³ 个 SVG 单位。多骨姿态按主轴录制时，`report.modeling.paths` 可查看每条导向的控制点、长度和跟随位置。

开放用粉发发束原路径，闭合用水晶后发原轮廓。每个角色安排三个骨点，在三种转头姿态分别检查负位置、端点和正向越界。粉发同时驱动承载路径的刚性父骨。与 Chromium 的原生路径采样比较，144 个骨点样本的最大位置差为 0.274 SVG 单位，最大方向差为 0.46°。两份工程都通过路径控制点修改、撤销、保存重开、编辑器与播放器逐像素对照以及循环接点检查。精确圆上的另 249 个样本与解析结果相比，最大位置差为 0.001 SVG 单位。[水晶回放](modeling-evidence/crystal-path.png) · [粉发回放](modeling-evidence/pink-costume-path.png) · [浏览器数据](modeling-evidence/path-browser.json) · [解析圆](modeling-evidence/path-analytic.json)

```powershell
node studio/test_skeleton_path.mjs
python -X utf8 studio/test_skeleton_path_editor.py "$env:TEMP/path-evidence" --projects "$env:TEMP/path-projects"
```

`--projects` 会同时保存两份可直接打开的完整示例工程。位置和间距的设计参考 Spine 4.2，绑定目标使用 SVG path 的稳定 ID。[Spine 路径约束](https://esotericsoftware.com/spine-path-constraints) · [SVG 原生弧长参照](https://developer.mozilla.org/en-US/docs/Web/API/SVGGeometryElement/getPointAtLength)

## 编辑骨骼缩放、剪切与父变换继承

在「骨骼」中选中一根骨，在「骨骼局部变换」中设置横纵缩放、剪切角和继承方式。单个骨的原生线性变换顺序为 SVG 的 `rotate(angle) skewX(shear) scale(scaleX,scaleY)`。关节位置始终经过完整父矩阵。部件按当前骨世界矩阵乘以静止逆矩阵移动。设置姿态可以包含负缩放和镜像。

| 工程值 | 传给子骨轴的父变换 |
|---|---|
| `normal` | 完整线性矩阵，默认 |
| `translation` | 子骨轴使用 SVG 根空间的方向与比例 |
| `orthogonal` | 父骨的单位正交轴，包含镜像 |
| `rotation` | 去除作者指定的轴镜像和拉伸后的旋转 |
| `stretch` | 父骨轴的长度、垂直比例及剪切 |
| `direction` | 沿父变形后的方向保持本地长度，跟随父级镜像 |
| `directionUpright` | 同样保持长度并维持子骨的正反面 |
| `worldStretch` | 沿父骨两个正交轴施加拉伸，去除整体旋转、剪切与反射 |

例如给拉伸的袖子挂一个硬质徽章，选「沿父骨变形方向定长」。徽章随袖口转动，同时保持自身长宽。「定长方向偏角」用于把装饰角度与受拉伸的参考方向分开，单位为度。需要反向动作中也能读清的徽章可选「不翻面」。[继承和拖拽检验](roadmap-evidence/bone-directions.json)核对改父级、镜像、骨端移动和 4.2 两代数值读入。

骨的第一轴定义朝向。运行时根据继承方式选取父骨的分量。正交模式使用父级第一轴，定长模式使用当前子骨方向经过父变换后的单位向量。单骨 IK、世界角度复制及路径朝向会把目标方向反解到相应的父轴。双骨 IK 支持外部仿射父级、首骨本地非等比缩放与剪切。等比无剪切时直接求角度。其他情况下肘部转动使末端走过椭圆，求解器在指定弯向上找可达距离的极值，优先选择能覆盖最大连续距离的分支。次骨仍需完整继承。参数范围穿过零缩放、剪切经过 ±90° 和近奇异矩阵会收到诊断。交换到 Spine 4.2 时，导出报告列出当前无法转换的通道。[Spine 骨骼变换与继承](https://us.esotericsoftware.com/spine-bones#Transform-inheritance)

可以通过已有命令创建这些控制。示例沿用当前文档中的骨和参数。

```js
const bone = studio.snapshot().rig.bones.find(b => b.id === 'upper')
studio.dispatch({op:'skeleton.set', value:{...bone, scaleX:1.12, scaleY:-0.85, shear:19, inherit:'normal',
  drivers:{...bone.drivers, shear:[{parameter:'turn',gain:0.1}]}}})
studio.observe().modeling.bones.upper
```

三层镜像骨架在 840 个动作点上与逐点的独立几何计算比较，最大差为 2.14×10⁻¹⁴ 个 SVG 单位。浏览器中，裁剪渐变袖口的多骨网格和刚性手掌与原生 DOMMatrix 的最大位差为 0.00000343 个 SVG 单位。四个动作的 24 处材质样点，最大通道差为 1。七个时间点的编辑器与播放器成像相同。[袖口动作](modeling-evidence/affine-sleeve.png) · [浏览器实测](modeling-evidence/affine-browser.json)

```powershell
node studio/test_skeleton_affine.mjs studio/modeling-evidence/affine-analytic.json
python -X utf8 studio/test_skeleton_affine_editor.py "$env:TEMP/bone-evidence" --project "$env:TEMP/affine.svgrig.json"
```

## 沿网格绘制和锁定骨权重

在「表面蒙皮」中选中网格，打开「图上编辑骨点与网格」，选择要调整的骨。蓝到黄色的顶点显示这根骨的影响大小，深色虚线圈表示该顶点已锁。设置目标值、增加或减少模式、半径和力度，再沿网格绘制。一笔对应一个可撤销操作。选择「圈选并锁定」可以保护笔迹下的局部。数值按钮也能锁定当前顶点或整张网格。[画布实例](modeling-evidence/weight-brush-view.png)

「勾选同步网格」可以一次刷多片袖子。落笔后会显示影响点数、固定边、已锁点和示例顶点的权重变化。按 Esc 或切换窗口取消当前笔。默认勾选「保护防翻固定点与接缝」。需要改固定边的骨份额时可取消勾选，改后应检查动作范围内的极限姿态。单独设置顶点权重仍遵守逐骨权重锁。

勾选「落笔前试刷主轴」后，松开指针会先在工程副本上走一遍主轴。采样包括当前帧率下的每一帧、主轴关键时刻、启用的片段边界和终点。胶合、约束、修形、圆弧和物理参与求值。先检查防翻修正前的网格，列出最小有向面积比和翻面次数。一个面在多个时刻翻转会重复计数。侧对镜头而失去面积的平面另列。

面板在同一时刻和比例下对比原笔迹与建议笔迹。默认限制每条格边的向量变化不超过原长的 30%，保留至少 65% 的当前正面积和作者设置的面积下限，原本过小的面不得继续恶化。求解沿原权重和笔刷实际写入权重之间的插值检查中途翻转。所有联刷材料共用同一个改动比例，按该比例重新播放并核验。即使建议值通过，仍需检查轮廓、自交和采样间的动作。

点「按建议落笔」或「按原笔迹落笔」才能写入，一次撤销整笔。按 Esc 取消。切换工程、改变姿态或编辑网格后应重新试刷。普通笔刷和锁定工具仍可直接使用。

「柔边比例」为 1 时从笔心开始衰减，为 0 时笔内等强。开启「触控笔压控制力度」后，只对浏览器报告为触控笔的输入生效，鼠标仍用面板力度。命令 `skin.brush` 可选 `pressures`、`feather` 和 `keepPins`，笔压数组和笔迹一一对应，取值 0 到 1。按最近线段插值，同距取较大笔压。未指定 `keepPins` 的旧命令保持原行为。

半径和笔迹均使用源网格的局部坐标。每个顶点依到整条折线的最短距离取一次衰减。锁定的份额以归一权重计，剩余份额在其他可调骨之间按原比例分配。「自动权重的候选骨与范围」可以限定候选骨、每点最大影响数和骨距衰减指数。自动重算先保留已锁份额，在剩余份额中使用候选骨。已有锁可能使最终影响数超过自动候选数。[Spine 权重工具](https://en.esotericsoftware.com/spine-weights)

```js
studio.dispatch({op:'skin.lock',id:'woven',bone:'lower',locked:true,vertices:[7]})
studio.dispatch({op:'skin.brush',id:'woven',bone:'upper',mode:'set',weight:.65,
  radius:7,strength:1,falloff:'constant',path:[[-3,0],[104,0]]})
```

浏览器验收中，一笔横扫袖口中排五个顶点，其中四点获得 0.65 权重，中央锁点的最大位移为 1.43×10⁻¹⁴ 个 SVG 单位。五档姿态与解析位移的最大差为 2.93×10⁻¹⁴。单候选骨重算保留局部锁，保存重开后可继续改权，六个时间点的编辑器与播放器成像相同。[动作对照](modeling-evidence/weight-brush-motion.png) · [操作与量测](modeling-evidence/weight-brush-browser.json) · [归一和锁检查](modeling-evidence/weight-locks.json)

```powershell
node studio/test_skin_weights.mjs studio/modeling-evidence/weight-locks.json
python -X utf8 studio/test_skin_weights_editor.py "$env:TEMP/weight-evidence" --project "$env:TEMP/weights.svgrig.json"
```

## 用多插槽套装换衣和叠穿

在「附件插槽」中指定插槽 ID，用选项名关联已有 SVG 对象，可以直接采用画布选中的对象。保存后能切换基础附件。「套装与组合换装」可针对多个插槽指定任意选项的固定替换，也可以仅替换特定基础选项。播放时先求原有插槽动画，再按穿戴顺序从上到下应用各套装的替换。编辑挂在原 SVG 上的骨骼、权重和局部绘序后，换装会继续使用它们。[Spine 皮肤与附件占位](https://esotericsoftware.com/spine-skins)

```js
studio.dispatch({op:'outfit.set',value:{id:'festival',choices:{
  wardrobe:{navy:'ochre',ochre:'navy'},badge:'jade'
}}})
studio.dispatch({op:'outfit.use',ids:['festival']})
studio.observe().modeling.slotDetails
```

在套装面板用逗号填写依赖 ID，同一互斥组一次只穿一件。“检查组合”按依赖优先列出生效顺序，提醒重叠的插槽和共用骨。“穿上此套装”会把它放在显式穿戴列表末尾，依赖只加入一次。多件共用的依赖会在最后一件脱下时自动卸下，已显式穿戴的依赖会保留。互斥、缺项和循环会阻止操作，原穿戴顺序不变。只激活骨、物理或依赖的套装可留空替换表。

```js
studio.dispatch({op:'outfit.set',value:{id:'parade',choices:{},requires:['festival'],exclusive:'theme'}})
studio.dispatch({op:'outfit.use',ids:['parade']})
```

实测用袖口和徽章两个插槽，在两个动画阈值比较基础装束、套装、叠加和调序。删除正在穿戴的套装会同步更新穿戴顺序，撤销可恢复。保存重开后，七个时间点的编辑器和播放器成像相同。[实际换装](modeling-evidence/outfit-poses.png) · [姿态与绘序记录](modeling-evidence/outfit-browser.json)

```powershell
python -X utf8 studio/test_modeling_outfits.py "$env:TEMP/outfit-evidence" --project "$env:TEMP/outfits.svgrig.json"
```

## 链接材质与随骨附件

练习用 [《金羽巡卫 · 试甲》](example-garb.mjs) 的 `garb()`。按「选项」在钢袖、翠羽护臂、赤焰绢袖之间切换。脱下已选护臂就能看到基础钢袖。三个版本共享 24 个顶点，翠羽跟随钢袖形变，赤焰有自己的 `silk-fold`。在编辑器选择「共享网格材质」里的 `jade` 或 `scarlet` 试拆，调整腕骨的权重来观察变化。换霜刃、长披风可和任一袖口搭配。

在「共享网格材质」中勾选「单独编辑网格修形键」，用「骨、附件与绘序属性帧 → 网格修形」选择链接 ID。顶点索引、权重、分骨绑定与参数关键形跟随主件，修形轨在主件的材质坐标中独立保存。未打键时不继承主件的修形轨。镜头里可同时显示主件和链接件。换网格时两套修形都跟随主网格迁移。关闭独立开关前先移除该链接的修形轨。接收缝合约束的主件和曲线发束按主件变形。

当一件衣装需要不同的权重或网格密度，在「共享网格材质」里选中已保存的条目，点「解除链接并复制蒙皮」。命令 `{op:'meshLink.detach',id:'trim'}` 按材质坐标建立独立网格，保留权重锁、逐骨绑定和位移关键形。继承修形时复制主件的轨，独立修形时沿用本件轨。主时间轴和所有片段一起迁移，完成后选中新蒙皮。一次撤销恢复原链接。

拆分适用于常规蒙皮。若主件受共享边、变形器、独立物理控制或关键形中含旋转、缩放、弧形，先分离对应控制。材质另有运动后的仿射变换时需先对齐。发束曲线继续使用原曲线编辑器。上述检查失败会保留原链接和全部关键帧。

当新材质局部尺寸是主件两倍、原点相同，填写 `0.5, 0, 0, 0.5, 0, 0` 并勾选「保持主件位置和尺寸」。这样贴图采样用放大一倍的画布，最终顶点仍在主件的 SVG 位置。命令字段分别为 `materialToSource`、`pinToSource: true` 和 `ownDeform: true`。默认关闭两个开关，保留已有项目的摆放和动画。

「共享网格材质」把另一个有独立颜色、线条及裁剪的 SVG 对象关联到现有主蒙皮。工程保存主蒙皮 ID，顶点、三角形、权重及关键形持续由主表面求值。默认两个材质使用原图空间对齐。需要平铺、镜像或不同原点时，`materialToSource` 可指定从新材质局部到主材质局部的可逆六元 SVG 矩阵。链接目标应是独立绘制的对象，带独立非线性绑定或嵌套于主网格的对象会收到诊断。

「点、边界与裁剪附件」能为骨骼记录一个局部点和方向，或一个可查询的多边形。省略骨名时，坐标使用 SVG 根空间。裁剪附件引用已有的 `clipPath` 或 `mask` 和目标 SVG 对象，使用目标的材质坐标。可以指定一个插槽选项作为生效条件。激活期间替换对应的裁剪属性，退出后恢复源样式。图形进入蒙皮分片后，裁剪仍跟随其表面。

```js
studio.dispatch({op:'meshLink.set',value:{id:'silk-link',source:'woven',target:'sleeve-alt'}})
studio.dispatch({op:'attachment.set',value:{id:'tool-tip',kind:'point',bone:'lower',point:[49,0],angle:23}})
studio.observe().modeling.attachments['tool-tip']
```

袖口换材质后，编辑一次主网格权重使链接表面顶点移动 5.3184 个 SVG 单位。两种材质交替可见时，主材质和链接材质的默认网格顶点最大差为 2.01×10⁻¹⁴。镜像材料坐标映射与独立计算相差 0.00000416 个 SVG 单位。实测裁剪、蒙版、随骨边界、编辑器与播放器。[实际裁剪](modeling-evidence/linked-material.png) · [完整量测](modeling-evidence/linked-attachments.json)

```powershell
python -X utf8 studio/test_modeling_attachments.py "$env:TEMP/link-evidence" --project "$env:TEMP/attachments.svgrig.json"
```

## 细分网格、重排三角与修复翻折

选择主网格蒙皮，在「编辑网格拓扑与诊断翻折」中选择面或边。在面中心增加顶点，或沿网格边插入共享顶点时，所有相邻三角形会一起更新。新点按源局部重心坐标获得骨权重和关键形位移。参与顶点都对同一根骨上锁时，新点继承该锁。新增点按最终姿态做材质插值，可维持曲线、修正形或多骨驱动下的原表面。在网格画布独立移动、改权、修改这些顶点的校正形时，受影响的插值点自动转为独立点，也可以用「独立编辑此细分点」解除。

翻折诊断按三角面显示静止中心、当前中心及有向面积比。可以手动更换凸四边形对角线、调整面绘制顺序，或让编辑器尝试当前姿态下的局部换边。自动修复每步均需减少翻折数量，并保证原稿姿态的三角形有效。如果整片材料已经反转或严重压缩，作者需要调整控制、权重或关键形。

```js
studio.dispatch({op:'skin.topology',id:'woven',action:'splitEdge',edge:[1,7],t:0.5})
const report = studio.preview({fold:1},{inspectGeometry:true}).modeling
studio.dispatch({op:'skin.topology',id:'woven',action:'repair',posed:report.meshes.sleeve.vertices})
```

解析试件验证了共享边两侧拓扑、权重、锁和格点位移的迁移。600×360 渐变袖口在四档组合姿态上细分前后逐像素相同。另一个凹四边形试件中，同一极限动作的负面积比为 −0.3313，换边后七个采样姿态未出现翻折，撤销恢复原纹理。[换边前后](modeling-evidence/topology-repair.png) · [实际回放](modeling-evidence/topology-browser.json) · [拓扑迁移](modeling-evidence/mesh-topology.json)

```powershell
node studio/test_skin_topology.mjs studio/modeling-evidence/mesh-topology.json
python -X utf8 studio/test_skin_topology_editor.py "$env:TEMP/topology-evidence" --project "$env:TEMP/topology.svgrig.json"
```

## 从角色原有中线建立非线性发束绑定

水晶精灵的后发束含两条原始路径。在结构面板选择“沿静止中线弯曲”，或提交 `{"op":"structure.bind","id":"back_hair_R1","parameter":"swing","control":"curve"}`。工具读取现有中线、采样原轮廓和描边范围。若宽束的法向截面会相交，而中线在根梢轴上的投影单调，则用平行截面包住源图；未满足条件的形状需要给出可用的中线或调整表面。角域仍为 ±20°。41 个姿态下根部截面实测误差 0，极限距最佳全局仿射模型 4.16 个 SVG 单位，草案与提交、保存前后静止播放的像素差均为 0。[实测](modeling-evidence/curve-binding.json) · [三个姿态](modeling-evidence/curve-poses.png) · [复现脚本](test_auto_curve.py)
## 父子变形器

建模类别“父子变形器”允许在现有绘图上建立局部旋转轴、双线性控制格和控制层级。先选择一个绘图确定局部参考系，建立控制器，再点“绑定当前 SVG 对象”。每个控制器可驱动多个绘图，也可作为空的逻辑父级。弯曲绑定复用既有网格或曲线面；缺网格时，面板使用源绘图的局部包围盒，在同一条可撤销命令内建立材料面。创建/删除、修改父级、设置多参数格点、绑定对象对应 `deformer.set/remove/reparent/key/bind`。格点按从上到下、从左到右编号。所有操作均保存到 `rig.deformers` 与 `rig.skins`。

静止 `frame` 把控制器局部坐标送入父控制器静止坐标，根控制器使用原 SVG 单位。目标关键形状、子控制格、逻辑父控制、局部惯性和骨骼蒙皮依序求值。物理 SVG 祖组已执行的控制矩阵会从显式绑定的子件消去。末端格点以固定材料坐标做双线性采样，格外保持最近边界的位移。绘制精度取决于材料网格密度；显示的网格翻折需要调整控制格或材料网格。一个已分片的祖绘图没有统一可逆仿射，单独驱动其后代时应把绑定落到绘制叶子。改父的“保留静止坐标”保存参考系，运动中的新姿态按新父级求值。

验收命令在仓库根运行。

```sh
node studio/test_modeling_deformers.mjs studio/modeling-evidence/deformer-analytic.json
python studio/test_modeling_deformers_editor.py studio/modeling-evidence --project studio/modeling-evidence/nested-deformers.svgrig.json
```

1,008 个解析材料点的最大位置误差为 3.18e−14。裁剪渐变袖口在独立骨骼、父旋转和子弯曲同时生效时，60 个实际浏览器材料点与独立计算最大相差 3.27e−6 SVG 单位。编辑器建立绑定、改格点、保静止改父、撤销重做、保存重开通过，八个时间点的播放器/编辑器图像一致。鼠耳工程在四个转头、俯仰和眨眼组合上运行，额发四姿态均为非仿射，完全闭眼时两个眼窗归零；中性与原工程像素相同。本组控制层级、材料边界及参数幅度由作者指定。

## 独立材料面的共享边

打开[六段裙腰工程](modeling-evidence/shared-waist.svgrig.json)，选择建模类别“两片共享边”。在来源和跟随表面的静止网格上，依同一方向依次点选成对的边点，或直接编辑序号。两侧都是正常的可编辑 SVG 绘图，保存的 `rig.sharedEdges` 引用两个主蒙皮 ID 和材料顶点序列。命令为 `seam.set` 和 `seam.remove`。编辑器显示当前约束前、后最大屏幕间隙。邻近影响半径使用跟随面的静止局部单位，零表示只固定边上的顶点。

勾选「双向胶合」后，先同时求出两片的自由姿态，再在同一可见坐标系内求接缝。来源与跟随的主导权按截点分别记录为 sourceWeights 和 targetWeights。默认两侧都是 0.5。来源为 1、跟随为 0 时来源不动，两个都是 0 时解除该点。交汇在同一顶点的多条胶合会迭代求解，residualErrorPx 给出最终间距与期望间距的最大偏差。强度是整缝的系数。设了参数后，minimums 和 weights 定义参数 0 和 1 时各点的贴合度。例如第一点始终接触、其他点逐渐松开可把松开时保留权重填成 [1,0,0,0,0,0,0]。

选「本侧主导权」或「周围材料影响」，在两侧小网格拖动。后者会在各自的材料传播半径内再乘一个顶点系数。各侧的影响数组 sourceInfluence 和 targetInfluence 使用完整网格的顶点序号。可单独设置来源材料影响半径。一次保存写入全部笔迹和设置，撤销恢复原记录。普通 follow 或无 mode 记录保留旧版单向语义。参见 [Cubism Glue](https://docs.live2d.com/en/cubism-editor-manual/glue/)。

每侧必须沿真实的相邻网格外边，静止时在根 SVG 中对应点最大相差 0.001 单位。「自动配对静止外边」按根坐标中的重叠区间排列顶点，点密度不同可给两侧补点，同时迁移关键形和变形轨。多段重合时先点来源一端。闭环会重复首点。工具遇到分支、重叠多层和会打乱现有权重的配对时会提示人工核对。补点与接缝在保存时一起提交，未保存时可「试摆接缝」或退出。来源经历骨架、形状与物理后，跟随面将整条配对折线带入自己的当前坐标；边内的显示和材质沿同一仿射三角片求值。影响半径外的网格保持自身运动。该连接约束位置连续；转角两侧可以有独立切线和材质。自动曲线面的主子发束继续使用其材料截面规则。

```sh
node studio/test_modeling_seam.mjs studio/modeling-evidence/shared-edge-analytic.json
python studio/test_modeling_seam_editor.py studio/modeling-evidence --project studio/modeling-evidence/shared-waist.svgrig.json
```

**立领练习**　打开「琥珀 · 立领与松扣」的起步稿，选来源 `neck`、跟随 `stand`，双向胶合并自动配对。九个截点应从 `27…35` 对齐 `0…8`。填强度参数 `fasten`，松开时保留权重 `[1,1,1,0.92,0.74,0.52,0.27,0.08,0]`，来源和跟随的邻近半径分别用 48、41。将来源主导权从左端 0.8 降到右端 0.3，跟随的相反。第一秒俯头贴合，2.5 秒抬头时左三颗扣固定、右侧露出内衬。面板的「约束后」表示肉眼应看到的实际间距，「目标残差」表示和预设开口的偏差。抬头时前者可以很大，后者应接近零。

六段腰缝的 61 个解析姿态共检查 4,026 个边内采样。浏览器在固定原图、相机、动作和 1,024 像素长边下，回放 3 秒、24 fps、包含双侧精确极限的 75 个时刻，6,750 个边内采样最大相差 3.18e−14 SVG 单位。两个极限姿态各 72 个向裙内偏移 2 屏幕像素的取样中，原独立绑定分别有 63 和 11 处露出底色，接缝版均为 0。自由裙角仍移动 13.27 SVG 单位，与原活动裙角最大相差 0.000008 单位。源材料的运动、中性、循环及保存重开的编辑器/播放器均经对照。[同动作关键帧](modeling-evidence/shared-waist.png) · [逐项验收](modeling-evidence/shared-edge-browser.json)

## 限定组合修正的影响范围

在“参数形状、骨骼与附件”选中已有关键形，通过“组合修正影响范围”单独选每条参数轴，设定起点、完全生效值、终点。区间内线性过渡，多轴影响相乘。格点上的平移、旋转、缩放、顶点与可见性都从静止形向已绘制形过渡。清除一轴会恢复整轴的格点插值。编辑与复制格点仍使用作者画下的完整形状。

```json
{"op":"form.influence","id":"two-axis-toe","parameter":"ankle-lift","range":[-1,6,6]}
```

[鞋面双轴工程](examples/corrective-evidence/shoe.svgrig.json)和[命令](examples/corrective-evidence/commands.json)使用 Lionel Allorge 的 CC BY-SA 3.0 角色；保留原工程署名并加入两轴局部修正。[原作与许可](examples/creation-evidence/README.md) · [成品三姿态](examples/corrective-evidence/poses.png) · [解析权重对照](examples/corrective-evidence/checks.json)

从仓库根目录运行 `python -B -X utf8 studio/test_form_influence.py ./修正形验收`。


### 将共享表面的实色笔触导出为路径

在“参数形状、骨骼与附件”选择共享材质，设置“链接材质绘制方式”。默认使用原 SVG 材质采样。选择“分段矢量笔触”可把非线性姿态保存为沿网格边分段、包含原始对象 ID 的贝塞尔路径。修改源节点会重新建立分段。根组和内部实色路径支持局部矩阵、透明度与填充规则。资源填充、原生描边、椭圆弧、局部裁剪、动态材质、网格外的笔触及翻折等情况由原生采样处理。面板与姿态查询同时给出实际画法和回退原因。[可编辑发纹和像素对照](examples/hair-hand-evidence/README.md)

```js
const link = studio.snapshot().rig.meshLinks.find(item => item.id === 'paint-link')
studio.dispatch({op:'meshLink.set', value:{...link, render:'path'}})
studio.preview({swing:14}).modeling.meshes[link.target].rendering
```

### 在同一源绘片上分别绑定局部

在“结构分析与局部确认”展开“同一绘片的独立局部运动”。选中一条路径或覆盖相关叠绘的组，指定外围骨骼。为每处局部选择骨骼并在原画拖出刚性范围，设置过渡宽度，记录确认依据。可编辑 1 至 4 处互不跨越过渡带的局部。预览或应用后，范围会生成普通蒙皮的顶点和权重，可以继续用权重笔刷编辑。按范围重建时会替换该蒙皮的拓扑和权重。工程里的 `regionBinding` 保留上一次生成依据。网格渲染支持直接在 `skin.render` 选择 `path` 或 `sample`。

```js
const skin = studio.snapshot().rig.skins.find(s => s.regionBinding)
const {fixedBone, regions, note} = skin.regionBinding
studio.previewCommand({op:'skin.bindRegions', id:skin.id, target:skin.target, fixedBone, regions, note, replace:true})
studio.discardPreview()
```

画幅中的左、上、右、下坐标与过渡宽度使用静止 SVG 用户单位。生成器按源节点的完整父变换转到材料局部坐标，并处理镜像。已有的逐顶点修正、锁定权重或共享边需要先迁移。实色路径可直接分段导出，不适用的材质和翻折会报告采样原因。[双鞋可编辑工程、回放和验证命令](examples/holdout/footwear-context/post-hoc-two-shoes/README.md)

在“编辑网格拓扑与诊断翻折”中，填写新的局部范围并点击“保留原顶点并扩展网格”，可以让原来超出材质范围的描边或阴影使用同一张网格。命令为 `{"op":"skin.topology","id":"你的蒙皮ID","action":"extend","bounds":[x,y,width,height]}`。范围使用主网格的静止局部坐标，须容纳已有网格。当前支持完整的矩形外缘，包括已经有内部细分点的网格。旧顶点和三角形保持原编号，新外缘继承对应位置的权重、权重锁和关键形偏移。归属、补全和扩边各自记录并可撤销。[盘腿与全身鞋面验证](examples/limb-ownership/span/surface-extension/README.md)

## 弯折防翻和圆弧关节

在蒙皮的「编辑网格拓扑与诊断翻折」中设置最小面积比和固定点序号，点「启用或更新防翻」。值写入 skin.foldGuard，关闭后恢复原始求值。默认下限为静止有向面积的 4%。每次求值对不足的面按面积梯度移动自由点。最多 96 轮后仍有冲突时，再联合调整整张网格。联合求解会同时考虑所有面低于下限的程度和顶点离开原姿态的距离。面板显示实际尝试步数，出现此提示应检查轮廓和相邻帧。固定点、接缝边与细分插值关系保留。无法满足时仍绘制原三角形，显示未达阈值的面号。受困时可缩小动作、减少固定点、加密关节或手修对应关键形。

对静止同向的直臂，可填子骨 ID 和切线长度。长度是沿两段骨从肘心向两侧量出的距离。该选项在大角度用相切圆弧约束袖子，弯到直角时区间内的父子骨普通权重完全采用圆弧。其他骨的权重、分骨绑定坐标和分骨修形仍按各自矩阵计算。平移、缩放、剪切改变关节关系时回到矩阵蒙皮。原骨权重和修形数据保留。面积下限是局部几何保护，不能证明任意材料外轮廓没有自交。

回归命令为 `node studio/test_studio_elbow.mjs`。每侧 120 度、每度一姿态。测试分别覆盖面积约束与圆弧关节，失败案例使用三个固定点的反向三角形。

### 连续修形与越界检查

打开“父子变形器”，选弯曲格和已保存的参数坐标，在局部控制格上拖动。默认在控制格下绘制受控的原画和曲线材料，包含子格、关键形和透明度。点击“展开修形大图”在舞台精修，取消“显示受控画稿”可单看控制格。这里显示进入当前变形格的材料和本格的格点位移，祖先变形、骨骼和服装组合以主舞台的当前姿态为准。红点表示越界，红色三角形表示本格相对输入新造成的压扁或翻面。镜像坐标系本身不计翻面。

推拉跟随笔尖，膨胀允许负力度，平滑会参考相邻控制点。颜色表示软选区，半径按局部单位计。一笔按半径的四分之一等距重采样，松手只提交一次 `deformer.brush`，取消或空笔不写历史。也可传 `path:[[10,8],[15,12],[18,20]]` 复现笔迹。

浅点是进入本级变形前的材料坐标，红点来自当前姿态、子格、子控制器和目标对象保存的关键姿态，以及曲线面从父段到末段各驱动参数的极值。可在「高亮越界部件和姿态」按对象及参数值筛选红点。点“按越界点扩展父格”可保留原格距与控制点，边外位移从最近边界延续。每轴最多 32 格。检查覆盖材料网格、曲线截面和下级弯曲格。逐项在当前姿态上切换控制器、关键形和曲线参数，不能据此保证所有参数组合、连续曲线轮廓或全部动画帧都在格内。复核见 [数值实验](test_studio_warp.mjs) 和 [编辑器拖画](test_warp_browser.py)。

### 在保留绑定的情况下换网格

选中“蒙皮”的已有网格，展开“编辑网格拓扑与诊断翻折”下的“换网格并迁移已有动画”。可以重新分格，按静止 SVG 透明轮廓及关节布点，或提供顶点和正向三角形。预览不会写回工程。报告逐片列出关键形、主轴与片段的变形键、投射距离、骨权重及位移回采偏差。回采位移只统计旧顶点在已保存键上的局部误差。

#### 保形加密

需要保留现有表演时，选中“保形加密”再预览。也可在 `skin.retopology` 命令里传 `preserveMotion:true`。新旧静止网格必须覆盖相同材料，且各自没有重叠。旧顶点和它们的顺序不变，新边和原边相交时补点，所以最终可能超过目标格数。要删点、缩减面数或换轮廓，使用普通迁移。

新点在骨骼、修形与关节弯曲后按原面插值。双向接缝、后续防翻及手动修形仍可能改变结果，应再对照动作。选“独立编辑此细分点”即可放开。属性面板或曲线写单点键时自动放开该点，主件和独立链接件共用同一拓扑，撤销时同步恢复。整条轨道导入保留原插值。

袖口试件从 15 点加密至 45 点或 129 点。原版和两份新播放器各跑 73 帧，Chrome 159 的 600 × 360 截图逐像素相同。可用 `python test_overlay_render.py 输出目录` 重跑。此结果只覆盖这份样本和 SVG 播放器。

#### 比较迁移前后动作

预览后点“对照主轴动作”。编辑器把新旧网格叠到同一张静止材料上，逐格检查新旧边的交点和原有顶点。共同覆盖的小块内，两套三角形映射均为仿射，位置差的长度在顶点中可以取得最大值。如果只看原顶点，两条对角线换向造成的中心错位就可能漏掉。

检查使用当前主轴的播放帧、直接键和已启用片段起止位置。表中单位为 SVG 源单位，灰线为旧网格，绿线为新网格。可跳到偏差最大处或第一个翻面时刻。“返回原网格”取消预览。此步骤不写工程。袖口从 15 个点变成 45 个点时，原顶点回采无误，实际弯曲在 1.5 秒处有 3.7305 单位偏差。

未覆盖旧材料和新增区域只计网格面积。隐藏绘片也计入定位，侧向压平的姿态单列。父网格含非仿射变形时数值只到该层之前。此项检查不包含纹理色差、透明裁剪、全部帧间的极值和未编排的片段。请另查外轮廓及遮挡。

命令 skin.retopology 接收 id、mesh，默认不允许向源网格外投。maxDistance 可指定允许的局部投射距离，maxError 可以限制位移回采误差。静止三角形内按重心坐标插值，外部取最近边。新顶点的每项骨权重需所有来源都锁定才继承对应锁。旧的局部锁点、防翻固定点、接缝截点会补入新网格，邻片按接缝相同位置同步细分，无法保留时取消整次修改。原始编号与新编号可通过本次历史前后两份网格追踪，撤销会同时恢复各轨拓扑摘要。

同步笔刷按各片在原图中的位置折回当前笔迹坐标，支持非等比缩放、镜像和斜切。圈选锁定与解锁也能作用于追加的蒙皮。单片全锁不会阻止其它片上有效的笔触。见 [迁移回归](test_studio_retopology.mjs) 和 [浏览器回归](test_retopology_browser.py)。

### 跨工程绑定和动作库

在“跨工程关键形模板”里多选骨、蒙皮、关键形和动作片段。来源只带必要的静止参考、参数和曲线，不带画稿、工程历史或媒体文件。只迁动作时，来源骨和网格用于比对。目标有同名骨时可以在 bones 明确配对，选中要建立的骨从根到梢重建。默认给新增条目添加 copy- 前缀，已有蒙皮默认沿用。试放层只在草案中出现，导入后可自己安排主轴，撤销一次恢复原工程。

映射示例 `{"parts":{"armL":"armR"},"bones":{"root":"body"},"parameters":{"bend":"elbow"},"mirror":true,"prefix":"right-","maxDistance":0.5}`。部件按各自静止局部边界映射，顶点偏移按材料面插值，超出允许距离会列入跳过项。骨架以两个画幅中心对齐，默认等比适配，可加 scale 与 offset 调整。动作保留参数、骨局部属性、网格变形和片段事件。镜像手势保留骨局部正 X 指向，佩戴、约束、槽位和绘序等需在目标工程另行核对，未迁移的属性列在试放报告。跨比例时请特别检查已有父骨方向和长度。单格点也可以在“复制、镜像与局部修形”中启用按材料面插值。

参见 [不同拓扑与镜像动作](test_studio_library.mjs)、[跨页面验收](test_binding_library_browser.py) 与 [Blender 数据传递中的近面插值](https://docs.blender.org/manual/en/5.0/modeling/modifiers/modify/data_transfer.html)。

### 骨物理

在“建模类别”选“骨骼约束”，展开“骨骼物理与惯性”。发束、披风和挂件提供起点。默认跟随正 X 方向的骨端。向后伸展的布料可设跟随点为 `-42,0`，朝下的饰物可用 `0,30`。惯性按跟随点的世界轨迹计算，水平风向右、竖直重力向下。附加力单独选择世界、父骨或自身骨方向。沿骨伸缩使用对数比例，纵向响应为正会随横向拉长而缩短。剪切按切线混合，支持与平移、旋转独立分配。

可在“骨、附件与绘序属性帧”选“约束”，对 mix、frequency、mass、damping、inertia、wind、gravity、forceX、forceY 和各响应通道打键。reset 使用保持整数键，序号变化会清空惯性。主轴按 120 Hz 和每秒检查点支持随机跳转，cycle 预热前两秒。实时实例显式 `resetPhysics()`、暂停后超过一秒的长步和超出指定距离的瞬移都复位。约束在套装 constraints 列表中按穿戴激活。示例见 [披风](example-cape.mjs)，设计对照 [Spine 物理约束](https://esotericsoftware.com/spine-physics-constraints)。两种求解器的单位和参数并不等同。

#### 按刚度与速度保留率调节

“物理求解方式”可选默认的频率与阻尼比，或按固定步率施力。后者通过骨根计算平移，通过跟随点计算转动、伸缩和剪切。输入速度上限控制每秒能传入的骨运动量，最大偏移距离限制最后的弹簧位移。两者可分别设置。刚度越大，回复力越强。速度保留率 0.8 表示每 1/60 秒保留 80% 的速度，设为 1 会一直振荡。可以从 60 Hz、刚度 100、保留率 0.85、质量 1 开始。

保存时采用 `solver: "steps"`，可用 `stiffness` 和 `retention` 两条属性轨，步率 `rate` 允许 1 至 240 Hz。切换前先处理原求解方式的专属轨道，避免留下没有作用的键。受力按半隐式欧拉法积分，大刚度会拆成更小的步。主轴上的受力时刻与时间零点对齐，实时演出按实例各自累计。使用烘焙的“保护”选项可同时保留各个受力时刻和首个非零时刻属性键的切入。选 23 fps 烘焙 37.5 Hz 的力学运动时，仍会在帧间保留变化。

### 动作库的目标对应表

载入模板后，依次选择“模板中的引用”和“目标工程对应项”，可以在下拉框中逐个指定部件、骨、参数、约束、插槽、附件、绘序及惯性规则。启用左右镜像后，界面会将选择写回可保存的映射 JSON。选“同名”可清除显式对应。子选项改名可补充 `{"choices":{"原槽ID":{"旧选项":"新选项"}}}`。检查试放报告再应用；一次撤销即可恢复。

勾选“把主轴直接键存成片段”可用现有素材新建草稿。保留秒数、插值、修形、色键、区域选择与事件。骨的世界姿态在源与目标的静止骨坐标间转换。路径和边界只接受点数匹配、顺序对应的目标。约束、附件、时序规则本身需要在目标中建立。模板不包含主轴混合层排布、录音或图片，录音口型保留生成的可编辑数值键。片段中的独立淡变、双眼联动、表情属性和加法或乘法模式保留。

### 通过骨骼或参数切换片段姿态

用「动画滑块」将关节角度映射到修形、颜色、插槽和参数的组合。试摆和打键步骤见[蓄力换刃](motion.md#蓄力换刃)。

### 潮汐钟楼与控制骨跨通道映射

打开「参数形状、骨骼与附件 → 骨骼约束 → phase → 控制骨跨通道映射」。定位 1.50 秒，拖动手掌上的圆环，或拖动表单中的试摆滑杆。

* `lever` 的局部 X 从 0 到 100。`dial` 的旋转范围是 0° 到 180°，横向缩放范围是 1 到 1.5，缩放行只取一半权重。所以行程一半时月盘旋转 90°，横向放到 1.125 倍。全程时分别为 180° 和 1.25 倍。
* 两骨可以分别取父骨局部空间或世界空间。这里 `rail` 从画布 X=232 开始。把输入改为世界空间，**两行**输入都改为 232 到 332，可以保持原效果。输出仍为被控骨自己的局部值。镜像骨的缩放要保持符号。世界角以输入区间中点选取等价角，可连续映射 160° 到 200°。
* 「保存映射」只保存约束。「保存并打控制键」还会写入主轴当前时刻的源骨值。斜向父骨下的世界位移可能需要同时写入局部 X 和 Y，所有改动一次撤销。拖动只试摆。点击「只打本行权重键」仅为已经存在的输出打权重帧，保留静止设置。总权重与本行权重相乘。

数据使用 `constraint.set` 的 `type:'copy'`、`from`、`bone`、`inputSpace`、`space` 和 `mappings`。每行有 `from`、`to`、`input`、`output` 和可选 `mix`。缺少 `inputSpace` 时沿用 `space`，默认局部。未设 `mappings` 的复制约束仍按原来的 `channels` 和 `offset` 工作。输出权重通道为 `mapAngleMix`、`mapXMix`、`mapYMix`、`mapScaleXMix`、`mapScaleYMix`、`mapShearMix`。`modeling.mappings[id]` 是此条约束执行时的数据，后续约束仍可改变骨姿态。

## 分层正面转头

工具搜索输入“五官”。用 [五官模板](五官模板.md) 检查图层与视差，试摆、生成双轴九格，并直接在舞台拖动手柄修正部件。也可以在「关键形 · 从五个姿态合成四角」中对已有关键形单独合角。下颌使用可编辑网格，四角、姿态和旋转仍然使用普通工程数据。
