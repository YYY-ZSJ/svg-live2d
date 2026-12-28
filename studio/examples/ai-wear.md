# 同一把霜刃，先试三种护臂，再只改赤焰

![钢袖、翠羽、赤焰和改为紫绸的赤焰在同一时刻的画面](../roadmap-evidence/ai-wear.png)

[金羽巡卫 · 试甲](../example-garb.mjs)原来穿着长披风与翠羽。这里先换上霜刃，比较钢袖、翠羽和赤焰在举剑、回锋时的效果。选中赤焰后只改三块布料，最后一行再试长披风。武器和动作始终相同。

## 两个短入口

在 `studio` 目录用 `node cli.mjs ai help --find 换装试穿` 查示例。已有工程可直接用 `find` 查，`do` 负责试画和另存。

- `find '{"kind":"outfits"}'` 或 `find 翠羽` 找套装 ID、互斥组和覆盖的槽位。`find '{"kind":"slots","detail":true,"q":"armor"}'` 查到基础护臂是 `steel`，另有 `jade` 和 `scarlet`。
- `find '{"wear":true,"slots":["armor","weapon"]}'` 看当前穿戴。改用 `"wear":["frost","jade"]` 试穿整套，`"wear":[]` 查看卸下全部的结果。只查不改。取画面或写入时复用 `do` 的 `outfit.use`，整套 ID 按穿戴顺序给出。

## 可复跑的九条命令

在仓库根目录使用 PowerShell 7.4 或更新版本。准备新的输出目录和工程。

```powershell
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory .out/next/spine26/garb-run | Out-Null
Push-Location .out/next/spine26/garb-run
$cli = '../../../../studio/cli.mjs'
@'
import {garb} from '../../../../studio/example-garb.mjs';
import {writeFileSync} from 'node:fs';
writeFileSync('garb.json',JSON.stringify(garb()),{flag:'wx'});
'@ | node --input-type=module
```

钢袖是基础选项，只穿 `frost` 就能看到它。翠羽只试算，赤焰另存。两张校样上排都是钢袖，下排分别为翠羽和赤焰。

```powershell
node $cli ai garb.json find '{"kind":"outfits"}'
node $cli ai garb.json find '{"wear":true,"slots":["armor","weapon"]}'
node $cli ai garb.json do '{"ops":[{"op":"outfit.use","ids":["frost"]}]}' --brief --out steel.json
node $cli ai steel.json do '{"ops":[{"op":"outfit.use","ids":["frost","jade"]}],"times":[0,0.25,0.5,0.75]}' --brief --sheet jade.png
node $cli ai steel.json do '{"ops":[{"op":"outfit.use","ids":["frost","scarlet"]}],"times":[0,0.25,0.5,0.75]}' --brief --sheet red.png --out red.json
```

`fire-silk` 由十条匿名路径组成。查询第 1、2、8 号的颜色，保留金边，改主色和褶皱。下例里的修订号 2 来自前一步，换工程时以实际回执为准。

```powershell
node $cli ai red.json find '{"parts":"fire-silk","unnamed":true,"limit":10}'
node $cli ai red.json do '{"revision":2,"identify":[{"parent":"fire-silk","at":[1],"tag":"path","id":"violet"},{"parent":"fire-silk","at":[2],"tag":"path","id":"shade"},{"parent":"fire-silk","at":[8],"tag":"path","id":"cord"}],"paint":[{"ids":["violet","cord"],"attrs":{"fill":"#9651c2"}},{"id":"shade","attrs":{"fill":"#593475"}}],"times":[0,0.25,0.5,0.75],"region":[112,42,154,180]}' --brief --sheet violet.png --out violet.json
node $cli ai violet.json find '{"wear":true,"slots":["armor","weapon","trail","mantle"],"times":[0,0.5]}'
node $cli ai violet.json find '{"wear":["crimson","frost","scarlet"],"slots":["armor","weapon","trail","mantle"],"times":[0,0.5]}'
```

最后两次查询只改变试穿条件。`active` 和 `inactive` 列出启用、停用的骨、约束、物理与摆链。未穿披风时 `cloth1` 至 `cloth3` 和 `wind` 停用。穿上后四项都启用，披风从 `capeShort` 换到 `capeRoot`。两次试穿的 `armor` 都是 `steel → scarlet → fire-silk`，`weapon` 都是 `gold → ice → moon`。刀光序列在 0 秒选中 `arc1`，0.5 秒是 `arc5`。

## 复核画面和重开

继续在刚才的目录执行。像素脚本用本机离线 Chrome 软件绘制，读取已经生成的 `steel.json`、`red.json`、`violet.json`。`--proof` 指向一张新图。

```powershell
python -B ../../../../studio/test_ai_wear_pixels.py . --proof wear.png
Pop-Location
node --test --test-concurrency=1 studio/test_ai_wear.mjs studio/test_outfit_activation.mjs
```

- 本机按原尺寸 388×320 输出 40 张画面。0、0.25、0.5、0.75 秒改为紫绸后，预乘 RGBA 中至少一项差值不小于 4 的像素数依次为 977、905、1233、1030。重开、撤销到赤焰、重做回紫绸、切回钢袖和翠羽时，四个时刻整幅画面的 RGBA 均与各自基准逐像素相同。命令校样使用不同的取景和分辨率，像素数应分别比较。
- `jade` 与 `scarlet` 同属 `sleeve` 互斥组。同时穿会报错。测试另外建立允许叠穿的 `insignia`，核对依赖、按基础选项覆盖、反向穿戴和重复试穿。回执的 `overlappingSlots` 显示同槽参与者，`outfit` 显示胜出的套装。遇到动作明确隐藏的槽，选项和目标均为空。
- `find` 的 `times` 默认主轴 0 秒，最多 24 个时刻。`slots` 默认前 16 个，给 `[]` 只看激活。长列表显示前 16 个，`omitted` 给省略数。槽位命中只说明选中了绘片，实际遮挡、透明度和颜色仍需校样确认。
- 九条命令按展开后的 `node ../../../../studio/cli.mjs` 与参数逐条拼接，排除 shell 引号、换行和图片。以 UTF-8 和 `o200k_base` 计，前五次输入 597 字节、191 tokens，输出 1047 字节、331 tokens。九次合计输入 1418 字节、448 tokens，输出 3021 字节、1044 tokens。
