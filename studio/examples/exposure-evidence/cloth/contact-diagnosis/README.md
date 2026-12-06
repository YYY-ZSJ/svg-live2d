# 花袖补全为什么被拒绝

Sobek 左侧花袖的同源三次曲线候选在采样窗顶边改变了一点**原路径的描边**。首个冲突是第 70 列、第 0 行，源路径 `path3336` 的局部坐标为 (179.3278, 416.5511)。默认姿态中，前件在这里的覆盖为 255/255。因为新增描边已碰到测量窗口边缘，现有采样不能证明变化止于哪个位置。此前笼统的“覆盖或显露证据不足”现在可以在画布上核对。[判定和实测](result.json)

![在完整角色上定位衣料采样点](sobek-contact-on-stage.png)

在 Studio 的「局部显露与补全」中运行「检查实际显露」，选取未通过的候选，然后点击「在当前姿态定位」。红圈标出同一材料点。拖动时间轴后可在新姿态再次定位。面板区分已有填色被移除、超出圈选、默认覆盖不足、描边碰到窗边和运动证据不足等情况。接触条件或工程发生变化后，须重新检查。

程序入口沿用 `await studio.exposure(rule)`。拒绝时的 `rejectedContours[]` 包括候选方法、表示、`code`、`field` 和 `sample`。采样格从左上角 (0,0) 起算。`sample.back` 与 `sample.material` 分别是后件组和源填色路径的局部坐标。运动支持比例不足时另有 `counts`，给出新增点数、运动支持点数和始终被其他前件盖住的点数。这些字段也可通过「保存报告」导出。

- 在既有开发角色的曲线镶边上，面板与命令对 17 个姿态的判断相同，仍接受同一个源路径，几何字节和运动支持计数与封存记录一致。
- Sobek 花袖仍被拒绝。静止与峰值两个姿态的标记中心相对原稿材料点的误差均低于 0.000003 CSS px。这个案例的后件静止，前件随动作滑动。带标记及隐藏标记时同条件导出的两帧均为零差。
- 两项查询的工程版本与源 SVG 均不变。重新打开同一工程后要重新查询。另用非单位变换核对两个坐标空间、窗边、部分覆盖、圈选边界和运动支持计数。

原独立首测及追加确认的成品超差继续保留。此次没有改变候选几何、动作范围、采样窗口或通过阈值。[原花袖实验](../sobek-flower/README.md) · [事前检验条件](protocol.md)

## 关掉 Studio 后继续检查

打开[带有待复查条件的花袖工程](sobek-pending-contact.svgrig.json)，展开「局部显露与补全」，载入 `cloth-contact`，再点「检查实际显露」。该工程保留完整原始 SVG 的其余部件和已登记的局部裁缺，工程里没有应用补片。保存、关闭、重新打开后，17 个姿态重现了同一处描边拒判。独立播放器的 17 帧逐像素对照均为零差。移除检查条件可撤销。删除其引用的 `path3336` 后，载入原条件会显示缺少的对象 ID，并允许重新指定。[重开数据与报告](saved-study.json)

这组操作还复现了窄窗口中右栏挡住「重做」的问题。800 px 宽时，舞台中心栏的可用宽度为 442 px，原工具栏溢出到 551.39 px，鼠标中心命中了右侧圈选文本框。修正后在 640、800、1024、1440 px 四种宽度下实际点击撤销与重做均通过。[窗口宽度与命中对象](stage-widths.json)

在仓库根目录运行以下命令可重现检查。

```powershell
node --test studio/test_exposure_contour.mjs
python studio/verify_cloth_contact_points.py studio/examples/exposure-evidence/cloth/contact-diagnosis
python studio/verify_cloth_studies.py studio/examples/exposure-evidence/cloth/contact-diagnosis
python studio/test_stage_history_width.py studio/examples/exposure-evidence/cloth/contact-diagnosis/stage-widths.json
```
