# SVG Live2D · 角色建模练习

想先看动作，下载 [Studio 离线版](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-studio.zip)，全部解压，用桌面 Chrome 或 Edge 打开 `index.html`，选择「建模试摆」。六个试摆页都可以断网操作。角色的正面、侧面和局部图能帮助核对比例，缺少的深度要单独记录和求证。

需要替换角色尺寸、重画或批量验证时，用 [六项建模技能包](https://github.com/YYY-ZSJ/svg-live2d/releases/download/2026-12-18.1/svg-live2d-modeling.zip)。Studio 的 `source/` 里也有同一套源码。浏览器试摆与 Studio 的 `.svgrig.json` 工程编辑分开运行。练习页的参数只作用于各自的示例，接到已有角色时请先对齐图层、坐标系和关节。

## 从一个动作开始

| 要试的动作 | 可直接打开的教程 | 先检查什么 |
| --- | --- | --- |
| 转头后说话、眨眼 | [脸发试摆](../svg-live2d/references/正面脸发实作.md) | 眼皮能否完全合拢，发梢转动时发根是否留在原处 |
| 手掌从朝前到侧放 | [双手换型](../svg-live2d-hands/references/双手换型实作.md) | 左右手和拇指方向、虎口、指根与接腕 |
| 举臂、下蹲、抬脚 | [四肢与鞋靴](../svg-live2d-limbs/SKILL.md) | 弯曲时的体积、腕踝收口、鞋和脚的相对位置 |
| 提肩、侧弯、转身 | [躯干量体](../svg-live2d-torso/SKILL.md) | 正侧标尺、肩窝与髋心、领口和腰线 |
| 从放下手臂到举过肩 | [衣装打版](../svg-live2d-garments/references/衣装打版实作.md) | 袖口围长、肘侧回褶、前后裙片和腿的遮挡 |
| 屈膝时调整关节血色 | [局部肤色](../svg-live2d-skin-wash/SKILL.md) | 转折处的留白、指根保护区、衣物裁剪和肤色迁移 |

### 试一次广袖

[<img src="preview/garments.png" width="760" alt="霁蓝广袖的打版台，左侧调抬臂，右侧调屈膝">](preview/garments.png)

1. 打开「衣装」，从放下开始把「抬臂」拉到最高。对照下方三个读数。缝边记录三维布边的长度，投影宽度随观察角度改变，余布在肘侧堆叠。
2. 选择「演示动作」，观察急停后袖面如何回稳。切换「前片半透」，确认腿在前片和后摆之间。关闭半透，再检查最终轮廓。
3. 用「载入版型 JSON」试试 [雨杉的短斗篷袖](example/05_衣装.json)。原样和换稿各导出一张 SVG，用相同抬臂角比较。这里的几何约束只覆盖练习纸样，整套衣装的碰撞和穿插还需放回角色核对。

<details>
<summary>再试一次双手</summary>

[<img src="preview/hands.png" width="760" alt="双手模型台，矢量轮廓和立体结构并排对照">](preview/hands.png)

选一只手，切换掌心与手背。先看拇指落在哪一侧，再调「拇指对掌」和「四指分开」。把手腕转到侧面，检查掌根和前臂的宽度，保存参数并重新载入。更多练习见[十五组手势](../svg-live2d-hands/references/十五组手势练习.md)。

</details>

## 用自己的尺寸复建

需要 Node.js 24，下面的练习不需要 npm 包或联网。进入包含 `modeling/` 和六个 `svg-live2d*` 目录的文件夹。输出目录须为新目录。命令中的 `--check` 会从已生成的目录回读。

```sh
node modeling/rebuild.mjs --only 05_衣装 --out sleeve
node modeling/rebuild.mjs --check sleeve
node modeling/rebuild.mjs --input modeling/example --out yushan
node modeling/rebuild.mjs --check yushan
```

- `sleeve/05_衣装/衣装试摆.html` 可直接打开。目录里还有放下、平举和抬起时的 SVG 与 OBJ。
- 第二组使用[雨杉参数](example/)。复制后修改，保留文件名。用 `--input` 指向自己的副本。缺少的部位会保留课用样例，命令会列出本次实际替换的项目。只修改一个部位可配合 `--only`。
- `06_血色.json` 与 `06_血色.svg` 需要成对提供。画稿换了比例时可用 `06_对位.json` 记录两对对应点。对位后在目标图里重新检查裁剪与线条。
- 不传 `--input` 时，默认运行六项练习。`--all` 追加五组对照。`--full` 追加双手密集投影检查。生成阶段可用 `--blender "Blender 可执行文件路径"` 复建四肢、躯干骨架及检查手部表面。可选项在 Blender 5.2 上测试。
- `--check` 验证练习的几何、基准与复建记录。普通回读不重新进行 Blender 的保存、重开或整身碰撞试验，视觉效果仍需在实际投影和动作极值检查。

## 交给智能体

将需要的技能目录完整复制到目标项目的 `.agents/skills/` 下。单个技能可以独立使用。批量复建和检索应保留解压后的目录结构。可以从下面这句话开始。

> 用 $svg-live2d 对照我提供的正侧图，先试抬臂和屈肘。按新角色的比例接手腕和广袖。保留脸、腿与背景，给我放下、平举、抬高和急停的同帧对照，再列出测量值、假设和复建命令。

首次换角色先读[换稿演练](../svg-live2d/references/换角色演练.md)和[部件交接](../svg-live2d/references/跨角色交接.md)，再把输入、不可改项和试摆范围写进[复现单](../svg-live2d/assets/复现单.md)。Studio 的绑定、渲染、视频等另有运行要求，见[主技能](../svg-live2d/SKILL.md)。

## 按问题查资料

```sh
node modeling/search.mjs --skill garments 袖口
node modeling/search.mjs --notes 0FA0720A14
node modeling/search.mjs --course 二次元作画 膝
node modeling/search.mjs --check
```

公开版按编号合并后有 **742 个来源、44 段制作摘记**。五份课表保留原顺序。每个技能的 `references/` 也有自己的索引和检索指南。同一资料可属于多个部位，不能直接将各包数量相加。摘记中的参数只属于当时的造型和版本，完整成品及历版工程另存。

资料列出来源、观察要点、部分作者和书页信息。外部网页有可能改版或下线，收录不代表已逐项验证或取得再分发权。参见[代码与素材说明](https://github.com/YYY-ZSJ/svg-live2d/blob/main/docs/RIGHTS.md)。
