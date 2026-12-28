# 用接触点修一段动作

先看脚跟贴板、掌心握把这些能明确对应的点。`peak` 是选定方向上的最大偏离，`time` 是该次取样的秒数，`worst` 与 `goal` 是当时实际点和目标的画布坐标。`path` 累计的是两者相对位移的变化量。手始终离把手 8 个单位时，`path` 可以接近零，仍需看 `peak`。

从仓库根目录打开 PowerShell。以下命令生成两份[可编辑练习稿及短请求](ai-contact-demo.mjs)。选新目录重跑，防止覆盖之前的结果。制作校样需要 Studio 已有的 Python、Chromium 环境。

```powershell
New-Item -ItemType Directory -Path .out/next/contact-lab/demo -Force | Out-Null
Push-Location .out/next/contact-lab/demo
node --input-type=module -e "import {practiceContact} from '../../../../studio/examples/ai-contact-demo.mjs';practiceContact()"
$cli = '../../../../studio/cli.mjs'
```

## 脚跟贴着踏板，身体仍在移动

```powershell
$feet = '{"times":[0.375,0.5,0.625,0.875],"region":[103,173,133,107]}'
$feet | node $cli ai step.json see - --brief --sheet step-original.png
node $cli ai step.json contact heel.json
```

看 `step-original.png` 中的金色菱形。脚跟在 0.375 秒落在菱形上角 `[162,252]`，到 0.625 秒偏到 `[178,246]`。查询 `heel.json` 用首帧画布点 `pick` 反算出骨内 `point:[0,64]`，检测到最大偏离 17.08801、滑动路程 34.17601。这个点来自原画坐标，截图像素需要先按校样返回的 `region` 换算。

```json
{"bone":"front","pick":[162,252],"move":"hip","from":0.375,"to":0.875,"fps":24,"fadeFrames":3}
```

先复现一次选错移动骨的失败。`rear` 是另一条腿，无法带动脚跟。回执定位到 `contact.move`，给出可选骨。正常工作可跳过这条。

```powershell
'{"contact":{"bone":"front","pick":[162,252],"move":"rear","from":0.375,"to":0.875,"fps":24,"fadeFrames":3}}' | node $cli ai step.json do - --brief --out rejected.json
```

这里选 `hip` 平移整条身体链。保持接触的区间为 0.375 到 0.875 秒，两侧各用 3 帧过渡，包含过渡的影响范围为 0.25 到 1 秒。`plant.json` 将前面的请求放进 `contact`，同时带上校样的时刻和画框。

```powershell
node $cli ai step.json do plant.json --brief --sheet step-review.png
```

对比 `step-review.png` 的上下两排。确认脚跟在菱形上方停稳，身体跟随自然，再保存、回读、复看。

```powershell
node $cli ai step.json do plant.json --brief --out planted.json --commands step-native.json --html planted.html
'{"pin":"pin-1","fps":240}' | node $cli ai planted.json contact -
$feet | node $cli ai planted.json see - --brief --compare step.json --sheet step-repeat.png
```

## 改稿后，掌心没有握住移动把手

```powershell
$hands = '{"times":[0.75,1.5,2,3.25],"region":[139,86,247,126]}'
$hands | node $cli ai dial.json see - --brief --sheet dial-original.png
node $cli ai dial.json contact hand.json
```

在钟楼原稿里，把手原画相对旧 IK 目标移动了 `[8,-3]`。`palm` 是腕骨绑定的掌心，`socket` 是 `lever` 上的新把手中心。新增挂点后原有 IK 仍指向旧点，因此偏离接近 8.544，静止与运动时都能看到。只让手臂跟过去，躯干、钟面和把手都保持原来的动作。查询请求 `hand.json` 如下。

```json
{"attachment":"palm","target":"socket","move":"arm","from":0.75,"to":3.25,"fps":24,"fadeFrames":6}
```

下面故意把目标写成掌心自身。`arm` 移动时也会带动腕骨，目标不能跟自己一起移动。这条应报 `contact.target`，不会写出失败文件。正常工作可跳过。

```powershell
'{"contact":{"attachment":"palm","target":"palm","move":"arm","from":0.75,"to":3.25,"fps":24,"fadeFrames":6}}' | node $cli ai dial.json do - --brief --out rejected.json
node $cli ai dial.json do hold.json --brief --sheet dial-review.png
```

检查 `dial-review.png` 的金属手套是否持续盖住把手中心，尤其是 2 秒把手走到最右边时。确认后另存，复核原 IK 的 6 帧进入和退出。

```powershell
node $cli ai dial.json do hold.json --brief --out held.json --commands dial-native.json --html held.html
'{"pin":"pin-1","fps":120}' | node $cli ai held.json contact -
$hands | node $cli ai held.json see - --brief --compare dial.json --sheet dial-repeat.png
Pop-Location
```

## 换到其他角色

- 用 `ai 工程 find` 查询 `bones`、`attachments`、`constraints`。取点可用 `attachment`，或指定 `bone` 和骨内 `point`，或给 `bone` 和选区开始时的画布 `pick`。只写 `bone` 时取骨尖。
- `target` 可为点附件名或画布坐标。若给了 `reference` 骨，坐标按该骨的局部空间解释。不指定 `target` 时用首个取样时刻的相对位置。`space` 标出目标坐标系，`axis` 限制的是世界轴方向，可取 `x`、`y` 或 `xy`。
- `move` 只能选接触骨自身或其运动父骨。默认移动自身。先确认这棵子树移动不会撕开关节。命令只新增一条接触约束和一条主轴混合轨，原键、原 IK 和共享片段不重写。`fadeFrames` 默认 0，严格局限在接触区间。需要过渡时再显式增加，检查回执 `affected`。
- 保存后用回执的 `id` 作为 `pin` 复查。原约束和其动态目标键都参与检测。用首帧重新定目标会漏掉整段的恒定偏差。多次接管或图层混合时，请同时给出单段完全接触的 `from` 和 `to`。若换装或改了挂点本身，再用原来的挂点请求复查可见性与新位置。
- 若已有支点会松动、参考骨随之移动、挂点在接触或过渡中被卸装，或后置烘焙造成超出 `maxError` 的残余偏差，试算会拒绝。默认容差为 0.000001 个画布单位。长动作超过 513 个检查时刻需分段，不能据有限时刻推断连续时间全程无误。
- `--commands` 可省略。`--html` 便于在编辑页继续调整接触权重，也可一次撤销本次批量修改。原生计算见[踏板和握把回归](../test_ai_contact.mjs)，倒放、短暂卸装、套装和序列见[挂点切换回归](../test_ai_contact_slots.mjs)。

## 这两次修改的实测结果

| 样本 | 修改前峰差 | 重开后峰差 | 含画框的请求 | 等价原生命令 |
| --- | ---: | ---: | ---: | ---: |
| 踏板 | 17.08801 | 0 | 66 token | 138 token |
| 握把 | 8.544004 | 约 5.68 × 10⁻¹⁴ | 63 token | 144 token |

峰差按画布单位计算。编辑页和独立播放器各查 481 个时刻，踏板支撑中 121 次、握把持续接触中 301 次，过渡中点的权重均为 0.5。支撑点即使恰好对齐，若实际混合权重仍低于 1，也会提示尚未完全接管。

[全部 14 次调用与失败回执](../roadmap-evidence/ai-contact.json) 包含两次刻意选错、试算、另存、重开和对照。命令与请求合计 825 token，短回执 892 token，使用 o200k_base 计数，图片另计。两例展开为原生命令再重放，工程与短请求生成的版本逐字节一致。重开校样与对应试算图也逐字节一致。
