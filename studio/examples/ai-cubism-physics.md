# 带着调好的摆链换工程

本例给转头角色的耳坠设置 14° 静止角、23° 限角、独立风力和重力。俯仰参数 `pitch` 控制混合权重，`yaw` 驱动摆链，`swing` 输出耳坠运动。旧版迁移包只保留了标准物理文件，换算后重开，最大摆幅从 1.91113 变为 18.30894。

现在 Studio 会在自有 ZIP 的 `assets.json` 用 `Pendulums` 保存原生摆链，参数引用写成稳定通道。支持单轴串联，以及只用动态风力等输入、多输出、独立初态的二维摆链。能转换的链仍另附标准 `physics3` 副本，重开时只加载一次原生链。

## 用自建样例复核

从仓库根目录运行 PowerShell。先准备一份新目录，创建原生源工程和空白目标。

```powershell
New-Item -ItemType Directory .out/next/spine26/pendulum-demo -ErrorAction Stop | Out-Null
Push-Location .out/next/spine26/pendulum-demo
$cli = '../../../../studio/cli.mjs'
@'
import {base,earring} from '../../../../studio/test_cubism_channel_fixture.mjs';
import {writeFileSync} from 'node:fs';
function tuned(){
  const s=earring(),value=structuredClone(s.model.rig.pendulums[0]);
  Object.assign(value,{initial:'cycle',warmup:.4,wind:[13,-8],gravity:[8,18],mixParameter:'pitch'});
  Object.assign(value.segments[0],{rest:14,limit:23,inertia:.17});
  value.inputs[0].center=.22;
  s.dispatch({op:'pendulum.set',value});
  return s;
}
for(const [name,s] of Object.entries({tuned:tuned(),blank:base()}))
  writeFileSync(name+'.json',JSON.stringify(s.model),{flag:'wx'});
'@ | node --input-type=module
```

先看标准格式提示，再按 `assets.json` 筛出三条原生参数引用。此例会看到 cdi3 范围提示，以及标准物理副本对输入中心、惯性与角度、混合与预热、重力的四条转换提示。若需要完整的原画和绑定，保留原生工程。

```powershell
node $cli asset plan-export tuned.json zip issues
node $cli asset export tuned.json zip first.zip
node $cli asset first.zip params assets.json
node $cli asset plan blank.json first.zip '{"requireClean":true}' issues
node $cli asset import blank.json first.zip replay.json '{"requireClean":true}'
node $cli ai replay.json find '{"kind":"pendulums","q":"Ring"}'
```

预演导入应返回 `ready:true`、`issues:0`。开包后只应有一个 `Ring`。把 1 秒的转头峰值调至 0.35，再次打包、导回和查询。

```powershell
$change = '{"keys":{"clip":"turn","snap":0,"params":{"yaw":[[1,0.35,"linear"]]}}}'
node $cli ai replay.json do $change --brief
node $cli ai replay.json do $change --brief --out edit.json
node $cli asset export edit.json zip second.zip
node $cli asset import blank.json second.zip restored.json '{"requireClean":true}'
node $cli ai restored.json find '{"kind":"tracks","clip":"turn","q":"yaw","at":1}'
Pop-Location
```

## 验收结果与限制

| 比较 | 来源绝对峰值 | 重开绝对峰值 | 相同时间最大绝对差 |
| --- | ---: | ---: | ---: |
| 原始耳坠，仅标准副本的旧包 | 1.911130 | 18.308937 | 16.398245 |
| 原始耳坠，原生包 | 1.911130 | 1.911130 | 0 |
| 修改转头后，第二次交接 | 1.429583 | 1.429583 | 0 |
| 两段单轴串联，仅原生包 | 0.964128 | 0.964128 | 0 |
| 动态风力多输出，仅原生包 | 0.049320 | 0.049320 | 0 |

在 `studio` 执行 `node --test --test-concurrency=1 test_cubism_pendulum_zip.mjs test_cubism_physics.mjs test_cubism_channel_zip.mjs`。前后都在同一条 2 秒主轴播放 `turn` 片段，按每秒 240 次复核 481 刻。表中是 Studio 输出参数的值。11 条命令共输入 1,036 字节、267 个 Token，输出 2,599 字节、782 个 Token。见[逐条计量及原生曲线对照](../roadmap-evidence/asset-cubism-pendulums.json)。

- 格式边界可参考 [physics3 文件结构](https://github.com/Live2D/CubismSpecs/blob/master/FileFormats/physics3.json.md)。独立标准文件和没有原生记录的旧包继续走近似换算。若单独修改了标准副本，请将它作为独立 physics3 导入。此例只验收 Studio 求解器及自建可读 JSON。
- 导出严格模式会拦住标准副本的提示。示例先检查并接受这些提示，导入时再使用严格模式，防止目标缺少输入或输出。若缺一路独立观测，可保留其余有效输出。缺少必需输入、存在反馈、重名或原生链损坏时，预检会标出问题链。
- 改绑会跟随输入、输出的方向与增益，显式输入中心也随之换算。模板默认姿态、通道限制、主轴时长和循环方式仍会影响结果。混合参数直接作为 0 至 1 权重，换算改变它的单位或方向时整链跳过。带非零共用外力的单轴串联需要各段输入采用同一比例与方向。
