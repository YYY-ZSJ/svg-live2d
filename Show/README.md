# SVG Live2D Studio · 互动与交付

在套件的“工具”页选一个角色，或直接打开本目录的 [index.html](index.html)。四个入口都能离线使用。“← 工具”返回套件主页。每个角色目录的 `project.svgrig.json` 可用 Studio 重新打开，修改时请另存工程副本。网页中已内嵌本次发布的模型，改完工程需要重新导出才能更新网页。

## 先试一次

- [巡夜猫 · 听风](interaction/index.html)　先点左耳，再点右耳。两种歪头分别播放。点眼睛眨眼，点脸颊触发问好，还可拖动“开口”滑杆。问好是无声的动作事件。目录内保留分层原画 `face-plan.svg`，以及按制作顺序使用的 `face-plan.json`、`face-performance.json`、`cat-greeting.json`、`cat-interact.json`。
- [金羽巡卫](game/index.html)　按 J 挥剑，约 0.31 秒后触发命中。在命中前按 K 受击或 U 收剑可以打断。L 换披风，I 换刃，F 镜像。WebGL 动态角色池可召集队友。若设备无法建立角色池，页面会显示原因并回退到单个 SVG 角色。独立复制试玩页时，保留同目录的 `phaser.min.js` 和 `phaser-license.md`。
- [琥珀](sdk/index.html)　按住头像移动，松开让它继续表演。音节对应无声口型，`voice.csv` 记录口型时刻。[多实例试台](sdk/lab.html) 可切换实例数量和渲染模式。[接入指南](sdk/guide.html) 展示网页更新循环和 Phaser 场景插件。两个 `example.mjs` 分别依赖对应网页的控件、内嵌模型和共用的 `sdk/runtime/` 模块，不要把脚本单独当作网页打开。
- [星岚](stream/index.html)　点“试播信号”，待“中立校准”可用后点击，等到再次显示“试播中”。选“仅跟随参数”，点“录制动作数据”，数秒后点“结束并保存动作”。浏览器下载 `follow-数字.json`。这是随时间变化的模拟参数，未附人脸识别模型。练习页已停用摄像头、麦克风和协议连接，不采集设备输入。采样帧率受实际渲染速度限制。跟踪标记来自试播信号。

## 把星岚录制结果带回 Studio

把刚下载的“仅跟随参数”文件复制到自己可写的工作目录，命名为 `follow.json`。在 Windows PowerShell 中进入本套件根目录，按提示输入工作目录路径。第一条 Studio 命令读取时长、通道和异常摘要，第二条另存含表演轨道的新工程，最后一条抽查三个时刻。请使用尚未存在的输出文件名。

```powershell
$node = (Resolve-Path -LiteralPath '.\runtime\node\node.exe').Path
$cli = (Resolve-Path -LiteralPath '.\Studio\source\studio\cli.mjs').Path
$rig = (Resolve-Path -LiteralPath '.\Show\stream\project.svgrig.json').Path
Set-Location -LiteralPath (Read-Host '请输入存放 follow.json 的工作目录')
& $node $cli ai $rig take follow.json
'{"performance":{"recording":{"file":"follow.json"}}}' | & $node $cli ai $rig do - --brief --out replay.svgrig.json
'{"times":[0.1,0.4,0.7],"params":["yaw","blink","open"]}' | & $node $cli ai replay.svgrig.json sample -
```

## 作品来源与授权范围

这四个示例均来自 SVG Live2D Studio 自带的原创练习。巡夜猫使用 `studio/examples/` 下的同名原画和配方。金羽巡卫由 `studio/example-watch.mjs` 和 `example-slash.mjs` 构建。琥珀出自 `studio/example-fox.mjs`。星岚出自 `studio/example-lantern.mjs`。后三者通过 `studio/showcase-library.mjs` 与 `build-showcase.mjs` 生成。页面增加套件导航与离线说明，直播练习只保留模拟输入操作。四张封面截自相应示例的实际浏览器画面。

- Studio 自有程序代码版权归 © 2026 YYY-ZSJ，使用 MIT 许可，原文见 [LICENSE](LICENSE) 和 [sdk/runtime/LICENSE](sdk/runtime/LICENSE)。保留相应版权和许可声明。代码许可仅适用于自有代码。图稿、角色、工程中的作品、动画和文档请按各自来源确认使用范围，本页没有另行授予素材再分发权。
- Phaser 3.90.0 版权归 © 2024 Richard Davey, Phaser Studio Inc.，使用 MIT 许可。原件 [game/phaser.min.js](game/phaser.min.js) 和 [game/phaser-license.md](game/phaser-license.md) 一并保留，未修改。其余角色无需 Phaser。
- 本目录未附第三方面部识别模型、语音录音或外部游戏资产。
