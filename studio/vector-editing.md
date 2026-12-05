# SVG 对象编辑

在 Studio 的「SVG 对象与资源」里查找稳定 ID 或元素类型。可直接修改路径、形状、描边填色、渐变色标和局部变换。图层列表和画布上的路径控制点继续使用同一文档事务。「外观与属性」同时提供计算后的呈现值和源属性值。编辑单个对象的呈现值时，Studio 在该对象上写入能参与 CSS 层叠的声明，继承此值的子节点按 SVG 规则更新。修改共享规则请用「内嵌样式表」。

以下每行是可交给 `studio.dispatch` 或 CLI `apply` 的单项 JSON。多项可放进 `{"op":"batch","commands":[...]}`，一次撤销会恢复整批修改。

```jsonl
{"op":"style","id":"sleeve","name":"fill","value":"#345678"}
{"op":"point","id":"outline","segment":2,"role":"c1","x":28,"y":14}
{"op":"arc","id":"outline","segment":3,"rx":18,"ry":12,"rotation":15,"large":0,"sweep":1}
{"op":"create","parent":"layer","id":"highlight","tag":"ellipse","attrs":{"cx":"18","cy":"20","rx":"5","ry":"2","fill":"white"}}
{"op":"attr","id":"highlight","name":"rx","value":"7"}
{"op":"transform","id":"highlight","value":"rotate(-15 18 20)"}
{"op":"group","id":"cloth","members":["sleeve","highlight"]}
{"op":"duplicate","id":"cloth","newId":"cloth-alt"}
{"op":"reorder","id":"cloth-alt","before":"cloth"}
{"op":"reparent","id":"cloth-alt","parent":"alternate"}
{"op":"ungroup","id":"cloth"}
{"op":"delete","id":"cloth-alt"}
{"op":"gradient-stop","id":"paint","action":"set","index":0,"offset":0.1,"color":"#665577","opacity":0.8}
{"op":"style","id":"outline","name":"clip-path","value":"url(#window)"}
{"op":"style","id":"outline","name":"mask","value":"url(#faded)"}
{"op":"stylesheet","sheetIndex":0,"value":".cloth { fill: #663344; }"}
```

- 路径支持绝对、相对的 M、L、H、V、C、S、Q、T、A、Z，包括紧排的数字与椭圆弧标志。旧版本的绝对坐标点序号保留，新增点也支持段号与角色定位。显式拖动平滑段的反射手柄会把所选段展开为 C 或 Q。可用 `attr` 的 `d` 修改拓扑，源字符串原样随撤销恢复。
- 复制组会为其子树内已有的稳定 ID 生成新 ID，重定向本地资源、href、常用 ARIA 引用、CSS 的普通 ID 选择器。CSS 转义 ID、跨文件外部资源、自定义动画脚本未验证。以外部共享 CSS 规则或共享资源定义出来的外观，复制后仍可能共享这些资源。
- 跨父节点移动会换算 SVG 属性变换。使用 `keepLocal:true` 可以保留源局部变换。涉及新的样式继承、CSS 变换、不同的视口、父层蒙版或组透明度时，目标父层的外观规则会影响呈现。解除含独立外观或裁剪的组需要先处理组级效果。分组要求成员在同一个父节点下且绘制顺序连续。
- 已有工程里的无 ID 色标用渐变 ID 和色标序号编辑。无 ID 样式表按文档顺序从零计数。原生 SVG 路径、渐变、蒙版和绘制层次持续保存在工程源树中。

在仓库根运行 `node --test studio/test_vector.mjs`。在 studio 目录运行 `python -m unittest test_vector_render`。后者由 Chrome 检查源 SVG 中直接填充、内联填充、CSS 类、优先声明和继承的实际像素，并检查副本的渐变、裁剪、蒙版、跨父层位置、离线播放器保存重开，以及专门界面的矩形编辑。
