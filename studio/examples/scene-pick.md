# 从影片上的一个像素定位到演员和动作

在 `studio` 目录打开 PowerShell 7。前三节复用[微光分场计划](scene-plan.json)，只生成两个新工程。原片和调整版请选尚未使用的文件名。

## 先找第 88 帧的三个位置

```powershell
node cli.mjs scene-plan examples/scene-plan.json reply.scene.json
'{"source":"reply.scene.json","focus":{"pick":{"frame":88,"pixels":[1280,720],"points":[[888,360],[291,360],[8,9]]}}}' | node cli.mjs scene-plan -
```

`focus.passes` 给出当前幕和幕内帧，`focus.samples` 顺序与输入相同。第 88 帧是第二幕“回应”的第 40 帧。帧号、幕索引和演员索引都从 0 算起。第一个点的返回值可直接用来定位角色和动作。

| 画面像素 | 几何候选 | 角色原画坐标 | 角色时钟 |
| --- | --- | --- | --- |
| [888,360] | 幕 1、演员 1、模型 b | [389.404762,365.595238] | 主轴 1.666667 秒，叠加片段 dialogue 1.466667 秒 |
| [291,360] | 幕 1、演员 0、模型 a | [128.25,128.25] | 主轴 1.666667 秒 |
| [8,9] | 无 | — | — |

第一个像素取中心 [888.5,360.5]。演员中心在 [889,360]，缩放为 0.84。模型 b 的画布是 [34,45,712,640]，中心为 [390,365]。因此像素对应的原画位置为 [390 − 0.5/0.84, 365 + 0.5/0.84]。有相机推移、旋转或演员镜像时，命令先逆转镜头，再逆转演员变换，并保留角色画布的起点偏移。

**几何结果只说明角色画布覆盖了取样点。** 透明留白、遮罩、其他演员、背景和字幕都可能改变最终画面。需要定位绘片时，在 `pick` 内加 `"hit":true`，读取各候选的 `hit.state`、`hit.target`、`hit.skin` 等，由单角色姿态命中逻辑进一步核对。几何模式不启动浏览器。单角色命中也不能证明该角色贡献了成片像素的全部颜色。

## 只改这个演员的局部帧

取第一个候选的 `shot`、`actor` 和 `local` 作为编辑位置。这里把该帧的横坐标从 889 改为 895，仍在同一个成片像素取样。第一条只试算，第二条另存，第三条重开复核。

```powershell
$edit = '{"source":"reply.scene.json","edits":[{"shot":1,"actor":1,"frame":40,"x":895}],"focus":{"pick":{"frame":88,"pixels":[1280,720],"points":[[888,360]]}}}'
$edit | node cli.mjs scene-plan -
$edit | node cli.mjs scene-plan - adjusted.scene.json
'{"source":"adjusted.scene.json","focus":{"pick":{"frame":88,"pixels":[1280,720],"points":[[888,360]]}}}' | node cli.mjs scene-plan -
```

试算、保存和重开的 `focus` 完全相同。角色原画横坐标变为 382.261905，和改前相差 6/0.84。这个操作写入角色变换键，前后插值也会随之更新。若要改镜头，用 `passes` 中同一幕的 `local`，并省略 `actor`。可追加 `--sheet 新图.png` 查看该绝对帧。

## 同一个像素可能对应两幕

```powershell
'{"source":"reply.scene.json","edits":[{"shot":1,"transition":{"kind":"dissolve","frames":12}}],"focus":{"pick":{"frame":42,"pixels":[1280,720],"points":[[640,360]]}}}' | node cli.mjs scene-plan -
```

新幕从绝对第 36 帧开始。第 42 帧在新幕中为第 6 帧，在旧幕中为第 42 帧。两幕的合成权重分别为 13/24 和 11/24。改用 `wipe-left` 或 `wipe-right` 时，取样只保留像素所属一侧。每幕横向裁切范围为左闭右开区间 `[left,right)`。

## 比较演员对一个像素的影响

