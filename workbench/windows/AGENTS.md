# SVG Live2D Studio 工作区

本目录是 Windows 发行包。首次使用桌面、视频与校样功能前，用 `.\setup-windows.cmd --check` 检查组件。安装方法见 `setup-windows.md`。编辑和调试统一调用 `svg-live2d.cmd`，可直接读取 `.agents/skills/svg-live2d-studio/SKILL.md`。专业技能的完整脚本、资料和模板在 `Studio/source/` 的同名目录。只查相关小节，不把整套文件读进上下文。

- 先查看用户要求和最近生效的原稿。用 `.\svg-live2d.cmd skills 关键词 --json` 定位技能，用 `.\svg-live2d.cmd tools 关键词 --json` 找命令和手册。
- 在单独的作品目录保留原稿、版本与导出。已接入 `project.json` 的角色可先运行 `.\svg-live2d.cmd flow auto "用户原话" --project "作品目录"`，已交付的版本需要继续修改时先派生一次草稿。
- 由 AI 判断部件归属、材质、支点、遮挡和表演。先看关键姿态与异常，批量试算后局部修正，另存并重开。单独预览不交付。需要交付时完整核对动画、画幅和帧数。
- 只把已有授权的素材、模型、音轨和个人设定带入自己的工程。外部格式、摄像头和麦克风按用户的实际需求启用。
