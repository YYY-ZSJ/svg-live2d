# 重涂护腕后保留 Spine 4.2 变形曲线

蓝色护腕使用双骨加权网格，玉色护腕继承它的变形，金色护腕共用权重并单独修形。制作人要加重前臂的影响，再修备用动作 `ripple` 里金色护腕的一个顶点。主动作 `swing`、其他衣装和未修改的曲线都要保留。

[Spine 的修形键说明](https://esotericsoftware.com/spine-keys#Deform-keys)指出，同一附件的顶点一起设键。一个顶点的逐骨偏移若与旧缓动不再相符，整段需要保留新的采样键。相邻段会分别判断。

## 准备可复现的工程

在完整仓库根目录使用 PowerShell 7.4 或更新版本。输出目录须尚不存在。用仓库的[原创样本](../test_interop_deform_curve_fixture.mjs)生成原画、映射和骨架 JSON，无需额外运行库。已有 `weighted.json` 的制作人可直接看下一节。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path .out/next/spine26/cuff-demo | Out-Null
Push-Location .out/next/spine26/cuff-demo
$cli = '../../../../studio/cli.mjs'
@'
import {writeFileSync} from 'node:fs';
import {cuffFixture} from '../../../../studio/test_interop_deform_curve_fixture.mjs';
const {model,data,options}=cuffFixture();
for(const [name,value] of Object.entries({art:model,'cuff.spine':data,map:{...options,animation:'swing'}}))
  writeFileSync(name+'.json',JSON.stringify(value),{flag:'wx'});
'@ | node --input-type=module
node $cli asset cuff.spine.json clips ripple
node $cli asset import art.json cuff.spine.json rig.json map.json
'{"ops":[{"op":"skin.weight","id":"SpineSkin.sleeve.band","vertex":2,"bone":"arm","weight":0.765}]}' | node $cli ai rig.json do - --brief --out weighted.json
node $cli asset plan-export weighted.json spine
```

`clips ripple` 报告该动作有 7 个 Deform 键、4 条曲线。重涂第 2 号顶点的 `arm` 权重，从 0.5 提到 0.765。预演中的 `deformCurves:8` 表示两个动作合计恢复了 8 条曲线。

## 只改金色护腕的一个偏移

```powershell
'{"id":"gold","clip":"SpineClip.ripple","bone":"arm","vertices":[2],"from":0.625,"to":0.625}' | node $cli ai weighted.json weights -
'{"weights":{"offsets":{"id":"gold","clip":"SpineClip.ripple","bone":"arm","set":[[0.625,2,1,2]]}}}' | node $cli ai weighted.json do - --brief --out edit.json
node $cli asset plan-export edit.json spine
node $cli asset export edit.json spine edited.spine.json
node $cli asset edited.spine.json clips ripple
```

1. `weights` 用片段局部秒查 `0.625`。顶点从 0 编号。该点在 `arm` 上的总偏移为 `[0,1.25]`，使用主网格材料坐标。
2. `set` 的一行是 `[秒,顶点,dx,dy]`。写入的 `[1,2]` 是新偏移。原生试算的 `weights.final` 涵盖 71 个时刻，未发现翻面。所有修改都另存，原始工程仍可用于对照。
3. 预演报告 `deformCurves:7`、`deformCurveEdits:1` 和 `firstDeformEdit:"ripple / special / sleeve / band @ 0.25 s"`。最后一项依次标识动作、皮肤、槽位、附件和**受影响区间的起点**。实际改动在 0.625 秒。
4. 导出后再查 `clips ripple`，该动作有 16 个 Deform 键、3 条曲线。比原来多 9 键，因为只保留了金色护腕第二段的中间样本。要保留这次修改就使用这些键。若改错，可以在原生编辑器撤销，或从 `weighted.json` 重新调整。想恢复这段原始控制柄，需还原整段的时间、插值与逐骨偏移，不能只改回两个端点。

## 重开与拒写

```powershell
node $cli asset import art.json edited.spine.json reopened.json map.json
node $cli asset plan-export reopened.json spine

# 故意要求零提示，验证引用外部图集的 JSON 会拒写。
$PSNativeCommandUseErrorActionPreference = $false
'{"requireClean":true}' | node $cli asset export edit.json spine strict.spine.json --stdin
$code = $LASTEXITCODE
$PSNativeCommandUseErrorActionPreference = $true
if ($code -eq 0 -or (Test-Path strict.spine.json)) { throw '未拦截外部图集提示' }
Pop-Location
```

重开后预演仍有 7 条可恢复曲线。已写为直线段的那部分成为新文件中的正式键。最后一条命令故意要求零提示，因本例只迁移网格和动作、图集须外备而拒写。曲线回退数字单独报告，不改变原有的 `requireClean` 规则。

## 哪些情况能恢复

- 导入保留原有 Studio 采样精度和单精度时钟，仅为每段另存时间与控制点。导出逐段重算 10 个区间，逐项核对中间时间、插值和全部骨影响。沿用已有绝对值不超过 `1e-10` 的偏移归零规则。通过变换舍入界限且单精度值一致才能恢复。
- 修改段内任一采样点、插入新键、改动时钟或缓动都可能让该段保留逐键结果。共用端点变化要核对两侧。解除共享后，来源明确的复制轨也经过同样的验证。主动烘焙出的新轨保留烘焙结果。
- 旧工程没有保存的控制信息时按原键导出。需要原有控制柄且仍有原始 4.2 JSON 时，可以导入到新的原画副本并重做局部修改。未经核对请保留原工程。
- 这里核对 Spine 4.2 JSON 和网格世界顶点。贴图、遮罩与最终画面仍需另外校样。独立读取器仅作本机验收，未加入项目依赖。

在 `studio` 下运行 `node test_interop_deform_curves.mjs`。已有可信 4.2 读取器时，可选运行 `node interop-reader-deform-curves.mjs <本机的spine-core.js> ../.out/next/spine26/cuff-demo/edited.spine.json`。省略第二个参数时独立测试会在内存生成同一份数据。上面返修的 5 次调用输入 152、输出 665 个 token，含准备、重开和预期拒写的 12 次调用输入 320、输出 1235 个 token。按 `o200k_base` 统计命令参数、紧凑 JSON 标准输入与回执，样稿文件和建样脚本另计。[两版读取器对照与逐次成本](../roadmap-evidence/asset-spine-deform-curves.json)。
