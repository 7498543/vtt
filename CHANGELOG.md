# Changelog

## 1.3.4

修复从数组里复制单个元素时，结尾多出的逗号导致无法解析。

- 选中 `{ ... },` 这类从数组里复制出来的元素时不再报错：结尾的逗号会被忽略。
- 只在逗号后面除了注释再无内容时才忽略；逗号后仍有内容（如粘贴了两个元素）依旧报错，不会被静默截断。
- 多个元素粘贴时的报错位置改为指向真正多余的值，不再提示“多余的内容 ‘,’”。
- 同时覆盖 TS 声明输入，`interface A { ... },` 也能正常转换。
- 新增 2 个尾逗号测试，测试总数 82。
- 英文文档移入 `docs/README.en.md`，并修正其中的相对链接。

## 1.3.3

支持选中内容本身就是 TypeScript 声明，并补充英文文档与项目说明。

- 新增“已是 TypeScript 也能转换”：选中 `interface` / `type` 声明触发转换不再报错，而是按当前设置重新排版。
- 保留声明信息：类型名、`<T, U>` 泛型参数、`extends` 基类、`readonly`、`?` 可选标记、方法签名、索引签名、成员上方注释（转为 JSDoc）与行尾注释。
- 类型表达式原样保留：联合类型、条件类型、字面量类型、函数类型、`Array<{ ... }>` 等不再被改写，只按 `vtt.quoteStyle` 调整字符串字面量的引号。
- 简单对象字面量成员仍走原有推断，可继续按 `vtt.extractNestedTypes` 拆出独立嵌套类型。
- 新增透传回退：映射类型（`[K in keyof T]`）、`declare` / `enum` / `class` / `namespace` 声明、以及多段声明无法安全改写时原样输出，不再抛出解析错误。
- `type` 别名输入中的 `extends` 输出为交叉类型 `Base & { ... }`，`interface` 输入保持 `extends Base`。
- 新增 `src/core/parser.ts` 的 TS 声明解析与 `passthroughDocument()`，`infer.ts` 新增逐字类型节点，`emit.ts` 新增泛型/继承与成员级修饰符渲染。
- 新增 10 个已有 TypeScript 输入的测试，测试总数 80。
- 新增英文文档，与中文 `README.md` 双向互链并保持配置表一致。
- 新增 `AGENTS.md`：目录职责、数据流、编码约束与改动同步清单；已加入 `.vscodeignore`，不随 VSIX 发布。

## 1.3.2

优化“转换到文件”的默认保存位置，默认生成 `.d.ts` 声明文件。

- 保存对话框默认文件名改为 `<类型名>.d.ts`，并增加“TypeScript 声明文件”过滤器。
- 默认目录按“当前目录是否已有 `.d.ts` → 逐级向上查找最近的 `.d.ts` 目录 → 最近 `tsconfig.json` 的 `compilerOptions.rootDir` → 当前目录”的顺序选择，不再直接把文件放到项目根目录。
- `tsconfig.json` 支持注释与尾逗号；向上查找不会越过 workspace 根目录。
- 新增 `src/fileTarget.ts` 及 9 个文件落点/JSONC 解析测试，测试总数 70。

## 1.3.1

优化快捷键与右键菜单体验。

- 快捷键改为一次三键组合，不再需要前缀连按：`Ctrl+Alt+T` 按设置转换、`Ctrl+Alt+1` 转换为 Type、`Ctrl+Alt+2` 转换为 Interface、`Ctrl+Alt+3` 保存到新文件、`Ctrl+Alt+4` 粘贴转换、`Ctrl+Alt+5` 自定义名称（macOS 将 Ctrl 换成 Cmd）。
- 右键菜单以 `VTT` 为一级菜单，所有功能都收进二级菜单，并补上“转换并保存到新文件”。
- README 快捷键表与自定义 `keybindings.json` 示例同步更新。

## 1.3.0

新增转换快捷键与右键菜单。

- 新增 `vtt.convertType` / `vtt.convertInterface`：无需改设置即可强制生成 `type` 或 `interface`。
- 新增 `vtt.convertNewFile`（`Ctrl+Alt+V` 后按 `N`）：转换并保存到新文件。
- 新增 `vtt.convertToFile`：从右键菜单“转换到文件…”。
- 新增 `vtt.convertClipboard` 快捷键：`Ctrl+Alt+V` 后按 `V`，粘贴剪贴板并在光标处转换。
- VTT 快捷键前缀为 `Ctrl+Alt+V`（macOS `Cmd+Alt+V`），再按 `T` / `I` / `N` / `V`；保留 `Ctrl+Alt+T` 作为“按设置转换”的单击快捷键。
- 编辑器右键菜单改为 `VTT` 子菜单，包含按设置转换、转换为 Type、转换为 Interface、转换到文件、转换当前 JSON 文件、粘贴转换与设置入口。
- README 同步补充快捷键、右键菜单与自定义键位示例。

## 1.2.1

统一使用 `vtt` 前缀，并补齐项目格式化配置。

- 许可证由 MIT 改为 BSD-3-Clause。
- 命令 ID 与设置键由 `toTs.*` 改为 `vtt.*`（破坏性变更，不保留兼容与别名）；升级后需同步更新自定义快捷键与 `settings.json` 中的旧设置。
- 引入 Prettier（`.prettierrc.json` / `.prettierignore`），新增 `npm run format`、`npm run format:check` 与 `npm run lint`，CI 增加格式校验。
- 新增 `.vscode/settings.json` 与 `.vscode/extensions.json`：保存时自动格式化、统一 LF 行尾与 2 空格缩进、推荐 Prettier 与 EditorConfig 扩展。
- 统一仓库文件格式与行尾，`package.json` 元数据按用途重新排序。

## 1.1.0

新增源命名、转换方式与保存位置偏好。

- 新增 `toTs.useSourceName`：选中内容有 `const user = ...`、`export const api = ...` 或裸赋值等命名时，优先把命名作为根类型名；只选中值时可从同一行/上一行推断变量名；无命名时回退到 `toTs.rootTypeName`。
- 新增 `toTs.conversionMode`：`replace` 用类型替换原数据；`addType` 保留原数据并在其后新增 TypeScript 类型。
- 新增 `toTs.saveLocation`：`current`（默认，写当前编辑器）、`chooseFile`（保存到选择的 `.ts` 文件）、`ask`（每次询问）。
- `replace` 模式在只选中 `const user = { ... }` 右侧值时，会替换整个赋值语句，避免生成悬空的 `const user =`。
- 剪贴板转换改为直接插入当前编辑器光标处；没有打开的编辑器时才新建文档。
- 支持 `const config: Config = { ... }` 等简单类型标注声明。
- 移除旧的 `toTs.outputMode`，由 `saveLocation` 与 `conversionMode` 替代；升级后请检查相关设置。
- 新增 5 项源命名测试，当前共 62 项测试。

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
