# 可编辑材质颜色键

「材质颜色关键帧」面板可以为一个具有稳定 ID 的 SVG 绘图对象录入 RGB 乘色、加色和 alpha 乘数。选择参数、主时间轴或片段，填写对象、键位置和值，点击「写入颜色键」。同一位置会更新已有键。删键、移除轨道、撤销、重做、草案和保存重开都走工程事务。中性键是 RGB 乘数 `[1,1,1]`、加色 `[0,0,0]` 和 alpha `1`。

命令行从 `node studio/cli.mjs ai help --find 颜色` 取可试算的单次闪光。用 `ai 工程 find '{"kind":"materials","q":"dye","at":1}'` 按目标或轨名查，`clip` 可限定一个片段。每行的 `at` 按各自的参数值或本地秒解释。`around` 回附近三键的原始系数与下一段曲线，`defaultCurve` 仅用于未写曲线的段。`coefficients` 是该轨独立插值的乘色 RGB、加色 RGB 和 alpha，最终合成另看实际帧。用 `ai help material-key` 只返修命中的原键，时刻直接复用 `around` 中的值。任意近似时刻可能另插新键。

| 来源 | 工程中的位置 | 行为 |
| --- | --- | --- |
| 参数 | `rig.materials[]` | 使用已求值的参数，包括参数映射与表情。手动姿态、编辑预览、播放均可执行。 |
| 主时间轴 | `animation.materials[]` | 时间为秒。播放和跳时直接求值。 |
| 片段 | `animation.clips[].materials[]` | 使用片段局部秒数，遵循现有混合层的正反速度、偏移、循环、有效区间、权重及淡入淡出。 |

各来源使用相同的 `keys` 结构。颜色键按位置严格递增，超出键的首尾位置时保持端值。每个键可以设置到下一键的线性、保持、反向保持、平滑或三次贝塞尔时间曲线。时间柄限定在段内，纵向柄支持过冲。插值始终使用所在段的两个色键。越界时逐项限幅，乘色 0–4，加色 −1–1，透明度 0–1。以下事务给已有的 `hair_front` 建立转头参数乘色，再在主轴加入随时间变化的舌面材质。

```json
{"op":"batch","commands":[
  {"op":"material-set","owner":"parameter","id":"fringe","value":{"target":"hair_front","parameter":"yaw","keys":[{"at":0},{"at":16,"multiply":[1.06,0.82,0.76],"add":[0.05,0.015,0]}]}},
  {"op":"material-set","owner":"master","id":"tongue","value":{"target":"tongue","keys":[{"at":0},{"at":1.75,"multiply":[1.1,0.72,0.9],"alpha":0.91},{"at":3}]}}
]}
```

`material-key` 可以在已有轨道上写入、覆盖或删除一个位置。传入 `value:null` 删除该键，剩一个键时用 `material-remove` 移除整条轨道。向片段写键时另传 `owner:"clip"` 和 `clip`。观察时通过 `studio.seek(t).materials` 或 `studio.preview(pose).materials` 查询最终系数。

```text
Cout = clamp(Cin × multiply + add, 0, 1)
Aout = Ain × alpha
```

