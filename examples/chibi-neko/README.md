# Chibi Neko · 让围巾摆动，再换一种条纹颜色

[返回首页](../../README.md) · [原始 SVG](../../studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg) · [可编辑工程](../../studio/examples/creation-evidence/stilg4r.svgrig.json) · [两秒 MP4](../../studio/examples/creation-evidence/stilg4r.mp4) · [重放脚本](../../studio/examples/creation-evidence/stilg4r-script.json)

| 原画 | 绑定后的两秒循环 | 改色后重开，0.5 秒 |
| :---: | :---: | :---: |
| <img src="../../studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg" width="215" alt="原画，浅色围巾垂在画面左边"> | <img src="scarf.gif" width="215" alt="围巾绕颈侧摆动，脸和脚保持静止"> | <img src="reopened.png" width="215" alt="重开后同一条纹变成绿色，轮廓和阴影仍在"> |

## 先在浏览器里改一次

1. 在[下载区](../../README.md#downloads)下载 Studio 正式版。解压全部文件，用桌面 Chrome 或 Edge 打开 `index.html`，进入任意角色的编辑器。
2. 在编辑器顶部点「打开 SVG 或工程」，选取解压目录下的 `projects/neko/assets/stilg4r.svgrig.json`。也可以打开[教程工程文件](../../studio/examples/creation-evidence/stilg4r.svgrig.json)，在 GitHub 文件页点 **Download raw file**。包内默认的 Neko 角色使用另一份绑定，请以教程文件为准。
3. 点底部「播放」。观察围巾垂端，暂停后把「动画时间」拖到 **0.5 秒**。在左侧「查找路径或图层」输入 `path3949`，点匹配的图层。
4. 在右侧「矢量编辑」里将「填充」从 `#b691bf` 改为 `#00a88a`，点「应用」。重新播放，绿色条纹应当跟着围巾走，颈圈和脸的颜色保持原样。
5. 点「保存工程」，用「打开 SVG 或工程」重新载入下载的 JSON。再看 **0.5 秒**和 **1.5 秒**，确认两端都有绿色条纹。「导出 SVG」只保存源画，保留绑定和时间轴请使用「保存工程」。

## 围巾是怎样做出来的

原画来自 [stilg4r 的 Chibi Neko](https://openclipart.org/detail/172524/chibi-neko)，采用 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。原作已经是矢量图，可以直接沿用路径。只有 PNG 或 JPEG 时，先按[分层与绘制说明](../../svg-live2d/references/02_绘制分层SVG.md)重建可编辑部件。

| 阶段 | 在这个工程里可以核对什么 |
| --- | --- |
| ① 原画 | 打开原始 SVG，辨认绕颈一圈的围巾和画面左边垂下的长条。保留原稿供比较 |
| ② 部件拆分 | 垂端组 `g3956` 有 17 个直接子对象，底色、阴影、轮廓和条纹一起运动。颈圈 `g4449` 独立保留 |
| ③ 矢量还原 | 导入时保留原生路径和嵌套变换。先在静止位置对齐原画，再调整 `path3949` 的曲线和填色 |
| ④ 绑定与试摆 | 结构分析后确认垂端和颈侧支点，脚本用 `structure.bind` 建立绑定。用 `sway` 左右试摆 6°，`flex` 控制弯曲，`response` 控制惯性 |
| ⑤ 遮挡修正 | 查看围巾接触颈圈的地方。`sway` 从 +2° 到 +6° 时，只在交叠区域切换前后关系，周围的头发和身体保持原绘序 |
| ⑥ 完整动画 | 原位 → 0.5 秒 +6° → 1 秒回正 → 1.5 秒 −6° → 2 秒回到起点。打开 MP4 看完整往返和接缝 |
| ⑦ 再次编辑 | 修改条纹后在同一时刻比较颜色和轮廓。打开刚保存的工程确认动作还在 |

![从左到右依次为原稿、改稿前正向摆动、改稿后正向和反向摆动](../../studio/examples/creation-evidence/stilg4r-motion.png)

上图比较的是原稿与紫色条纹教程工程。中间两幅同为 +6°，可以直接看出路径和填色的变化。绿色条纹是本页开头的第二次编辑。

## 从源码复现

在仓库根目录运行。下面的输出使用新文件名，重复操作前请换名，以保留自己的改稿。

### 直接打开已绑定的工程

只需 Node.js 22 或更高版本。运行后在浏览器里打开 `neko.html`，即可从上面的第 3 步开始。

```sh
node studio/cli.mjs pack studio/examples/creation-evidence/stilg4r.svgrig.json neko.html editor
```

### 从原始 SVG 重建绑定和动画

另需 [Python、Playwright 与 Chrome](../../studio/release.md)。脚本包含本角色已确认的部件、转轴、局部遮挡和改稿命令。请使用原始文件，换图或提前改稿会改变源指纹。

```sh
python -B -X utf8 studio/import_svg.py studio/examples/holdout/cohort-5/stilg4r/Chibi-Neko.svg neko-source.json
node studio/cli.mjs replay neko-source.json studio/examples/creation-evidence/stilg4r-script.json neko-replay.zip
```

解压并打开 `result.svgrig.json`。在 0、0.5、1.5 秒与教程工程比较三处姿态。想了解原画对齐、遮挡和各帧导出的核对过程，见[完整实验记录](../../studio/examples/creation-evidence/README.md)。

### 用命令另存绿色条纹版

下面的 PowerShell 命令将新颜色写入另一份工程，原文件保持不变。

```powershell
'{"op":"style","id":"path3949","name":"fill","value":"#00a88a"}' | node studio/cli.mjs preview studio/examples/creation-evidence/stilg4r.svgrig.json - my-neko.svgrig.json
node studio/cli.mjs pack my-neko.svgrig.json my-neko.html editor
```

需要导出自己的 MP4 和 GIF 时，用 `my-neko.svgrig.json` 作为[作品工作流](../../workflow/README.md)的 `--source` 输入。
