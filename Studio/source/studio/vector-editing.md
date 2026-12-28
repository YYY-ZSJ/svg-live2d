# SVG 对象编辑

在 Studio 的「SVG 对象与资源」里查找稳定 ID 或元素类型。可直接修改路径、形状、描边填色、渐变色标和局部变换。图层列表和画布上的路径控制点继续使用同一文档事务。「外观与属性」同时提供计算后的呈现值和源属性值。编辑单个对象的呈现值时，Studio 在该对象上写入能参与 CSS 层叠的声明，继承此值的子节点按 SVG 规则更新。修改共享规则请用「内嵌样式表」。

以下每行是可交给 `studio.dispatch` 或 CLI `apply` 的单项 JSON。多项可放进 `{"op":"batch","commands":[...]}`，一次撤销会恢复整批修改。

```jsonl
{"op":"style","id":"sleeve","name":"fill","value":"#345678"}
{"op":"point","id":"outline","segment":2,"role":"c1","x":28,"y":14}
{"op":"arc","id":"outline","segment":3,"rx":18,"ry":12,"rotation":15,"large":0,"sweep":1}
{"op":"create","parent":"layer","id":"highlight","tag":"ellipse","attrs":{"cx":"18","cy":"20","rx":"5","ry":"2","fill":"white"}}
{"op":"attr","id":"highlight","name":"rx","value":"7"}
{"op":"transform","id":"highlight","value":"rotate(-15 18 20)"}
{"op":"group","id":"cloth","members":["sleeve","highlight"]}
{"op":"duplicate","id":"cloth","newId":"cloth-alt"}
{"op":"reorder","id":"cloth-alt","before":"cloth"}
{"op":"reparent","id":"cloth-alt","parent":"alternate"}
{"op":"ungroup","id":"cloth"}
{"op":"delete","id":"cloth-alt"}
{"op":"gradient-stop","id":"paint","action":"set","index":0,"offset":0.1,"color":"#665577","opacity":0.8}
{"op":"style","id":"outline","name":"clip-path","value":"url(#window)"}
{"op":"style","id":"outline","name":"mask","value":"url(#faded)"}
{"op":"stylesheet","sheetIndex":0,"value":".cloth { fill: #663344; }"}
```

- 路径支持绝对、相对的 M、L、H、V、C、S、Q、T、A、Z，包括紧排的数字与椭圆弧标志。旧版本的绝对坐标点序号保留，新增点也支持段号与角色定位。显式拖动平滑段的反射手柄会把所选段展开为 C 或 Q。可用 `attr` 的 `d` 修改拓扑，源字符串原样随撤销恢复。
- 复制组会为其子树内已有的稳定 ID 生成新 ID，重定向本地资源、href、常用 ARIA 引用、CSS 的普通 ID 选择器。CSS 转义 ID、跨文件外部资源、自定义动画脚本未验证。以外部共享 CSS 规则或共享资源定义出来的外观，复制后仍可能共享这些资源。
- 跨父节点移动会换算 SVG 属性变换。使用 `keepLocal:true` 可以保留源局部变换。涉及新的样式继承、CSS 变换、不同的视口、父层蒙版或组透明度时，目标父层的外观规则会影响呈现。解除含独立外观或裁剪的组需要先处理组级效果。分组要求成员在同一个父节点下且绘制顺序连续。
- 已有工程里的无 ID 色标用渐变 ID 和色标序号编辑。无 ID 样式表按文档顺序从零计数。原生 SVG 路径、渐变、蒙版和绘制层次持续保存在工程源树中。

在仓库根运行 `node --test studio/test_vector.mjs`。在 studio 目录运行 `python -m unittest test_vector_render`。后者由 Chrome 检查源 SVG 中直接填充、内联填充、CSS 类、优先声明和继承的实际像素，并检查副本的渐变、裁剪、蒙版、跨父层位置、离线播放器保存重开，以及专门界面的矩形编辑。

## 多选、移动与对齐

