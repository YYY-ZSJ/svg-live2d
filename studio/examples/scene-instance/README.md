# 从影片帧重开一次出场

在仓库根目录用 PowerShell 运行，输出文件名需未占用。示例使用 Studio 自有的[绶带扣](../ai-latch.svgrig.json)。

```powershell
node studio/cli.mjs scene-plan studio/examples/scene-instance/plan.json turn.scene.json --model source.json --instance actor.json --html turn.html --sheet frame.png
node studio/cli.mjs pack actor.json actor.html
```

打开 `turn.html?frame=22` 和 `actor.html`。转场中能看见两枚扣子，单角编辑器只显示第二幕翻起的那枚。工程打开时暂停在 0.52575 秒，可继续修改动作层或关键帧。校样 `frame.png` 只取影片第 22 帧，首帧为 0。

| 从哪里开始改 | 应取的文件 |
|---|---|
| 角色库原稿，需要继续 `resume` | `--model source.json`。同批修改产生的撤销记录保留在这里。 |
| 这次出场的姿态、动作层或物理回落 | `--instance actor.json`。保留原画、骨架和该次出场的可编辑时间轴，撤销历史从副本开始。 |

## 从自己的成片定位

```powershell
'{"source":"turn.scene.json","focus":{"shot":1,"actor":0,"absolute":22}}' | node studio/cli.mjs scene-plan - --instance repeat.json
'{"source":"turn.scene.json","focus":{"actor":0,"absolute":29}}' | node studio/cli.mjs scene-plan - --instance settle.json
```

`absolute` 是影片帧，`frame` 是所选演员入场后的局部帧，两者只写一个。转场要指定 `shot`，单幕可省略。回执的 `time` 是演员时钟，`clipTime` 是动作层内时刻。示例第 22 帧对应演员局部第 9 帧，动作层以 −1.5 倍速倒放到约 0.256375 秒。重开时按完整演员时钟计算，保留翻扣前已有的物理运动。

出场副本以角色自身的秒轴工作。外层入出点、变速、循环、舞台位移、镜像、相机、叠化、背景、字幕、全片音轨和合成效果留在影片中。单角窗口无法代替最终合成校样。单独选片段时副本使用该片段的时间轴，原主轴请另取 `--model`。

## 只让改稿回到这一次出场

用 `instance` 传回从当前出场提取的副本，`fork` 给这次出场一个新模型名。下面先把未改动的副本装回去，检查是否多叠了一次动作。

```powershell
'{"source":"turn.scene.json","edits":[{"shot":1,"actor":0,"fork":"repeat","instance":"actor.json"}]}' | node studio/cli.mjs scene-plan - repeat.scene.json --html repeat.html
```

再加一幕共用角色，单改第二幕宝石颜色和反放幅度。依次看局部校样 `detail.png` 和包含镜头、字幕的 `full.png`。

```powershell
'{"source":"turn.scene.json","groups":{"night":"#152435"},"shots":[{"frames":12,"actors":["free"]}],"edits":[{"shot":1,"background":"night","frame":11,"x":116,"angle":2,"scale":1.04,"captions":[{"start":4,"end":19,"text":"松开"}]}],"focus":{"shot":1,"actor":0,"absolute":22}}' | node studio/cli.mjs scene-plan - shared.scene.json --instance single.json --html before.html
'{"paint":[{"id":"gem","attrs":{"fill":"#33ddff"}}],"ops":[{"op":"motion-layer","id":"scene","clip":"flip","weight":0.6}],"times":[0.52575,0.8903333333333333]}' | node studio/cli.mjs ai single.json do - --out fixed.json --sheet detail.png --brief
'{"source":"shared.scene.json","edits":[{"shot":1,"actor":0,"fork":"repair","instance":"fixed.json"}],"focus":{"shot":1,"actor":0,"absolute":22}}' | node studio/cli.mjs scene-plan - back.scene.json --model installed.json --instance reopen.json --html after.html --sheet full.png
```

- 出场副本会保留来源。使用 Studio 编辑器或 `ai do` 另存时保留 `workspace`。回装时检查原模型、出场位置、时钟、画幅、总时长和声音层。遇到不一致时先从当前片重新提取。已有的 `models` 方式仍用于全部引用一起替换。
- 回装沿用镜头和演员外层时钟。原本在出场栏选择的动作已进入副本的动作层，回装后该演员改用副本主轴。再次选同一个片段会覆盖这次修改的层设置。
- `installed.json` 是新角色库工程，保留本地改稿产生的撤销记录。`reopen.json` 是新出场的副本，可继续另一轮独立修改。直接传原先的 `fixed.json` 给新出场会因来源不同被拒绝。

要单独[重出受影响的片段](../scene-patch/README.md)，运行 `node studio/cli.mjs scene-plan back.scene.json --patch shared.scene.json`。本例返回画面 `[13,37)`，原声无须重混。也可在回装命令末尾加 `--patch shared.scene.json`，同时拿到范围。

## 同镜头复核

[样例计划](plan.json) 先分离第二幕，解除原有滑块对同一翻扣动作的驱动。保留滑块时它覆盖反放层，库稿和出场稿的骨骼结果相同。分离后以 24 帧每秒、0.057 秒偏移和 1.25 倍速入场，整段 37 帧都用正式导片的透明 PNG 合成路径核对。

| 影片帧 | 库稿直接作为出场时间轴 | 出场副本还原 |
|---|---:|---:|
| 22，溶解中翻扣 | 2,906 像素不同 | 0 |
| 24，转场结束 | 1,561 像素不同 | 0 |
| 29，动作层退出后的惯性 | 1,032 像素不同 | 0 |

软件 Chrome 在 240 × 190 画幅、1 倍采样下实测。37 帧逐一比较解码后的 RGBA，出场副本回装全部相同。第 22、29、24 帧分别冷开，分场台与单角编辑器的角色骨矩阵相同。原稿对照中两根跟随骨的最大偏差约 64.04 个原画单位。未评估外部绘制器自行保存的实时惯性、硬件差异或有损编码。

加第三幕后共 49 帧，实改宝石和反放幅度时只有第 13–36 帧共 24 帧变化，其余 25 帧逐像素相同，包括共用同一模型的第三幕。上面三条改稿命令通过[既有计量器](../../verify_cli_cost.py)重放，`o200k_base` 实测请求 292、回执 391 词元。包括内联 JSON，不含准备示例、帮助、读图或验证脚本的开销。

另测编辑器修改动作层后点击保存，下载的工程可重新装回同一出场。带声音的狐狸样例用合成脉冲测试反放、分幕音效和总轨，回装前后双声道浮点采样完全相同。另改声音层音量、替换旧出场或套用另一幕时均拒绝回装。

```powershell
node --test studio/test_scene_instance.mjs
python studio/test_scene_instance.py
```
