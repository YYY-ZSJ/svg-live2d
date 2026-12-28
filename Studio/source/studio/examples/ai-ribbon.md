# 一次绑定三节飘带，保留随动和可编辑片段

[原画工程](ai-ribbon.svgrig.json) 里只有沿轨道移动的夹子。[配方](ai-ribbon.rig.json) 将飘带挂到夹子，自动蒙皮、增加三段惯性，再把求解后的动作烘焙为可关闭的图层。可在仓库根目录运行以下命令。

```powershell
node studio/cli.mjs ai help dynamics
node studio/cli.mjs ai studio/examples/ai-ribbon.svgrig.json do studio/examples/ai-ribbon.rig.json --brief
node studio/cli.mjs ai studio/examples/ai-ribbon.svgrig.json do studio/examples/ai-ribbon.rig.json --out ribbon.json --html ribbon.html --sheet ribbon.png
```

第二条只试算，检查 `dynamics.bake.maxError`。第三条保存工程、离线编辑页和时刻对照图。整批修改可一次撤销。关闭 `take-sway` 层可以单看原有动画和物理。也可保留整层并[只返修末节](#只返修末节的阵风)。

```json
{"rig":{"id":"r","parent":"carrier","points":[[93,24],[93,60],[93,96],[93,132]],"targets":["silk"]},"dynamics":{"bones":"r3","count":3,"preset":"ribbon","bake":{"id":"sway","space":"local","tolerance":0.1,"layer":true}}}
```

## 换成头发或衣摆

- 已有骨链时省略 `rig`。从末端向上取 `count` 节，或在 `bones` 填父子顺序的骨骼 ID 数组。加物理时要求骨骼相邻。每节保留独立约束，默认名称为 `inertia.骨骼ID`，可用 `id` 改前缀。
- `preset` 取 `fringe`、`locks`、`earring`、`ribbon` 或 `cape`。可覆盖 `mix`、`wind`、`gravity`、`frequency`、`damping`、`mass`、`inertia`、`initial`。默认以角度随动，指定 `channels` 时只开启列出的响应，如 `{"angle":0.8,"x":0.2}`。可选 `x y angle scaleX scaleY shear`。
- 省略 `bake` 只加物理。省略 `preset` 可直接烘焙已有约束，例如 `{"dynamics":{"bones":["r1","r2","r3"],"bake":{"id":"sway2","from":0.2,"to":1.3,"fps":23}}}`。输入包含同批 `rig`、`cues` 和 `ops` 的结果，支持先运行 IK 或 SVG 路径约束。
- 新建片段需要新的 `id`。默认取完整主轴、30 fps、`world` 空间、容差 0.1 个 SVG 单位。选 `local` 可保留相对父级的姿态。默认仅存片段，`layer:true` 在原区间挂层，到期交还原驱动。两种方式都先临时挂层重放比较。

## 只返修末节的阵风

如果同一片段被多次引用，或需要返修变速、反放、循环的图层，请用[单次出场的独立返修](ai-ribbon-instance.md)。

上面保存的 `ribbon.json` 已有三节飘带和满权层 `take-sway`。如果只给末节加风，旧片段仍会把它固定在烘焙过的位置。此时再建片段会录下当前显示的旧姿态。要重新采用物理结果，可用[阵风配方](ai-ribbon.gust.json)在同一批次里改风力键和重烘原轨。

```powershell
node studio/cli.mjs ai ribbon.json do studio/examples/ai-ribbon.gust.json --brief
node studio/cli.mjs ai ribbon.json do studio/examples/ai-ribbon.gust.json --brief --out wind.json --html wind.html --sheet wind.png
```

已有驱动改动时，只需下面这一项。也可把同一个请求交给离线编辑页的 `studio.ai.preview` 和 `studio.ai.apply`。

```json
{"dynamics":{"bones":"r3","bake":{"id":"sway","refresh":true,"from":0.35,"to":1.15,"bridgeFrames":2}}}
```

- `id` 填片段名。省略 `from` 和 `to` 则使用整层起止，单位为主轴秒。仅在试算时解除片段中所选骨的最终姿态和已有翻面投影轨，保留其余骨的接管、原驱动、约束、事件、插槽和层序。结果按原有 `world` 或 `local` 空间写回同一轨，新的主轴投影若没有对应的旧轨则继续由主轴驱动。
- 默认硬切。上例在选区内部的两端各留 2 帧线性衔接，按 30 fps 计算，实际重烘从 0.416667 到 1.083333 秒。贴齐原层首尾的一侧无需衔接。`refresh.range` 给出完整选区，`bake.from` 和 `bake.to` 给出重烘区。容差只约束重烘区的核验时刻。衔接段会替换原有键，重要台阶请放进重烘区。
- `refresh.beforeError` 和 `beforeWorst` 是调整驱动后，原片段相对释放所选骨后的峰差和时刻。`maxError` 是回写后相对同一目标的峰差。`outsideError` 只复核两侧仍保留的原层边界和紧贴选区外的时刻，参照同一批改动已经生效、仍由旧姿态接管的工程。改动父骨、物理或其他驱动也可能影响没有被片段接管的区间。
- 目前要求片段只由一个已启用的原速、原时长、零偏移、满权覆盖层引用。遇到滑块复用、循环、淡变、其他最终姿态重叠、单精度或非零起键时会拒绝。若边界切入手工缓动段，扩大范围至段外。硬切若无法区分紧邻的主轴时刻，调整边界或用 `bridgeFrames:1`。

[实测记录](../roadmap-evidence/ai-dynamics-refresh.json)中，风力修前和修后峰差为 8.778885 和 0.07114926，校样首尾改变 0 个像素。离线编辑页重新打开后覆盖 363 个时刻，未发现翻面。另用带独立摆链、IK、六通道惯性和翻面投影的双骨场景核验局部与世界姿态的二次返修。可在 `studio` 目录运行以下两组测试。

```powershell
node --test --test-concurrency=1 test_ai_dynamics_refresh.mjs test_ai_dynamics.mjs test_ai_dynamics_path.mjs test_bake_physics_clock.mjs
python -B -X utf8 -m unittest test_ai_dynamics_refresh_browser test_ai_dynamics_browser
```

参考 [Blender Bake Action 的选骨和动作回写流程](https://docs.blender.org/manual/en/dev/editors/nla/editing/strip.html)，试算、写入、撤销均使用 Studio 自有骨骼和动作数据。

## 怎么读误差

`samples` 包含指定帧、物理子步和关键变化时刻。`checks` 加测相邻点中间。对选中骨的原点、末端及等长的另一条轴检查偏差，并复核投影。`worst` 给出峰值对应的骨和主轴时刻。若中间超差，按实际误差区间局部补采，再完整回放。`refinement` 返回初次误差、新增采样数和窄阶跃数。加密上限为 24 轮和 4096 个新增点。若超出上限或复测仍超差，请先缩短范围，或检查父骨、跳变和导向切线。

[实测数据](../roadmap-evidence/ai-dynamics.json) 包含真实编辑页、独立回放时钟和输入成本。峰值只覆盖采样时刻，不能证明所有连续时刻都合格。若重新编辑父级或导向路径，请再次试算并检查实帧。多段随动的制作流程参考 [Spine 物理约束](https://esotericsoftware.com/spine-physics-constraints)，求解、回放和保存均使用 Studio 原生命令。
