# Changelog

## 1.0.0

VTT 首个正式发布版本。

- 插件更名为 **VTT**，扩展 ID 变为 `qy.vtt`。
- 命令分类、命令面板标题、设置界面与提示信息统一使用 VTT 品牌。
- 为兼容旧配置与自定义快捷键，`toTs.*` 命令 ID 与设置键保持不变。
- 完整包含数组写法（`T[]` / `Array<T>`）、嵌套类型拆出/内联、注释保留与注释枚举推演能力。

## 0.2.0

新增偏好设置与注释枚举推演。

- 新增 `toTs.arrayStyle`：数组可输出为 `T[]` 或 `Array<T>`。
- 新增 `toTs.extractNestedTypes`：嵌套对象/数组元素可拆成独立类型，或内联保留在字段结构中。
- 新增 `toTs.enumStyle`：注释中的枚举声明可生成 `enum` 或字面量联合类型。
- 支持从字段注释推演枚举：`// 枚举: active | inactive`、`// enum Status { Active = "active" }`、`0=Off` 等写法；数组字段自动单数化命名。
- 关闭 `keepComments` 时不再输出注释，但仍会读取注释中的枚举声明。
- 新增 17 项测试，覆盖数组风格、嵌套内联与枚举推演。

## 0.1.0

首个版本。

- 将选中文本、剪贴板内容或整个 JSON / JSONC 文件转换为 TypeScript 类型。
- 支持 JSONC 注释、单引号、无引号属性名、行尾逗号、`const` / `export default` / `as const` 包裹。
- 数组元素按字段合并，缺失字段自动可选。
- 保留注释并输出为 JSDoc / 行尾注释，可一键开关。
- 提供 `interface` / `type`、`export`、缩进、引号、分号、`readonly`、单数化、结构去重、输出模式等配置。
- 默认快捷键 `Ctrl+Alt+T` 与 `Ctrl+Alt+Shift+T`，支持自定义。
- 编辑器右键菜单、资源管理器右键菜单、命令面板与设置快捷入口。
