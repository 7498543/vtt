# To TS · 选中即类型

把 **JSON / JSONC / JavaScript 对象字面量**一键转换成 TypeScript 类型。

支持选中文本、剪贴板、整个 JSON 文件三种入口；可保留注释、自动合并数组元素、按字段生成嵌套类型，并提供了可配置的快捷键与多种输出方式。

```jsonc
// 用户列表接口响应
{
  "code": 0, // 0 表示成功
  "data": {
    "items": [
      { "id": 1, "name": "Ada", "profile": { "avatar": "a.png", "bio": "hello" } },
      { "id": 2, "name": "Linus", "profile": { "avatar": "l.png" } }
    ]
  }
}
```

转换结果：

```ts
/** 用户列表接口响应 */
export interface Root {
  code: number; // 0 表示成功
  data: Data;
}

export interface Data {
  items: Item[];
}

export interface Item {
  id: number;
  name: string;
  profile: Profile;
}

export interface Profile {
  avatar: string;
  bio?: string;
}
```

## 功能

- **选中即转换**：在编辑器里选中 JSON，按 `Ctrl+Alt+T`（macOS 为 `Cmd+Alt+T`），结果直接替换选区。
- **剪贴板兜底**：没有选中内容时自动读取剪贴板；也可以使用独立的“从剪贴板转换”命令。
- **整文件转换**：在资源管理器中右键 `.json` / `.jsonc` 文件，或使用命令面板，把整个文件转换为新的 TypeScript 文档。
- **保留注释**：行注释、块注释、行尾注释会变成 JSDoc 或行尾注释；一条设置即可全部关闭。
- **智能推断**：嵌套对象自动命名；数组元素按字段合并，缺失字段自动标记为可选；混合数组生成联合类型。
- **命名友好**：`users` → `User[]`、`companies` → `Company[]`，支持中文等 Unicode 标识符；非法/保留字会自动修正。
- **完全可配置**：`interface` / `type`、`export`、缩进、引号、分号、`readonly`、数组单数化、结构去重、输出模式等。
- **快捷操作**：命令面板、编辑器右键菜单、资源管理器右键菜单、可自定义快捷键，以及一键切换“保留注释”。
- **零运行时依赖**：解析、推断、生成均为本地纯 TypeScript 实现，不访问网络。

## 安装

### 方式一：安装 VSIX

1. 在仓库的 `dist/` 目录下载（或自行构建）`to-ts-0.1.0.vsix`。
2. VS Code 中执行 `Extensions: Install from VSIX...`，选择该文件；或运行：

   ```bash
   code --install-extension to-ts-0.1.0.vsix
   ```

### 方式二：从源码调试

```bash
npm install
npm run compile
```

用 VS Code 打开本仓库，按 `F5` 启动“Extension Development Host”窗口，在新窗口里打开任意 JSON 文件即可体验。

## 使用

| 场景 | 操作 |
| --- | --- |
| 选中内容 → 替换为类型 | 选中文本后按 `Ctrl+Alt+T` / `Cmd+Alt+T` |
| 选中内容 → 自定义根类型名 | `Ctrl+Alt+Shift+T` / `Cmd+Alt+Shift+T` |
| 剪贴板 → 新文档 | 无选区时按 `Ctrl+Alt+T`，或执行“从剪贴板转换为 TypeScript 类型” |
| 整个 JSON 文件 → 新文档 | 编辑器右键“转换当前文件”，或资源管理器右键 `.json` 文件 |
| 切换保留注释 | 命令面板执行“切换是否保留注释” |
| 打开设置 / 配置快捷键 | 命令面板执行“打开 To TS 设置” / “配置 To TS 快捷键” |

所有命令都在命令面板中以 `To TS` 分类出现，例如：

- `To TS: 转换为 TypeScript 类型`
- `To TS: 转换为 TypeScript 类型（自定义名称）`
- `To TS: 从剪贴板转换为 TypeScript 类型`
- `To TS: 转换当前文件为 TypeScript 类型`

### 输出方式

`toTs.outputMode` 默认为 `auto`：

- 在 `.ts` / `.tsx` / `.js` / `.jsx` 中选中一段内容 → **替换选区**，并自动对齐缩进；
- 从 JSON 文件、剪贴板转换 → **新建无标题 TypeScript 文档**；
- 选择 `replaceSelection` / `insertAtCursor` / `newDocument` / `clipboard` 可以固定行为。

## 支持的输入

