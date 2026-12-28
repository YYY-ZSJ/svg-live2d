# 绣锦机械臂 · 双向缝袖与局部返修

[起稿](start.svgrig.json) 是本仓库原创的机械臂，带肩、腕锁点和正反 126° 的折返动作。上袖、前袖使用不同的局部坐标，各有四段、六段边。反向是机械关节的压力测试。练习重点是把中间漏底的袖口合上，保留三道横跨接头的金线。

## 从画面开始

在仓库根目录执行。每个输出使用新文件名。

```powershell
node studio/cli.mjs ai studio/examples/sewn-elbow/start.svgrig.json do studio/examples/sewn-elbow/answer.json --out sewn.json --brief
node studio/cli.mjs ai sewn.json see studio/examples/sewn-elbow/review.json --compare studio/examples/sewn-elbow/start.svgrig.json --sheet joint.png --matte both --audit --brief
```

[接合配方](answer.json) 把上袖原有弧弯的切点距离从 64 调到前袖的 80，再向两侧各传播 56 个材料单位。配对会自动补六点，形成九对截点。替换为自己的部件时先用 `ai 工程 weights` 查询，例如 `{"id":"upper","material":[106,0]}`。返回的 `joint` 表示已有骨对和跨度。仅调整已有弧弯可用 `{"weights":{"joint":{"id":"upper","span":80}}}`，不得超过任一关联骨的长度。最低面积比 `minimum` 是该步骤回放时受影响且有防翻保护的网格中，姿态面积与静止面积的最小比值。

## 离线制作台的同帧比较

第八课分成两步。[直接接合](join.json)只把两片缝住，保持上袖跨度 64。点「看局部」对照内收和反折，观察金线在缝上的转角。[一次返修](finish.json)把上袖跨度调到 80、向两侧各传播 56，并加下面的底衬。重新打开时，这条返修可一次撤销。返修得到的原画、绑定、动作与单独应用 `answer.json` 和 `repair.json` 一致。

```powershell
node studio/cli.mjs ai studio/examples/sewn-elbow/start.svgrig.json do studio/examples/sewn-elbow/join.json --out joined.json --brief
node studio/cli.mjs ai joined.json do studio/examples/sewn-elbow/finish.json --out finished.json --brief
node studio/cli.mjs ai finished.json see studio/examples/sewn-elbow/review.json --compare joined.json --sheet crease.png --matte both --audit --brief
```

此处两次 `do` 各组合 3 个底层命令。直接接合的请求和回执分别为 97、343 字节，29、124 个 Token。一次返修为 285、443 字节，89、151 个 Token。计数口径见下文。

硬件预览有时看不出单加底衬的差异。在本机 Chrome 中，7 个时刻的全图和局部，单加底衬前后硬件截图全部相同。软件栅格下，1 秒的局部图可见底色透入缝线。请用透明通道检查漏底，再看金线转角和袖口轮廓。

## 在已接合的成品上修一处

贴合后还有一条亚像素透缝。用[一笔底衬](repair.json)放在上袖最底层，沿本稿上袖的右边缘画到距外轮廓约一个单位。用原袖的青色，保持前景金线。对其他画稿请按实际接缝位置、宽度和绘序决定是否需要底衬。

```powershell
node studio/cli.mjs ai sewn.json do studio/examples/sewn-elbow/repair.json --out lined.json --brief
node studio/cli.mjs ai lined.json see studio/examples/sewn-elbow/review.json --compare sewn.json --sheet lining.png --matte alpha --audit --brief
node studio/cli.mjs ai lined.json do studio/examples/sewn-elbow/migrate.json --out dense.json --brief
```

[迁移配方](migrate.json) 可选。前袖纵向细分从 6 改为 12，另一侧同步到 13 对截点。接合、局部补衬和迁移各占一次撤销。重新打开后，肩腕锁和原动作仍在。网格变了要另查接缝附近的画面。几何贴合量只能说明边上的情况。保持从属的补点会在胶合后跟着原面插值，单独刷过邻域影响的点和已解除从属的点仍按独立配置移动。实际变形不再等同原面时，曲线会按新面分段。

沿用上面的局部镜头，比较迁移前后。也可以先跳过补衬，从 sewn.json 直接迁移，单独检查曲线。

```powershell
node studio/cli.mjs ai dense.json see studio/examples/sewn-elbow/review.json --compare lined.json --sheet dense.png --matte both --audit --brief
```

## 复核记录

```powershell
node --test studio/test_sewn_elbow.mjs studio/test_sewn_elbow_refine.mjs studio/test_mesh_path_refinement.mjs
python -B -X utf8 studio/test_sewn_elbow.py .out/sewn-review
```

- 60 fps 含终点共 241 个时刻。直接双向贴合后，最小面积比 0.0600，三道金线跨缝各 6 单位测到最大转角 31.47°。接合配方的对应值为 0.2016 和 26.43°，无需额外防翻回推。两次各检查 41,934 个三角面。迁移后检查 88,688 个面，肩、腕与接缝的取样点最大偏差低于 1e-12 个 SVG 单位。
- [透明度记录](seam.json) 取局部 120×115 原画区域。几何量测用整条网格边，透明度用材料 y 从 −18 到 18 的缝线内段，每侧 1.5 个设备像素。原尺寸 121 帧、四倍 7 帧。原稿最大几何间隙 10.4616，接合后小于 1e-12。接合后仍有 3,517 和 579 次半透明像素，底衬后均为 0。原本不透明处的 RGB 最大通道差为 1，局部取景内、缝线内段以外的全透明背景没有增加覆盖。此处只能证明指定区域的采样结果。
- 首次复验发现前袖第 149 点在 1.7 秒偏离原面 0.220323 个单位。胶合后保形并复用原曲线分段后，两个袖片 121 帧共 26,983 个顶点采样的最大偏差为 6.36e-14。以下比较覆盖整个局部镜头，每个像素取预乘 RGBA 的最大通道差。未计入镜头以外的画面。

| 迁移前后比较 | 原尺寸峰值 | 原尺寸差值大于 8 的像素次数 | 四倍峰值 | 四倍差值大于 8 的像素次数 |
| --- | ---: | ---: | ---: | ---: |
| 旧版，含底衬 | 88 | 7,976 | 79 | 2,395 |
| 仅保形补点，含底衬 | 88 | 7,215 | 85 | 1,467 |
| 保形并复用曲线分段，含底衬 | 8 | 0 | 6 | 0 |
| 同版对照，跳过底衬 | 0 | 0 | 0 | 0 |

底衬是原生描边，仍按原有规则切片。0.5 秒时，上袖底衬的局部采样从 28 面变为 32 面。浅深底对照图中，三道金线跨片处仍可见细暗线。补衬解决了缝内漏底，未消除金线和深墨底色在抗锯齿边缘的混合。迁移后保留不透明度仍可能有轻微色差。跳过底衬的 `control` 只用来区分差异来源，缝线本身仍透底。

- 同一工程单改跨度，用完整 `skin.set` 输入 2,198 字节、978 个 Token，回执 68 字节、21 个 Token。短请求输入 46 字节、14 个 Token，回执 258 字节、85 个 Token，含前后试算。两者保存的原画、绑定和动画相同。两次定位查询各花 73 个 Token。接合、补衬和迁移三次请求含回执分别为 194、76、188 个 Token。用本机 o200k_base 计紧凑 JSON 请求与 `--brief` 标准输出。未计命令行固定文字、文件名、看图和独立验证。
