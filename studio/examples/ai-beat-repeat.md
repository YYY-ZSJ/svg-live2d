# 用一轮脚步写出跑动和急停

在仓库根目录用 `node studio/cli.mjs ai help --find 循环步态` 取一条例子。[心跳接力](artist-run/README.md)里，用同一段模板配合位移写连续跑步，用单独的键写急停和换手。启发来自 [Blender 曲线循环和增量重复](https://docs.blender.org/manual/en/5.0/editors/graph_editor/fcurves/modifiers.html)。Studio 在试算中把有限段展开为原生时间轴键，保存后可单独移动某一次落脚。

这里用纸上手臂的末端标记练习。在 PowerShell 7 运行。一次试算同时装骨、制作两段不等长运动和检查结果，保留原稿。

```powershell
$task = '{"rig":[{"id":"tip","root":[130,45],"targets":["hand"]}],"keys":{"fps":30,"curve":"pchip","bones":{"tip":{"times":[0,2,4,8,14,16,18,20,28,30],"dx":[0,0,6,10,20,20,20,24,36,36],"dy":[0,0,-8,0,0,0,0,-5,0,0]}},"repeat":[{"bones":["tip"],"every":6,"to":14,"add":{"dx":10}},{"bones":["tip"],"from":16,"every":6,"to":28,"add":{"dx":8}}]}}'
node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json do $task --out steps.json --html steps.html --sheet steps.png --audit --brief
```

- 第 0、2 帧保持不动，第 4 帧抬高。第 6 帧回落，每轮横向再前进 10。第 8 帧单独写了键，以明写值为准，后面的轮次仍从原始首轮计算。
- `from` 省略时从第 0 帧开始。首轮含 `from`，直到 `from + every` 之前。`to` 是停止展开的第一帧，可停在半轮。终点需要收势就单独打键。相邻段可首尾相接。
- 只复制同批、同名直写通道的首轮键。`add` 的键名与列名相同，如 `dx` 或 `x`。每次用首值加整数倍增量，`digits` 只给自动生成的值取小数位。手写附带曲线会保留。`null` 代表未明写，不能用来删除重复键。
- 镜像、错开起跳或让影子跟随时用 `copy`。执行顺序是重复、复制、按 `fps` 转秒、对整轨求曲线。时刻均为从 0 计的整数帧。`snap` 仍以秒计。已有工程旧键不会自动清除。
- 要重复主轴参数，例如眨眼，用一组 `{"params":["blink"],"every":90,"to":450}`，数据放在同批 `keys.params` 或 `columns`。每组只选骨或参数之一。不要在同一对象上重叠两个窗口。

[可运行的回归](../test_ai_key_repeat.mjs)检查分数帧率、镜像错相、半轮急停、早晚两段、端点例外、局部改键、撤销、重开与错误输入。旧项目若已有整条曲线，补两个相隔很远的键时，要留意中间旧键的切线。分开写或把完整选区交给 PCHIP。