- 标准 JSON；
- JSONC：`//` 与 `/* */` 注释、行尾逗号；
- JavaScript 对象字面量：单引号 / 双引号 / 反引号字符串、无引号属性名、行尾逗号、数字键；
- 常见包裹写法：`const config = { ... }`、`let` / `var`、`export const config = ...`、`export default { ... }`、`as const`、末尾分号；
- 十六进制 / 二进制 / 八进制 / 科学计数法数字，`null`、`undefined`、`NaN`、`Infinity` 以及普通标识符（推断为 `unknown`）。

不支持 `const config: Config = { ... }` 这类带类型标注的声明——直接选中 `{ ... }` 部分即可。

## 配置

在 VS Code 设置中搜索 `To TS`，或修改 `settings.json`：

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `toTs.rootTypeName` | string | `Root` | 根类型名称，非法字符会自动修正为 PascalCase |
| `toTs.declarationKind` | `interface` \| `type` | `interface` | 对象类型使用 `interface` 还是 `type` 别名 |
| `toTs.exported` | boolean | `true` | 是否添加 `export` |
| `toTs.keepComments` | boolean | `true` | 保留注释并转换为 JSDoc / 行尾注释 |
| `toTs.indentSize` | number | `2` | 空格缩进宽度（0–8） |
| `toTs.useTabs` | boolean | `false` | 使用 Tab 缩进 |
| `toTs.semicolons` | boolean | `true` | 成员与类型别名是否以分号结尾 |
| `toTs.quoteStyle` | `double` \| `single` | `double` | 需要引号的属性名使用哪种引号 |
| `toTs.readonly` | boolean | `false` | 为所有字段添加 `readonly` |
| `toTs.optionalWhenMissing` | boolean | `true` | 合并数组对象时，缺失字段标记为可选 |
| `toTs.singularizeNames` | boolean | `true` | 数组元素类型使用单数名（`users` → `User`） |
| `toTs.dedupeTypes` | boolean | `true` | 结构完全相同的类型复用同一个声明 |
| `toTs.outputMode` | 枚举 | `auto` | 输出位置，见上文 |
| `toTs.clipboardFallback` | boolean | `true` | 没有选区时自动读取剪贴板 |

示例 `settings.json`：

```json
{
  "toTs.rootTypeName": "ApiResponse",
  "toTs.declarationKind": "type",
  "toTs.keepComments": false,
  "toTs.readonly": true,
  "toTs.useTabs": true,
  "toTs.outputMode": "newDocument"
}
```

### 自定义快捷键

1. 打开命令面板，执行 `To TS: 配置 To TS 快捷键`；
2. 或直接编辑 `keybindings.json`：

```json
[
  {
    "key": "ctrl+alt+t",
    "command": "toTs.convert",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+shift+t",
    "command": "toTs.convertWithName",
    "when": "editorFocus"
  }
]
```

## 注释规则

- 成员上方的行注释 / 块注释 → 成员上方的 `/** ... */`；
- 成员同一行的行尾注释 → 同一行的 `// ...`；
- 多行行尾注释 → 提升为成员上方的多行 JSDoc；
- 根值之前的注释 → 根类型的 JSDoc；
- JSDoc 中的 `*/` 会被转义为 `*\/`，避免破坏注释。

关闭 `toTs.keepComments` 后所有注释都不会出现在结果中。

## 开发

```bash
npm install          # 安装开发依赖
npm run compile      # 编译到 out/
npm run watch        # 监听编译
npm run typecheck    # 仅做类型检查
npm test             # node:test 单元测试（40 项）
npm run vsix         # 打包 dist/to-ts-0.1.0.vsix
```

目录结构：

```text
src/
  extension.ts        VS Code 命令、输入输出、剪贴板与编辑器集成
  config.ts           读取 VS Code 配置
  core/
    parser.ts         JSON / JSONC / JS 对象字面量解析器（保留注释）
    infer.ts          类型推断与数组合并
    naming.ts         类型名、单数化、属性名转义
    emit.ts           生成 interface / type 文本
    convert.ts        组合入口
  test/convert.test.ts
examples/             可直接试用的示例
```

## 已知限制

- 不支持带 TypeScript 类型标注的 `const` 声明，请只选中右侧的对象字面量；
- 数组中元素的注释目前不会保留；
- `dedupeTypes` 开启时，结构相同但注释不同的类型会复用第一个声明（需要保留各自注释时可关闭该选项）；
- 超大输入（> 8 MB）会被拒绝，避免编辑器卡顿。

## 隐私

插件完全在本地运行，不收集、不上传任何内容，也不发起网络请求。

## License

[MIT](LICENSE)
