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

## 按当前材质归属观察

在“原图局部遮挡”选择“按当前材质归属测量”。先对当前原图运行视觉解析或确认可见部件。程序将同材质的可见源绘图临时一起移开，再读取其他材质在邻近边界出现的贡献。比如袖口底布和上面的花纹恰好完全重叠，单独拿掉花纹时仍看见底布；一起移开两层，就能检测后方皮肤。保留未知和其他材质的绘图可以检查两者间是否还有第三件。过滤器、特殊混合、复用源等限制记录在每次测量中。[双层袖口及反例](examples/material-order-evidence/README.md)

项目将此结果单独保存在 `structure.materialOrders`，包括静止源/材质归属指纹、每个来源的推断或确认依据、行区间、可见前件、附近同类后件与复核历史。选中后件定位的是原图附近看得到的绘图；只靠一次成组测量无法唯一指定被盖住的后方路径。原稿或归属改变后要重新测量，原有别处的几何测量仍可检查。静止相机的像素贡献只确定当前姿态。编辑器的确认和撤回沿用工程历史。[原生填色和描边](https://www.w3.org/TR/SVG2/painting.html) · [SVG 分组与透明度合成](https://www.w3.org/TR/compositing-1/)

```powershell
node studio/cli.mjs material-input studio/examples/material-order-evidence/layered-cuff/editable.svgrig.json
node studio/cli.mjs native-orders studio/examples/material-order-evidence/layered-cuff/editable.svgrig.json ./材质遮挡.json --materials
python -B -X utf8 studio/test_material_orders.py
```


### 相接边界的深度假设

“边界推断（深度与原绘序）”从已归属材质的相接处取样。原 SVG 绘制顺序在边界两侧的多数票，与原图及镜像的相对深度一致时，保留一个待复核方向。结果存入 `structure.borderDepth`，与实际移开绘层得到的贡献分别存储。需要本机已校验的 `depth.onnx` 权重。单目预测不能给出唯一的隐藏结构。每个取样点保留两种方向、半径、原图、模型及当前材质指纹。特殊背景混合或没有足够的两个材质时会给出原因。[五作者对照](examples/material-order-evidence/depth-development/summary.json)

```powershell
node studio/cli.mjs native-orders 工程.json 遮挡推断.json --border-depth --side 640
```

### 从复核方向制作局部动画

在“局部交叉绘序”中选择已经确认的依据、实际前后绘片、裁剪轮廓及参数范围，再预览并保存。来源写入 `rig.crossings[].evidence`。中间的同父绘片保留实际的运动与原始顺序；不相容的交叉区间、重叠的父级绘序等会报告原因。单独一个交换区间可以复用整幅画面的原生绘片和当前材质来合成。对于离线目标尺寸，可选“采样原稿曲线”或导入采样 JSON。当前固定尺寸采样适用于含一条静止原生路径的父局部裁剪资源，支持该路径的孔洞；原始路径仍可改节点。曲线编辑或父坐标、相机、设备像素比变化后，旧采样自动失效，矢量预览继续工作。[蓝发与黄衣领实测](examples/material-order-evidence/curved-collar/README.md)

```powershell
node studio/cli.mjs crossing-coverage 工程.json 曲线覆盖.json --rule turn-under-collar --width 528 --height 640
```

本地服务可执行 `crossing.measureCoverage`，传 `rule`、`width`、`height` 和当前 `expectRevision`。将结果作为 `{op:'crossing.coverage',id:规则ID,value:结果}` 提交；`value:null` 移除已有采样。离线导入、撤销和重做使用同一文档命令。播放观察的 `crossingCoverage` 对每个生效区间报告 `registered-pixels` 或 `vector`。