RGB 使用线性光 sRGB。源图的填色、描边、渐变、原有滤镜以及形状内部的叠画先按 SVG 的实际级联和绘制规则成像。生成的 SVG `feComponentTransfer` 对非预乘 RGB 运算，alpha 使用独立乘数，零 alpha 保持透明。各键插值的是线性 RGB 的系数。同一目标内各参数记录按数组顺序合成，被多个动画层控制时，覆盖模式插值两组系数，叠加模式按权重将片段效果叠加在当前结果上，最后将时间效果叠到参数效果之上。不同嵌套对象仍按 SVG 本身的绘制顺序合成。[W3C Filter Effects 的 feComponentTransfer 定义](https://www.w3.org/TR/SVG11/filters#feComponentTransferElement)

样例检查了父组继承的填色、带 `!important` 的 CSS、源码已有滤镜、局部渐变、描边、原有半透明度、遮罩孔以及引用同一素材的 `use` 实例。运行时用各实例自己的原样式作输入，源路径和样式表保存在工程内。原生参数绘序、材质关键帧、非线性网格和有声鼠耳动画可以组合。[可编辑检查工程](examples/material-evidence/material.svgrig.json) · [局部 RGBA 对照](examples/material-evidence/rgba.png) · [独立 SVG 姿态](examples/material-evidence/pose.svg) · [鼠耳头发和唇面实际回放](examples/material-evidence/mouse-material.png) · [数值记录](examples/material-evidence/rgba.json)

```powershell
node --test studio/test_material.mjs
python -X utf8 studio/test_material_browser.py studio/examples/material-evidence
Copy-Item studio/examples/performance-evidence/mouse-speech.svgrig.json ./mouse-color.svgrig.json
node studio/cli.mjs apply ./mouse-color.svgrig.json studio/examples/material-evidence/mouse-material-commands.json
node studio/cli.mjs pack ./mouse-color.svgrig.json ./颜色动画.html editor
```

当前接口作用于整个指定的绘图对象，若只想修改衣片某条内描边，可以选中那条路径。原渐变色标仍可在 SVG 编辑工具中单独修改。颜色曲线支持单参数来源，多条效果可串联。片段间混合支持共享同一目标。Spine JSON 输出会列出缺失的原生材质轨道。

这次 Chrome 实验的五个回放位置中，静态 PNG 与同一时刻实际绘图的可见预乘 RGBA 逐像素一致。四三角片布面在弯曲、回跳时取样，独立线性 RGB 参考与实际像素的通道误差 95 百分位峰值为 1.81/255。鼠耳发色案例在中性位的变化像素为零，正反转头极限的局部裁图分别有 24,738 和 25,490 个像素的最大通道差超过 8/255。这些数值对应上方工程、画幅和记录的时刻。

倾斜或缩放中的材质在视口像素坐标合成。成对的互逆变换维持原艺术对象和蒙皮的局部坐标，避免头部转动时出现二次滤采样的软边。全周期 60 帧的实时绘图与 PNG 均逐像素一致。[完整运动记录](examples/full-cycle-evidence/cycle.json)

## 插槽双色和序列帧

在「建模类别」选择「附件插槽」，建立选项并保存。在「排列序列帧」中用选项名排列顺序，允许重复帧。指定每秒帧数、起始索引、循环、往返或一次播放，可勾选反向。「使用此序列」会填入序列字段，保存附件插槽后生效。序列使用角色主时钟。插槽附件键在同一时刻优先，换装替换最后执行。

「插槽双色与透明度」随插槽生效，换刀和切换帧都不需要重写颜色。用亮部和暗部指定白色与黑色的目标值。各 RGB 通道按原图的 sRGB 值做线性插值，透明度再乘以目标 Alpha。暗部设为黑色可在亮部变色时保留纯黑线条。随后应用绘图对象上已有的线性 RGB 材质。SVG 使用非预乘通道转换。WebGL 2 对预乘纹理使用等价公式 `rgb × (light − dark) + alpha × dark`，不把透明边缘的色值扩散到背景。

「写入默认色」保存基础值。「写入插槽颜色键」可以在主轴或片段上分别录入亮部、暗部、透明度或三者。已有同一时刻的键会替换并保留该键的曲线。单个分量在「骨、附件与绘序属性帧」中按 `tint` 类型编辑。通道为 `lightR/G/B`、`darkR/G/B` 及 `alpha`，均为 0 到 1。双色应用于整个当前附件，点选材质颜色轨可继续调整子部件。实例见「金羽巡卫 · 换刃与刀光」。

## 部件离屏合成

在「参数形状、骨骼与附件」选择「部件合成与混合」，用「采用当前部件」指定完整 SVG 分组或单个对象。选择颜色、Alpha 和整体不透明度，按需绑定 0 至 1 的强度参数。预览可直接试放，保存后写入 `rig.composites`，可撤销、重新编辑或移除。每个目标只设置一条合成规则。裁剪保留内部各层原有的透明度，整组只应用一次外部强度。

```json
{"op":"composite.set","value":{"id":"fringe","target":"bangs","alpha":0.84,"parameter":"layer","mode":"multiply","alphaMode":"atop"}}
```

普通叠放沿用原稿绘制顺序。高级 Alpha 及算术混合在直接父组中与已经绘制的内容合成。先放底图，再放要混合的发束。需要限制底图时，将相关图层归到同一个父组。绘序键可以更改叠放方向。仅有当前一层时，保持底图和擦除均产生全透明结果。

| Alpha 模式 | 规则 | 常见用途 |
| --- | --- | --- |
| over | 前景覆盖底图 | 常规部件 |
| atop | 保留底图的覆盖率 | 为已有轮廓叠加高光 |
| out | 底图乘以 1 减去前景覆盖率 | 擦除打孔 |
| conjoint | 取两层较大的覆盖率 | 避免相邻半透明区叠加变厚 |
| disjoint | 两层覆盖率相加后限制到 1 | 减少分件边缘缝隙 |

颜色可选正常、正片叠底、滤色、叠加、变暗、变亮、颜色加深、颜色减淡、柔光、强光、相加、相加发光、线性加深、线性光、色相、颜色、差值、排除、饱和度、明度。相加先限制重叠区的颜色，相加发光在合成后限制预乘结果。擦除只用前景的透明度。

导入 SVG 时，WebGL 2 批绘也读取绘图元素的 `mix-blend-mode`。计算时遵循 [W3C 混合与隔离规则](https://www.w3.org/TR/compositing-1/) 和 [SVG 绘制顺序](https://www.w3.org/TR/SVG/render.html)。原稿可用行内声明或样式表，可在父组设 `isolation:isolate` 限制底图。已有 Studio 合成规则的对象先在隔离层内完成自身绘制，再与同级部件叠放。原稿的 `plus-lighter` 对预乘颜色和覆盖率分别求和并截断到 1，与面板的「相加」含义不同。定义区内带混合的资源、跨层滤镜和动态引用仍可能需要 SVG。

「琥珀 · 发束合成与星形镂空」包含独立运动的两层发束、随骨移动的逆遮罩和整组淡化。编辑器和独立 SVG 使用原生混合或 SVG 滤镜。GPU 批绘按角色分配临时绘制层并复用颜色缓冲，动态多边形使用四个子像素采样。低分辨率下两条路径在抗锯齿、颜色取整和极薄线条处有差异。应用于任意原生 SVG 滤镜嵌套、图案、跨层 use 或独立动态分组的绘制，请先在目标后端试放。
