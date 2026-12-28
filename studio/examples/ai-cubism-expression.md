# 把两段表情交接到另一份工程并保留时间键

角色的一瞥持续 0.75 秒，停留持续 1.25 秒。交接到 8 秒工程后，播放到 0.9 秒时，一瞥应已退出，停留仍保持 `yaw=0.3`。再给一瞥补两个时间键，0.25 秒时应达到 0.82。

## 从空白工程开始

在仓库根目录用 PowerShell 创建一份新的临时目录。这里用两段同源的自制表情和一个原生参数 `yaw`。只有创建样例需要以下脚本。

```powershell
New-Item -ItemType Directory .out/next/spine26/expression-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/expression-demo
$cli = '../../../../studio/cli.mjs'
@'
import {base} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {prepareImport} from '../../../../studio/interop.mjs';
import {writeFileSync} from 'node:fs';
const data={Type:'Live2D Expression',FadeInTime:.11,FadeOutTime:.26,Parameters:[{Id:'ParamAngleX',Value:9,Blend:'Add'}]};
const scene=base({yaw:1}),blank=base();
blank.dispatch({op:'motion-settings',duration:8,loop:false});
for(const [id,duration] of [['glance',.75],['linger',1.25]])
  scene.dispatch(prepareImport(scene.model,'cubism-exp3',data,{id,duration}).command);
for(const [name,s] of Object.entries({scene,blank}))
  writeFileSync(name+'.json',JSON.stringify(s.model),{flag:'wx'});
'@ | node --input-type=module
```

先看迁移提示，确认两段各自的时长。ZIP 会报告一项 cdi3 显示信息的范围提示。要完整保留原图和变形器，应同时保管原生工程。这里接受该提示，仅在空白目标恢复参数和片段。

```powershell
node $cli asset plan-export scene.json zip issues
node $cli asset export scene.json zip first.zip
node $cli asset first.zip clips
node $cli asset import blank.json first.zip replay.json
```

## 补两枚键并重新交接

先试算，在新文件上应用。新增时间键时省略 `snap`。要修改已有键时，可用 `"snap":0` 防止意外插入。用严格预演检查单独的静态快照，再看迁移包中的 `expressionKeys` 数量。

```powershell
$change = '{"keys":{"clip":"glance","params":{"yaw":[[0.25,0.82,"linear"],[0.55,0.06,"linear"]]}}}'
node $cli ai replay.json do $change --brief
node $cli ai replay.json do $change --brief --out edit.json
node $cli asset plan-export edit.json exp3 '{"id":"glance","time":0.25,"requireClean":true}' issues
node $cli asset plan-export edit.json zip clips
node $cli asset export edit.json zip second.zip
node $cli asset import blank.json second.zip reopen.json
node $cli ai reopen.json find '{"kind":"tracks","clip":"glance","q":"yaw","at":0.25}'
Pop-Location
```

- 独立 `exp3` 的预演返回 `ready:false`，指出 `ParamAngleX` 只保留一个时刻。若接受静态快照，该刻的外部值为 24.6。三种混合方式见 [Cubism 表情说明](https://docs.live2d.com/en/cubism-sdk-manual/expression/)。
- 第二个迁移 ZIP 的一瞥片段返回 `duration:0.75` 和 `expressionKeys:3`。重开后的 `find` 只返回 `yaw` 附近三枚键，其中有 `[0.25,0.82,"linear"]`。停留仍为 1.25 秒。若要按外部参数核查，可在同一目录追加 `node $cli asset second.zip params ParamAngleX`。
- 第一包和第二包仍各有一项 cdi3 范围提示。对 ZIP 使用 `requireClean:true` 也会拒写。导回时这两份自制样本都没有损失项。

## 文件边界与验收

Studio 在自有 ZIP 的 `assets.json` 为各表情保存 `Duration`，只在需要保留编辑信息时附上 `TimeKeys`。键按外部参数 ID 分组，保存片段秒数、外部值和可选插值。加法使用增量，乘法使用倍率，覆盖值按原量程换算。左右眼共用一个原生通道时仍可分别保存曲线。单独的 `.exp3.json` 保留所选时刻的标准字段。旧包无时间键时只恢复静态值，无片长时沿用目标主轴或显式 `duration`。

手动缩短片长可能使键越界。若出现同刻碰撞、越界或坏插值，预检会定位到文件与参数。请调整片长或源轨再迁移。逐通道淡变、关联效果与事件仍有转换限制，留意 `issues`。这里验收的是 Studio 原生播放与迁移包，未验收第三方编辑器和专有工程。

从 `studio` 目录执行 `node --test --test-concurrency=1 test_cubism_expression_time.mjs test_cubism_channel_zip.mjs`。原生 JS 播放器在每段 1.5 秒内采样 361 刻。两段时长恢复后，最大参数差从 0.3 降到 0。补键后的最大差从 0.52 降到 0。上述 11 条交接命令合计输入 1,027 字节、283 个 Token，输出 2,252 字节、697 个 Token。见[逐项计量和历史版本对照](../roadmap-evidence/asset-cubism-expressions.json)。
