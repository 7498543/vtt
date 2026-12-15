# VTT · 选中即类型

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

中文 · [English](./docs/README.en.md)

把 **JSON / JSONC / JavaScript 对象字面量**一键转换成 TypeScript 类型。

支持选中文本、剪贴板、整个 JSON 文件三种入口；可保留注释、自动合并数组元素、按字段生成嵌套类型，并提供了可配置的快捷键、数组写法、嵌套类型拆出方式、注释开关、源命名、替换/新增类型与保存位置。注释中的枚举声明也能直接推演成 `enum` 或字面量联合类型。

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

- **选中即转换**：在编辑器里选中 JSON，按 `Ctrl+Alt+T`（macOS 为 `Cmd+Alt+T`），结果按偏好在原位置替换数据，或保留原数据并追加类型。
- **剪贴板直达光标**：没有选中内容时自动读取剪贴板，并插入当前编辑器的光标处；也可以使用独立的“从剪贴板转换”命令。
- **源命名优先**：`const user = { ... }` 会生成 `User`；只选中右侧的值时也会读取同一行（或上一行）的命名。没有命名时回退到 `vtt.rootTypeName`。
- **整文件转换**：在资源管理器中右键 `.json` / `.jsonc` 文件，或使用命令面板，把整个文件转换为新的 TypeScript 文档。
- **保留注释**：行注释、块注释、行尾注释会变成 JSDoc 或行尾注释；一条设置即可全部关闭。
- **智能推断**：嵌套对象自动命名；数组元素按字段合并，缺失字段自动标记为可选；混合数组生成联合类型。
- **注释枚举推演**：注释里写 `枚举: active | inactive`、`enum Status { Active = "active" }` 等声明，字段会直接使用生成的 `enum`（或字面量联合类型）。
- **命名友好**：`users` → `User[]`、`companies` → `Company[]`，支持中文等 Unicode 标识符；非法/保留字会自动修正。
- **数组写法可选**：按偏好输出 `string[]` 或 `Array<string>`，联合元素自动加括号。
- **嵌套类型可选**：嵌套对象 / 数组元素可以拆成独立命名类型，也可以内联保留在字段结构中。
- **注释开关**：`vtt.keepComments` 一键控制是否输出 JSDoc / 行尾注释；关闭后仍会读取注释中的枚举声明。
- **转换方式可选**：用类型替换原数据，或保留原数据并在其后新增类型。
- **保存位置可选**：写入当前编辑器、保存到选择的 `.ts` / `.d.ts` 文件，或每次转换时询问；保存对话框默认使用 `.d.ts`，并优先放在已有声明文件的目录，不再直接丢到项目根目录。
- **完全可配置**：`interface` / `type`、`export`、缩进、引号、分号、`readonly`、数组单数化、结构去重、枚举风格、源命名和保存位置等。
- **快捷操作**：命令面板、编辑器右键菜单、资源管理器右键菜单、可自定义快捷键，以及一键切换“保留注释”。

## 安装

### 方式一：安装 VSIX

1. 在仓库根目录运行 `npm install && npm run vsix`，生成 `dist/vtt-1.3.3.vsix`。
2. VS Code 中执行 `Extensions: Install from VSIX...`，选择该文件；或运行：

   ```bash
   code --install-extension dist/vtt-1.3.3.vsix
   ```

## 使用

