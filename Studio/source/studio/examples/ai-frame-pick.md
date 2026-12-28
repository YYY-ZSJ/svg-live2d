# 暂停接星，改一笔前臂随动

目标是让接住星核时的青色袖面多跟随一点肩骨，保住肘部接缝。这个练习只改权重，保留原片。

取[接星案例](artist-star-catch/README.md)生成的 `catch.svgrig.json` 或放映页下载的工程，复制为 `star.json`。以下命令在含 `studio` 的目录运行。片子以 1536 × 1536、每秒 60 帧从主轴零秒输出，F156 对应 2.6 秒。换尺寸后需要重新选点。

## 从一帧定位

```powershell
$q = '{"frame":[156,60],"pixels":[1536,1536],"points":[[430,1096]],"weights":true}'
node studio/cli.mjs ai star.json pick $q
```

在 `cols` 里找字段。命中 `fore-jade`，蒙皮是 `fore`，画布坐标为 `[89.65625,231.28125]`，肩权重约 0.01668。点的是袖面内部，第一笔可能看不出变化。需要核对接缝时可另查 `weights`，把同一组画布坐标填给 `pick`。

## 看相同时刻和相同局部

以下用 PowerShell 7.3 及以上的标准原生命令参数传递方式。核对当前修订号，接星案例为 7。先试一笔，检查松肘、接住、下沉三个时刻。笔刷半径用画布单位。局部范围是左上角和宽高。

```powershell
$small = '{"revision":7,"weights":{"stroke":{"id":"fore","at":2.6,"path":[[89.65625,231.28125]],"bone":"shoulder","mode":"add","weight":0.03,"radius":9},"strict":true},"region":[54,191,84,72],"times":[2.4,2.6,2.8]}'
node studio/cli.mjs ai star.json do $small --sheet trial.png --brief
$wide = $small.Replace('"weight":0.03,"radius":9','"weight":0.05,"radius":15')
node studio/cli.mjs ai star.json do $wide --sheet check.png --brief --out paint.json
node studio/cli.mjs ai paint.json pick $q
```

首笔触及 7 个顶点，三个局部的变化像素都为 0。回到原稿扩大半径，第二笔触及 18 个顶点，三个局部分别计到 317、297、334 个变化像素，肩权重增至约 0.02736。查看 `check.png` 核对金线、星形与外轮廓。试刷的 176 个姿态检查没有翻面，画面统计只对应这三个局部。要交片还要复核其余时刻。

## 在副本上核对撤销和重做

```powershell
Copy-Item -LiteralPath paint.json -Destination history.json
node studio/cli.mjs undo history.json
node studio/cli.mjs ai history.json pick $q
node studio/cli.mjs redo history.json
node studio/cli.mjs ai history.json pick $q
```

两次读回的命中、坐标、权重分别与原稿和第二笔一致。[逐次回执和计量](../roadmap-evidence/film-pick.json)来自放映页的动作版工程。前四次调用输入 322、输出 458 个 Token。含撤销、重做及两次重开复查，共八次，输入 442、输出 658。按 `verify_cli_cost.Calls` 的命令参数和标准输出，以 `o200k_base` 实测。文件复制、图像、思考和对话没有计入。
