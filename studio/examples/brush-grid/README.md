# 只让手背随肩

> 接星时，让手背轻轻跟着肩走一点。袖口别塌、别裂，星核还沿原来的弧线飞。

在[《接住一颗星》](../artist-star-catch/README.md)的 1.25 倍镜像副本上试刷。`hand` 原来整件跟随腕骨，掌背、腕轴、两爪和星核各有归属。先找准掌背，再把肩骨影响限制在手背一小片。

## 准备镜像全景

从[双袖迁移](../transfer-seams/README.md)第一条命令取得 `ink.json`，不用生成那一课的试件。以下在源码仓库根目录用 PowerShell 7 运行，用新文件名保留前稿。[试件脚本](prepare.mjs)沿用双袖画法，保留整幅原画的图层与绘序。先装 11 件蒙皮和持星约束，再迁入原片主轴，保持 4.8 秒循环。

```powershell
node studio/examples/brush-grid/prepare.mjs
node studio/cli.mjs ai mirror.svg do bind.json --out rigged.json --brief
node studio/cli.mjs ai rigged.json do play.json --out mirror.json --brief
```

## 从成片点回手背

原先在接住的第 156 帧选点，掌背被腕轴和星光挡住。改到星核腾空的第 120 帧。帧号和像素从零起算，以下取 1536 × 1536 画幅的像素中心。

```powershell
node studio/cli.mjs ai mirror.json pick '{"frame":[120,60],"pixels":[1536,1536],"points":[[622,813],[633,797],[648,786],[666,780],[650,216],[644,860]],"weights":true}'
```

前三个点依次命中 `glove`、`glove`、`palm`，都属于 `copy-hand`。第四点是钳爪，后两点是星核与腕轴，只用于核对。取前三个点回执中的 `stage`，按画布单位略作取整形成折线。像素点仅用于选取。给出 `at` 时，笔迹和半径都在这帧的画布上。省略 `at` 的 `path` 沿用静止材料局部坐标。

## 先试后存

```powershell
node studio/cli.mjs ai mirror.json do '{"weights":{"stroke":{"id":"hand","bone":"copy-shoulder","at":2,"grid":[10,8],"path":[[167,208],[170.2,203.5],[174.5,200.3]],"pressures":[0.35,1,0.2],"radius":10,"weight":0.025},"strict":true,"fps":60}}' --out unsafe.json --brief
node studio/cli.mjs ai mirror.json do '{"weights":{"stroke":{"id":"hand","bone":"copy-shoulder","at":2,"grid":[10,8],"path":[[167,208],[170.2,203.5],[174.5,200.3]],"pressures":[0.35,1,0.2],"radius":10,"weight":0.008},"strict":true,"fps":60}}' --brief
node studio/cli.mjs ai mirror.json do '{"weights":{"stroke":{"id":"hand","bone":"copy-shoulder","at":2,"grid":[10,8],"path":[[167,208],[170.2,203.5],[174.5,200.3]],"pressures":[0.35,1,0.2],"radius":10,"weight":0.008},"strict":true,"fps":60}}' --out hand.svgrig.json --html hand-edit.html --player hand.html --brief
node studio/cli.mjs ai hand.svgrig.json weights '{"id":"hand","at":2,"pick":[170.2,203.5],"radius":10,"bone":"copy-shoulder"}'
```

第一条是**预期拒写**。目标肩权重 `0.025` 在 2.58333 秒触及第 87 面的边向量限制，建议比例约 0.374。保留三点压力曲线，改目标权重为 `0.008`。第二条通过再保存。该笔全量采用，`share:1`，320 个时刻，最小面面积比约 0.751。保存是一次编辑。重新打开后点撤销，手掌恢复原刚性蒙皮。重做恢复网格与整笔。

- 首次局部刷刚性件，显式指定 `stroke.grid:[列,行]`，每轴 1 到 32 格。仅对 `id` 指定的原刚性蒙皮建网，按可测局部绘片边界留出余量，逐点继承原骨混合，不重算骨距。已有网格去掉 `grid` 再刷。
- 可在同笔设置 `weights.lock` 先锁点。要让两层都参与，用 `also` 列出已有网格的其他层。若这一笔只碰到旁件，建网请求拒写。遇到独立绑定子件、不可测边界、重复 ID 或原姿态需要防翻回推，也先解决原因。
- 压力沿线段连续插值。控制点附近的材料会受三角面插值影响。笔迹外的顶点保留旧权重。第二个点在画布上复查得到约 0.5905% 肩权重，其余由腕骨承担。
- 两骨各半、相对旋转 165° 的压缩对照中，初版试刷只改两个点，防翻却把网格其他位置最多推移 3.45。现在检查该新网格前后两次保护记录，0.5 秒即拒写。另有既有网格的保护介入时按各自网格区分。

## 复验

[实测记录](evidence.json)按 120 fps 分两段检查，加上动作边界共 608 个时刻。99 点中改了 16 点，另外 83 点与原腕骨解算位置的最大偏差约 1.27 × 10⁻¹³ 个画布单位。最大改变量 1.8224 出现在 2.59167 秒屈肘约 −127.33° 时。七根骨的世界矩阵逐项相同，13 对袖口胶合点的最大间隙为零，没有翻面和未解决的面积不足。

关闭 GPU，在本机离线浏览器比较 1000 × 1000 全景。10 个姿态都看得到手部改变。单独隐藏 `hand` 后，同一时刻的 PNG 逐字节相同。加入极端压缩保护后复拍，前后两轮 40 张 PNG 逐张相同。两轮都从镜像编辑页下载工程、撤销、重做并从下载文件重开。

另给父组加反射、错切、非等比变换和肩肘混合绑定。6 个时刻的加网未刷画面与原姿态完全相同，完成同笔后与无父组的版本累计 10 个像素有单通道差 1，轮廓不变。

最终复跑的同名保存，`weights.stroke.grid` 输入 115、输出 138 个词元，显式写出 `skin.auto` 输入 184、输出 131 个词元。两者的原画、绑定与动画相同，含历史的工程分别为 96,877 和 109,398 字节。带双 HTML 的那次另计 128 入、138 出。记录按 `verify_cli_cost.py --tokens`、`o200k_base` 统计。探索、看片和正式复跑分列，准备脚本、图像与独立测试未计入 CLI。

可用 `node --test studio/test_ai_weight_grid.mjs` 复核不同尺度双层同刷、压感、上锁、拒写和撤销。笔刷羽化与局部锁定的操作思路可参照 [Spine 权重工具](https://esotericsoftware.com/spine-weights)。
