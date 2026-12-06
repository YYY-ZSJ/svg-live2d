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

预测和评分由另一位执行者在冻结算法后运行。当前记录包含独立输入验真，产品级作者数和质量门槛沿用原协议。[产品验收条件](../../../../docs/结构验收.md)
