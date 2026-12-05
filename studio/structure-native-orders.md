# 原生 SVG 的局部覆盖证据

在「结构分析与局部确认 → 原图局部遮挡」可测量本地服务打开的 SVG。青色区域显示选中方向的实际支持像素。可分别选中前件、后件，填写依据，确认、拒绝或撤回复核。离线 HTML 可导入事先测好的 JSON。

```powershell
python -B -X utf8 studio/import_svg.py studio/examples/native-order-contacts.svg drawing.svgrig.json
node studio/cli.mjs native-orders drawing.svgrig.json local-paint.json --side 488
node studio/cli.mjs serve drawing.svgrig.json 4173
```

在实时编辑器的浏览器控制台，下面的操作生成测量、采用候选，并保存一条局部决策。文档命令也可用 `cli.mjs apply 工程 命令.json` 执行，支持预览、撤销与重做。测量是只读服务，请求须带当前修订号。

```js
const response=await fetch('/api/command',{
  method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({op:'structure.nativeMeasure',expectRevision:studio.snapshot().revision})
});
if(!response.ok)throw Error((await response.json()).error);
const cache=await response.json();
await studio.dispatch({op:'structure.nativeImport',value:cache});
const contact=cache.candidates.find(c=>c.front==='sleeve'&&c.behind==='cloth');
await studio.dispatch({op:'structure.nativeReview',id:contact.id,status:'confirmed',note:'复核过静止原画中的同色袖口'});
```

### 依据与边界

测量复用离线 SVG 资源、画幅和 Chrome。先在保持透明度的着色图中定位可见叶对象的接触边，再在独立渲染副本中临时隐去可能的前件。三个颜色通道可以同时测三个后件；取消前件后有强信号增量的边界内侧像素才产生定向候选。按八连通分开区域，以无损扫描行、静止用户坐标、前后源 ID 和依据指纹保存。此方法利用原生复合和 alpha。SVG 的定义、实例、组透明度与实际绘图树会影响结果。[W3C SVG 2 绘制模型](https://www.w3.org/TR/SVG2/render.html) [W3C 合成模型](https://www.w3.org/TR/compositing-1/)

原画证据保存在 `structure.nativeOrders`，视觉模型的语义交会保存在 `structure.occlusion`，实际姿态的移动遮挡规则在 `rig.occlusion`。复核的含义限于当时的原始画面。改源路径、资源或画幅须重测。手工复核状态只由正式的 `nativeReview` 指令创建；同一依据上重测，完全相同的支持区域可复用决定。

默认测量长边 512，每幅最多 40 个前件、每前件最多 18 个邻件，优先接触边支持较长者。结果中分别给出尝试过的方向、预算遗漏、弱混合与源画面不可见的对象。完全遮住的区域缺少可见邻接线索；滤镜、特殊混合或 marker 导致整幅保守拒判。正在被其他 `use` 引用的绘图，在独立移除会同时改变实例时也拒判。普通位图可作为一个绘图参与，没有源分层就无法据此拆出衣肤或推断隐藏几何。原画更新后仍需结合当前动作检查实际显露。

### 实测

```powershell
python -B -X utf8 studio/test_structure_native_orders.py --proof studio/structure-evidence/native-orders
```

开发夹具的 12 个方向产生 6 个局部区域，含同色重叠、两个分开的裁剪窗口、交错的前后绘图。贴边而不相叠的两种方向均为零增量；透明袖布的增量为 166/255，保留为弱证据。完全遮住的小形状登记为未观察。实际编辑器验证了前后对象选择、复核、拒绝、撤销重做、重开与依据失效。袖口转动 −18° 至 +18°，17 个姿态经复核前后的播放器逐像素相同，极限与静止相差 2,037 个像素。[夹具结果](structure-evidence/native-orders/fixture-check.json) [编辑器截图](structure-evidence/native-orders/editor.png)

新作者与区域的事前登记、固定判据和原始素材另列。[独立登记](examples/holdout/native-order-2/README.md)
