# 动漫候选进入编辑器后的交付检查

Lionel Allorge 的红发角色 *Chibi boy01* 经两个入口处理。原始和派生图像采用 CC BY-SA 3.0。示例 ZIP 内含署名、两个可重开工程和各自历史记录。[原作与署名](https://commons.wikimedia.org/wiki/File:Chibi_boy01.svg) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) · [可编辑工程](editable-examples.zip)

- **原生 SVG**。命令行与本机编辑器按钮分别实际运行模型。两者的 RGB 指纹、36 个源绘图的投票、分类、候选连接和可见轨迹一致。在页面上选择红发 `path4274`、填写确认依据、绑定，撤销后蒙皮移除，重做后恢复。保存的工程保留原始 SVG 树。[静止和两个极限](native-replay.png)
- **平面 RGB**。从同一角色的 RGB 重建，分析尺寸为 86 × 192，色板 62 色，得到 45 个区域、337 条 SVG 路径和零个内嵌图像。选中 `region-1` 红发区域，保存归属、绑定后播放。运动中发缘露出缺失的背面，图形仍有小分辨率色块、轮廓阶梯和抗锯齿拼接线。量化前后 RGB 单通道平均绝对误差为 1.4702，数值只描述重建色板。[静止和两个极限](rgb-replay.png)
- 两个工程从空白离线编辑器打开，各与独立播放器比较 9 个时刻。两端在所有采样画面逐像素一致。两秒循环首末帧相同。0.5 秒时，原生工程有 12,793 个像素相对静止的通道变化大于 8，RGB 工程为 18,459。[逐帧结果](results.json)
- 整个原生 CLI、实时服务及 PNG CLI 的六个 Python 进程均安装 socket 审计钩子，允许回环连接，本次未触发外网连接。读取源 SVG 的分析浏览器使用离线模式。测试运行 Chromium 158.0.8127.108。核验未计真人纠正耗时。

为复跑保留一个空输出目录。安装和缓存配置见[模型操作说明](../../../vision-anime.md)。

```powershell
python -B -X utf8 studio/vision_anime_editor_check.py "$env:TEMP/anime-editor-check"
```
