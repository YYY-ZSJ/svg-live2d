# MDPro3 召唤动画制作

把透明角色放进有底效、名条和声音的登场镜头，输出 **1600 × 900 · 60 fps · H.264 + AAC** 的 MP4。可以单独运行，也可以接在 [SVG Live2D](https://github.com/YYY-ZSJ/svg-live2d) 的透明角色导出之后。

[下载技能 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/mdpro3-summon.zip) · [播放原创示例](https://github.com/YYY-ZSJ/svg-live2d/releases/download/mdpro3-summon-v1.0.0/astral-owl.mp4) · [完整命令与素材目录](references/离线制作.md) · [特效查询表](references/特效总览.md)

![星枭展翼与卡片名条，使用随包角色、底效和字体排版](assets/examples/preview.jpg)

## 在 Codex 中使用

解压 ZIP，把整个 `mdpro3-summon` 目录放进项目的 `.agents/skills/`。确认入口为 `.agents/skills/mdpro3-summon/SKILL.md`，同一层能看到 `assets/`、`catalog/` 和 `scripts/`。若已有同名技能，先保留原目录，避免覆盖本地素材。[Codex 技能安装说明](https://developers.openai.com/codex/skills/)

装好下方运行环境后，在项目里附上自己的透明角色，告诉 Codex 想要的出场动作和卡片信息。例如直接发送这段话。

> 用 $mdpro3-summon 把附件里的透明角色做成约 1.66 秒的召唤动画。卡名「星海巡守」，暗属性，7 星，ATK 2600，DEF 1900。名条从左侧进入，保留角色原有动作，导出有声 MP4 并检查首尾和透明边缘。

只有分层立绘时可以同时安装 `$svg-live2d`，先制作透明动作序列。已有透明素材就可以直接用本技能，无需安装 Studio。

## 不装游戏也能试跑

准备 Python 3.10 或更新版本，并安装带 `ffmpeg` 和 `ffprobe` 的 [FFmpeg 完整版](https://ffmpeg.org/download.html)，需要 libx264、libvpx-vp9 和 AAC 支持。请确认两个命令均能从终端运行。下列命令在解压出的 `mdpro3-summon` 目录执行，macOS 和 Linux 可将 `python` 换成 `python3`。

```sh
python -m pip install -r requirements.txt
python scripts/compose.py --demo --out output/demo.mp4
```

打开 `output/demo.mp4` 即可检查原创示例「星枭」。将 [示例 JSON](assets/examples/astral-owl.json) 复制为 `card.json`，填写自己的数据，再换成透明角色。

```sh
python scripts/compose.py --card card.json --actor hero.png --out output/my-card.mp4
```

单张透明图会轻微上移放大。透明 WebM 或连续 PNG 保留输入动作。默认用 1.66 秒按 60 fps 取整，得到 100 帧，实际约 1.667 秒。中文卡名请使用系统中文字体或在 JSON 里指定 `font`。

## 需要更接近自己的游戏画面

- **查找卡片和特效**　随包索引记录 680 个卡号、1,152 条效果路径和 225 条声音触发记录，来自 Windows 版 MDPro3 v1.4.8 的一次安装快照。仅查询需要 Python 标准库。
- **替换素材**　默认使用一段原创动态底片的七种属性配色、一套原创名条和自制声音。用 `--library` 接入已有本地库，或单独指定自己的背景、前景、名条和声音。[本地素材与时间线流程](references/离线制作.md#local)
- **交付范围**　输出独立视频。安装包不包含游戏客户端、游戏原声、卡图、角色模型、录屏或 Unity 资源包。索引重建需要另装 UnityPy，不能直接把 Unity 时间线转成视频。

## 使用范围

自有脚本采用 [MIT 许可](LICENSE)。原创星枭素材和随包底效、音效用于本技能的试跑与制作示例。卡名、游戏标识和资源路径用于查找与兼容，第三方内容的权利归相应权利人。本工具为独立社区项目，使用自备素材前请确认其使用和发布范围。详见[项目说明](https://github.com/YYY-ZSJ/svg-live2d/blob/main/docs/RIGHTS.md)。
