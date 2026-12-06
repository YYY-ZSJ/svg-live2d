# 四处局部确认后的可见材质归属

这项独立实验检验一个具体操作。给完整角色标出四处材质后，Studio 能否把归属传到此前未确认的原生 SVG 绘片。两位画师的作品、原生绘片、标注像素和动作在预测前登记。登记者是 Codex，只查看了静止原稿、取样颜色和可见绘片 ID。人工作业时长与隐藏表面真值均未知。[登记文件](freeze.json)

| 作者与原画 | 整图硬标点 | 有可见绘片的硬标点 | 四个种子以外的原生绘片 | 动作 |
|---|---:|---:|---:|---|
| salvor《Ballerina》 | 80 | 75 | 55 点，19 个绘片 | 腰侧布结绕固定端摆动 ±6°。[作者原作](https://openclipart.org/detail/169535/ballerina) · [原图](salvor/original.png) · [标注](salvor/reference.json) |
| hotta《A Girl Dancing》 | 91 | 91 | 67 点，43 个绘片 | 下方舞鞋绕踝摆动 ±6°。[作者原作](https://openclipart.org/detail/321883/a-girt-dancing) · [原图](hotta/original.png) · [标注](hotta/reference.json) |

两份原稿均由作者在 Openclipart 发布，随本目录保留原字节。按仓库作者、作品号、文件历史和原稿指纹核查过来源。模型预训练所见作品未知。作者已在仓库其他实验中出现的候选在选样时排除。两位舞者采用不同的姿势、画法和原生结构，分别有 33 和 624 个可绘制对象。[作品许可](https://openclipart.org/share)

同一源件有时跨越多个可见表面。salvor 的 `path2999` 同时构成粉色脸部和露出的颈、胸。hotta 的 `dp_path002` 黑线在已登记点中出现在发丝、眼部和裙面纹样。另有九个共享边、抗锯齿或归属不清的点另存。相机固定原画视框、白底、长边 640 像素。全部标点、可见覆盖和四个种子以外的原生绘片都有独立计数，salvor 有五个白背景标点位于所有绘片外。

在仓库根目录运行以下命令，可以从原 SVG 离线重渲染，核对输入指纹、每个标点及种子命中的源件、动作拾取和分母。

```powershell
python -B -X utf8 studio/examples/holdout/material-blind-5/verify_inputs.py --registry studio/examples/holdout/material-seed-transfer/freeze.json --render
```

## 冻结后的首次评分

两位作者共 171 个硬标点。扣掉四个直接确认绘片所覆盖的 20 和 24 个点，余下 127 个点。salvor 有五个原画透明背景点按原协议计为拒判。下表数量依次表示正确 / 错判 / 拒判。全部建议都进入评分。[事前算法、分母与阈值](algorithm.json) · [逐条件汇总](first-pass/summary.json)

| 条件 | salvor，60 点 | hotta，67 点 | 按作者等权的正确 / 错判 / 拒判 |
| --- | --- | --- | --- |
| 全自动初始归属 | 20 / 8 / 32 | 24 / 11 / 32 | 34.58% / 14.88% / 50.55% |
| 四处确认、只改所点绘片 | 20 / 8 / 32 | 24 / 11 / 32 | 34.58% / 14.88% / 50.55% |
| 四处确认、邻近画色传播 | 28 / 7 / 25 | 23 / 22 / 22 | 40.50% / 22.25% / 37.25% |
| 四处确认、画色与视觉上下文 | 27 / 8 / 25 | 29 / 11 / 27 | 44.14% / 14.88% / 40.98% |

局部确认的预定门槛为正确至少 85%、错判至多 5%，本次未通过。salvor 单用画色比上下文多答对一个点，少错一个。hotta 的上下文避免了画色法的部分衣肤误传，仍把九个衣物点归为饰品。含直接确认点的四种分数、每条建议和每个标点都在单人记录中。[salvor](first-pass/salvor.json) · [hotta](first-pass/hotta.json)

原生绘片本身也能跨材质。事后按已知标签对每件取多数，在**有源件的已标点上**可算出“每件只给一个类别”的上界。salvor 是 71/75，同一脸颈绘片上有五个脸点和四个身体皮肤点。hotta 是 89/91，一条黑色复合路径上各有一个头发、脸和衣料点。其余错判不能由这项表示限制解释。隐藏面未提供独立真值。

### 布结和舞鞋的实际回放

保持同一张原画、相机、转角 ±6°、24 fps，每个条件采样 49 个时刻。salvor 的人工参照为布结 `path3037`。全自动条件没有选件；旧画色法选对件、转轴有偏差；上下文法选到另一件 `path2993`。三个条件相对人工参照，局部通道差大于 8/255 的像素数峰值分别为 1,534、1,919、1,779。hotta 的参照是舞鞋 `dp_path131`，三个条件都选中 `dp_path511`，局部峰值均为 1,043 像素。所有条件的循环首尾最大 RGB 差均为 0。新方法两个动作均未自动绑定到登记的目标件。真人修正用时尚未采集。[salvor 相同动作对照](first-pass/salvor/motion.png) · [hotta 相同动作对照](first-pass/hotta/motion.png)

要复现首次成绩，请使用 `e0a2532` 的源码和已登记权重。如下命令的输出目录可以自由指定。两位作者自本次评分后进入回归集。[产品验收条件](../../../../docs/结构验收.md)

```powershell
python -B -X utf8 studio/verify_seed_transfer.py studio/examples/holdout/material-seed-transfer ./material-seed-first-pass --protocol studio/examples/holdout/material-seed-transfer/algorithm.json
```
