# 接续 Studio 研发

在仓库根目录先看 `git status --short --branch`，读取[总任务](docs/MASTER_TASK.md)、[功能矩阵](studio/功能矩阵.md)和[最近断点](studio/研发进度.md)。使用记录中的实际输入、固定版本和验证命令接续下一项。保全未提交工作。可逆实现决策按已授权范围推进，每次稳定增量更新实际结果、遗留问题和断点。

## 作品制作

由 AI 根据用户原话、已有工程和最新变更选择 CREATE、EDIT、MOTION、PREVIEW 或 RELEASE，允许组合。用户只查看效果时不发布。新建和返修遵循[技能入口](svg-live2d/SKILL.md)，已有工程先读状态或运行 [build.py](workflow/README.md) 的 auto。日常小改由单个智能体完成，优先查看局部关键帧和失败摘要，勿回传整份 SVG、逐帧报告或大段编码。保留原始母版与交付前的完整复核。
