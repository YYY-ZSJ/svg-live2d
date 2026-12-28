# 让护腕换层时的裁剪范围一起导回

护腕经过遮罩，先从遮罩下方越过，稍后回到遮罩内。旧流程只合入加权网格的修形层，重开后护腕一直被裁掉一截。现在可用 `asset plan-export` 和 `asset export` 的同一份选项写入合成后的绘序。

- 只需要主轴绘序时，用 `{"animation":"take","bake":{"orders":true}}`。
- 同时需要网格修形时，增加 `"deforms":true`，也可指定 `"deforms":["blue"]`。只有修形使用 `fps` 和 `tolerance`。
- 先查 `asset 工程.json clips`，按 `orderKeys`、`deformKeys` 找片段。用 `'{"kind":"layers"}' | node $cli ai 工程.json find -` 看参与混合的图层、变速和入口。
- 给输出动作另起一个名，如 `take`，保留原命名片段。相同名字会优先写主轴。原工程里的分层、权重和可编辑修形继续保留。

## 在仓库里复跑

在仓库根目录用 PowerShell 执行。夹具全由仓库原创，运行不需要外部 SDK。重跑用新的试验目录。

```powershell
New-Item -ItemType Directory .out/next/spine26/guard | Out-Null
Push-Location .out/next/spine26/guard
$cli = '../../../../studio/cli.mjs'
@'
import {sleeveFixture,orderScene} from '../../../../studio/test_interop_order_fixture.mjs';
import {writeFileSync} from 'node:fs';
const {model:art,options}=sleeveFixture();
const {model:guard}=orderScene({reverse:true,shading:true});
for(const [name,v] of Object.entries({guard,art,map:{...options,animation:'take'}}))
  writeFileSync(name+'.json',JSON.stringify(v),{flag:'wx'});
'@ | node --input-type=module
```

示例的五个槽位含两个换装网格、裁剪起点与终点、两件装饰。主轴有两次同刻命中事件，`sweep` 反向循环，`shade` 在中间淡入淡出，`ripple` 叠加逐骨修形。先看不给时间偏移时的诊断。

```powershell
'{"animation":"take","bake":{"orders":true}}' | node $cli asset plan-export guard.json spine --stdin
```

反放时 0.25 秒仍保留该帧姿态，之后的第一处绘序变化只能写到 0.2500000298023224 秒。默认拒写。只有接受这种延迟，才用 `snapSteps:true` 再预演。以下五次调用包括源片段定位、预演、写出、重新导入和重开查询。

```powershell
$take = '{"animation":"take","bake":{"orders":true,"deforms":true,"tolerance":0.0002,"snapSteps":true}}'
node $cli asset guard.json clips sweep
$take | node $cli asset plan-export guard.json spine --stdin issues
$take | node $cli asset export guard.json spine take.spine.json --stdin
node $cli asset import art.json take.spine.json replay.json map.json
node $cli asset replay.json clips take
```

预演有三项提示，包括绘序延迟、修形取样时钟偏移和外部图集。核对后再执行第三行。目标流程要求提示数为零时在选项最外层设 `requireClean:true`，此示例会被拦截。命令行输出首两条提示，`issues` 可分页。导入后的 `take` 含 11 个绘序键、254 个修形键、2 个事件。原绘序轨仍能用 `property-key` 编辑和撤销。

五次调用输入 571 字节，输出 2,204 字节，按本机 o200k_base 计为 147 与 771 个文本 Token。另有夹具已生成的映射文件 188 字节。命令行不需要读回 201,103 字节的重开工程。详见[计量、回读与独立检查](../roadmap-evidence/asset-spine-orders.json)。

## 看画面

下面同时复现旧的仅修形导出。校样上排是原主轴，下排是重新导入的结果。

```powershell
'{"animation":"take","bake":{"deforms":true,"tolerance":0.0002}}' | node $cli asset export guard.json spine mesh.spine.json --stdin
node $cli asset import art.json mesh.spine.json old.json map.json
$view = '{"times":[0.1875,0.625,0.95,1.375],"region":[44,16,98,100]}'
$view | node $cli ai old.json see - --brief --compare guard.json --sheet deform-check.png --report deform-check.json
$view | node $cli ai replay.json see - --brief --compare guard.json --sheet order-check.png --report order-check.json
Pop-Location
```

在 0.625 秒，护腕要覆盖装饰并越过裁剪终点，1.375 秒又回到遮罩内。本机四张原生浏览器校样中，旧回读分别相差 27,888、30,664、22,757、0 个像素。合入绘序后四张都为零。

## 核验边界

- 绘序按运行时权重达到一半的时刻和动作键切换。反放、循环和淡出要检查切换两侧。每个绘序变化只能延后至第一个不早于变化的单精度时刻。这里 7 处有延迟，最大约 0.12 微秒，`orderSourceTime` 和 `orderSnappedTime` 给出偏移最大的位置。
- 如果两个切换落在同一个单精度时刻，或与事件的先后关系会改变，即使允许偏移也会拒绝。把本例 `sweep` 改为 1.75 倍反放会在约 0.571429 秒遇到这个限制。可调整入口或速度，保留原版校样作对照。
- 目前要求一个绘序规则覆盖全部导出槽位，同一槽位的备选附件相邻。参数或滑块直接控制的绘序先转为主轴或图层上的绘序键。固定裁剪若在目标文件里会随绘序改变范围，普通导出会提示，显式合入绘序会拒写。原生层内其余未合入的轨道和事件见 `issues`。
- 图集和图片仍需另备。两版本地读取器各检查两套换装共 3,878 组槽序、实际裁剪范围与事件，15,512 个网格顶点。原主轴与合成导出、重开再导出的绘序和裁剪差异全为零，顶点误差小于 0.000181 个画布单位。独立检查未验证商业编辑器或外部纹理像素。

在 `studio` 目录运行 `node --test --test-concurrency=1 test_interop_asset_spine_order.mjs test_interop_order_clock.mjs` 即可复查原生行为。若已有本地获准的官方 4.2.22 或 4.2.121 读取器，分别执行 `node interop-reader-order.mjs 本地路径/dist/iife/spine-core.js`。偏移相对初始槽位编号，无偏移时恢复初始顺序，参见 [Spine JSON 绘序说明](https://esotericsoftware.com/spine-json-format/#Draw-order-timeline)。本次两版读取器实际使用的字段为 `drawOrder`。
