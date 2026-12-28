# 蓝发与黄衣领的曲线遮挡

在原作中，蓝发束压在黄色衣领前。实时编辑器在未确认材质的原图上测到这一方向；制作人核对了这处材质和两个源绘片，并指定一个可编辑的父局部曲线及其生效范围。这个动作演示的是创作者改变绘序。单张静止原图只能提供原姿依据。[原作、作者与许可](https://commons.wikimedia.org/wiki/File:Girl_in_chibi_style.svg)

打开工程后播放两秒循环，或将 `collar` 从 0 调到 1。前后两件是同一父组里相隔 172 个绘图元素的原生路径。裁剪资源 `collar-window` 中的曲线 `collar-edge` 可以继续改节点。实际编辑器完成了深度测量、局部复核、草案预览、正式绑定、撤销重做、固定尺寸采样、保存和重开。[可编辑工程](editable.svgrig.json) · [两秒同条件回放](comparison.mp4)

回放从左到右为旧版、独立原图参照、当前版本。三个画面使用同一原稿、相机、运动与 528 × 640 输出，24 fps。独立参照直接交换原 SVG 中的两条路径，在原曲线的覆盖像素内合成。除两秒 49 个姿态，还从前向后、向前和返回起点检查三次跳转。局部图的两行分别为衣领与其外的眼睛。[放大局部](details.png) · [逐帧测量](checks.json)

| 渲染条件 | 峰值预乘通道差（满量程 255） | 单帧差大于 8 的像素峰值 |
| --- | ---: | ---: |
| 旧局部组内遮罩 | 68 | 7,756 |
| 全画幅原生矢量合成，无固定尺寸采样 | 10 | 2 |
| 全画幅合成，使用固定尺寸曲线采样 | 2 | 0 |
| 单独打开当前导出的峰值 SVG，使用固定尺寸采样 | 2 | 0 |

旧版有 7,605 个超差像素在曲线外。新的绘序直接复用当前已变形的几何与材质；在输出画布中完成合成，静止帧与原图逐像素一致。固定尺寸采样由浏览器独立渲染原稿裁剪路径并存成覆盖行，未采集角色颜色。改动源稿、父级姿态或相机后回到矢量绘制；改变设备像素比也会停用旧采样。矢量模式的两个超差边缘像素仍计入记录。[同源码归档的对照](comparison.json) · [修复前逐帧记录](before.json)

另用三层真实半透明 SVG 材质、移动的中间层、CSS 渐变和有孔曲线测 49 个姿态。姿态峰值改变 4,105 个像素，曲线外和孔内合计有 1,514 个绘序不同的原画像素受到保护。原图节点编辑和父级移动均使旧采样失效。专项动作的峰值差为 2/255。[半透明夹具结果](translucent.json)

```powershell
node studio/cli.mjs pack studio/examples/material-order-evidence/curved-collar/editable.svgrig.json 衣领播放器.html player
python -B -X utf8 studio/test_reviewed_order.py ./衣领复现
python -B -X utf8 studio/replay_reviewed_order.py ./衣领复现
python -B -X utf8 studio/test_crossing_span.py ./三层半透明.json
```

复核第一条曲线的全流程需要本机已有的动漫解析与深度权重。已保存工程、回放与独立 SVG 输出可离线使用。复现旧版对照需要包含 Git 提交 `e654457` 的源码检出和 FFmpeg。原画作者 Niabot，本例的图像、局部修改、派生工程和回放沿用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。