| 场景                              | 操作                                                              |
| --------------------------------- | ----------------------------------------------------------------- |
| 选中内容 → 按设置转换             | `Ctrl+Alt+T` / `Cmd+Alt+T`，方式由 `vtt.conversionMode` 决定      |
| 选中内容 → 强制转换为 `type`      | `Ctrl+Alt+1` / `Cmd+Alt+1`，或右键 `VTT` → “转换为 Type”          |
| 选中内容 → 强制转换为 `interface` | `Ctrl+Alt+2` / `Cmd+Alt+2`，或右键 `VTT` → “转换为 Interface”     |
| 选中内容 → 自定义根类型名         | `Ctrl+Alt+5` / `Cmd+Alt+5`                                        |
| 选中内容 → 保存到新文件           | `Ctrl+Alt+3` / `Cmd+Alt+3`，或右键 `VTT` → “转换并保存到新文件”   |
| 剪贴板 / 无选区 → 光标处插入      | `Ctrl+Alt+4` / `Cmd+Alt+4`，或右键 `VTT` → “从剪贴板转换（粘贴）” |
| 整个 JSON 文件 → 新文档           | 编辑器右键 `VTT` → “转换当前文件”，或资源管理器右键 `.json` 文件  |
| 切换保留注释                      | 命令面板执行“切换是否保留注释”                                    |
| 打开设置 / 配置快捷键             | 命令面板执行“打开 VTT 设置” / “配置 VTT 快捷键”                   |

> 所有快捷键都是一次三键组合，不需要再按第二下；`Ctrl+Alt+T` 仍是“按设置转换”。若与其它扩展冲突，可在“配置 VTT 快捷键”中改写。

所有命令都在命令面板中以 `VTT` 分类出现，例如：

- `VTT: 转换为 TypeScript 类型（按设置）`
- `VTT: 转换为 Type`
- `VTT: 转换为 Interface`
- `VTT: 转换为 TypeScript 类型（自定义名称）`
- `VTT: 转换并保存到新文件`
- `VTT: 转换到文件…`
- `VTT: 从剪贴板转换（粘贴）`
- `VTT: 转换当前文件为 TypeScript 类型`

编辑器中右键打开一级菜单 `VTT`，所有功能都在二级菜单中：按设置转换、转换为 Type、转换为 Interface、自定义名称、保存到新文件、转换到文件、转换整个 JSON 文件、粘贴转换、切换注释与设置入口。资源管理器中的 `.json` / `.jsonc` 文件也有“转换当前文件”。

### 保存位置与转换方式

`vtt.saveLocation` 默认为 `current`：

- `current`：写入当前编辑器。选中内容按 `vtt.conversionMode` 替换或追加；剪贴板内容插入光标处；没有可用编辑器时新建 TypeScript 文档。
- `chooseFile`：每次转换弹出保存对话框，选择或新建一个 `.ts` / `.d.ts` 文件保存生成结果；默认位置与文件名见下一节。
- `ask`：每次转换弹出一个选择框，在“当前编辑器”和“选择文件”之间选择。

`vtt.conversionMode` 默认为 `replace`：

- `replace`：用生成的类型替换选中的原始数据；如果只选中了 `const user = { ... }` 右侧的值，会替换整个赋值语句，避免留下悬空的 `const user =`；
- `addType`：保留选中的原始数据，并在其后新增生成的类型（适合“先留一份样例数据”）。

从剪贴板转换时忽略 `addType`：结果直接插入鼠标/光标当前所在位置。

### 选择文件时默认保存到哪里（1.3.2 起）

`chooseFile` / `ask` 的保存对话框默认文件名是 `<类型名>.d.ts`，目录按以下顺序选择：

1. 当前活动文件所在目录：如果这个目录里已经有任意 `*.d.ts` 文件，就直接使用；
2. 从当前目录逐级向 workspace 根目录查找，使用最近一个包含 `*.d.ts` 文件的目录（不会越出 workspace）；
3. 如果仍未找到，读取最近 `tsconfig.json` 的 `compilerOptions.rootDir`，把默认位置放到这个根源码目录；
4. 以上都没有时，回退到当前活动文件所在目录。

因此不会再默认把 `Root.d.ts` 放到项目根目录。你仍可在保存对话框里改选其他位置；`*.d.ts` 过滤器和 `.ts` 过滤器都可用。

## 支持的输入

