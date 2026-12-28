# 表情、录音口型与有声导出

打开鼠耳对话工程后，点击播放可以听到“看这里，眨眨眼”。编辑器的「表情与录音口型」负责选择参数、保存表情、配置混合层、导入本地 WAV 和生成口型。展开「时间轴与关键帧」，选择录音片段与张口参数，可以拖动生成的关键帧并修改其切线。工程同时保存可编辑 SVG、绑定、参数关键帧、原声字节、生成设置、撤销与重做记录。[可编辑工程](examples/performance-evidence/mouse-speech.svgrig.json) · [正常语音 MP4](examples/performance-evidence/speech.mp4) · [正放与倒放叠加回归](examples/performance-evidence/speech-mix.mp4)

```powershell
node studio/cli.mjs pack studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话编辑器.html editor
node studio/cli.mjs pack studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话播放器.html player
python studio/performance_mouse.py ./另一个鼠耳对话工程.svgrig.json
node studio/performance-cli.mjs ./另一个鼠耳对话工程.svgrig.json studio/examples/performance-evidence/line.wav mouthOpen another .25
```

## AI 录制和口形配方

已有较长录制时，可以先[读场记并返修一段](录制返修.md)，用短回执查看失跟、空档、闭眼和表情峰值，回编后逐采样核对原片段。

从[巡夜猫的原生表演](头像制作.md)继续。在仓库根目录先生成 `cat.svgrig.json`，再录入示例动作得到 `act.svgrig.json`。以下示例叠加[合成录制](examples/face-take.json)、[口形时间表](examples/face-dialogue.csv)和一次眨眼。[配方](examples/face-recording.json)同时保留了原先的歪头表演。第一条只试算，第二条另存、生成编辑页和四个时刻的前后对照图。

```powershell
node studio/cli.mjs ai act.svgrig.json do studio/examples/face-recording.json --brief
node studio/cli.mjs ai act.svgrig.json do studio/examples/face-recording.json --brief --out line.svgrig.json --html line.html --sheet line.png
'{"ops":[{"op":"motion-key","clip":"talk","name":"open","time":1.88,"value":0.72}],"expect":[{"at":1.88,"values":{"open":0.72,"blink":1}}]}' | node studio/cli.mjs ai line.svgrig.json do - --brief --out edited.svgrig.json
'{"times":[1.88,3.3],"params":["blink","open","roll"]}' | node studio/cli.mjs ai edited.svgrig.json sample -
```

第三条只修改 `talk` 片段 1.88 秒处的开口键。片段从主轴 0 秒开始，所以这里的片段局部时刻和主轴一致。`expect` 和第四条的 `sample` 都使用主轴秒数。按上面的配方执行，1.88 秒闭眼量为 1，嘴形开合为 0.72，3.3 秒原来的歪头仍为 24°。控制表情的 `cues` 放在录制和口形之后，可在短时间内覆盖相同参数。

### 使用自己的素材

- 命令行的 `performance.recording.file` 读取 Studio 录制帧数组，每帧有递增的 `time` 和实际参数值 `pose`。默认匹配脸部通道。用 `channels:["yaw","gazeX"]` 限定轨道，或用 `channels:"all"` 选择首帧中已知的全部参数。录制含独立骨骼或惯性时可明确填 `bones`、`springs`。
- `from` 和 `to` 是相对录制首帧的秒数，保留区间内的实际采样，不补造帧。第一个入选样本从主轴 `start` 播放。录制过长时可用 `extend:true` 明确延长主轴，原身体动作不会自动续演。保留原有循环长度时请裁切录制。`tolerance` 是每条参数轨的绝对误差上限，默认为 0。用 `weight`、`fadeIn` 与 `fadeOut` 设置录制层权重和淡变秒数。
- `mouth.file` 接受下文的 CSV、原生 JSON 或 [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync) 的 TSV 与 JSON。无时长的时间表请同时给 `duration` 或配套 WAV。只有开口参数的角色会写入一条轨。四路齐全时写入开口、嘴宽、圆唇和闭唇。也可以用 `channels:{"open":"mouthOpen","wide":"mouthWide"}` 显式选择现有通道。
- 只提供 `{"performance":{"voice":{"file":"line.wav","start":0.1}}}` 会从音量包络生成开口键。再提供同级 `"mouth":{"file":"line.csv"}` 时使用时间表，原声和口形共用一个可编辑片段与混合层。录制和对白的默认 ID 分别为 `take` 和 `talk`。重复录入前请给新片段指定空闲 ID。
- 本机 `file` 相对请求文件，内联和标准输入时相对当前目录。在网页中向 `studio.ai.preview` 或 `studio.ai.apply` 传入对象时，改用 `recording.frames` 数组、`mouth.cues` 文本或对象、`voice.data` 的 WAV Base64。网页不会自动读取磁盘上的文件引用。
- `--brief` 只返回必要的计数和检查结果。工程、网页、`--report` 或 `--commands` 可能包含录制轨道、角色资产和完整原声，请保存在有权限的本机目录。上述公开配方没有麦克风录音，使用数字生成的动作采样和手写口形标记。

