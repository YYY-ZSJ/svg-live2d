# 薄纱下面的印花折角

任务是找出活动搭片滑开后真正露出的缺口，补回同一块布的折角，保持可见花纹、叠色和回程。工程由项目测试图形自制，复用[原生图案坐标试布](../paint-frames/README.md)。输入是[缺口工程](input.json)，完整折角按独立几何和图案坐标生成[对照工程](reference.json)。对照只给像素检查，候选由缺口工程和[接触规则](rule.json)生成。工作流使用者有明确的两段直边依据。

## 看片与选择

在工作区根目录执行。先查看一个来回，再从画面圈出接触范围。这里的默认姿态与原画几何重合，可以直接复用同一矩形。

```powershell
New-Item -ItemType Directory -Path .out -Force | Out-Null
$source = 'studio/examples/exposure-evidence/cloth/assistant-review/input.json'
'{"times":[0,0.5,1,2]}' | node studio/cli.mjs ai $source see - --sheet .out/cloth.png
'{"region":[48,55,20,18],"tag":"path","detail":true}' | node studio/cli.mjs ai $source find -
'{"region":[48,55,20,18],"tag":"g","detail":true}' | node studio/cli.mjs ai $source find -
```

`silk` 是后件 `reviewed-garment` 中的填色路径，填充透明度 0.82。`flap` 属于前件 `moving-detail`，它本身不透明。两者共享透明度 0.72 的 `sewing` 组，上层还有透明度 0.37 的 `veil`。共同父组先在组内叠画，再一起降低透明度。单看最终 alpha 无法判断搭片下面能否看穿。[SVG 组透明度](https://www.w3.org/TR/SVG2/render.html#ObjectAndGroupOpacityProperties)

默认补角扩大包围框，图案也会移动，因此第一次检查保留原稿。原画中可见的波纹应留在原位置。复用拒判报告并加 `--keep-visible`，把可见材质坐标固定在原包围框。新轮廓沿用原后件绑定，保留图案中的旋转和斜切。若搭片本身改成 0.62 的透明度，静止时就能透看底布，工具拒绝补角。[SVG 图案单位](https://www.w3.org/TR/SVG2/pservers.html#PatternElementPatternUnitsAttribute)

接着运行[试放、确认另存、按原条件重开的四条命令](../../../../exposure.md#ai-从局部图复核补画)。看过试放图后再确认。重开后用 `'@textile'` 调取原条件，按 `proof.residual.worst.index` 换到误差最大的样本。

## 对照

![工程、重开后和完整对照在白底、黑底和透明通道下的差异](proof.png)

后件接触网格为 150×135。前片滑走后，薄纱一直覆盖着受损部位，所以直接显露为 0。透过遮层仍能影响成品的有 8,915 格，候选补绘中 8,858 格有实测依据。另有 57 格未获支持，完整报告保留这个数字。静止全图没有改变。

| 360×360 局部的 0.875 秒姿态 | 白底 | 黑底 | Alpha | 并集 | 最大差值 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 缺损画稿相对独立对照 | 20,931 | 20,734 | 21,012 | 21,012 | 96 |
| 重开工程相对独立对照 | 0 | 0 | 0 | 0 | 5 |

17 个姿态的超差像素次数合计从 206,318 降为 18。第 6、10 号样本是 0.75、1.25 秒，各有 9 个超差像素，其中黑底 6 个，Alpha 9 个。两帧最大差都在局部采样图的 (288,195)，差值为 11/255。下面是重开复查的第 6 号样本。

![重开后重新采样，底行标出超过阈值的残差](worst.png)

按[透明度合成规范](https://www.w3.org/TR/compositing-1/#simplealphacompositing)将透明输出分别合成到纯黑和纯白。同时直接比较 alpha。任一通道绝对差大于 8/255，即计入该帧的超差像素并集。图中各格为便于阅读而缩放，计数始终使用校样的实际采样尺寸。所有姿态都需复查，单帧通过不能代表整段。

## 调用与边界

[逐项实测](results.json)中，初版 7 次 CLI 调用共输入 1,230 个 UTF-8 字节，输出 4,531 字节。o200k_base 分别为 371、1,470 Token。无需手动操作编辑器、展开源路径或完整工程。试放时完整报告为 12,200 字节、4,216 Token，短回执为 1,026 字节、335 Token。计量按脚本的短文件名计算紧凑参数 JSON、换行、标准输入和原始标准输出，不计图像本身与额外回归。共采 17 个姿态，规则使用 `"fps":8`，无需逐项填写时刻。

## 再修一次右侧斜边

红点都落在折角右侧斜边。通过 `points` 单独读取 `silk` 的 8 个节点，第 2 号节点与相邻两点共线。另存一个试验版本，在连续的直线上只删除这个中间节点，重新取同一姿态和同一局部镜头。新工程仍能由 `@textile` 找到接触条件。已有修补的轮廓经过二次编辑，如需移除原修补，应先撤销后续编辑。

```powershell
node studio/cli.mjs points .out/saved.json silk
'{"ops":[{"op":"path.deleteNode","id":"silk","segment":2}]}' | node studio/cli.mjs ai .out/saved.json do - --out .out/edge.json --brief
node studio/cli.mjs exposure .out/edge.json '@textile' --reference "$cloth/reference.json" --sheet .out/edge-check.png --sample 6 --metrics .out/edge-check.json --brief
```

第二次试验增加 3 次请求，合计输入 359 字节、105 Token，回执 1,763 字节、666 Token。其中 `points` 读取一条路径的节点，自身用了 432 个回执 Token。17 个姿态的局部超差全部归零，局部色差峰值为 7/255。另按 150×110 原尺寸导出并逐像素比对静止全图。第一版与输入完全一致，第二版改变了 19 个斜边像素，RGBA 单通道最大差值为 5/255，黑白底与 Alpha 的最大差值为 4/255。

**保留第一版修补。** 原要求为静止全图零变化。第二次试验保存在独立文件，并核对了撤销、重做和未涉及的绑定。若只看局部的超差总数，容易遗漏它对其他区域造成的影响。

## 复现及兼容复查

完整回归另测透明前件、旋转组、非默认参考姿态、局部网格、撤销重做和错误输出回滚。对已登记的[公开花袖原稿](../sobek-flower/README.md)，读取[待审工程](../contact-diagnosis/sobek-pending-contact.svgrig.json)内的 `'@cloth-contact'`，以登记的 256×256 镜头和 17 姿态做只读校样。这一步 1 次调用，输入 193 字节、58 Token，回执 957 字节、322 Token。1 秒时试放相较完整稿的超差从 1,297 降为 191 个像素，17 姿态总计从 7,937 降为 2,453 像素次。静止时试放与输入一致，两者相对独立完整稿均有 83 个超差像素。仍有可见残差，保留原有登记口径。 这里统计完整取景。原登记的接触区域、独立材质与边界检查另计。没有重写历史结果。

```powershell
python -B -X utf8 studio/test_exposure_proof.py .out/cloth-review
```

输出目录应为新路径。已有独立 tiktoken 环境且本机缓存了 o200k_base 时，可加 `--tokens`。校样命令和 Studio 运行都无需安装这个包。
