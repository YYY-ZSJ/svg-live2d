# 用短指令制作和返修 SVG 角色

在仓库根目录运行 `node studio/cli.mjs ai`。查询、编辑、保存和重开以本机 Studio 工程为准，使用内置 SVG 与骨骼运行时。普通命令需要 Node.js。导入 SVG 时复用 Python 导入器，对照图另需 Python、Pillow、Playwright 和 Chrome。外部格式与语音、摄像头均为选配。

先看图，自己判断材料、支点和前后关系。用 `see` 取画面，`find` 查局部，一条 `do` 可以把多种修改放在同一次试算。看极值、重叠及回程，回到具体层、键或接缝返修。保存后再重开核对。候选遗漏时直接按画稿操作。实际制作记录见[单路径人像](examples/artist-portrait/README.md)、[分层机器人](examples/artist-robot/README.md)、[单组舞者](examples/artist-dance/README.md)、[讲解者抬手](examples/artist-wave/README.md)和[枝头侧听](examples/artist-parrot/README.md)。[五件作品的离线练习](art-desk/README.md)可重放首稿与局部返修。

## 按画面问题找入口

| 看到了什么 | 先查 | 保存前复核 |
| --- | --- | --- |
| 翅膀、胸口和头连在同一条路径里 | `ai help --find "拆片+按段号截取+查内孔"` | [拆片和补线](examples/ai-drawing.md)后先对比静止画面，再看转动时的夹缝与遮挡 |
| 补画后找不到刚建的绘片，或子骨横了过来 | `ai help --find "同批装骨+骨骼关键帧"` | [先创建再装骨](examples/ai-drawing.md#补画后同批绑定)，从原位偏转用 `dAngle` |
| 查某一帧前后有哪些原键 | `ai help find frame` | [邻近键与插值名](examples/ai-sample.md#先找离目标最近的原键)，用 `at` 查完整控制柄 |
| 检查眼神、转头、拖尾和循环接点 | `ai help find groups` | [分段只查需要的量](examples/ai-sample.md)，再看对应的关键姿态 |
| 想眨一只眼，或闭眼时上缘消失 | `ai help --find "单眼眨眼+生成眼线+闭眼断线"` | 有原睫线时用 [`upper` 和接替检查](examples/portrait-turn/eyelashes.md)。无上睫时才用 `lash` |
| 改了数值却看不出效果，或邻帧也变了 | `ai help --find "没动+窗外误改+保护前后"` | [在小狐上复现两次拒写](examples/ai-local-repair.md)，以目标帧率逐帧比对 |
| 披风局部甩过头，换稿后领口松开 | `ai help dynamics`、`ai help transfer` | 先测[实际绘片上的点](examples/ai-dynamics-marks.md)，再看[重连后的接缝](examples/ai-transfer-align.md) |
| 需要撤回一批改动，再检查保存结果 | `ai help --find "撤销+重做+重开"` | 在副本执行历史操作，重新查 `revision`，核对审片和播放器 |

## 从现有工程改一次表演

同时找几种操作，用 `node studio/cli.mjs ai help --find "闭眼断线+轮廓补间+成组新建"`。加 `--keys` 只列入口。组内空格表示同时包含这些词，最多合查八组。先取局部示例，缺项会单列，结果太长时按每组的 next 续查。

只知道部分字段时用 `node studio/cli.mjs ai help --brief head gaze eyes + binding.set + audit lid`。同一主题可多次出现，`samples` 只回各字段的短例，`missing` 列出没找到的字段和候选。像 `head eyes` 这样的不精确说法不会影响其他字段。严格检查已有命令时省略 `--brief`，重复主题或不存在的字段会直接报错。

闭眼过程中睫线突然变细时，按导出帧号做[睫线接力检查](examples/portrait-turn/eyelashes.md)。例如 `--audit '{"frames":[398,412],"fps":60}'` 从第 398 帧查到 412 帧。给检查加 `watch.lid` 可定位原睫翻转和接替空挡。用 `paint[].morph` 从成对的 SVG 轮廓打键，`forms[].targets` 给一批绘片新建显隐键。跨层共用画布位移的本地脚本查 `ai help svg fields`。

在 PowerShell 中运行。第一行读角色摘要。第二行找到受影响的参数。第三行让角色在 0.5 秒时向右转头并闭眼，保留主轴的其他运动。另存前检查最终转头角度和眼睛闭合值。输出包含一份可撤销的工程、一张前后对照图和一个独立编辑页。文件名需要尚未使用。

```powershell
node studio/cli.mjs ai studio/examples/crystal.svgrig.json
node studio/cli.mjs ai studio/examples/crystal.svgrig.json find yaw
'{"cues":[{"id":"look","at":0.5,"face":{"yaw":0.5,"blink":1}}],"expect":[{"at":0.5,"values":{"yaw":9,"blink":1}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --out turn.json --sheet turn.png --html turn.html
```

把峰值提前至 0.4 秒，只改转头量。检查表情通道仍闭合。加 `--apply` 才会原位保存，写入前备份旧文件。已生成的独立网页保留创建时的快照。

```powershell
'{"cues":[{"edit":"look","at":0.4,"face":{"yaw":0.25}}]}' | node studio/cli.mjs ai turn.json do - --apply --brief
'{"times":[0.4],"params":["yaw","blink"]}' | node studio/cli.mjs ai turn.json sample -
node studio/cli.mjs undo turn.json
node studio/cli.mjs redo turn.json
```

### 复用角色，另开一段表演

需要全新主轴时，在同一条请求中给出 `timeline` 和新动作。日常局部修正可省略 `timeline`。先试算，检查 `timeline.cleared` 中将移出的行数、键数和混合层数，再用 `--out` 另存。用原工程已有的参数和不冲突的片段名。

```powershell
'{"timeline":{"reset":true,"duration":8,"loop":true},"keys":{"params":{"yaw":[[0,0],[2,8],[8,0]]}},"expect":[{"at":2,"values":{"yaw":8}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --brief
```

`reset:true` 在创作前移除主轴参数、属性、材质、事件和混合层。它保留画稿、静态姿势、骨架、参数驱动、可复用动作片段和资源。保留的滑块和物理仍会影响动作。新主轴与新键可一次撤销。只给 `duration` 或 `loop` 调整时长或循环，超出新片长的旧键会阻止写入。时间以秒计。用 `ai help timeline` 查看字段。

## 换原稿时先看冲突，再看动起来的外缘

保留原画、原画幅和绑定，在副本上用 `{"reimport":{"from":"新稿.svg"}}` 试算。看 `issues`、`newIds`、`generated`，按返回的 `next` 补查。改名、合回相邻层和保留旧件的写法见 [拾星手臂换袖](examples/ai-arm.md#拾星手臂换袖)。一个请求中先换稿，再补色、修网格和改动作。CLI 的原稿路径相对配方文件。

冲突解决后，`reimport.coverage` 只在有越界或无法测量的部件时出现。核实新稿确实要伸出原范围，再加 `"mesh":{"id":"sleeve","extend":true}` 试算。至少对照伸直、屈肘和回程，外接矩形不能保证滤镜、笔触和遮罩无裁切。同意改稿后才用 `--out` 另存，可合用 `--audit`、`--sheet` 和 `--commands`。

只有父组或分组变换改写了坐标、网格仍要贴住旧画面时，才把原蒙皮组 ID 列入 `reimport.keepSpace`。如确实移动材料，先核实再用 `accept`。有裁剪、滤镜、蒙版或复用的组要单独处理。

重排网格时，`maxError` 量的是回采误差。用 `ai help mesh drift` 看动作限差，在 `mesh` 中给出 `from`、`to` 或 `fps` 测同一材料点的画布偏移。再加 `maxDrift` 设限，超过限值或缺投影时整批拦截。抽查通过后仍需看接缝、笔触和姿态间的过渡。

想回收加密产生的细分点，先试 `{"mesh":{"id":"upper","simplify":true,"maxDrift":0.1,"fps":60}}`。避开锁点和胶合，按原面的绘序恢复。若收到 `keep` 建议，保留对应旧顶点附近的细分再试。[上袖减点实录](examples/mesh-simplify/README.md)包含备用片段修形和极限弯曲两个拒写例子。限差只覆盖所选主轴的采样时刻，换动作或改速后再测。

## 直接从分层原稿开始

先试 `ai 原稿.svg find --sheet 分件.png --brief`。从[整张画与局部件的同页对照](examples/ai-part-sheet.md)选 ID。层多时用 `find` 的 `{"pages":4}` 连看多页，或写 `{"parts":"layer1","limit":13,"pages":3}`。有 `next` 时继续。散件可在同一请求中用 `identify` 命名，再用 `groups` [编组并装骨](examples/ai-groups.md)。换装和动作同时核对时，见[按时刻试穿](examples/ai-wear.md)。

多件可一次用 `{"ids":["body","wing"],"contours":true}` 查分组轮廓与可切段号。同一条路径上有多处实绘时，先按[拆片练习](examples/ai-drawing.md)查子路径号或要切下的段号。试算时 `separate` 在编组和装骨前执行，可以同批引用新件。带孔、渐变或半透明边缘的原稿要先对照。已有眼窗和虹膜却没有上睫，可显式用 `head.eyes.L.lash` 建一笔等宽的可编辑眼线。让整个眼组跟随头部运动。看[陌生立绘实作](examples/artist-catch28/README.md)里的切口和单眼表情。

下例把眼睛、嘴部、转头和眨眼表演一起写进新工程。SVG 源稿始终只读。只有源稿确实包含可独立控制的部位时才自动装配，扁平稿和歧义层先查 `face-plan` 候选。

```powershell
'{"head":{"turn":true,"eyes":true,"gaze":true,"mouth":"mouth","roll":"portrait"},"cues":[{"at":0.7,"face":{"blink":1,"yaw":0.4,"mouth":0.6}}]}' | node studio/cli.mjs ai studio/examples/face-plan.svg do - --out cat.json --sheet cat.png --html cat.html --brief
```

查询画面局部时，`region` 使用原画静止画幅，依次填左、上、宽、高。默认按几何包围框相交判断，`inside:true` 限定整体落在框内。它不考虑最终遮挡和蒙版裁切。无名称的子图只能返回可编辑的上级组，`unnamedChildren` 会提醒修改整组的影响。颜色字段取自源稿自身的声明，继承、样式表、混合或动态材质会改变最终像素。遇到几何无法确定的样式会报告 `unresolved`。

```powershell
'{"region":[15,32,50,10],"q":"sleeve","detail":true}' | node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find -
```

## 先定位异常，再看同一处

跑步时把[鞋尖边界与站脚滑动](examples/ai-support.md)分开检查。用 `ai help --find 鞋尖穿地` 看同一份审片中如何传画面边界、落地帧号与检查帧率。用 `issues '{"kind":"contacts"}'` 查真实取点次数和峰值。

要把道具留在随人物移动的绘片上，用 `ai help --find 跟随绘片`。先测实际位置，再让 `do` 生成可编辑的约束目标。重开后提高取样率看[纸蝶和耳扣](examples/ai-contact-drawing.md)是否仍贴合。

接触正常但前景挡住表情时，用 `ai help --find 遮眼` 在 `--audit` 里加 `watch`。按 `kind:"watch"` 查单片损失峰值，`--sheet` 只看局部，[四帧返修练习](examples/ai-visible.md)展示了如何区分杖头遮眼和自主眨眼。

```powershell
node studio/cli.mjs ai turn.json see --audit --sheet poses.png --report check.json --brief
'{"times":[0.3,0.4,0.5]}' | node studio/cli.mjs ai turn.json see - --compare studio/examples/crystal.svgrig.json --sheet edit.png
```

`see --audit` 默认按主轴每秒 30 次抽样，补检查关键时刻及切换附近，返回网格翻面、奇异变换、IK 与指定接触点等异常的分组数、首发和峰值。`--audit` 会用本机离线 Chrome 计算真实 SVG 坐标和材料映射。省略 `--sheet` 只省去校样拼图。启用 `watch` 或 `change` 时仍会渲染做像素检查，`--report` 把明细写到本机。只改键和试算可省略 `--audit`，交付前再对成稿审片。无指定时刻时会优先把异常和相邻时刻放进校样。带 `--compare` 时几何检查针对当前版本，旧版参与上排对照和显式的 `change` 检查。长片用 `--audit '{"from":1,"to":2,"fps":60}'` 限定片段，接触点写法见 `ai help audit`。用 `--report` 把逐时刻明细留在本机。

`--audit` 中的 `{"frames":[0,60],"fps":60,"change":{"only":[20,40],"minPeak":1000}}` 表示比较主轴 0–60 帧。第 20 到 40 帧内至少有一帧达到 1,000 个变化像素，其余帧要求没有超阈值变化。`do` 会对比修改前后，`see` 另加 `--compare 旧工程`。取景、像素大小和阈值见[局部画面检查](examples/ai-local-repair.md)。`do` 未通过时只按需保存证据，`see` 读取 `audit.passed`。按 `{"kind":"change","at":"peak","params":["blink"]}` 查局部框，用 `{"code":"change-spill","at":"peak"}` 专看窗外的峰值。

用原画上的点审片时，在 `target` 一端写 `space:"svg"`。比如 `{"contacts":[{"id":"perch","a":{"target":"g8078","space":"svg"},"b":{"world":true},"points":[[57.8,97.6],[64.7,139.3]]}]}` 检验脚爪是否离开原位。可直接接 `find` 返回的原画点。单点用 `{"target":"g8078","space":"svg","point":[57.8,97.6]}`。每一端各自选择空间。Studio 按静止原稿换算一次，之后跟着材质和各层网格走。`target` 缺省沿用元素的局部点，`bone` 只收骨局部点，`world` 始终固定。独立 SVG 视口、无法判定的 CSS 变换或退化坐标系要回到明确的局部点。[鹦鹉的 32 处实测](roadmap-evidence/contact-svg.json)里，原画写法与手算四列命中了同样的 28 次超差。

多点检验可共用端点定义。例如袖布和饰带原稿对齐时，用 `{"contacts":[{"id":"edge","a":{"target":"cloth"},"b":{"target":"ribbon"},"points":[[184,119],[188,119]]}]}`。两端坐标不同就用四列 `[ax,ay,bx,by]`，同组保持同一列数。固定画面端写 `{"world":true}`。出错会指回 `edge0`、`edge1`，不会只给一个平均距离。[16 个实际接触点](examples/find-unmatte/ribbon-audit-short.md)的短写与完整写法逐点相同。

`see` 是读取操作，成功生成诊断后用 `audit.passed` 判断工程表现。要在保存前拦住问题，给 `do` 加 `--audit`。诊断不通过时返回 `ok:false` 和退出码 2，只保留明确要求的校样和报告。修正前后用相同画幅、时刻和条件复测。抽样通过后仍要看眼白、轮廓、衣纹和遮挡等画面细节。

只读 `--report` 保存的详细诊断时，无需重新运行或传输原工程。下例第一行找错误组。第二行查属于指定 ID 的峰值帧，用实际回执中的目标名替换 `grip`。也可把 `peak` 改成 `first` 或秒数。数值时间返回最近已采样时刻，并明确返回的时间。用 `params` 只读相关参数。

```powershell
node studio/cli.mjs ai check.json issues
'{"id":"grip","at":"peak"}' | node studio/cli.mjs ai check.json issues -
```

### 绘制方式和原生笔触

复杂稿形变时，先用已有详报找最费采样的层。用第一条回执中的网格名和方法替换第二条示例。指定秒数时可以带 `params` 查同帧姿态。

```powershell
'{"kind":"rendering"}' | node studio/cli.mjs ai check.json issues -
'{"kind":"rendering","id":"dp_dp001","method":"bezier-paths","at":"peak"}' | node studio/cli.mjs ai check.json issues -
```

- 按网格、绘制方式和原因分组。`sampleCount` 是实际求值次数。峰值按该组 `sampledFaces` 最高的时刻取，遇到相同计数取最先采到的一帧。`triangles` 是原网格面数。它与视口内实际使用的采样片数不同。记录包含被其他层遮住的网格，无法推算帧率。
- `source-affine` 沿用原件。`bezier-paths` 的 `paths` 是曲线处理的路径数，其中 `shapes` 是可转换图元数，`converted` 是当帧实际替换的数量。`nativePaths` 是另行保留的原生笔触数，`sampledPaths` 是其中本帧需要采样的数量。各笔触的 `sampledFaces` 相加可超过网格面数。`heaviest` 给出采样片数最多的那条笔触及其数量。可用它的 ID 继续 `find` 或看局部校样。
- `svg-sampling` 代表整件原生采样。选择曲线描画后发生回退时，可看 `reason`。`atlas-sampling` 是图集绘制。局部保留描边、渐变或整组采样都不会自行改变 `passed`。旧报告没有绘制记录时，用当前版本重新执行 `--audit --report 新文件.json`。

## 白纸、边缘和透明输出

白底上的白色实绘和透明缺口看起来相同。用 `--matte both` 在同一张校样里查看白底与深底。每个时刻先放浅底的旧版、新版，再放深底的旧版、新版。用 `checker` 看透明棋盘，`alpha` 看覆盖度，黑色表示空白。也可以只看 `white` 或 `dark`。省略选项时沿用原有舞台底色与像素统计。

```powershell
'{"times":[0,0.22,0.56]}' | node studio/cli.mjs ai 新稿.json see - --compare 旧稿.json --matte both --sheet 边缘.png --brief
```

`do` 和 `see` 均可用。底色只影响校样，不会写进原画或工程。绘片自带的白纸会原样保留。指定底色后，回执中 `alpha` 按时刻列出当前版本的全透明像素数 `clear`、部分透明像素数 `partial`。比较时还列出覆盖度至少减少或增加 4/255 的像素数 `lost` 和 `gained`。`changedPixels` 此时按预乘 RGBA 任一通道差至少 4 计，短回执叫 `pixels`。均为校样分辨率的统计。运动、移出画面和抗锯齿也会改变 Alpha，不能直接把变化数当成错误数。交付透明视频前要用实际画幅重验。

### 保留下衬附近的墨色

下衬范围稳定时可用 `{"paint":[{"id":"hem","unmatte":{"paper":"#f5efe1","keepBand":[202.5,133,251.5,133]}}]}`。两点是静止 SVG 上的坐标，保留经过两点且垂直于连线的两条边界之间的原色，其他位置去纸色。下衬会滑动或弯折时，必须同时看片、换底和复核接触。见[穿口重绑和双底检查](examples/find-unmatte/cuff.md)。

### 按已知纸色处理墨线边缘

只在已经看清纸层与边缘关系时用这一步。先找出纸色，再在原稿里点名带浅边的独立、不透明、纯色绘片。下面的示例中，`paper`、`inkA`、`inkB` 都需要换成实际 ID。

```json
{"paint":[{"id":"paper","attrs":{"display":"none"}},{"ids":["inkA","inkB"],"unmatte":"#fefefe"}]}
```

`unmatte` 对每个墨色取仍能在指定底色上合成该颜色的最小 Alpha。原始透明度通常没有唯一解。纸层需单独决定是否隐藏。衣料上的白色花纹、眼白和与其他图层叠印的半透明墨迹都需要单独判断。遇到同色留白、已有透明度、复用、样式表或受遮罩影响的绘片时会拦截。先试算 `--sheet 边缘.png --matte both`，再选取动作前后和明显交叠时刻，在深浅底分别复看。见[实测配方与反例](examples/find-unmatte/README.md)。

## 用本机角色页出校样

常规 SVG 继续直接用 `--sheet`。如果当前角色需要专属画面页，可以在 `see` 和 `do` 里明确加上 `--stage`。例如角色的工程只含控制轨道，模型随本机校样页保管。

```powershell
'{"times":[0,1.5,3.22]}' | node studio/cli.mjs ai 工作.json see - --stage 角色校样.html --sheet 三姿态.png --brief
'{"keys":{"params":{"mouth":[[3.22,0.18]]}},"times":[2.8,3.22,4.9]}' | node studio/cli.mjs ai 工作.json do - --stage 角色校样.html --sheet 改口型.png --matte both --brief
```

只指定自己信任的本机单文件 HTML。它会在单独的离线上下文中执行脚本，默认深底，也支持 `--matte`。每个版本有独立页面。脚本由命令行操作者选择，工程和请求 JSON 都不能指定。生成失败会中止本次写入。工程、网页输出和播放器不会嵌入该文件。搭配 `--audit` 时，几何检查仍以 Studio 模型为准。`change` 使用同一份 `--stage` 对两版实际画面做逐帧比较，可省略 `--sheet`。外部画面的穿插、衣料和遮挡还要看图确认。

接入时在页面中定义 `window.studioProof(frame)`，同步或异步返回一个指定尺寸的透明 HTML 画布。需要的脚本和资源嵌在同一页中。输入按取景帧提供，包含已求值的 `pose`、静止参数 `rest`、秒数 `time`（静止姿态为 `null`）、原始画幅 `view`、局部画幅 `region`、像素尺寸 `width` 和 `height`，以及根 SVG 上的 `data-*` 字段 `attributes`。画面页不接收工程历史。用标签核对对应的外观版本，对不匹配的工程抛错。AI 校样每次都要按目标时刻独立还原状态。用同一帧分别做首张、末张，另做一次乱序复核，确认没有残留的表情和惯性。

同一份画面页也能用在 [`export-media --stage`](export.md#配套本机画面页)。单帧用 `stepSeconds=0`，连续导出的后续帧给出相对上一帧的时间差。独立校样没有此字段。普通 `--html` 和 `--player` 只携带工程本身，分发时要另备专属角色页或导成成片。

## 从成片回到这一笔

在带工程的放映页暂停，点「查绘片」，点画面，复制命令到解压目录的 PowerShell。也可从源码目录直接用下面的请求。[接星屈肘的试刷与计量](examples/ai-frame-pick.md)保留了只改权重、没测到画面变化的第一笔。

```powershell
'{"frame":[156,60],"pixels":[1536,1536],"points":[[430,1096]],"weights":true}' | node studio/cli.mjs ai star.json pick -
```

- 帧和像素都从 0 开始，取像素中心。帧率可写 `"30000/1001"`。也可用 `at` 指定主轴秒数。省略 `pixels` 时坐标直接用当前画布单位。单角色按同一主轴和起点回查。使用 `--view 342 86 682 682` 输出的近景，在 `pixels` 旁加 `"view":[342,86,682,682]`，仍然返回完整原稿坐标。加片头或变速后要先换算。
- 按 `cols` 读结果。用 `skin` 作网格 ID，把 `at` 和 `stage` 交给 `weights` 的 `at` 和 `pick`。加 `weights:true` 可在 `influence` 同看前五项骨权重。空白、画外及非网格不报权重，不能反算的点会说明原因。
- `transparent` 表示命中不透明度为零的控制片。`behind` 给出下一个未检测到全透明的命中。用 `unnamed` 或 `behind.unnamed` 中的地址加上新 `id`，随当前 `revision` 交给 `do.identify`。改稿后重新取点。
- 这是编辑器命中查询，不能用 `--report` 写作原稿材料证据。SVG 的指针事件、半透明混合、蒙版和滤镜可能让最终颜色和命中对象不同。需要判别颜色来源时看原画及局部对照。

### 在两幕交叠处回查演员

暂停点「查演员」，先看前后关系，选「同时查绘片」确认落在哪一片。若两幕或多个演员相叠，再勾「比较演员色差」。多处取点自动使用简表。也可给自己的分场工程直接发请求。

```powershell
'{"source":"film.scene.json","focus":{"pick":{"frame":90,"pixels":[1280,720],"points":[[372,452],[527,405]],"hit":true,"detail":"table"}}}' | node studio/cli.mjs scene-plan -
```

[《月下会合》实测](roadmap-evidence/movie-scene-pick.json)中，24 点、44 个候选的带绘片回执从 5,576 缩至 2,276 个 Token。按 `cols` 读 `rows`，每个 `picks` 候选按 `pickCols` 读取。`ref` 是 `actors` 的下标，同一演员的时钟只列一次。`shot` 和 `actor` 为零起序号，`time` 用该演员当前主轴或独立片段的秒数。`point` 是反解后的角色坐标。`hit` 沿用编辑器的命中规则，保留透明片下的绘片和匿名地址。省略 `detail` 时直接看 `samples[].candidates[]`。只查几何时省略 `hit` 和 `impact`，透明留白也可能被列为候选。另加 `"impact":true` 得到成片合成的 `rgba` 和每位候选缺席时的 `delta`。即使绘片命中，若颜色完全相同或被遮住，色差也可能为零。[两幕叠化时只改第二幕耳内颜色](examples/scene-pick.md#比较演员对一个像素的影响)保留了试算与逐帧复核。

只改一次出场时，带上 `shot`、`actor`、来源 `model` 和 `revision`，用[演员分离和单独回编](examples/scene-pick.md)在试算通过后另存。其他幕继续引用原模型。独立出场再次修改，沿用原 `model`，用 `resume` 指向上一次 `--model` 的工程，[同一条指令续接历史](examples/scene-pick.md#继续改同一出场保留两次撤销)。只做一次暖光可查 `ai help --find 颜色`，局部核对[材质键](material.md)用 `ai help find materials`。

## 看清原画叠色与归属

去纸色或处理叠色前，用 `under` 指定一个绘片。一次比较同一批原画点的独显和实见覆盖，并查询揭开它以后看到什么。以下三点依次被前景遮住、下方透明、下有红色条带。

```powershell
'{"under":"edge","points":[[36,36],[76,36],[115,36]],"side":160}' | node studio/cli.mjs ai studio/examples/find-unmatte/overlap.svg pick -
```

`front` 表示完全遮挡的前景，`below` 表示下层主导 ID。`belowAlpha` 和 `belowRGB` 是实际合成值，范围 0–255。部分遮挡、边缘和混底按不确定处理，勿据单点给整层定材质。这种查询不接受 `--report`。[三条色带与鞋边实测](examples/find-unmatte/README.md)有可重放的反例。

`find` 用外接框圈定候选。需要判别画面中具体颜色来自哪一片时，用 `pick` 一次看最多 24 个原画坐标。长边 `side` 默认 640，可设 64 到 2048。返回静止原画覆盖、主导图形 ID、透明度和白底 RGB。完全透明的空白和白色实绘有相同的白底颜色，透明度不同。半透明交界和反走样边缘不一定能给出唯一归属。要查某个动作时刻的蒙皮请用 `weights`。

```powershell
'{"points":[[256,268],[54,52]],"detail":true}' | node studio/cli.mjs ai studio/examples/face-plan.svg pick - --report colors.json
```

保存证据后用 `ai help pick` 查看记录判断的写法。AI 要根据底色、线条和轮廓自己选材质，填写依据。每个标记沿用原始版本和指纹校验，找不到绘片或同一像素重复标记时整批拒绝。报告内的连通区域只保存在本机。这个入口复用 `source-samples` 和真实渲染，需要 Python、NumPy、Pillow、Playwright、Chrome，保存连通区域时另用 OpenCV。

### 一次查一组绘片

拿到具体 ID 后用 `ids` 精确查询 1 到 20 个绘片，返回顺序与输入一致，查不到的单列 `missing`。这个选项与 `q`、`region`、`tag` 分开用。需要先看某个区域，就按原画坐标框选。

```powershell
'{"ids":["sleeve","hand"],"detail":"table"}' | node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find -
'{"region":[15,32,50,10],"detail":"table","limit":12}' | node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find -
```

`detail:"table"` 默认查 SVG 图层。指定 `kind` 可取其他类型。把每行与 `cols` 一一对应后并入 `common`。空缺字段以 `null` 表示。每页独立，翻页后重新看 `common`。用 `pick` 时这张表在 `layers` 里。单个对象或原有程序可继续用 `detail:true`。

[实测两处返修](roadmap-evidence/layer-table.json)共返回 20 条同组绘片，原始声明、位置、上级和绑定等逐项相同。两次请求合计 86 个词元，回执从 3,187 降到 985。若同页图层的属性差异很大，节省量会小一些。

取角色参数时，用 `{"kind":"params","q":["眼","眉","口"],"detail":"table","limit":160}` 合并最多八个关键词的命中项。省略 `q` 可看整页。参数表每页上限 160，其他查询上限 20。一次列出 130 个参数的[对照](roadmap-evidence/key-patterns.json)中，七次调用降到一次，回执从 4,400 降到 2,444 个词元，各项还原后一致。

### 按原画层级找要绑的部分

先圈出要动的形体，只看能完整落进框的组。以下示例的第一条先得到手臂 `armature`。这组还含两片无名图形，第二条可继续查到袖、手和轴三个有 ID 的部分。

```powershell
'{"parts":true,"region":[0,20,160,40],"inside":true}' | node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find -
'{"parts":"armature"}' | node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json find -
```

`candidate` 表示可先试绑，`binding` 和 `boundBelow` 提醒已有引用，父组和子件只选一层。`behind` 是根据绘制顺序和几何外框找到的大后层。用 `see` 和 `pick` 查清是否为背景，再决定要不要跟动。[框选袖口的逐步示例](examples/find-parts/README.md)说明了下钻、分页和边界情况。

### 找到并命名匿名绘片

`find {"parts":"eye0","unnamed":true}` 返回当前修订号和位置表。只在这组内穿过无名包装。遇到已命名子组，就以它为新的 `parts` 再查。每个 `at` 从 0 数元素，忽略文字和空白。可按 `region` 缩小范围，`limit` 和 `cursor` 分页不会改变位置。表里的填色、描边是原始属性，继承、样式和实际遮挡用 `pick` 和校样复核。

```json
{"revision":0,"identify":[{"parent":"eye0","at":[1],"tag":"ellipse","id":"white0"}],"head":{"eyes":{"eye0":{"white":"white0","iris":"iris0"}}}}
```

替换为查到的修订号、父组、位置和标签。若返回的 `parts` 是 `true`，省略 `parent`。命名先于装配、改画与绑骨执行。原稿被改过或换稿后，按新层级重新查询位置。标签冲突、路径跨过命名节点或 ID 已占用都会取消整批。完整[琥珀双眼练习](头像制作.md#琥珀的匿名眼白和外圈)保留原稿外圈与旧表演。

### 查笔触两端

要补线或让两片袖口对缝，可以只取选中路径的端点和向外续画的切线，无需展开整条 `d`。

```powershell
'{"ids":["lowerL","lowerR"],"ends":true}' | node studio/cli.mjs ai studio/examples/face-plan.svg find -
```

每项为 `[子路径序号,起点,终点]`，每端为 `[段号,x,y,角度]`，段号从 0 开始。向右为 0°，向下为 90°，方向不可定时返回 `null`。例中的左下眼线在原画坐标 `(182.05,317.99)` 结束，沿 11.31° 继续。改 `d` 前用 `ends:"local"` 取局部坐标。闭合和仅移动的子路径不列出。每层最多四条开放子路径，有 `nextEnd` 时传 `ends:{"cursor":4,"space":"svg"}` 继续查，按回执替换 4。

### 局部查节点和曲线柄

```powershell
'{"ids":["lowerL"],"points":{"region":[158,300,30,20],"kind":"handle"}}' | node studio/cli.mjs ai studio/examples/face-plan.svg find -
'{"ids":["lowerL"],"points":{"indices":[1,2],"space":"local"}}' | node studio/cli.mjs ai studio/examples/face-plan.svg find -
```

原画框按点本身命中，控制柄可以落在笔触外。可选 `kind:"point"` 只查节点，`"handle"` 只查柄。默认列为点号、段号、角色、本地 x/y 和原画 x/y。点号从 0 开始。默认每层 8 点，`points.limit` 上限为 24。把各层 `nextPoint` 传给 `points.cursor` 继续，指定点号用 `indices` 代替框选。改图使用本地坐标。拆段后先重查点号。[机器人单柄修形](examples/find-points/README.md)包含选框、返修和重开复查。

若要保留原画、只改表演，在 `points` 内加 `"outlines":true`。回执只列当前点页涉及的绑定、键位与位移。查看[《回声》眉弓](examples/ai-outline-query.md)，一条查询定位两个柄和控制它们的听声参数，局部返修后另存，再看半位姿态。若点页还有格点，先将 `nextOutline` 填入 `points.outlines.cursor` 读完，再取下一页点并清空格点游标。

## 找到局部重烘最值得检查的帧

先用 `find {"kind":"layers","q":"片段名"}` 查这个片段的各次播放。看 `id`、主轴起止和 `rate`、`offset`、`loop`、`mode`。后四项仅在变速、偏移、循环或叠加时显示，默认值为 1、0、false、override。

改了风力或惯性参数，原来的最终姿态层可能遮住新效果。按[缎带返修](examples/ai-ribbon.md)的方式指定 `dynamics.bake.refresh`。省略 `times` 时，校样保留窗口两端以及修前、修后偏差最大的时刻，合并其他关键帧后最多八个。编辑器单独试算重烘会先定位修前峰值。只想调整同一动作的某一次出现，可[在主轴上框选这一段](examples/ai-ribbon-instance.md)。局部修正独立留在主轴，之后移动原层时要复看。显式预览时刻优先，也可以在请求里用 `times` 直接控制校样次序。

`do --sheet 改动.png --brief` 自动选帧时按顺序返回 `times` 和 `pixels`。静止姿态的时刻为 `null`。如果你已经给了 `times`，按发送顺序核对像素数。像素数只说明画面是否变化，是否符合动作意图仍要看图。

## 成组微调已有数值

用 `ai help adjust` 看一对可直接查询、试算的例子。这里将[绶带扣](examples/ai-latch.md)关节的两条物理约束调得更稳。先用 `find` 查准 ID，再查静态值。

```powershell
$m = 'studio/examples/ai-latch.svgrig.json'
'{"kind":"constraints","ids":["drag.fold","drag.end"],"select":["damping","frequency"],"detail":"table"}' | node studio/cli.mjs ai $m find -
'{"revision":0,"adjust":{"kind":"constraints","ids":["drag.fold","drag.end"],"set":{"damping":0.65}}}' | node studio/cli.mjs ai $m do - --brief
```

两个阻尼从 0.57 到 0.65，频率仍为 2.5。两条约束各自使用的父骨空间、骨空间和相反的横向力保留下来。要复核真实变化，在原工程与 `--out` 副本上分别执行 `sample {"times":[0.512,0.56,0.72],"bones":["end"],"digits":6}`。烘焙键或时间键可能盖住静态值，按需要返修对应关键帧或局部重烘。

`kind` 可以是骨、蒙皮、约束、滑块、合成、摆链等建模类型，用 `ai help find find` 看名称。指定类型与 `ids` 后可省略 `select`，返回简单字段，长数组、网格、轨道另查。用 `adjust:[{…},{…}]` 一次修改多组。相同对象的改动合在一个 `set` 中。只接受已经存在的数字与布尔值，改引用和结构用相应命令。任一改动失败整批不写。

[本次计量](roadmap-evidence/ai-adjust.json)含帮助、查值、前后采样、试算、保存和复查共 7 次，按 `o200k_base` 实测输入 305、输出 534 个 Token。单次保存命令从完整写回两条约束的 245 个输入 Token 减到 57 个，两份输出工程与撤销记录相同。

## 修改已有单轴关键形

关键形的横坐标是参数值。查主轴时间用 `kind:"tracks"`。查关键形先用 `find {"kind":"forms","q":"blink"}` 找 ID，再用 `find {"forms":["lid0","lid1"],"at":1}` 对照两边的支点与格点。省略 `at` 按页读，空格以 `null` 标记。顶点只报数量。

```json
{"forms":[{"ids":["lid0","lid1"],"parameter":"blink","keys":[[1,{"move":[0,2]}]]}]}
```

在 `do` 中，每行写成 `[参数值,变换]`，同组共用相同的局部值。默认只合并给出的属性，可改 `angle`、`move`、`scale`、`opacity`、`visible`。原有其他格点、目标、支点和权重保留。要换整条形状轴时，显式传 `reset:true`，按参数值从小到大给全表，`{}` 表示原位。这会替换这一轴的旧键，含顶点位移、锁定或自动格点时拒绝覆盖。多轴用 `form.key` 指定完整格点，网格修形先取局部再改。参见 `ai help forms`。

## 从控制骨追到实际播放的片段

`node studio/cli.mjs ai help --find 滑块` 给出控臂短配方。已有工程先查 `find {"kind":"sliders","q":"wrist"}`，关键词也能匹配片段或参数。指定这一类型后，`items` 中每一项可以直接作为 `slider.set` 的 `value`。保留控制源、窗口和范围，只改选中的字段。

`sample {"times":[0.1173,0.1174],"sliders":["hold"],"digits":6}` 能看到主轴上两个时刻分别选中了哪一秒。每条滑块的列名以 `slider.` 开头，`sliderClips` 给片段名，`sliderFields` 标明驱动值、片段局部秒数、归一化位置和权重。主轴秒数不舍入。参数、矩阵和滑块共用 16 条上限，一次最多查 24 个时刻。检查反向叠层时，再查 `find {"kind":"layers","q":"counter"}`，显式设置的淡入曲线、事件最低权重、音量、声像与静音状态均会返回。

[控制骨经过两个参数片段再倒放握持片段](examples/ai-bake-sliders.md#只改握拳力度)的实例说明了怎样在原工程旁试算，保持片段的切换时刻。

## 不展开整条轨道就改键

跑步、呼吸和重复表演用 [keys.repeat](examples/ai-beat-repeat.md)，只传首轮、每轮位移和例外时刻。按查询到的点号改姿态，见[按点号改轮廓](examples/ai-outline-indices.md)。

[在装骨时直接建轨](examples/ai-bone-keys.md)用 `ai help keys bones`。先查 `find {"kind":"bones","detail":"table"}` 看静止父坐标。用 `keys.bones` 按骨与通道定位，`dx`、`dy`、`dAngle` 从静止姿态起算，支持与参数共用一列 `times`。已有目标轨保留自定义编号和同刻曲线。用 `ai help keys beats` 查帧号、同向连续转动和复制延时。见[小鸮的 40 轨四次重放](examples/artist-owl/beats.md)，逐项核对同一份分镜的输入和帧间差异。

```powershell
'{"kind":"tracks","q":"yaw","at":1}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json find -
'{"keys":{"params":{"yaw":[[1,12],[1.6,5,"linear"]]}},"expect":[{"at":1,"values":{"yaw":12}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --out softer.json --brief
'{"times":[0.8,1,1.6],"params":["yaw"],"digits":3}' | node studio/cli.mjs ai softer.json sample -
```

### 让改动留在两帧之间

已有非循环参数轨或骨骼 x、y、angle 可用 `keys.guard`。例如 `{"keys":{"fps":60,"guard":[19,41],"params":{"blink":[[30,0]]}}}` 保住第 19、41 帧原值和外侧曲线。边界本身不能改。省略 `fps` 时用秒。片段用 `clip`，多成员映射到同轴时用 `member` 定位原轨，参看[共轴眼睛](examples/ai-cubism-shared-blink.md)。最后在实际主轴上用 `--audit` 的 `change` 检查受影响区间。已有混合、遮挡、物理或镜头运动时要一起核对。

### 只改已有键

在校样的 0.99 秒看到转头太大，实际重音在 1 秒。可以在该通道前后 20 毫秒内选最近的已有键，避免在 0.99 秒多插一键。

```powershell
'{"keys":{"snap":0.02,"params":{"yaw":[[0.99,12]]}},"expect":[{"at":1,"values":{"yaw":12}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --brief
```

`snap` 是容差秒数。填 0 表示按轨道时钟精确匹配，省略则允许插入。参数轨和属性轨分别匹配。找不到键、两侧等距或同批两行撞在同一键时，整批退回。先查 `find` 的 `at` 再缩小范围。成功时 `keys.snapped.moved` 是时刻调整数，`first` 最多展示前五次的请求时刻 `from` 和实际时刻 `to`。省略输入 `times` 时，自动校样使用实际时刻。使用片段时输入按片段的时钟计算。

### 共用节拍

共用节拍时可以只写一次时间。下面先给左右和俯仰排键，再让侧倾迟 80 毫秒跟上左右转动，幅度取六成。只把第一个重音调到 5°。这个例子会试算一条新主轴。

```powershell
'{"timeline":{"reset":true,"duration":2,"loop":true},"keys":{"firstPose":true,"times":[0,0.6,1.5,2],"columns":{"yaw":[0,8,6,0],"pitch":[0,null,4,0]},"params":{"roll":{"copy":"yaw","delay":0.08,"gain":0.6,"lockEnds":true,"digits":3,"set":[[0.68,5]]}}},"expect":[{"at":0.68,"values":{"roll":5}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --brief
```

- `times` 严格递增。`columns` 每行与它等长，`null` 跳过该时刻，已有键保留。各有节拍的参数可继续写入 `params`。
- `copy` 只能引用本批直接写入的参数，保留出段曲线。输出值为 `center + (值 - center) × gain`，中心默认 0。`lockEnds` 固定首尾时刻，`digits` 可让延迟后的时刻和复制的值按指定小数位取整。`set` 覆写复制后已有的键。重合或倒序会报错。
- `firstPose` 将本批主轴 0 秒参数键同步到静态姿态。无 0 秒键的通道不受影响。与 `values` 或 `face` 设定相同通道会报错。打开片段时省略此项。

### 直接引用现成表演

已有动作文件就让 `keys.from` 读取，不用逐键抄录。下面在仓库根目录试算。保留水晶的转头和眨眼，用转头的四分之一带动侧倾，滞后 80 毫秒。检查第一个重音，确认后可用 `--out 新稿.json` 另存。

```powershell
'{"timeline":{"reset":true,"duration":4},"keys":{"from":"studio/examples/crystal.svgrig.json","channels":["yaw","blink"],"firstPose":true,"params":{"roll":{"copy":"yaw","gain":0.25,"delay":0.08,"lockEnds":true}}},"expect":[{"at":1.08,"values":{"roll":4.5}}]}' | node studio/cli.mjs ai studio/examples/crystal.svgrig.json do - --brief
```

- CLI 路径相对请求文件，内联或标准输入相对当前目录。浏览器传对象。接受 `tracks` 或 `animation.tracks`，只读原始参数轨，不会导入外观、机位、材质或历史。
- 默认合并键，未写时刻的旧键保留，时长和循环由目标决定。整段替换可用 `timeline:{reset:true,fromKeys:true}` 读文件里的时长、循环，也可以明确给出新值。局部导入用 `channels`，不要重置。
- 同一次可用 `params`、`columns` 写其他轨，撞名会报错。来源包含片段、混合层、事件或属性轨时，要点名要读的参数。若需要这些轨共同作用的结果，先烘焙。迁移绑定与片段用 `transfer`。

[引用已有表演的实测](roadmap-evidence/key-source.json)用一段 8 秒、58 轨 757 键的现成动作生成同一个工程。两份工程与两组命令分别逐字节相等。用 `o200k_base` 测一次命令和输入，展开 5,890 个词元，引用 76 个，两次回执均为 54 个。单独合并两轨还保留了另外 118 条轨道。未计动作创作、上下文与看图。

主轴参数多键用 `track` 合并，片段参数用一次 `motion-clip`，多行属性键用 `property-set`。单键仍走局部命令。以上合并在试算副本上保留旧时刻、出段插值和未改的键，整批可一次撤销。请用回执 `keys.count` 看写入键数，`commands` 是原生命令数。

同一段 757 键表演从 759 条命令缩为 60 条，保存的工程由 747,478 缩至 524,923 字节，动作、姿态、绑定和原画不变。另用 600.1079 秒的合成面捕做长录制验证。155,119 个已减键的键只需 19 条命令，重开、原生命令重放、撤销和重做后逐键相同。与减键前的 305,643 个值逐一核对，最大绝对误差小于 0.001。两轮本机调用含试算和另存，用时 4.04 和 5.07 秒。此处未计采集、减键和图像渲染。

[八秒表演的对照](roadmap-evidence/key-patterns.json)在一份历史 SVG 绑定工程中只改了起始姿态写法和两条延迟轨。58 条轨道、754 个键和展开的 771 条命令逐字节相同，精简配方从 8,399 降至 7,729 个词元。此数仅计算配方，不含看片和往返成本。

`at` 用目标轴的秒数，回执只列附近三个原始键。长数组只给长度。需要查片段时，在查询和 `keys` 对象内都传 `clip`。用 `params` 指定参数 ID，用 `props` 指定已有属性轨 ID。每一项是时间、数值和可选的出段插值。同刻不写插值会保留原有曲线。修改共享片段将影响所有引用它的层，回执带名称和总数，校样优先看各有效层第一次经过所改键的时刻。实际播放受混合层、时间缩放和约束影响。最后用主轴 `sample` 复查，`digits` 只调整输出精度。

### 把修过的表演交给另一份相同参数的角色

`ai 工程 motion` 先报告通道数、保留键、合层策略、误差与损失。加 `--out 新动作.motion.json` 另存，只交接驱动前的参数轨。若 `losses` 提到 `drivePendulums:false`，目标工程重新求值时可能再次带动发梢。交付完整分层工程可保留[摆链修补和分场叠加](录制返修.md#在一幕里比较三种结果)。`{"timeline":{"reset":true,"fromKeys":true},"keys":{"from":"新动作.motion.json"}}` 可把整段载回原角色的副本。演示、选轨、骨骼和片段保留范围见[巡夜猫回编](录制返修.md#另存可回用的参数动作)。

## 按目标取下一步

知道意图时，直接查短词。只命中一个字段就返回内容。命中多个时把一条结果接到 `ai help` 后面，超过 8 个用返回的 `next` 续查。多个词放在同一对引号内。已经知道主题时，可一次取几个字段或用 `--keys` 看名字。资产格式沿用 `asset help` 的实际读写范围。

```powershell
node studio/cli.mjs ai help --find 重绑
node studio/cli.mjs ai help --find 调序
node studio/cli.mjs ai help --find 形变
node studio/cli.mjs ai help binding.fitEye example
node studio/cli.mjs ai help --find 胶合
node studio/cli.mjs ai help --find "Spine 绘序"
node studio/cli.mjs ai help --find 接缝
node studio/cli.mjs ai help weights seam
node studio/cli.mjs ai help keys --keys
node studio/cli.mjs ai help keys snap repair
node studio/cli.mjs ai help pin one + keys bones + see video
node studio/cli.mjs ai help --find 改标题
```

[小鸮首访的合并查询](examples/ai-help-visit.md)把同一版工具的 15 条已知查询合为 4 次，逐项 JSON 相同，共省 79 个词元。原始首访中的报错、读图和未命中另计。

原生命令有示例时，`file` 指向 `studio/` 下的练习原稿，`example` 可直接作为 `ai 原稿 do` 的输入。查询「批量」「旋转」「形变」可直接拿到请求。七例还覆盖参数、枢轴、眼睑和视线行程。对自己的画稿先核实对象归属、坐标和参数范围。

[六种意图复测](roadmap-evidence/guide-lookup.json)中，逐次读取整主题共用 3,104 个 o200k_base 文本词元，逐次查短词用 665 个，已知字段用 606 个。每组均为 6 次调用，计入命令和返回，不含模型处理与看图。

| 目标 | 短入口或示例 |
| --- | --- |
| 从陌生原画做到可返修的八秒片 | [两次偷看与落喙](examples/artist-owl/README.md) · [按帧打键与重开](examples/artist-owl/beats.md) |
| 袖口自叠、胶合交点不稳 | [屈肘检查](examples/ai-elbow-hold.md) · [三片交点](examples/ai-glue-corner.md) |
| 不动其他幕，只替换一段 | [分场补片](examples/scene-patch/README.md) · [局部暖光](examples/scene-warm/README.md) |
| 组装头像、挂眼球和嘴部 | `ai help head` · [巡夜猫从分层 SVG 到表演](头像制作.md) |
| 设定表情、眨眼、转头和局部动作 | `ai help face` · `ai help motion` |
| 按支点连接单件，按两稿确定共同运动 | `ai help pin` · [观察、试摆与复查](../svg-live2d/references/08_智能体绑定与复查.md) |
| 查网格材料点，刷权重、锁点和接缝 | `ai help weights` · [袖口](examples/ai-weights.md) · [裙腰](examples/ai-waist.md) |
| 排查握点、鞋底滑移和接触异常 | `ai help contact` · `ai help audit` |
| 迁移已有绑定、动作与局部改稿 | `ai help transfer` · [跨拓扑迁移](examples/ai-transfer.md) |
| 查录制丢信号，局部修复表演 | `ai help take` · [录制返修](录制返修.md) |
| 修转头并保留原发梢惯性 | `ai help performance pendulums` · [回编、修补与重开](录制返修.md#修转头时保留原发梢惯性) |
| 查 PSD 分层，检查遮挡缺口 | `ai help psd` · `ai help exposure` · [露底检查](exposure.md) |
| 给手臂装骨、蒙皮、设置 IK 和防翻 | `ai help rig` · [拾星手臂](examples/ai-arm.md) |
| 加骨骼惯性、烘焙局部或世界运动 | `ai help dynamics` |
| 从录制、口型和语音创建动作 | `ai help performance` · [巡夜猫录制配方](examples/face-recording.json) |
| 查笔触和部件、批量绑定 | `ai help binding` · [原画绑定短表](原画绑定短表.md) |
| 改原画属性、局部关键形、保形加密 | `ai help svg` · `ai help sculpt` · `ai help mesh` |
| 查已有轨道和世界矩阵 | `ai help find` · `ai 工程 find 关键词` |
| 分镜、改镜头、叠加和采样 | `ai help scene` · [分场剪辑](分场剪辑.md) |
| 迁移、预检和查遗漏资产 | `ai help asset` · [外部交换](interop.md) |
| 查一种原生操作的字段 | `ai help property-key` · `ai help skin.retopology` |

表里的短入口都接在 `node studio/cli.mjs` 后面。例子中的文件、查询和改动可用 UTF-8 JSON。常用消息支持 `-` 从标准输入读取。指令失败时先读 `error`、`at` 和 `hint`，再按名称查需要的对象，无需把完整工程交给模型。以 `ai help edit` 核对当前支持的选项。

## 修改规则

- `performance` 读取已有录制、对白标记和原声。相对路径从配方文件所在文件夹解析，内联和标准输入使用工作目录。完整命令、详情报告和打包网页可能包含原始素材，只在需要的位置保存。
- `face` 是标准表情输入，转头等双向输入用 −1 至 1，眨眼和口型用 0 至 1。可用 `map` 指定工程通道。只有一对独立眨眼参数时，`blink` 同时驱动双眼。直接指定工程单位用 `values`。同一目标不可重复指定。
- 根层的姿态修改作用于静止状态。时间轴上要看到的表演放进 `cues`。每个动作生成独立、可编辑的单值片段和正弦淡变层。时刻用秒，`at` 表示到达目标，`in`、`hold`、`out` 分别表示进入、保持和退出时长。省略 ID 时读取回执中的生成名称。
- `edit` 只局部调整同名独占片段和图层。多帧片段用 `keys` 调原始键。改变混合或区间等操作用原生命令，保留现有引用。额外单条编辑可放入 `ops`，整批只有一条历史。用 `revision` 限定当前工程版本。撤销和重做也会增加版本号。
- 查询实际参数或矩阵用 `sample`。设置 `space:"solved"` 取约束后、投影前的矩阵，默认 `world` 含最终投影。对象很多时 `find` 支持 `kind`、`q`、`limit`、`cursor`，按回执的 `next` 继续。只查 ID 和简报，无需读取路径的 `d`。
- `do` 省略输出时只试算。可用 `--commands` 留下带工程版本和图形指纹的原生批命令。用 `--report` 保存展开动作、命令和出处，`--brief` 缩短成功回执。变更太多时回执只列前几项，完整命令仍留在本机。
- `--sheet` 自动挑选动作进出时刻和峰值。可用 `times` 指定最多八个主轴时刻，`region` 填 SVG 根坐标下的左、上、宽、高。上下两排来自独立的修改前后播放器，`POSE` 代表静止姿态。统计任一 RGB 通道相差至少 4 级的像素。像素数说明哪里发生了变化，遮挡、穿帮和审美仍需看校样。
- `expect` 每项检查一个主轴时刻的参数，默认绝对容差 0.00001。任一失败即不保存。严格骨架检查使用有限时刻，不替代逐帧交付检查。真实资产兼容、实时性能和原画推断的边界见[逐项对照](对照清单.md)。

## 在离线编辑页工作

独立编辑页提供相同的查询和试算。调用方可直接用对象传参。草案单独显示，已有工程与历史保留。用当前版本提交，其他编辑已改变版本时会拒绝写入。保存工程仍走 Studio 原有保存入口。

```js
const ai = studio.ai
const draft = {revision:ai.info().revision, cues:[{id:'look',at:.5,face:{blink:1}}]}
ai.preview(draft)
ai.sample({times:[.5],params:['blink']}, true)
await ai.apply(draft)
```

放弃试算用 `ai.discard()`。不传第二个参数时，`sample`、`find`、`weights` 和 `contact` 查询正式工程。录制筛查用 `ai.take(录制数组,选项,是否查草案)`。已提交的操作可用 `studio.dispatch({op:"undo"})` 撤回。独立播放器不加载这组制作入口。

## 怎样核对操作成本

[完整记录](roadmap-evidence/ai-workflow.json)包含每步命令、返回量、试算和失败修正的计数。每一项都从同一个工程副本出发，基线使用相同的原生命令，一次提交整个 batch，包含版本和图形指纹。AI 一侧同时另存工程和可重放命令，额外测试 `--brief`。两份工程的源图形、姿态、绑定和动画相同，撤销与重做通过。

| 工作 | 配方 / 原生请求正文 Token | 完整命令输入 + 回执 | 加 `--brief` 后 | 原生批命令 |
| --- | ---: | ---: | ---: | ---: |
| 两骨 IK、蒙皮和严格检查 | 68 / 356 | 96 + 124 | 99 + 36 | 370 + 16 |
| 袖口保形加密、改色和骨动作 | 52 / 869 | 80 + 123 | 83 + 73 | 883 + 16 |
| 公开头像转头眨眼 | 48 / 242 | 76 + 119 | 79 + 32 | 256 + 16 |
| 本机三轴头像 | 48 / 237 | 76 + 119 | 79 + 32 | 251 + 16 |
| 本机独立双眼角色 | 48 / 258 | 76 + 125 | 79 + 32 | 272 + 16 |

以 `o200k_base` 对每次调用分别分词，再求和。完整输入使用紧凑 JSON 参数数组、换行和标准输入内容，脚本路径规范成 `cli.mjs`。回执按实际标准输出或预期失败的错误流计算。表内每格为一次调用，不含首次发现工具、额外校样、已有工程、二进制文件、评测代码和聊天上下文。生成这些对象不需要模型手读项目源码或点击界面。人仍需判断参考造型和表演是否合意。

在本次冻结测量中，首次索引和动作帮助两次合计 22 个输入、413 个输出 Token。巡夜猫从分层 SVG 到 6 个动作、4 个目标检查和 8 时刻校样，单次 441 个输入、92 个输出 Token。对照两次处理，工程一致，PNG 文件相同，单次处理的全部修改可一次撤销。另测故意提供错误目标、收到位置诊断、修正重试和原文件保护。

从 `studio` 文件夹用下列命令重跑公开样本。去掉 `--tokens` 只统计 UTF-8 字节，无需安装可选分词器。去掉 `--proof` 跳过浏览器校样，仅用于开发过程。真实项目只保存在本机，另测时使用 `--head` 和 `--body` 指定对应文件，不能把任意工程套用这两项固定通道和画幅的断言。

```powershell
node --test test_ai_edit.mjs test_ai_files.mjs test_ai_rig.mjs test_ai_dynamics.mjs
python -B -X utf8 test_ai_editor.py
python -B -X utf8 verify_ai_workflow.py costs.json --proof --tokens
```

## 给自己的制作过程计量

在仓库根目录给本次试作取一个新的计量目录名。用下面的入口替换 `node studio/cli.mjs`，其余参数与标准输入不变。最后一行只做汇总。每次调用保留原有的退出码和回执。

```powershell
'{"kind":"tracks","q":"yaw","at":1}' | python -B -X utf8 studio/verify_cli_cost.py 试作计量 ai studio/examples/crystal.svgrig.json find -
python -B -X utf8 studio/verify_cli_cost.py 试作计量
```

在目录名前加 `--tokens` 会用可选的本机 `tiktoken` 和 `o200k_base`。首次准备词表需要联网或事先填好缓存，默认仅计字节。每次执行在该目录单独写入数值记录，不保存命令文本和回执原文。并行操作时可以随时汇总，只有完整记录会计入用量。`pending` 是正在运行或中断后仍未写完的记录数，最终计量前应核对剩余记录。统计包含失败次数，混用两种模式时分词总数只覆盖 `tokenizedCalls` 条。

按同样方法在 `studio` 目录实跑上文的查键、改键和取样，三次合计输入 425 字节、输出 327 字节，分别为 157、120 个 Token。试验用 `../.out/next/softer02.json` 作输出名。文件路径长度会影响结果。计量包括命令参数与 `-` 或 `--stdin` 读入的完整配方，传配方文件名时只计文件名。评估新配方时应单列配方正文，或直接用标准输入。计量配方文件时可在目录名前加 `--recipe`，例如 `python -B -X utf8 studio/verify_cli_cost.py --tokens --recipe 试作计量 ai 原稿.svg do 配方.json --brief`。它会按调用前的文件原文单列 `recipeCalls`、`recipeBytes` 和可选 `recipeTokens`，空白和换行也计入。命令参数仍在 `inputBytes`、`inputTokens` 中，二者分别报告。标准输入和内联配方已计入请求，不再添加此开关。

图片、另写脚本、阅读源码、交互和人工标点要分别说明。别把已知答案重放的成本当作首次完成一件作品的成本。

工具按题发现和回执设计参考 [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) 与 [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp)。表里的成本和质量数据全部来自本地复跑。
