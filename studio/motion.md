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

## 物理与重开

每条 `rig.physics` 记录关联一个稳定 SVG 对象与一个已建模的驱动参数。`gain` 将驱动参数的单位转成角度。`frequency` 以 Hz 表示弹性振荡频率，`damping` 是阻尼比，`limit` 为相对摆角上限。在目标的 SVG 局部空间中，`rotate` 固定 `root`，`bend` 固定经过 `root` 且垂直于 `tip-root` 的整条截线。后一种方式可保持同一直线上的两个布料固定点。子路径、描边、原有渐变与裁剪共用同一个局部变换。父骨骼、既有发束和表面变形在外层作用一次。

驱动值为 `q`，角位置为 `x`，求解 `x″ + 2ζω x′ + ω²(x − q) = 0`，其中 `ω = 2π × frequency`。局部输出取 `x − q`。以 120 Hz 对驱动做分段线性采样，每段使用阻尼振子的解析解，查询两采样点之间的时刻时沿同一线段求值。欠阻尼、临界阻尼和过阻尼都有对应解。单条惯性可绑定发束、衣片或饰物，现有求解不包括布料碰撞和任意曲面模拟。

`initial:"rest"` 从驱动初始值和零速度出发。`initial:"cycle"` 解一个周期的状态固定点，使周期首尾的角位置与速度相等。连续播放要无缝，还要求原始驱动和角色姿态在两端一致。每秒缓存一个求值状态。倒放或跳转从对应检查点重算，重开按工程时间轴和保存时刻重建。手动预览姿态使用静止解；从动画播放才能观察速度和衰减。`studio.seek(t).physics` 可读每个对象的 `input`、`position`、`velocity` 和 `offset`。

把这条命令交给鼠耳示例，可改动原有吊坠的阻尼。`physics-remove` 接受绑定 `id`，所有操作进入同一历史。

```json
{"op":"physics-set","id":"gem_inertia","damping":0.55}
```

## 验收证据

```powershell
node --test studio/test_motion.mjs
python -X utf8 studio/test_motion_browser.py ./motion-evidence
```

数值回归覆盖旧鼠耳曲线、贝塞尔时间反解、反播、重叠和混合顺序、撤销、无效输入和分段求解的速度。浏览器用 5 秒的鼠耳动作采样 121 帧，比较同视窗、同姿态下的无惯性与启用惯性渲染。0.5 秒时，发梢、披肩边、宝石末端的实际位移分别为 7.47、12.76、5.21 屏幕像素，四个被检查固定点的最大误差为 0.000036 像素。循环位置和速度的最大误差为 1.25×10⁻¹⁴。Chrome 已实际操作编辑器关键帧表单、撤销重做、下载与重开，并比较播放器与编辑器状态。脚本输出同条件两张 PNG、像素差异图和 JSON。

示例发束根梢复用鼠耳工程中的标注，披肩两端和宝石连接点由原 SVG 路径人工指定，宝石多个绘图片段通过 `group` 合为同一个活动部件。上述结果属于开发样本的运动检查。

给发束惯性设置 `anchor:"strand"` 会沿用对应发束解算后的原画固定点与梢点，修改已锚定的 SVG 几何后，两种控制会读取同一位置。`anchor:"local"` 使用显式的局部坐标。