画布上方显示编辑姿态、动画播放或暂停、草案预览，以及当前选区和源控制点序号。点击画布或用 Tab 聚焦后，F 会在图层树展开并定位当前对象。对路径，F 也会在静止几何面板圈出端点或切线柄，显示局部坐标及可求得的画布坐标。方括号或画布上的左右方向键切换控制点。空格播放/暂停，Esc 先退出本地草案，再清除共享选区。Ctrl/Cmd + Z 撤销，Ctrl/Cmd + Shift + Z 或 Ctrl/Cmd + Y 重做。编辑输入框和可编辑文本时保留文本自身的快捷键。

在 studio 下运行 `python -m unittest test_workspace_keys`。两个实时编辑器和之后打开的第三个窗口会看到同一选区。检验包含位于嵌套层第二页的路径、端点与控制柄定位、跨窗播放暂停时间、普通输入框及 Shadow DOM 内的原生文本撤销。选区和控制点定位保留文档历史。

在「SVG 对象与资源 → 多选与对齐」中开启「在画布上框选」。画布显示同一工程的静止原稿。点击或拖框建立选区，Shift 增选或切换单个对象，Alt 减选。「完整包含」和「与框相交」均按几何边界框选择。可以沿任意方向拖框。选区与编辑器对象检查及 Codex 会话共用，保存在工程工作区。退出框选即可查看原姿态或动画。

左、右、上、下、水平居中和垂直居中可参照所选整体、工程画幅或指定对象。等间距分布保持首末两项固定，按各项实际宽度或高度计算间隙。移动量使用根 SVG 用户单位，在不同父组下通过父矩阵逆变换写回。若同时选中组和后代，移动只施加到组上一次。可将以下命令交给 `studio.dispatch` 或 `node studio/cli.mjs apply 角色.json 命令.json`。

```jsonl
{"op":"selection.set","ids":["left-star","middle-star","right-star"]}
{"op":"selection.align","ids":["left-star","middle-star","right-star"],"edge":"center-y","relativeTo":"left-star"}
{"op":"selection.distribute","ids":["left-star","middle-star","right-star"],"axis":"x"}
{"op":"selection.move","ids":["left-star","middle-star"],"dx":12,"dy":-3}
```

在命令行运行 `node studio/cli.mjs box-selection 角色.json "[12,8,120,90]" contains` 可查询框中的源对象 ID。框选会测量路径、基本形状、普通引用及分组的源几何。路径复用静止轮廓细分，目标误差为画幅长边的十万分之一。几何边界取在描边、滤镜和剪裁之前。字体、嵌套独立视口及由 CSS 控制几何的对象暂未接入排版测量，图上仍可点选。涉及无法求逆的父变换会回滚整项编辑。

`node --test studio/test_vector_selection.mjs` 检查不同父组、关键对象、曲线、局部引用、平均间隙、历史回滚和真实鼠耳旧绑定。`cd studio; python -m unittest test_vector_selection_ui` 实际拖动多选框、增减选、对齐并移动对象，检查重新打开的编辑器和播放器。

## 从空画幅创建形状和文字

在「工程与画幅」填写宽高并下载空白工程，使用「打开」进入新画幅。命令行也可执行 `node studio/cli.mjs new 角色.json 角色 150 90`。在「SVG 对象与资源 → 创建与组织」选择类型、ID 和初始几何；创建 text 或 tspan 时可同时填写文字内容。用「外观与属性」修改位置或选中段落的文本。一个 text 内有不同样式、位置或字重的 tspan 时，选中具体的 tspan 即可保留其他字的外观。

```jsonl
{"op":"create","id":"caption","tag":"text","attrs":{"x":"10","y":"63","font-size":"16"},"text":"A & B"}
{"op":"create","id":"suffix","parent":"caption","tag":"tspan","attrs":{"dx":"4","fill":"#904d65"},"text":"SVG"}
{"op":"text","id":"suffix","value":"角色"}
```

运行 `node --test studio/test_vector_text.mjs` 检查文字归属与 XML 转义。在 studio 下执行 `python -m unittest test_vector_create_ui`，从空白画幅实际建立 path、rect、circle、text 和 tspan，改位置和文字，保存、重开并撤销与重做八项编辑。300 × 180 的播放器与透明 PNG 对手写原生 SVG 的最大通道差为 0。富文本混合内容可通过有 ID 的 tspan 逐段编辑；暂未提供跨段文字范围排版。

## 设置枢轴并旋转或缩放

