# 动漫立绘的可见材质解析

本机服务可用 See-through 的 19 类部件解析器分析 SVG 的静止画面，也可以分析平面图片，重建可编辑的 SVG 区域。Studio 的「结构分析与局部确认」保留原绘图 ID、像素投票和候选来源，作者可以修改归属、选择转轴、预览绑定和撤销。原生 SVG 中的曲线、填充、描边和分组由原文档保存。[独立作者首测](examples/holdout/anime-parser-2/first-pass/README.md) · [已见五位作者复核](structure-evidence/anime-see-through/cohort-5/README.md)

## 初始化离线环境

下面是 Windows、Python 3.12、Node 22 以上、已安装 Chrome 时的实测配置。运行时使用 CPU、六个或更少的 Torch 线程和 float32。单个 1,294,766,917 字节的检查点必须完整下载。缓存中的解析源码、许可和权重逐文件校验。若启用下载，程序在写入正式文件前检查磁盘空间、文件长度及 SHA-256。发行包只携带清单和加载代码。[固定文件清单](vision/anime-see-through.json)

```powershell
$animeDir = Join-Path $env:LOCALAPPDATA 'PuppetParsing/anime'
$animePython = Join-Path $animeDir 'venv/Scripts/python.exe'
uv venv --python 3.12 (Join-Path $animeDir 'venv')
uv pip install --python $animePython --index-url https://download.pytorch.org/whl/cpu torch==2.6.0+cpu torchvision==0.21.0+cpu
uv pip install --python $animePython numpy==2.2.6 pillow==12.1.1 einops==0.8.1 opencv-python-headless==4.12.0.88 playwright==1.58.0
$env:SVG_STUDIO_ANIME_PYTHON = $animePython
& $animePython -B -X utf8 studio/vision_anime_assets.py --fetch
& $animePython -B -X utf8 studio/vision_anime_assets.py
```

若缓存另放磁盘，在下载、验证和启动 Studio 的同一环境设置 `PUPPET_ANIME_DIR`。未配置 `SVG_STUDIO_ANIME_PYTHON` 时，服务入口使用 `PYTHON` 或 `python`；解析子进程优先查找缓存中的 `venv`，其次使用执行该脚本的解释器。服务解释器还要能导入 Pillow、NumPy、OpenCV 和 Playwright。可用 `CHROME` 指定本机 Chromium 可执行文件。

## 使用已有 SVG

在仓库根目录运行。保存后的项目可以直接用作输入。实时服务默认分析当前工程的静止 SVG，已有图中的外部资源需随工程保存。

```powershell
python -B -X utf8 studio/import_svg.py studio/examples/holdout/cohort-5/allorge/Chibi_boy01.svg chibi.svgrig.json
node studio/cli.mjs analyze-anime chibi.svgrig.json chibi-candidates.json --side 640
node studio/cli.mjs serve chibi.svgrig.json 4173
```

打开本机地址，在「结构分析与局部确认」点击「用动漫专用模型分析」。选择部件后可以检查归属、记录确认依据，选择「预览绑定」或「应用绑定」。脚本可向本机 `/api/command` POST `{"op":"structure.animeVision","expectRevision":0}`，按实际工程修订号填写；响应只包含候选。要写入工程，使用普通的 `structure.import` 命令。来源指纹或修订号已改变时需要重新分析。局部确认、绑定、动画和撤销都走统一文档历史。

## 平面图片和命令行确认

输入 PNG、JPEG 或 WebP 时给出两个输出文件。重建工程会把可见像素按材质和色板矢量化为独立 SVG 组和路径。分析分辨率影响几何边界和复杂度。小图的像素阶梯、颜色量化与缺少原画分组会保留在结果中。未显露的衣片、皮肤和背面几何仍是未知。

```powershell
node studio/cli.mjs analyze-anime drawing.png drawing-candidates.json --raster-project drawing.svgrig.json --side 640
node -e "const fs=require('node:fs'); const v=JSON.parse(fs.readFileSync('drawing-candidates.json','utf8')); fs.writeFileSync('import-candidate.json',JSON.stringify({op:'structure.import',value:v}));"
node studio/cli.mjs apply drawing.svgrig.json import-candidate.json
node studio/cli.mjs pack drawing.svgrig.json drawing-editor.html editor
```

候选文件的 `parts[].id` 与 `targets` 对应重建工程中的实际 SVG 组。可以在同一工程执行 `structure.confirm`，提供 `value.kind` 与可选的 `value.axis`，再用 `structure.bind` 和源件 ID 生成控制、参数和绑定。若源对象已有可复用中线，可以在界面中改选曲线绑定。

