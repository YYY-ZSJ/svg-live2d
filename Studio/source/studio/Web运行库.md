# SVG Live2D Studio 本地体验与 Web 运行库

## 先试两个角色

解压整个目录，用 Chrome 或 Edge 打开顶层的 `index.html`。所有脚本、示例数据和音频均从本地加载。演示中途切换到编辑工程会打开原始例子，试演时的临时输入不会写入原稿。

- **琥珀**　按住角色上下左右拖动。松开后，转头和视线会回到主轴。点「播放语音」试听啊、衣、乌、妈，单独调整一处口形可在编辑器里编辑 speech 片段下的 open、wide、round、closed。声音使用本地合成音，口形时刻为手工标注。换录音后需重新标注。
- **金羽巡卫**　点「进入试场」。移动指针控制视线，点击头盔微笑。J 挥剑，K 受击，L 穿脱披风，I 换刃，U 收剑或拔剑，F 镜像，V 用模拟输入驱动口形和头转。挥剑后 0.31 秒触发一次 hit，此前受击或收剑会取消这次命中。Phaser 3.90.0 试场把角色作为场景图像绘制，支持召集队友。WebGL 2 不可用时切回单人 SVG。请保留同目录下的 phaser.min.js 和授权文件。
- **多实例测试**　选择 1、10 或 30 个实例，单独给第一个角色切换服装、播放动作。该页面与试场共用运行库，直接打开 HTML 即可使用。
- **保存改稿**　在编辑器点「保存工程」下载新的 svgrig.json。演示页与 SDK 预览内嵌构建时的模型。保存工程后需要重新构建才能替换内嵌版本。

## 直接发布一个交互网页

在编辑器点「导出动画 → 发布交互页」，或在仓库根目录执行以下命令。

```powershell
node studio/cli.mjs pack "hero.svgrig.json" "交互版.html" release
```

双击网页即可播放，菜单允许切换背景、叠加片段和组合穿戴。切换同组武器时会替换上一把。拖动进度条回到主轴，左右键每步 1/30 秒。空格切换播放与暂停，按钮有焦点时按空格会触发该按钮。声音默认关闭，由观众点击开启。

- 文件内嵌原画、参数、关键帧和工程引用的音频，可从网页中读取。发布前确认这些素材可以随作品分发。文件不含编写面板、撤销历史和工作区状态。
- 在地址末尾加 `?clean=1` 隐藏控件并启用透明背景，`?transparent=1` 保留控件，`?autoplay=0` 从暂停开始。默认 SVG。需要共享画布渲染时试用 `?render=webgl&autoplay=0`，浏览器不支持 WebGL 2 或模型依赖独有的 SVG 合成时自动退回 SVG。
- 网页初始化后提供 `window.svgLive2D`。宿主可调用 `play()`、`pause()`、`seek(秒数)`、`dispose()`，从 `actor` 读取实例。监听页面的 `motion` 事件取得 `event.detail`。暂停状态下手动调用实例更新后可用 `render()` 重绘。
- 原有 `pack ... player` 继续提供 `window.studio` 和原有工程预览接口。需要自建界面、实时物理输入或多实例时，使用下一节的模块。

在含声音的交互网页点开声音即可试听。独立音效、配乐和口型原声都使用工程的播放层。运行库在当前主轴内提前 150 毫秒向 Web Audio 时钟安排起音，暂停或定位会停止已排程的声音。线性淡变直接使用增益斜坡，余弦淡变每段按 48 等份近似。`svgLive2D.audioState()` 分开返回正在播放的 `voices` 和等待起音的数量 `scheduled`。设备输出延时、后台标签冻结或超长卡顿仍可能影响实时试听。需要逐样本对帧时以导出的 WAV 为准。

## 给角色增加互动部位

在仓库根目录执行下列命令，打开新建的 `crystal.html`，移动指针或触碰眼睛。详见[互动制作](互动制作.md)，内有金羽巡卫的分层动作、打断、穿戴、挂点和 Phaser SDK 验证。

```powershell
node studio/cli.mjs interact studio/examples/crystal.svgrig.json studio/examples/crystal-interact.json crystal.html
```

## 模块接入

在编辑器点「导出动画 → Web 运行库」。解压 `.sdk.zip`，浏览器输出对应下方命令加 `--phaser`。接入模块只占两个文件，独立播放器和渲染模块不需要 Phaser。无需接入模块时可直接用下方命令。

在源码仓库根目录运行下面的命令。输出目录需要是新目录。

```powershell
node studio/cli.mjs sdk "hero.svgrig.json" "hero"
```

体验包中 `avatar/` 和 `game/` 各自就是一个 SDK 目录。Web 项目可将目录放到静态服务器下。在同一页面中加载一次模型，为每个角色创建独立实例。以下模块示例使用金羽巡卫，HTML 中提供一个有明确宽高的 `<div id="stage"></div>`。

```js
import {loadModel, createInstance} from './game/web-runtime.mjs';

const model = loadModel(await (await fetch('./game/model.json')).json());
const actor = createInstance(model, {
  host: document.getElementById('stage'),
  onEvent(e) {
    if (e.type === 'event' && e.name === 'hit') console.log('hit', e.time);
  }
});
actor.wear(['crimson','steel']);
actor.setMix('slash', 'hurt', .06);
actor.play(1, 'slash', {mask: ['arm', 'torso'], mix: .055});
let last, handle;
function draw(now) {
  actor.update((now - (last ?? now)) / 1000);
  last = now;
  handle = requestAnimationFrame(draw);
}
handle = requestAnimationFrame(draw);
function removeActor() {
  cancelAnimationFrame(handle);
  actor.dispose();
}
```

