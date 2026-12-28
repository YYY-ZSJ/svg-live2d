# SVG Live2D Studio · 旧方法怎么用

收到一张立绘，先看原画和用户想要的动作。让 AI 判断材质、归属、支点和遮挡，再用 Studio 验证。当用户只要改一个动作时，从已经认可的工程开始，原图和其他表演都保留。

## 七类经验在新版的位置

| 遇到的问题 | 保留的做法 | 直接试用 |
| --- | --- | --- |
| [角色整合](../Studio/source/svg-live2d/SKILL.md) | 用原图、线稿、分区、前后遮挡、遮挡下的空缺和发缕六种视图核对归属。按动作极限试摆，只补确实会露出的表面。材质先取可见区域的小样。 | [逐件找路径](../Labs/parts/index.html) · [眼部动作对照](../Labs/eyes/index.html) |
| [双手](../Studio/source/svg-live2d-hands/SKILL.md) | 按角色自身分左右。先看拇指侧、虎口和甲面，再接腕环。手越过中线时仍属于原来那条手臂。 | [换手势与翻掌](../Studio/modeling/hands.html) |
| [四肢](../Studio/source/svg-live2d-limbs/SKILL.md) | 关节外侧绕骨点走弧，内侧允许滑动。检查伸直、弯曲和过渡，留意脚底与腕口。 | [检查关节](../Studio/modeling/limbs.html) |
| [躯干](../Studio/source/svg-live2d-torso/SKILL.md) | 对齐正侧图后量宽深。胸廓与骨盆分别转动，腰段分担弯曲，肩窝和髋心供四肢复用。 | [量体与转身](../Studio/modeling/torso.html) |
| [衣装](../Studio/source/svg-live2d-garments/SKILL.md) | 分清缝合边、滑动边和自由边。换稿先对齐接缝。急停时检查衣摆真正画出的尖角。 | [换领口](../Labs/collar/index.html) · [看披风](../Labs/cape/index.html) |
| [局部肤色](../Studio/source/svg-live2d-skin-wash/SKILL.md) | 先关闭色层看轮廓和骨轴。关节色跟骨点，肌肉色跟表面。在同一姿势切换强度，检查衣物遮挡。 | [对照局部着色](../Studio/modeling/skin.html) |
| [登场合成](../Studio/source/mdpro3-summon/SKILL.md) | 把透明角色、背景、名条、声音时间点分开调。已有动作先检查落点，避免额外叠加位移。使用随附原创示例或有权使用的材料。 | [查看离线合成步骤](../Studio/source/mdpro3-summon/references/离线制作.md) |

## 从一次局部返修开始

在解压后的包根目录打开 PowerShell。下例用随包合成录制，只改失跟时的一小段转头。第一次 `do` 是试算。确认回执后再另存，给新文件取未使用的名字。

```powershell
.\svg-live2d.cmd ai help performance pendulums
$take = 'Labs\tracking\take.svgrig.json'
$fix = 'Labs\tracking\repair.json'
.\svg-live2d.cmd ai $take do $fix --brief
.\svg-live2d.cmd ai $take do $fix --brief --out repaired.svgrig.json
.\svg-live2d.cmd studio pack repaired.svgrig.json repaired.html editor
```

打开 `repaired.html`，在 3.47 秒附近撤销一次，再重做。试算回执应列出两条命令、一个已验证的目标和 `drivePendulums:false`。这让发梢沿用原录制的摆动输入。要比较另一种结果，打开[三路对照](../Labs/tracking/index.html#recording)，进入修补调音台，切换驱动选项再预览。后续编辑请交接完整工程，合并后的参数轨会丢失这项分层设置。

## 看旧教程时，先核对这三处

- **审核时机。** 早期教程把六图拆分和 SVG 试摆分为两轮人工审核。现在由 AI 主动核查并返修。用户明确要求先看的阶段再停下来交稿。
- **工程位置。** 旧教程里的研发目录、固定角色参数和图层编号只适合当时的工程。换图后重新定位。用 `.\svg-live2d.cmd ai help --find "拆片+单眼眨眼+保护前后"` 查现在的操作，用 `.\svg-live2d.cmd model search --skill hands 翻掌` 查专题。
- **检查密度。** 关键姿态合格后，还要检查过渡和回程。过往的半帧贴合练习里，有一版通过全部 129 个整帧检查，加密到 513 个时刻后仍有 54 处超限。最后重开编辑器，检查交接后还能否撤销、重做和独立重放。

继续查阅[动作范围与补画](../Studio/source/svg-live2d/references/06_动作范围与补画.md)、[智能体绑定与复查](../Studio/source/svg-live2d/references/08_智能体绑定与复查.md)和[AI 制作手册](../Studio/source/studio/AI制作.md)。