- 标准 JSON；
- JSONC：`//` 与 `/* */` 注释、行尾逗号；
- JavaScript 对象字面量：单引号 / 双引号 / 反引号字符串、无引号属性名、行尾逗号、数字键；
- 常见包裹写法：`const config = { ... }`、`let` / `var`、`export const config = ...`、`export default { ... }`、`as const`、末尾分号；
- 带简单类型标注的声明，如 `const config: Config = { ... }`；也可以只选中右侧的值，类型名会自动取自同一行或上一行的变量名；
- 已经是 TypeScript 的声明：`interface` / `type` 会按当前设置重新排版并保留名称、泛型参数、`extends`、`readonly`、`?`、方法签名与索引签名，类型表达式原样保留；映射类型、`enum`、`class`、多段声明等无法安全改写的写法会原样输出，不再报错；
- 十六进制 / 二进制 / 八进制 / 科学计数法数字，`null`、`undefined`、`NaN`、`Infinity` 以及普通标识符（推断为 `unknown`）。

有命名时根类型名直接使用该名称（例如 `const user = ...` → `User`）；没有命名时使用 `vtt.rootTypeName`。关闭 `vtt.useSourceName` 可强制使用根类型名。

## 配置

在 VS Code 设置中搜索 `VTT`，或修改 `settings.json`：

> 1.2.1 起命令 ID 与设置键统一使用 `vtt.` 前缀，不再兼容旧版 `toTs.*` 配置；升级后请同步更新自定义快捷键与 `settings.json`。

| 配置项                    | 类型                               | 默认值      | 说明                                                     |
| ------------------------- | ---------------------------------- | ----------- | -------------------------------------------------------- |
| `vtt.rootTypeName`        | string                             | `Root`      | 没有从选中内容识别到名称时使用的根类型名称               |
| `vtt.useSourceName`       | boolean                            | `true`      | 有 `const user = ...` 等命名时，优先用该名称作为根类型名 |
| `vtt.declarationKind`     | `interface` \| `type`              | `interface` | 对象类型使用 `interface` 还是 `type` 别名                |
| `vtt.exported`            | boolean                            | `true`      | 是否添加 `export`                                        |
| `vtt.keepComments`        | boolean                            | `true`      | 保留注释并转换为 JSDoc / 行尾注释                        |
| `vtt.indentSize`          | number                             | `2`         | 空格缩进宽度（0–8）                                      |
| `vtt.useTabs`             | boolean                            | `false`     | 使用 Tab 缩进                                            |
| `vtt.semicolons`          | boolean                            | `true`      | 成员与类型别名是否以分号结尾                             |
| `vtt.quoteStyle`          | `double` \| `single`               | `double`    | 需要引号的属性名使用哪种引号                             |
| `vtt.readonly`            | boolean                            | `false`     | 为所有字段添加 `readonly`                                |
| `vtt.optionalWhenMissing` | boolean                            | `true`      | 合并数组对象时，缺失字段标记为可选                       |
| `vtt.singularizeNames`    | boolean                            | `true`      | 数组元素类型使用单数名（`users` → `User`）               |
| `vtt.dedupeTypes`         | boolean                            | `true`      | 结构完全相同的类型复用同一个声明                         |
| `vtt.arrayStyle`          | `bracket` \| `generic`             | `bracket`   | 数组写成 `T[]` 还是 `Array<T>`                           |
| `vtt.extractNestedTypes`  | boolean                            | `true`      | 嵌套对象/数组元素拆成独立类型；关闭则内联                |
| `vtt.enumStyle`           | `enum` \| `union`                  | `enum`      | 注释枚举推演为 `enum` 还是字面量联合类型                 |
| `vtt.conversionMode`      | `replace` \| `addType`             | `replace`   | 替换原数据，或保留原数据并新增类型                       |
| `vtt.saveLocation`        | `current` \| `chooseFile` \| `ask` | `current`   | 保存到当前编辑器、选择文件（默认 .d.ts），或每次询问     |
| `vtt.clipboardFallback`   | boolean                            | `true`      | 没有选区时读取剪贴板并插入光标处                         |

示例 `settings.json`：