- `loadModel(json)` 接受对象或 JSON 字符串，读取 Studio v1 和 v2 的公共数据，构建 v2 只读快照。模型不包含撤销记录。新特性要求相应版本的运行库。没有通用的旧版工程降级器。
- `createInstance(model,{host,onEvent,pixelRatio})` 由宿主传入 DOM 容器。每个实例有独立 Shadow DOM。无宿主模式仅用于骨骼、参数和部分附件计算。可量测的静态 SVG 路径和随刚性父骨运动的路径可直接驱动骨骼。复杂样式造成导向坐标不确定时会报错。合成与裁剪需要浏览器。
- `actor.time` 是主轴当前位置，`actor.elapsed` 是从上一次定位起继续累加的时间。`actor.setLoop(false)` 将主轴停在末帧，其他实例不受影响。队列和输入仍可继续更新。
- `seek(t)` 在主轴范围内静默定位并立即求值，清除临时动作、输入与实时惯性，保留穿戴。计时从指定秒数重新开始。已有录制帧时请先结束录制再向前回跳。默认 `physicsClock:'live'` 适于实时驱动，`createInstance` 和 `stage.add` 也可设置 `physicsClock:'timeline'`，按主轴重建惯性状态，适合拖动和逐帧查看。
- `update(dt)` 的时间单位为秒，返回当前求值结果。`observe()` 提供一份可独立读取的副本。`dispose()` 可重复调用，停止前请同时注销宿主自己的帧回调。
- `play(track,clip,options)` 中较大的轨号在后生效。`mask` 使用精确参数名、骨 ID、蒙皮 ID、约束 ID 或材质目标 ID。子骨仍会继承父骨变换。主轴始终前进。
- `queue` 在当前片段结束或循环边界接续。`clear(track)` 清除该轨。混合使用秒数，淡出的旧姿态停止产生事件。被替换的动作发 interrupt，正常结束发 end，新动作发 start。命中按更新跨越的时间区间触发，到达命中点计一次。单独拖动编辑器时间轴不会发送命中事件。
- `previewWear(ids)` 预检顺序、自动穿戴、共享骨、冲突插槽和生效骨、约束、惯性与摆链，省略列表查询实例当前穿戴。互斥、缺失或循环会报错。预检不影响画面、队列与时钟。
- `wear(ids)` 按依赖顺序再按传入次序替换，等效组合不重新挂载。保留时间、动作队列以及持续生效的骨物理和摆链状态，卸掉最后一件引用它们的套装后才释放状态。原始动画将槽隐藏时仍保持隐藏。用 `wear([])` 脱下全部套装，独占骨挂点随之失效。
- `attachment('blade',{screen:true})` 返回以浏览器视口 CSS 像素表示的位置和角度，停用时返回 null。`toScreen([x,y])`、`toLocal([x,y])` 用于坐标换算。`hitTest([event.clientX,event.clientY])` 返回包含该点的有效边界 ID。画布按照当前像素比和内容框换算，支持祖先节点上的二维镜像、旋转、倾斜和缩放。隐藏或压成零宽的画布没有可用的逆矩阵。透视变换未纳入支持范围。
- `actor.clipTest('slice', [clientX, clientY])` 检查多边形裁剪的保留侧。反向裁剪时外部为 true。未启用、缺失或使用 SVG 资源时返回 null。它只判断裁剪区域，实际图形可能还有透明像素。可用 `{screen:false}` 直接传入 SVG 坐标，离线骨架求值也可查询。编辑器和播放器的 `studio` 对象提供同名查询。
- 在「点、边界与裁剪附件」编辑边界附件，选择一根运动骨，或为每个顶点提供一组骨权重。多骨使用「静止 SVG 坐标」时，按当前骨矩阵乘以绑定矩阵的逆来映射原稿点。旧数据沿用各骨局部坐标。选择「碰撞框修形」可给边界打位移键。裁剪附件选「复用碰撞边界」即可共享这组点，变形与换装后仍跟随。装饰物可指定一个对象，也可指定起止插槽，包含两端并按工程插槽列表取范围。局部绘序变化不会修改这个范围。
- SVG 资源可用对象局部的 clipPath 或 mask。整幅及随骨坐标的资源用 userSpaceOnUse 的 clipPath。启用反向裁剪可保留外侧。「显示碰撞框、挂点与裁剪边界」在画板顶层绘制方向和多边形。鼠标移动可查询各边界及保留侧，调试图层不写入导出。SVG 资源请直接查看渲染结果。
- Phaser 原生场景插件见下文。保留 SVG 的项目可使用 `game/phaser-actor.mjs` 的 `addActor(scene,model,{x,y,width,height,onEvent})`。配置 `dom.createContainer` 和场景父元素。代理已订阅场景时钟，无须再手动调用 update。销毁返回的 object 时会释放实例。该方式适用于浏览器中的 DOM 角色，需单独验证相机层叠、滤镜和批绘需求。

金羽的跑步主轴叠加 3.2 秒呼吸。试场用第 1 轨处理攻击和受击，第 2 轨控制表情，指针与模拟说话只改相应参数。穿戴表中 `steel` 和 `frost` 互斥，共享 `bladeTip` 骨。两个都脱下时 `attachment('blade')` 返回 null，试场还会停止剑术轨道，防止空手触发命中。自建宿主请自行指定收剑时的动作策略。以下代码可在试场开发者控制台中发起一次挥剑，或接入宿主自己的数值源。

```js
// 在播放中叠加挥剑，动作和输入都不暂停主轴。
scout.play(1, 'slash', { mask: ['arm', 'torso', 'trail'], mix: .055 })
scout.input('face', { open: .8, yaw: -.5 }, { timeout: .2, smoothing: .04 })
```

`actor.previewPose(values, options)` 可以直接试摆一组已经求出的参数。可选 `time` 用于采样主轴上的属性，`live`、`clipPreview` 与 `sequenceTime` 用于独立片段。试摆期间保持时钟和队列不动，下一次 `update` 恢复原来的表演进度。正在录制时需先结束录制。`screenMatrix()` 返回当前模型坐标到浏览器客户端坐标的矩阵。

## 实时输入与录制

