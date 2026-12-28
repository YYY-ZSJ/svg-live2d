# 听见了 · 一条复合路径的表演

第一次用这幅稿件试作，自定要求是让人物听见右侧的动静，先移眼再轻转头，眨眼、微笑，发梢略有滞后，最后回到静止。画稿来自 [molumen 的 Woman face](https://openclipart.org/detail/338832/woman-face)，站方标注 [CC0](https://openclipart.org/share)。从作品页下载原始 SVG 存为 `source.svg`。使用的原稿 SHA-256 为 `fb01a02a3ddfdfdbf5a16169511bc0fc641f693b69750f2437b546471d4ffa8a`。

## 重放与复核

从仓库根运行，原画和所有输出留在本机。每个输出均使用新文件名。网页校样和 MP4 需要本机浏览器及相应导出环境。

```powershell
node studio/cli.mjs ai source.svg see --sheet still.png
node studio/cli.mjs ai source.svg find '{"tag":"path","detail":true}'
node studio/cli.mjs ai source.svg do studio/examples/artist-portrait/answer.json --out listening.svgrig.json --html studio.html --player watch.html --sheet whole.png --brief
node studio/cli.mjs ai listening.svgrig.json see '{"region":[53,85,104,36],"times":[0,0.38,1.25,1.29,1.4,2.1]}' --sheet eyes.png
node studio/cli.mjs export-media listening.svgrig.json listening.mp4 --width 1120 --height 1280 --fps 30 --supersample 2
```

## 为什么这样处理

唯一的黑色路径 `path243` 中，眼白、轮廓与卷发在一次填色中共同成形。直接把每个子轮廓独立填色会堵住留白。让 Studio 按画幅位置生成局部网格位移，并在材质网格上重绘贝塞尔曲线。笔触、附着点、表演节拍和故障处理由 AI 看图决定。

- 0.38 秒对照瞳孔与脸廓，眼神先动。1.15 秒转头接近峰值。左侧和右侧发束用同一参数下的不同拉动量，在头部之后回稳。
- 初稿 158 个采样点没有翻面。1.29 秒仍可见眼白，放宽作用区域后眼睑过于平直。回到未绑定的原稿，用 `detail` 将网格集中到眼部，仍用 957 个顶点。只改变既有形状时可直接对工程重提单个 `sculpt.forms` 参数。
- AI 另绘一条黑色双睫线，配上闭眼显隐、纵向缩放和转头跟随。第一版半闭时有灰影，返修后先收窄再显现。原路径没有拆分，保留每条控制的编辑能力。眼睑和发梢只为这个小幅动作验收，不能据此推断大角度转面或遮挡后的结构。
- 从原稿一次生成最终版本，另存后重新打开，核对 10 个参数值、275 个动作时刻、8 组新旧版对照。编辑器一次撤销回原画，重做后再比。播放首尾逐像素相同。121 个时刻中，104 个使用贝塞尔重绘，17 个沿用原始变换。

## 计量范围

[本机实测](../../roadmap-evidence/artist-portrait.json)记录 13 次 Studio 命令，含看片、失败效果、返修、独立输出和导出，共输入 3,306、回执 950 个 `o200k_base` Token。定稿时一次内联调用含参数与文件选项 1,064 个，回执 110 个。后续增加的 `--player` 可合并原来的单独打包步骤。

[短配方](answer.json)正文 927 个 Token，对应 25 条原生命令展开后 64,416 个，重放生成相同工程和命令字节。展开数量衡量传输体积，不等同于另一位作者的实付用量。CLI 计量不包含图片、模型内部推理、验证程序或工具开发。试作中开发了局部修形入口并读过其实现。没有用户代为标点或作图。该记录属于 AI 与工具联合制作，独立算法盲测另列。