选中对象，打开「SVG 对象与资源 → 枢轴与对象变换」，在静止原画上点击枢轴。也可输入对象局部坐标、画布坐标，或取根坐标几何框中心。枢轴保存在源对象的 `data-svg-live2d-pivot` 属性中，坐标始终以本对象静止几何为准。设置时画面和既有 SVG 变换都保留。

```jsonl
{"op":"transform.pivot","id":"sleeve","space":"root","x":45,"y":27}
{"op":"transform.around","id":"sleeve","space":"local","scaleX":1.2,"scaleY":0.9,"angle":16,"dx":3,"dy":-2}
{"op":"transform.pivot","id":"sleeve","clear":true}
```

在所选轴系内先围绕枢轴缩放，再旋转，最后施加平移。负缩放可翻转图形。画布轴系会计入对象所有已支持的父变换。设置局部枢轴后跨父移动，参考点随原几何一同保持。动态 CSS 变换、独立嵌套视口及不可逆的根坐标换算会给出反馈。 `node --test studio/test_vector_pivot.mjs` 检查反射、错切、非均匀缩放与跨父移动。在 studio 下执行 `python -m unittest test_vector_pivot_ui`，通过实际点击、原生 SVG 变换列表和导出像素复核。在测试的两种轴系中，设置枢轴前后画面差异为 0，变换后与独立参照的最大通道误差同为 0。

## 绘制线性与径向渐变

在「SVG 对象与资源」中选中目标，展开「绘制线性或径向渐变」。在渐变画布拖动起点、终点，或径向渐变的圆心、焦点和半径。用「选择渐变并编辑色标」修改共享色标，引用该渐变的填充与描边随之更新。对象边界坐标使用归一化单位，userSpaceOnUse 使用对象原始用户坐标。渐变变换、扩展方式、继承引用均保存在源 defs，可先预览再保存。

```jsonl
{"op":"gradient.set","id":"clothInk","type":"linearGradient","units":"objectBoundingBox","coords":{"x1":0,"y1":0,"x2":1,"y2":0.8},"stops":[{"offset":0,"color":"#865c8b","opacity":0.58},{"offset":1,"color":"#e8a850"}],"target":"cloth","paint":"fill"}
{"op":"gradient.set","id":"clothRim","type":"radialGradient","href":"#clothInk","units":"userSpaceOnUse","coords":{"cx":54,"cy":35,"r":30,"fx":46,"fy":24},"target":"cloth","paint":"stroke"}
```

运行 `node --test studio/test_vector_gradient.mjs`，在 studio 目录运行 `python -m unittest test_vector_gradient_ui`。浏览器专项拖动控制点、改色标、撤销三次并重开，随后把播放器和透明 PNG 与独立书写的原生 SVG 比较。240 × 160 画幅的四个同相位骨骼姿态最大通道差为 1/255。图形坐标接受数字和百分数，SVG 中依赖字体或物理单位的已有坐标可在源属性中编辑。

## 剪裁与半透明蒙版

打开「SVG 对象与资源 → 制作剪裁或蒙版」。填写资源 ID、形状 ID 和应用对象，可以在资源局部画布拖动两角来绘制矩形、圆或椭圆，也可直接写路径。选择已有资源和子形状即可改稿。改变形状 ID 可为同一资源添加另一笔。预览后可返回原画或保存。资源内形状持有稳定 SVG ID，也能用常规路径工具编辑。

