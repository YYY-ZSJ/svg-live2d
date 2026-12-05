# 在编辑器确认动作范围内的转轴

wuhon 的 CC0 角色 *570711* 用实际 CLI 和本机页面服务分别复核。两条路径的材质建议及候选转轴一致。页面并列显示原始材质、复核判断与实际确认值。在源件 `path2991` 的指定动作范围中拟出的轴根是 `[425.4315,278.7116]`，轴梢是 `[413.1121,469.4522]`，坐标单位为原 SVG 用户单位。[原作](https://openclipart.org/detail/218284/570711) · [可重开工程](reviewed-project.zip)

先观察候选，轴还未写入绑定。选择可见截面、记录依据、确认后，撤销会移除新轴，重做会恢复它。随后应用绑定、保存工程，从空白离线编辑器重开。输入 SVG 树逐项等同原作，编辑器与独立播放器在 9 个时刻逐像素一致；0.5 与 1.5 秒分别有 13,354 与 13,753 个像素相对静止变化大于 8，首末原样衔接。原画中的两色发线属于不同源绘图，单件动作演示只驱动了登记的一件。[极限姿态](confirmed-replay.png) · [实际检查](results.json)

也在同一张原画上实际拖出了动作矩形，再从根向梢拖动一次。复核前文档修订号保持原样，提交复核后保存了 SVG 坐标和方向。切换到另一绘图会清空当前范围，回到原绘图可恢复已存范围。该操作由 Playwright 驱动，未测真人耗时。[拖选截图](drag-window.png) · [拖选后的服务返回](drag-window.json)

运行七位作者的材质复核后，以下命令使用生成的 wuhon 原动漫候选工程复现这组操作。

```powershell
python -B -X utf8 studio/vision_anime_refine_editor.py "$env:LOCALAPPDATA/PuppetParsing/anime/review-cache/wuhon-anime-input.svgrig.json" "$env:TEMP/rechecked-anime-editor"
```
