# 在角色上编辑原生裁剪边界

暂停 Studio，打开“显示控制点”，选择“定位裁剪边界”，再点画面中露出的着色区域。也可以按住 Alt 点击。候选按鼠标到当前姿态下路径边缘的屏幕距离排列。拖动端点或切线柄并松开，生成一条普通源路径编辑记录。多个着色对象引用同一条路径时，所有引用处都会显示这次源图修改。

| 原稿与局部 | 普通点选 | 裁剪源 | 真实鼠标拖到目标后的屏幕误差 | 每个登记姿态中变化超过 2/255 的像素 |
| --- | --- | --- | ---: | --- |
| 《Girl in Kimono》活动末珠，1.5 秒 | 黑色填色 `native-path-25` | `tassel-backing`，由 `use` 引入 | 0.000006 CSS px | 20、20、21、20 |
| j4p4n《Full Standing Kid》头部着色组 | `path4644` | 变换组 `g4650` 使用的 `path4618` | 0.000036 CSS px | 1,922、1,922、1,922、1,922 |
| 一个归一化裁剪被两件不同尺寸图形共用 | `second` | 带缩放的 `source`，置于旋转父组 | 0.000008 CSS px | 370、370、370、370 |

第二幅原稿在此交互改动前独立登记，两幅角色此前均参与过本项目其他研究。每个案例实际选择、拖动、撤销、重做、保存并关闭，重开的编辑器和独立播放器在四个登记姿态逐像素一致。归一化对照还对两个大小不同的着色对象分别沿四条边向内、外采样，与 Chromium 的原生点击对象和屏幕 RGB 核对。裁剪根自身的平移作用在接收对象的用户坐标中，子路径的平移受对象包围盒缩放；实验中主舞台曾把根平移也放大，独立像素检查发现了该偏差。[预登记与源文件摘要](protocol.json) · [逐案结果和边缘采样](results.json) · [和服修改后](tassel-backing-edited.png) · [男孩修改后](path4618-edited.png) · [W3C 裁剪坐标](https://www.w3.org/TR/css-masking-1/#ClippingPathElement)

Codex 与界面使用相同选区。双窗口测试检查切换引用对象、清除裁剪选区和实时读回，单独切换实例只更新工作区选区版本。裁剪支持原生 `clipPath` 中的直接路径，以及直接引用一个可编辑路径的 `use`。舞台按实际生效的 CSS 裁剪解析。退化包围盒、三维矩阵和非零 CSS 变换原点会提示回到原稿画布。

```js
const contours = studio.clipContours('native-path-25')
const {source, owner, member} = contours.find(c => c.source === 'tassel-backing')
await studio.dispatch({op:'selection.set', ids:[source], point:0, clipInstance:{owner, member}})
```

从仓库根目录复现。

```powershell
python -B -X utf8 studio/test_clip_instance_edit.py --evidence studio/examples/posed-edit-evidence/clip-instances
python -B -X utf8 studio/test_nested_posed_handles.py -v
python -B -X utf8 studio/test_stage_mesh_picking.py -v
node --test studio/test_vector_selection.mjs
```
