# 从一条路径拆出绘片，再做单眼眨眼

先观察原画中哪些墨色连成一片、哪些是留空的孔，确认转头和抬翼时需要补出的遮挡面。Studio 可以给出段号、两套坐标、重合关系和成品差异。绘片的含义、补线走向和动作意图由制作者判断。

## 找到切口

在仓库根目录用短词取当前命令。换成自己工程中的名字和坐标。

```powershell
node studio/cli.mjs ai help --find "拆片+按段号截取+查内孔+生成眼线+单眼眨眼"
'{"ids":["body","wing"],"contours":true}' | node studio/cli.mjs ai work.json find -
'{"contours":"body","nested":true}' | node studio/cli.mjs ai work.json find -
'{"contours":"body","segments":[4,9]}' | node studio/cli.mjs ai work.json find -
```

多件用 `ids` 加 `contours:true`，按输入顺序列出每条路径的轮廓号、首末绘制段、是否显式 Z 闭合及原画包围盒。`firstDraw` 和 `lastDraw` 排除 M、Z。开放轮廓只能查看，不能按闭合段切出。一次可查 1–20 条路径，默认返回 8 行，每页最多 24 行。用 `next` 作下一次 `cursor`。

单件 `contours:"body"` 的 `start`、`end` 保留原始范围，包含原有 M、Z。`contours` 返回的子路径号与段号是两种编号。`nested` 给出包含候选，反向绕行只是线索。用眼窗、重叠实色和背景留白辨明用途。重新查到 `revision` 后再修改。

| 原画结构 | `do` 请求中的一种操作 | 注意点 |
| --- | --- | --- |
| 一条 path 含几块独立实色 | `{"revision":0,"separate":[{"id":"ink","newId":"feather","contour":0}]}` | 新件放在原件同一层级。拆出其中一块后原件至少留一条子路径 |
| 一条轮廓只切连续几段 | `{"revision":0,"separate":[{"id":"body","newId":"head","segments":[4,9],"space":"svg","join":[24,35,62,35],"back":[62,44,24,44]}]}` | `segments` 首尾都算，不能跨 M、Z。`join` 从段首到段尾修原件，`back` 从段尾回到段首收新件 |

两处连接各填三次曲线的两个控制点，直线用 `"line"`。不写 `back` 会沿 `join` 反向走。默认填绘片局部坐标，`space:"svg"` 用原画坐标。原件和新件可保持不同的回接弧，为转动留出重叠。驱动前再做编组和装骨。原件改了路径后，再切同一件要重查段号。

原有局部绑定和网格会先做兼容检查。能复用的整片骨权重会复制，可共用的网格会连接到同一主网格。已绑定轮廓键、补片管理或无法安全拆开的其他直接绑定会返回原因。先用副本确认原稿，再选择上移到父组、重绑或改切口。

## 补画后同批绑定

用 `node studio/cli.mjs ai help svg draw` 取一条可直接在 `studio/examples/ai-arm.svgrig.json` 试算的请求。先挂一根绳，再让下端的短穗从原姿势摆动 12 度。试算后再决定是否另存。

`identify` 给匿名件命名，`separate` 按已查的原稿轮廓拆片，顶层 `create` 依次补画，随后才执行 `groups`、`head` 和 `rig`。`create` 的元素用 `id`、`tag`、`attrs`，需要时加 `parent`、`before` 或 `text`。原生 `ops` 仍在 `rig` 之后执行，适合顺序依赖原生操作的请求。新件也要装骨时，把创建行移到顶层 `create`，去掉每行的 `op`。无需把其他命令搬到另一批。

`rig` 的骨根和骨尖取原画坐标。局部 `angle` 取决于父骨方向，向下的父骨下，水平向右的子骨静止角是 −90°。只需相对摆动时用 `dAngle`。关键形 `form.set` 的 `pivot` 在绘片局部，带缩放或平移的组先换算支点。

## 让坏拆片在写入前停下来

直接由 `use` 引用的原路径在拆开后会少一片。只匹配旧件的部分 CSS 规则也会让新件变色。遇到这类依赖会指到具体的 `separate[i]`。可把复用关系放到两件共有的父组，确立两件相同的样式，再做实际渲染检查。静态检查无法还原所有选择器和浏览器环境。

对应该保持静止画面的任务，先设 `--audit` 为下面内容，加 `--sheet`、`--report` 看改动位置。局部图用 `region` 指定。已有动画还要抽查运动包络和遮挡。

```json
{"frames":[0,0],"fps":60,"change":{"maxPixels":0,"pixels":[240,120]}}
```

[真实浏览器练习](../test_ai_drawing_proof.py)以一条 evenodd 复合路径测试。抽出内孔会把 40 × 40 像素的空白填满。`change-excess` 阻止输出，报告定位在 `[40,40,40,40]`。抽出旁边的实色块则通过，同一文件重新加载后可以撤销和重做。描边、半透明边缘、对象包围盒渐变和重叠填色都可能在拆片时改变观感。先看图，再决定业务上是否容许差异。

## 只给缺少上睫的眼窗生成笔画

```json
{
  "head": {
    "eyes": {
      "L": {"white":"whiteL","iris":"irisL","blink":"blinkL","lash":{"id":"edgeL","stroke":"#31102d","width":5}},
      "R": {"white":"whiteR","iris":"irisR","blink":"blinkR","lash":{"id":"edgeR","stroke":"#31102d","width":5}}
    }
  },
  "keys": {"params":{"blinkL":[[0,0],[0.5,1],[1,0]]}}
}
```

- 眼窗支持 `path`、`ellipse` 和 `circle`。左右眼指定不同的参数名可独立闭合，省略时共用 `blink`。使用原稿时按实际情况填上高光 `light`、厚边 `rim`、下睫 `lower` 等绘片。
- `lash` 从眼窗上缘采样，用新建的描边路径和可编辑的形变键移动中线，避免全闭时把笔画压扁。默认在眼白、虹膜、高光之上，遇到前景可用 `before` 指定同级 ID。要转头时把眼窗、虹膜和睫线放在同一个具名眼组下，驱动整组。眼窗已有独立变形或动态轮廓时请另画和校准。改了眼窗形状也要重查睫线。若 CSS 管理路径或坐标，先把几何落实成 SVG 属性。闭合线偏出时工具会重选上缘采样，仍无解时请手工定锚。已有轮廓键与新睫线重名会终止这一批，换一个 `lash.id` 后重试。
- 有手绘上睫的原稿使用 `upper`，不要同时给同一眼设置 `lash`。手绘睫线在深闭时需要另查厚度、翻转和接替，见[睫线校验](portrait-turn/eyelashes.md)。`ai help head wink` 的例子适用于 `examples/face-plan.svg`。
- 通过 `--audit` 的 `watch` 检查两条线在原图中的实际贡献。门槛随取景和分辨率调整。对比半闭左右和全闭附近一到两帧，再看眼角、眼白和瞳孔是否露出。`watch` 只用来定位异常，线型和闭眼节奏要靠校样确认。

```json
{"frames":[0,60],"fps":60,"watch":{"ids":["edgeL","edgeR"],"pixels":[480,240],"minPixels":10}}
```

可在 `studio` 内运行 `python -B -X utf8 -m unittest test_ai_drawing_proof`，并用 `node --test test_ai_separate.mjs test_face_lash.mjs` 核对原生路径、撤销与错误定位。完整实作见[夜空接星](artist-catch28/README.md)。
