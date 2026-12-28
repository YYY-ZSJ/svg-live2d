# 调整试袖支点后，接缝还会透底吗

[自制试袖](arm.svg)里，深灰上臂 `upper` 接着青绿色的 `sleeve`。浅色圆形袖扣 `pivot` 表示转轴，在接缝下半部另藏了一小块橙色内衬。故意把第一版轴心设在袖子中段，观察袖子抬起时会不会同时露出透明空白与内衬。

## 看局部再改轴

在仓库根目录执行。时间轴共 4 秒，检查前 1 秒的 16 fps 与末端，再补采第 4 秒。局部框只跨这道接缝，取样位置随后件上臂移动。

```powershell
New-Item -ItemType Directory -Path .out -Force | Out-Null
$arm = 'studio/examples/exposure-evidence/cloth/assistant-review/arm.svg'
'{"pin":{"target":"sleeve","kind":"clothing","root":[84,40],"tip":[104,40],"angle":-40,"at":0.5}}' | node studio/cli.mjs ai $arm do - --out .out/offset.json --brief
'{"times":[0,0.5,1]}' | node studio/cli.mjs ai .out/offset.json see - --sheet .out/initial.png --brief
'{"front":"sleeve","back":"upper","region":[56,33,10,14],"resolution":140,"fps":16,"to":1,"times":[4]}' | node studio/cli.mjs exposure .out/offset.json - .out/arm-seam.json --seam --sheet .out/arm-gap.png --brief
'{"region":[56,33,10,14],"tag":"circle","detail":true}' | node studio/cli.mjs ai .out/offset.json find -
'{"table":"parts","q":"sleeve","status":"confirmed"}' | node studio/cli.mjs binding-brief .out/offset.json -
```

圆心所在的包围框为 `[56,36,8,8]`，所以选择 `[60,40]`。绑定短表中该件已确认的旧编号是 `review/pin-sleeve`，把这个 ID 填进 `pin.replace`。这次只调轴，不再给 `at`，沿用原来的角度轨道。

```powershell
'{"pin":{"target":"sleeve","kind":"clothing","root":[60,40],"tip":[104,40],"replace":"review/pin-sleeve"}}' | node studio/cli.mjs ai .out/offset.json do - --out .out/center.json --brief
node studio/cli.mjs exposure .out/center.json .out/arm-seam.json --seam --reference .out/offset.json --sheet .out/arm-fixed.png --sample 8 --metrics .out/arm-fixed.json --brief
'{"times":[0,0.5,1]}' | node studio/cli.mjs ai .out/center.json see - --compare .out/offset.json --sheet .out/turn.png --brief
```

第一次回执 `peak.index` 为 8。换轴后仍看这个姿态，保留相同的局部多边形和采样时间。`--reference` 在这里是旧工程，色差表示改轴带来的画面变化。接缝是否透底看 `transparent`、`otherPaint` 和独立图层。

## 结果和限制

![换轴前后的同一段动作](turn.png)

0.5 秒时，指定的 100×140 采样网格中有 6,898 格从有覆盖变为开口。4,200 格近乎透明，2,698 格露出内衬。另有 80 格覆盖减弱。初版 18 个时刻中有 6 个出现新增开口，换轴后全部为零，袖口的角度轨道仍在同一时刻达到 −40°，18 个取样值逐项相同。两版原画、姿态和时间轴相同，撤销和重做都恢复了对应版本。

计量使用脚本中的本地短文件名和中文换轴备注。8 次 CLI 调用，无界面操作，AI 无需展开 SVG 路径或完整工程。紧凑参数 JSON、换行和标准输入共 1,230 个 UTF-8 字节，o200k_base 为 407 Token。原始标准输出 2,041 字节，722 Token。未计图片、测试断言和额外的 6 项失败保护。

[原支点局部校样](gap.png) · [新支点同一姿态](fixed.png) · [调用与数值记录](joint-results.json)

红色标记该处两件叠合与全图合成都已近乎透明，橙色标记两件移开后还有其他绘图，蓝色标记两件叠合的覆盖减弱。这里的层次关系和橙色内衬均明确，才可把“其他绘图”解释为内衬。复杂原画中还需检查是否有第三件在上方。窗口以外的袖边、整只手臂的运动美感和其他动作没有由这条接缝测试判定。

```powershell
python -B -X utf8 studio/test_exposure_seam.py .out/arm-review
```

输出目录使用新路径。独立的 o200k_base 计量环境准备好后可加 `--tokens`。回放脚本还会核对撤销和重做、原画、时间轴、换轴前后全部驱动值，另测只读保护、错误父子目标和无效参数。
