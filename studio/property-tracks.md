# 骨、附件与绘序属性帧

编辑器的「骨、附件与绘序属性帧」可以在主时间轴或已建片段中直接给骨骼局部通道、插槽选择和局部绘序记帧。在 SVG 树中选中分组，可用面板读出直接子对象，挑选参与前后交换的对象，建立局部绘序规则。静态骨架、附件与穿戴设置仍由建模面板编辑。

每条属性轨存于所选时间轴的 `propertyTracks`。稳定 ID 是命令的编辑对象，同一时间轴内的 `kind, target, channel` 组合唯一。骨通道支持 `x, y, angle, scale, scaleX, scaleY, shear`。其中位置为父骨坐标单位，角度为度，`scale` 为相对原始比例。单轴缩放以有符号局部值记帧，剪切为局部 X 方向剪切角。数值使用线性、保持、平滑或三次贝塞尔插值。各通道在首键开始生效，末键之后保持。原有参数驱动与这些局部键合成后执行 FK、约束和蒙皮，子骨继承一次。双骨 IK 首骨的缩放使用等比通道；跨零缩放与奇异剪切会在写入时报告。

主轴先求值，再按播放层顺序应用片段。数值覆盖按有效层权重混合，相加位置和旋转使用相对设置姿态的差值，缩放使用比例，剪切使用切线系数差值。附件和绘序使用保持键；淡入淡出的有效权重达到 0.5 时切换。附件接受选项名称或 `null` 隐藏，随后应用已穿戴的套装替换。绘序接受该规则全部目标的排列或 `null` 复原，未参与该规则的兄弟节点保持原位。其它时间轴设置和编辑器的显式静止姿态由原模型处理。

```json
{"op":"property-set","id":"turn","value":{"kind":"bone","target":"pivot","channel":"angle","keys":[[0,0],[1,65],[2,0]]}}
```

```json
{"op":"property-key","id":"jewel","time":1,"value":null}
```

修改一个键用 `property-key`，删除键指定 `remove:true`，删除整条轨道用 `property-remove`。片段命令加 `clip` 字段。撤销、重做、预览和存档沿用同一文档事务。查询接口分别为 `studio.propertiesAt(t)`、`GET /api/properties?time=1` 和以下 CLI，返回当时接管的骨局部值、槽选项与绘序。完整世界骨矩阵、套装处理后的实际插槽和绘制状态可从 `studio.seek(t).modeling` 观察。

```powershell
node studio/cli.mjs properties studio/examples/property-evidence/brooch.svgrig.json 1
node studio/cli.mjs serve studio/examples/property-evidence/brooch.svgrig.json 4173
node --test studio/test_property_tracks.mjs
python -B -X utf8 studio/test_property_browser.py ./属性帧验收
```

Chrome 实际录入了骨、附件与绘序三类主轴键和倒播片段键。固定 200×140 输出下，10 次采样的保存重开播放器与编辑器导出像素差为零，首尾与加轨前零位一致。1 秒的局部角度为 66.25°，包含参数驱动平移与混合层的子骨世界端点为 (30.87416, 43.71341)。附件的可见颜色和交叠区颜色均从像素读取，另对照了 CLI 和实时 HTTP 查询。[可编辑工程](examples/property-evidence/brooch.svgrig.json) · [采样](examples/property-evidence/poses.png) · [数值记录](examples/property-evidence/checks.json)

鼠耳口型工程的已标注口部附件也可直接覆写。0 秒与原画一致，0.48 秒由原音量轨驱动的开口切换至闭口附件，固定视窗有 1,033 个像素的通道差超过 8/255。该检查覆盖既有口腔插槽和几何形变的组合。Spine 4.2 导出会逐项列出当前尚未转换的原生直接属性轨。[口部对照](examples/property-evidence/mouse-mouth.png) · [复现命令](examples/property-evidence/mouse-commands.json)
