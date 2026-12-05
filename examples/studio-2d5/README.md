# SVG Live2D Studio 多角色离线版

完整解压 ZIP，用桌面 Chrome 或 Edge 打开 `index.html`。每个工程有独立编辑器、播放器和可继续修改的 JSON。随包的源码支持 Codex 从命令行或本地 HTTP 会话控制同一份工程。发行清单写明每份素材的来源与使用说明。[离线包](svg-live2d-studio.zip) · [完整 Studio 源码与研究样本](svg-live2d-studio-source.zip) · [逐工程断网验收](release-validation.json) · [操作与命令](../../studio/README.md)

| 工程 | 可观察的内容 |
| --- | --- |
| 鼠耳少女 | 转头、俯仰、眼睑与发束叠加。发束、吊坠及披肩有惯性响应。 |
| 鼠耳对话 | 双眉与口型、可修改的 WAV 包络关键帧、表情层和惯性；与第一行是同一原画。[有声样片和源工程](../../studio/performance.md) |
| 粉发少女 | 转身、眼睛和裙摆随动，爱心归属前腿。适合观察正负极限的局部遮挡。[96 帧回放](../../studio/examples/pink-evidence/combined.mp4) |
| 水晶精灵 | 由原眼白轮廓拟合的双眼，可修改源形与样式后继续播放。[改稿验证](../../studio/examples/crystal-evidence/results.json) |
| Animegirl | 可见归属候选与自动裙摆绑定。随包 A/B/C 回放使用相同的原图、相机、±6° 幅度。[三种结构回放](../../studio/examples/holdout/material-evidence/final-A-B-C.mp4) |
| Wikipe-tan | 人工确认原 SVG 发饰及转轴，检验参数曲线、刚性骨、源填色与改稿后回放。[首次盲测和局部对照](../../studio/examples/holdout/wikipe/README.md) |
| 银铃信使 | 从另一份可编辑侧视 SVG 引入耳廓与银夹，扩展右转极限，保留原有角域。[两幅原稿与对照](../../studio/examples/profile-view/README.md) |
| 鼠耳五表面修形 | 同一组左右转头与俯仰参数驱动脸型、口、刘海和两眼。[五秒回放、工程与独立比较](../../studio/examples/pose-evidence/README.md) |
| Chibi Neko | 可编辑的围巾条纹随骨、关键形、惯性和局部前后变化。[CC0 原料、源工程与回放](../../studio/examples/creation-evidence/README.md) |
| Chibi boy01 | 鞋面、鞋带与小腿的接触支持改稿与混合播放。[CC BY-SA 3.0 署名、工程与回放](../../studio/examples/creation-evidence/README.md) |
| 主子发束 | 编辑弧长控制站，观察分叉和材质在弯曲时的连续性。[分叉回放](../../studio/modeling-evidence/fork.mp4) |
| 手前与手后的发束 | 鼠耳后发与十五条可编辑笔触沿同一中线摆动，两处穿插分别指定前后。[原稿与回放](../../studio/examples/hair-hand-evidence/README.md) |
| 双轴鞋面修形 | Allorge 鞋面随骨与惯性运动，在两个参数同时达到峰值时做局部修正。[关键姿态](../../studio/examples/corrective-evidence/poses.png) |
| 紫发透明分叉 | 原画渐变与描边跨三条可变曲线，在镜像与动作极限检查分叉接缝。[实测与局限](../../studio/examples/hair-fork-evidence/README.md) |
| 遮挡续线 | 在原画上点选遮挡两侧的可见端点，确认、绑定并回看发丝连接。[原作与失败样例](../../studio/examples/continuation-evidence/README.md) |
| 手后原笔触 | 移开前手后，整条作者原笔沿已保存的弧段显露，可检查和重绑。[四种遮挡与回放](../../studio/examples/continuation-evidence/native/README.md) |
| 衣带与膝带 | 分别牵动抓带手和前后腿，观察夹点、缝线及身体锚点。[错误与修正对照](../../studio/examples/contact-evidence/README.md) |
| Noto 舞者 | 以源材质、人体关节和局部确认驱动袖口与鞋面，可从原画检查腕缝。[方法及开发回放](../../studio/examples/limb-ownership/README.md) |
| 鼠耳发纹 | 十五条原生笔触共享材质网格，可以改控制点并输出可编辑姿态路径。[定位与编辑对照](../../studio/examples/hair-hand-evidence/README.md) |
| Niabot 黄衣领 | 两条相隔 172 个绘片的路径在曲线范围内交换前后次序，附同条件回放及失败对照。[衣领与原图](../../studio/examples/material-order-evidence/curved-collar/README.md) |

本地角色工程和软件代码各自保留来源记录。视觉分析使用本地 Python、Chrome 和单独准备的模型权重。浏览、编辑、重开和播放包内角色只需浏览器。[功能矩阵](../../studio/功能矩阵.md) · [构建与依赖](../../studio/release.md)

在源码包根目录运行以下命令，可重建离线包并断网核验。开发验收对每个角色在相同画幅比较编辑器和播放器的三个实际渲染画面，以及编辑、下载和重开后的停帧。源码包另含历史工具集和本地回归材料。视觉模型权重按来源单独准备。

```powershell
python -B -X utf8 studio/release.py studio/examples/studio-release.json ./Studio.zip
python -B -X utf8 studio/test_release.py ./Studio.zip ./断网验收.json
```

原画刘海移开后的额头遮挡另有固定几何回归，使用同一份源 SVG 独立核验全部 49 个姿态。[原图局部与数值](authored-overlap/README.md)

## 当前离线研发版

固定源码提交 `f4914967787e7dc0cfc054f1430508337c4f28c7`。源码包包含 Studio、工具集、研究样例与验收规约。

| 文件 | 大小（字节） | SHA-256 |
| --- | ---: | --- |
| svg-live2d-studio.zip | 31,978,792 | `0c518fafda74724da25e0ec54aca3780a5a173de3f0bb2e827f088610372abe6` |
| svg-live2d-studio-source.zip | 49,771,555 | `517d1135aacb55be43463e3e22995681b60b263b562d97bdc84a65b3fcb6dd5a` |

Chrome 158.0.8127.108 在断网模式从菜单打开 17 份工程，核验 634 个清单文件。随包源码逐字节重建 34 个编辑器与播放器入口。同姿态的 51 对画面逐像素一致，所有工程的实际编辑、撤销、重做、下载、重开通过。外部请求数为 0。[逐工程画幅和像素摘要](release-validation.json)
