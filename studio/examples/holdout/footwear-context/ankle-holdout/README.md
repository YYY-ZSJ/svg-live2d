# 独立角色的双鞋、裸踝和叠绘检查

使用 Firkin 发布的完整角色 *Cartoon man 15*。作品页注明原绘图取自 Pixabay，再以 Vector Magic 矢量化，未提供原画师姓名。本轮按此前没有参与足部调参的作品计一次。两只鞋分别由大量同色的独立路径叠绘，原 SVG 和 398 × 640 取景均已冻结。上传站点说明使用 CC0。[作品](https://openclipart.org/detail/237788) · [平台许可](https://openclipart.org/share)

查看静止 SVG、可见绘片 ID 和画色后，Codex 在运行模型前登记了 12 个有侧别的鞋面、鞋尖与鞋底点，另有 4 个裸踝和 11 个衣料、皮肤及背景点。两只鞋没有共用一件可见鞋面。登记提交为 `c430e5c`。[固定条件](protocol.json) · [原始点表与摘要](firkin/points.json)

首测的两次 ATR 取景在鞋尖上给出了较高的鞋类分数，但姿态模型没有返回达到门槛的左踝或右踝。12 个鞋点及其侧别均待确认，4 个裸踝待确认，其他 11 个反例判对。没有错误的双侧蒙皮提议。预定的鞋面和侧别门槛均未通过。没有真人耗时记录。[逐点判定、各绘片得票及关节观察](first-pass/firkin.json) · [摘要](first-pass/summary.json)

```powershell
python -B -X utf8 studio/vision_footwear_region_benchmark.py studio/examples/holdout/footwear-context/ankle-holdout/protocol.json "$env:TEMP/firkin-first"
```
