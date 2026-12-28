# 绶带转弯加密，透明共边怎么交片

接着[袖带返修](ribbon.md)的 `tail.json` 或缓停稿 `flow.json` 做。绶带拐弯处有细小折角，袖口的半透明墨线在纸底上还有一圈色差。**布边轮廓用局部网格改善，共边色差用交片时的超采样改善。** 这次配方只重建绶带的蒙皮并重刷一笔，原画、金饰、骨骼和表演保持相同。

## 两条命令做局部试算

在仓库根目录执行。第一条保存独立工程和两种背景的对照图。第二条查 0.5 秒穿口中心的两端和实际距离。

```powershell
$e='studio/examples/find-unmatte'
node studio/cli.mjs ai tail.json do "$e/ribbon-cuts.json" --out refined.json --sheet seam.png --matte both --audit "$e/ribbon-audit-short.json" --report check.json --brief
'{"id":"seam6","at":0.5}' | node studio/cli.mjs ai check.json issues -
```

[配方](ribbon-cuts.json)中 `skin.auto` 的 `cols` 和 `rows` 各自可选两种写法。整数 1–32 表示等分的格数。数组写 1–31 条**内部**切线，分别是源图元局部的 x 和 y 坐标，严格递增，边界不写。不要与完整 `mesh` 混用。创建骨链时，`rig.targets` 中的 `grid` 同样支持这种写法。例如 `{"id":"strip","bounds":[100,40,60,80],"grid":[3,[96,101,110]]}` 将 y 从 40 到 120 的区域切成四行。没有显式指定 `bounds` 时，骨链命令使用自动测得的局部范围。

- 袖子外组有 [19,16] 的平移，穿口原画 y=135，局部 y=119。第一条切线与穿口对齐，零笔压使这一排只跟袖骨。上下两段跟骨刚性运动，只在 y=119–146.2 每隔 1.6 单位细分。11 个笔压控制点让绶带逐渐跟上尾骨。
- 网格从 204 面减至 190 面。同一笔压若把所有行都等分，达到同样的局部间隔用了 310 面。再减至 152 面会使暗红折面线比旧版更折。
- 这份 `skin.auto` 会替换指定蒙皮，原有手刷细节也会被替换。有逐顶点变形或已锁定权重的稿子应保留工作副本，按需使用已有的拓扑迁移工具。

按旧方法每个单位量一次，布侧折角峰值从 9.22° 降到 4.59°。改在每条切线与轮廓的真实交点逐个量，峰值为 **9.22° → 4.86°**。仍有分段。直摆和缓停各复查 91 个姿态，未翻面，金饰最小边距从 5.691 增至 5.698。浏览器另用[16 点同位及异位检查](ribbon-audit-short.md)复查，直摆 37 帧、缓停 91 帧的最大接触误差均小于 0.000026 个 SVG 单位。

## 从透明母版导出

```powershell
node studio/cli.mjs export-media refined.json master.zip --width 680 --height 436 --fps 24 --include-end --supersample 4
node studio/cli.mjs export-media refined.json cream.mp4 --width 680 --height 436 --fps 60 --supersample 4 --background f5efe1
node studio/cli.mjs export-media refined.json dark.mp4 --width 680 --height 436 --fps 60 --supersample 4 --background 172334
```

ZIP 保留透明通道和用于查循环的末帧。MP4 合成底色并省去重复末帧。要复做缓停版，先将开头试算命令的输入换为 `flow.json` 并使用新的输出文件名。本机两版都实际从离线编辑器下载、重开、撤销、重做并回跳播放。两段缓停 MP4 从下载物导出，均完整解码 90 帧。

原稿里的深色内衬和墨线各自有抗锯齿覆盖率。将不透明线还原为半透明时，边缘会按[前景与背景的透明度合成规则](https://www.w3.org/TR/compositing-1/#simplealphacompositing)露出邻接材料。旧版 680×436 的 13,077 个纸底超差像素帧里，11,040 个在墨线上沿，2,036 个在红带接合处。试过用遮罩扣掉内衬上沿，七个时刻的纸底超差从 1,860 降到 775，但与 8 倍覆盖率参照相比，接缝附近的 alpha 绝对误差和从 42,880 增至 76,468。加薄色也使个别时刻的透明度偏差扩大。两种处理均未采用。

`--supersample 4` 先将宽高各放大四倍，按透明度加权缩回。以下是同一份 190 面直摆稿用 Studio 默认 display 出透明 PNG，680×436、24 fps、含首尾 37 帧的结果。纸底比较同网格、同姿态、同采样方式下原不透明墨线稿的全图 RGB，深底与 alpha 只在原墨实色区对照均匀透墨 `#001f3652`。超差指最大单通道绝对差大于 8。

| 每边采样 | 纸底峰值 / 超差像素帧 | 深底峰值 | alpha 峰值 | 每百帧耗时 | 渲染进程工作集峰值 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1× | 49 / 13,070 | 15 | 29 | 18.89 秒 | 227 MiB |
| 2× | 23 / 8,779 | 6 | 13 | 25.49 秒 | 510 MiB |
| 4× | 11 / 1,688 | 1 | 3 | 64.25 秒 | 786 MiB |

旧网格用相同 4× 出口为 11 / 1,689。原生预览仍有共边色差。耗时含启动、编码与写盘，按 37 帧换算。单个软件 Chrome 运行时机器上还有其他任务，以上为一次测量。旧网格该次为 48.41 秒/百帧。另查 340×218 直摆 37 帧、510×327 缓停 91 帧、1360×872 直摆 7 个时刻，4× 出口深底实色区峰值均为 1，未发现红衬穿出。

[完整记录](ribbon-cuts-proof.json)列出未采用的方案、开销及各尺寸的误差。首次输入全部顶点与三角形的 `ai tail.json do - --out new.json --brief` 用 4,221 B / 2,170 token，改用内部切线后为 624 B / 272 token。两版回执均 68 B / 21 token，工程连同撤销历史逐字节相同。计量用 `verify_cli_cost.py` 与 o200k_base，包含标准输入中的完整配方，不含选点、看图和后续审片。自动检查用 `node --test studio/test_skin_cuts.mjs`。
