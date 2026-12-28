# 透明组内的衣料遮挡

当外衣和底布同属半透明 SVG 组时，外衣可以在组内完全遮住底布。整个组最后再以较低透明度合成到背景。若直接读导出图上的 alpha，这种情形会与半透明的外衣本身混淆。现在原生轮廓补全在临时测量图中还原后件祖先组的组内覆盖，每个姿态记录它们相对材料路径的层级、源 ID（若有）、透明度及是否与前件共有。最终 SVG 和所有成品对照都保留原始组效果。[W3C SVG 组与透明度](https://www.w3.org/TR/SVG2/render.html#ObjectAndGroupOpacityProperties)

固定旧版 1020f85 在全部 13 个条件中都给出同一条拒判。新版的七个受控制造的织物条件，使用相同的材质、相机、动作、0–2 秒的 17 个姿态以及独立保留的完整 SVG。它们各自通过原有几何候选、局部及全图静止检查，实际合成和峰值孤立布料均逐像素等于完整参照。确认由面板或命令执行，保存重开、移除和撤销恢复原生矢量源。[此前运行](before/results.json) · [逐帧数值、接触点和拒判原因](after/results.json)

| 前后件的组合条件 | 缺损时的差异像素峰值（通道差 >8/255） | 修复后的峰值 | 接触点前件最终 alpha / 组内 alpha |
| --- | ---: | ---: | ---: |
| 后件组透明 | 2,247 | 0 | 255 / 255 |
| 共有透明组 | 2,245 | 0 | 148 / 255 |
| 共有透明组与后件透明组嵌套 | 2,235 | 0 | 148 / 255 |
| 整个 SVG 的根透明 | 2,250 | 0 | 176 / 255 |
| 共有透明组没有源 ID | 2,235 | 0 | 148 / 255 |
| 嵌套透明组加八个三角形的形变，有六片涉及接触区域 | 2,270 | 0 | 148 / 255 |
| 共有组的透明度随参数往返于 0.58 和 0.2494 | 2,141 | 0 | 148 / 255（起始） |

[嵌套组回放](after/nested-motion.mp4) · [形变网格回放](after/mesh-motion.mp4) · [嵌套组可编辑工程](after/nested.svgrig.json) · [含形变与图案的工程](after/mesh.svgrig.json)

另有两个原作者材料条件。Niabot 的衣袖沿用此前登记的局部、动作和原渐变，在后件组上人为增加 0.64 的透明度。修前峰值为 1,100 个超过 8 的显示像素，修后为 0。每帧中最多 19 个像素仍有 1/255 的差别，孤立衣料在最大显露时完全相同，参考的部分透明像素有 14,538 个。该额外组是试验设置。stilg4r《Chibi Neko》的深色发纹与白色亮纹原本就分别属于 0.62745 和 0.38824 的组，接触点分别测到 160/255 与 99/255。移走白色发纹会继续显露深色层，缺口在默认姿态已经改变 1,155 个像素，峰值差 7/255。程序将其保留为可见原画编辑问题，并拒绝以隐藏补全改变这块区域。这两个原作者均已用于相关回归。[衣袖回放](after/sleeve-control-motion.mp4) · [发纹起始画面](after/neko-highlight-rest.png) · [Niabot 原作及 CC BY-SA 3.0](https://commons.wikimedia.org/wiki/File:Girl_in_chibi_style.svg) · [stilg4r 原作及公共领域声明](https://openclipart.org/detail/172524/chibi-neko)

另外保留四个受控负例。前件自身透明时，测到组内 alpha 135/255，程序指出缺少完全遮住后件的证据。完全透明的后件、影响覆盖解释的滤镜以及采用乘色混合的前件分别给出独立原因。附着与真实材质身份仍来自这里明确登记的部件和动作。

~~~powershell
python -B -X utf8 studio/test_cloth_composite.py ./透明组基线 --baseline-revision 1020f85
python -B -X utf8 studio/test_cloth_composite.py ./透明组回归
$case = "studio/examples/exposure-evidence/cloth/group-opacity/after"
python -B -X utf8 studio/exposure.py "$case/nested-input.svgrig.json" "$case/contact.json" ./透明组导出/报告.json --apply-to ./透明组导出/原生布料.svgrig.json --confirm "依据原生布料两侧及组内完全遮挡确认局部延续"
~~~