剪裁支持孔洞与嵌套剪裁。蒙版的内容坐标与有效区域单位可独立设置。透明度模式取形状 alpha，亮度模式同时使用着色和透明度。目标的原有填充、描边等仍由原 SVG 管理。形状几何与蒙版区域接受用户单位数值或百分数，路径按标准 d 命令编辑。 [W3C CSS Masking](https://www.w3.org/TR/css-masking-1/)

```jsonl
{"op":"stencil.set","id":"outer-cut","kind":"clipPath","units":"userSpaceOnUse","shape":{"id":"outer-window","tag":"rect","attrs":{"x":12,"y":6,"width":88,"height":55}}}
{"op":"stencil.set","id":"inner-cut","kind":"clipPath","clip":"outer-cut","shape":{"id":"curved-window","tag":"ellipse","attrs":{"cx":62,"cy":35,"rx":49,"ry":31}},"target":"coat"}
{"op":"stencil.set","id":"wash","kind":"mask","units":"objectBoundingBox","maskType":"alpha","region":{"units":"objectBoundingBox","x":"-10%","y":"-10%","width":"120%","height":"120%"},"shape":{"id":"wash-rectangle","tag":"rect","attrs":{"x":0,"y":0,"width":1,"height":1},"fill":"white","opacity":0.6},"target":"coat"}
{"op":"stencil.apply","id":"wash","target":"sleeve"}
```

用 `style` 将目标的 `clip-path` 或 `mask` 设为 `none` 可单独解除应用；资源可留给其他对象。当前直接制作面板支持 rect、circle、ellipse、path。已有 SVG 的其他资源子树会随工程保存。测试命令为 `node --test studio/test_vector_stencil.mjs` 和在 studio 下执行 `python -m unittest test_vector_stencil_ui`。

在 240 × 160 的测试图中，手写原生 SVG 和实际经界面制作的组合分别渲染。两级剪裁和半透明双形状蒙版同时随骨骼旋转，分别使用 alpha、亮度，在 0°、7°、14°、−14° 与循环终点对照。播放器、透明 PNG 和峰值姿态 SVG 的预乘颜色及透明度通道最大相差 2/255。

## 闭合路径的并、交、差

在画布上多选闭合路径，打开「SVG 对象与资源 → 路径布尔运算」。主体决定差集的方向，也决定结果的 ID、图层、变换和外观。可以切换运算和主体后预览，返回原画，再应用。原始路径、父层位置、变换矩阵、填充规则和计算精度可从工程 `provenance.pathBooleans` 查阅。结果是可继续编辑的 SVG 路径。完全相离的交集会生成空路径，撤销可恢复全部操作数。

```json
{"op":"path.boolean","ids":["sleeve","trim"],"operation":"difference","tolerance":0.05,"fillRules":{"sleeve":"evenodd","trim":"nonzero"}}
```

`operation` 另支持 `union` 和 `intersection`。命令读取属性、内联声明和祖先的填充规则。若文档的样式表可能控制填充规则，请提供每个操作数的有效 `fillRules`，界面会从静止源 SVG 的浏览器计算样式读取。布尔运算针对填充轮廓，描边宽度、滤镜、遮罩和裁剪不参与求交。不同父组通过静止 SVG 用户坐标换算。含非可逆变换、CSS 驱动几何、独立嵌套视口、直接绑定、跨运动父级或被其他对象引用的输入会提示修正或先在无绑定副本操作。

控制曲线按根坐标容差细分后进入整数裁剪。默认容差为画幅长边的万分之一，量化网格间距为所选容差的八分之一。结果包含绝对坐标的 M、L 与 Z，支持凹形和多轮廓孔洞。细小于离散精度的缝隙可能合并。调小容差并预览，可以增加曲线细节。此容差约束输入曲线的近似，近切交点的位置对输入误差更敏感。

整数裁剪复用 npm `clipper-lib@6.4.2`。原包 `clipper.js` 的 SHA-256 为 `a650c6946682edc1a64016f6553eeb5c32ce45eb7ca0ad5d8221961af011d97c`。离线的 `vector-clipper.mjs` 随附 Angus Johnson、Timo 与 Tom Wu 的版权和许可声明，使用本地 ESM 包装将原库诊断作为异常处理。该模块同时进入离线编辑器。 [源包](https://registry.npmjs.org/clipper-lib/-/clipper-lib-6.4.2.tgz) · [上游仓库](https://github.com/junmer/clipper-lib) · [Boost Software License 1.0](https://www.boost.org/LICENSE_1_0.txt) · [SVG 填充规则](https://www.w3.org/TR/SVG2/painting.html#FillRuleProperty)

运行 `node --test studio/test_vector_boolean.mjs` 检查面积、孔洞、反射、跨组运算、曲线误差、退化输入、绑定和事务。独立计算的三次贝塞尔在错切和非均匀缩放后，按 0.4、0.08、0.015 根单位细分，2001 个样点至结果边界的最大距离分别为 0.11534、0.02963、0.00751。进入 studio 运行 `python -m unittest test_vector_boolean_ui`，离线编辑器完成三种操作，实际修改结果路径、保存和重开。360 × 260 的 Chrome 玩家画面与分别渲染的源图遮罩比对，并、交、差相差 25、16、12 个二值边缘像素，超出一像素邻域的差异均为 0。

## 改稿与重绑

在「SVG 对象与资源 → 路径节点与分段」中选择路径。点击预览中的曲线设定分割位置，或点击端点再删除。可以通过段列表选择重叠的线段，滑条表示该段的局部曲线参数。打开和闭合只作用于当前子路径。分割使用贝塞尔细分或椭圆的角度参数，保留相邻平滑段的实际控制点。删除端点时移除它的入边，由前一节点连接余下曲线。若需要完全移除图形，可使用删除对象。

在静止路径画布上，圆点表示端点，方柄控制二次或三次贝塞尔切线。可放大、拖动，并同时查看对象局部和画布坐标。拖动期间显示待写入的曲线，松开后记一次编辑；同时有其他修改时会提示重新选择。点击椭圆段可调整两半径、旋转角、大弧和扫向。运动中的角色仍由主画布按同一绑定回放。执行 `python -m unittest test_vector_handles_ui` 可实际验证非线性弯曲时的改稿、缩放、并发冲突及平滑段隐式柄。在已测嵌套 SVG 的中性原生像素对照和保存后峰值回放中，最大通道误差均为 0。

要在角色的当前姿态改稿，暂停到需要检查的时刻，打开「矢量编辑 → 显示控制点」。点选舞台上的路径会选中离点击位置最近的原稿端点。也可以从图层选择路径，再用控制点序号选择切线柄。拖动时 X、Y 显示源路径局部坐标，松开后通过同一条 `point` 命令写入工程。遇到折叠、相交或超出网格的位置，可用「SVG 对象与资源 → 路径节点与分段」继续编辑。两位作者的完整角色已做同姿态实测。[相同画面的修复前后对照与复现命令](examples/posed-edit-evidence/README.md)

同一件服饰的色面与高光之间若夹着其他物体，先在图层中多选成员，进入「SVG 对象与资源 → 创建与组织」，填写新对象 ID，点击「按绘制顺序分段编组」。Studio 按同级原有绘序把相邻的成员组在一起，保留间隔对象的位置，并选中新建的各段。第一段使用给定 ID，后续段依次使用 `-2`、`-3`。一次撤销可恢复全部原层级。常规「建立分组」仍要求成员连续。Codex 可执行 `{"op":"group","id":"beads","members":["color","rim","highlight"],"splitRuns":true}`。

```jsonl
{"op":"path.split","id":"outline","segment":1,"t":0.35}
{"op":"path.deleteNode","id":"outline","segment":2}
{"op":"path.close","id":"outline","segment":1}
{"op":"path.open","id":"outline","segment":1}
{"op":"path.break","id":"outline","segment":2}
{"op":"path.join","id":"outline","segment":2,"otherSegment":3}
```

在现有节点断开开放轮廓，会把折点变成两条子路径共用位置的两个独立端点。在闭合轮廓上断开会将起点移到所选节点，保留原来的闭合边。接合时先点第一个端点，再按 Shift 点第二个端点。也能从列表指定重叠的端点。两个同位端点直接接合，分离时补一段直线，同一子路径两端接合时添加闭合边。反转子路径会同步反转三次控制点、平滑反射和椭圆弧方向。移动轮廓起点或断开路径可能改变填充闭合、虚线相位及端点标记。不同 SVG 对象各自保留身份，端点接合目前限同一路径内。运行 `node --test studio/test_vector_subpaths.mjs` 核对四种接合方向、断开和撤销恢复。

单段椭圆弧支持旋转、圆弧标志和 SVG 自动扩大的半径。零半径退化直线可分割，重合端点的弧会提示无可分割的弧长。处于分割点的描边 `marker-mid` 按 SVG 标记规则增加一个实例。对已绑定的旧节点，编辑器会指出需要重新附着。勾选「同时重绑」会把相关眼睑或发束在当前原稿中的锚点位置与几何修改一起提交，撤销可恢复原始 `d` 和绑定。程序化调用可通过同一批命令明确传入 `binding.rebind`。[SVG 路径规范](https://www.w3.org/TR/SVG2/paths.html)

`node --test studio/test_vector_topology.mjs` 检查分割前后的采样点、子路径和鼠耳原绑定。在 studio 运行 `python -m unittest test_vector_topology_ui` 可用 Chrome 实际点击三次曲线和椭圆弧、分割、开闭、删点和重开，并用鼠耳工程验证显式重绑及回放。

旧工程第一次修改控制点、整段路径或绑定相关的局部变换前，Studio 会在原始静止图上登记来源点。眼白、上睫毛与发束的参考位置随后按同一来源解析。改动路径拓扑后，可把几何编辑与 `binding.rebind` 放入同一批命令。可用 `sourceIds` 指定所属发束或上睫毛内的路径，用 `rest` 给出新静止位置。发束坐标位于该发束的局部空间，眼睑坐标位于眼白的局部空间。

```json
{"op":"binding.rebind","kind":"strand","id":"hair_back_L1","sourceIds":["native-path-366"],"rest":{"root":[284,328],"tip":[86,387]}}
```

在仓库根运行 `python studio/test_binding_edits.py --evidence studio/examples/binding-evidence --baseline-rev 43b76c2`。该测试用真实鼠耳工程六个回放相位比对旧锚与新锚，核对保存后的播放器、撤销重做、拓扑错误回滚以及等价的嵌套 SVG 变换。 [像素与锚点记录](examples/binding-evidence/results.json)

原鼠耳中央刘海的底色轮廓也被原生 use 引用为其高光的剪裁。在临时工程中改写轮廓 d，发根保持在 (410, 229)，发梢由 (289, 412) 移到 (310.78, 382.72)。相同绑定、画幅和六个原动作相位下，引用剪裁与独立写入新几何的剪裁逐像素相同。单独把参照剪裁冻结在改稿前，局部会出现 728–914 个通道差大于 8 的像素。运行 `python studio/test_vector_bound_clip.py --evidence studio/examples/binding-evidence` 可重现。 [固定相位记录](examples/binding-evidence/clip-replay.json) · [原画、旧剪裁与联动剪裁局部对照](examples/binding-evidence/clip-replay.png)

## 原生外观与派生绘制分组

在「工程与画幅」执行「检查当前 SVG 的编辑与回放限制」。命令行 `node studio/cli.mjs diagnostics 角色.json` 与 `studio.diagnostics()` 返回同一报告。报告给出对象 ID、源树路径、处理方式，相关规则还带选择器或资源地址。它能定位原生时钟动画、嵌套视口、混合文字、交互或条件样式、字体、外部样式和悬空引用。静态的简单标签、类和 ID 几何规则能定位到匹配对象；复杂选择器保留于样式表位置供核查。源码中的注释或字符串用到的 URL 字样不作为外部文件计入。

浏览器与 Python 导入都为无 ID 的可编辑 tspan 分配稳定标识。顶层外部样式处理指令保存在 `source.processingInstructions`，离线外观需要将其样式内联到项目。仅用于浏览器的字体和样式功能可以保留；报告目前覆盖上述已识别的限制，缺少告警仍需同姿态回放确认。在 studio 下执行 `python -m unittest test_source_browser test_vector_diagnostics_ui` 检查相同导入报告、拒绝内容位置、真实界面、重开与原稿保全。 [W3C Selectors](https://www.w3.org/TR/selectors-4/) · [W3C CSS 资源地址](https://www.w3.org/TR/css-values-4/#urls)

含旧版头部、表面、发束或眼睑绑定时，运行时会针对源 XML 的静态选择器记录匹配关系和优先级。原始 CSS 仍存放在源树中。直接子节点、相邻兄弟、通用兄弟以及位置选择器都可以参与着色；原生 use 的引用子树按自己的可见祖先计算样式。生成的裁剪和蒙版使用自身的局部空间，已有 SVG 蒙版可以与运动遮罩共同生效。通过 `python -m unittest test_legacy_appearance` 检查静止对原图，以及转头、眨眼中间帧对独立等价绘制的实际像素，同时验证引用实例、CSS 变换与混合网格材质。

交互伪类仍由浏览器在当前绘制树上求值。依赖悬停时父子层级的规则、伪元素、跨文件样式表和任意 CSS 动画未做兼容验收。
