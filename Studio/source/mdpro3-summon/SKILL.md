---
name: mdpro3-summon
description: 为 MDPro3 风格的怪兽登场制作独立召唤动画。用于查询卡号、异画、属性底效、召唤时间线与声音触发点，或将透明角色、动态名条、底效与声音合成有声 MP4。可接收 svg-live2d 的透明动画序列、透明 WebM 或单张立绘，支持本地素材库。
---

# MDPro3 召唤动画制作

在本技能目录运行命令，输入、输出使用用户工程里的绝对路径。不要改写原画、安装目录和已有成片。用户只问资料时直接查询。需要交付时生成并检查视频。

## 先确认要做的画面

1. 找到用户的透明角色与卡片资料。卡名、属性、星／阶／LINK、攻守优先使用用户给出的数据。给了卡号就运行 `python scripts/lookup.py card 84013237`，替换为实际卡号。自制卡可直接填 JSON。
2. 卡片属性决定登场底色，召唤方式决定法阵、素材和落场流程。用 `python scripts/lookup.py attribute 暗` 查询属性，看 `local_files` 了解指定库里有什么。用 `python scripts/lookup.py effect 融合 --type playable` 和 `python scripts/lookup.py cue summonfusion00_01` 查找具体流程，见[特效总览](references/特效总览.md)。
3. 默认使用随包原创底效、名条和声音。已有合法可用素材时用 `--library` 指定目录，或用 `--background`、`--foreground`、`--nameplate`、`--sound` 逐项指定。明确要求使用指定素材时要核对实际文件，缺失就说明，不能把替代效果称作原版实录。

## 制作

- 第一次使用按 [安装说明](README.md) 检查环境，可运行 `python scripts/compose.py --demo --out output/demo.mp4` 验证。示例角色仅用于试跑。
- 已有透明 WebM、PNG 序列或静态透明 PNG 可直接合成。需要关节动作且已安装 `$svg-live2d` 时，先拆分、补画并渲染透明角色，保留可编辑工程。无需给已有动画再次加出场位移。
- 把[示例数据](assets/examples/astral-owl.json)复制进用户工程并填写。运行 `python scripts/compose.py --card card.json --actor "frames/f_%04d.png" --actor-fps 60 --seconds 1.66 --out summon.mp4`，替换路径和输入帧率。不要默认定格。需要定格时找动作达到目标的帧，用 `--hold-frame`。
- 需要本机索引、素材包或音轨时，阅读[离线制作](references/离线制作.md)。工具只读本机安装。Unity 资源导出后要另行渲染，勿当成透明角色视频。

## 回看与交付

核对首帧、出场顶点、名条完整时和末帧。检查透明边缘、画面方向、图层遮挡、卡名与攻守、音画同步、时长和短输入结尾。回报 MP4 路径及素材来源，说明是否仅做了离线验证。不要把独立视频描述成已安装到客户端的动画。

## 分层镜头与动态名条

自制底片、前景和名条的合成顺序见[分层镜头清单](references/分层镜头清单.md)。名条默认淡入。若设置 `"badgeFlash": true`，等级或阶级图标会在淡入时从白色渐变为本色。连接标记不变。
