# 把巡卫的挥剑改成邮差的提灯

旧角色朝右，邮差的手在画面左边，手套更宽。要保留邮差原有的帽穗控制、提灯和站姿，只借巡卫抬臂、落腕、袖口变形和持物事件的节奏。先看动作，在新稿里选已有控制，试算后再决定是否保存。

## 看原演出，核对新稿

在仓库根目录用 PowerShell 运行。示例只写项目原创素材到新的工作目录，已有文件不会被覆盖。校样和编辑页需要项目现有的 Python 与 Chromium 环境。

```powershell
New-Item -ItemType Directory -Path .out/next/transfer-lab/demo -Force | Out-Null
Push-Location .out/next/transfer-lab/demo
node --input-type=module -e "import {practice} from '../../../../studio/examples/ai-transfer-demo.mjs';practice()"
$cli = '../../../../studio/cli.mjs'
$frames = '{"times":[0,0.25,0.5,0.75]}'
$frames | node $cli ai guard.json see - --brief --sheet guard.png
'{"kind":"skins","q":"sleeve"}' | node $cli ai guard.json find -
'{"kind":"skins"}' | node $cli ai courier.json find -
'{"kind":"bones"}' | node $cli ai courier.json find -
'{"kind":"constraints"}' | node $cli ai courier.json find -
'{"kind":"attachments"}' | node $cli ai courier.json find -
```

打开 `guard.png` 看抬腕和落腕。这个例子已知巡卫的骨和控制名。遇到陌生角色也先对旧稿运行相应的 `find`，例如 `{"kind":"tracks","q":"arm"}`。

- 巡卫衣袖 `sleeve` 有 24 个网格点。邮差的 `red-cuff` 有 45 个点，附着在 SVG 部件 `mitt`。`parts` 取 SVG 名，让目标继续使用自己的网格。
- 邮差已有 `pilot → shell → reach → handle` 四根相连的骨。`reach` 长 62，`handle` 长 99，能分别接手臂和持物动作。`tuft` 专管帽穗，保留它和 `tide` 的原动作。
- `hinge` 是 `handle` 上的角度限位，`compass` 是同一骨上的灯心挂点。把旧限位和事件分别指向它们。邮差双脚保持站姿，忽略旧稿的步伐、剑光和无关事件。

## 故意漏一项，再把两根骨指到一起

这两条仅用于复现拒绝。正常工作可直接进行下一节。

```powershell
$bad = (Get-Content -Raw -Encoding utf8 take.json | ConvertFrom-Json).transfer
$bad.attachments = @{}
@{transfer=$bad} | ConvertTo-Json -Compress -Depth 8 | node $cli ai courier.json do - --brief --out rejected.json
$bad = (Get-Content -Raw -Encoding utf8 take.json | ConvertFrom-Json).transfer
$bad.bones.wrist = 'reach'
@{transfer=$bad} | ConvertTo-Json -Compress -Depth 8 | node $cli ai courier.json do - --brief --out rejected.json
Test-Path -LiteralPath rejected.json
```

第一次指向 `transfer.attachments.blade`，候选为 `compass`。第二次指向 `transfer.bones.wrist`，说明 `arm` 与 `wrist` 都指到了 `reach`。两次均应失败，最后输出 `False`。

## 修正、试算、保存并重看

[示例生成器](ai-transfer-demo.mjs) 已写好修正后的 `take.json`。`mirror` 反向，`rebind` 允许重绑已有网格，`play` 把新片段挂到主轴。

```json
{"transfer":{"from":"guard.json","parts":{"sleeve":"mitt"},"motion":"main","mirror":true,"rebind":true,"play":true,"bones":{"hip":"pilot","torso":"shell","arm":"reach","wrist":"handle"},"constraints":{"grip":"hinge"},"attachments":{"blade":"compass"}},"times":[0,0.25,0.5,0.75]}
```

```powershell
node $cli ai courier.json do take.json --brief --sheet courier-review.png
```

先看回执中的 `firstBinding.points` 应为 `[24,45]`，`omitted:7` 表示按部件排除了 7 项，`skipped:0` 表示选中的动作均可迁移。主轴检查了 38 个时刻。打开 `courier-review.png`，上排为邮差原稿，下排为试算效果。重点看 0.25 秒灯是否出画、0.5 秒红袖和灯柄是否脱节。确认后另存，再从磁盘重开对照。

```powershell
node $cli ai courier.json do take.json --brief --out transferred.json --commands native.json --html courier.html
$frames | node $cli ai transferred.json see - --brief --compare guard.json --sheet transfer-pair.png
$frames | node $cli ai transferred.json see - --brief --compare courier.json --sheet repeat.png
Pop-Location
```

`transfer-pair.png` 上排挥剑、下排提灯，四列时间相同。`repeat.png` 应与试算图一致。打开 `courier.html` 能编辑生成的 `copy-main` 片段，一次撤销可还原重绑前状态。`--commands native.json` 用于复核，日常可省略。

## 换到自己的工程

- `from` 可指向 Studio 工程、绑定库或关键形模板。相对路径按请求文件的目录解析，内联或标准输入按当前目录解析。省略 `from` 可在同一稿内镜像，例见[双翅测试](../test_ai_transfer_templates.mjs)。同名控制默认复用，指定 `create:true` 可创建缺少的参数和已选骨。局部部件的解剖对应关系由制作者选择。
- 指定 `parts` 时只取相关的蒙皮、关键形和所选动作的关联通道。`motion` 接受 `main`、片段名或列表。只取动作不指定部件或设置 `whole:true` 时，带入整段直接键与事件。`main` 指主轴直接键，不会把多层混合和音频烘成一个片段。库和模板沿用原选区。
- 保留目标权重时省去 `rebind`。重绑与已锁权重冲突会拒绝。`sourceBounds` 和 `bounds` 按各自的 SVG 名指定本地 `[x,y,宽,高]`，不含外层变换。本例把 `bounds.mitt` 改为 `[154,127,95,52]` 后，5 点落到原网格外，最大距离约 0.432。`maxDistance:0.4` 拒绝，`0.44` 接受并报告外投。先核对材料范围再放宽容差。
- `allowPartial:true` 仅用于接受可跳过的缺项，查看完整回执的 `first`。`play:false` 仅存片段，此时检查的是当前主轴。多个片段用 `play:{"clip":"copy-poke"}` 指定要预览的新片段。`transfer.check` 支持 `from`、`to` 和 `fps`，超过 513 个时刻需分段。离散采样无法排除任意时刻的穿帮。
- 参考 [Cubism 的模板部件配对方法](https://docs.live2d.com/en/cubism-editor-manual/template/) 和 [Spine 的动作迁移条件](https://esotericsoftware.com/spine-import)。本例使用 Studio 原生工程和材料空间重采样，未读取专有工程。

## 复测结果

[12 次真实调用](../roadmap-evidence/ai-transfer.json) 含两次拒绝和两次重新读盘。命令加请求共 2,203 UTF-8 字节、626 个 o200k_base token，回执 2,152 字节、678 个 token，图像另计。单次配方为 279 字节、88 个 token。展开 8 条原生命令连同相同校样时刻为 5,956 字节、2,634 个 token，独立执行后保存的工程逐字节相同。

[原生计算](../test_ai_transfer.mjs) 核对了 241 个时刻的灯心与 8,145 次横向材料偏移。[浏览器验证](../test_ai_transfer_browser.py) 在编辑器和独立播放器各重放 121 个时刻，灯心误差低于 0.000001 个画布单位，灯环最小画边余量 12.248，手套未翻面。试算图与重开图逐字节相同。
