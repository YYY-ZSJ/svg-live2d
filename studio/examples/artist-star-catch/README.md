# 接住一颗星

观星台前，绣锦机械臂沉腕蓄力，张开铜钳，把星核抛向月光。趁星核升到最高点，它收肘换位，反手接住，顺势下沉卸力。轻轻一弹，再把光送回窗前。

本仓库原创的 4.8 秒单模型循环。例子从[缝袖起稿](../sewn-elbow/README.md)接着做，练习换稿、切换持物约束和改一个动作键。已经有成片同版工程时，可以直接看最后一节。

## 从起稿制作

在仓库根目录用 PowerShell 7 运行。输出目录请用新名字。每次 `do` 保留一次撤销，最后生成可单独打开的工程、编辑页和播放页。

```powershell
$e = 'studio/examples/sewn-elbow'
$a = 'studio/examples/artist-star-catch'
$out = '.out/star-catch'
New-Item -ItemType Directory -Path $out
node studio/cli.mjs ai "$e/start.svgrig.json" do "$e/answer.json" --out "$out/sewn.json" --brief
node studio/cli.mjs ai "$out/sewn.json" do "$e/migrate.json" --out "$out/dense.json" --brief
node studio/cli.mjs ai "$out/dense.json" do "$a/brush.json" --out "$out/tuned.json" --brief
node studio/cli.mjs ai "$out/tuned.json" do "$e/repair.json" --out "$out/lined.json" --brief
node studio/cli.mjs ai "$out/lined.json" do "$a/paint.json" --out "$out/repaint.json" --brief
node studio/cli.mjs ai "$out/repaint.json" do "$a/build.json" --out "$out/rig.json" --brief
node studio/cli.mjs ai "$out/rig.json" do "$a/play.json" --out "$out/catch.svgrig.json" --brief --html "$out/edit.html" --player "$out/play.html"
```

如果要让收件人打开工程时就看到动画首帧，打开 `edit.html`，将时间条拖离起点再拖回 0 秒，暂停后点「保存工程」。编辑器会记录 `workspace.mode=animation` 和当前时间。直接从 CLI 得到的文件不保存工作台选择，编辑器初次打开会显示原始姿态，星芒的亮度与动画首帧有区别。

前四步缝合、加密、用[一笔渐轻的肩权重](brush.json)稳定前袖，再补缝线底衬。

- [袖章和双菱纹新稿](paint-in.svg)在前袖组上换过局部坐标。[换稿配方](paint.json)指定 `keepSpace:["fore"]`，让旧网格继续使用原来的材料坐标。换别的图时应先试算，确认变更来自局部坐标系。
- [场景分层稿](arm.svg)保留原图的 31 条路径，补画钳爪、腕轴、星核和观星台。[绑定配方](build.json)把腕轴向前移 5.5 个画布单位，露出两枚菱纹。分层稿沿用原稿画幅，右侧有展开的绑定部件。完整取景由工程里的 `view` 决定。
- [动作配方](play.json)用 `timeline.reset` 取代测试动作。抓住时，世界骨 `star` 通过 `clasp` 跟随腕部，球心在腕骨局部的 `[50,0]`。1.40 秒将约束混合权重一步切至 0，2.60 秒切回 1。可对照 [Spine 关于混合权重打键的说明](https://esotericsoftware.com/spine-transform-constraints#Mix)。本例只用 Studio 自带的骨骼、约束、参数和材质轨。
- 飞行段令 `u = t - 1.4`，向下为正。球心走 `x = 241 - (235/3)u` 和 `y = 143 - (2305/6)u + 325u²`。把纵向曲线在最高点分段，就能用两个三次缓动段表达同一抛物线。2.78 秒腕部下沉，3.06 秒回弹。

实测上面七次调用重建的工程与成片源工程逐字节一致，定稿时的 SHA-256 为 `b4c9cb20c8343bac73d5d4c940e5220063ee036c9ad0e259d8c9d1d0bf4eca52`。以 `verify_cli_cost.py --tokens --recipe` 从仓库根执行，输出目录为 `.out/next/starCatch27/case-replay`，命令输入 1,415 字节、422 个词元，输出 2,305 字节、754 个词元，配方正文另计 9,075 字节、3,863 个词元。计数采用 `o200k_base`，不含 SVG 文件、探索、图片、外部脚本和后续复验。

## 看姿态，核对交接

```powershell
$m = "$out/catch.svgrig.json"
node studio/cli.mjs ai $m see '{"times":[1.05,2,2.6,4.2]}' --sheet "$out/poses.png" --audit '{"fps":120}' --report "$out/audit.json" --brief
node studio/cli.mjs ai $m contact '{"bone":"star","point":[0,0],"reference":"wrist","target":[50,0],"from":0,"to":1.4,"fps":120}'
node studio/cli.mjs ai $m contact '{"bone":"star","point":[0,0],"reference":"wrist","target":[50,0],"from":2.6,"to":4.8,"fps":120}'
```

四个时刻依次是沉腕蓄力、星核悬顶、屈肘接星和回伸亮星。定稿校样检查了 607 个时刻。两段持物查询的峰值偏差分别为 1.28 × 10⁻⁷ 以内和 0，前者出现在离手切换点。中间 1.2 秒星核应离开腕部，此时两点距离最大约 105.29。

点位贴合仍需看实际轮廓。初版接星前钳尖曾切入 0.73 个画布单位。调整开合末段速度后，单独用本地脚本以 600 Hz 取样，在钳爪局部测球心到轮廓线段的距离，扣去半径 16，最小值约 −0.00020，与轮廓离散误差相当。这项检测覆盖本稿两钳和掌心，通用校样不会自动做这项检查。

## 只改等待时的一次开合

试让铜钳在星核悬空时先收一下。把 `$m` 设为当前工程文件，另存试演。

```powershell
node studio/cli.mjs ai $m do "$a/retake.json" --out "$out/retake.json" --brief
node studio/cli.mjs ai "$out/retake.json" see '{"times":[1.71,2.04,2.34,2.6]}' --compare $m --sheet "$out/retake.png" --brief
```

[返修配方](retake.json)只改 2.04 秒的 `spread` 键，从 24° 收至 11°，保留接入下个键的速度。它同时核对离手、试收、接星三个时刻。实测四组对照图只有 2.04 秒变化，其余三个时刻像素相同。撤销一次即可回到原片。