[复核记录](roadmap-evidence/performance-plan.json)中，公开组合计划从 116 个参数采样缩为 31 个键。计划输入与校样回执分别为 136 和 85 个 o200k_base token。另一份本机合成试播共 17,979 帧、17 轨，保留 82,769 个键，305,643 个原始样本逐一回读误差均小于 0.012。身体动作的核对覆盖原主轴时长。物理随动仍可能随新头部动作改变。

## 预设与混合

`expression-set` 把选中的参数和值写入已有的可编辑片段格式，标记存储在 `animation.clips[].performance.kind="expression"`。直接创作时勾选要保存的参数，点「读取当前姿态」后可以继续逐项修改。向主轴添加同一预设的多个混合层，各层可以分别调整权重、起止、淡入淡出、顺序和模式。覆盖混合从当前值向预设插值。叠加混合按参数默认值计算偏移，每层求值后限制在参数范围内。只写入预设选择的通道，其他轨道继续按原时间轴求值。

```json
{"op":"batch","commands":[
  {"op":"expression-set","id":"smile","label":"抬眉微笑","values":{"mouthWide":0.8,"brow":0.7}},
  {"op":"motion-layer","id":"smile-mix","clip":"smile","start":0.1,"end":3.5,"weight":0.7,"mode":"override","fadeIn":0.25,"fadeOut":0.25}
]}
```

