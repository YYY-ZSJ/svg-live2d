# 只返修共用片段里的一次出场

同一条飘带先正放一次，再以 1.5 倍速度倒放两轮。目标是让倒放中段吹来一阵风，只动末节。原片段还负责绘序和事件，不能替换它或影响另一次出场。

## 试算与保存

在 `studio` 目录运行。依次生成[三节飘带](ai-ribbon.md)、[带反放和同帧事件的工程](ai-ribbon.repeat.json)，再[修改末节](ai-ribbon.return.json)。请使用新的输出路径。

```powershell
node cli.mjs ai examples/ai-ribbon.svgrig.json do examples/ai-ribbon.rig.json --brief --out ribbon.json
node cli.mjs ai ribbon.json do examples/ai-ribbon.repeat.json --brief --out shared.json
node cli.mjs ai shared.json do examples/ai-ribbon.return.json --brief
node cli.mjs ai shared.json do examples/ai-ribbon.return.json --brief --out gust2.json --html gust2.html --player gust2.player.html --sheet gust2.png
```

对已有驱动改动，只需要以下请求。也可用 `node cli.mjs ai shared.json find '{"kind":"layers"}'` 查询原图层、非默认速率、起始偏移和循环状态。

```json
{"dynamics":{"bones":"r3","bake":{"id":"gust2","instance":"return","from":2.15,"to":2.85,"bridgeFrames":2}}}
```

- `instance` 是图层 ID。返修只在指定实例的试算副本里释放目标骨及其旧投影。原片段、图层和其他引用原样保留，独立的新片段 `id` 只包含骨骼和必要的投影轨。
- `from`、`to` 是主轴秒。创建时省略两者会采用原层的完整主轴时段。新层使用主轴原速，通常从起点生效，到终点交还原层。主轴最后一刻也属于终点恰好在此的图层。**移动、变速或关闭原层时，返修层的出场时间不会跟随改变**。局部空间的骨骼仍会受父骨姿态影响。可单独停用回执 `bake.layer` 对应的层，本例为 `fix.return.gust2`。原骨骼驱动、材料和事件不需要复制。
- `bake.refresh.instance` 给出原图层、片段、播放速率、起止边界的片段局部秒数 `local` 以及跨过几次接缝 `wraps`。示例中主轴从 2.15 到 2.85 秒，原片段从 0.525 秒倒放，在主轴 2.5 秒从片段头跨到片段尾，继续倒放至 0.975 秒。仅凭两个局部时刻无法判断实际播放方向。
- 默认硬切。`bridgeFrames:2` 在选区内每个不与原层边界重合的端点预留 2 帧，从原层平滑交给新层或交还原层。衔接用新层的淡入、淡出权重，在衔接期间新片段保持重烘区相应端点的姿态。`bake.from`、`bake.to` 给出重烘核心区，误差上限只针对该区实际核验的时刻。
- 继续修同一段时，保持 `id` 和 `instance`，加 `refresh:true`。可省略起止秒数沿用原返修范围。若修改过帧率，请明确给出衔接帧数。更新要求该返修层独占这份返修片段且骨骼选择相同，含其他轨道、事件、复用或越出原出场范围时拒绝改写。

## 怎样验收

1. 看 `bake.refresh.beforeError` 和 `bake.maxError`。前者是未返修画面相对重新启用底层驱动的峰差，后者是返修后的峰差。两者使用同一轮原始姿态求值。样例为 16.60298 和 0.06259 个画布单位。主轴区间外检查与同一批其他修改已经生效的工程比较。若其他操作改变了全局驱动，那些操作本身仍会生效。
2. 打开 `gust2.png`，默认对照 2.15、2.236111、2.511458、2.85 秒。首尾改变 0 个像素，两个中间画面分别有 7,649 和 6,048 个像素变化。再用编辑页和独立播放器观察末节及夹子的前后关系。离线重开实测 112 个时刻，父骨和绘序保持一致，其他时段的末骨偏差为零。
3. 正反方向查询事件，核对同一帧上多条事件的顺序、载荷和来源。本例保留 12 条主轴事件，包括 2.38 秒的 `tap`、`bright` 和 2.5 秒的 `entry`、`exit`。可用下面的命令重跑。

```powershell
node --test --test-concurrency=1 test_ai_dynamics_instance.mjs test_ai_dynamics_refresh.mjs test_motion_events.mjs
python -B -X utf8 -m unittest test_ai_dynamics_instance_browser
```

变速和循环需要所选时段内原层始终启用、满权覆盖，沿用原骨姿态空间，原轨从零秒开始并使用双精度时间。若选区进入原层的淡变、越界持帧、同骨多层接管，或循环速度高到单个核验步跨越多个周期，先缩小范围或调节层设置。切换两侧若在返修时钟上无法分开，工具会拒绝写入，请调整 `from` 或在切换处分段。

[实测数据](../roadmap-evidence/ai-dynamics-instance.json)包含低成本指令、SDK 乱序对照、循环接缝和拒绝案例。主轴与局部时钟的区分参考 [Blender NLA 的动作片段和时间设置](https://docs.blender.org/manual/en/5.0/editors/nla/sidebar.html)。运行和导出仅使用 Studio 原生片段、图层和骨轨。
