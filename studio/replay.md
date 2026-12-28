# 固定工程的命令重放

编辑器里打开「命令重放与画面对照」，用「从当前工程生成回放脚本」记录当前工程和已加载模块的 SHA-256。脚本列出将在副本上执行的文档操作、采样时刻和视窗。运行后可下载包含透明 PNG、逐帧姿态和事件的 ZIP；原工程的历史、选区与播放位置可继续使用。

```powershell
node studio/cli.mjs replay studio/examples/mouse-head.svgrig.json studio/examples/replay-evidence/mouse-script.json ./第一次.zip
node studio/cli.mjs replay studio/examples/mouse-head.svgrig.json studio/examples/replay-evidence/mouse-script.json ./复核.zip --against ./第一次.zip
python -B -X utf8 studio/test_replay_take.py ./重现验收
```

CLI 每次从输入文件新建副本，解析并校验资源，再把实际播放器打包到临时目录，由本机 Chrome 执行。它会校验记录中每张 PNG 解码后的 RGBA 字节、图像尺寸和哈希，并保存工程、脚本与打包播放器文件的字节哈希。对比时同时检查运行版本、浏览器、视窗、命令顺序、姿态和事件。发现差异会保留本次新记录并返回退出码 2。输出使用新文件名。同一台机器和相同浏览器是逐像素验收的条件；工程使用外部字体时，两端也需要相同的字体。

浏览器 API 的 `studio.replayIdentity()` 返回 `revision, sourceFingerprint, modelSha256, modulesSha256`。在脚本 `base` 中列出的字段必须匹配；锁定全部四项可核对同一模型与模块。示例脚本锁定模型与素材，方便在升级后的版本重新生成基线，`--against` 仍会报告实际模块版本变化。每次 `studio.replay(spec)` 返回 `{report,archive}`。命令按清单逐项进入同一文档会话，支持批处理、撤销、重做和选区；每项的序号、修订号和历史游标都可检查。

`timeline` 支持 `start,end,fps,includeEnd`，也可用 `times` 列出指定时刻，包括反序或重复采样。`views` 使用原 SVG 坐标的 `view` 和输出像素 `width,height`。只给尺寸时保留原图全幅。显式传 `view` 就按[成片取景](export.md)向内裁到完整像素，哪怕数值等于工程画幅。`studio.auditMotion` 的 `watch` 使用首个视窗，`watch.pixels` 可以单独指定检查分辨率。

每个视窗中的导出片段在同一挂载的运行时求值，`observation.json` 保存当时的姿态、骨矩阵、物理状态、局部绘序等信息。`inspect` 可列出需查验的 SVG 对象。`eventWindows` 可含正序、倒序或跨循环区间，返回命名事件与负速片段的原始方向。`includeProject:true` 会附上完成命令后的可编辑工程。

鼠耳样例在两份干净的同源工程上重放 8 个操作，包含反播片段混合、发束惯性、透明度编辑、事件、撤销和重做。两个固定视窗各采样 5 秒、31 帧（含结束），62 张 PNG 解码后逐像素一致，10 条跨越事件、姿态和对象状态一致。对照测试中改变发束透明度，检测到 65 项差别；单独替换一张 PNG 也被校验发现。脚本没有改写输入工程。[固定命令](examples/replay-evidence/mouse-script.json) · [两处视窗](examples/replay-evidence/mouse-views.png) · [实际帧哈希与事件表](examples/replay-evidence/checks.json)

## 运动接缝与约束诊断

「检查运动接缝和约束」在同一个脚本副本上逐帧求值，返回最终绘图、骨端与目标的位置。浏览器 API 为 `await studio.auditMotion(spec)`。在回放脚本中加入 `audit.contacts` 描述要检查的两个点，`audit.tolerance` 以根 SVG 用户单位计。每个点可以是源对象局部的 `{"target":"left-shoe","point":[x,y]}`、骨局部的 `{"bone":"ankle","point":[x,y]}` 或常量 `{"world":[x,y]}`。每一对可有自己的容差。已绑定网格的源点经过同一姿态的真实三角形映射，包含所选子图形与表面间的变换。落在源网格外、嵌套多个非线性网格或求值失败的点会保留拒判原因。

```powershell
node studio/cli.mjs audit-motion studio/examples/creation-evidence/allorge.svgrig.json studio/examples/audit-evidence/shoe-broken-script.json ./原故障.json
node studio/cli.mjs audit-motion studio/examples/creation-evidence/allorge.svgrig.json studio/examples/audit-evidence/shoe-repair-script.json ./修正后.json
python -B -X utf8 studio/test_motion_audit.py ./接缝验收
```

CLI 返回 0 表示给定时刻和探针全部通过，返回 2 表示检测到破绽且已保存报告。报告列出有问题的部件、初次与最严重样本、发生时刻和坐标，同时检查 IK 求解后的后续约束、网格折叠或多值逆映射、奇异表面。高频瞬变的检查需要相应增加采样密度。

Chibi boy01 鞋子的 17 个样本中，额外复制约束让 IK 在求解时误差为零、在 0.5 秒的最终绘图时与目标相差 19.339 个 SVG 单位。形变关键帧在 0.375 秒把鞋的绘图根与脚踝骨根拉开 10.539 个单位。修正两个控制后，五个采样时刻与未引入故障的原动画逐像素相同。全图与远离原点的等倍率脚部取景对照中，最大通道差为 7/255。另一个双三角表面记录到有向面积比 −1 和奇异控制，穿过嵌套 SVG 子组的两个材料探针在八个样本中重合。[故障与修正](examples/audit-evidence/ankle-contact.png) · [实际坐标与误差](examples/audit-evidence/audit.json) · [角色与许可](examples/creation-evidence/README.md)
