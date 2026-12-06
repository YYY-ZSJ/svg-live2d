# 后续五位作者的材质与局部确认实验

首次运行已经完成。原样本和门槛继续保留。[首测数字、失败与回放](first-pass/README.md)

本批封存五幅单人角色原稿、312 个可见材质点、20 个局部确认种子和 19 处可判断的前后接触。每幅图有一个动作目标、关节轴与评价区。登记人只查看作者原稿、白底视图和原生绘制对象的命中结果。模型负责人另行封存算法、阈值、权重或输入依赖与本清单的提交，再进行初测。首批 323 点的输入和成绩独立保留。[本批登记表](freeze.json) · [首批](../material-blind-5/README.md) · [项目评价规约](../../../../docs/结构验收.md)

| 作者与作品 | 画幅 | 可判点 | 动作与材料依据 |
|---|---|---:|---|
| mairin，《Summer Girl》 | 384 × 640 | 63 | 摆动耳后短发。紫色底板、棕发、裸臂、深色凉鞋、灰裙和白衣分开取点。胸前爱心属于上衣。作者原稿已作分件，其信息来自输入。[作品页](https://openclipart.org/detail/4736/summer-girl-by-mairin) |
| frankes，《Comic Girl Tini at School》 | 482 × 640 | 62 | 画面左侧粉鞋绕踝轻摆。红发箍、棕发、拿笔的手和搭在桌边的手分别取点。鞋口的粉红色带归属留空。[作品页](https://openclipart.org/detail/190242/comic-girl-tini-at-school) |
| anarres，《A cartoon person》 | 350 × 640 | 61 | 左侧前景袖片绕肩轻摆。卷发、耳和袖口露出的手在原稿中有清晰边界，发和肤色相近。[作品页](https://openclipart.org/detail/184026/a-cartoon-person) |
| OlKu，《witch flying on a broom》 | 640 × 374 | 55 | 帽下银灰发束轻摆，画面包括横向飞姿、裸足、长衣和夜空。原图中部分远端深色飘带归属有歧义，这些位置另存。[作品页](https://openclipart.org/detail/202132/witch-flying-on-a-broom) |
| barnheartowl，《Girl in pigtails sitting at student desk》 | 398 × 640 | 71 | 左侧花形发饰绕辫根轻摆。黑辫和黑鞋属于不同材质类别，桌后颈部和桌下手指与小腿可见。[作品页](https://openclipart.org/detail/216910/girl-in-pigtails-sitting-at-student-desk) |

选择时核对了仓库既有作者、作品编号与原始 SVG 摘要。五幅原稿与登记前库内的 81 个源 SVG 均无相同字节摘要。疑似共用同一套模板的人物、署名链不清的转载以及当前视角难以判定表面的线稿，在登记前排除。所有作品随附下载原始 SVG、渲染 PNG 和人工判读格式的参考 JSON。判读来自 Codex，未经独立真人标注。原作者和下载地址在登记表中，作品使用 Openclipart 的公有领域授权。[平台许可](https://openclipart.org/share) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

取样采用原 viewBox、长边 640 像素、白底和完整画面，左上角为坐标原点。按顺序保存前景类别、后景类别和可见交界坐标。每位作者四个种子各自命中不同的原生绘片。动作统一在 0、0.5、1、1.5、2 秒取 0°、+6°、0°、−6°、0°，动作方向、范围和局部评价区在各自的参考文件中固定。共 17 处歧义点单列。隐藏形状真值与真人修正耗时均留空。

评分类别为头发、脸、裸肤、服装、饰品和背景，按作者等权。自动结果的平均正确率至少 80%，错误率至多 8%，单位作者正确率至少 65%。每人最多在四处种子给予确认，扣除直接确认对象后平均正确率至少 85%、错误率至多 5%。可判遮挡同时要求精确率与召回率至少 80%。原始 SVG、RGB 加匿名绘片 ID、纯 RGB 各自评分。算法版本和首测结果由评分方另行归档。

在仓库根目录执行下列命令，可离线重新导入五幅原稿，比较像素、画布、文件摘要、参考和动作绘片。依赖安装方式沿用 Studio 的 Python、Node 和 Chromium 环境。

```powershell
python -B -X utf8 studio/examples/holdout/material-blind-5/verify_inputs.py --registry studio/examples/holdout/material-blind-5b/freeze.json --render
```
