---
name: svg-live2d-studio
description: 用 SVG Live2D Studio 处理 SVG、角色或分场。按意图找专项技能，在副本上批量试算、核对关键姿态和导出。
---

# SVG Live2D Studio

命令从含 `svg-live2d.cmd` 的套件根调用。随包安装时从技能目录上溯三级即到。复制到其他工程后，先找到用户指定的套件路径，在命令前使用完整路径。不要把工作文件写进套件资源目录。

## 从需求到小范围操作

- 先用 `.\svg-live2d.cmd skills --notes 关键词 --json` 查相关制作摘记，确认用户提供的工程与版本。
- 已有 `project.json` 工程先用 `.\svg-live2d.cmd flow auto "用户原话" --project "目录"` 查看版本和建议。已发布稿要修改时，在同一工程执行一次 `flow fork --project "目录"`。需要局部图可用 `flow preview --crop 20 12 60 68 --project "目录"`，四个数依次是左、上、宽、高的百分比。
- 独立 SVG、.svgrig.json 或分场用 `.\svg-live2d.cmd make "原稿" --out "新目录"` 得到校样与编辑副本。只读新目录的 `打开.json` 获得相对路径。纯矢量角色使用 `flow` 管理，分场用 `studio scene` 与 `studio scene-render`。只要求预览时不加 `--release`。
- 分场只查镜头数量、起点和重叠时，用 `'{"source":"校样/project.scene.json"}' | .\svg-live2d.cmd studio scene-plan -`。输入文件按实际路径替换。若命令环境不保留中文标准输入，用 UTF-8 请求文件替代 `-`。
- 原画、手势、衣装或召唤镜头，用 `.\svg-live2d.cmd skills "关键词" --json` 找匹配技能，再读返回的入口。按问题查做法用 `skills --notes 袖口 --json`，查资料用 `skills --refs 蒙皮 --json`，按需加 `--limit 3`。另存技能用 `skills export svg-live2d-hands svg-live2d-garments --out "接入技能"`，按任务选 ID。找单个工具用 `.\svg-live2d.cmd tools "关键词" --json`。普通图片需要先按原画拆分和补画，分层 PSD 用 `studio psd`。
- 看原画，判断支点、遮挡和动作。用 `.\svg-live2d.cmd ai 工程.json` 查修订号，再按需要查 `find` 或 `see`。搜索多项帮助可用 `ai help --find "拆片+单眼眨眼+保护前后"`。只读取相关对象和异常。
- 用 `ai 工程.json do 方案.json --brief` 试算，检查目标时刻和前后姿态。局部改动带上修订号、保护范围和预期。保留原稿，验收后再加 `--out 新工程.json`。用 `ai 新工程.json see --audit --sheet 对照.png --report 核验.json --brief` 重开校对，必要时在副本用 `studio undo` 和 `studio redo` 验证可逆。
- 要求出片时核对整个动作、实际帧数、透明边缘和声音。报告改了什么、输出位置和还未验证的部分。阅读 `Studio/source/studio/AI制作.md` 的相关小节即可。设备、外部服务与对外发布沿用用户本次授权。
