# 下午好 · 保留静止画稿，找回肩袖和肘弯的接线

素材为 [oksmith《Business Woman (#1e)》](https://openclipart.org/detail/327517)，Openclipart [CC0 1.0](https://openclipart.org/share)。[原稿下载](https://openclipart.org/download/327517/tbw5.svg) 的 SHA-256 为 `eb8c3a6a8051c9343ab20e98feb663003ff9d1563074451969e84cc729947a3e`。这里仅收录创作指令和量测摘要。

## 从一张原画到两版可编辑工程

把下载的 SVG 放到仓库根目录并命名为 `source.svg`。在仓库根用 PowerShell 执行。第一步做成 4.2 秒的完整动作，第二步局部精修，所有成品保持可编辑。两个配方的目标 ID、原点和段号对应这份原稿，换稿时请重新看片和查边。

```powershell
$case = "studio/examples/artist-wave"
$out = ".out/artist-wave"
New-Item -ItemType Directory -Path $out -ErrorAction Stop
node studio/cli.mjs ai source.svg do "$case/answer.json" --out "$out/wave.svgrig.json" --player "$out/before.html" --sheet "$out/poses.png" --brief
node studio/cli.mjs ai "$out/wave.svgrig.json" do "$case/polish.json" --out "$out/refined.svgrig.json" --html "$out/editor.html" --player "$out/player.html" --sheet "$out/sleeve.png" --matte both --audit --report "$out/audit.json" --brief
node studio/cli.mjs ai "$out/refined.svgrig.json" see "$case/seam.json" --compare "$out/wave.svgrig.json" --sheet "$out/seam.png" --matte both --brief
node studio/cli.mjs ai "$out/refined.svgrig.json" see "$case/return.json" --compare source.svg --sheet "$out/return.png" --matte dark --brief
```

## 看什么、怎么下笔

先看 `poses.png`。这位讲解者原本就伸着一只手。先收回视线、眨眼抬眉，手略下沉，1.56 秒与 2.15 秒各挥一下，3.06 秒再次眨眼，最后回到原姿势。短发刘海手调约一度的跟随。前袖和手腕独立运动，原稿没有翻掌后的手背。

用[分层短查](../find-parts/README.md)先确认已有归属。框住前臂能直接看到手掌、袖口与前袖的三个目标。查两段袖片的子层，再查真正有描边的路径。静止原画坐标与骨骼局部坐标不要混用。

```powershell
'{"parts":true,"region":[0,220,190,248],"inside":true}' | node studio/cli.mjs ai "$out/wave.svgrig.json" find -
'{"parts":"path1060"}' | node studio/cli.mjs ai "$out/wave.svgrig.json" find -
'{"parts":"path1129"}' | node studio/cli.mjs ai "$out/wave.svgrig.json" find -
'{"ids":["native-path-80","native-path-98","line1155","native-path-110"],"ends":true}' | node studio/cli.mjs ai "$out/wave.svgrig.json" find -
```

1. **肘弯**。0.68 秒和 1.89 秒，原先前袖外侧的线头蹭到上袖内侧，画面出现两根线。前袖描边起点为 (187.267,400.4)，上袖描边末端为 (185.767,256)。把肩、肘枢轴分别放到这两个原画接点，换算 `upper`、`sleeve`、`wrist` 相对各自父骨的坐标，同时补偿两段挥手的 `wrist.x`。这会让抬手时手掌稍向外移。袖口和手的相对动作保留。
2. **腋下**。1.56 秒时较粗的尖角来自胸片边与分缝线不在同一条线上。直接挪整条边会改到静止肩头。分别拆分 `native-path-25` 和 `native-path-26` 中段号为 7 的直边，先锁住原来的起始切向，再让后半段的填色与描边沿 `line1155` 的延长线收口。拆段会改变后续段号和点号。这里每个路径先拆段 7，再拆段 8，然后才移动第 16、17 号点。
3. **两处留线**。肩头分缝线的上端在原稿中留白。腋下另有一处原稿线端间隙。上侧圆头 (195.967,324.4) 与下侧圆头 (196.667,326.1) 相距约 1.838，扣除两边的半径后可见约 0.338 个原画单位的衣料色。看 `return.png`，上排是原稿，下排是动作。收臂时会从接合过渡到原有的间隙。

## 验收

[量测摘要](proof.json) 记录同机 Chrome 软件光栅化结果。绑定保持为 11 根骨与 47 个刚体目标。13 条原生命令作为一次修改，可在编辑器一次撤销和重做。

- 30 fps 的 126 帧加循环端点，另加 0.68、1.56、1.89、2.15 和 2.8 秒，共 132 次几何量测。将前袖线头投到上袖的静止局部坐标，沿上袖轮廓按 0.1 单位粗查再按 0.005 细查。最近轮廓距离最大值从 2.18785 降至约 0.00926，仍有原画两条边本身的微小偏差。上袖线头相对胸片的最大漂移从 13.3362 降至 0.000044 以内。
- 原来的胸片直边偏开分缝线约 0.86 至 0.96 个原画单位。按 y 为 271、275、285、295、305、315、324.4 的七处测直边到分缝线的垂距，精修后均小于 0.00004。
- 动作审计 230 个采样点无异常。离线编辑器撤销回第一版，重做再保存。半身 496 × 620 重开后 127 个时刻的 RGBA 均与精修版一致。半身和全身 532 × 1302 相对第一版各有 86 帧发生变化，静止、最后一帧和循环终点无差异。全身视图四周透明余量至少为左 47、上 31、右 68、下 26 像素。
- 第一轮只移一个点，横向又冒出尖角。第二轮移动整条边，静止肩头也变了。第三轮只切一次，局部校样已看不出问题，全画幅透明比对还有一个像素变化，最多相差 3 级。最后多保留了一段未经改向的肩线，才恢复首帧完整一致。肩部和手腕仍是平面转动。3.09 秒回臂时能看到上袖和躯干之间逐渐收窄的外侧空隙。3.13 秒腋下圆头接上，3.17 秒恢复原稿留线。
- 这次精修另做了 38 次 Studio 调用，包含试错、校样和两次视频导出。含配方正文的请求 15,310 字节、5,431 Token，回执 15,653 字节、6,021 Token。其中单次重放 13 条修改并输出工程、编辑页、播放器、双底校样和审计的输入为 1,374 字节、505 Token，回执为 568 字节、203 Token。按 `verify_cli_cost.py` 紧凑参数加配方与实际回执计，编码为 `o200k_base`，不含看图、自动验证脚本和对话。
