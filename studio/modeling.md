# 参数形状、骨骼与曲线

在 Studio 的「参数形状、骨骼与附件」中选择一种建模条目。新建会带入当前 SVG 对象。选择已有的骨骼、网格或曲线后，展开「图上编辑骨点与网格」，可以拖动骨根、骨端、中线节点或网格顶点。每次放开鼠标产生一条可撤销的文档命令。图中显示静止参考姿态，播放器使用同一份工程中的动画参数。

[粉发少女的完整工程](examples/pink-costume.svgrig.json) · [主束分叉的可编辑夹具](modeling-fork.svgrig.json)

## 工程字段

|命令|工程位置|编辑与执行|
|---|---|---|
|skeleton.set / remove|rig.bones|骨根的 x、y、angle 在父骨静止局部系中。长度沿本骨局部正 x 轴，角度为度。可独立驱动 x、y、angle。|
|constraint.set / remove|rig.constraints|按声明顺序求单骨或双骨 IK、局部角度范围、局部变换复制。双骨支持弯曲方向、混合、固定根坐标目标及目标骨局部点。报告不可达目标的末端残差。|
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

## 发束和分叉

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

## 从角色原有中线建立非线性发束绑定

水晶精灵的后发束含两条原始路径。在结构面板选择“沿静止中线弯曲”，或提交 `{"op":"structure.bind","id":"back_hair_R1","parameter":"swing","control":"curve"}`。工具读取现有中线、采样原轮廓和描边范围。若宽束的法向截面会相交，而中线在根梢轴上的投影单调，则用平行截面包住源图；未满足条件的形状需要给出可用的中线或调整表面。角域仍为 ±20°。41 个姿态下根部截面实测误差 0，极限距最佳全局仿射模型 4.16 个 SVG 单位，草案与提交、保存前后静止播放的像素差均为 0。[实测](modeling-evidence/curve-binding.json) · [三个姿态](modeling-evidence/curve-poses.png) · [复现脚本](test_auto_curve.py)
