# svg-live2d

一个把角色立绘做成循环动画的 Codex 技能。它先把一张平面插画重绘为分层 SVG，交给你检查部件和遮挡。你确认后，再让角色眨眼、转移视线，或带动头发、裙摆和饰品，导出 MP4 或 GIF。

## 动画示例

点击任一预览可查看原尺寸 GIF。

| 真红眼超越黑龙 | 娜兹玲 | 亚美子 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="235" alt="真红眼超越黑龙的循环动画">](examples/steel-dragon.gif) | [<img src="examples/previews/mouse-eared-girl.gif" width="235" alt="娜兹玲的循环动画">](examples/mouse-eared-girl.gif) | [<img src="examples/previews/pink-ribbon-girl.gif" width="235" alt="亚美子的循环动画">](examples/pink-ribbon-girl.gif) |

## 按原画还原材质

宝石、金属和发丝可以按部件校色。工具先从可见区域取色拟合渐变，再用矢量路径补回镶边、墨线和细高光。下图从左至右是矢量底稿、加入渐变、补回细节和参考原图。[校色步骤与命令](svg-live2d/references/05_按原画还原材质.md)

![双骑魔龙左翼红宝石的四阶段校色对照](svg-live2d/references/翼甲校色对照.png)

## 安装

[下载技能 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/latest/download/svg-live2d.zip)，解压后将整个 `svg-live2d` 文件夹放到项目的 `.agents/skills/` 下。安装后的入口是 `.agents/skills/svg-live2d/SKILL.md`。如需跨项目使用，可将该文件夹放到用户目录下的 `~/.codex/skills/`。

## 使用

在 Codex 中附上一张角色图，然后输入：

> 用 $svg-live2d 把这张图做成循环动画。先给我看分层和发缕的审核图，确认后再做动画。

审核时可以查看原画与重绘的并排图、每个部件的独立图层、发缕拆分和移动测试。要调动作时，可以指定部位和幅度，例如「马尾发根少动一点，发梢晚半拍」。

本地渲染使用 Node.js 20+、Chrome 或 Edge，以及 FFmpeg。在 `template/` 中运行 `npm install` 安装模板依赖。Python 工具使用 NumPy、OpenCV 和 Pillow，材质校色还用到 contourpy。[动画参数说明](svg-live2d/references/04_动画.md)
