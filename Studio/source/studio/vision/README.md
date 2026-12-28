# 本地视觉权重

基础人体解析和姿态判断使用 CPU ONNX Runtime。用 Python 3.11 或更新版本安装此目录的 requirements.txt，并在执行 SVG 观察的环境安装 Playwright 和桌面 Chrome。权重的下载地址、固定版本和 SHA-256 见 weights.py。PUPPET_MODEL_DIR 可以指定本地权重目录。默认 Windows 目录为用户本地应用数据下的 PuppetParsing/weights。首次准备权重需要联网，缓存齐备后可离线分析。

```powershell
python -m pip install -r studio/vision/requirements.txt
python -X utf8 studio/vision/weights.py
```

基础识别执行 analyze 时可传 `--general`。需要头像专家时，在已安装 PyTorch 和 ONNX 的转换环境运行下列脚本。它核验公开源代码与训练权重，然后导出单一输出的 portrait.onnx。转换工具用于一次性准备模型，日常回放和编辑无需该工具。采样记录中的 `portraitExpert` 指明一次分析实际采用的配置。[转换脚本、固定代码版本与权重摘要](convert_portrait.py) · [全身和深度权重来源](weights.py) · [结构分析与运行示例](../structure.md)

```powershell
python -X utf8 studio/vision/convert_portrait.py
```
