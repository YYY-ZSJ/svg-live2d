# 外部格式交换

若要把成品带进 Spine 继续播放或调动作，使用「导出画面与动画」里的[逐帧保真和可编辑骨架](export.md#spine)。下文的「外部格式交换」另用于交换外部 JSON 中能映射的字段。

在 Studio 的「外部格式交换」中选择外部 JSON，通过「检查可转换内容」查看缺失范围与逐项损失。导入是一项可撤销的文档事务。导出会下载第三方格式的 JSON。命令行和界面调用同一适配器。检查时生成的命令保存工程版本 `expectRevision` 和 SVG、观察画幅、资源的 `expectSourceFingerprint`。若提交时出现冲突，可重新检查当前工程后导入。

```powershell
node studio/interop-cli.mjs import cubism-cdi3 source.json artist.cdi3.json linked.json ranges.json
node studio/interop-cli.mjs export cubism-cdi3 linked.json display.cdi3.json
node studio/interop-cli.mjs import spine-4.2 source.json actor.json animation.json mapping.json
node studio/interop-cli.mjs export spine-4.2 animation.json portable.json
```

## 按路径和关键词操作资产

先用 `asset formats` 确认迁移方向，再用 `asset help 格式 import` 或 `asset help 格式 export` 获取这一步可用的字段和损失边界。用 `asset 文件` 查类型和数量，需要哪一行再查对应主题。选项可写成 JSON 文件、命令行内联对象，或通过 `--stdin` 传一份 JSON 对象。相对路径以运行命令的工作目录为准。以下示例从仓库根目录执行。

```powershell
node studio/cli.mjs asset formats export
node studio/cli.mjs asset help spine import
node studio/cli.mjs asset actor.json
node studio/cli.mjs asset actor.atlas sequences spark 2
node studio/cli.mjs asset actor.atlas sequences spark 2 2
node studio/cli.mjs asset plan source.json actor.json
node studio/cli.mjs asset import source.json actor.json scene.json
node studio/cli.mjs asset plan-export scene.json spine sequences spark
node studio/cli.mjs asset export scene.json auto actor-new.spine.json
```

`params`、`textures`、`sequences`、`clips`、`events` 和 `issues` 支持关键词。用 `-` 匹配全部。默认 5 行，最多 20 行。较长内容按回执字节提前结束，根据返回的 `next` 从下一行继续。图集与模型清单的 `issues` 用来查文件引用。导入用 `plan` 查冲突或实际映射，导出用 `plan-export` 查损失或拟写出的参数、贴图引用、序列、事件和片段。预演导出没有目标文件名，请指定格式。ZIP 在内存回读。Studio 的 `events` 返回条目原始秒数 `time`，已排入可触发层的片段另有主轴首次触发的 `first` 和层名 `layer`。

默认允许部分迁移。`ready` 表示可形成命令或目标文件。`issues` 是所有提示数，`matched` 只统计当前查询命中的行。设置 `{"requireClean":true}` 后，有迁移提示时预演返回 `ready:false`，正式写入拒绝创建文件。该选项也会拦住仅登记引用和格式边界说明，例如只保存显示信息的 cdi3。主动设为 `false` 跳过的映射可能不会报告损失，零提示也不能代替动作校样。完整演练见[水晶精灵转头与闭眼](examples/ai-look.md)。

```powershell
node studio/cli.mjs asset look.motion3.json params Voice
node studio/cli.mjs asset plan face.json look.motion3.json map.json issues Voice
node studio/cli.mjs asset plan face.json look.motion3.json map.json params Voice
node studio/cli.mjs asset import face.json look.motion3.json edit.json map.json
node studio/cli.mjs asset plan-export edit.json motion3 params Voice
'{"time":0.5}' | node studio/cli.mjs asset plan-export edit.json exp3 --stdin issues
node studio/cli.mjs asset export edit.json auto edited.motion3.json
node studio/cli.mjs asset export edit.json auto library.zip
```

- 例如 `map.json` 可写 `{"id":"mouth","map":{"Voice":"breath"}}`。预检只在内存执行。新命令只写入不存在的文件，并回读核对字节和格式。Studio 工程额外重开会话。运动效果仍需取样验收。旧版 `interop-cli.mjs` 保留显式格式、完整报告和原有写入行为。
- 识别 Studio 工程、Spine 4.2 JSON、图集文本、Cubism 可读 JSON 和 Studio 迁移 ZIP。输出 `auto` 按文件名识别，支持 `.spine.json`、`.motion3.json`、`.exp3.json`、`.cdi3.json`、`.physics3.json`、`.pose3.json`、`.bindings.json` 与 `.zip`。Spine 导出为引用外部图集的骨架数据，打包贴图仍走下文的 Studio 导出。
- 默认给 Spine 骨架查找同名 `.atlas` 或 `.atlas.txt`。可通过 `{"atlas":"textures/actor.atlas"}` 指定，或 `{"atlas":false}` 关闭。分页相对图集解析，禁止越出目录。查图集只读元数据和 PNG 文件头。导入图集用本机 Python 与 Pillow 解码 PNG，旋转、裁边、透明度和索引处理复用 Studio。无图集时继续使用 SVG 映射。
- 命令行 JSON 上限 96 MiB，迁移 ZIP 和关联 JSON 合计各限 64 MiB。图集文本上限 8 MiB，可含 256 页和 16384 个区域。每页 PNG 最多 64 MiB，单张最多 16777216 像素，分页和还原区域各自累计最多 67108864 像素。过大的素材先按角色或动作分包。专有二进制无法用这组命令导入。详见 [命令调用和回执实测](roadmap-evidence/asset-cli.json)。

### 只导出主轴直接参数键

```powershell
'{"main":true,"requireClean":true}' | node studio/cli.mjs asset plan-export studio/examples/crystal.svgrig.json motion3 --stdin clips
'{"main":true,"requireClean":true}' | node studio/cli.mjs asset export studio/examples/crystal.svgrig.json motion3 look.motion3.json --stdin
```

没有片段也可导出。显式 `main:true` 选择主轴参数直轨，不能再传 `id`。`motion3` 保留曲线、主轴循环和文本事件，`exp3` 取 `time` 指定的主轴秒数。原生轨的 `map` 只将 Studio 参数名改为外部 ID。参数数值单位需自行匹配。启用的混合层、滑块与驱动、物理结果、骨属性和材质不并入直接参数键，非文本事件数据也无法完整写入。回执会提示这些边界。如需保留可编辑的烘焙片段，先在工程内使用 `motion-bake`，再按 `id` 导出。

### 导出主轴混合表演

已知目标是眼前播出的参数和文字事件，可以不在原工程里新建片段。命令行的 `bake` 仅用于 `motion3`。完整练习见[水晶精灵混合表演](examples/ai-mixed.md)。

```powershell
$mix = '{"bake":true,"requireClean":true}'
$mix | node studio/cli.mjs asset plan-export edit.json motion3 --stdin
$mix | node studio/cli.mjs asset export edit.json auto full.motion3.json --stdin
'{"bake":{"from":1.4,"to":2.6,"channels":["yaw","blink"],"face":true}}' | node studio/cli.mjs asset plan-export edit.json motion3 --stdin events
```

- `bake:true` 取完整主轴一次，整段保留循环设置。也可给出对象，`from`、`to` 为主轴秒数，取闭区间，局部时间从零开始，选区不循环。主轴和启用图层按实际正反向、循环、事件阈值及同帧顺序带出触发的时间和文本。复制相邻闭区间时注意交界的同一条事件。
- 默认选主轴、重叠图层和滑块片段的参数轨，加上参数驱动与摆链的输出。可用 `channels` 指定原生参数子集。烘焙采用实际权重、淡入淡出、眼口效果和物理参数结果。调过的骨、材质等直接属性、声音、事件的结构化负载不能随曲线完整迁移。请另存原工程，目标端避免再次施加相同驱动。
- 默认保留原生参数名和单位。`face:true` 按已知别名反算标准 ID、量程和方向。共用的闭眼量会生成两条相同开眼曲线，未再叠加 Model 口型或眨眼。外层 `map` 为指定参数单独改名，不自动换算单位。带 `repeat` 的参数需要原生跨界插值，导出时请用 `channels` 选其他通道。
- `fps` 默认 60，范围为大于 0 且不超过 240。另加求解器检查点、键和阶跃两侧保护点。用干净的参数工程重读实际 JSON，与源主轴在采样点及每段的四分点、中点、四分之三点比较。`tolerance` 默认 0.001，按原生参数单位。未达精度会补采，回执给出首次及最终误差、检查次数、最坏参数和主轴时刻。单次最多 65534 个采样时刻、1048576 个参数值、10000 个事件，补采最多 10 轮且合计不超过 4096 个时刻。超限请分段，有限取样不保证所有时刻无误差。

## Cubism 5 使用的 cdi3 显示信息

读取和写出 Version 3 的 Parameters、ParameterGroups、Parts。已有原生参数按 ID 更新显示名。只有原始显示信息时，新 ID 保留在显示元数据中，候选 ID 列在 requiresRanges，用户可给出有依据的 min、max、default。原生源工程保存数值范围、变形和绑定。cdi3 的公开规范围绕显示信息，原始参数范围可以从 Cubism Core 读取。本适配器未集成 Core、moc3 二进制和 cmo3 编辑工程。参数动作走下方独立导入入口。 [Live2D 显示信息手册](https://docs.live2d.com/en/cubism-sdk-manual/cdi3json/)

```json
{"parameters":{"ParamAngleX":{"min":-30,"max":30,"default":0,"unit":"°"}}}
```

cdi3 中有直接成员的组会加入 Studio 参数列表。空组、嵌套关系和未映射 ID 保留在显示元数据，Studio 筛选器按平级组呈现。原有同名分组冲突时保留工程设置并写入报告。别名关联不会改掉现有参数的中文标签。可设置 `importGroups:false` 关闭导入分组，或明确设置 `useStandardRanges:true` 为认识的标准 ID 建立建议范围。自定义范围需另行提供。

## 本机编辑器与参数快照

选择「Cubism 参数快照或本机 Editor」。可以打开以前生成的 `.bindings.json`，或主动点击「连接并读取参数」。此功能只连接本机回环地址，默认端口 22033。需由用户在外部编辑器中打开自己的模型并批准连接。先预览数值和损失清单，再导入。选择保存原始快照可以留存未合并的两侧眼睛和关键形的参数位置。只用本产品时不需要外部编辑器。

- 使用 RegisterPlugin 注册当前连接，GetIsApproval 确认授权，再用 GetCurrentModelUID、GetParameters、GetParameterGroups 和 GetParameterValues 读取。读取结束核对模型没有切换并关闭连接。没有写参数、保存文件或修改偏好的远程操作。令牌不会写入工程、快照、磁盘设置或日志。参考 [Editor 连接](https://docs.live2d.com/en/cubism-editor-manual/external-application-integration-api/)和[函数表](https://docs.live2d.com/en/cubism-editor-manual/external-application-integration-api-list/)。
- 载入的姿态默认保存为书签，当前已有参数的姿态保持不变。可指定 `{"applyPose":true,"bookmark":"initial"}` 同步应用并指定书签 ID。Keyform 的一维键值供绑定参考，无法据此还原原画变形器、绘制顺序、蒙皮或关键形的网格坐标。
- 有权读取外部模型的宿主可调用 [hostBindings](cubism-bindings.mjs)。传入参数数组对象和可选 cdi3，返回独立的数值快照。宿主可使用 `readMocBindings(file, open, display)`，open 接收 ArrayBuffer 并返回含 model 和 close() 的句柄。转换器复制数组，无论转换成功或失败均释放句柄。没有内置二进制解码器，不安装或下载 Cubism Core。
- 本地测试覆盖模拟连接、拒绝、取消、断线、切换模型、双眼合并及数组生命周期。真实官方 Editor、已授权的外部读取器、.moc3 和 .cmo3 文件尚待验收。集成外部软件前请按使用场景核对[授权条款](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html)。

```powershell
node studio/interop-cli.mjs import cubism-bindings start.json model.bindings.json with-pose.json
node studio/interop-cli.mjs export cubism-bindings with-pose.json current.bindings.json
```

## 按清单批量迁移

在「外部格式交换」选择「Cubism 清单目录或迁移 ZIP」。选取项目目录，多个模型可在映射选项指定 `modelFile`。只读取清单及其相对路径引用的 JSON，绝对路径、网址和越出清单目录的路径会被拒绝。动作组和表情分别建立片段，已有同名片段保留，新增 ID 添加数字后缀。`prefix` 可指定 ID 前缀。每个文件独立报告缺失、损失和未绑定曲线，实际写入共享一次撤销。清单内的动作淡变覆盖动作文件值，映射选项优先级最高。自动识别 EyeBlink 与 LipSync 组。贴图、二进制、声音、未转换的附属文件会列入报告。

```powershell
node studio/interop-cli.mjs import cubism-model3 start.json person.model3.json converted.json mapping.json
node studio/interop-cli.mjs export cubism-assets converted.json exported.zip
node studio/interop-cli.mjs import cubism-model3 start.json exported.zip restored.json
```

已有模板会沿用稳定参数通道，空白工程则按自有迁移包的通道和量程恢复参数。换角色时，可先用 `asset plan 空白.json 角色.zip params` 确认动作、分组和物理输入的对应关系。参见[空白工程恢复分组和耳坠摆动](examples/ai-cubism-channels.md)。

导出的独立迁移 ZIP 含 `assets.json`、`parameters.json`、cdi3、可转换的 motion3 与 exp3、可选的 pose3 与 physics3、`report.json`。索引使用 Studio 格式保存片段顺序、原 ID、标签及参数换算。可按 `ids` 选择片段。未提供模型二进制、原画绑定、整部视频、音频和编辑器工程。迁移资产或本机调用其他软件之前，请确认相应的作品和工具授权。参考 [model3 规范](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/model3.json.md)。

表情片段在自有索引中分别保存 `Duration` 和按需生成的 `TimeKeys`。对照 `asset 角色.zip clips` 的片长与键数，再用 `ai` 调整局部时间键，见[一瞥与停留的两轮交接](examples/ai-cubism-expression.md)。独立 exp3 仍只输出所选时刻的静态值。

## 姿态切换 pose3

「Cubism 部件切换 pose3」可单独读写。外部清单或 Studio 迁移 ZIP 引用 Pose 时，先建立[原生切换组](部件切换.md)，随后转换动作。可先提供自己的 SVG，只读取有权使用的 JSON。无须安装 Core 或加载二进制模型。

```json
{
  "map": {"PartA":"张手", "PartB":"握拳", "PartAEdge":"张手袖口"},
  "parts": {"PartA":"handA", "PartB":"handB", "PartAEdge":"borderA"}
}
```

- `map` 将原部件 ID 对应到本机透明度参数名，需为非循环 0 到 1 范围。缺少时创建参数。第一件和它的跟随件默认显示。已存在参数保留原始值。`parts` 指定要接入的 SVG 对象，或显式用 `bindParts:true` 绑定同名绘片。没有目标时保留参数，在报告的 unbound 中列出。已有其他透明度控制时会报告冲突。重复分组和少于两个主件的组需要先调整。
- 读取 motion3 时，只有各个阶跃时刻恰好一个主件为 1、其余为 0、Link 未单独改动时，才用 Studio 的线性过渡生成普通参数键。缺失的主件取 0。省略 FadeInTime 时，Studio 按 0.5 秒处理并提示。可用 `poseFade` 指定秒数，`poseKeys:false` 保留原始曲线。含连续值、多个主件同时可见、跟随件有独立动作时保留已映射原轨并提示。
- 导出时对照整组重算值。没有修改的切换键还原原始 PartOpacity 阶跃，不重复写派生的跟随轨。已改动的键按当前轨输出，复核接收端的过渡处理。标准 pose3 只有一个过渡秒数，默认用第一组的值。Studio 的 ZIP 在独立索引里保存各组自己的秒数、组名和参数映射。ZIP 没有携带绘片，跨稿需重新指定 `parts`。
- 静态分组和时间轴迁移不要求相同的物理引擎。Studio 采用明确的起止时刻和线性权重，官方框架依据上次部件透明度更新。极短切换、重复中断和不同绘序应在目标软件核查。参考 [pose3 格式](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/pose3.json.md) 和 [Pose 说明](https://docs.live2d.com/en/cubism-sdk-manual/pose/)。

```powershell
node studio/interop-cli.mjs import cubism-pose3 source.json arms.pose3.json linked.json binding.json
node studio/interop-cli.mjs export cubism-pose3 linked.json parts.pose3.json
```

## 自有迁移包中的原生摆链

Studio 迁移 ZIP 在 `assets.json` 里保留原生摆链，按稳定通道连接参数。可用 `asset 角色.zip params assets.json` 只看混合控制、输入和输出。若同包还有标准物理副本，Studio 优先采用原生记录。要检查单独改过的副本，请按 physics3 导入。旧包继续走下方近似换算。见[耳坠摆幅、单轴串联和动态风的交接实测](examples/ai-cubism-physics.md)。

## 可选的 physics3 换算

选择「Cubism 物理 physics3（近似）」导入或导出，CLI 格式为 `cubism-physics3`。清单目录和 Studio 迁移包同样支持 physics3。请先匹配输入和输出参数，使用同一套 `map` 选项。报告列出生成的二维摆链、每段数值和丢失的项目。没有输入、反馈到自身、目标被其他轨道驱动或重名时跳过整链。缺某一路输出可保留其余各路。导入后用「多段摆链与发饰跟随」试放、调参和复位。

映射保留段长与分段顺序，在小角度附近按半径和响应延迟估算固有频率，由参考帧率下的速度衰减估算阻尼。相对角用弧度与度换算，位置使用静止点位移。零延迟、非对称归一化、斜向重力、不同组风力、偏置输出、大角度、惯性和限角需复核。Studio 主求解器仍使用固定 120 Hz。导入与导出是制作起点，不保证两个不同求解器逐帧相同。参照 [physics3 规范](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/physics3.json.md)和[物理设置手册](https://docs.live2d.com/en/cubism-editor-manual/physics-operation/)。

## Cubism 动作和表情

编辑器「外部格式交换」中选择 Cubism 动作 motion3 或表情 exp3，选择 JSON 后先点「检查可转换内容」。命令行同样使用 `interop-cli.mjs import`，格式标记为 `cubism-motion3` 或 `cubism-exp3`。映射选项示例如下。

```json
{"id":"turnTake","map":{"ParamAngleX":{"target":"yaw","source":[-30,30],"range":[-1,1]},"ParamEyeLOpen":{"target":"blink","source":[0,1],"invert":true}},"layer":"turnLayer","start":0}
```

优先匹配当前工程的同名参数。未匹配时尝试常用标准 ID 的别名和范围，自动换算角度与开闭眼方向。检查报告中的 gain 与 origin，改用明确的 source、range、invert 或 gain、offset 可以覆盖换算。字符串映射只改 ID，false 跳过该参数，auto 设为 false 可关闭自动匹配。两只眼自动映射到同一个 blink 时取平均，导出保留两条曲线。独立控制双眼需映射到两个不同参数。

省略 layer 时只导入片段。指定 layer 时片段须能放入主轴。时间轴可以修改每轨混合和淡变，淡入、淡出重叠时两者相乘。支持线性、贝塞尔、保持及反向保持。同值端点的起伏分段存储。Model 的 EyeBlink 和 LipSync 通过 groups 指定成员，PartOpacity 需要映射到能驱动部件的参数。UserData 进入事件轨。exp3 支持 Overwrite、Add 和 Multiply，时长用 duration 指定。导出时选相应格式和片段，表情只保存静态值。未能映射或导出的项见损失报告。这里处理可读 JSON，自有播放器不加载专有 SDK。真实官方工程另行验收。参考 [motion3 文件规范](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/motion3.json.md) 和 [Cubism 表情说明](https://docs.live2d.com/en/cubism-sdk-manual/expression/)。

### 编辑眨眼和口型后回写

1. 选取 `motion3` 动作，按原模型的成员指定映射。下面示例将口型同时映射到默认张嘴参数和自定义呼吸参数。

   ```json
   {"id":"piece","groups":{"LipSync":["ParamMouthOpenY","Voice"]},"map":{"Voice":{"target":"breath","gain":0.5,"offset":0.25}}}
   ```

2. 保留原组驱动时，写出一条 Model 曲线。单独编辑从组生成的一只眼睛、嘴形或它的淡变后，导出会自动拆分该组。其他组仍共用原曲线。需要所有成员都成为独立 Parameter 曲线时，在导出选项写 `{"id":"piece","splitEffects":true}`。报告的 `independentEffects` 和 `composed` 列出拆分的组、叠加的参数与输出键数。Studio 迁移 ZIP 同时保存默认与自定义组，遇到同名异组时按片段保存成员，重开时手工指定的 `groups` 仍优先。
3. 选取 `exp3` 并填写 `{"id":"piece","time":0.35}`，可在 0.35 秒提取静态表情。动作的开眼乘法和口型加法按外部参数坐标合成，保留原始反向换算。取样发生在片段与通道淡变之前，不含主轴其他层。exp3 支持整体淡变，逐轨淡变与时间变化会在报告中提示。

拆分时，原先已有独立动作的成员需要合成两条曲线。合成按两轨关键时刻和阶跃两侧分段，自适应细分贝塞尔曲线，区间内五个探针的误差目标为参数全幅的百万分之一。探针验证无法保证任意时刻达到相同精度。达到细分上限或超出目标参数范围时给出警告，限幅可能改变淡变中的姿态。对照数据见 [数值回归](roadmap-evidence/cubism-effects.json)。未覆盖官方编辑器和专有模型二进制验收。

## Spine 4.2 骨架与时间轴

输入需带 4.2 版本号。导入支持单根的常规父子骨、局部位置与旋转、单骨刚性 region、加权与非加权 mesh 附件及 Deform 变形键、换装槽位、位移与旋转轨道、离散附件键。原点默认 [0,0]，可在映射中指定 SVG 根用户坐标的放置原点。适配器翻转 Y 轴和角度符号。零长度设置骨在原生工程中有 1 单位编辑手柄，未经改动时导回原长度。已注册的源 SVG 部件必须位于应有的静止位置。图集替代图形的对齐属于输入条件。

```json
{"origin":[320,420],"skin":"default","attachments":{"head-slot":{"head":"face-vector"}},"animation":"turn"}
```

设置姿态可保留非等比缩放、镜像、双轴剪切和仅继承平移。偏角及伸缩动画写到“骨、附件与绘序属性帧 → 翻面投影”，可以过零。静止姿态需要可逆，不能建立绑定的骨链会被列出。直接骨属性中的平移、角度与伸缩也可按设置姿态换算。与参数驱动重叠的同轴动画需要先合并。迁移的参数、变形及翻面轨用单精度时间边界取样，编辑时保留作者写的十进制秒数。

槽位初始亮色、暗色、透明度以及 rgb、rgba、rgb2、rgba2、alpha 动画可以在明暗色面板逐通道修改。回写使用 RGB 或 RGB2 加独立 Alpha 轨。八位颜色将舍入，连续与保持混合的键会在跳变前补点。普通、相加、滤色和正片叠底使用部件合成，相加映射到相加发光和覆盖率相加。透明底上的混合结果仍须实图复核。直接附件键从首键开始覆盖该时间轴的换装阈值。动态绘序要求附件同属一个 SVG 父级，同一槽的备选附件保持相邻。初始绘序由槽位顺序决定，原 SVG 子树不改动。

导出完整主轴可单独启用 `{"animation":"take","bake":{"orders":true}}`，或同时指定 `deforms:true`。绘序按实际淡入淡出权重、变速和循环切换，`asset 工程.json clips` 可查 `orderKeys` 和 `deformKeys`。若反放边界需要延迟到相邻单精度时刻，先用 `asset plan-export` 核对 `snapSteps:true` 的偏移。会吞掉瞬时姿态、改变事件先后或改变固定裁剪范围时拒绝合入绘序。详见[护腕换层与裁剪回读](examples/ai-bake-orders.md)。

导入会为支持的轨道生成参数、骨骼驱动和命名片段。在空主时间轴上，第一条可执行片段默认可直接播放。使用 `"animation":false` 仅加入命名片段。Spine 4.2 的三次曲线按官方读取器使用的十个线段转换为原生曲线键，以复现运行时播放。导出原生三次曲线时写入绝对时间和值控制点，外部运行时会执行自身的曲线近似。

导出通过已保存的区域信息或选项 `regions` 对接外部图集。例如 `{"regions":{"face-vector":{"path":"art/face","width":220,"height":196,"x":3,"y":7}}}`。完整、仅平移、定长随镜像、定长不翻面和世界轴向拉伸这五种模式按 `transform` 与 `inherit` 两个字段兼容导出。可选读取器 4.2.22 和 4.2.121 各检验了 2,520 组原始或导回矩阵。其他继承、复杂约束和混合层需检查转换报告。默认保留选定皮肤。如需额外皮肤，可在上述选项增加 `{"skinAttachments":{"red":{"head-slot":{"head":"face-red-vector"}}}}`。每个额外选项需在同一槽位中单独指定已对齐的 SVG ID。某个键只存在于衣装时，原生默认态为空，导出不会生成虚构贴图。导入后可以组合套装，原映射未改时可按皮肤名导回。转换报告逐项列出检查到的未映射内容。[Spine JSON 格式](https://esotericsoftware.com/spine-json-format) [4.2 读取器](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/spine-ts/spine-core/src/SkeletonJson.ts)

### 单骨和双骨 IK

[IK 约束](https://esotericsoftware.com/spine-ik-constraints)导入后，在“骨骼约束”编辑目标骨与初始权重，单骨可拉伸或压缩，双骨可改弯曲方向、软伸直距离和拉伸。双骨初始使用轴线求解。允许等比开关、按衣装启用及混合约束顺序。动画写入可编辑的约束属性帧。弯曲方向和长度开关按键保持，混合权重与软伸直可分时插值。严格正值的轴向缩放先作用于骨链，穿过零的翻面投影在约束后处理。

导回需要无动态偏移的目标骨原点。世界固定点、保面积、动态等比等没有直接对应的控制会列入交换报告，请先烘焙相应骨链。[矩阵核对](roadmap-evidence/ik-migration.json)只涵盖默认皮肤启用的 IK 骨与目标骨。路径、变换、蒙皮和颜色分别检验。

### 可编辑的三次路径

对照[路径附件](https://esotericsoftware.com/spine-paths)和[路径约束](https://esotericsoftware.com/spine-path-constraints)，导入基础皮肤槽位上的三次曲线、首尾手柄、开闭环、静止分段长、逐点骨权重及分骨 Deform。进入「参数形状、骨骼与附件」的约束条目，展开「沿 SVG 路径放置骨骼」。勾选「舞台拖点写入当前路径帧」可以修改本帧的形状。位置、间距、旋转和横纵位移的影响量各自成轨。百分比位置在编辑器中用 0 到 100 表示，导出后 12 对应 0.12。

对外交换优先保留原来的采样和端点。自建工程可以用连续弧长和逐骨继承，导出时会提示采样或排布差异。多条约束共用一个槽位、切换路径附件、无旋转或带参数驱动的原生路径需拆开或烘焙。衣装约束记录 `requireActiveBones`，只在相关骨均已穿戴时运行，原生普通约束默认会补全依赖。

[数值记录](roadmap-evidence/path-migration.json)涵盖 192 组自建路径、Vine、Stretchyman 与 Mix-and-match。4.2.22 读取器直接读取 Stretchyman 会忽略 8 根骨的 `inherit`，最大分量差 27.36。只在旧读取器的测量副本中补 `transform` 后降到 0.000068 以内。4.2.121 直接读取原文件通过相同门槛。图片、网格着色及其他版本需分别检验。编辑器、播放器和自有测试都可以脱离外部读取器使用。

### 分轴变换

[变换约束](https://esotericsoftware.com/spine-transform-constraints)会写入「分轴跟随与反向联动」。可调整受控骨组、偏移、负向跟随、绝对与相对叠加、按套装启用和六个独立动画权重。局部旋转保留整圈，世界角沿较短方向转动。外部的局部绝对缩放启用「输出轴长比」，表示把混合后的轴长除以原轴长。原生默认按实际长度跟随，非单位轴导出时需要复核此差异。导回总权重与各轴权重同时变化的轨道时，按它们的乘积补采样点。没有一一对应的参数或轴会在转换报告中列出。

默认保留剪切权重曲线。4.2.22 的读取器在直线和保持轨上沿用首个剪切权重，4.2.121 按键插值。仅在需要复现前者的播放结果时勾选「按 4.2.22 保持首个剪切权重」，或在导入选项设置 `{"transformShear":"first"}`。此时后续剪切权重键不进入新工程，保留源文件可按默认方式重新导入。没有真实贴图参与的[独立矩阵对照](roadmap-evidence/transform-migration.json)列出公开样本和自建样本的版本差异。

外部时刻按单精度求值。例如键写为 0.55 秒，实际边界约为 0.5500000119 秒。编辑器停在该键时使用可播放边界，连续播放仍遵守输入时间。重打或删除同一边界的键会定位到原键，导回保留原秒数。片段末尾如有向上取整的边界，会把结尾延至该边界。

### 骨物理设置、共享动画与复位

在「外部格式交换」选 Spine 4.2，导入[飘带与可选挂件](test_interop_physics.json)。在「建模类别」选骨骼约束并展开「骨骼物理与惯性」。将飘带刚度调到 415、速度保留率改为 0.56，导出外部 JSON 再导入即可复核。Studio 本身不需外部 SDK。

- 保留约束顺序、骨、条件皮肤、参考尺寸、五个响应轴、输入速度上限、步率和七组数值轨。参考尺寸用于转换世界风与重力。按通道启用的全局键在工程内分到各部件，改动其中一件会在导回时拆成具名轨。共同复位与单独复位可同时存在，原生复位序号只在变化时输出。
- 贝塞尔在 Studio 中按十段展开。未改动的物理轨会保留原曲线控制点，手改后按当前键回写。全局与具名数值轨冲突时优先保留具名轨，并在报告中列出。世界坐标附加力与风或重力相加。骨空间附加力、纵向伸缩、非标准跟随点和循环预热可在 Studio 中烘焙到约束后姿态。跨软件播放此类效果可另用[成片保真输出](export.md#spine)。
- Studio [离散弹簧](modeling.md#按刚度与速度保留率调节)独立计算姿态。频率与阻尼比工程按弹簧系数和速度衰减近似换算。参考 [Spine 物理约束](https://esotericsoftware.com/spine-physics-constraints)。目标应用的积分时钟、旋转和剪切等效果需要到目标端检查。
- [实测记录](roadmap-evidence/physics-migration.json)涵盖三段动作、两种穿戴和 546 帧。本机 4.2.121 读取器对原文件与回写文件的 1,638 个矩阵和 9,555 个属性值全部一致。Studio 与该读取器在标准步长下的根骨位移峰差为 0.08914 以内，串联旋转骨未据此判为等同。改变复位执行顺序与步长仍会产生差异。4.2.22 读取器忽略了本例全部物理轨。

```powershell
node --test test_interop_physics.mjs
python -B -X utf8 -m unittest test_interop_ui
node interop-reader-physics.mjs 本机读取器路径/spine-core.js
```

最后一条为可选复核，只传入本机已有且可信任的读取器。

## 复核

Spine 4.2 事件定义和片段事件键可以双向转换。保留同一时刻的多个键、没有参数轨道的纯事件片段，以及整数、浮点数、字符串、音频路径、音量和立体声平衡。音频文件需要另行提供；Studio 订阅者收到路径和数值。对未给出的音量和声像，锁定的 4.2.22 读取器在事件键中分别使用 1 和 0。UI 和命令行均会按具体事件键列出无法导出的嵌套 JSON 字段、逐键音频路径冲突和独立键 ID 的重建。可编辑的同名主轴与源片段若有不同事件，导出报告说明所采用的主轴。[Spine 事件格式](https://esotericsoftware.com/spine-json-format/#Events) · [锁定的读取器](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/spine-ts/spine-core/src/SkeletonJson.ts)

- `node --test studio/test_interop.mjs` 检查元数据往返、坐标换算、两骨世界姿态、曲线、附件切换和保存后的撤销。
- 在 `test_interop_official.py` 的独立构造用例中，官方 Core 4.2.22 读取原文件与导出文件并执行 4 个事件键，时间、名称、同刻键的次序与有效载荷逐项相同，Studio 的回放查询也得到同一结果。
- `node --test studio/test_project.mjs` 通过独立 CLI 进程检查同一版本的几何、画幅、资源字节及解码类型分支，核对草案与实际提交、另存重开、撤销重做，以及非零中立值在骨骼和叠加片段中的结果。源指纹包含资源 URI、SHA-256 和 MIME。使用旧指纹的候选文件需要重新提取。旧工程中的人工决定可保留，在「结构分析与局部确认」复核相应部件即可继续绑定。
- 在 studio 目录运行 `python -m unittest test_interop_ui` 可经离线编辑器实际选择 cdi3 文件、检查候选、导入、下载导出文件并撤销。
- `python studio/test_interop_official.py --online` 下载并校验固定 SHA-256 的官方样例，以及固定 SHA-512 的官方 npm 读取器。第三方材料保存在临时目录。也可用 `--assets DIR` 提供同内容文件。Hiyori 的 70 项参数、12 个组和 26 个部件的显示数据逐字段相等。没有另给范围，70 项均列为待提供。 [固定 Hiyori 数据](https://github.com/Live2D/CubismWebSamples/blob/b1de66b0b1f1cb881d95fb6158622aeb6a2827bd/Samples/Resources/Hiyori/Hiyori.cdi3.json)
- 官方 coin 案例转换了 7 根骨、6 个槽、7 个 region 和 1 个片段。官方 Spine Core 4.2.22 独立读取原始和导出的文件。在 732 个采样点与原生求值对照，世界矩阵分量最大误差为 0.0000147。另一个三骨样例覆盖大角度剪切、负比例、双轴偏转和仅平移继承，141 刻最大误差 0.00000125。这个检查用矩形登记区域 ID，覆盖引用和尺寸。初始颜色、明暗色、混合模式、4,392 次附件选择和 732 次绘序检查通过，导出颜色误差小于半个 8 位色阶。裁剪随当前绘序变化，28,548 个顶点最大位置误差低于 0.000014。完整原始纹理画面和 Spine 商业编辑器打开的结果未验收。 [固定 coin 数据](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/examples/coin/export/coin-pro.json)

### Spine 挂点、碰撞边界与裁剪

导入 point、boundingbox 和 clipping 时，每个选项用一个空组保留槽顺序与切换条件，无需为几何附件提供 PNG。可在原生附件中编辑挂点位置和方向、边界与裁剪结束槽，按边界轨改动单骨或多骨顶点。加权边界使用绑定姿态，支持逐骨修形。改动后按原关联写回。报告的 geometry 为原生附件数，裁剪包含一条边界和一个裁剪规则。bounds 为边界动画轨数。

本机的逆向裁剪、与原槽脱离的自由边界等超出该映射范围，导出前请查看 losses。两骨测试在修改挂点及裁剪关键帧前后各校验 141 个时刻、1,269 个位置，误差均低于 0.000001。详见[独立读取器记录](roadmap-evidence/spine-geometry-4222.json)和 [Spine 裁剪语义](https://esotericsoftware.com/spine-clipping)。

### 不同衣装共用网格

按 [皮肤骨骼](https://en.esotericsoftware.com/spine-skins) 的归属表导入专属骨和共享骨。有对应映射的衣装以及纯骨衣装进入套装面板。同一插槽默认按原始选项匹配，后穿优先。单件可改专属骨 ID，保存后按当前归属导回。若强制选用带专属骨的皮肤作为基础，骨骼按常驻处理并列入报告。[34 皮肤对照](roadmap-evidence/spine-outfits-4222.json)核对设置姿态的启停和附件名，范围见报告中的 scope。

读取 4.2 的 `linkedmesh` 或带 `parent` 的 `mesh`，同槽位跨皮肤查找主件，省略 `skin` 时使用 default。可先声明链接，后声明主件。采用 [Spine 共享网格](https://esotericsoftware.com/spine-meshes#Linked-meshes)的两种动画方式。原生主蒙皮保存一份拓扑、绑定点与权重，`timelines` 默认为 true。设为 false 时，链接在[共享材质](modeling.md#链接材质与随骨附件)中开启独立修形，可在「网格修形」直接选该材质 ID 改分骨修正。改主件权重后两者都会更新。若要独立改权重，点「解除链接并复制蒙皮」。[拆分数值对照](roadmap-evidence/skin-detach.json)包含独立和继承两类修形，拓扑未变时沿用原始点序与 UV，重划后根据材质边界重新计算。

使用分件 PNG 或图集时自动计算两份材质的 UV 范围。使用原始 SVG 时可同时给出两者的 `meshBounds`，也可按源图已对齐的位置采样。因两份原图分辨率不同而改变采样尺寸时，应保持主件的最终位置。导出按现有主件关系与独立修形开关重建 JSON，图集包预览对每件衣装显示主件三角形。表面链接必须直接指向同槽位的主网格。链式、循环、缺失的主件和冲突的独立轨道都在报告中指明。

[数值对照](roadmap-evidence/spine-links-4222.json)包含两类输入。原创三套护腕、三段动作分别测试修改前和修改后。[冻结的公开三皮肤骨架](https://github.com/EsotericSoftware/spine-runtimes/blob/5cb78e77d3711ddcd80c7bd043bb11cf70fcc88c/examples/goblins/export/goblins-pro.json)只用坐标、时刻、槽位和附件名，不使用角色美术。对照脚本使用单独提供的本机读取器，制作、播放和导入导出均可独立运行。

```powershell
cd studio
node --test test_studio_linked_deform.mjs test_interop_links.mjs
python -X utf8 -m unittest test_linked_deform_browser test_interop_links_browser
node interop-reader-mesh.mjs spine-core.js --links
node interop-reader-skins.mjs spine-core.js goblins-pro.json
```

### Spine 网格与分骨修正

若只修一个姿态，先用 `ai 工程 weights` 查画布落点的权重、主轴修形键和当前片段的局部时刻。`weights.deform` 可以对指定骨的已有 Deform 键施加画布位移。原生新增的多材料加法层可按[护腕、握刀与三层袖口](examples/ai-weight-deform.md)返修。

需要在别处重用当前修形时，可以用 `ai 工程 do` 的 `ops` 提交 `{"op":"motion-bake","id":"cuff","deforms":["blue"],"from":0.2,"to":0.65}`。新片段保留逐骨修正和原拓扑，原动作层继续播放。用 `asset plan-export 工程 spine` 或 `asset export 工程 spine 新文件` 时，`{"animation":"take","bake":{"deforms":["blue"],"tolerance":0.00015}}` 会将选定槽位网格的混合结果合入完整主轴。指定网格缺少可导出的槽位会拒写。其他未合入的通道和层内事件见 `issues`。单精度时刻若需显式对齐，可预演 `snapSteps:true` 并核对两套时钟的差异。详见[独立片段、混合修形与回读校样](examples/ai-bake-deforms.md)。

使用对齐过的 SVG 部件时可以沿用 attachments 和 skinAttachments。若部件是原始贴图矩形，给出该部件自身坐标系内的 [左，上，宽，高]，如 `{"meshBounds":{"band":[0,0,80,40]}}`。导入会用 UV 在材质上定位，并保留每根骨的独立绑定位置、权重和变形差值。改拓扑后用材质范围重建外轮廓和 UV，超出范围、缺少骨或无效三角形会被列出。

在「骨、附件与绘序属性帧」选主轴或指定片段，选择 offsets 轨和一个变形键。作用范围默认「整个顶点」，也能单独调整某根骨的修正值。主轴与同名片段同时存在时优先导出主轴，若变形或事件不一致会提示替换。导入时用 `{"animation":false}` 可将动作全部保留在命名片段中单独编辑。

[官方读取器比对](roadmap-evidence/spine-mesh-4222.json)采用原创建模样本。使用本机已获准的官方 4.2.22 IIFE 文件运行 `node interop-reader-mesh.mjs 读取器文件`，两套装、三动作、每秒 120 格含末帧。另用 `python -X utf8 -m unittest test_interop_mesh_browser` 检查界面导入、修改、重新导出和撤销。逐骨偏移是 Studio 内部的局部差值。写回时换算到各骨的自身空间，并重新编码压缩起点。

「在面中心细分」、沿边插点和「保形加密」生成的插值点，导出时会展开为普通加权点。导出器按每根骨对各来源点的实际份额计算新的绑定点，并对每个 Deform 键做同样的换算。原生工程仍保留插值规则。再次导入 Spine 文件时，这些点可独立修形。线性蒙皮、逐骨偏移和共享网格的结果见[细分对照](roadmap-evidence/spine-refinements.json)，关节矫正、Glue 和二次防翻需另行检查。

### 从分件图片或原始图集建立部件

「外部格式交换」选 Spine 4.2，选择骨架 JSON，再多选所有分件 PNG，或者一个 .atlas 与它引用的全部 PNG 分页。检查报告中的 images、meshes、deforms 和 losses。显式 SVG ID 映射优先。图片按 path、name、附件键顺序查找，文件名有歧义时请单独提供映射。导入前设定原点，例如 `{"origin":[320,420]}`。可撤销的事务同时建立图像资源、部件、蒙皮和动作，不覆盖现有不同的同名资源。

支持现代 bounds 与 offsets、旧式 xy 与 size、offset 与 orig、直角旋转、按下边缘还原透明裁边，以及标记为 pma 的预乘图集。同名序列可按非负且唯一的 index 编号读取，允许散布在不同分页。用 [官方图集格式](https://en.esotericsoftware.com/spine-atlas-format) 对照。未带 PNG 的图片映射不能自动推断资源内容。

读取图集时直接提取图像的原始通道，避免画布在解码时多做一次预乘。预乘图在最初量化时丢失的颜色精度无法还原。浏览器缺少原生 VideoFrame 或 CompressionStream 时，仍可导入，并提示透明边可能有色差。[低透明度复测](roadmap-evidence/spine-atlas-alpha.json)采用断网 Chrome 和独立的 PNG 字节解码。

「导出 Spine 原动作与贴图 ZIP」适用于每个图像附件都绑定工程 PNG 的项目。压缩包内 skeleton.json 保留可映射的命名动作和事件，skeleton.atlas 引用重新排布的分页，sources 保存分件，uv-preview.html 检查 UV 和三角形，exchange-report.json 列出未映射项。可通过映射选项 atlasSize、pma 配置最大页边长及预乘。复核时把压缩包解压，重新选取 skeleton.json、skeleton.atlas 和 images 中的所有分页。外部音效文件不会自动复制。

### Spine 附件序列

在「外部格式交换」选 Spine 4.2，载入骨架和全部原始序列 PNG 或图集。检查报告的 sequences 栏，核对成功展开的附件数、图片帧数和换帧键数。导入时保留设置姿态的附件名，其余帧以附件名加补零后的编号建立插槽选项。比如 band 从 2 开始、2 位数字、setup 为 1，则设置帧使用 band，另三帧使用 band02、band04 和 band05。手工映射 SVG 时，以这几个选项名登记到 attachments 或 skinAttachments。

导入[七种序列播放模式](https://en.esotericsoftware.com/spine-keys#Sequence-keys)时按片段时钟展开，保留原换槽、隐藏及恢复键。主网格的其他帧共用权重。原本有独立 Deform 的链接帧分别保留修形轨。改动作时可直接编辑对应的附件选择键。无法唯一匹配的跨皮肤同名附件、缺图、错误时钟或超长展开会写入报告。

在原生「附件插槽」里选择「排列序列帧」后保存，可导出单次、循环、往返及各自的反向播放。直接附件键从首个时刻起接管。导回 JSON 使用普通附件、链接网格和附件切换键，原序列设置与变速关系已展开，延长片段后不会自动追加新一轮。见[序列实测和复验命令](roadmap-evidence/spine-sequences.json)。
