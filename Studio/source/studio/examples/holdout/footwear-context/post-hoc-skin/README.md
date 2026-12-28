# 一处局部确认对赤足误判的作用

这项检查在首次结果归档后进行，样例已经见过。初始条件重现两只脚共 12 个取样被当作鞋，且其中一只取得了错误的鞋面旋转轴候选。

在原图确认画面右手的 `path4853` 是皮肤后，两块脚部绘片的实色与其 CIE Lab 色差均为 0。重新运行同一复核，两只脚均进入待确认，原先建议的鞋面轴被撤去。这一处确认消除了 12 个错误鞋面判断，仍未自动认出赤足。再分别核对两只脚的趾部和裤脚边界，使用两次 `structure.confirm` 将 `path4871`、`path4890` 记为皮肤。保存后用独立打包的 Studio 打开，三个部件都保有确认身份，源 SVG 完整一致。

`result.json` 区分原自动结果、一次确认和后续两次确认，`corrected-project.zip` 保存最终可编辑工程。操作由脚本执行，实际人工耗时为空。在没有原始分层的条件下，以上结论限于可见肤色及鞋面候选。肤色相近的真正鞋面也可能进入待确认。

本页归档来自 `59da1fe`，复现这组旧数值时使用该提交。当前 Studio 另外检查模型推测的上肢可见绘片；它的消融、七幅原画和新的界面实测另存于[上肢反证对照](../barefoot-holdout/README.md)。

```powershell
python -B -X utf8 studio/test_footwear_skin_confirmation.py "$env:TEMP/footwear-checked-skin" --cache "$env:TEMP/footwear-first-cache"
```
