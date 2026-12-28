# 只修一次反眨

> 长录制里有一次闭眼时左眼突然睁开。只修这一帧，保留同时的转头、另一只眼、口型和前后键。复开再播，再给同参数角色一份动作。

用[巡夜猫原图](../face-plan.svg)的双眼独立绑定和[合成录制](prepare.mjs)复跑。录制从非零时刻开始，按毫秒时钟模拟 30 Hz 采样，包含一次刻意的右眼节拍和一处本次不改的口型瞬降。全程不需要相机、麦克风或网络。

## 准备可复开的录制工程

在仓库根目录用 PowerShell 7 执行。生成器只建新目录。已有回编工程及对应录制时，直接从下一节筛查。

```powershell
$studio = (Resolve-Path studio).Path
node "$studio/examples/take-spikes/prepare.mjs" demo-take
Push-Location demo-take
node "$studio/cli.mjs" face-plan "$studio/examples/face-plan.svg" eyes.json cat.json
node "$studio/cli.mjs" ai cat.json take capture.json '{"brief":true}'
node "$studio/cli.mjs" ai cat.json do '{"timeline":{"reset":true,"duration":600,"loop":false},"performance":{"recording":{"file":"capture.json"}}}' --out base.json --brief
```

场记显示跟踪持续有效，没有采样空档。从第零秒回编整段，`duration` 直接取场记原值。闭眼统计把两侧合并，左眼错帧时右眼仍闭着，所以这一段看起来连续。

## 从候选回看原动作

```powershell
node "$studio/cli.mjs" ai base.json take capture.json '{"spikes":0.5,"limit":3,"brief":true}'
$points = '{"times":[367.533,374.967,375,375.033,378.4],"params":["blinkL","blinkR","yaw","open"],"digits":6}'
node "$studio/cli.mjs" ai base.json sample $points
```

