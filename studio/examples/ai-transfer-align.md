# 立领换稿，两侧分段不同也能保留双向 Glue

> 换成朱红立领并加一颗高光。颈片和衣领分别在不同位置加过点，左侧要贴住，右侧照旧松开。沿用衣领手调和锁定权重，保留颈片的点头动作。

[原有立领](../example-collar.mjs)共有 9 对接缝截点。[换稿样例](split-collar.mjs)在颈片左侧 45% 和衣领右侧 35% 的位置各加一处细分。两片都是 37 点，实际分段不同。

已有换稿只缺接缝时，用一条短指令。`parts` 同时指定两侧 SVG 层名。`forms:false` 保留目标关键形，省略 `motion` 以免再次复制动作。

```json
{"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"alignSeams":true}}
```

## 直接换稿并迁移动作

在仓库根目录用 PowerShell 7.4 或更高版本运行。以下命令在新目录中生成原稿、已细分的新工程和新版分层 SVG。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$cli = (Resolve-Path studio/cli.mjs).Path
$dir = ".out/next/collar-$(Get-Date -Format yyyyMMdd-HHmmss)"
node studio/examples/split-collar.mjs $dir
Push-Location $dir
node $cli ai help --find 截点不齐
node $cli ai old.json find '{"kind":"sharedEdges"}'
node $cli ai old.json find '{"kind":"sharedEdges","ids":["lapel"]}'
node $cli ai draft.json find '{"kind":"skins","detail":true}'
node $cli ai draft.json do '{"revision":5,"reimport":{"from":"trim.svg","map":"cinnabar=stand"},"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"motion":"main","play":true,"alignSeams":true}}' --brief
node $cli ai draft.json do '{"revision":5,"reimport":{"from":"trim.svg","map":"cinnabar=stand"},"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"motion":"main","play":true,"alignSeams":true},"times":[0,0.82,1.1,2.6,3.2],"region":[108,274,182,139]}' --out fixed.json --sheet fixed.png --html fixed.html --player player.html --brief
node $cli ai fixed.json find '{"kind":"sharedEdges","ids":["copy-lapel"]}'
node $cli undo fixed.json
node $cli ai fixed.json find '{"kind":"skins"}'
node $cli redo fixed.json
node $cli ai fixed.json find '{"kind":"skins"}'
```

- `reimport.map` 把新版 `cinnabar` 对回 `stand`。`clasp-glint` 为新增高光。`copy-main` 只装入所选两片相关的直接动作，`omitted:2` 表示另外两条与本次局部范围无关的内容。`skipped:0` 表示范围内没有迁移失败项。
- `transfer.aligned` 返回 `{"added":2,"meshes":2,"pairs":11}`。两侧各补一个依赖顶点，原来的 37 点变成 38 点。主轴 `keep-hem` 和新片段 `nod` 都带上新键值。第 1 秒，新顶点的竖向位移分别约为 1.925 和 2.275。衣领 `chest` 权重锁从 0、1、20 继承到 37。
- 在 `fixed.png` 看新色和动作。打开 `fixed.html` 可以手调，`player.html` 可离线播放。撤销一次同时退回换稿前的图层、动作、权重和 37 点网格。重做后恢复 38 点。

## 复现漏缝，再做局部返修

以下仅用于样例反例。第一条请求预期被拒绝，且不会产生 `rejected.json`。第二条显式允许部分结果，产生漏掉整条接缝的 `broken.json`。日常换稿可直接用上面的完整方案。

```powershell
$PSNativeCommandUseErrorActionPreference = $false
node $cli ai draft.json do '{"revision":5,"reimport":{"from":"trim.svg","map":"cinnabar=stand"},"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"motion":"main","play":true}}' --out rejected.json --brief
if ($LASTEXITCODE -ne 1 -or (Test-Path -LiteralPath rejected.json)) { throw '拒写用例失败' }
$PSNativeCommandUseErrorActionPreference = $true
node $cli ai draft.json do '{"revision":5,"reimport":{"from":"trim.svg","map":"cinnabar=stand"},"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"motion":"main","play":true,"allowPartial":true},"times":[0,0.82,1.1,2.6,3.2],"region":[108,274,182,139]}' --out broken.json --sheet broken.png --player broken.html --brief
node $cli ai broken.json do '{"revision":6,"transfer":{"from":"old.json","parts":{"neck":"neck","stand":"stand"},"forms":false,"alignSeams":true},"times":[0.86,2.6,3.2],"region":[108,296,182,94]}' --out patched.json --sheet repair.png --html patched.html --brief
node $cli ai patched.json do '{"revision":7,"weights":{"seam":{"id":"copy-lapel","brush":{"side":"source","field":"priority","path":[[136.1,321.05]],"radius":3,"value":0.3}},"strict":true},"times":[0.86,2.6],"region":[112,290,94,84]}' --out brushed.json --sheet brush.png --brief
Pop-Location
```

`repair.png` 上排为漏缝的红稿，下排只补接缝。看 2.6 秒，左侧扣紧，右侧仍露出衬里。若需局部调整两侧主导权，最后一条 `weights.seam.brush` 在 `neck` 局部坐标 `[136.1,321.05]` 改一个新增截点，`count:1`。`brush.png` 只看这一小块。`brushed.json` 是额外的笔刷试验，和按原稿配比修好的 `patched.json` 分开保存。

## 判断结果

两侧截点沿原材料外边合并。新截点按所在原分段插值贴合度、松扣下限和双侧主导权。邻域笔迹按原材料面回采。只有原网格所有旧坐标按原索引完整保留时，重剖分才直接沿用旧地址，避免同一位置的独立切口混用形变和锁。

旧手修与新配对一致时会沿用，`keptSeams` 给出数量。需要保留目标权重时省略 `rebind`。离开原边的截点、歧义材料位置、影响笔迹无法保形、重叠手修或多片扣合冲突都会报告位置并中止本次对齐。`allowPartial` 可跳过其他允许跳过的项目，显式要求的接缝对齐仍整批验收。

| 验收项 | 实测 |
| --- | --- |
| 试算 | 130 个主轴时刻，未发现翻折 |
| 独立几何复算 | 241 个时刻，全部 11 对截点与手算双侧权重的最大差小于 10⁻¹² 个原画单位 |
| 离线 Chrome 实际 SVG 变换 | 243 个时刻，锁紧端漏缝峰值从 9.82231 降至 0.000078 以下，右端仍可松开 17.07816 |
| 恢复 | 局部补缝与直接换稿的几何一致。编辑器与播放器差小于 10⁻¹²，浏览器重新试算写回与命令行几何一致 |

从仓库根目录复查 `node --test studio/test_ai_transfer_align.mjs`。已安装项目现有 Playwright 和 Chrome 时，运行 `python -B -X utf8 studio/test_ai_transfer_align_browser.py`。浏览器回归采用 30 Hz，另行实测采用 60 Hz 加指定校样时刻。几何结果只涵盖采样时刻和所选接缝，仍需看配色、衬里、可见轮廓和极端姿势。

两段共 15 次 CLI 调用，含一次预期拒写和反例。按 `o200k_base` 计请求 592、文本回执 1377 个词元。完整换稿并输出校样与编辑页一次为 110 / 199，已迁动作只补缝一次为 75 / 103。统计 `cli.mjs` 后的参数和去首尾空白的回执，未计图片、初始样例生成、模型内耗和测试。以上是 Studio 自有样例的可重复验证，尚无外部生产项目统计。

制作概念可参阅 [Cubism 的 Glue 权重与贴合度说明](https://docs.live2d.com/en/cubism-editor-manual/glue/)和 [Spine 的网格编辑与形变说明](https://esotericsoftware.com/spine-meshes)。上述操作和校验均在 Studio 自有工程内执行。
