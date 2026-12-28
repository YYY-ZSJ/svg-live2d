# SVG Live2D Studio

[离线创作台与练习](离线创作台.md) · [六项建模试摆](../modeling/README.md) · [固定发行检查](release.md) · [功能矩阵](功能矩阵.md) · [最新验收与已知问题](研发进度.md)

用 AI 制作时可从[分件图](examples/ai-part-sheet.md)开始，接着[编组装骨](examples/ai-groups.md)，再做[接力杖遮眼的局部返修](examples/ai-visible.md)。[完整制作流程](AI制作.md)还包括批量试算、同刻校样与重开。

## 第一次打开

打开 [SVG Live2D Studio 工作台](https://yyy-zsj.github.io/svg-live2d/)，或下载 [v0.2.0](https://github.com/YYY-ZSJ/svg-live2d/releases/tag/v0.2.0)，完整解压后双击根目录的 `index.html`。在「开始」选择「新建工程」「打开文件」或「试调头像」。第一次试用可以打开巡夜猫，拖动时间轴看眨眼和转头，再另存一份工程。

从「作品展示」看成片，从「示例工程」载入可编辑的角色。需要 AI 协作时，前往[技能库](https://yyy-zsj.github.io/svg-live2d/#skills)选择「复制任务」，把原画或工程和具体要求一起交给 AI。

在编辑器里选择「新建」可设置工程名和画幅，替换前可以另存当前工程。右侧有骨骼、网格、关键帧和物理四项快捷搜索。窄屏时，点画布工具栏最左侧的图层图标打开图层，选中对象或按 Esc 收起。开发者单独构建的内核包保留 `index.html` 和 `start.html`，详见[离线发行](release.md)。

## 画布和下方时间轴

在画布上滚轮缩放，中键拖动平移。也可按 H 切换抓手，拖动中按 Esc 退回起点，再按一次退出抓手。Shift+F 聚焦所选图层，F 在左侧定位。按 0 恢复适应窗口。放大率以适应窗口为 100%，范围 12.5% 至 1600%。工具栏的棋盘图标在白底、透明棋盘和深色底间循环。视图只作用于当前窗口，保存和导出仍用工程画幅。

在画布或图层区按 `/`，或点右侧“查找工具”。可搜操作名、面板名、`Glue`、`胶水`、`试刷`、`换轴`，用空格组合关键词，例如 `权重 骨`。上下键选择，回车定位，Esc 清空。定位会展开相应面板，保留适用的当前条目，再按选区或列表顺序选用已有条目。查找不会执行按钮或新建网格，未应用的建模命令会提示先核对。只在特定选项下才显示的字段要先选中相应对象。

按 T 展开或关闭[跨轨工作区](motion.md#展开跨轨工作区)。调整窗口或展开时间轴时保持焦点。输入框内仍使用浏览器的文本编辑快捷键。滚轮配合 Ctrl 或 Command 使用浏览器本身的缩放。播放中启用 WebGL 时只为当前可见画幅分配屏幕缓冲，暂停后可拖动原稿的手柄。

从[四种任务提示词](../svg-live2d/references/07_AI拆分与补画提示词.md)选择交付范围。拆图给原画，绑定给分层 SVG，返修给保存的 `.svgrig.json` 和问题截图。智能体自己定位图层、处理材质和关节、绑定并试摆。Studio 提供命令、历史、测量和回放。[吊坠绑定与两端试摆示例](../svg-live2d/references/08_智能体绑定与复查.md)可在当前离线包解压后的 `source/` 中执行。

制作角色时先按[检查顺序](../svg-live2d/references/06_动作范围与补画.md)确认表面、遮挡、连接和绑定。[局部显露与补全](exposure.md)支持在制作关键帧前试摆多参数极限，按动作范围决定哪些地方需要补画。图片分色结果只作分析草稿。使用「工程与画幅 → 检查纯矢量母版」筛查已知问题。

研发范围及剩余问题见[固定操作矩阵](功能矩阵.md)。多选时可用 Shift 增减，再在「多选与排版」中框选、对齐或等距分布。打开「工程与画幅」可查看所有命令的字段、源 SVG 的限制说明并测量当前回放性能。媒体导出可选择姿态 SVG、透明 PNG、PNG 序列、GIF、WAV 或 [Spine 4.2 逐帧和骨架动画包](export.md#spine)。[导出与画幅](export.md)

离线编辑一份文件后，从同一浏览器和同一编辑器文件打开「自动保存与恢复」可选择打开或下载恢复副本。选择「删除恢复记录」只清理确认的那份草稿。不同编辑器路径及不同浏览器配置的记录相互独立，下载的工程可跨设备带走。[浏览器重启与恢复检查](roadmap-evidence/editor-recovery.json) · [剪辑台恢复](分场剪辑.md#本机恢复)。实时会话每次文档编辑都会保存主文件并保留上一有效版本，界面可下载恢复副本。以下命令从仓库根运行。

```powershell
node studio/cli.mjs capabilities constraint.move
node studio/cli.mjs diagnostics studio/examples/crystal.svgrig.json
node studio/cli.mjs layers studio/examples/mouse-head.svgrig.json '{"term":"hair","offset":0,"limit":12}'
node studio/cli.mjs selection ./角色.svgrig.json
'{"op":"selection.set","ids":["A","B"]}' | node studio/cli.mjs live http://127.0.0.1:4173 -
node studio/cli.mjs recover ./角色.svgrig.json ./从备份恢复的角色.svgrig.json
node studio/cli.mjs recover ./角色.svgrig.json ./接着编辑的角色.svgrig.json --latest-valid
```

写入程序中断且文件仍提示已有写入锁时，使用 `--latest-valid` 将通过文档和资源校验的当前工程另存到一个新文件；当前工程损坏时会尝试上一版。命令结果中的 `source` 标明实际取自 `current` 或 `backup`，`rejected` 给出放弃当前文件的具体原因。恢复目的文件必须是新路径。旧锁仍保护原文件，后续可直接编辑恢复出的工程。

选区中的 A、B 需替换为当前工程的对象 ID。选区状态使用独立序号，图稿历史只记录文档编辑。通过 `GET /api/selection` 或 `studio.getSelection()` 查询玩家和编辑器收到的同一选区。对一组参数使用 `driver.set` 时，时间轴先求输入参数，再按依赖顺序计算目标参数，随后驱动关键形、骨和物理。解除映射可恢复该目标保存的手动值；有独立动画轨道的目标会提示冲突。[真实角色的参数与骨骼组合](examples/holdout/wikipe/README.md)

Studio 用原生 SVG 编辑角色，在同一份工程中组合参数形状、骨骼、曲线、浅层投影、局部遮挡和弹性动画。打开离线包中的 `index.html`，选择角色后即可编辑或播放。各工程包含 SVG 源树、控制结构、动作及可撤销的历史。鼠耳、粉发、水晶精灵、自动绑定的 Animegirl 和主子发束教学工程使用同一运行时。[发行包与验收](../examples/studio-2d5/README.md) · [功能矩阵](功能矩阵.md)

已具有另一视角原稿时，可以把自包含的 SVG 补片配准到现有部件，预报扩大动作范围的可见变化，再保存、撤销或编辑其局部路径。[银铃信使双视图工程与复现步骤](examples/profile-view/README.md)

## 启动和保存

从仓库根目录执行。编辑器和播放器使用 Node.js 22+ 或已打包的离线页面。PNG、MP4 和视觉分析有单独依赖。[安装、离线资源与校验](release.md)

```powershell
Copy-Item studio/examples/pink-costume.svgrig.json ./我的角色.svgrig.json
node studio/cli.mjs serve ./我的角色.svgrig.json 4173
```

在浏览器打开 [编辑器](http://127.0.0.1:4173/) 或 [播放器](http://127.0.0.1:4173/player)。实时会话把已提交修改写回指定文件并同步两个视图。离线页面点“保存工程”下载 JSON，点“打开工程”读回 JSON 或静态 SVG。可用以下命令从空工程开始、导入 SVG 或发布离线副本。

```powershell
node studio/cli.mjs new ./新角色.svgrig.json 新角色 512 768
python -X utf8 studio/import_svg.py ./角色.svg ./导入.svgrig.json
node studio/cli.mjs pack ./我的角色.svgrig.json ./编辑器.html editor
node studio/cli.mjs pack ./我的角色.svgrig.json ./播放器.html player
```

### 从指定画面回编

离线页面可用 `编辑器.html?time=1.315` 或 `播放器.html?time=1.315` 直接暂停在 1.315 秒。按帧回编时传帧号除以帧率的完整值，避免先把秒数四舍五入。可在独立发布页加 `&autoplay=1` 从这里起播。[分场台](分场剪辑.md)使用 `?frame=32`，首帧为 0。

定位只影响初次打开的视图，不增加撤销记录。空值、重复、非法或超出全长的参数沿用默认行为。读入另一工程、恢复本机稿和实时联机使用各自的工作区。回跳会重建实时物理状态，检查发梢、布料等惯性轨迹时请从片头顺播或对照完整成片。

## 创作操作

| 要做的事 | 编辑入口及示例 |
| --- | --- |
| 选中路径、拖控制点、改填充和描边，编辑渐变、图案、蒙版及组层序 | “SVG 对象与资源”。改源图后会重建派生绘图。[矢量编辑](vector-editing.md) |
| 创建参数、指定表面和父级，绑定眼皮、发根与局部遮挡 | “参数、附着与遮挡”。闭眼曲线可从指定眼白拟合。原绑定随同拓扑改稿更新；拓扑变化可显式重绑。[水晶精灵工程生成过程](examples/crystal.py) · [鼠耳改稿对照](examples/binding-evidence/results.json) |
| 编辑骨架、绘制权重、IK、换装、合成关键形状及发束分叉 | “参数形状、骨骼与附件”。骨点、曲线控制站和网格顶点可在画布上编辑。[建模与数值验证](modeling.md) |
| 调时间轴、叠加或倒放片段，调整头发、衣料和饰物的惯性 | “时间轴与关键帧”“动作片段”“片段混合”“跟随惯性”。[动画与重置规则](motion.md) |
| 查看归属候选，区分已有图形、遮罩错误和运动露底 | “结构分析与局部确认”“显露检查”。确认带来源记录，补片保留为可编辑路径。[识别与自动绑定](structure.md) · [显露检查与补片](exposure.md) |
| 替换图像、添加字体资源，交换第三方模型元数据或骨架 | “工程资源”“外部格式交换”。[资源保存](release.md) · [Cubism 与 Spine 适配范围](interop.md) |

## 工程和求值

自有格式 `svg-live2d.studio` 版本 2 可打开 v1 工程并延用历史，保存时写入 v2。静止原画的权威数据在 `source.svg`，其中保存 XML 元素、属性、文本、样式及对象的稳定 ID。`source.sha256` 记录输入母版，`fingerprint` 计算当前 SVG、画幅和嵌入资源的内容摘要。位图重建另记原始像素文件摘要、分析分辨率和色表大小。

| 数据 | 坐标、关系与时序 |
| --- | --- |
| `structure` | 在原画根 SVG 用户坐标中保存可见目标、补全依据、逻辑归属、连接和局部遮挡观察。候选、已确认、拒绝和未知各自保留。 |
| `rig` | 运动父级、蒙皮、曲线、参数、表面投影及遮挡分别保存。骨根用父骨局部坐标，深度朝观察者为正。曲线控制站用静止弧长与横截面，眼睑先在眼部局部求值。 |
| `animation`、`pose` | 秒为时间单位。先采主轨、片段和混合层，再确定参数、形状与骨架约束。弹簧从驱动历史求出相对偏移，组合到同一局部表面。最后按已变形前景与后件的相对坐标处理局部遮挡，按 SVG 样式和绘序渲染。 |
| `history`、`revision`、`resources`、`workspace` | 可逆文档事务、修订号、工程内资源字节及摘要、保存时的选择和播放位置。离线播放器、CLI 和编辑器共享求值代码。 |

## Codex 操作

下面的命令适用于随包水晶精灵或源码示例。每个新文件名应指向自己的工作副本。

```powershell
Copy-Item studio/examples/crystal.svgrig.json ./水晶改稿.json
node studio/cli.mjs inspect ./水晶改稿.json back_hair_R1
'{"op":"pose","values":{"yaw":14,"pitch":8,"blink":0.83}}' | node studio/cli.mjs preview ./水晶改稿.json - ./预览.json
node studio/cli.mjs observe ./预览.json ./预览.png --pose '{}'
'{"op":"pose","values":{"yaw":14,"pitch":8,"blink":0.83}}' | node studio/cli.mjs apply ./水晶改稿.json -
node studio/cli.mjs undo ./水晶改稿.json
node studio/cli.mjs redo ./水晶改稿.json
node studio/cli.mjs render ./水晶改稿.json ./组合动作.mp4 --fps 24
```

实时模式支持 `GET /api/state`、`/api/project`、`/api/object?id=…`、`/api/events`，以及 `POST /api/preview` 和 `/api/command`。请求体带 `op` 与 `expectRevision`。过期版本返回 409，失败批次回滚，草案可在提交前渲染。离线页提供 `studio.dispatch(command)`、`studio.previewCommand(command)`、`studio.discardPreview()`、`studio.inspect(id)`、`studio.seek(t)`、`studio.observe()` 和 `studio.snapshot()`。单次实时 JSON 请求上限为 32 MiB。

## 复核

```powershell
node --test studio/test-model.mjs studio/test_vector.mjs studio/test_modeling.mjs studio/test_motion.mjs studio/test_resources.mjs studio/test_interop.mjs
python -B -X utf8 studio/test_studio_chain.py ./水晶验收
python -B -X utf8 studio/verify_pink.py ./粉发验收
python -B -X utf8 studio/verify_vision_general.py ./可见归属对照
python -B -X utf8 studio/test_auto_curve.py ./曲线验收
python -B -X utf8 studio/test_exposure.py ./显露验收 --shape mesh
python -B -X utf8 studio/verify_holdout.py ./角色初测 --compare-general
python -B -X utf8 studio/release.py studio/examples/studio-release.json ./Studio.zip
python -B -X utf8 studio/test_release.py ./Studio.zip ./发行验收.json
```

参考基线固定为 Zipzi `07ca2a4c1a3b3de2342e712f9d7cc1b38797c497`，核对了模型契约、网格权重、Draft、SDK 与观察接口。Studio 沿用本项目原生 SVG 后端，以便编辑源曲线、样式和裁剪。Cubism 5 与 Spine 4.2 的功能对照、可执行子集及待验证的范围单列在矩阵。鼠耳首版的接口与像素基线保留供历史复查。[功能与来源](功能矩阵.md) · [鼠耳 v1 记录](mouse-head.md) · [研发断点](研发进度.md)

### 半透明部件交叉

图层树多选原稿中先后绘制的两个相邻兄弟片段，在「局部交叉绘序」使用选区，填写同一父组局部坐标中的矩形、参数与生效区间。每条规则指定一个局部，相同的两片可在多处穿插。命令 `binding.set` 的 `kind` 为 `crossing`，`value` 包含 `id,parent,lower,upper,region,parameter,range`。两个原生画序的互补覆盖按预乘值合成，原有源路径和绑定仍可修改。普通 source-over 透明图层、相邻画序及局部矩形已验证。[同件混合工程](modeling-evidence/mixed-crossing.svgrig.json) · [独立像素与物理测量](modeling-evidence/mixed-crossing.json)

「头身分层投影」可分配多个局部视角，头部与躯干分别控制。「关键视角风格修正」可在选定角度调整下颌、嘴、眼部或发际线的局部形状，直接预览组合动作。[可编辑工程、视频和复核命令](examples/pose-evidence/README.md)
