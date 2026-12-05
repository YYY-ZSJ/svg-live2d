# 可编辑材质颜色键

「材质颜色关键帧」面板可以为一个具有稳定 ID 的 SVG 绘图对象录入 RGB 乘色、加色和 alpha 乘数。选择参数、主时间轴或片段，填写对象、键位置和值，点击「写入颜色键」。同一位置会更新已有键。删键、移除轨道、撤销、重做、草案和保存重开都走工程事务。中性键是 RGB 乘数 `[1,1,1]`、加色 `[0,0,0]` 和 alpha `1`。

| 来源 | 工程中的位置 | 行为 |
| --- | --- | --- |
| 参数 | `rig.materials[]` | 使用已求值的参数，包括参数映射与表情。手动姿态、编辑预览、播放均可执行。 |
| 主时间轴 | `animation.materials[]` | 时间为秒。播放和跳时直接求值。 |
| 片段 | `animation.clips[].materials[]` | 使用片段局部秒数，遵循现有混合层的正反速度、偏移、循环、有效区间、权重及淡入淡出。 |

各来源使用相同的 `keys` 结构。颜色键按位置严格递增，超出键的首尾位置时保持端值。每个键可以设置到下一键的线性、保持、平滑或三次贝塞尔时间曲线。以下事务给已有的 `hair_front` 建立转头参数乘色，再在主轴加入随时间变化的舌面材质。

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