对白底解析得到的类别，重建器使用 EXIF 校正后采样的原素材颜色和 8 位 alpha 生成路径。透明处保留为空，半透明路径带有可编辑的填充透明度。颜色仍采用 64 色近似，缩放会改变取样边界。[原图与重建回放](examples/holdout/raster-evidence/rgba/README.md)

## 来源与语义

- 论文作者发布的 See-through 整体系统还包含图层生成和补全。本实现运行其中的 SemanticSAM 19 类可见解析检查点。作者代码固定为 `fc4440db7c076518e313f378e28b1504e9886a95`，原文件和版权头保存在本机缓存 `official`，仓库的授权为 Apache 2.0。[论文](https://doi.org/10.1145/3799902.3811209) · [源码和授权](https://github.com/shitagaki-lab/see-through/tree/fc4440db7c076518e313f378e28b1504e9886a95)
- 权重固定为 `24yearsold/l2d_sam_iter2@0b0608310fb7a89e32ecd7397147a249540cf1e7`，SHA-256 为 `dda82b916f6c340bc5a6c3a077ff1214f9906906abe3707b1076d55b508f253f`。模型仓库自行提供 Apache 2.0 LICENSE 和 NOTICE，记载其由 SAM-HQ ViT-H 微调，并使用 Meta Segment Anything。启动时会再次验证二者。[模型文件](https://huggingface.co/24yearsold/l2d_sam_iter2/tree/0b0608310fb7a89e32ecd7397147a249540cf1e7) · [权重 NOTICE](https://huggingface.co/24yearsold/l2d_sam_iter2/blob/0b0608310fb7a89e32ecd7397147a249540cf1e7/NOTICE)
- 临时模型包仅装载解析所需模块。SAM 包入口略去自动掩码和交互预测器，训练辅助导入改为当前张量推理所需的最小函数。编码器、权重、掩码解码和缩放/归一化执行原作者代码。临时数据包含改动标记、LICENSE 及权重 NOTICE，退出时释放。[原始推理入口](https://github.com/shitagaki-lab/see-through/blob/fc4440db7c076518e313f378e28b1504e9886a95/inference/scripts/infer_sam.py)
- 备选 AnimeSeg 的代码 `8a7a6532e7f19ae9ca31f1ded2ca1db1b2322675` 与模型仓库 `c96402281c15e7761392012ec04f171ec884866f` 在核验时均未见授权条款，未下载其权重、未接入产品。[代码](https://github.com/suzukimain/AnimeSeg/tree/8a7a6532e7f19ae9ca31f1ded2ca1db1b2322675) · [模型卡](https://huggingface.co/suzukimain/AnimeSeg/tree/c96402281c15e7761392012ec04f171ec884866f)

解析器对 19 个部件分别输出分数。Studio 将头发映射为 hair，头饰、眼镜、耳饰、颈饰和鞋映射为 accessory，脸、眼、耳、鼻和嘴映射为 face，颈部映射为 skin。上装、手套、下装和腿部衣物归 clothing，尾与翼归 body，泛化 objects 留作 unknown。模型缺少裸臂、裸腿或背景的专有输出通道。源图每个可见件至少需要 6 个支持像素，且某材质占其全部可见像素 65% 以上。单像素的最高材质分值须大于零，并超过第二名至少 0.5。分数接近的像素、空判和完全被挡的源件保留未知状态。[作者标签定义](https://github.com/shitagaki-lab/see-through/blob/fc4440db7c076518e313f378e28b1504e9886a95/common/live2d/scrap_model.py)

源件投票、细标签与模型摘要写入候选文件。发区中的可见亮度轮廓和几何续接由项目现有发丝模块生成。跨遮挡线是候选，隐藏面的真实性和人工修正耗时仍待独立验证。首测还发现裸露皮肤会被归到衣物，长发即使选对源件，默认的外接框转轴也可能偏离发根。

## 检查手脚材质与下垂部件的摆轴

将专用动漫候选导入工程后，结构面板会显示「复核肢体材质和局部摆轴」。点击复核会比较源件实色、可见肢体掩码和已缓存的独立自然人分类结果。原始分类、复核建议、当前已确认值和依据可以并排检查。遇到贴近脸部画色的鞋或面料时可以保留未知。不安装第二模型时仍可执行实色审查，无法交叉支持的裸肤建议会保留未知。[开发集上的误判与拒判](structure-evidence/anime-see-through/limb-motion-review/README.md)

选中绘图后展开「在原画上拖选动作范围」，在静止原画上拖出矩形。需要其他方向时切换为「从根向梢」再拖一次。也可以直接输入静止 SVG 中的左、上、右、下坐标。若根端和梢端截面有充分可见绘图，复核会产生候选轴。过宽、多束或采样不足会显示拒判原因。在「转轴」选中 `visible-motion-window-terminal-sections` 并点击「确认归属」后，绑定会使用该轴。历史记录能撤回材质与轴的变更。[原画拖选示例](structure-evidence/anime-see-through/review-editor/drag-window.png)

以下命令展示 wuhon 开发回归中的原始用户坐标。实时服务可用 `structure.animeRefine`，可选字段 `part`、`region`、`direction` 与 CLI 一致，`withoutExpert:true` 关闭第二模型。只读服务返回候选，写入继续使用 `structure.import`。从照片重建的工程要先对该矢量工程重新跑一次动漫解析，使两次复核的 RGB 和绘图指纹一致。独立专家运行在普通 `PYTHON` 环境，离线缺少依赖时会在结果中写明情况。

```powershell
node studio/cli.mjs review-anime wuhon.svgrig.json local-review.json --part path2991 --region 372.86854 277.88939 466.49632 470.27436 --direction 0 1
node studio/cli.mjs review-anime wuhon.svgrig.json paint-only.json --without-expert
```

如果已保存同一源指纹、同一 RGB 的自然人 `material-consensus` 候选，CLI 的 `--expert-file prior-candidates.json` 可以复用它。每个判断的原始投票、复核条件、先前分类和可见画色来源保存在 `parts[].materialReview`。视窗截面只是可见动作中的转轴假设。[可重开的确认示例](structure-evidence/anime-see-through/review-editor/README.md)

## 将独立原画笔触接到同一块表面

已绑定填色后，在「结构分析与局部确认」展开「让原画线稿随填色运动」，输入填色路径 ID 或从画布选取。点击「测量邻近笔触」会在本机按源绘制件测量边缘贡献。界面会区别整条可选的细线、还需要局部复核的笔触、共同覆盖同一区域的同色填料，以及证据不足的宽面。选中绘片、填写依据，即可预览或应用。需要避开耳朵、袖缝或选择超出填色的梢端时，在原画上依次点击圈选，并启用「采用圈内整段笔触」。离线 HTML 可读入 CLI 生成的测量 JSON。[两个真实角色的四条件回放](structure-evidence/anime-see-through/ink-companions/README.md)

```powershell
node studio/cli.mjs ink-companions actor.svgrig.json ink.json --owner hair
node studio/cli.mjs ink-companions actor.svgrig.json ink-local.json --owner hair --target outline --polygon '[[40,14],[83,14],[83,140],[40,140]]' --use-drawn-region
```

读取测量 JSON 后调用 `structure.bindInk`。主体来自测量的 `owner`，`selections` 提供已核对的 `target` 和 `whole` 或 `local`。实时服务同样提供 `structure.inkMeasure`。通过 `structure.unbindInk` 传入 `rig.inkBindings` 中的连接 ID 可以解除连接。源画、编辑坐标或资源改变后需要重新测量。测量默认长边 768 px，候选限制为一个区域内 72 个绘片，复杂场景可用 `--target` 指定候选。

```powershell
$measure = Get-Content -Raw -Encoding utf8 ink-local.json | ConvertFrom-Json
$op = @{op='structure.bindInk';evidence=$measure;selections=@(@{target='outline';mode='local'});note='该段为发束外缘，袖缝在选区之外'}
$op | ConvertTo-Json -Depth 32 -Compress | node studio/cli.mjs apply actor.svgrig.json -
```

局部连接在 SVG 内保留原路径和可编辑的选区路径，运行时按实际位移切换完整原件和两块互补裁剪。刚性连接引用主体的当前权重，曲线与加权网格使用同一材质映射。浏览器按 SVG 的 `use` 和 `clipPath` 执行原画实例及其剪裁。滤镜、混合模式、既有外部实例引用和分辨率不足的细线会限制归属判断。局部选区的单位是静止 SVG 坐标，条件变化后可重新测量并连接。[SVG 2 实例与样式](https://www.w3.org/TR/SVG2/struct.html#UseElement) · [CSS Masking 的裁剪定义](https://www.w3.org/TR/css-masking-1/#the-clip-path)

## 复核可见鞋面

在结构面板中生成当前 SVG 的候选，再点“复核可见鞋面”。命令行可用 `node studio/cli.mjs review-footwear actor.svgrig.json shoes.json`，实时服务提供 `structure.footwearReview`。看到明确侧别后，可在“转轴”选择 `predicted-foot-ankle`，对照原画确认再绑定。两只鞋合画在同一绘片或鞋侧证据冲突时，检查会保留材质判断和待确认原因。仅安装已校验的本地自然人 ATR/RTMPose 研究权重即可运行；动漫 19 类候选也可作为上游。

[已有两幅图的开发回归与可编辑工程](structure-evidence/anime-see-through/footwear-context/README.md) · [四个独立来源的首次结果、袜与裸足错误及两幅循环回放](examples/holdout/footwear-context/first-pass/README.md)
