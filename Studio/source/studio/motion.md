# 时间轴、片段与惯性

复制鼠耳工程并应用已确认的三处示例绑定。在编辑器的“时间轴与关键帧”“动作片段”“片段混合”“跟随惯性”中可以调整这些数据。编辑器、CLI、播放器与导出均读取工程里的同一时间轴。

```powershell
Copy-Item studio/examples/mouse-head.svgrig.json ./motion-demo.svgrig.json
node studio/cli.mjs apply ./motion-demo.svgrig.json studio/motion-mouse.json
node studio/cli.mjs sample ./motion-demo.svgrig.json 0.5
node studio/cli.mjs pack ./motion-demo.svgrig.json ./motion-editor.html editor
node studio/cli.mjs pack ./motion-demo.svgrig.json ./motion-player.html player
```

## 独立音效和配乐

在「洋葱皮、骨端轨迹与声音对帧」展开「独立音效与配乐」。选本机 WAV，设声音 ID 和插入秒数。一次插入包含资源、声音片段和播放层，可整体撤销。无需口型参数。原声长度须能放进主轴，同名资源内容不一致会拒绝插入。「片段混合」可更改起止、入口、正反速度、循环和淡变。定位到起点可交叉检查画面、波形和事件。

脚本可先用 `resource-set` 写 WAV，再执行 `audio-clip` 指定 `id` 和 `uri`，最后用 `motion-layer` 放置片段。声音层可设 `volume` 0 至 8 倍、`pan` −1 至 1、`muted` 布尔值。平衡归零保留原声像，正值衰减左边，负值衰减右边。静音保留同层口型。使用单声道或立体声合成 48 kHz 双声道 WAV，超过两声道的录音需自行缩混。橙色波形提示输出可能削波。详见[有声导出](performance.md)。

## 片段与参数

