# 共用眨眼轴，只返修右眼

“把左眼轻挤的动作交给小狐。右眼在半秒时继续睁着，左眼动作原样交回。”

小狐的两只眼共用 `blink`，数值越大闭得越紧。源稿用 `EyeBlink` 控制两眼，另有左眼开度曲线。先按各自的外部 ID 处理开度和淡变，再平均成小狐能显示的姿态。工程仍保存两列可编辑的值。要在画面中看到两只眼分别运动，目标角色需要 `blinkL`、`blinkR` 两个独立绑定。

## 先看片，再交回

| 时间 | 0.25 秒 | 0.5 秒 | 0.75 秒 |
| --- | ---: | ---: | ---: |
| 原始闭眼值 | 0.44 | 0.79 | 0.44 |
| 首次试改 | 0.44 | 0.54 | 0.44 |
| 复修后 | 0.44 | 0.465 | 0.44 |
| 复修与原稿在眼部校样中的不同像素 | 0 | 6,897 | 0 |
| 复修与重新导入的不同像素 | 0 | 0 | 0 |

半秒处左眼开度为 `0.2 × 0.35 = 0.07`。右眼没有独立曲线，直接取组值 0.35。原先只算左眼会得到 0.93，双眼平均应为 `1 − (0.07 + 0.35) / 2 = 0.79`。第一次将右眼闭眼值写为 0.15，主轴仍处在小狐的闭眼显示区间，三张校样都没变。复修把它改为 0，对应右眼开度 1，左眼仍为 0.07。邻帧之间会按原有曲线插值。

## 在空目录重放

从源码仓库根目录运行 PowerShell。下面的第一段只生成自有演示工程和两条 JSON 曲线。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$trial = New-Item -ItemType Directory -Path '.out/next/dev28/eye-replay'
Push-Location -LiteralPath $trial.FullName
$cli = '../../../../studio/cli.mjs'
@'
import {fox} from '../../../../studio/example-fox.mjs';
import {writeFileSync} from 'node:fs';
const data={Version:3,Meta:{Duration:1,Fps:60,Loop:false,FadeInTime:0,FadeOutTime:0,
  CurveCount:2,TotalSegmentCount:6,TotalPointCount:8,AreBeziersRestricted:false,UserDataCount:0,TotalUserDataSize:0},
  Curves:[{Target:'Model',Id:'EyeBlink',Segments:[0,1,0,.25,.7,0,.5,.35,0,.75,.7,0,1,1]},
          {Target:'Parameter',Id:'ParamEyeLOpen',Segments:[0,1,0,.5,.2,0,1,1]}]};
writeFileSync('fox.json',JSON.stringify(fox()),{flag:'wx'});
writeFileSync('wink.motion3.json',JSON.stringify(data),{flag:'wx'});
'@ | node --input-type=module
```

先用 `plan` 核对分组，再查右眼外部 ID。`effect` 表示独立动作还会受该组影响，`otherFromEffect` 表示对侧直接使用组值。`find` 会返回右眼的目标参数、成员 ID、局部键、增益、偏移和当前修订号。此样例的修订号是 2。

```powershell
node $cli asset help motion3 import
$opt = '{"id":"wink","layer":"preview","groups":{"EyeBlink":["ParamEyeLOpen","ParamEyeROpen"]},"requireClean":true}'
$opt | node $cli asset plan fox.json wink.motion3.json --stdin params blink
$opt | node $cli asset import fox.json wink.motion3.json work.json --stdin
'{"kind":"tracks","clip":"wink","q":"ParamEyeROpen","at":0.5}' | node $cli ai work.json find -
$check = '{"params":["blink"],"times":[0.25,0.5,0.75]}'
$check | node $cli ai work.json sample -
```

通过 `member` 指定目标侧，`value` 使用 Studio 轴值。先查看 `review2.png`，再写入副本。`motion-key-move` 和 `motion-key-remove` 也可指定成员。无法唯一匹配或会删空联动轨时整批拒写。省略 `member` 时仍编辑面板中当前选中的主轨。

```powershell
$fix = '{"revision":2,"ops":[{"op":"motion-key","clip":"wink","name":"blink","member":"ParamEyeROpen","time":0.5,"value":0}],"times":[0.25,0.5,0.75],"region":[90,140,220,105],"expect":[{"at":0.5,"values":{"blink":0.465}}]}'
$fix | node $cli ai work.json do - --brief --sheet review2.png
$fix | node $cli ai work.json do - --brief --out final.json
'{"id":"wink","requireClean":true}' | node $cli asset export final.json motion3 wink-new.motion3.json --stdin
'{"id":"wink","layer":"preview","requireClean":true}' | node $cli asset import fox.json wink-new.motion3.json checked.json --stdin
$check | node $cli ai checked.json sample -
'{"times":[0.25,0.5,0.75],"region":[90,140,220,105]}' | node $cli ai checked.json see - --brief --compare final.json --sheet checked.png
Pop-Location
```

## 核对范围

- 仅有 motion3 且未声明成员时，单轴沿用已有的别名推断。若原模型明确有两眼，提供 model3 的分组或示例中的 `groups`。只让左眼联动时，`EyeBlink` 数组只填左眼。跳过映射可用 `map` 中的 `false`。
- 组派生的右眼改动后，导出回执显示 `split:["EyeBlink"]`。输出两条独立参数曲线，原组不再叠加。旧动作未改动时保留组曲线。主轴最终值烘焙后只有共用滑杆的值，交还两侧细节时请导出命名片段。
- 四个版本分别按每秒 960 次采样，含两端共 961 刻。逐侧表情开度、原生轴值、Web 实例对独立公式的峰差均小于 8 × 10⁻¹¹。编辑器换侧前后均是 0.79，修后为 0.465，导出的两条曲线与命令行按 ID 对照一致，两次撤销成功。另以双轴目标核对 241 刻。自动回归可在仓库根目录执行 `node --test studio/test_cubism_shared_blink.mjs`。
- 实际制作共 17 次 CLI，含 1 次错 ID 拒写和首次试改的交接。请求及回执分别为 2,903 和 2,946 个 UTF-8 字节，使用 `o200k_base` 分词为 897 和 965 个词元。补充成员换算提示后，以上成功配方重放 11 次，分别为 1,773 和 2,282 字节、536 和 753 个词元。请求按示例目录统一采用 `node ../../../../studio/cli.mjs` 与参数计算，有标准输入时换行附上紧凑 JSON。回执去掉首尾空白。未计示例构造、程序测试、额外源码核读及图片。制作步骤通过 CLI 完成，未要求用户代为操作。
- 参考 [motion3 文件结构](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/motion3.json.md)和[官方公开的动作求值流程](https://github.com/Live2D/CubismWebFramework/blob/develop/src/motion/cubismmotion.ts)。本次核验使用自建 JSON 与独立播放器，尚未验证专有 Cubism 工程。
