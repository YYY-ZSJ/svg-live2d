# Magicgirl 的独立初测与局部确认

这幅角色由 snoopingasusual 创作，按 CC0 发布。首次推理前，提交 `f357289` 固定了原图、由 Codex 对原图判读的 41 个可见点，以及识别和评分代码的摘要。六类判断均保留拒判和错误，背景上没有可绘对象的三个点仍参与计数。[原图与许可](https://commons.wikimedia.org/wiki/File:Magicgirl.svg) · [预登记](freeze.json) · [点位](reference.json)

| 初次自动分析 | 正确 | 错误 | 拒判 |
| --- | ---: | ---: | ---: |
| 原始细分标签 | 8 | 17 | 16 |
| 合并材质票数 | 8 | 13 | 20 |

材质合并版在 90 个可绘对象中将 57 个判为衣物，32 个拒判，1 个判为背景。大量头发和肤色被错分。17 个局部轮廓交会点有 2 个得到前后关系支持，3 个只有方向依据，12 个未定。此图没有输出跨遮挡发束连接。随后关闭头像专家再跑，同一组可见点的总分相同。[逐点判断](score.json) · [原图位置](Magicgirl-points.png) · [专家开关对照](expert-ablation.json)

## 四次局部确认后的同图实验

在头发、脸、前臂和花饰各确认一个源对象。三处符合实色传播条件，脸部对象没有作为颜色样本传给相邻物体。界面给出 9 个待复核建议，逐项保存原判断、依据的源对象及色差。评分剔除这四个源对象上的**全部 7 个点**。其余 34 个点上，原自动结果为 8 对、10 错、16 拒；加入建议后为 17 对、5 错、12 拒。界面与命令行返回相同建议，撤销、重做与重新打开均恢复对应记录。这是看过初测后的辅助编辑实验。真实画师修正时间和隐藏层真值均缺失。[逐项结果及种子](assisted-results.json)

在仓库根目录复现时使用本机模型缓存、Node、Python、Chrome 和 Playwright。初测命令默认校验预登记摘要。

```powershell
python -B -X utf8 studio/verify_holdout.py ./初测复现 --compare-general
python -B -X utf8 studio/verify_review_paint.py studio/examples/holdout/third
```