主轨道保存于 `animation.tracks`，片段定义保存于 `animation.clips`，排布与混合次序保存于 `animation.layers`。时间单位为秒。关键帧为 `[时间,值,到下一帧的插值]`。旧工程的二元数组使用原有平滑插值。可选 `linear`、`smooth`、`step`、`inverseStep` 或 `[x1,y1,x2,y2]`。横坐标 x1、x2 在 0 到 1 之间，纵坐标为有限数，可以越过端值。`step` 保持当前值直到下一键，`inverseStep` 在当前键之后立即取下一值。贝塞尔曲线先求时间横坐标的反函数。区间之外保持最近关键帧。[W3C 曲线定义](https://www.w3.org/TR/css-easing-1/#cubic-bezier-easing-functions)

按数组次序混合启用的层。每层只影响自身片段写入的参数。`override` 依据权重向片段值插值，`add` 对当前值叠加相对参数默认值的偏移。旧工程缺少参数默认值时取范围中离零最近的值。每层输出均限制在参数范围内。可分别指定时间轴区间、片段入口、正或负的播放速度、循环及线性淡入淡出。排布区间左闭右开，主时间轴的最后一帧保留最后层的终点。主时间轴的 `loop` 控制自动播放，直接 `seek` 可精确采样终点。

默认每层动作都会带动发梢等参数摆链。修补时要保留原有惯性，在「片段混合」取消「让本层动作带动摆链」并保存，或给 `motion-layer` 写 `"drivePendulums":false`。同一片段可以多次出场，每个层都可独立设置。用 `ai help performance pendulums` 查看[修补用例](录制返修.md#修转头时保留原发梢惯性)。要保留这种分层效果，交接完整工程、离线页或运行库包。`ai motion` 导出的参数轨已合层，无法记录每个层的开关。

用 `motion-layer` 新建负速层时，省略 `offset` 会从片尾反放。从正速切到负速时，默认入口从 0 换到片尾。反过来切回正速，片尾入口换回 0。中途入口保持原值，同一命令明确给出的 `offset` 和本次在「片段混合」里手填的入口优先。负速、非循环且入口为 0 时会停在片头，声音也已结束。直接打开工程沿用文件中的入口。变速不改变层的起止时间，必要时同步调整 `end`。

在「时间轴与关键帧」点选片段的键时，「主轴混合」会显示实际排入的时刻和所有启用层的混合效果。循环接缝只能显示首尾中的一端，另一端若能在主轴终点看到，就定位到终点。若主轴上没有该键，例如层被禁用或正好在此处切走，界面标出「片段试摆」，只预览当前片段。保存工程会保留此前主轴位置，试摆不会写成新姿态。

| 操作 | 可传给 CLI `apply` 或浏览器 `studio.dispatch` 的命令 |
| --- | --- |
| 修改循环及时长 | `{"op":"motion-settings","duration":5,"loop":false}` |
| 创建或更新片段 | `{"op":"motion-clip","id":"turn","label":"侧倾","duration":1}` |
| 写入或移动片段关键帧 | `{"op":"motion-key","clip":"turn","name":"roll","time":0.5,"value":2,"curve":"linear"}`、`{"op":"motion-key-move","clip":"turn","name":"roll","time":0.5,"to":0.7}` |
| 编辑主轨道 | `motion-key` 省略 `clip`。旧的 `track` 命令仍可整轨替换。 |
| 移除关键帧 | `{"op":"motion-key-remove","clip":"turn","name":"roll","time":0.7}` |
| 排布片段 | `{"op":"motion-layer","id":"turn1","clip":"turn","start":1,"end":3,"offset":1,"rate":-1,"mode":"add","weight":0.5,"loop":true,"fadeIn":0.1,"fadeOut":0.1}` |
| 调整混合顺序 | `{"op":"motion-layer-move","id":"turn1","to":0}` |
| 删除混合层或片段 | `motion-layer-remove`、`motion-clip-remove` 均接受 `id`。先移除引用该片段的层。 |

## 拖动关键帧和贝塞尔切线

在“时间轴与关键帧”选择时间轴和参数。横轴是所选片段或主轴的秒数，纵轴是参数值。圆点对应真实关键帧，拖动可同时调整时间和值。选中一个圆点后，其到下一帧的非水平曲线显示两个方形切线控制点。拖动方点会将这一段写为归一化三次贝塞尔。线性、平滑、保持和自定义贝塞尔都按现有运行时的插值显示。保持段可用下方插值菜单切换，常值段可以先移动端点数值。按 Esc 可取消；指针松开时以一个带版本检查的事务提交。两个关键帧占用同一时刻或编辑期间工程版本变化时，会保留已保存的轨道并显示原因。

同一编辑也可交给 `studio.dispatch` 或 CLI 的 `apply`。下面的事务将一帧从 0.7 秒移到 0.95 秒，保存参数值与它右侧一段的切线；此操作可一次撤销。

```json
{"op":"batch","commands":[
  {"op":"motion-key-move","clip":"tilt","name":"roll","time":0.7,"to":0.95},
  {"op":"motion-key","clip":"tilt","name":"roll","time":0.95,"value":2.6,"curve":[0.2,0.8,0.75,0.9]}
]}
```

用鼠耳角色真实拖动切线后，0.25 秒时的侧倾角由 1.42857° 变为 2.66945°。再把关键帧往右下拖，源 SVG 逐对象相同，保存重开后在五个时刻的读数与编辑器、播放器及文件 CLI 一致。两客户端同步拖动、取消、过期手势、一次撤销与重做的复现命令为 `python -X utf8 studio/test_motion_graph.py ./曲线验收`。[曲线画面](examples/motion-event-evidence/curve.png) · [逐项结果](examples/motion-event-evidence/curve.json)

## 时间轴事件

「时间轴编排」列出当前主轴或片段的参数和事件，主轴还显示已排入的片段。Ctrl（macOS 可用 Command）点选圆点可跨轨多选，向左右拖动会平移整组选帧。曲线图还支持 Shift 连选，拖动选中圆点同时调整时间和值，保留相对间距和已有切线。松开指针时统一检查目标范围、已有帧和工程修订号。双击事件行可以在指针时刻添加具名事件，拖动菱形改变时刻。横拖片段条会平移整个播放区间，纵向拖到另一条已排入的片段则改变混合顺序，两类变化可在同一手势内完成。

```json
{"op":"motion-keys-shift","clip":"comp","items":[{"name":"roll","time":0.2},{"name":"pitch","time":0.35}],"dt":0.15}
```

可选 `dv` 是所选参数各自原单位的数值增量。源帧缺失、与未选帧冲突、值或时间越界均会退回整个事务。选中帧可以移到同组另一帧同时腾出的时间。

实际鼠耳编辑器验收中，两帧同时右移 0.2 秒并上移约 1°，跨轨选中的两个参数帧随后共同右移约 0.15 秒。事件拖至 1.850001 秒后，保存重开的播放器报告同一触发时间。组合片段拖至 0.699997 秒并换序，1.3 秒的侧倾角从 −4° 改为 1.54044°。编辑器、重开播放器与 CLI 在 7 次采样中一致。用 `node --test studio/test_motion_shift.mjs` 和 `python -B -X utf8 studio/test_motion_arrangement.py ./时间轴编排验收` 可复核。[时间轴](examples/arrangement-evidence/arrangement.png) · [曲线](examples/arrangement-evidence/multi-curve.png) · [检查记录](examples/arrangement-evidence/checks.json)

在“时间轴事件”面板中选择主时间轴或片段，填写事件 ID、名称、秒数与可选 JSON 数据。保存后可以调整时间、定位、删除或撤销。片段的“定位事件”会跳到第一个实际满足混合权重的触发点。播放时面板显示最近 12 次触发，播放器通过 `studio-motion-event` 通知订阅者。重新打开已暂停的工程、拖动时间指针、定位、草案预览和区间查询均静默。编辑器与播放器用同一事件求值器。原生事件可携带嵌套 JSON；音效播放等响应由订阅方实现。[Spine 的动画事件说明](https://us.esotericsoftware.com/spine-events)

```json
{"op":"motion-event","id":"blink_closed","time":1.02,"name":"闭眼","payload":{"side":"both"}}
```

在命令中增加 `"clip":"片段ID"` 即可改动具名片段中的事件。对同一归属下的 ID 再次执行该命令可以调整名称、时间或数据。`motion-event-remove` 接受相同的 ID 和片段归属。

```javascript
window.addEventListener('studio-motion-event', ({detail}) => console.log(detail));
const forward = studio.eventsBetween(0, 2.5, {includeStart:true});
const backward = studio.eventsBetween(2.5, 0);
```

```powershell
node studio/cli.mjs events ./motion-demo.svgrig.json 0 2.5 --include-start
node --test studio/test_motion_events.mjs
python -X utf8 studio/test_motion_events_browser.py ./动作事件验收
```

区间使用未取模的主时钟秒数。默认排除起点、包含抵达点，反向查询按抵达顺序返回。每条结果包含全程时间 `elapsed`、主时间轴局部秒数 `at`、主循环次数 `cycle`、片段与层 ID、原始键时间 `time`、局部播放方向和数据。新一轮从零起播会触发零秒标记一次，中途恢复从当时位置继续。落在同一时刻的循环尾键与下一轮首键各触发一次；片段的初次入口与最终出口只取实际经过的一侧。发生在同一层入口和出口之间的反播键按逆序触发。主时间轴结束后保持最后姿态的期间静默。

主轴循环接点的排序先处理结束的周期，再处理新周期；同一主时间则依次取主轴与混合层顺序。片段内部接点先取离开的端点。禁用层和零权重层静默。可为单个层设置 0 到 1 的 `eventMinWeight`，只有包括淡入淡出的实际权重达到门槛时才触发。默认 0 允许在有权重的层首尾放置标记。单次查询若超过 10,000 个结果会提示拆分区间。延迟一帧能补报经过的事件，已有应用监听器收到的动作也由该应用管理。

## 物理与重开

独立的 [表情与录音口型](performance.md)、[材质颜色帧](material.md) 和 [骨、附件与绘序属性帧](property-tracks.md) 都沿用片段的速度、混合和保存机制。用 `python -B -X utf8 studio/test_playback_cycle.py ./完整回放` 可复核 5 秒鼠耳组合循环的 60 帧编辑器、重开播放器与导出对照。[完整回放及音画检查](examples/full-cycle-evidence/cycle.json)

每条 `rig.physics` 记录关联一个稳定 SVG 对象，接受单个驱动参数、物理组的多路输入，或同时接受两者。`gain` 将混合输入转成目标角度。`frequency` 以 Hz 表示弹性振荡频率，`damping` 是阻尼比，`limit` 为相对摆角上限。在目标的 SVG 局部空间中，`rotate` 固定 `root`，`bend` 固定经过 `root` 且垂直于 `tip-root` 的整条截线。后一种方式可保持同一直线上的两个布料固定点。子路径、描边、原有渐变与裁剪共用同一个局部变换。父骨骼、既有发束和表面变形在外层作用一次。

驱动值为 `q`，角位置为 `x`，求解 `x″ + 2ζω x′ + ω²(x − q) = 0`，其中 `ω = 2π × frequency`。局部输出取 `x − q`。以 120 Hz 对驱动做分段线性采样，每段使用阻尼振子的解析解，查询两采样点之间的时刻时沿同一线段求值。欠阻尼、临界阻尼和过阻尼都有对应解。单条惯性可绑定发束、衣片或饰物，现有求解不包括布料碰撞和任意曲面模拟。

`initial:"rest"` 从驱动初始值和零速度出发。`initial:"cycle"` 解一个周期的状态固定点，使周期首尾的角位置与速度相等。连续播放要无缝，还要求原始驱动和角色姿态在两端一致。每秒缓存一个求值状态。倒放或跳转从对应检查点重算，重开按工程时间轴和保存时刻重建。手动预览姿态使用静止解；从动画播放才能观察速度和衰减。`studio.seek(t).physics` 可读每个对象的 `input`、`position`、`velocity` 和 `offset`。

把这条命令交给鼠耳示例，可改动原有吊坠的阻尼。`physics-remove` 接受绑定 `id`，所有操作进入同一历史。

```json
{"op":"physics-set","id":"gem_inertia","damping":0.55}
```

## 验收证据

「物理组与输入混合」保存具名输入。每路输入取当前参数值减中心值，再乘有符号增益；选中归一化时，分别用中心到参数最小值、最大值的距离换算到 −1 至 1。中心默认采用参数默认值或范围内最接近零的位置。「跟随惯性」可将多个输出对象接入同一组，分别设置频率、阻尼和权重；单独驱动字段留空则只取组输入。应用角度等于限幅后的惯性偏差乘上输出权重、组强度和可选强度参数。禁用一组会关闭该组的局部形变，求解仍可观察。每个对象可有一个物理输出，演算为每对象独立的角弹簧。Cubism 手册中的输入归一化、多个输入的影响与组输出启发了这一操作流程，原生工程中的公式和 120 Hz 时间采样见上文。[Cubism 物理设置](https://docs.live2d.com/en/cubism-editor-manual/physics-operation/)

```powershell
Copy-Item studio/examples/mouse-head.svgrig.json ./grouped-mouse.svgrig.json
node studio/cli.mjs apply ./grouped-mouse.svgrig.json studio/motion-mouse.json
node studio/cli.mjs apply ./grouped-mouse.svgrig.json studio/examples/physics-group-evidence/mouse-group-commands.json
node studio/cli.mjs physics ./grouped-mouse.svgrig.json 1.375
node --test studio/test_dynamics_groups.mjs studio/test_motion.mjs
python -B -X utf8 studio/test_dynamics_groups_browser.py ./物理组验收
```

`physics-group` 保存组的 `inputs, enabled, strength, strengthParameter`；`physics-set` 的 `group, weight` 保存输出归属和权重，用 `group:null` 解除并指定有效驱动。移除组用 `physics-group-remove`，会检查仍在使用该组的输出。只读 `studio.physicsAt(t)`、`GET /api/physics?time=1.375` 和 CLI 返回实际输入、角位置、角速度与施加的偏差；带权输出还有 `weight, unmixedOffset`，用于区分动力学状态和呈现强度。旧工程的独立驱动按原有输入单位求解。

真实鼠耳工程中，转头与俯仰同时驱动发束和披肩，用关键帧调节组强度。固定视窗内比较同一时刻的启用与禁用，1.667 秒时发梢移动 3.078 像素、披肩尖端移动 4.946 像素，三个固定点的最大差异为 0.000019 像素，独立吊坠对照点相同。121 个姿态、8 个反序跳时、1.375 秒保存重开和组强度撤销重做已验，循环角位置/速度/偏差误差最大 1.25×10⁻¹⁴。Node 与 Chrome 的查询差最大 2.14×10⁻¹⁴。[两组画面对照](examples/physics-group-evidence/mouse-groups.png) · [完整数值](examples/physics-group-evidence/checks.json)

```powershell
node --test studio/test_motion.mjs
python -X utf8 studio/test_motion_browser.py ./motion-evidence
```

数值回归覆盖旧鼠耳曲线、贝塞尔时间反解、反播、重叠和混合顺序、撤销、无效输入和分段求解的速度。浏览器用 5 秒的鼠耳动作采样 121 帧，比较同视窗、同姿态下的无惯性与启用惯性渲染。0.5 秒时，发梢、披肩边、宝石末端的实际位移分别为 7.47、12.76、5.21 屏幕像素，四个被检查固定点的最大误差为 0.000036 像素。循环位置和速度的最大误差为 1.25×10⁻¹⁴。Chrome 已实际操作编辑器关键帧表单、撤销重做、下载与重开，并比较播放器与编辑器状态。脚本输出同条件两张 PNG、像素差异图和 JSON。

示例发束根梢复用鼠耳工程中的标注，披肩两端和宝石连接点由原 SVG 路径人工指定，宝石多个绘图片段通过 `group` 合为同一个活动部件。上述结果属于开发样本的运动检查。

给发束惯性设置 `anchor:"strand"` 会沿用对应发束解算后的原画固定点与梢点，修改已锚定的 SVG 几何后，两种控制会读取同一位置。`anchor:"local"` 使用显式的局部坐标。

鼠耳事件夹具的离线编辑器在 1.2 秒内实播 6 个事件；播放器从已标记的 0.5 秒续播时收到后续 3 个。循环接点依次发出上一轮末键、下一轮首键和下一次反播片段标记。两个实时客户端同步新增事件、撤销与重做后，从 0.5 秒续播均收到相同的 5 个事件。另将实际播放区间延长至 3 秒，验证已连接的两个客户端均触发零秒标记，中途新客户端仅收到入场后的事件。[实际事件记录](examples/motion-event-evidence/events.json) · [离线编辑界面](examples/motion-event-evidence/editor.png)

## 精确选键、镜像及跨片段复制

`motion-range` 用秒表示源区间 `from, to` 和目标区间 `start, end`，两个区间均可为单点。可以用 `rows` 传轨道列表，或用 `items` 指定不连续的单键。事件同时指定 event 即使同帧也能分别移动。下例把手腕、特效和命中从第 12 帧移到第 8 帧，保留同帧的其他事件。

```json
{"op":"motion-range","clip":"strike","from":0.5,"to":0.5,"start":0.3333333333333333,"end":0.3333333333333333,"items":[{"row":"bone:wrist","time":0.5},{"row":"material:shine","time":0.5},{"row":"events","time":0.5,"event":"hit"}]}
```

- 轨道 ID 用“类型:轨道 ID”，参数为 `param:参数名`，事件为 `events`。复制要打开 `copy`。指定 `targetClip` 可写入其它现有片段，空串写入主轴。目标没有对应轨道时自动创建同名轨道。若只复制一条，`target` 可改写目的轨，也可用 `targets` 逐行指定。已有同刻键会中止整批变更。显式 `replace:true` 才替换。事件可同帧，复制时自动解决 ID 冲突。
- `reverse` 倒转选段时间。`fit` 让参数按范围、骨按静止姿态和长度适配。`mirror` 在此基础上将参数区间反转，反射根骨 X、子骨局部 Y 和转角，保持缩放符号。换装、绘序、色键和事件保留内容。跨网格变形按两侧网格局部外框重投影，可选 `maxDistance` 限制边界外推，`bones` 重命名分骨修正。路径和边界按同序对应点处理。
- `resize` 需要所有轨道一起调节末段时长，起始位置不变。缩放主轴时同步改变区间内混合层位置、速率及淡变时长。跨越起点的混合层需先调整。缩放命名片段时只换算已有排布指向它的入口位置，排布自身起止仍由主轴决定。已有组合曲线与关联键随同一片段缩放，参数相加、相乘和绝对值模式间不会自动换算。

## 展开跨轨工作区

聚焦画布后按 T 或点击工具栏的时间轴按钮，也可以在编辑器搜索“跨轨关键帧与曲线”，点击“展开工作区”。上方保留舞台，下方按同一帧尺显示各轨。标尺可拖动定位，缩放可以选 1 至 32 倍或逐帧。选命名片段时可以单独试摆，不需要写入主轴的混合层。试摆使用当前片段局部时间和原有姿态，插槽序列跟随局部时钟。这种试摆不触发事件，也不模拟完整主轴的前序物理。

可拖动工作区上沿调高曲线区。聚焦分隔条后用上下键调 16 像素，Shift 加速，拖动中按 Esc 取消，双击或回车回到默认高度。布局调整不修改工程。筛选框接受多个词，例如 `骨 wrist` 或 `参数 180`。改变条件会清空选择，未勾选时只处理匹配轨道。跨屏 Shift 连选和 Ctrl+A 也只选匹配轨道。粘贴中有筛选外的键时会整次取消，清空条件可继续。改变全片时长前请清空筛选。

长录制先看细点的峰谷。点一下取附近最近的真实键，框选保留框内所有键。选择「逐帧」围绕当前时刻展开，点「上一键」「下一键」或在图上按 `[` 和 `]` 定位，不改键值。没有选中键时先取该方向最近的键，包含当前时刻。同刻事件按各自 ID 依次选中。当前帧可以是小数。录制有细微时差时无需将片段整体吸到整数帧。把指针移到独立圆点上可看帧号和数值。

[两组滚动和逐键实测](roadmap-evidence/sheet-long.json)中，一份 17 轨、155,119 个键的十分钟合成录制在本机交错四轮，打开中位数从 2,335 毫秒降至 226 毫秒，切至 8 倍从 455 毫秒降至 103 毫秒。最后两个转头键相隔 0.0062 秒，改倒数第二键、撤销、重做的键差数分别为 1、0、1。另有 180 轨、43,380 键的五轮滚动对照。两版共 1,800 步均未漏行。显示使用合并绘制和可视窗口，保存数据与成片逐帧求值不减键。

在关键帧表中按左右方向键移动一帧，按住 Shift 移动十帧。有选键时一起移动，未选键时只移动播放头。Ctrl+A 全选，Ctrl+C 复制，Ctrl+X 剪切，Delete 删除。点标尺定位，Ctrl+V 把首键放到当前时间，其余键保持相对位置。macOS 使用 Command。剪贴板只在当前编辑页的内存中，原键修改或删除后副本仍在。切换片段后可以粘贴到对应通道。默认遇到冲突整次取消，同刻的独立事件可以并存。需要替换数值时先勾选「覆盖同帧」。多轨操作只产生一次撤销。

命令行的 `motion-keys-remove` 使用精确选键 `items`，每项包含 `row`、`time`，事件还需 `event` ID。`motion-keys-paste` 使用 `block`、`time` 和可选的 `clip`。键块按原生 `tracks`、`propertyTracks`、`events`、`materials` 组织。可用 `timeline-key-block.mjs` 的 `copyKeys(owner,items)` 生成。联动和效果轨应至少保留一个键。

1. 点圆点或事件菱形，Ctrl 或 Command 加选，Shift 连选，空白处拖框。整组左右拖动按帧吸附，按 Alt 保留亚帧。按 Esc 取消拖动。点选后源区间会缩到选中的键，若要调整整段请点“全段”。
2. 选轨道名定位分量。材质有乘色、加色和透明度，修形选择顶点及坐标，最终骨姿态选择局部属性或矩阵分量。修改后点“打键”。开启“自动打键”时，改工作区数值或舞台旁参数滑块会在所在时间轴写入。关闭面板后暂停自动键。事件名编辑保留原 ID 和载荷。
3. 选有起伏的键段，拖动方点修改切线。“联动切线”会同步相邻段的斜率。复制后换一组选键粘贴曲线，或在出段曲线填 `linear`、`smooth`、`step`、`inverseStep` 或四个坐标再点“套用”。同一个多分量键的各分量共享时间曲线。
4. 选目标时间轴和粘贴方式。原位修改可以缩放、反放和左右镜像。跨片段时会保留源片段。仅选勾选框时按源起止帧处理。既没有精确选键也没有勾选轨道时，处理区间内的全部轨道。

交互参考 [Spine 关键帧表](https://esotericsoftware.com/spine-dopesheet)、[曲线图](https://esotericsoftware.com/spine-graph)与[打键](https://esotericsoftware.com/spine-keys)。Studio 的保存格式、求值与控件均独立，不需要外部运行库。

### 回锋练习

`example-strike.mjs` 生成 24 帧工程和带徽章的新原稿。选择“更新分层 SVG · 保留绑定”，加载 `sleeve-v2.svg`，填写 `sleeve-v2=sleeve`，试放后应用。在跨轨工作区编辑袖口第 7 点的 ΔY，或把第 12 帧的命中与金属声分别移动。点“全段”，目标末帧改为 16，勾选同步时长，应用时腕、刀光和未单独移动的命中从第 12 帧一起改到第 8 帧。可用 `python -X utf8 -m unittest test_timeline_sheet_browser` 复测实际拖动、撤销和重开。

### 换瞳与抬眉

打开练习工程的五姿态版。在「关键形 · 从五个姿态合成四角」多选 headXY、featuresXY、tuftXY，合成后可继续手修。到「参数形状、骨骼与附件」选择前额控制格 forehead，按喜悦姿态筛选左右眉毛的越界点并向上扩边。重导 eyes-v2.svg 后，虹膜变成琥珀色并加上星形反光，右耳前新增梅花发夹。第 0.25 秒同时转头、抬眉、闭眼和张口，随后是展唇、圆唇、闭唇和再次开口。

「更新分层 SVG · 保留绑定」按稳定 ID 比较画稿。试放前会列出新增、变化、自动编号和冲突。没有 ID 的子路径与文字改动记在最近的有名图层上。可选待处理层再选新层完成映射，也能逐个保留旧层或确认类型、父层和拓扑改变。拆成相邻多层时用 Ctrl 多选，或填写 `布面,缝线 = sleeve`。Studio 按新稿原有绘序将它们收进带原 ID 的组。隔着别的图层、不同父级或重复选择会拒绝重组，避免误改遮挡。

检查试放结果后整批应用。一次撤销恢复原稿。重组不复原新稿丢失的变换、剪裁和蒙版，路径锚点不符时仍需处理绑定。画幅改变需先对齐原坐标。试放不会修改工程，调整输入后需重新试放。

可用 `python -X utf8 -m unittest test_expression_browser` 重跑 241 个时刻和四个发音的显隐检查，另见 [原稿差异与重组](test_studio_revision.mjs)。

### 蓄力换刃

在「参数形状、骨骼与附件 → 动画滑块」新建条目，选「手甲蓄力」和「控制骨」，选中 `wrist` 的旋转角，输入范围从 −24 到 28。拖到最左端，袖口放松，手持金刃。拖到 62% 时，掌心变色，武器换为冰刃。按「返回原姿态」或收起建模区可丢弃试摆。只保存滑块会复用原有手腕动作，选「保存并打控制键」会一起改主时间轴当前帧。两项合并一次撤销。手动值直接保存进滑块。

控制骨读取约束前、其他滑块应用前的局部值，支持位置、旋转、分轴缩放、剪切。控制键会扣除参数对该通道的驱动，并考虑统一缩放。其他片段正在控制同一通道时，请进入片段编辑原键。慢拔与直刺可共用同一个蓄力片段，拖动或重放都不产生该片段的事件。

```js
studio.dispatch({op:'slider.set',value:{
  id:'charge-up',bone:'wrist',channel:'angle',range:[-24,28],clip:'power-up',mix:1
}})
```

把 `bone` 和 `channel` 换为 `value` 或 `parameter` 可从手动值或参数取值。默认采样整个片段，输入超界时停在端点。`window:[0.8,0.2]` 可在指定秒数之间反采。开启 `loop:true` 后超界循环，刚好到达结束输入时保留末帧。`mode:'add'` 按片段层的叠加规则处理，附件按半权重门槛切换。含参数轨的片段先按依赖关系求值，不能读写摆链输出。只含属性和材质的片段可以读取摆链输出。工程会拒绝互相反馈的参数，以及向任一控制骨的输入通道写回的片段。

### 金羽巡卫 · 踏板与回弹

1. 打开 `step` 教案。展开「洋葱皮、骨端轨迹与声音对帧」。帧率 24，追踪 `front`，骨内 X 填 0、Y 填 64。选区填 0.375 至 0.875 秒。在第 15 帧选择「只看受这根骨影响的蒙皮」，显示前后各两帧。也可用「在画面上取接触点」点靴底，按 Esc 取消。
2. 展开「接触轨迹与滑脚校正」，补偿骨选 `hip`，固定参照选画面坐标，过渡设为 3 帧。测量选区后跳到偏移最大处。原脚跟在首帧为 (162, 252)，在 0.625 秒达到 (178, 246)，距离约 17.088 个画面单位。红线是原轨迹，蓝线是参照，黑圈标出当前帧。
3. 点「试摆固定」看绿色轨迹和校正后最大偏移。试摆可以循环，返回、清除辅助层、Esc 或收起面板都能退出草案。点「确认固定接触点」才写入约束和一条主轴权重轨。撤销一次能恢复全部原键。原参数和绘图数据不变。
4. 事件选择 `step`。单击波形定位，按住 Shift 在附近吸附，也可用「将事件吸附至选区最强音峰」。脚步从 0.6 秒移到 0.5 秒，保留事件名与载荷。收起面板后仍可导出原声、PNG 和发行页。叠影、定位线和轨迹不写进工程。
5. 在曲线编辑器看 `wrist` 角度。0.5 秒为 −18°，1 秒为 16°，两个键的三次曲线先越过 23° 再落回 16°。相同曲线驱动眨眼时，眼皮通道被限制在 0 至 1。

固定目标取选区首帧，使用移动平台时把接触点换算到参考骨的局部坐标。选区端点都参与固定，过渡帧数为零时在区间外立即释放。最大偏移和均方根按选定帧率采样，选单轴时只计该轴。相对路程是与参照点之差的逐帧变化量之和。请在真实接触持续期间选区，过长会让角色粘在参照上。可分别在脚跟着地和脚尖支撑阶段设两个区间。

这种校正平移补偿骨的整棵子树。选髋会同时移动上身及另一条腿，选脚自身可能让脚与腿分离。求解后还会检查已有固定点、最终烘焙和投影。有残差或破坏其他已固定接触时会阻止确认。它不会自动识别脚掌，也不会改变膝关节弯曲角。接触区间的处理可对照[威斯康星大学的足底滑动研究](https://graphics.cs.wisc.edu/Papers/2002/KSG02/)。