琥珀的输入示例可在头像试演页面的开发者控制台使用。动作层先采样，实时输入按优先级从低到高覆盖或相加，带参数轨的滑块按输入依赖求值，参数驱动会随之刷新。接着求摆链、滑块的属性和材质轨、骨约束及蒙皮。`actor.observe().modeling.sliders[id]` 可读到 `value`、`fraction`、`local`、`weight` 和 `clip`。控制骨使用约束前的局部通道，滑块采样不启动事件游标。

```js
avatar.record(true, {channels: ['yaw', 'pitch', 'joy'], fps: 30});
avatar.update(0);
avatar.input('head', {yaw: .6, pitch: -.2}, {priority: 2, smoothing: .08, timeout: 1, release: .25});
avatar.input('expression', {joy: .7}, {mode: 'add', weight: .5, priority: 3});
```

省略 `channels` 会保存完整姿态。只记录约束后骨矩阵时可用 `{channels:[],bones:true}`。省略 `fps` 记录每次渲染，指定后按首次采样时刻划分时间格。每格保留首次实际采样，同一时间戳的后一次更新覆盖前一次。渲染不足时不插入虚构帧，停止时保留最新采样，`avatar.recordedFrames` 表示当前已保存的帧数。

持续输入时可逐帧调用 input。gain 和 offset 分别设置增益与偏移。断线用 timeout 和 release 控制回中，主动撤销输入用 release。调用 resetPhysics 可清除实时惯性。

结束时取回录制帧。

```js
avatar.release('head');
avatar.release('expression');
const frames = avatar.record(false);
const url = URL.createObjectURL(new Blob([JSON.stringify(frames)], {type: 'application/json'}));
const link = document.createElement('a');
link.href = url;
link.download = 'take.json';
link.click();
setTimeout(() => URL.revokeObjectURL(url), 1000);
```

在编辑器展开「约束后烘焙与 SDK 录制」，选择文件后会按首帧 ID 匹配参数、骨和惯性。已有手选轨道会保留，点「从文件选择轨道」可重新匹配。多个 ID 用逗号分隔。录制超过主轴时可勾选「自动添加覆盖层」和「覆盖层过长时延长主轴」，所有改动一次撤销。误差单位是每个参数自己的单位。选择完整权重覆盖层时，已录制的摆链输出直接用于该帧。禁用该层即可恢复原驱动。减键保证的是输入采样点误差，旋转到像素坐标后的误差取决于骨长。约束后世界矩阵的录制和回放见下方独立章节。

### 多段摆链

「多段摆链与发饰跟随」面板可使用刘海、长发、耳坠、丝带和披风预设。选择已有摆链再套用预设会保留相应段的参数名。新建时选择输入，指定每段的输出参数。保存时缺少的输出会一并创建，撤销也只需一次操作。切换输入及段数后点击「套用部位预设」加载初值，再调整各段并试放。解除摆链后参数与对象绑定保留。

一段可以在「增加一路输出」中同时写入转角、位移和反向跟随。移除某一段的全部输出时仍保留它的长度、惯性和力学计算。多路用 `outputs:[{output:"hair3",channel:"angle",gain:1},{output:"ribbon",channel:"x",gain:-0.4}]`，传递用 `outputs:[]`。旧的单路写法继续有效，整条链至少保留一项输出。每个目标参数只能有一个驱动来源。

二维摆链的 solver 为 planar。输入可叠加转角、根部 XY 位移、风和重力，按 (参数值 − 中心) × 倍数计算。风按质量换算加速度，正 X 向右、正 Y 向下。频率用 Hz，角度用度，长度和位移用源稿坐标。世界转角从朝下的静止方向量起，相对转角扣除父段和本段静止角。输出以目标参数默认值为中心，最后限制在该参数范围内。可将同一输出用于关键形、参数驱动和骨骼。示例「发梢和星坠」分别驱动右侧发束与左侧饰物。旧单轴弹簧仍使用原模型。

时间线按 120 Hz 推进，回跳会从整秒快照恢复，显示时刻的尾数不会写回下一步。「沿上一循环预热」使用上一轮末段动作，「首帧静置预热」使用固定首帧。实时调用 `actor.warmupPendulums(2)` 以当前输入静置两秒，`actor.resetPhysics()` 清除速度并回到当前驱动的静止方向。两个调用都不推进动作时钟或发送动作事件。实时输入缺帧时在相邻样本之间线性估计，因此急停、突变或循环边界附近的低频输入可能偏离逐帧采样。超过一秒的中断按新输入重建摆链。

## 在编辑器切换播放预览

在时间轴旁点「WebGL 预览」，等本地图集就绪后播放或拖动时间滑块、跨轨标尺和姿态滑杆。按住时只预览，松手后显示 SVG。主轴定位不会触发音效或事件，姿态滑杆沿用编辑器原来的提交和自动打键行为。深绿色按钮表示画布正在绘制，浅绿色表示已开启、当前仍显示 SVG。也可以在编辑器或预览页网址后加 `?render=webgl`。默认精确显示 SVG。预览开关仅对当前页面生效，保存工程、导出静帧和发布交互页都保持独立。暂停后会按当前时刻重新求值，继续使用原始路径、网格、选择和撤销。双向接缝间距在画布预览中用 SVG 画幅单位表示，回到编辑视图后使用屏幕像素。

