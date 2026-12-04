# svg-live2d

一个把角色立绘做成循环动画的 Codex 技能。你可以先看六张拆分图，决定是否用生图辅助补画，再检查可编辑的分层 SVG、选定动作。两次审核通过后，按选定动作制作并导出 MP4 或 GIF。

## 动画示例

点击任一预览可查看原尺寸 GIF。

| 真红眼超越黑龙 | 娜兹玲 | 亚美子 |
| :---: | :---: | :---: |
| [<img src="examples/previews/steel-dragon.gif" width="235" alt="真红眼超越黑龙的循环动画">](examples/steel-dragon.gif) | [<img src="examples/previews/mouse-eared-girl.gif" width="235" alt="娜兹玲的循环动画">](examples/mouse-eared-girl.gif) | [<img src="examples/previews/pink-ribbon-girl.gif" width="235" alt="亚美子的循环动画">](examples/pink-ribbon-girl.gif) |

### 沉默的双子 黑魔术师-甘多拉

| 八秒循环成片 | 六张拆分审核图 |
| :---: | :---: |
| [<img src="svg-live2d/references/甘多拉/晶光_V6_预览.gif" width="264" alt="甘多拉挥翼、法阵旋转的 V6 循环动画">](examples/gandora.gif) | [<img src="svg-live2d/references/甘多拉/六图总览.jpg" width="450" alt="甘多拉从原图到发缕分层的六张拆分图">](svg-live2d/references/甘多拉图例.md#六张拆分图) |

打开图例可以对照同一处龙爪下的生成参考和 SVG 补画，还可以查看移开武器后的粉色法阵、循环接点前后的翼缘高光。[查看完整制作图例](svg-live2d/references/甘多拉图例.md)

## 按原画还原材质

宝石、金属和发丝可以按部件校色。工具先从可见区域取色拟合渐变，再用矢量路径补回镶边、墨线和细高光。下图从左至右是矢量底稿、加入渐变、补回细节和参考原图。[校色步骤与命令](svg-live2d/references/05_按原画还原材质.md)

![沉默的双子 黑魔术师-甘多拉左翼红宝石的四阶段校色对照](svg-live2d/references/翼甲校色对照.png)

## 安装

[下载技能 ZIP](https://github.com/YYY-ZSJ/svg-live2d/releases/latest/download/svg-live2d.zip)，解压后将整个 `svg-live2d` 文件夹放到项目的 `.agents/skills/` 下。安装后的入口是 `.agents/skills/svg-live2d/SKILL.md`。如需跨项目使用，可将该文件夹放到用户目录下的 `~/.codex/skills/`。

## 使用

在 Codex 中附上一张角色图，例如这样请求。

> 用 $svg-live2d 把这张图做成循环动画。

1. **看六张拆分图。** 依次是原图、线稿、分区色块图、遮挡关系图、被遮挡区域和发缕分层图。确认衣料、道具各属于谁，以及移开后应该露出什么。
2. **选补画方式。** 你可以选「用生图作参考」或「按原图手工补画」。例如移开前爪后，先用局部参考推断被挡住的躯甲，再沿原画可见的边缘将它补成 SVG 路径。[局部补画示例](svg-live2d/references/02_绘制分层SVG.md)
3. **审 SVG，选动作。** 查看可编辑 SVG、原画对照、独立图层和移开前景后的补画。默认让角色已有的头发、裙摆、袖口、眼皮、瞳孔和手臂动起来。可以回复「通过，按默认」，也可以指定「龙眼常睁，周期性发光」。
4. **制作动画。** 按你确认的动作出片，循环作品再用成片连播检查接点。要调整时可圈出具体部位，下一版用同一时刻的画面对照修改。

本地渲染使用 Node.js 20+、Chrome 或 Edge，以及 FFmpeg。在 `template/` 中运行 `npm install` 安装模板依赖。Python 工具使用 NumPy、OpenCV 和 Pillow，材质校色还用到 contourpy。[动画参数说明](svg-live2d/references/04_动画.md)