`spikes:0.5` 筛出与左右相邻样本各相差至少半个参数量程的单帧峰或谷。思路参考 [SciPy 对相邻峰差的定义](https://docs.scipy.org/doc/scipy/reference/generated/scipy.signal.find_peaks.html)。Studio 还按参数量程归一，循环参数按短弧比较。平台、多帧漂移和缓慢卡顿需要另看局部采样。

- `count` 按通道和时刻计数。以两侧较小的相对差值降序排列，默认保留前两条，`limit` 可选 1 到 8。只关心口型时可改查 `{"spikes":0.5,"channels":["open"],"from":378,"to":379,"brief":true}`。
- `values` 是前、中、后三个实测值，`anchors` 是前后相邻样本的原始相对秒数。三点都须在选区内且不跨 `gap`。记录了跟踪状态时要求三点都为 `tracked`，旧录制仍可按数值查找。
- **候选需要复核，筛查本身不会改键。** 375 秒左眼是 1 → 0 → 1，右眼始终为 1，转头持续变化。仅处理这一处。367.533 秒右眼的 0.94 是有意动作。378.4 秒的口型 0.02 留给另一轮处理。
- 候选按录制首帧计秒，修补按主轴计秒。本例两者重合，锚点直接原样填写。若整段从零开始等速反放，录制长度为 D，锚点为 a、b，则主轴取 D − b 至 D − a。遇到裁切、移位或混合层，先核对实际时钟和 `sample`，避免改错位置。

## 试算一次，保存一次

```powershell
$fix = '{"performance":{"repair":{"from":374.967,"to":375.033,"channels":["blinkL"]}},"expect":[{"at":375,"values":{"blinkL":1,"blinkR":1,"yaw":0.673177,"open":0.793891}},{"at":367.533,"values":{"blinkR":0.94}},{"at":378.4,"values":{"open":0.02}}]}'
node "$studio/cli.mjs" ai base.json do $fix --brief
node "$studio/cli.mjs" ai base.json do $fix --out fixed.json --brief
node "$studio/cli.mjs" ai fixed.json take capture.json '{"check":{},"brief":true}'
node "$studio/cli.mjs" ai fixed.json sample $points
```

`check` 核对原录制片段，`sample` 回读叠加修补层后的主轴。保留 `fixed.json` 的完整历史。重开后撤销一次即可只移除两键修补层和对应片段。

## 换回同参数角色

```powershell
node "$studio/cli.mjs" ai fixed.json motion --out share.motion.json
node "$studio/cli.mjs" ai cat.json do '{"timeline":{"reset":true,"fromKeys":true},"keys":{"from":"share.motion.json"}}' --out restored.json --brief
node "$studio/cli.mjs" ai restored.json sample $points
node "$studio/examples/take-spikes/verify.mjs"
Pop-Location
```

动作只含驱动前的参数、时长与循环设定。接收工程的参数含义和范围应一致。[独立检查](verify.mjs)读取保存的文件，逐键比较，核对每个采样、帧间中点和修补边界的相邻可表示时刻，再执行撤销、重做。另可运行 `node --test studio/test_take_spikes.mjs` 检查不规则帧距、反向眼睛、转角跨界和反放短片。

## 十分钟复跑记录

[逐次命令和计量](evidence.json)保留初次探索、正式复跑和一次故意误选的对照。18,001 帧共 8 轨。原场记有 301 段闭眼。修补前后核对原片段 144,008 个参数采样，误差为零。共享动作保留 7 轨的全部原键，左眼轨仅少了 375 秒的一键，总键数从 112,461 变为 112,460。重开核对 36,005 个时刻，8 轨的最大绝对差为零。

| 环节 | 调用 | 输入词元 | 输出词元 |
| --- | ---: | ---: | ---: |
| 建头像、查场记和回编 | 3 | 99 | 257 |
| 定位、回看、试算、保存及两次复查 | 6 | 407 | 507 |
| 另存动作、重载和回看 | 3 | 127 | 235 |
| 独立误选对照，拒写 | 1 | 122 | 65 |

`verify_cli_cost.py --tokens` 按 `o200k_base` 统计命令参数与实际回执。录制和工程只传路径，准备脚本和独立检查另计。原录制 3,832,037 字节，本机分词为 1,653,730 个词元。筛查三条候选的那次调用只用 34 个输入词元和 143 个输出词元。

误选对照在同一修补中加入 `yaw` 与 `open`，保留全部预期值。转头会从 0.673177 附近变成 0.671711，`expect[0].values.yaw` 指出问题，未写文件。另一次整段反放对照中，修补时刻正确换算到主轴 225 秒。初次导出时整段反放触发 65,534 个采样点的烘焙上限，这一结果单独保留在记录的 `reverse` 字段中。

## 同一录制整段反放

继续使用上面的 `base.json`，只在副本中改变播放方向。先看主轴，修补时沿用 600 − 375.033 和 600 − 374.967 的完整浮点结果。屏幕显示的秒数可以取整，切口保留原精度。

```powershell
Push-Location demo-take
node "$studio/cli.mjs" ai base.json do '{"ops":[{"op":"motion-layer","id":"take","rate":-1,"offset":600}],"expect":[{"at":225,"values":{"blinkL":0,"blinkR":1}}]}' --out back.json --brief
$backPoints = '{"times":[221.6,224.967,225,225.033,232.467],"params":["blinkL","blinkR","yaw","open"],"digits":6}'
node "$studio/cli.mjs" ai back.json sample $backPoints
$backFix = '{"performance":{"repair":{"from":224.96699999999998,"to":225.03300000000002,"channels":["blinkL"]}},"expect":[{"at":225,"values":{"blinkL":1,"blinkR":1,"yaw":0.673177,"open":0.793891}},{"at":232.467,"values":{"blinkR":0.94}},{"at":221.6,"values":{"open":0.02}}]}'
node "$studio/cli.mjs" ai back.json do $backFix --brief
node "$studio/cli.mjs" ai back.json do $backFix --out back-fixed.json --brief
node "$studio/cli.mjs" ai back-fixed.json motion --out back.motion.json
node "$studio/cli.mjs" ai cat.json do '{"timeline":{"reset":true,"fromKeys":true},"keys":{"from":"back.motion.json"}}' --out back-restored.json --brief
node "$studio/cli.mjs" ai back-restored.json sample $backPoints
node "$studio/examples/take-spikes/verify.mjs" --reverse
Pop-Location
```

[复验记录](evidence.json)的 `reverseRetest` 保留了这次成功的反放。7 次 CLI 调用共 504 个输入词元、517 个输出词元。重新打开动作后，核对每个反放键、帧间中点和原采样对应主轴时刻的两侧，共 72,001 个时刻，8 轨最大绝对差约 8.10 × 10⁻¹³。修补轨只少一个键，撤销与重做均通过。

- `reversed:8` 表示 8 轨按原键反排并通过复核，计入 `baked`。`spliced:1` 指其中一轨还拼接了局部修补。线性修补只在原键或线性段上切入、切出，保留外侧的手调曲线。
- 只对覆盖全段的原速反放层应用原键反排，要求全权重覆盖、无循环、无淡变和额外混合规则，参数使用双精度且不循环。时间方向翻转时，贝塞尔手柄换序并镜像，保持和立即跳转也互换。曲线约定可参考 [W3C 缓动函数](https://www.w3.org/TR/css-easing-1/)。
- 反放时相邻的多个主轴时刻可能映射到同一个原键。导出检查这段区间的两端、相邻时刻和贝塞尔时间轴最慢处，必要时给孤立的阶跃值保留两个端点。单轨最多同时保留 65,534 个采样点。各轨逐条复核，`samples` 和 `checks` 按全片累加。
- 不适用或超差时退回原有烘焙流程，超出预算仍拒写。额外对照只导出 `yaw` 并设 `tolerance:1e-15`，约 27.6 秒处误差达 9.09 × 10⁻¹⁴，回执提示超差且未写文件。该次另计 41 个输入词元、95 个输出词元。

可运行 `node --test studio/test_motion_reverse.mjs` 复核原键、非整数时钟、阶跃、极陡手柄、接缝、事件损失提示和超预算拒写。
