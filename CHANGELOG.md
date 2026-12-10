# Changelog

## 0.1.0

首个版本。

- 将选中文本、剪贴板内容或整个 JSON / JSONC 文件转换为 TypeScript 类型。
- 支持 JSONC 注释、单引号、无引号属性名、行尾逗号、`const` / `export default` / `as const` 包裹。
- 数组元素按字段合并，缺失字段自动可选。
- 保留注释并输出为 JSDoc / 行尾注释，可一键开关。
- 提供 `interface` / `type`、`export`、缩进、引号、分号、`readonly`、单数化、结构去重、输出模式等配置。
- 默认快捷键 `Ctrl+Alt+T` 与 `Ctrl+Alt+Shift+T`，支持自定义。
- 编辑器右键菜单、资源管理器右键菜单、命令面板与设置快捷入口。
