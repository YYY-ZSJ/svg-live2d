# 让纸蝶落在会动的耳扣上

![上排为纸蝶最初落点，下排从 6.5 秒接管，到第 400 帧贴住耳扣，头部转动时跟随](../roadmap-evidence/ai-contact-drawing.png)

纸蝶有独立骨骼，耳扣画在随头部变形的组里。纸蝶落定后，耳扣还会动。AI 先看构图，选中蝶尾的局部原点和耳扣上的那颗珠子。Studio 逐时刻测量实际绘片位置，给接触约束写入目标键。头部转动、悬停时的翅膀和飞入画面的轨道都保留。

## 复跑

用 PowerShell 7 从仓库根目录运行，输出使用新目录。第一步重建本机示例，以下练习只需其中的 `first.svgrig.json`，独立于正片的表演修订。

```powershell
node studio/cli.mjs ai help --find 跟随绘片
$cli = (Resolve-Path studio/cli.mjs).Path
python -B -X utf8 studio/examples/portrait-turn/replay.py --out paper-run --build-only
Push-Location paper-run
Copy-Item first.svgrig.json actor-start.json
$pin = '{"bone":"paper","point":[0,0],"drawing":"stud","target":[355,65],"from":6.666666666666667,"to":8.8,"fps":120,"maxError":0.06,"fadeFrames":20}'
node $cli ai actor-start.json contact $pin
$edit = '{"contact":' + $pin + ',"region":[291,10,134,111]}'
node $cli ai actor-start.json do $edit --out close.json --sheet proof.png --html close.html --brief
$check = '{"from":6.666666666666667,"to":8.8,"fps":240,"tolerance":0.06,"contacts":[{"id":"tail","a":{"target":"stud","point":[355,65]},"b":{"bone":"paper","point":[0,0]}}]}'
node $cli ai close.json see --audit $check --report check.json --brief
node $cli ai close.json contact ($pin.Replace('"fps":120','"fps":180'))
Pop-Location
```

`from` 到 `to` 用秒。影片每秒 60 帧，第 400 帧开始接触，`fps:120` 指定每秒 120 次求值。`fadeFrames:20` 把接管提前到 6.5 秒开始淡入。`point` 是要移动的骨上局部点。`drawing` 指目标绘片，`target` 是其局部坐标。原画上的点可加 `space:"svg"`。若使用 `axis:"y"`，只补偿世界坐标中的上下偏移。

## 核对与边界

- 120 Hz 首测峰值 11.83905，独立 60 Hz 测量为 11.83648。完成后两条坐标轨各有 49 个普通线性键。权重和目标同属一个原生事务，能整体撤销。原动画的固有骨骼键和参数轨逐项相同。上图第一列在过渡开始，改前改后像素一致。
- 重开后 `--audit` 以每秒 240 次加关键边界共查 530 个时刻，峰值 0.05576 个画布单位，发生在约 8.07917 秒。另用每秒 180 次的 `contact` 查询，峰值 0.05574。离散复核只覆盖所查时刻。
- 测量需要本机 Chrome 与 Studio 自有出图环境。CLI 生成的权重、目标轨和约束可直接进编辑页。静态目标只需约束和权重。混合层、旧约束或后续烘焙造成冲突，或移动目标本身，试算会报错。改画、变速或移动耳扣后，继续用 `drawing` 查询新位置。只查 `contact '{"pin":"pin-1"}'` 会检查已存目标轨，无法发现耳扣已经换位。
- [命令计量器](../verify_cli_cost.py)以 `o200k_base` 对紧凑 JSON 和短文件名实测。查询、另存校样、密采、再次查目标共 4 次，请求 343、回执 430 个词元。其中改稿 107 / 131，图像和上游制作另计。实测使用 `actor.json` 和 `edit.html`，复跑时改为 `actor-start.json`、`close.html` 避免覆盖示例配方与编辑页。以上为一次局部修订的成本，完整立绘拆件和表演另行记录。