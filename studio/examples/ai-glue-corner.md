# 三瓣绣扣的交汇点返修

三片独立材料在中心相接。把袖身 A、袖扣 B、前臂 C 的三条缝都扣紧，沿外边向中心看。三条缝的第 0 个截点共用一个位置，第 1 个截点各自独立。目标是让袖身主导，外端维持两侧等权，动作可移给另一侧两倍大的绣扣。

## 试算、返修和复开

在仓库根目录用 PowerShell 7 运行，使用新的示例目录。第二次试算故意要求单独松开 CA 的中心，应拒绝写出，随后 `Test-Path` 返回 `False`。

```powershell
$cli = (Resolve-Path studio/cli.mjs).Path
New-Item -ItemType Directory -Path .out/next/glue-demo | Out-Null
Push-Location .out/next/glue-demo
node --input-type=module -e '
import {knot} from "../../../studio/examples/glue-corner.mjs"
import {writeFileSync} from "node:fs"
writeFileSync("left.json",JSON.stringify(knot()),{flag:"wx"})
writeFileSync("right.json",JSON.stringify(knot({mirrored:true,scale:2})),{flag:"wx"})'
node $cli ai left.json do '{"weights":{"seam":{"id":"CA"},"fps":8}}' --brief
node $cli ai left.json do '{"weights":{"seam":{"id":"CA","weight":[0.25,1]},"fps":8}}' --out rejected.json --brief
Test-Path -LiteralPath rejected.json
$fix = '{"weights":{"seam":{"id":"CA","priority":[0.058823529411764705,0.5]},"fps":8,"strict":true}}'
node $cli ai left.json do $fix --out fixed.json --brief
$move = '{"transfer":{"from":"fixed.json","parts":{"sleeve":"sleeve","clasp":"clasp","wrist":"wrist"},"mirror":true,"create":true,"motion":"main","play":true}}'
node $cli ai right.json do $move --out moved.json --html moved.html --brief
node $cli undo moved.json
node $cli redo moved.json
Pop-Location
```

- 初稿的 AB、BC、CA 都把来源与目标的主导比设为 4∶1，绕回 A 后相互矛盾。三条缝在中心都能贴紧，单看 `gap:0` 会漏掉主导权问题。`priorityConflict` 标出形成矛盾环的一条边、截点序号和首次命中时刻。它提示检查全环，具体保留哪两条要看制作意图。
- 错误松扣时，AB 和 BC 已经把 A、C 锁在同一处。0.625 秒时 CA 实际间隙为零，所需开口却是 18.97367 个画幅单位。错误指向 CA 的截点 0。要看见开口，须同时调整另一条连接的贴合度。完全松开的一侧不传力，仍可因其余接缝而保持相接。
- 本例保留 AB、BC 的主导权，让 A、B、C 比例为 16∶4∶1。只把 CA 的来源主导权改为 1/17，外端仍为 0.5。查看 `after`，应无优先比冲突、翻面或间隙。修前交点为 `[116,124]`，修后约为 `[113.142857,115.428571]`。在 `moved.html` 查看 0.625 秒，镜像放大后约为 `[221.714286,230.857143]`。
- 在编辑器选择“建模类别 → 两片共享边”，选中 CA 并展开“绑定两片表面的共享边”。把“截点贴合权重”设为 `[0.25,1]` 后试摆。界面显示的间隙和残差可能采用屏幕像素，按旁边标注的单位判读。

## 交汇规则与边界

普通两片沿用两侧主导权和贴合度。三片以上交汇时，将扣合度从高到低分层。每层把该层扣紧的材料求共同位置，再按各层所占比例混合。这样松开的第三片不会把已经扣紧的两片带跑，接近完全松开时也能平滑过渡。

同层优先保留本侧主导而另一侧权重为零的固定端。多个固定端要求不同位置时都保留原位，自由点取固定端均值，`junctionIssue` 指出受阻接缝及残差。没有固定端时按相对主导比合并，比例矛盾则该层连通的点均分并给出提示。主导权与贴合度分开调整，制作概念可参阅 [Cubism Glue 说明](https://docs.live2d.com/en/cubism-editor-manual/glue/)。上述多片求解和冲突提示为 Studio 自身实现。

`node --test studio/test_glue_junctions.mjs` 检查 6 种接缝顺序、固定端、松扣、冲突定位、129 时刻镜像迁移与 2,048 点链、星形和闭环。`python -B -X utf8 studio/test_glue_browser.py GlueEditor.test_junction_warning_and_reversed_order` 检查离线试摆提示并比较调换接缝顺序前后的截图。
