# 看腰线，判断裂缝，再改接缝

这个练习保留原来的三秒动作和原画。AI 根据局部图选择修改的两片衣料、哪侧多跟随、修正传到多远。工具负责配边、试摆、拒绝有问题的候选和生成对照图。

## 准备副本

从仓库根目录用 PowerShell 运行。使用空的练习目录。已有工程可直接使用副本，跳过样本生成。

```powershell
New-Item -ItemType Directory -Path .out/next/waist-lab -Force | Out-Null
Push-Location .out/next/waist-lab
node --input-type=module -e "import {seamFixture} from '../../../studio/test_modeling_seam_fixture.mjs';import {writeFileSync} from 'node:fs';writeFileSync('waist.json',JSON.stringify(seamFixture()),{flag:'wx'})"
```

## 1. 只看问题附近

```powershell
'{"times":[0,0.8,2.1],"region":[25,28,100,57]}' | node ../../../studio/cli.mjs ai waist.json see - --brief --sheet waist-source.png
```

打开 `waist-source.png`。静止画面腰线相接。0.8 秒上衣左下方露出大片粉色背景，2.1 秒裙身向上盖住衣襟，右端又露出一小块背景。两种方向的问题要一起核实。

## 2. 确认受影响的部件和时刻

```powershell
'{"region":[65,52,21,6],"tag":"g","detail":true}' | node ../../../studio/cli.mjs ai waist.json find -
'{"kind":"tracks"}' | node ../../../studio/cli.mjs ai waist.json find -
'{"times":[0,0.5,0.8,1,1.5,2,2.1,2.5,3],"params":["swing"]}' | node ../../../studio/cli.mjs ai waist.json sample -
```

腰线穿过 `bodice` 和 `skirt` 两个独立蒙皮，上衣另有 `arched-waist` 形变。`swing` 在两个问题时刻分别为 1 和 −1。静止边吻合，运动后两侧错开，先保留原动作，试着连接共同轮廓。为减少胸针附近的牵动，让上衣一侧占 60% 主导权。

## 3. 保留失败，再试一个局部修正

```powershell
'{"weights":{"strict":true,"seam":{"id":"waist","source":"bodice","target":"skirt","priority":0.6}}}' | node ../../../studio/cli.mjs ai waist.json do - --brief --out bad-waist.json
```

这一步预期被拒绝，`bad-waist.json` 不会创建。直接拉拢边点使裙身在 1.8 秒的第 0 号面出现问题，整段累计 38 次折叠。两片衣料静止宽度都是 72，试用约三分之一宽度的影响半径，让相邻褶面共同分摊位移。把容许间隙设为 0.01 个画幅单位，回放加密至 60 fps。

```powershell
$edit='{"weights":{"strict":true,"fps":60,"seam":{"id":"waist","source":"bodice","target":"skirt","priority":0.6,"radius":24,"maxGap":0.01}},"times":[0.8,1.8,2.1],"region":[25,28,100,57]}'
$edit | node ../../../studio/cli.mjs ai waist.json do - --brief --sheet waist-fixed-review.png
```

检查 `waist-fixed-review.png`。上排是原稿，下排是候选。在 0.8 秒看左侧，在 1.8 秒看首个问题面附近的褶线，在 2.1 秒看胸针下面的衣襟有没有被挤掉。这里 7 个配对截点在 181 个时刻的峰值间隙从 18.08716 降至 0，未解决的折叠为 0。若仍有拉扯，可以调整半径或[局部涂主导权](ai-weights.md)，保持检查区域和时刻不变。

## 4. 认可后另存并重新开图

```powershell
$edit | node ../../../studio/cli.mjs ai waist.json do - --brief --out waist-fixed.json
'{"times":[0.8,1.8,2.1],"region":[25,28,100,57]}' | node ../../../studio/cli.mjs ai waist-fixed.json see - --brief --compare waist.json --sheet waist-reopen.png
Pop-Location
```

本次重开的图与试算图逐字节相同。另以 120 fps 回读 361 个时刻，间隙和未解决折叠均为 0，原画及动画数据未变，一次撤销恢复原绑定。以上八次 CLI 调用包含一次明确失败。命令和请求共 1267 个 UTF-8 字节，按 `o200k_base` 分段计 427 个文本 token，回执共 1815 字节、649 个文本 token。样本生成、图片和额外回归未计入。[分步实测与限制](../roadmap-evidence/ai-weights.json)
