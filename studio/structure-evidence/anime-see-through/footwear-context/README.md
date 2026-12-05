# 鞋面识别的开发回归

原首次评估中的 15 个鞋面点来自 doodleguy 的两片红鞋和 spevi 的四片棕鞋。固定原画、浏览器、白底、640 像素长边和源绘片 ID 后，See-through 的 15 个最高原始分值均属于 legwear。红鞋上的 footwear 排第六，棕鞋上排第二或第三，15 点的鞋类 logit 都小于零。红鞋的两片分别只有 15/293 和 46/250 个像素通过原材质门槛。棕鞋四片的 536 个可见像素全部投给 legwear。原因可以追溯至像素预测与整件投票。逐点原始排名、原判断、后验结果在两个 result.json 中。

新复核器合并 ATR 左右鞋的像素概率，通过整幅画预测人物范围，将人物等比放入带 15% 留边的方形画幅，并分别检查原向和镜像。两个视图需要覆盖至少 90% 的绘片，鞋的平均分分别至少 0.45，跨视图均值至少 0.55。鞋概率要在两个视图中都至少压过 65% 可见像素的其他类别，且绘片至少 65% 的像素接近可见的预测踝点。算法单独保存角色左脚、右脚两种证据，存在争议时只提出鞋面材质。靠近脸部或已确认皮肤的实色会触发人工复核。相关分数没有用卡通数据做概率校准。

| 115 个已见取样 | 鞋面正确/错误/待定（15 点） | 全部鞋／非鞋决定正确/错误/待定 |
| --- | --- | --- |
| 原动漫加肢体复核 | 0 / 8 / 7 | 100 / 8 / 7 |
| 原取景 ATR 左右鞋相加 | 8 / 0 / 7 | 108 / 0 / 7 |
| 等比取景、镜像和脚踝证据 | 15 / 0 / 0 | 107 / 0 / 8 |

八个新增待定来自 doodleguy 的裸腿。训练语义中没有袜子的单独类别，裸足、鞋口和异色腿部需要另测。这里的“非鞋”是一个二分类诊断，不表示已经识别出衣物、皮肤或背景的详细类别。开发角色取样没有测到的源件仍可能出错。

实测可从原生 SVG 结构候选进入，保留深色描线、两只红鞋和原画源节点。使用 CLI 和 Studio 的“复核可见鞋面”得到相同的逐件结果，选择候选脚踝、确认、绑定、撤销、重做、保存重开后实测九帧。完整可编辑工程在 `editor/editable.zip`，画面在 `editor/shoe-replay.png`。Adobe/Cubism 等外部编辑器未参与。无人操作计时为空。

```powershell
python -B -X utf8 studio/vision_footwear_study.py "$env:TEMP/footwear-dev" --development --cache "$env:LOCALAPPDATA/PuppetParsing/anime/footwear-cache"
python -B -X utf8 studio/test_footwear_editor.py "$env:TEMP/footwear-ui"
node studio/cli.mjs review-footwear character.svgrig.json footwear-proposal.json
```

实时接口 `structure.footwearReview` 只读。将返回结果作为 `structure.import.value` 可以预览并写入历史，再用 `structure.confirm` 选择材质、归属及候选轴。判定与角度绑定使用同一份 SVG 静止坐标。来源已有的手工确认会保留。无需联网即可使用已经校验的本机模型。ATR 模型作者列出 18 类，其 NVIDIA 基础权重按非商业研究/评估条款使用。软件和样例压缩包均不包含权重。[ATR 固定模型卡](https://huggingface.co/mattmdjaga/segformer_b2_clothes/blob/584abc1e1d260e23c0fc627c5217a09b2b461046/README.md) · [作者对许可的说明](https://huggingface.co/mattmdjaga/segformer_b2_clothes/discussions/30) · [RTMPose](https://github.com/open-mmlab/mmpose/tree/main/projects/rtmpose)
