# 只修第二幕反放时的一次反眨

巡夜猫有两次出场。第一幕正放，第二幕加速入场并叠加一层倒放的录制。第 37 帧左眼意外睁开，右眼仍闭着。目标是让这次闭眼连续，保留另一幕、转头、口型、字幕和原声编排。

## 已有影片时的短指令

用 `node studio/cli.mjs scene-plan -` 接收下面的 JSON。试算不写文件。把 `fork` 换成新名称，`revision` 用角色库当前的修订号。

```json
{
  "source":"first.scene.json",
  "edits":[{"shot":1,"actor":0,"fork":"fixed","do":{
    "revision":2,
    "performance":{"repair":{"from":0.967,"to":1.033,"channels":["blinkL"]}},
    "expect":[{"at":1,"values":{"blinkL":1,"blinkR":1}}]
  }}],
  "focus":{"shot":1,"actor":0,"absolute":37,"parameters":["blinkL","blinkR","yaw","open"]}
}
```

看 `forks[0].instance` 和 `focus.parameters`。前者为 `true` 表示这次出场原有的单独片段或叠加层已进入新角色副本，新增的修补层在其上生效。`expect` 核对这次出场的结果。回装时副本使用主轴，原片段和反放时钟保留在副本中。请勿再把同一个片段设为外层 `clip`，否则会再次改变播放安排。

- `absolute` 是从零起算的整片帧号。`from`、`to` 和 `expect.at` 用演员的本地秒数。先看 `focus.time`；`clipTime` 仅表示片段内的时间。已有源素材时，可对照[录制场记的尖峰筛查](take-spikes/README.md)。
- 选片或叠加时请单独用新 `fork`，不传 `resume`。原库稿保留在影片中。副本的历史从此次出场开始，已有库稿撤销栈仍在原角色文件。主轴上继续修改副本时，可以传 `model` 和与当前修订匹配的 `resume`。
- 此规则针对 `do.performance.repair`。普通上色与绑定修改沿用库稿工作流。要手工改出场编排，可用[提取和回装出场](scene-instance/README.md)。叠加顺序会改变可见结果，原理可参照 [W3C 动画效果合成顺序](https://www.w3.org/TR/web-animations-1/#the-effect-stack)。

## 从合成场记生成两幕短片

从仓库根目录使用 PowerShell 7.4 或更新版本，选择尚未使用的输出目录。自制图层、录制和生成脚本均在仓库内。全程不启用设备。校样需要本机 Chromium 环境，MP4 编码还需 FFmpeg。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/scene-demo/repair | Out-Null
node studio/examples/take-spikes/prepare.mjs .out/next/scene-demo/repair/take
Push-Location .out/next/scene-demo/repair/take
$cli = '../../../../../studio/cli.mjs'
node $cli face-plan ../../../../../studio/examples/face-plan.svg eyes.json cat.json
'{"from":374,"to":376,"spikes":0.5,"brief":true}' | node $cli ai cat.json take capture.json -
'{"timeline":{"reset":true,"duration":2,"loop":false},"performance":{"recording":{"file":"capture.json","from":374,"to":376}}}' | node $cli ai cat.json do - --brief --out base.json
$plan = '{"title":"巡夜猫","width":768,"height":768,"fps":24,"models":{"cat":"base.json"},"shots":[{"name":"守夜","frames":24,"actors":[{"model":"cat","clip":"take","rate":0.75,"scale":1.51}],"captions":[{"start":1,"end":19,"text":"天还没亮。"}]},{"name":"回眸","frames":39,"transition":{"kind":"dissolve","frames":6},"actors":[{"model":"cat","clip":"take","offset":0.05,"rate":1.2,"scale":1.72,"overlay":{"start":0,"end":2,"offset":2,"rate":-1}}],"captions":[{"start":6,"end":38,"text":"再守一会儿。"}]}],"focus":{"shot":1,"actor":0,"absolute":37,"parameters":["blinkL","blinkR","yaw","open"]}}'
$plan | node $cli scene-plan - first.scene.json --sheet before.png --html first.html
```

十分钟录制有 18,001 帧。取 374–376 秒，得到 61 个采样、8 轨和 388 个键。该区间筛到一处 `blinkL` 为 `1 → 0 → 1`。复核前后帧后再修，刻意的单眼表演也可能被筛到。

第二幕从影片第 `24 − 6 = 18` 帧开始。第 37 帧是该幕第 19 帧，演员时钟为 `0.05 + 19 / 24 × 1.2 = 1` 秒。反放层从 2 秒倒放，对应原录制的第 375 秒。原始锚点 374.967 和 375.033 秒经过裁切、反向换算和重新排序后，在演员时钟上是 0.967 和 1.033 秒。

```powershell
$fix = '{"source":"first.scene.json","edits":[{"shot":1,"actor":0,"fork":"fixed","do":{"revision":2,"performance":{"repair":{"from":0.967,"to":1.033,"channels":["blinkL"]}},"expect":[{"at":1,"values":{"blinkL":1,"blinkR":1}}]}}],"focus":{"shot":1,"actor":0,"absolute":37,"parameters":["blinkL","blinkR","yaw","open"]}}'
$fix | node $cli scene-plan -
$fix | node $cli scene-plan - final.scene.json --model editable.json --instance still.json --sheet after.png --html film.html --patch first.scene.json
'{"source":"final.scene.json","focus":{"shot":1,"actor":0,"absolute":37,"parameters":["blinkL","blinkR","yaw","open"]}}' | node $cli scene-plan -
Copy-Item -LiteralPath editable.json -Destination resume.json
node $cli undo editable.json
'{"times":[1],"params":["blinkL","blinkR","open"]}' | node $cli ai editable.json sample -
node $cli redo editable.json
'{"times":[1],"params":["blinkL","blinkR","open"]}' | node $cli ai editable.json sample -
node $cli pack editable.json editable.html
node $cli scene-render final.scene.json night.mp4 --keep-background --supersample 2 --frames-dir frames
node $cli pack still.json still.html
Pop-Location
```

打开 `film.html?frame=37` 或 `still.html` 可从同一姿势复核。`editable.html?time=1` 可撤销和重做。`resume.json` 是撤销前留存的版本，适合继续用 `model:"fixed"` 和 `resume:"resume.json"` 返修。再次添加修补层需要给 `repair.id` 一个新名称。`night.mp4` 为 768 × 768、24 帧每秒、2.375 秒、两倍采样的 H.264 短片，含字幕和静音声轨。

## 实测

- 浏览器按正式成片的两倍采样比较两版无损帧。57 帧中仅第 37 帧有差异，12,915 个像素均在左眼区域。左眼值由 0 变为约 1，右眼保持 1，转头和口型值不变。撤销、重做、两种角色重开和分场冷开都复核了实际眼值。`--patch` 仍建议重出 `[18,57)`，以覆盖可能的物理回落。这一建议与逐帧比较的实际差异范围用途不同。
- 两版 SRT、VTT 和 PCM 相同。另用[含非零声音采样的分场测试](../test_scene_instance.mjs)核对反放原声、幕内声效和全片声轨，并拒绝同批意外改动原声音量。
- 一次局部返修，没有人工逐帧改键。按 `o200k_base` 逐条统计完整 CLI 命令、紧凑 JSON 输入和去掉首尾空白的回执。只保存一次为输入 137、输出 290 个 token。试算、保存和回读三条合计 294、685。自 `face-plan` 至最后一次 `pack` 共 14 次调用，实测 769、1,528。输出路径不同会影响统计。未计场记生成、文件复制、图片、工程和研发测试。真实设备、其他角色和不同硬件编码效果不在本例验收范围内。
