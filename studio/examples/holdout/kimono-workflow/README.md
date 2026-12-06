# 《Girl in Kimono (#1)》完整角色首测

oksmith 将 publicdomainq.net 的作品改绘为这份 SVG。Openclipart 的作品页注明原素材为公有领域，平台采用 CC0。保留下载的原始字节、作者及来源。[作品与来源](https://openclipart.org/detail/284157/girl-in-kimono) · [平台许可](https://openclipart.org/share) · [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

纳入时检查了仓库的既有作者和角色记录。此前使用过 asrafil 的 Icecat，排除了同作者的另一个候选。打开原生 SVG 核对人物全身、串珠的色面和轮廓，并用浏览器对原图取点。登记时尚未运行 Studio 的结构分析和绑定。第一次判读来自 Codex，只覆盖这一串饰品。发饰穿过鬓发的动作是创作设定，原稿没有提供被遮挡内容的真值。[输入、动作、评分和失败保留规则](registration.json)

从基线 `5af5246` 的程序开始，浏览器导入保留了与独立 Python 读取器相同的 SVG 树，正常姿态与原图逐像素相同。以原稿结构提取的 19 个目标全部为未知，也均未获得自动转轴。串珠归属、轴和接触窗由 Codex 查看原图指定。

第一次尝试将全部成员编组，原有花朵绘图夹在串珠色面与高光之间，Studio 提示先处理不连续的绘制顺序。两段分别编组后，首次建模脚本给并列片段误用了同一遮挡表面。运行时拒绝了该批事务，数据版本保持为 3。[首次操作和原始失败](first-pass/checks.json)

辅助流程为原有两个绘制片段各设遮挡表面，保留全部预登记成员、相机与动作。浏览器实际拖动原画末珠端点，撤销和重做均恢复相应 SVG 与峰值像素。改稿后结构确认为过期，经同一成员局部复核后保存。关闭编辑页，再用便携编辑器、播放器及本机服务验证，覆盖 25 帧、五次乱序跳转和实际连续播放。五个时刻的本机默认 PNG、断网便携默认 PNG 均与舞台透明截图逐像素相同。独立静态 SVG、整套 PNG 的最大通道误差也为 0。H.264 共 24 帧、2 秒，对白底参考的单帧平均 RGB 误差最高 1.69/255。[保存的工程](assisted/character.svgrig.json) · [命令记录](assisted/commands.json) · [MP4](assisted/character.mp4) · [全部测量](assisted/checks.json)

| 单独去除的作用 | 峰值变化超过 8/255 的像素数 |
|---|---:|
| 串珠骨骼绑定 | 954 |
| 参数修形 | 456 |
| 旋转惯性 | 499 |
| 局部遮挡 | 487，登记接触窗外为 0 |

**整幅外观首测仍有失败。** 在正负极限，串珠移开后，和头发共用的黑色底轮廓仍在原位置显出珠子形状。中性、正向峰值和反向峰值的局部对照能直接看到残影。根点最大漂移为 0.000023 个 SVG 单位，末端行程达 8.71 个单位。几何与输出一致性通过后，仍需修正这处材质归属。[三个姿态的原尺寸像素放大](assisted/tassel-poses.png)

便携 ZIP 解压后从 `index.html` 进入。已核验 596 个文件的摘要，断网运行时没有外部网络请求。操作日志区分成功提交与回滚。首轮失败运行用时约 10.5 秒，辅助验证约 76.2 秒，均为机器运行耗时。没有真人修正用时或独立审美评分；运行未调用外部收费模型服务。[便携包](assisted/portable.zip) · [包摘要](assisted/package.json)

从仓库根目录复现，需本机 Chrome、Playwright、Node、Python 图像测试依赖、FFmpeg 和 FFprobe，以及 Git 中锁定的基线提交。第一条命令预期在旧脚本的无效遮挡处返回失败。

```powershell
python -B -X utf8 studio/verify_registered_workflow.py results/kimono-first --shared-region-baseline
python -B -X utf8 studio/verify_registered_workflow.py results/kimono-assisted
python -B -X utf8 studio/test_group_fragments.py -v
```
