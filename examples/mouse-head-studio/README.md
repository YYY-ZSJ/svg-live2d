# 鼠耳少女 · SVG 头部编辑器

下载离线包并解压，用浏览器打开 `编辑器.html`。点选画面左侧的内耳，打开“显示控制点”，拖动一个控制点或修改填色，然后按播放查看同一处改动如何随头部运动。也可以用“打开工程”载入包内的 `内耳改稿.svgrig.json`，分别撤销填色和控制点修改。[下载离线包](https://github.com/YYY-ZSJ/svg-live2d/raw/refs/heads/main/examples/mouse-head-studio/mouse-head-studio.zip) · [可编辑基准工程](../../studio/examples/mouse-head.svgrig.json) · [Codex 命令与复现方法](../../studio/README.md)

![在编辑器中修改鼠耳少女的内耳控制点和填色](editor.png)

## 动作回放

两部视频使用相同的 712 × 640 头部视口和动作参数。每部 5 秒、24 fps，共 120 帧。转头、俯仰、闭眼与发束随动叠加在同一个角色上。第二部将内耳第 4 号贝塞尔手柄从 (243, 106) 移到 (222, 121)，并把该路径的填充改为紫色。[原版 MP4](motion.mp4) · [改稿 MP4](edited-motion.mp4) · [同帧内耳局部](ear-edit.png)

## 固定条件下的验收

| 检查 | 结果 |
| --- | --- |
| 原位与输入 SVG | 指定视口内逐像素相同。[原画、SVG 和原位对照](rest-comparison.png) |
| 保存与历史 | 通过界面编辑并下载工程，关闭浏览器后重开。重开、撤销两步、重做两步分别与对应的参考帧逐像素相同。界面与 Codex 改稿在七个取样时刻一致。[逐项像素比较](verification/head.json) |
| 有限视角和遮挡 | 使用水平转头 ±16°、俯仰 ±10°、侧倾 ±5° 的范围。24 个极限组合中两眼的包围框保持分离。远侧眼以实际刘海的轮廓遮挡。[眼部局部](occlusion.png) · [投影与显露测量](verification/projection.json) |
| 编辑器与命令行联动 | 两个浏览器客户端和文件命令共享工程版本，过期命令得到 HTTP 409。[实时会话检查](verification/session.json) |
| 成片回放 | 两部 MP4 均经浏览器解码，各循环三圈。[实际播放记录](verification/replay.json) · [原版导出指纹](verification/motion.json) · [改稿导出指纹](verification/edited-motion.json) |

实例使用已有分层 SVG。部件归属、深度代理和局部遮挡区域由人工指定；眼白开口、发束根梢和逐帧变换由程序求得。这些结果覆盖此角色和上述动作范围。[输入母版](../../studio/examples/mouse-head-source/character.svg) · [原始立绘](../../studio/examples/mouse-head-source/original.png) · [绑定配置](../../studio/examples/mouse_head.py)