如果只需要脚步声、环境音或背景音乐，可用[独立音效和配乐](motion.md#独立音效和配乐)。声音层的音量、平衡和静音同步作用于编辑器、发行页、主轴混音和分场中的角色原声，口型仍可独立编辑。

## 从 WAV 生成关键帧

导入、登记资源、生成口型片段和放置混合层构成一个事务。录音使用工程资源 URI 和 SHA-256，资源面板能列出引用它的片段。需要替换录音时，在同一事务内替换资源并重算所有引用该 URI 的片段。保存的时间与参数值可以独立编辑，点击「重算本片段的口型关键帧」将有意覆盖该口型轨道的人工改动。其他参数继续保留。

```json
{"op":"lip-sync","id":"dialogue","parameter":"mouthOpen","uri":"audio/line.wav","closed":0,"open":1,"settings":{"fps":24,"window":0.04,"floor":0.012,"reference":0.12,"attack":0.012,"release":0.045}}
```

生成器在每个采样时刻读取居中的音频窗口，将各声道能量取均值得到 RMS，再按底噪和满张阈值映射到张口范围。张口和闭口的指数响应时间可独立设置。末键回到指定闭口值。数据来源记录为音量包络，口型可以反映轻重和停顿，发音位置、元音、唇齿和语言内容仍需要其他输入。此用法与 Cubism 官方的音量口型示例相符。[Live2D SDK 音量口型说明](https://docs.live2d.com/en/cubism-sdk-manual/lipsync-ue/)

支持小端 RIFF 的整数 PCM 8、16、24、32 位和 32 位 IEEE 浮点，以及有效位数等于容器位数的相应扩展格式。单个 `data` 块可含 1–8 个声道，采样率上限 192 kHz。压缩 WAV 和多段数据块会报告格式错误。浏览器实时播放复用 Web Audio，后端、设备延迟及自动播放设置影响听觉延迟。文件与播放器重开后均从工程时间恢复，可通过 `studio.audioState()` 检查音源的播放时间、方向和增益。

## 四路口形和波形校对

在「表情与录音口型 → 导入带时间戳的口形 · 波形校对」选择带原声的片段，或新建无声动作。目标应有覆盖 0–1 的开度、嘴宽、圆唇、闭唇四个参数，默认跟随 `open,wide,round,closed` 及改名映射。ID 栏可以手填四个不同的非循环参数。口形参数需要接到角色的关键形，单独添加参数不会替代画稿绑定。

1. 在琥珀样例选 `speech`。在波形上拖动，按 Alt 可取消吸附。输入 0.2、1.2、2.2、3.2 秒，比较「啊」「衣」「乌」和闭唇。上区为原声振幅，下区四条曲线的颜色对应滑杆。左右箭头跳到相邻键，放大后可用滚动条移动范围。
2. 「试听此处」从当前点前 0.2 秒播到后 0.5 秒。「整段」从头播放一遍。试听按片段原速和原声播放，不混主轴的其他声音、音量、静音和倒放设置，也不发出动作事件。按「停止」回到选中的键。
3. 将 2.2 秒的嘴宽改为 0.37。滑杆和数值先试摆，「修改此处」才写入。它只改有变化的通道，保留原切线。在两键间可以选「在此打键」新建四路快照。Shift 拖动波形整体移动选中时刻已有的口形键，遇到重叠会提示。移键、删键和修改各自可一步撤销。
4. 「导出四轨 JSON」保留每一路独立的时刻和曲线，文件不含 WAV。重新导入时长必须一致。若只想换一个音节，用单点校对。重新生成整段会替换四路数据，有旧键时先进入试演并列出将替换的通道。已存在的声音引用、其他轨道、事件和混合层保留。

### 导入时间戳

- Studio JSON 数组接受 `time`、`shape` 和可选的 `open`、`wide`、`round`、`closed`、`curve`。简易 CSV 第一行使用相同的逗号分隔字段名，值不加引号。时间以秒计，严格递增，首尾缺口补静音键。默认平滑，保持到下一处可写 `step`。预设有 A、I、U、E、O、M、B、P、CH、FV、L、sil。
- [Rhubarb 的 JSON 和制表符 TSV](https://github.com/DanielSWolf/rhubarb-lip-sync/blob/master/README.adoc#output-formats) 可直接从本机导入。A 至 H 和 X 分别映射到 M、CH、E、A、O、U、FV、L、sil。G、H 用唇形近似，四路不控制独立舌齿。TSV 末行为时长，0.01 秒取整留下的尾差补静音。区间重叠或长于目标会报错。过渡秒数默认 0.04，最多提前上一段的一半，设为 0 得到离散切换。转换不加载标注文件中的原声路径。
- 使用已有录音时保留准确时长。新建片段可填时长，带时长的文件可留空。勾选「在主轴开头添加混合层」可在同一次操作放入主轴。已有引用时请在时间轴直接调整原层。

```json
{"op":"viseme-bake","id":"speech","duration":4,"cues":[{"time":0.2,"shape":"A"},{"time":0.4,"shape":"sil"},{"time":1.2,"shape":"I"},{"time":1.4,"shape":"sil"},{"time":2.2,"shape":"U","wide":0.37},{"time":2.4,"shape":"sil"},{"time":3.2,"shape":"M"},{"time":3.35,"shape":"A"},{"time":3.5,"shape":"sil"}]}
```

`cues` 也可传文件文本、Rhubarb 对象或 Studio 四轨对象，`transition` 只作用于 Rhubarb。姿态校对直接使用工程的参数轨。全流程可以离线完成，录音本身只生成音量包络。

## 导出

```powershell
node studio/cli.mjs export-media studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话.wav --start 0 --end 3.11
node studio/cli.mjs export-media studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话.mp4 --width 300 --height 252 --view 166 250 370 312 --start 0 --end 3.11 --fps 12
```

WAV 文件和编辑器里的「原声混音 WAV」均采样项目主轴，输出 48 kHz、16 位立体声 PCM。单声道音源等量送入左右声道。立体声音源保留通道，超过两声道的文件混音需要作者先处理缩混。多个声音层按各自的时间、正反速度、循环、淡入淡出和权重混合，输出在 PCM 满量程处限幅。时间跳转不会重放经过的声音。

有声 MP4 使用本地 FFmpeg 输出 H.264 和 AAC。透明内容合成在白色背景上，画面按指定分辨率取样，再向右或下补至偶数尺寸。帧区间为左闭右开，末帧持续至指定终点。PNG、SVG、PNG 序列和 GIF 提供画面，独立混音可另行导出。旧的 `cli render` 保留原有无声视频输出。

## 来源与检查

口腔、舌、上下唇、牙齿、闭口线和左右眉均来自原鼠耳 SVG。路径归属、嘴部与眉部的枢轴、形变、表情目标和发束附着经人工指定保存在示例数据中。运行时的通用表情和音频模块只读取被选参数及层配置。原画是现有项目的本地研发素材，其再分发许可沿用原示例记录。语音由 Windows 已安装的 Microsoft Huihui Desktop 从测试短句「看这里，眨眨眼。」本地合成，原始录音为单声道 22050 Hz、16 位 PCM，SHA-256 为 `7ec165d539e9d8f20f292396a4a773d29e340c4559f41900cbe467e03f73880f`。[原始 WAV](examples/performance-evidence/line.wav)

浏览器测试核对原 SVG 默认姿态的逐像素一致性、两侧转头及俯仰极限、眨眼、嘴宽和眉形、发束弹簧、播放器与编辑器的随机访问、原声正反播放、一次事务撤销和重新打开。声音测试用独立的 PCM 计算验证时间、反速和两层混合，解码 FFmpeg 输出以检查画面和 AAC 对齐。样例中已将 `echo` 倒放层静音，启用它可以复现单独保存的压力测试视频。[姿态对照](examples/performance-evidence/poses.png) · [制作与回放记录](examples/performance-evidence/authoring.json) · [编码与混音数值](examples/performance-evidence/movie.json)

```powershell
node --test studio/test_performance.mjs studio/test_visemes.mjs
python -X utf8 studio/test_visemes_browser.py
python -X utf8 studio/test_performance_browser.py studio/examples/performance-evidence
python -X utf8 studio/test_performance_movie.py studio/examples/performance-evidence
```
