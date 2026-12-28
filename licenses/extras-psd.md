# 离线分层 PSD 解码器

[离线资源](../runtime/psd/)来自本地已锁定的 ag-psd 34.2.8 安装目录。仅携带 Studio 的浏览器解码器和该编辑器实际读取的声明、版本数据。运行时不需要 npm，不加载远程脚本。可通过环境变量 SVG_STUDIO_PSD_ASSETS 或命令行 --assets 指定这一目录。

| 组件 | 许可与来源 |
| --- | --- |
| [ag-psd 34.2.8](https://registry.npmjs.org/ag-psd/-/ag-psd-34.2.8.tgz) | [原 MIT 许可及 pdf.js 归属声明](../runtime/psd/node_modules/ag-psd/LICENSE) |
| [base64-js 1.5.1](https://registry.npmjs.org/base64-js/-/base64-js-1.5.1.tgz) | [原 MIT 许可](../runtime/psd/node_modules/base64-js/LICENSE) |
| [pako 2.1.0](https://registry.npmjs.org/pako/-/pako-2.1.0.tgz) | [原 MIT 许可](../runtime/psd/node_modules/pako/LICENSE)和[原 Zlib 声明](extras-psd-Zlib.txt)，后者取自 pako/lib/zlib/inflate.js 的版权和许可头 |
| [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0.txt) | [许可全文](../runtime/psd/apache-2.0.txt)，与 ag-psd 中引用的 pdf.js 系数声明一起保留 |

[来源及摘要](extras-psd.lock.json)保留本地 package-lock.json 中的上游包地址与 npm 完整性字段，另列出本次实际携带文件的 SHA-256。浏览器解码脚本及 Apache 许可的 SHA-256 同时与 RC5 的 studio/psd-editor.mjs 固定值核对。[文件清单](extras-psd.sha256)以整套应用的根目录为相对起点。