目标是让琥珀走进林间时，耳内映上暖光，第一幕和第三幕仍保持原样。从离线作品选的「月下会合」下载分场工程，另存为 `film.scene.json`。以下在源码的 `studio` 目录执行，便携包中为 `Studio/source/studio`。示范用 PowerShell 7。

```powershell
$look = '{"source":"film.scene.json","focus":{"pick":{"frame":90,"pixels":[1280,720],"points":[[372,452]],"hit":true,"impact":true}}}'
$look | node cli.mjs scene-plan - --sheet before.png
```

`hit` 查角色局部，`impact` 用成片合成器先画原帧，再依次移除候选演员重画。同一位演员对应多个取样点时只多画一帧。原帧返回 8 位直通道 `rgba`。每个候选的 `delta` 是移除后预乘 RGB 与 Alpha 四个通道中最大绝对差，取整到 0–255。颜色相同、被遮挡或低于量化精度都可能得到零。数值不可相加，也不能据此断言一条曲线贡献了全部变化。

| 同一点的取样结果 | 演员 | 角色局部命中 | 移除前后最大色差 |
|---|---|---|---:|
| 第二幕第 6 帧 | 1 / 0 | head 子路径 1，耳内 | 71 |
| 第一幕第 90 帧 | 0 / 0 | head 子路径 2，毛色 | 91 |

两幕共用模型 m1，原始修订号为 1。目标是第二幕，选择第一行，即使它的色差更小。根据回执的 `unnamed` 命名并改色。本批角色修改只指向一个输出模型时，可在查点的同时用 `--model` 取出该模型最近的可撤销工程。

```powershell
$edit = '{"source":"film.scene.json","focus":{"pick":{"frame":90,"pixels":[1280,720],"points":[[372,452]],"hit":true,"impact":true}},"edits":[{"shot":1,"actor":0,"model":"m1","fork":"lantern","do":{"revision":1,"identify":[{"parent":"head","at":[1],"tag":"path","id":"lantern"}],"paint":[{"id":"lantern","attrs":{"fill":"#ffbd69"}}]}}]}'
$edit | node cli.mjs scene-plan - --sheet proof.png
$edit | node cli.mjs scene-plan - warm.scene.json --model lantern.json
$look.Replace('film.scene.json','warm.scene.json') | node cli.mjs scene-plan - --sheet after.png
node cli.mjs undo lantern.json
node cli.mjs redo lantern.json
```

试算和重开校样字节一致，取样颜色由 [240,113,74,255] 变为 [246,158,91,255]。192 帧中只改变第 84–146 帧，均在第二幕第 84–151 帧以内。余下 129 张 PNG、混音 WAV 与编码后 AAC 逐字节相同。独立角色的撤销和重做只改 `lantern.json`。6 次调用实测输入 397、输出 1,870 个词元。[计量与成片指纹](../roadmap-evidence/scene-impact.json)

默认比较白底 MP4 编码前的原生画面，画幅来自工程。缩略图点击会映射到原画幅上包含该点的像素。画外返回 `rgba:null`。需要对齐透明影片时可设 `"impact":{"transparent":true,"supersample":2}`，倍率可选 1、2、4，校样使用相同设置。字幕、背景、前景、镜头和转场参与比较。仅测本页几何候选，画布外的光晕与其他页的演员不会因此自动加入。压缩后的视频还可能有色差。

```powershell
python -B -X utf8 -m unittest test_scene_impact
```

## 时间、坐标与分页

