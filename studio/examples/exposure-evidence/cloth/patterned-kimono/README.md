# 三层衣料中的白色嵌片与黑色缝边

dear_theophilus 的《Geisha cartoon》有三个可分别检查的原始形状。青色底布在后，白色嵌片有黑色描边，最前的黑衣用复合路径的负形画出蝴蝶、纽扣和弯曲的细饰。原画中确实存在黑衣后面的完整白布。素材由作者依据公共领域插画描摹后发布，源文件保留原许可信息。[原作者页面](https://openclipart.org/detail/196104/geisha-cartoon) · [Openclipart 许可](https://openclipart.org/share)

在 `316db72` 登记原件摘要、裁缺位置、局部真值、相机、显露动作和评分门槛后，以 `293bd6a` 的求解器第一次评分。两个案例只改白嵌片的源几何，一个裁缺在嵌片内部，一个跨过原曲线。黑衣固定，白嵌片向右 18、向上 6 个原图单位，再回到原位。每个案例取 2 秒内 17 个姿态，显示窗口为 256 × 256。裁缺半径和完整作者路径仅由夹具生成及评分程序使用。提交给 Studio 的材料为带缺口的 SVG、局部接触多边形、确认过的前后件与动作。上述语义、动作和取景由 Codex 根据原 SVG 登记。[预登记](freeze.json) · [传入求解器的路径](damaged-paths.json)

| 处理条件 | 圆形开口的错位峰值 | 圆形开口最大二值洞 / 软 alpha 欠绘 | 曲线嵌边的错位峰值 | 曲线嵌边最大二值洞 / 软 alpha 欠绘 |
| --- | ---: | ---: | ---: | ---: |
| 首次原生轮廓求解 | 32.515% | 2,123 / 1,879 px | 11.196% | 655 / 667 px |
| 既有多方向填色延续 | 10.279% | 0 / 0 px | 4.520% | 1 / 106 px |
| 允许原生轮廓与同路径实线共同修正 | 0% | 0 / 0 px | 1.227% | 1 / 45 px |
| 另外确认嵌边的两侧原属同一条三次曲线 | 0% | 0 / 0 px | 0% | 0 / 0 px |

首测的原生轮廓因同一路径带有描边而拒判。新版本以浏览器笔画宽度、端帽、接角和斜接上限独立检查修复前后描边的覆盖变化，要求改动位于确认的静止遮挡下。沿既有源路径写入一次几何变更，填色、自带描边和后续源编辑共同使用这条路径。原生绘制的图层样式和顺序仍可编辑。对虚线、非缩放描边、路径标记与依赖材质服务器的描边保留局部确认提示。圆形开口的 1,216 个、曲线嵌边的 900 个采样格发生了描边覆盖变化。[圆形开口首次回放](first-run/button/button-motion.mp4) · [修正后的对照](shared-stroke/button/button-motion.mp4) · [嵌边首次回放](first-run/piping/piping-motion.mp4) · [修正后的对照](shared-stroke/piping/piping-motion.mp4)

验收门槛为显示误差超过 8/255 的面积至多 1%，最大八连通二值洞和软 alpha 欠绘区分别至多 4 像素。圆形开口通过。曲线嵌边超过显示面积和软欠绘门槛。三条登记截面的边缘位置与作者层相符，合成画面的抗锯齿仍能看出差异。两案的完整作者文件与 Studio 导入在全幅 453 × 1,218 和两个局部视窗的静止像素相同。布尔裁缺对全幅静止画面的最大影响为 1/255，补全相对缺损输入额外带来的静止像素变化为零。两件均在 Studio 面板确认，保存后在独立播放器重开、移除补全和撤销恢复。[两处来源与浏览器拒判](source-checks.json) · [圆形开口完整评分](shared-stroke/button/first-score.json) · [曲线嵌边完整评分](shared-stroke/piping/first-score.json)

### 额外确认两侧原属同一段

将一条平顺曲线画成三段时，SVG 描边的光栅结果可能有细微差别。作者可以在补全面板明确勾选“缺口两侧原属同一条三次贝塞尔曲线”。软件用相邻切线柄长度恢复三个参数区间，尝试只合并直接相邻的曲段，再用 de Casteljau 重新细分。所有控制点在后件坐标中均需落在登记采样间距的 1% 内。仍会检查轮廓和描边的遮挡、全幅静止成品，以及源节点是否已有按段索引的绑定。两侧曲线无法通过这些检查时，软件保留原稿供作者继续编辑。[贝塞尔细分与凸包性质](https://courses.grainger.illinois.edu/cs418/fa2025/text/bezier.html)

仅对曲线嵌边追加上述确认。控制点最大偏差为 0.000314 个后件单位，登记允许 0.001833。17 个姿态的登记区域均通过三个成品门槛。原画最高显露时与修复材质的孤立颜色有亚阈值差异，平均预乘通道差为 0.000286/255。全幅静止额外变化为零，源图、去除补全、撤销和播放器重开均已复核。若检查期间更改结构确认，界面要求重新检查。角色语义、圆孔归属及曲段假设均计入局部确认来源。[确认后的工程](confirmed-span/piping/piping.svgrig.json) · [同姿态回放](confirmed-span/piping/piping-motion.mp4) · [实测控制点、孤立材质与画面](confirmed-span/piping/first-score.json)

从仓库根目录运行。首测使用预登记求解器的提交和相同源数据，新的比较输出使用另一个目录。完整评分在任一位置超过门槛时返回非零，并保留所有位置的回放。现有记录没有真人修正用时。

```powershell
python -B -X utf8 studio/test_cloth_patterned.py ./衣料复测 --current
python -B -X utf8 studio/test_cloth_patterned.py ./衣料同段复测 --current --confirm-span piping
python -B -X utf8 studio/verify_cloth_source_stroke.py ./衣料原图检查.json
node --test studio/test_exposure_contour.mjs studio/test_exposure_bridge.mjs
```
