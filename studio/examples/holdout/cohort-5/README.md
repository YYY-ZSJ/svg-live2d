# 五位独立作者的可见结构与单件动作试验

评估对象为首次运行本项目识别器的五位作者、五个不同角色。核对项目已有原图、作者和开发记录后纳入整幅作品。既有开发角色、同作者换色和同角色裁切不计入本组。原画按下载字节保存。Codex 在仅显示原始 SVG 的 RGB 图、坐标网格和原生绘图选取条件下固定了 306 个有判读依据的材质点、指定接触处的前后关系、动作、局部区域、旋转轴和两至四个确认点。每位作者各占总结果的五分之一。判读并非独立画师共识，实际人工作业时间留空。

|作者及原图|依据与随附图像许可|
|---|---|
|seyer8，Anime Girl|作者将自己的旧线稿矢量化。只在黑色可见发线、五官、外部背景取样，头发白色未画内部不作为材质真值。[作品页](https://openclipart.org/detail/201451/anime-girl) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)|
|bogdan，Girl with a tablet|采用作者原始文件，保留平板、手指与外衣遮挡。[作品页](https://openclipart.org/detail/250032/girl-with-a-tablet) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)|
|stilg4r，Chibi Neko|采用作者上传的猫耳造型，保留围巾条纹与作者布局。[作品页](https://openclipart.org/detail/172524/chibi-neko) · [Commons 的许可记录](https://commons.wikimedia.org/wiki/File:Kemonomimi_neko.svg) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)|
|Niabot，Girl in chibi style|作者自制的和服角色。附图及本案例的渲染、区域裁切和动画衍生沿用署名与相同方式共享许可。[原始版本与许可](https://commons.wikimedia.org/wiki/File:Girl_in_chibi_style.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)|
|Lionel Allorge，Chibi boy01|作者自制的红发角色。从作者提供的多项许可中采用 CC BY-SA 3.0。附图及本案例的渲染、区域裁切和动画衍生沿用署名与相同方式共享许可。[原始版本与许可](https://commons.wikimedia.org/wiki/File:Chibi_boy01.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)|

Openclipart 的原作者上传采用 CC0。两份 Commons 文件与其页面列出的 SHA-1 核对；五份原作和点表分别锁定 SHA-256。各作者图像许可独立于本仓库软件许可证。[Openclipart 官方许可说明](https://openclipart.org/share)

## 预登记方法

每个目录的 `reference.json` 使用长边 640 像素的 Chromium 原画坐标。背景无绘图或透明像素沿用项目原评分器的拒判口径，白色未绘线稿内部不计可见表面。正常、错误、拒判和每类混淆均完整记录。按作品分别运行以下五种证据条件。

1. 源 SVG 语义名称、中线与作者层级。读取真实的 `svgStructure` 并沿源绘图区继承最近的有效归属。
2. 单次 RGB 推理加可见 SVG 物件覆盖图，使用现有细标签门槛。
3. 同一推理、同一覆盖图，使用现有粗材质投票。
4. 将覆盖图的物件编号全部匿名化，只提供 RGB、盒坐标及该无名覆盖图。确认语义名称是否影响第三种方法。
5. 只提交扁平 RGB，复用产品位图矢量化，通过分割、色量化及组件轮廓重新建立可编辑区域。评分时在新区域上回查原图坐标。匿名覆盖图和扁平 RGB 是两种实际不同的输入。

在指定连接点附近 14 像素半径内，将识别器的有方向、前后类均明确的结果归到最近参考点。分别计已被正确找回的参考关系和局部所有支持结果中的正确项。范围外的结果保留数量，全图无穷尽标注处不宣称全局精确率。对推测的隐藏发束只报告数量；本组没有画师确认的原始隐藏线真值。

局部纠正按登记顺序使用原画点所属的源绘图。每个源对象最多确认一次，再执行现有邻近实色候选传播。没有足够实色依据时只保留直接确认并记下原因。对比全体点及排除确认对象上全部点后的成绩。

## 同动作对照

每幅图各指定一个可见绘图件及一个有限动作。先确定两秒循环的参数键 `0°、+6°、0°、−6°、0°`，五键等距。A 用细标签筛选，B 使用原画判定的单个绘图件与转轴，C 使用材料投票筛选。两种自动条件只能使用动作的材质类别和矩形搜索区域，在其中选取实际可见像素最多的有效候选，同分按稳定 ID 排序。接着使用产品 `structure.bind` 默认轴和统一运行时。找不到候选则保留静止、记为绑定失败。B 的源 ID 和转轴从不进入 A/C。这个局部分层试验只比较运动的绘图件和 ROI，并不测整套服装完整性。

在 1,024 像素长边、24 fps、49 个含循环接点的时刻逐帧比较。记录各方法的源件选择、实际运动面积、与人工单件运动的 ROI 像素差及循环接点。没有隐藏原始完整轮廓的地方不计算真实补画精度。每个图像衍生文件的基础作品及许可见上表。

从仓库根运行，输出到新目录。识别、评分脚本、四份模型文件、各幅原图和基准 RGB 都核对登记摘要。深度模型仅记录环境校验摘要，本次运行关闭深度分支。

```powershell
python -B -X utf8 studio/verify_structure_cohort.py "$env:TEMP/puppet-five-results"
```