- `frame` 可填绝对帧号，也可填 `[12,"24000/1001"]`。用 `at` 或 `time` 输入影片秒数时，取该时刻正在显示的一帧。三种输入只选一个，片尾时刻不计入。返回的 `absolute` 和 `at` 是成片帧号及该帧起始秒数。
- `points` 接受 1 至 24 个点。给出 `pixels:[宽,高]` 时，输入从零开始的整数像素，按完整画面宽高还原中心，先去除截图中的黑边和界面。省略 `pixels` 则填影片自身的连续画布坐标。`stage` 代表换算后的影片位置，候选里的 `point` 已在角色画布空间。
- `state` 为 `outside` 表示画外，`empty` 表示没有符合几何条件的演员，`candidates` 表示有候选。先列新幕，再列旧幕，每幕从前排到后排。各点默认最多返回 4 项，`total` 给出候选总数。可用 `limit` 指定 1 至 8 项，将 `next` 作为下次的 `cursor`。分页值对本次所有点生效。
- 多个点重复命中同一演员时可加 `detail:"table"`。按 `cols` 解读 `rows`，每行的 `picks` 按 `pickCols` 解读，`ref` 指向 `actors` 的零起序号。
- `weight` 是转场、相机透明度、演员透明度的乘积。完全透明的镜头和演员会跳过。该数值不代表绘片透明度或命中概率。
- `mode` 为 `master` 或 `overlay` 时，`time` 是该演员当前主轴的秒数。为 `clip` 时，演员正在独立播放所选片段，`time` 指该片段的时间轴。叠加时 `clipTime` 会计入片段偏移、倒放和循环，窗口外省略该值并返回 `clipWeight:0`。其他生效的主轴动作层可在 `layers` 里查看，最多返回末四项。
- 需要复用单模型取点时，使用演员当前装配的模型、`at:time` 和角色画布中的 `points:[point]`。独立动作或叠加实例可能与原始角色工程的主轴不同，此时优先使用分场 `hit:true`。

上面六次几何命令共输入 1,039 字节、308 个 token，输出 4,172 字节、1,458 个 token。示例工程约 2.1 MB，整个流程无需读取工程正文。详见[几何验收和计量记录](../roadmap-evidence/scene-pick.json)。

```powershell
node --test --test-concurrency=1 test_scene_pick.mjs
```

## 只给第二幕换宝石、调绶带

以下另用[绶带扣](ai-latch.svgrig.json)建立两幕，让同一个角色 a 出场两次。先在第 36 帧定位，取第二幕的第 12 帧。`scene-plan` 省略所有输出参数就只试算。

```powershell
'{"width":240,"height":190,"models":{"a":"examples/ai-latch.svgrig.json"},"shots":[{"frames":24,"actors":[{"model":"a","scale":1}]},{"frames":24,"actors":[{"model":"a","scale":1}]}]}' | node cli.mjs scene-plan - ribbon.scene.json
'{"source":"ribbon.scene.json","focus":{"pick":{"frame":36,"pixels":[240,190],"points":[[172,89]]}}}' | node cli.mjs scene-plan -
'{"source":"ribbon.scene.json","focus":{"shot":1,"actor":0,"frame":12}}' | node cli.mjs scene-plan - --model a.json
$gem = '{"ids":["gem"],"detail":true}'
$force = '{"kind":"constraints","ids":["drag.end"],"select":["forceX","forceY","space"]}'
node cli.mjs ai a.json find $gem
node cli.mjs ai a.json find $force
```

候选的原画位置是 [172.5,89.5]，演员主轴为 0.5 秒。示例已知宝石叫 `gem`，末节摆链叫 `drag.end`。第一轮查询得到宝石填色 `#fff2d5`、骨空间外力 [−248,90]、修订号 0。未知稿可先用 `hit:true` 查绘片，再用 `--model` 提取角色查控制器。

把候选的 `shot`、`actor` 和 `model` 填进同一条编辑，`fork` 填尚未使用的模型 ID。这里仅将第二幕的这次出场分离为 `night`。第一条试算，第二条同时另存影片和带撤销记录的独立角色，第三条从新影片重开角色，再查这两处。

```powershell
$branch = '{"source":"ribbon.scene.json","edits":[{"shot":1,"actor":0,"model":"a","fork":"night","do":{"revision":0,"paint":[{"id":"gem","attrs":{"fill":"#33ddff"}}],"adjust":{"kind":"constraints","ids":["drag.end"],"set":{"forceX":-1450}}}}],"focus":{"shot":1,"actor":0,"frame":12}}'
$branch | node cli.mjs scene-plan -
$branch | node cli.mjs scene-plan - retouch.scene.json --model night.json
'{"source":"retouch.scene.json","focus":{"shot":1,"actor":0,"frame":12}}' | node cli.mjs scene-plan - --model again.json
node cli.mjs ai again.json find $gem
node cli.mjs ai again.json find $force
```

