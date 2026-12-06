# 参数形状、骨骼与曲线

在 Studio 的「参数形状、骨骼与附件」中选择一种建模条目。新建会带入当前 SVG 对象。选择已有的骨骼、网格或曲线后，展开「图上编辑骨点与网格」，可以拖动骨根、骨端、中线节点或网格顶点。每次放开鼠标产生一条可撤销的文档命令。图中显示静止参考姿态，播放器使用同一份工程中的动画参数。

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

骨的第一轴定义朝向。运行时以父骨第一轴作有符号 QR 分解，将反射与旋转分别表达，再应用上表选定的分量。单骨 IK、世界角度复制及路径朝向会把目标方向反解到相应的父轴。双骨解析 IK 支持外部仿射父级，要求首骨的本地缩放绝对值相等、剪切为零，且次骨使用完整继承。参数范围穿过零缩放、剪切经过 ±90° 和近奇异矩阵会收到诊断。交换到 Spine 4.2 时，导出报告列出当前无法转换的通道。[Spine 骨骼变换与继承](https://us.esotericsoftware.com/spine-bones#Transform-inheritance)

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

实测用袖口和徽章两个插槽，在两个动画阈值比较基础装束、套装、叠加和调序。删除正在穿戴的套装会同步更新穿戴顺序，撤销可恢复。保存重开后，七个时间点的编辑器和播放器成像相同。[实际换装](modeling-evidence/outfit-poses.png) · [姿态与绘序记录](modeling-evidence/outfit-browser.json)

```powershell
python -X utf8 studio/test_modeling_outfits.py "$env:TEMP/outfit-evidence" --project "$env:TEMP/outfits.svgrig.json"
```

## 链接材质与随骨附件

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

每侧必须沿真实的相邻网格外边，静止时在根 SVG 中对应点最大相差 0.001 单位。需增加匹配点时先解除该接缝、细分两侧并用新点序重绑。来源经历骨架、形状与物理后，跟随面将整条配对折线带入自己的当前坐标；边内的显示和材质沿同一仿射三角片求值。影响半径外的网格保持自身运动。该连接约束位置连续；转角两侧可以有独立切线和材质。自动曲线面的主子发束继续使用其材料截面规则。

```sh
node studio/test_modeling_seam.mjs studio/modeling-evidence/shared-edge-analytic.json
python studio/test_modeling_seam_editor.py studio/modeling-evidence --project studio/modeling-evidence/shared-waist.svgrig.json
```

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
