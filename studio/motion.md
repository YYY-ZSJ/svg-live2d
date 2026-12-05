# 时间轴、片段与惯性

复制鼠耳工程并应用已确认的三处示例绑定。在编辑器的“时间轴与关键帧”“动作片段”“片段混合”“跟随惯性”中可以调整这些数据。编辑器、CLI、播放器与导出均读取工程里的同一时间轴。

```powershell
Copy-Item studio/examples/mouse-head.svgrig.json ./motion-demo.svgrig.json
node studio/cli.mjs apply ./motion-demo.svgrig.json studio/motion-mouse.json
node studio/cli.mjs sample ./motion-demo.svgrig.json 0.5
node studio/cli.mjs pack ./motion-demo.svgrig.json ./motion-editor.html editor
node studio/cli.mjs pack ./motion-demo.svgrig.json ./motion-player.html player
```

## 片段与参数

主轨道保存于 `animation.tracks`，片段定义保存于 `animation.clips`，排布与混合次序保存于 `animation.layers`。时间单位为秒。关键帧为 `[时间,值,到下一帧的插值]`。旧工程的二元数组使用原有平滑插值。可选 `linear`、`smooth`、`step` 或 `[x1,y1,x2,y2]`，四个控制坐标均在 0 到 1 之间。贝塞尔曲线先求时间横坐标的反函数。区间之外保持最近关键帧。[W3C 曲线定义](https://www.w3.org/TR/css-easing-1/#cubic-bezier-easing-functions)

按数组次序混合启用的层。每层只影响自身片段写入的参数。`override` 依据权重向片段值插值，`add` 对当前值叠加相对参数默认值的偏移。旧工程缺少参数默认值时取范围中离零最近的值。每层输出均限制在参数范围内。可分别指定时间轴区间、片段入口、正或负的播放速度、循环及线性淡入淡出。排布区间左闭右开，主时间轴的最后一帧保留最后层的终点。主时间轴的 `loop` 控制自动播放，直接 `seek` 可精确采样终点。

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