图集只复用到当前工程版本。换稿、修改、草案退出或关闭预览时会取消过期编译并释放资源。不支持的合成、显卡断开或分配失败时，播放会退回 SVG 并提示原因，可再次点开尝试。浏览器可能用软件模拟 WebGL，实际设备以测量报告的适配器为准。关于上下文丢失处理可查 [Khronos 指南](https://wikis.khronos.org/webgl/HandlingContextLost) 和 [MDN 的 WebGL 性能建议](https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices)。

在「工程与画幅」点「测量当前画幅的回放性能」会测当前后端并下载 JSON。脚本接口 `await studio.setAcceleration(true)` 返回是否 ready 和构建时长，`studio.rendererState()` 提供 active、frames、time、stats 与错误说明。需要对照时可分别运行 `await studio.benchmark({renderer:'svg'})` 和 `await studio.benchmark({renderer:'webgl'})`。指定 WebGL 测量时如发生回退，会中止这次测量。报告的 evaluation 为同步求值和提交时间，frameInterval 为相邻浏览器帧时间戳差。`pauseMs` 为执行暂停的同步时长，`pauseTwoFramesMs` 是从暂停开始到随后两次浏览器帧回调的总时间。后者包含恢复原画的机会，无法测出显示器实际亮屏时间。

实际窗口连续播放可在 studio 目录运行以下命令。脚本采用静音浏览器，不打开外部设备。首轮定位预热和完整编辑器连续播放分别计时，每五秒留下姿态数据供停表后用 SVG 定位核对。报告不含原画和声音。

```sh
python benchmark_preview.py model.svgrig.json editor.json --size 1600 1000 --seconds 300
python benchmark_preview.py model.svgrig.json stage.json --size 900 827 --stage --seconds 300
```

## WebGL 2 共享画布

在 SDK 预览页选「WebGL 2 纹理合批」，用同一份图集绘制所有实例。预览页会在不支持相应 SVG 特性或 WebGL 2 时说明原因并切回 SVG。模块接口用下列方式创建和释放，调用者可在捕获到异常时使用 createInstance 的 host 参数。

```js
import {createBatch,gridCell} from './batch-stage.mjs';

const stage = await createBatch(model, {host});
const actors = Array.from({length:30}, (_,i) => stage.add({rect:gridCell(i,30)}));
actors.forEach((actor,i) => actor.update(i * model.animation.duration / actors.length));
const stats = stage.render();
function tick(seconds) {
  stage.update(seconds);
}
function shutdown() {
  stage.dispose();
}
```

host 需已挂载并有明确尺寸。rect 是相对画布的左、上、宽、高，actor.place 可更新位置。每个实例保留输入、动作层、事件、换装和命中查询。批量实例没有独立 SVG 元素。stage.render 只提交当前姿态，stage.update 先推进每个实例再绘制，二者均返回统计。纹理字节包含 RGBA8 和缩小层，不含驱动、合成缓冲、着色器、画布副本及浏览器开销。预热时依实际画布尺寸栅格化 SVG，scale 可以显式指定每个源单位的纹素数。大幅放大时请按新尺寸重新创建，源码画稿始终保留。硬件适配器和软件渲染需分别测量。

每个窗口沿用原 SVG 的 `preserveAspectRatio`。缺省按 `xMidYMid meet` 居中缩放，`none` 分别适配两轴，`slice` 按原稿指定的边对齐并裁到窗口。纹理倍率按两轴中放大较多的一轴估算。屏幕点、反向点击、挂件角度和 Phaser 纹理帧都使用相同的视口变换。[四十组画面及坐标核对](roadmap-evidence/view-fit-amd.json)。

图集中只缓存静态部件。眼白、瞳孔、高光、睫毛分在不同的绘图组时，眼部仍可在各自的父层中随动。当左右眼由分散绘片构成时，眼白、虹膜、高光与开口在 WebGL 2 纹理数组中跨实例共享。着色器读取原稿的上下眼睑与闭合位置。每帧只上传有变化的角色区间，每个角色每个绘片 32 字节。静止时不上传。眼睑的次像素边缘与浏览器的矢量裁剪可能有差异。用 `stats.sharedEyes` 判断是否启用了这条路径，`stats.eyeUploadBytes` 给出本帧控制表的上传字节，静态纹理的初次上传另计。

集中成组的眼睛、混合布局或分层超出设备容量的工程继续用原有小块纹理。此路径中，每个实例占一层，未改变的层无需重新上传。更新时通过[帧缓冲复制](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/copyTexSubImage3D)写入目标层。全批共用一张同尺寸的 RGBA8 中间纹理，统计值已计入这张纹理，移除最后一个实例再绘制时释放。同批使用此路径的角色数量受设备 `MAX_ARRAY_TEXTURE_LAYERS` 限制。[纹理数组接口](https://developer.mozilla.org/en-US/docs/Web/API/WebGL2RenderingContext/texImage3D)可用于核对运行环境。采用 path 材质的网格在此模式会沿同一组材料三角形采样贴图，观察报告记为 atlas-sampling。放大检查贝塞尔线稿时可切回 SVG。跨层滤镜、跨资源的 use 引用、依赖 SVG 的路径、局部遮挡、绘制岛和交叉层级会保留在 SVG 模式。父子曲面投影、额外视角、视角修形、骨组旋转、发束与独立旋转或弯曲惯性可以批绘，独立变形嵌入父网格时按父三角形细分子网格。Studio 的部件合成、原稿绘图层的 CSS 混合和多边形动态裁剪支持 WebGL 2。着色器所需的多边形边数超过当前显卡的片元参数上限时，将显示使用 SVG 的提示。带离屏合成的角色需要额外的绘制和缓冲区，统计中的纹理字节包含可复用的离屏颜色纹理。合成示例与限制见[材质颜色键](material.md)。

原稿中跨越多个运动部件的组可以设置 opacity，叠完子层再乘原稿和关键形的透明度。父组的 clipPath 和 mask 可随组平移、旋转、缩放、镜像。固定裁剪用 userSpaceOnUse，随部件边界变化用 objectBoundingBox。支持亮度、Alpha、渐变、镂空和空区域。`maskUnits="objectBoundingBox"` 配合 `maskContentUnits="userSpaceOnUse"` 时，边框跟随运动子层，亮度图案留在父层的绘制坐标。包围框按直接子层的轴向边界逐级合并，完全透明的图层仍参与计算，隐藏的图层不参与。图集会附加以 @mask/ 开头的独立遮罩块，可以从绑定姿态以外移入图形。只含一个普通直角矩形的局部裁剪可按四角点计算，不必为画外区域另建大图。圆角、样式和网格裁剪继续走原有纹理采样。旧版预制图集仍可读取，包含几何裁剪的新图集需要支持该标记的运行库。裁剪附件可引用局部 clipPath 或 mask，也可让整幅坐标的 clipPath 独立移动或跟随骨骼，支持反向、插槽开关和按绘序跨槽。放大近看时请留意采样产生的轮廓过渡。

单层非线性网格可以包住带独立运动的裁剪组。例如在嘴部网格中，让牙齿在局部的唇形裁剪里移动。图集将这张裁剪图与嘴部共用顶点和 UV 坐标系，按变形后的覆盖率处理整组透明度。每次绘制后恢复正常叠放。[W3C 透明合成](https://www.w3.org/TR/compositing-1/#porterduffcompositingoperators)和 [WebGL 混合系数](https://developer.mozilla.org/en-US/docs/Web/API/WebGLRenderingContext/blendFunc)列出了对应的运算。

替换原稿同名裁剪属性、裁剪资源自身有关键形、动态包围框和网格共同改变裁剪，或裁剪组跨过多层网格时仍需要 SVG。反向附件和跟骨附件不能与独立移动的相对蒙版窗口混用。

连续且不相交的角色窗口，若合成顺序相同，共享同一轮部件绘制。每个角色仍有独立的透明度、变形、多边形和反向裁剪。单组至多 32 个，显卡参数空间较小时自动缩小。窗口相交、穿戴改变组层级或部件绘序不同会分组，保持原始前后关系。用 `stage.stats.drawCalls` 核对当前画面的绘制次数。场景角色移动时用 `actor.place` 给出贴合实际显示范围的矩形，不可见的角色可释放。

`stage.stats` 的 `bufferBytes` 为当前分配的顶点和索引容量。`uploadBytes` 为此帧提交的几何字节，包含索引。`vertexUploadBytes` 只统计顶点，`fullVertexBytes` 是可见顶点全部属性都重传时的参考量。它们不含纹理、驱动开销和合成缓冲。每个角色的图层有固定区间，位置与透明度随帧更新，UV、视口、颜色及索引按变化范围提交。大量隐藏层会在区间里留下空位，此时实传可能超过可见顶点参考量。总容量能用 16 位索引时自动选用，否则使用 32 位。

### 动态轮廓的颜色和描边

共享画布能逐人重画实色和部分线性渐变的路径，包括镜像、不同相位和父级固定裁剪。随形渐变使用当前曲线的真实局部包围盒。某个子路径变形时，同一条复合路径的其他部分也可能变色，因此整条重画。固定材质用 `gradientUnits="userSpaceOnUse"`，明确给出终点，坐标写数字或 px。随形材质用 `objectBoundingBox`，坐标写比例或百分比。

目前动态路径上的渐变要直接指向本地的 `linearGradient`，用 sRGB、pad 和直接色标。渐变引用链、独立渐变变换、重复或反射、径向渐变、图案和特殊笔触由 SVG 播放。这里的限制只针对动态轮廓。播放页启动时的临时隐藏不影响离屏测量，原画自行隐藏的路径仍按原画处理。[三份工程的画面实测](roadmap-evidence/README.md#线性渐变轮廓和隐藏加载)

### 多角色并行求值

在 SDK 的「渲染」菜单选择「WebGL 2 并行求值」。同一画布上的角色按加入顺序分配给工作线程。每个角色保留自己的动作、输入、物理和时钟。所有线程都交回同一帧后，主线程才更新画面，再按角色加入顺序派发事件。少量角色可以直接使用同步合批，省去线程启动、模型副本和跨线程通信的开销。

```js
import {gridCell} from './batch-stage.mjs';
import {createParallelBatch} from './batch-parallel.mjs';

const crowd = await createParallelBatch(model, {host});
const cast = Array.from({length:30}, (_,i) => crowd.add({rect:gridCell(i,30)}));
cast.forEach((actor,i) => actor.seek(i * model.animation.duration / cast.length));
await crowd.update(0);
let previous, stopped = false;
async function frame(now) {
  if (stopped) return;
  const dt = (now - (previous ?? now)) / 1000;
  previous = now;
  try {
    await crowd.update(dt);
    requestAnimationFrame(frame);
  } catch (error) {
    if (!stopped) console.error(error);
  }
}
requestAnimationFrame(frame);
function leaveScene() {
  stopped = true;
  crowd.dispose();
}
```

- `workers` 默认最多 4，手动设置可取 1 到浏览器报告的逻辑处理器数。并行接口沿用 `atlas`、`sampling`、`pixelRatio`、`scale` 和 `signal`。离线页直接双击打开。接入自有网页时保留 SDK 目录下的全部模块，用同源 HTTP 服务加载。
- `actor.input`、`release`、`play`、`queue`、`clear`、`setMix`、`seek`、`setLoop`、`wear`、`resetPhysics` 和 `warmupPendulums` 都排入下一帧。单角色的 `actor.update(seconds)` 也会排队额外推进该角色。通常只调用 `await crowd.update(seconds)`，静止提交用 `await crowd.update(0)`。上一帧完成前重复调用会被拒绝。
- 第一次提交后，`actor.observe()` 可读最近一帧的参数、骨骼、活动骨、槽位、绘序、挂点、翻面索引、材质和视线。屏幕挂点、坐标转换、碰撞和剪裁查询与同步接口一致。需要完整求解报告、录制或试摆时使用同步实例。
- `actor.dispose()` 在舞台移除角色，下一次提交时释放线程内对应实例。`crowd.dispose()` 立即终止整组线程并释放画布。若任一线程求值失败，批次会关闭，调用端可据异常修正数据并重新创建。
- 工作线程用[可转移对象](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Transferable_objects)往返双精度缓冲区。每个工作线程交替使用两帧的传输空间，主线程保留当前完整帧。下一帧还在求值时，即使显卡上下文重建也能直接重画。普通网格就地读取双精度点，嵌套裁剪保留随机访问点对。重复笔触直接按原画顺序写进最终位置缓冲。预览页只有首次测量 SVG 时读取原稿图层关系和眼白边界。模块依赖全部来自 SDK，页面加载不需要官方动画 SDK。

在 `studio` 目录执行下列命令。第一条把同时刻的整幅画布、动作参数、骨骼、事件和挂点与同步运行库对照。第二条测量同一台机器上 30 个独立时钟的五分钟帧间隔。将 `--fixture eyes` 换成 `--project "工程.svgrig.json"` 可测自有工程，去掉 `--workers 4` 即可测同步路径。

```powershell
python -X utf8 test_batch_parallel.py "parallel-check.json"
python -X utf8 benchmark_batch.py "parallel-bench.json" --fixture eyes --seconds 300 --counts 30 --workers 4
```

排查耗时时给上面的命令加 `--profile`，或创建画布时传 `profile:true`。普通播放默认不计分段时间。每次更新的 `stats.timings` 和基准报告的 `phases` 均以毫秒为单位。比较正式预算时关闭分段诊断。

| 字段 | 测量范围 |
| --- | --- |
| `advanceMs` | 同步推进全部角色 |
| `barrierMs` | 并行模式主线程从派发到收齐所有结果，含排队和传输 |
| `workerMaxMs` | 本帧最慢工作线程在本地求值和写帧的时间，包含在等待内，两者不能相加 |
| `applyMs` | 主线程应用工作线程返回的数据 |
| `layoutMs` | 尺寸与嵌套网格裁剪 |
| `geometryMs` | 按当前绘序准备顶点、材质与绘制批次 |
| `submitMs` | 上传数据和提交 WebGL 绘制。GPU 仍可能异步执行 |

分段统计不能代替实际前台帧间隔。每个百分位单独从对应序列计算，不能相加得到整帧百分位。

## 在源码中重建

仅用源码可以从 [离线创作台](离线创作台.md) 直接生成 18 个工程与独立播放页。需要游戏试场时，将 Phaser 3.90.0 发布包的 dist/phaser.min.js 和对应 MIT 许可放到资源目录，文件名分别为 phaser.min.js、phaser-license.md。可选的 game.atlas.zip 须由同一份金羽试场工程生成。构建时会核对包内模型。可选 voice.wav 为 4 秒的 PCM WAV，四个音分别从每秒开头约 0.2 秒处发出。缺少音频时按钮禁用，口形轨仍可编辑。构建脚本仅从指定目录读取，未添加运行时安装依赖。

```powershell
node studio/build-showcase.mjs "新体验目录" "资源目录"
python -X utf8 studio/verify_showcase.py "新体验目录" "检查图目录"
```

工程内另有 `studio/对照清单.md` 记录功能边界，`studio/interop.md` 说明数据交换。SVG Live2D 与 Phaser 的许可分别随源码和体验包提供。

## 录成约束后的可编辑姿态

编辑器的“表情与录音口型 → 约束后烘焙与 SDK 录制”可以直接采样主轴。可选参数、骨和独立惯性 ID，指定起止时间与帧率。选择“自动添加覆盖层”会把片段放回主轴，再用“切回原驱动”切换。世界矩阵记录绝对位置，局部姿态沿用父骨。局部模式建议选完整父链。六个分量都能在“骨、附件与绘序属性帧”修改。对世界矩阵先分解再插值，以保持中间姿态可逆。刚性、镜像和局部剪切的符号必须相容。

在“骨骼约束”中可选独立三次导向。参见 [独立路径与分骨修形](modeling.md)。跨槽裁剪默认使用原槽顺序。为裁剪附件选择“随绘序重新确定裁剪范围”可令起点和终点跟随每一帧的局部绘序。勾选“裁剪到最前槽”会从起点连续覆盖到当前最前面。结束槽被调到起点之前时也会一直裁到最前面。SDK 的 `attachment(id).targets` 返回当前影响的 SVG ID。调用 `clipTest(id,point,{screen:false,target:'blade'})` 可检测某图层，范围之外的图层直接通过。未启用或没有多边形几何时返回 null。

翻转卡片、旋转硬币等正反面表演使用“翻面投影”。在骨、附件与绘序属性帧中选骨，给 `scaleX` 写入 1、0、−1 可从正面经过侧面转到背面。两轴倍率相乘，`shearX` 和 `shearY` 分别按 SVG 正向旋转两根基轴，单位为度。普通子骨继承完整显示变换，特殊继承模式只跟随投影后的关节位置。相同投影下的织物按投影前方向检查防翻，恰好侧身时拓扑面板单列压平的面数。不同翻面骨交叉加权的面仍需检查真实折叠。

`report.modeling.bones` 表示可见姿态。存在投影帧时，`solvedBones` 为投影前的约束后世界矩阵，`properties.projection` 为投影倍率与偏角。SDK 录制和主轴烘焙会分别保留两部分。录制局部子链时，需要将影响它的翻面祖先一同选中。

```js
instance.record(true, {bones:true, springs:true})
instance.update(0)
for (let i=0; i<300; i++) instance.update(1/30)
const frames=instance.record(false)
const take = {op:'motion-bake', id:'take', frames, channels:['cloth3'],
  bones:['cloth1','cloth2','cloth3'], space:'world', tolerance:0.04, boneTolerance:0.04}
```

将 take 发给编辑器命令接口，或只将 frames 另存 JSON 在面板导入。没有录制文件时，命令省去 frames，填写 from、to 和 fps 可直接采样当前工程。引用原 SVG 路径的约束可在无界面环境按主轴取样。路径需满足刚性绑定和原画变换可以量测的条件。springs 是独立 SVG 惯性的 ID 列表。命令只新增片段，放入覆盖层后生效。对某骨完整覆盖时最终姿态接管该骨，全部活动骨覆盖时跳过原骨约束。较低的混合权重允许原运动参与。关闭覆盖层可返回原始设置。

减键会检查每个记录时刻的骨根、正 X 骨端与等长 Y 轴参考点。局部值同步减键，按层级重建后比较。面板默认勾选「加密检查帧间运动，保留瞬移和阶跃」。例如 30 fps 下从第 240 帧到第 241 帧之间的 8.01 秒瞬移，需在实际发生的位置换姿。命令采样可加 `protectChanges:true`。未指定选项的脚本沿用原采样间隔。

加密时仍取每个输出帧，另取每秒 480 个检查点、主轴与片段的有效关键时刻，以及正反阶跃、复位和离散约束混合切换点两侧的保持键。按四分之三容差减键，余量用于帧间插值。额外检查增加计算和键数，程序不会证明所有连续时刻都在容差内。导入 SDK 文件仅使用现有样本，不能恢复录制间隙内未知的跳变。见[十秒按帧验证](test_studio_final_pose.mjs)与[加密回放对照](roadmap-evidence/bone-bake-subframes.json)。

### 重复的动态引用

在根级 `defs` 定义一个笔触，给笔触组绑定旋转、位移或透明度后，画面可以直接用 `use` 重复引用它。也可以在 `defs` 让一组 `use` 引用同一个笔触，再将这组图形引用到前景和背景。图集仅采样一次笔触，实例保留各自的坐标和绘制顺序。原始图形只有一个无描边填充时，实例还能单独设置 `fill-opacity`。可用 `test_reference_scene.mjs` 的 `trailScene()` 检查旋转、镜像、遮挡和渐隐。

复杂的样式继承、重复图形自身的网格形变、跨资源的引用和混合不同笔触的引用组暂留在 SVG 路径。

## 多档纹理图集

编辑器「导出」选「Studio 多档图集（ZIP）」。输入源坐标每单位对应的像素数，例如 `0.5, 1, 2`。纹理页上限包含边距，单件放不下时按提示增大页边长或降低倍率。命令行也可构建同一份文件。

```powershell
python -X utf8 export_media.py model.svgrig.json model.atlas.zip --format studio-atlas --scales 1 2 --atlas-size 2048 --pma
```

在同一工程的 SDK 演示页点「加载图集」，直接选择导出的 ZIP。「卸载图集」恢复现场生成。解压后打开 `uv-preview.html`，可显示区域与 UV 三角形。包中 `source.svg` 保留原稿节点和资源 URI，`model.json` 保留运行所需的资源字节和绑定。需要继续编辑时请保留原工程及历史。

```js
import {openAtlas} from './atlas-reader.mjs'
import {loadModel} from './web-runtime.mjs'
import {createBatch} from './batch-stage.mjs'

const atlas = await openAtlas(file)
const model = loadModel(await (await atlas.read('model.json')).text())
const stage = await createBatch(model, {host, atlas, scale: 1.5, sampling: 'mipmap'})
const actor = stage.add()
const stats = stage.render()
// 在游戏循环中调用 stage.update(dt)，退出场景调用 stage.dispose()
```

也可将包解开，向 `openAtlas` 传入按相对文件名返回 Blob 的异步函数。只加载选中的档位。先剔除超出设备或 atlasSize 上限的档位，再取倍率不小于目标的最小档，目标过大时使用剩余的最大档。画稿、绑定、图像资源或绘制顺序变化请重建。ZIP 读取仅支持 Studio 生成的存储模式，校验 CRC、源标识、所选 PNG 的尺寸与 SHA-256。请使用自己信任的工程和图集。

- `mipmap` 在相邻缩小层之间插值，最多三级，静态图块按投影倍率启用八点采样。将旋转后的四个位置与镜像位置配对，两种倾斜方向的边线共用同一组采样距离。各点共用缩小层级。保持中心导数、覆盖区纹理坐标、最远取样半径和透明边宽。每页只检查最大的一块非网格绘片，去除透明留白和一像素轮廓后，要求整个内部颜色逐字节相同且完全不透明。通过检查的区域还要扣除最远采样范围，余下部分可直接取该颜色。边界、任一级色差或半透明细节均保留完整采样。适合多实例、远景和镜头变焦。`linear` 双线性和 `nearest` 最近邻省去缩小纹理，后者适合像素画。
- 直通透明度 PNG 在每个矩形内独立向透明像素扩色两圈。`--pma` 将 RGB 预乘一次后直接编码。运行库读取清单并统一按预乘色渲染。普通看图工具可能把预乘色再乘一遍，检查边缘请在 SDK 中查看。
- `stats.prebuilt`、`textureScale`、`atlasPages`、`drawCalls`、`textureBytes` 和 `bufferBytes` 分别表示是否复用、实际倍率、静态页数、绘制次数、已分配纹理和顶点索引缓冲的估算字节。眼部按绘片与控制表或按实例更新，合成缓冲按视口复用。浏览器、驱动和帧缓冲另有开销。
- 预制包沿用合批模式的适用范围。受支持的 SVG 路径约束也可合批。无法确定原稿几何的路径和未支持的动态引用仍用 SVG。示例页会解释回退原因。

## Phaser 3.90 场景插件

```powershell
node cli.mjs sdk hero.svgrig.json game-sdk --phaser
python -X utf8 export_media.py hero.svgrig.json hero.atlas.zip --format studio-atlas --scales 1 2 --atlas-size 2048 --pma
```

将 SDK 目录及图集放进游戏，按游戏的正常流程提供 Phaser 3。下面的帧尺寸、挂点、动作名和遮罩对应金羽巡卫。

```js
import {studioPlugin} from './game-sdk/phaser-plugin.mjs'

const scene = {
  preload() { this.load.binary('hero', 'hero.atlas.zip') },
  async create() {
    const pool = await this.studio.open('hero', {capacity:3, width:660, height:550})
    const {object,actor} = pool.add({x:510,y:265,onEvent:e=>{
      if (e.name==='hit') console.log('hit', e.payload)
    }})
    object.setDepth(2).setInteractive()
    object.on('pointerdown', () => actor.play(1,'slash',{mask:['arm','torso','trail']}))
    this.events.on('postupdate', () => {
      const tip = actor.attachment('blade',{screen:true})
      if (tip) this.tip = tip.point
    })
  }
}
new Phaser.Game({
  type:Phaser.AUTO, width:960, height:540, scene,
  plugins:{scene:[{key:'Studio',plugin:studioPlugin(Phaser),mapping:'studio'}]}
})
```

- `open` 可接收 Phaser 的 binary 缓存键、原生图集 Blob，或 `{model,atlas}`。model 由 loadModel 生成，省略 atlas 时现场栅格化。无法合批时会抛出具体原因，宿主可调用 addActor 切到 SVG。单机例子内嵌 ZIP 并使用 binary 加载器，不需要 HTTP 服务。
- 每个池有一张共享的动态纹理，每个实例独占一帧。场景中的 Image 可以排在其他物体前后、镜像和旋转。位置、宽高、相机和事件回调可在 `pool.add` 分别指定。坐标换算默认使用主相机，支持容器、场景滚动、变焦和 CSS 缩放。查询发生在相机更新之前时，结果使用上一帧的相机矩阵。
- 默认用场景时钟更新。停用某个 Image 会冻结该角色的时间，销毁它会回收槽位。若 `autoUpdate:false`，需自行调用 `pool.update(秒数)`。场景结束释放全部实例、动态纹理与事件。提前清理请用 `pool.dispose()`。由游戏加载器管理的原始 ZIP 仍由游戏决定何时从缓存移除。
- 角色池内部使用 WebGL 2，再作为一张纹理交给 Phaser 的 WebGL 或 Canvas 渲染器。帧尺寸和容量共同决定动态纹理大小。多级采样、预合成和解码的设置沿用 createBatch。这里的统计只包含角色池，Phaser 另有纹理传输、绘制和内存开销。实际项目请按需要设置容量。
- 试场用 `?engine=canvas` 测试 Phaser Canvas 前端，`?renderer=svg` 测试原始矢量入口。参见 [插件](phaser-plugin.mjs) 与 [Phaser 纹理更新](https://github.com/phaserjs/phaser/blob/v3.90.0/src/textures/TextureSource.js)。

## 多层网格

`example-banner.mjs` 的旗面、鱼身和鱼鳍分别使用三个独立变形网格。拖动 `wind`、`cast`、`flick` 可分别调整形变。鱼背的高光还能独立平移、淡入和淡出。可直接在编辑器勾选 WebGL 预览，或在播放页加 `?render=webgl`。

WebGL 依次处理从内到外的父网格。仿射段保留矩阵。非线性段在父网格的原始材料坐标里按三角形切分，每条新增边同时插值纹理坐标。每层用静止包围盒树缩小候选范围，按父面和子面的原绘制顺序写入缓冲区。图集与树可供所有实例共用，各实例独立保存动画和裁切结果。参考 [Sutherland 与 Hodgman 的多边形裁剪方法](https://doi.org/10.1145/360767.360802)与 [Direct3D 三角形共享边规则](https://learn.microsoft.com/en-us/windows/win32/direct3d11/d3d10-graphics-programming-guide-rasterizer-stage-rules)。

几何裁切不负责重建浏览器滤镜。内嵌的逐帧眼睑路径、随多层非线性网格变形的跨组蒙版、动态穿插和跨层滤镜仍会指明需要 SVG 的原因。多层网格折到自身重叠时，建议用运动检查定位折面。处在同一像素的不同部件可能因合成次序有差异。

## 角色的局部交叉绘序

同一父组的发束和手臂可只在一处换序。先在编辑器建立“局部交叉绘序”，选定两端、父组坐标下的矩形或 `clipPath`，再给出参数生效范围。同步和并行合批读取同一套 `rig.crossings`。在范围内仅交换区间两端，各端内部的层次及中间各层次序不变。退出范围即恢复。

若同一对绘片的两个区间不能同时触发，矩形可直接用四个角裁剪。允许重叠的区域按覆盖并集合成。曲线沿静止轮廓在材料坐标采样，使用原始向量定义，屏幕像素校准缓存只用于 SVG。合成顺序参照 [W3C 隔离组与叠放](https://www.w3.org/TR/compositing-1/#isolatedgroups)及 [CSS Masking](https://www.w3.org/TR/css-masking-1/)。若交换区间发生嵌套、依赖外部背景的混合，或轮廓跨越多层变形，请保留 SVG 播放器。部件的空间渐变遮挡 `rig.occlusion` 使用另一套控制逻辑。

## 半透明前景的局部遮挡

衣袖或发束需要逐渐遮住另一片表面时，使用 `rig.occlusion`。每条规则的 `region` 在 `regionSurface` 表面坐标中定义。矩形跟随表面投影移动，内部发束的局部摆动只移动画稿。程序逐帧读取参数权重，用 `foreground` 当前的实际透明度裁去被遮挡部分，再按原层次绘制。前景原本半透明时，完全触发也会保留背景透色。

合成使用 [Porter–Duff destination-out](https://www.w3.org/TR/compositing-1/#porterduffcompositingoperators_dstout)。同一表面支持多个区域。遇到遮挡表面嵌套、与交换区交错、前景含动态眼睛等组合时，使用 SVG 播放器。可执行 `python test_batch_crossings.py 输出目录 --mattes` 检查投影、透明度和并行绘制，附加 `--software` 复查软件渲染。

## 角色窗口与多页遮罩

同一批角色可在自己的窗口内切换遮罩、反向和变换。只要图层结构、混合方式、Alpha 算法和当前遮罩纹理页一致，窗口不相交的角色可共享一次合成。画布按像素中心确定相交范围。即使另一页只挡住了很小一块，跨过它会改变画面的角色仍保持原绘制顺序。跨图集页时，同一轮可提交各角色下一段连续使用同页的绘片，不能越过角色自己的前一层。离屏合成批次过大时按设备可用的着色器常量数拆分。

绘制调用还取决于角色所在页和层数。以回归里的十种遮罩切换为例，30 个互不遮挡的实例在同一页需要 6 次调用，拆到三页时需要 18 次。叠放窗口和切换材质可能增加调用。要在目标设备上结合帧间隔与更新耗时判断性能。
