# 给分层机械臂装一张网格，半秒碰到十字

![肩章、袖身和手掌共用一张网格，半秒时手腕落在原稿十字处](../roadmap-evidence/ai-groups.png)

[原画工程](ai-arm.svgrig.json)的肩章底下有两个没名字的圆。先用分件图确认深蓝外圈和青色内盘，把它们包成 `badge`，再与袖子、手掌一起包成 `limb`。当手腕移到目标点时，高光、轮廓和手掌跟着同一张网格运动。上方的轮毂 `hub` 留在原处。

## 一笔完成

已有 ID 时，给原来的 `do` 请求增加 `"groups":{"limb":["sleeve","hand"]}`，同批可直接用 `limb` 做 `rig.targets` 或 `pin.target`。有匿名绘片时，用 `find` 返回的修订号、父组、元素地址和标签做 `identify`。本例的两次编组写为

```json
{"groups":{"badge":["rim","disk"],"limb":["badge","sleeve","hand"]}}
```

- `groups` 在 `identify` 之后、`rig` 和 `pin` 之前执行。后组可用已建的前组。按对象键序执行，组名宜用字母开头，纯数字键可能先被排序。
- 每组选择连续的同级元素。即使成员列表反写，仍按原画次序绘制。组的父层及其变换不变。若有依赖父子结构的 CSS 选择器，检查校样里的颜色和轮廓。参考 [MDN 的 SVG 分组说明](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/g)。
- 回执若在 `groups.limb` 报错，先核对该组的层级、缺失成员及中间的绘片。不能跨层或自动越过其它绘片。需要拆成多组时可另用 `ops` 的 `group` 和 `splitRuns:true`。原来的 `ops` 仍晚于装骨。
- 在 `studio` 目录用 `node cli.mjs ai help --find 编组` 可查完整配方。在仓库根目录运行下列 PowerShell 7.4 及以上版本命令，先核对匿名层和试算结果，再写入新的输出目录。

```powershell
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
New-Item -ItemType Directory .out/next/spine26/arm-lesson | Out-Null
Push-Location .out/next/spine26/arm-lesson
$file='../../../../studio/examples/ai-arm.svgrig.json'
$cli='../../../../studio/cli.mjs'
node $cli ai $file find '{"parts":"armature"}'
node $cli ai $file find '{"parts":"armature","unnamed":true}' --sheet parts.png --brief
$request=(node $cli ai help group example | ConvertFrom-Json).example | ConvertTo-Json -Compress -Depth 10
$request | node $cli ai $file do - --brief
$request | node $cli ai $file do - --brief --sheet bend.png --out rigged-arm.json
node $cli undo rigged-arm.json
node $cli redo rigged-arm.json
Pop-Location
```

看 [分件图](../roadmap-evidence/ai-group-parts.png) 的 00、01 对应肩章外圈和内盘，`bend.png` 比较静止、过渡和半秒触点。另存后 9 条原生命令占 1 个历史位置，重开撤销到 0，再重做到 1。修订号依次为 1、2、3。

## 实测

在 `studio` 运行 `node --test test_ai_groups.mjs`，检查原生分步与同批的源图、骨骼和动画，另验祖先旋转、镜像、非均匀缩放、挂点、拒写和回滚。两骨控制一张 9×3 网格，共 40 个顶点。用原生 SDK 每秒 60 次检查 0 至 1 秒，含末端共 61 个时刻，手腕到目标的最大距离小于 0.0000001 个画布单位。

本机用离线软件浏览器对 180×120 的原图与透明描边副本分别检查上述 61 个时刻。副本移除纸底，肩章外圈、袖身及手掌的首层轮廓加 3 单位圆角描边。原先分两次写入与同批写入的全部 122 对画面，RGBA 逐通道相同。副本静止时的可见像素在原画、编组和绑定后均为 3,723。0 秒到半秒，原工程有 3,426 像素变化，描边副本有 4,086 像素变化。以上只涵盖这两份画面和取样时刻。

| 已知部件后的写入操作 | 调用 | 输入 / 回执 UTF-8 字节 | 输入 / 回执词元 |
|---|---:|---:|---:|
| 机械臂先命名和编组，再装骨 | 2 | 568 / 179 | 187 / 57 |
| 机械臂同批 | 1 | 432 / 112 | 148 / 36 |
| 本机八件前臂先编组，再装骨 | 2 | 409 / 180 | 132 / 57 |
| 本机八件前臂同批 | 1 | 303 / 113 | 101 / 36 |

用 `o200k_base` 分别统计实际命令和去掉首尾空白的标准输出。命令以 `node ../../../../studio/cli.mjs ai` 开始，使用短文件名、紧凑 JSON、`--brief --out`，不计 shell 引号、分件图、试算和图片。八件前臂只在本机做独立数值对照，原画、绑定及动画与分步相同，129 个检查时刻通过。