```json
{
  "vtt.rootTypeName": "ApiResponse",
  "vtt.declarationKind": "type",
  "vtt.keepComments": false,
  "vtt.readonly": true,
  "vtt.useTabs": true,
  "vtt.arrayStyle": "generic",
  "vtt.extractNestedTypes": false,
  "vtt.enumStyle": "union",
  "vtt.conversionMode": "addType",
  "vtt.saveLocation": "current"
}
```

### 自定义快捷键

1. 打开命令面板，执行 `VTT: 配置 VTT 快捷键`；
2. 或直接编辑 `keybindings.json`：

```json
[
  {
    "key": "ctrl+alt+t",
    "command": "vtt.convert",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+1",
    "command": "vtt.convertType",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+2",
    "command": "vtt.convertInterface",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+3",
    "command": "vtt.convertNewFile",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+4",
    "command": "vtt.convertClipboard",
    "when": "editorFocus"
  },
  {
    "key": "ctrl+alt+5",
    "command": "vtt.convertWithName",
    "when": "editorFocus"
  }
]
```

所有默认键位都可以在 `keybindings.json` 中改成任意不冲突的单次组合键。

## 注释规则

- 成员上方的行注释 / 块注释 → 成员上方的 `/** ... */`；
- 成员同一行的行尾注释 → 同一行的 `// ...`；
- 多行行尾注释 → 提升为成员上方的多行 JSDoc；
- 根值之前的注释 → 根类型的 JSDoc；
- JSDoc 中的 `*/` 会被转义为 `*\/`，避免破坏注释。

关闭 `vtt.keepComments` 后所有注释都不会出现在结果中；但注释里的枚举声明仍会参与类型推演。

## 注释枚举推演

字段上方的注释（行注释或块注释）如果包含枚举声明，字段会自动使用生成的枚举类型，而不是 `string` / `number`。

值列表写法：

```jsonc
{
  // 用户状态
  // 枚举: active | inactive | banned
  "status": "active", // 当前值，行尾注释仍会保留
  // 枚举: 0=Off, 1=On
  "enabled": 1
}
```

```ts
export interface Root {
  /** 用户状态 */
  status: Status; // 当前值，行尾注释仍会保留
  enabled: Enabled;
}

export enum Status {
  Active = 'active',
  Inactive = 'inactive',
  Banned = 'banned'
}

export enum Enabled {
  Off = 0,
  On = 1
}
```

具名写法会沿用注释中的枚举名和成员名：

```jsonc
{
  // enum UserState { Active = "active", Disabled = "disabled" }
  "state": "active"
}
```

默认生成 `enum`；把 `vtt.enumStyle` 设为 `union` 会改成字面量联合类型：

```ts
export type UserState = 'active' | 'disabled';
```

数组字段上的枚举会自动使用单数名：`roles` + `枚举: admin | user` → `roles: Role[]`。

## 已知限制

- `addType` 会把类型追加到选中内容结束行的下一行；如果选中的是表达式中间片段，建议选中完整语句（如 `const user = {...};`）以避免插入位置不符合预期；
- `chooseFile` 会把生成结果写入所选文件（保存对话框会覆盖同名文件），不会追加到已有文件内容；默认 `.d.ts` 位置按“当前目录 → 上级目录 → tsconfig `rootDir` → 当前目录”选择，未解析 `tsconfig` 的 `extends`，也不会自动创建不存在的 `rootDir` 目录；
- 数组中元素的注释目前不会保留；
- 枚举推演只识别字段注释中的 `枚举:` / `枚举：` 或 `enum Name { ... }` 声明；普通提到“枚举”的说明文字不会触发；
- 注释枚举只根据注释里的声明生成类型，不会校验数据的实际取值是否在枚举范围内；
- `dedupeTypes` 开启时，结构相同但注释不同的类型会复用第一个声明（需要保留各自注释时可关闭该选项）；
- 超大输入（> 8 MB）会被拒绝，避免编辑器卡顿。

## 隐私

插件完全在本地运行，不收集、不上传任何内容，也不发起网络请求。

## License

[BSD-3-Clause](LICENSE)
