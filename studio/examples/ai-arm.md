# 一次请求绑定手臂并建立手腕动作

从仓库根目录运行。输入 [原画工程](ai-arm.svgrig.json) 已有独立袖片、手爪和背景，未建骨骼。[短配方](ai-arm.rig.json) 在一秒内完成伸手、触碰目标和回位。

```powershell
node studio/cli.mjs ai help rig
node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json do studio/examples/ai-arm.rig.json
node studio/cli.mjs ai studio/examples/ai-arm.svgrig.json do studio/examples/ai-arm.rig.json --out arm.json --html arm.html --sheet arm.png
```

第二条只试算。第三条将全部修改保存为一次可撤销操作，并生成离线编辑页和四时刻的对照图。检查 `rig.check.ok`。需要强制拒绝未通过的试算时，在 `rig` 内加入 `"strict":true`。

```json
{"rig":{"id":"arm","points":[[20,40],[80,40],[130,45]],"targets":["sleeve",{"id":"hand","bone":"arm2"}],"ik":[[0,130,45],[0.5,95,85],[1,130,45]]}}
```

## 按自己的部件调整

- `points` 使用静止 SVG 的根坐标。相邻两点构成一节。上例自动命名为 `arm1`、`arm2`，也可以用 `ids` 指定每节名称、`parent` 挂到已有骨骼。既有骨骼和蒙皮不会被覆盖。
- `targets` 内的字符串指定弹性部件，静止量测自动换算父级变换。按长轴自动选择 6×3 或 3×6 网格，默认候选骨只包含本次新链。可写 `{"id":"sleeve","grid":[8,4],"bones":["arm1","arm2"],"influences":2,"falloff":2}`。无法量测字体或特殊 SVG 时可传局部 `bounds:[x,y,宽,高]`。重描边和滤镜外扩也建议手动留边。
- `{"id":"hand","bone":"arm2"}` 令手爪和肘部铆钉按整块刚性转动。自动蒙皮名为骨链 ID、点号和部件 ID，如 `arm.sleeve`。可继续用原生 `skin.brush`、`skin.lock` 调整权重。
- `ik:true` 把末端设为控制目标。也可直接传 `[秒,x,y]` 列表，或写 `{"keys":[[0.5,95,85],[1,130,45]],"bend":1,"mix":1,"stretch":true}`。首键晚于零时会在零秒补 `target`，默认取静止末端。IK 控制最后一或两根骨骼，更长链的上段可使用同批 `cues` 继续动画。上例创建 `arm.ik` 控制器和两个可编辑目标轨。

## 极限动作检查

把中间目标改成 `[0.5,35,50]`，关闭 `guard` 后试算。回执的 `first` 给出问题时刻、部件和三角形编号。恢复默认网格防翻，再用严格模式验证。将目标换成 `[0.5,175,30]` 可观察距离过远时的末端偏差，结合角色是否允许拉伸来调整目标或 `ik.stretch`。

