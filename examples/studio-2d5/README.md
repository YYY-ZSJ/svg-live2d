# SVG Live2D Studio 多角色离线版

完整解压 ZIP，用桌面 Chrome 或 Edge 打开 `index.html`。每个工程有独立编辑器、播放器和可继续修改的 JSON。随包的源码支持 Codex 从命令行或本地 HTTP 会话控制同一份工程。发行清单写明每份素材的来源与使用说明。[离线包](svg-live2d-studio.zip) · [完整 Studio 源码与研究样本](svg-live2d-studio-source.zip) · [逐工程断网验收](release-validation.json) · [操作与命令](../../studio/README.md)

| 工程 | 可观察的内容 |
| --- | --- |
| 鼠耳少女 | 转头、俯仰、眼睑与发束叠加。发束、吊坠及披肩有惯性响应。 |
| 粉发少女 | 转身、眼睛和裙摆随动，爱心归属前腿。适合观察正负极限的局部遮挡。[96 帧回放](../../studio/examples/pink-evidence/combined.mp4) |
| 水晶精灵 | 由原眼白轮廓拟合的双眼，可修改源形与样式后继续播放。[改稿验证](../../studio/examples/crystal-evidence/results.json) |
| Animegirl | 可见归属候选与自动裙摆绑定。随包 A/B/C 回放使用相同的原图、相机、±6° 幅度。[三种结构回放](../../studio/examples/holdout/material-evidence/final-A-B-C.mp4) |
| 主子发束 | 编辑弧长控制站，观察分叉和材质在弯曲时的连续性。[分叉回放](../../studio/modeling-evidence/fork.mp4) |

本地角色工程和软件代码各自保留来源记录。视觉分析使用本地 Python、Chrome 和单独准备的模型权重。浏览、编辑、重开和播放包内角色只需浏览器。[功能矩阵](../../studio/功能矩阵.md) · [构建与依赖](../../studio/release.md)

在源码包根目录运行以下命令，可重建离线包并断网核验。开发验收对每个角色在相同画幅比较编辑器和播放器的三个实际渲染画面，以及编辑、下载和重开后的停帧。源码包另含历史工具集和本地回归材料。视觉模型权重按来源单独准备。

```powershell
python -B -X utf8 studio/release.py studio/examples/studio-release.json ./Studio.zip
python -B -X utf8 studio/test_release.py ./Studio.zip ./断网验收.json
```

原画刘海移开后的额头遮挡另有固定几何回归，使用同一份源 SVG 独立核验全部 49 个姿态。[原图局部与数值](authored-overlap/README.md)

## 此次本地发行

源码固定到 `8388b2fef29505bad7fcfb9afe2d512f057842c3`。直接解压随附源码包可按上面的命令重建。同一源码在两个独立输出目录得到相同的发行 ZIP 字节。两个文件以十进制字节计。

| 文件 | 大小 | SHA-256 |
| --- | ---: | --- |
| svg-live2d-studio.zip | 6,669,174 | `9e347cb5b2f3ccdc02014744881f37d1813b0a7c3ca2cda679cfe9bd888f7c68` |
| svg-live2d-studio-source.zip | 29,359,147 | `51e1d13d2cbadcc18b37e5d80ecb5f23257313857d1da477af26ca46a870902f` |

Chrome 158.0.8127.91 断网打开四个角色与一个教学工程，检查 203 个清单文件及 1 份清单。十个 HTML 入口均由随包源码逐字节重建，并通过实际菜单点击打开。编辑器与播放器的 15 组同姿态像素分别相同；五个工程的编辑、撤销、重做、下载和重开停帧全部通过。源码快照运行 Node 测试通过 31 项。[逐工程姿态、分辨率与 RGB 摘要](release-validation.json)
