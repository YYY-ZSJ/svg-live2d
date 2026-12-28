# 把接星动作借给另一侧袖甲

> 把接星的抬肩、折肘借给放大四分之一的袖甲，再做一份左侧镜像。金线、双菱纹、修过的缝和压感笔迹都留下。只借两片袖甲，不带星核、掌钳和布景。

沿用[《接住一颗星》](../artist-star-catch/README.md)的原创画稿和 4.8 秒主轴。这里验证换比例时动作与材料能否对齐。要把同一份描边搬到新对象，先在目标 SVG 保留相应路径和图层。绑定库只携带绑定、动作和手修数据。

## 复跑

在源码仓库根目录用 PowerShell 7 操作。先将[保形减点](../mesh-simplify/README.md)的 `reduced.svgrig.json` 复制为 `source.json`。输出请用新文件名。第一行额外给胶合来源侧刷一笔，改变 13 个点的邻域影响。第二行从这份副本截取模板，原样复用双袖笔触，准备四张可对照的 SVG。

```powershell
node studio/cli.mjs ai source.json do '{"weights":{"seam":{"id":"joint","brush":{"side":"source","field":"influence","path":[[78,-13],[106,-13]],"radius":16,"value":0.68,"pressures":[0.25,0.9]},"maxGap":0.001},"strict":true,"fps":60}}' --out ink.json --brief
node studio/examples/transfer-seams/prepare.mjs ink.json .
```

有了目标图，可以直接借源工程，也可以拿同一份库反复用。下面第一条直接取工程。第二条用库做镜像，目标图已经左右翻转，`mirror` 负责骨、网格及动作。想先试算时去掉 `--out 文件名`。

```powershell
node studio/cli.mjs ai east.svg do '{"timeline":{"duration":4.8},"transfer":{"from":"ink.json","parts":{"upper":"crest","fore":"gauntlet"},"motion":"main","create":true,"play":true,"check":{"fps":60}}}' --out direct.json --brief
node studio/cli.mjs ai west.svg do '{"timeline":{"duration":4.8},"transfer":{"from":"ink.library.json","parts":{"upper":"crest","fore":"gauntlet"},"create":true,"play":true,"check":{"fps":60},"mirror":true}}' --out west-ink.json --brief
node studio/cli.mjs ai west-ink.json do '{"transfer":{"from":"ink.library.json","parts":{"upper":"crest","fore":"gauntlet"},"bones":{"shoulder":"copy-shoulder","elbow":"copy-elbow"},"prefix":"again-","mirror":true,"check":{"fps":24}}}' --brief
```

- 两次保存均应看到 `seams:1`、`skins:2`、`clips:1`、`samples:305`，每次保存都能一次撤销。直接取工程的 `omitted:13` 是另两条参数轨、六条约束及骨轨、五条材质轨。模板预先只取 `lift` 和 `bend`，所以 `omitted:0`。
- 第三条试算把片段另存，沿用已有骨与手修。预期 `keptSeams:1` 和 `storedOnly:true`，不会再叠播一次。强制 `rebind:true` 遇到重叠接缝时拒写。
- 仅将源工程的 `upper` 映射到 `crest` 时，跨界接缝计入 `omitted`。单侧库和早期不含 `sharedEdges` 的库仍可读。需要带缝时，从源工程同时选两片重新取库。
- 在[试件脚本](prepare.mjs)生成的 `wide.svg` 上，横向 1.25 倍、纵向 1.125 倍的材料无法用一个非零半径保持邻域。默认整批拒写。先检查部件的局部边界和父组。明确接受缺缝时才设置 `allowPartial:true`，核对 `skipped` 和 `first`。
- 换了网格时，截点必须在新外边上有唯一对应点，原有顺序仍能连成边。笔迹按材料面插值，检查新旧分面交集的每个角点。改对角线会改变笔迹、截点错位、贴合参数区间改变，都会给出诊断。可用 `node --test studio/test_ai_transfer_seams.mjs` 复查可松扣立领的重编号和拒写对照。

## 看哪里

**2.59 秒看肘内侧，4.21 秒看接缝两端。** 旧版迁移两路都能保存，4.21 秒却相距 10.7397 个画布单位。只补回 13 对胶合点会合缝，2.5833 秒仍有顶点偏离原动作 15.4399。弧弯的跨度按两根关联骨中较短者缩放，从 80 变成 100。此时若继续用半径 56，仍偏 0.9859。

两侧胶合半径分别按各自的材料坐标缩放。普通放大和镜像两侧都用 70。`outer.svg` 的上袖改由父组放大，上袖局部半径应为 56，前袖仍为 70。两种正向摆法在九个时刻的 PNG 逐帧相同。

| 目标 | 最大顶点偏移 | 最大缝隙 | 与参照不同的像素次数 | 轮廓相差超过 1 像素 |
| --- | ---: | ---: | ---: | ---: |
| 正向 | 2.85 × 10⁻¹³ | 1.42 × 10⁻¹⁴ | 18,932 | 0 |
| 镜像 | 4.56 × 10⁻¹³ | 0 | 9,402 | 0 |
| 父组放大上袖 | 2.86 × 10⁻¹³ | 6.36 × 10⁻¹⁴ | 18,932 | 0 |

几何比较在目标画布中进行。源点 `[x,y]` 对应正向 `[1.25x,1.25y]` 或镜像 `[1.25(334−x),1.25y]`。源画幅中心横坐标 167，目标为 208.75。按 120 fps 分两段复核，合入两版的关键时刻，共 608 个时刻，各检查 227 个点和 13 对接缝。两段均无翻折和面积不足。结果只覆盖这些采样。

离线关闭 GPU，按 1200 × 1200 透明画面在 9 个时刻拍摄 45 张 PNG。源工程仅显示双袖，镜像参照另将其画面水平翻转。按预乘透明度的 RGBA 比较，正向和镜像的单通道差值峰值分别为 80、55，差异都在参照色边附近一像素内。透明度以 128 为轮廓阈值，用八邻域检测。保留了原画压在面边上的 `seam-facing` 描边。镜像工程在编辑页下载后可一次撤销、重做并重开，核对了原画、绑定、动画、画幅与历史。

[实测记录](evidence.json)列出两轮实际短指令和回执计量。正式复跑 9 次，含两次预期拒写。采用 `verify_cli_cost.py --tokens` 和 `o200k_base`，输入 680 个词元，输出 815 个。镜像单次输入 77，输出 95。探索另计 12 次。准备脚本、SDK 打包、图像、测试和对话均未计入 CLI。两轮的压感副本、模板和三份工程逐份比对了 SHA-256。

材料插值可参考 [Blender 的 Data Transfer](https://docs.blender.org/manual/en/5.0/modeling/modifiers/modify/data_transfer.html)。这里复用 Studio 的材料映射和重叠面检查，不需安装 Blender。
