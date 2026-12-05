# 表情、录音口型与有声导出

打开鼠耳对话工程后，点击播放可以听到“看这里，眨眨眼”。编辑器的「表情与录音口型」负责选择参数、保存表情、配置混合层、导入本地 WAV 和生成口型。展开「时间轴、片段与惯性」，选择录音片段与张口参数，可以拖动生成的关键帧并修改其切线。工程同时保存可编辑 SVG、绑定、参数关键帧、原声字节、生成设置、撤销与重做记录。[可编辑工程](examples/performance-evidence/mouse-speech.svgrig.json) · [正常语音 MP4](examples/performance-evidence/speech.mp4) · [正放与倒放叠加回归](examples/performance-evidence/speech-mix.mp4)

```powershell
node studio/cli.mjs pack studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话编辑器.html editor
node studio/cli.mjs pack studio/examples/performance-evidence/mouse-speech.svgrig.json ./对话播放器.html player
python studio/performance_mouse.py ./另一个鼠耳对话工程.svgrig.json
node studio/performance-cli.mjs ./另一个鼠耳对话工程.svgrig.json studio/examples/performance-evidence/line.wav mouthOpen another .25
```

## 预设与混合

`expression-set` 把选中的参数和值写入已有的可编辑片段格式，标记存储在 `animation.clips[].performance.kind="expression"`。直接创作时勾选要保存的参数，点「读取当前姿态」后可以继续逐项修改。向主轴添加同一预设的多个混合层，各层可以分别调整权重、起止、淡入淡出、顺序和模式。覆盖混合从当前值向预设插值。叠加混合按参数默认值计算偏移，每层求值后限制在参数范围内。只写入预设选择的通道，其他轨道继续按原时间轴求值。

```json
{"op":"batch","commands":[
  {"op":"expression-set","id":"smile","label":"抬眉微笑","values":{"mouthWide":0.8,"brow":0.7}},
  {"op":"motion-layer","id":"smile-mix","clip":"smile","start":0.1,"end":3.5,"weight":0.7,"mode":"override","fadeIn":0.25,"fadeOut":0.25}
]}
```

## 从 WAV 生成关键帧

导入、登记资源、生成口型片段和放置混合层构成一个事务。录音使用工程资源 URI 和 SHA-256，资源面板能列出引用它的片段。需要替换录音时，在同一事务内替换资源并重算所有引用该 URI 的片段。保存的时间与参数值可以独立编辑，点击「重算本片段的口型关键帧」将有意覆盖该口型轨道的人工改动。其他参数继续保留。

```json
{"op":"lip-sync","id":"dialogue","parameter":"mouthOpen","uri":"audio/line.wav","closed":0,"open":1,"settings":{"fps":24,"window":0.04,"floor":0.012,"reference":0.12,"attack":0.012,"release":0.045}}
```

生成器在每个采样时刻读取居中的音频窗口，将各声道能量取均值得到 RMS，再按底噪和满张阈值映射到张口范围。张口和闭口的指数响应时间可独立设置。末键回到指定闭口值。数据来源记录为音量包络，口型可以反映轻重和停顿，发音位置、元音、唇齿和语言内容仍需要其他输入。此用法与 Cubism 官方的音量口型示例相符。[Live2D SDK 音量口型说明](https://docs.live2d.com/en/cubism-sdk-manual/lipsync-ue/)

支持小端 RIFF 的整数 PCM 8、16、24、32 位和 32 位 IEEE 浮点，以及有效位数等于容器位数的相应扩展格式。单个 `data` 块可含 1–8 个声道，采样率上限 192 kHz。压缩 WAV 和多段数据块会报告格式错误。浏览器实时播放复用 Web Audio，后端、设备延迟及自动播放设置影响听觉延迟。文件与播放器重开后均从工程时间恢复，可通过 `studio.audioState()` 检查音源的播放时间、方向和增益。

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
node --test studio/test_performance.mjs
python -X utf8 studio/test_performance_browser.py studio/examples/performance-evidence
python -X utf8 studio/test_performance_movie.py studio/examples/performance-evidence
```
