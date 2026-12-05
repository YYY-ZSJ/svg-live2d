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

## 来源与语义

- 论文作者发布的 See-through 整体系统还包含图层生成和补全。本实现运行其中的 SemanticSAM 19 类可见解析检查点。作者代码固定为 `fc4440db7c076518e313f378e28b1504e9886a95`，原文件和版权头保存在本机缓存 `official`，仓库的授权为 Apache 2.0。[论文](https://doi.org/10.1145/3799902.3811209) · [源码和授权](https://github.com/shitagaki-lab/see-through/tree/fc4440db7c076518e313f378e28b1504e9886a95)
- 权重固定为 `24yearsold/l2d_sam_iter2@0b0608310fb7a89e32ecd7397147a249540cf1e7`，SHA-256 为 `dda82b916f6c340bc5a6c3a077ff1214f9906906abe3707b1076d55b508f253f`。模型仓库自行提供 Apache 2.0 LICENSE 和 NOTICE，记载其由 SAM-HQ ViT-H 微调，并使用 Meta Segment Anything。启动时会再次验证二者。[模型文件](https://huggingface.co/24yearsold/l2d_sam_iter2/tree/0b0608310fb7a89e32ecd7397147a249540cf1e7) · [权重 NOTICE](https://huggingface.co/24yearsold/l2d_sam_iter2/blob/0b0608310fb7a89e32ecd7397147a249540cf1e7/NOTICE)
- 临时模型包仅装载解析所需模块。SAM 包入口略去自动掩码和交互预测器，训练辅助导入改为当前张量推理所需的最小函数。编码器、权重、掩码解码和缩放/归一化执行原作者代码。临时数据包含改动标记、LICENSE 及权重 NOTICE，退出时释放。[原始推理入口](https://github.com/shitagaki-lab/see-through/blob/fc4440db7c076518e313f378e28b1504e9886a95/inference/scripts/infer_sam.py)
- 备选 AnimeSeg 的代码 `8a7a6532e7f19ae9ca31f1ded2ca1db1b2322675` 与模型仓库 `c96402281c15e7761392012ec04f171ec884866f` 在核验时均未见授权条款，未下载其权重、未接入产品。[代码](https://github.com/suzukimain/AnimeSeg/tree/8a7a6532e7f19ae9ca31f1ded2ca1db1b2322675) · [模型卡](https://huggingface.co/suzukimain/AnimeSeg/tree/c96402281c15e7761392012ec04f171ec884866f)

解析器对 19 个部件分别输出分数。Studio 使用事先固定的粗材质映射：头发归 hair；头饰、眼镜、耳饰、颈饰和鞋归 accessory；脸、眼、耳、鼻和嘴归 face；颈部归 skin；上装、手套、下装和腿部衣物归 clothing；尾与翼归 body；泛化 objects 留作 unknown。没有裸臂、裸腿或背景的专有输出通道。源图每个可见件至少需要 6 个支持像素，且某材质占其全部可见像素 65% 以上；单像素的最高材质分值须大于零，并超过第二名至少 0.5。分数接近的像素、空判和完全被挡的源件保留未知状态。[作者标签定义](https://github.com/shitagaki-lab/see-through/blob/fc4440db7c076518e313f378e28b1504e9886a95/common/live2d/scrap_model.py)

源件投票、细标签与模型摘要写入候选文件。发区中的可见亮度轮廓和几何续接由项目现有发丝模块生成。跨遮挡线是候选，隐藏面的真实性和人工修正耗时仍待独立验证。首测还发现裸露皮肤会被归到衣物，长发即使选对源件，默认的外接框转轴也可能偏离发根。