`forks` 返回来源模型、目标模型和修订号 0 → 1。重开后填色是 `#33ddff`，骨空间外力是 [−1450,90]。此次改动作用于该演员整段出场，`focus.frame` 仅指定复核时刻。原生播放器在两幕各比对 24 帧，第一幕末骨矩阵逐帧相同，第二幕末骨的原点和两轴端点最大位移为 1.35835 个原画单位，出现在幕内第 6 帧。

- `shot` 和 `actor` 必填。重名时用序号。建议同时提供来源 `model` 和 `do.revision`，选错角色或版本过期会在写入前报错。不要同批用 `models.a` 全局替换原角色。
- `do` 接受角色编辑的内联请求，共用参数校验和试算。需读取外部文件的制作步骤请在独立角色中执行。若操作会写入影片无法保存的角色字段，或删除当前演员正在使用的片段，整批拒绝。
- `--model` 需要 `focus:{shot,actor}`。独立工程保留角色库的原动作层和声音附件。演员的片段选择和临时叠加时钟保留在影片。上面的 `night.json` 能一次撤回两项修改，后来从影片提取的 `again.json` 保留修订号，撤销历史重新开始。

### 继续改同一出场，保留两次撤销

独立角色继续用当前 `model` 和新修订号就能原位试算，仍须另存成片工程。指定 `resume` 读取上次 `--model` 的工程并核对版本与实际内容。计划文件里的路径相对计划，标准输入的路径相对当前目录。以下一条同时改外力、保留上一版历史、另存成片和角色。

```powershell
'{"source":"retouch.scene.json","edits":[{"shot":1,"actor":0,"model":"night","resume":"night.json","do":{"revision":1,"adjust":{"kind":"constraints","ids":["drag.end"],"set":{"forceX":-735}}}}],"focus":{"shot":1,"actor":0,"frame":12}}' | node cli.mjs scene-plan - revised.scene.json --model revised.json
```

`revisions` 给出 `night` 的 1 → 2，模型总数保持两个。重开 `revised.json` 撤销一次回到青色宝石和 −1450，再撤销一次回到分离前。省略 `resume` 时影片仍保留版本号，角色仅能撤回本次操作。同一计划中分离后继续改，自动沿用本批历史。还有其他演员引用时，用新 `fork`，直接修改会拒绝写盘。

### 已在独立角色工程完成改稿，装回同一演员

先查 `night` 的引用。核对 `matches` 只有幕 1 演员 0 的模型 `night`，且没有 `next`，再执行后两条。**同名 `models` 替换会影响所有引用。** 若已新增其他出场，继续用上面的 `fork` 分离本次修改。

```powershell
'{"source":"retouch.scene.json","focus":{"find":"night","kind":"actor"}}' | node cli.mjs scene-plan -
node cli.mjs ai night.json do '{"revision":1,"adjust":{"kind":"constraints","ids":["drag.end"],"set":{"forceX":-735}}}' --brief --out night2.json
'{"source":"retouch.scene.json","models":{"night":"night2.json"},"focus":{"shot":1,"actor":0,"frame":12}}' | node cli.mjs scene-plan - final.scene.json
```

重开 `final.scene.json`，该演员修订号为 2，保留蓝色宝石，横向外力变为 −735。第一幕仍用模型 a。以上 13 次调用包含建片、试算、另存、重开和局部查询，实测输入 2,211 字节、636 个 token，回执 3,267 字节、1,121 个 token。计量使用独立目录下的相对路径，详见[命令及核验记录](../roadmap-evidence/scene-actor-edit.json)。

```powershell
node --test --test-concurrency=1 test_scene_actor_edit.mjs
```