- 试算在合并同批动作和命令后执行。默认检查主轴键与图层起止、淡变边界及相邻时刻的四分点。严格模式以每秒 60 次为加密目标，每次最多取 129 个时刻。主轴关键时刻过多会提示抽查，严格模式拒绝写入。
- `maxError` 为允许的末端偏差，默认 0.5 个 SVG 单位。回执的 `prevented`、`unresolved` 按三角形与取样时刻累计。`correction` 是采样中最大的局部顶点修正。样本无法证明两个时刻之间的行为。复杂图层循环、极限折叠、蒙皮覆盖和遮挡仍应看实帧。同批新增的共享边会连同相邻蒙皮一起复核。可量测的静态 SVG 导向路径会参与约束求解。
- [数值和输入成本](../roadmap-evidence/ai-rig.json) 包含原生播放器、真实编辑页和撤销重做对照。制作逻辑参考 [Spine IK](https://esotericsoftware.com/spine-ik-constraints) 中的双骨目标和 [Spine 权重](https://esotericsoftware.com/spine-weights) 的候选骨选择。命令使用 Studio 自有的骨链、权重、约束和关键帧。

## 拾星手臂换袖

接着上面的 `arm.json` 操作。美术把蓝袖改成朱红，布面和滚边各有独立图层，手爪改名。目标是保留铆钉和原来的一秒动作，让新增尖角在屈肘时也能看见。

```powershell
'{"reimport":{"from":"studio/examples/ai-arm.revised.svg"}}' | node studio/cli.mjs ai arm.json do - --report conflict.json --brief
node studio/cli.mjs ai arm.json do studio/examples/ai-arm.revise.json --brief
node studio/cli.mjs ai arm.json do studio/examples/ai-arm.revise.json --out arm-red.json --sheet compare.png --commands redo.json --audit '{"from":0,"to":1,"fps":120}' --report result.json --brief
```

第一行故意不填映射，会拒绝改稿。看 `reimport.issues` 里的问题、`newIds` 和新稿。列表每次显示八项，必要时把 `next` 作为下一次的 `reimport.cursor`。第二行验证[修订配方](ai-arm.revise.json)，第三行才写新文件。使用 PowerShell 7，输出文件名需可用。

- [新稿](ai-arm.revised.svg)中的 `shell,piping=sleeve` 合回同父组下连续的两层，按稿中画序保留各自 ID。`claw=hand` 恢复原手爪名。`skip:["hub"]` 保留旧铆钉。确认类型、父层、路径拓扑和自动编号后，才用 `accept` 点名接受变化。
- 先在配方副本里移去 `mesh` 一项，试算可看到 `reimport.coverage` 报出 `arm.sleeve`。它标记换稿后所有网格的局部轮廓越界和量不准的部件。静止姿势看不出屈肘时的裁切，必须复看中段。外接矩形不能判断凹口、笔触、滤镜和遮罩的实际覆盖。
- `mesh:{"id":"sleeve","extend":true}` 只在矩形外缘越界的一侧加三角形。上边从约 −15.23 扩至 −28.56，28 个点增至 35，36 个三角形增至 48。旧顶点、面、权重和动作键保留。整批换稿、补色、扩边可以一次撤销。

![相同五个时刻的未扩边和扩边结果](../roadmap-evidence/arm-reimport.png)

[验收与用量](../roadmap-evidence/ai-reimport.json)覆盖 121 个采样时刻、同一份命令重放、撤销、重做及重开。紧排配方 78 个 o200k_base 词元，原生操作数组所在请求 1,356 个。另计六次实际查询与试作，含首次拒绝，输入 267、返回 959。文件内容与视觉检查另计。另可参照 [Cubism 的换稿注意事项](https://docs.live2d.com/en/cubism-editor-manual/psd-re-import/)检查新增绘制范围。

### 静止图没动，屈肘时袖片却错位

绘图软件可能把组的位移写进各条路径。此时先核对新旧静止图和折返姿态。在拾星手臂上，将袖片组右移 32、子路径各左移 32 后，静止图相同。只扩边会使屈肘转折偏离铆钉。若要让旧网格继续控制原位置，在换稿请求加 `keepSpace`，填映射后的 SVG 组 ID。

```json
{"reimport":{"from":"新版.svg","keepSpace":["sleeve"]},"times":[0,0.25,0.5,0.75,1]}
```

回执 `aligned` 报实际补偿组数，`kept` 列出组名。编辑器的「更新分层 SVG」也有同名输入框。再查 `coverage`，仅对实际新增的越界图案扩边。确实要移动网格时用 `accept` 确认新坐标。父层归属改变仍须单独确认。

只对能静态换算的普通网格蒙皮组使用。CSS 变换、退化矩阵、组上裁剪或滤镜、蒙版、外部样式和被复用的绘片可能阻止补偿。可用 [双向缝袖换色测试](../test_ai_reimport.mjs) 和 [父组变换测试](../test_reimport_space.mjs) 复验。
