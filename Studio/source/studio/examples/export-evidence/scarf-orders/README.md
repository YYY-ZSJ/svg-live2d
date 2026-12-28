# 围巾的局部绘序和离线 PNG

Chibi Neko 的两组围巾带有嵌套变换。旧播放器对这两组套用全组蒙版，交换区外的描边也发生了重采样。相同代码和参数下，用旧提交重建的原生舞台最多有 7,958 个区外像素偏离原绘序超过 8/255。输出坐标中的同文档滤镜试验把这项降到 6 个，仍有一根线在运动中偏离 54/255。[保留的滤镜试验](filter-trial.json)

在相邻两件按矩形交换时，运行时从当前 SVG 产生两份自然绘序的矢量画面，按同一像素的选区覆盖率合成。源路径、样式及绑定继续保存在原工程中，舞台点击使用对应前后件的可编辑对象。启用交换的姿态 SVG 包含派生 SVG 资源，制作改稿使用源 SVG 或工程。多个独立交换区间以及带孔曲线有各自的验证路径。[可编辑工程及原画出处](../../creation-evidence/README.md) · [复杂衣领](../../material-order-evidence/curved-collar/README.md)

三栏依次是旧提交、独立参照和当前舞台。参照在源树中实际互换两组并重新渲染，逐像素使用原父坐标映射出的矩形覆盖率。画幅 576×640，原幅度，24 fps 采 49 个姿态，含 2 秒终点。当前舞台对独立参照和便携 PNG 序列对当前舞台的最大预乘通道差均为 2/255。两项中超过 2 的像素数均为零。视频保存 48 帧，终点另作首尾相等检验。[完整回放](comparison.mp4) · [相同倍率的局部](details.png) · [逐帧结果及原稿指纹](checks.json)

另验两幅完整角色的文件 CLI、本机编辑器、未提交草案、便携面板下载、保存后重开及播放器。Neko 在 0.375 秒的本机入口与独立舞台逐像素相同。Allorge 的同姿态便携 PNG 也与原生舞台逐像素相同。记录包含浏览器版本和渐变发束两种画幅的原始比较。本组两个角色均为开发回归素材。[分入口实测](entries.json)

从仓库根目录执行。对照使用 Git 中的旧版本以及本机 Chrome、FFmpeg。

```powershell
python -B -X utf8 studio/test_crossing_paint.py ./scarf-replay
python -B -X utf8 studio/test_crossing_order.py ./scarf-picking
python -B -X utf8 studio/test_mixed_crossing.py ./scarf-mixed
python -B -X utf8 studio/test_export_display.py ./export-entries
```
