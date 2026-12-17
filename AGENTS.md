# AGENTS.md

面向在本仓库中工作的 AI 代理（以及人类贡献者）的项目说明。**先读这一页，再动代码。**

## 项目是什么

VTT（`qy.vtt`）是一个 VS Code 扩展：把 JSON / JSONC / JavaScript 对象字面量，以及已经是 TypeScript 的 `interface` / `type` 声明，转换成 TypeScript 类型声明。

- 语言与运行时：TypeScript（`strict`）、CommonJS、Node 22；VS Code API 版本 `^1.85.0`。
- **零运行时依赖**：`package.json` 没有 `dependencies`，只有 `devDependencies`。核心逻辑必须保持无第三方库。
- 产物：`out/extension.js`（`tsc` 编译），打包为 `dist/vtt-<version>.vsix`。

## 常用命令

```bash
npm install          # 安装开发依赖
npm run typecheck    # tsc --noEmit，严格模式
npm run format       # prettier --write（提交前必须执行）
npm run lint         # typecheck + format:check（CI 同款）
npm test             # 先 compile，再跑 node --test out/test/*.test.js
npm run vsix         # 打包 dist/vtt-<version>.vsix
npm run build        # lint + test + vsix（发布前）
```

改动完成后至少运行 `npm run lint` 与 `npm test`，两者必须全绿再交付。

## 目录结构与职责

| 路径                  | 职责                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------ |
| `src/extension.ts`    | 扩展入口：注册命令、解析输入（选区 / 剪贴板 / 文件）、选择落点、写回编辑器、提示消息       |
| `src/config.ts`       | 读取 VS Code 设置并映射为 `ConvertOptions`；`SETTING_KEYS` 必须与 `package.json` 一致      |
| `src/fileTarget.ts`   | `.d.ts` 保存位置推断（就近声明目录 → 向上查找 → tsconfig `rootDir`）与 JSONC tsconfig 解析 |
| `src/core/convert.ts` | 唯一的对外转换入口 `convertToTypeScript()`，串联 parse → infer → emit                      |
| `src/core/parser.ts`  | 手写 Lexer + Parser，输出 `ParsedDocument`；支持 JSON/JSONC/JS 与 TS 声明、透传回退        |
| `src/core/infer.ts`   | `ParsedDocument` → `TypeNode`；数组元素合并、可选字段、枚举指令、结构签名                  |
| `src/core/emit.ts`    | `TypeNode` → 代码文本；所有排版选项、嵌套类型命名与去重                                    |
| `src/core/enum.ts`    | 从注释中识别 `枚举:` / `enum Name { ... }` 指令并生成 `EnumNode`                           |
| `src/core/naming.ts`  | 类型名规范化、单数化、保留字、键与字符串引号处理                                           |
| `src/test/*.test.ts`  | `node:test` 测试，编译到 `out/test/*.test.js` 后执行                                       |

数据流（单向，不要反向依赖）：

```text
source text
  → Lexer (parser.ts)
  → Parser  ──────────────► ParsedDocument { root, leading, sourceName, typeParameters?, heritage?, passthrough? }
  → inferDocument ────────► TypeNode（object / array / union / primitive / raw / enum / unknown）
  → emitTypeScript ───────► { code, rootName, typeCount }
```

## 硬性约束（不变量）

1. **`src/core/*` 不得 `import 'vscode'`**。核心层是纯函数，才能在 `node:test` 里直接跑。`vscode` 只允许出现在 `extension.ts` 与 `config.ts`。
2. **不要用 `JSON.parse` 代替自研 Parser**。整数键顺序、注释、尾逗号、单引号都会丢失；键顺序是产品行为。
3. **解析错误一律用 `ParseError(message, line, column, offset)`**，消息用中文，经 `formatParseError()` 展示为「消息（第 N 行，第 M 列）」。
4. **无法安全建模的 TypeScript 语法不得抛 `ParseError`**，必须抛 `UnsupportedTypeScriptError`，由 `parseSource()` 转成 `passthrough` 原样返回。已覆盖：映射类型、`declare` / `enum` / `class` / `namespace` / 多段声明。
5. **新增 `TypeNode` 分支时必须同步四处**：`inferValue`（构造）、`typeExpr`（渲染）、`typeSignature`（去重签名）、`mergeTypes`（合并语义）。漏掉任一处会触发 `noFallthroughCasesInSwitch` / 类型穷尽检查。
6. **成员级 `readonly` / `explicitOptional` 优先于全局选项**：TS 输入里写了 `readonly` 或 `?`，即使用户关闭了 `vtt.readonly` / `vtt.optionalWhenMissing` 也要保留。
7. **逐字保留的类型表达式（`kind: 'raw'`）不得二次改写**：只允许把单引号 / 双引号字面量按 `quoteStyle` 换引号，其余原样输出。
8. **`passthrough` 路径不得进入 infer/emit**：直接输出原文，`rootName` 仍取声明名或配置名。
9. **所有面向用户的文案用中文**（错误消息、状态栏、命令标题）；代码内注释用英文。注释只写「为什么」，不复述代码。

## 新增功能时的同步清单

### 新增一个配置项

1. `src/config.ts`：加入 `SETTING_KEYS`，并在 `readOptions()` 中读取、归一化（枚举值只接受白名单内的值）。
2. `package.json` → `contributes.configuration.properties`：`type` / `default` / `enumDescriptions` / 中文 `description`。
3. `src/core/emit.ts` 的 `EmitOptions`（若属于排版行为）。
4. `src/test/convert.test.ts` 的 `opts()` 默认值。
5. `README.md` 与 `docs/README.en.md` 的配置表格，必要时补示例。
6. `CHANGELOG.md` 增加版本条目。

### 新增一个命令

1. `package.json`：`contributes.commands`（中文标题 + `category: "VTT"`）、`menus`、必要时 `keybindings`。
2. `src/extension.ts`：`COMMAND_IDS` 常量 + `registerCommand` + 复用一个 `ConvertRequest` 字段，而不是复制 `runConvert` 逻辑。
3. `README.md` / `docs/README.en.md` 的使用表与命令列表。

### 新增一种可接受的输入写法

1. 在 `src/core/parser.ts` 里扩展词法/语法，并保证原有 JSON 路径不回归。
2. 若语法无法安全建模，走 `UnsupportedTypeScriptError` → `passthrough`，不要报错。
3. 在 `src/test/convert.test.ts` 的 `existing TypeScript input` 或 `JSONC and JavaScript literals` 分组补用例。
4. 更新 README 的「支持的输入」。

## 测试约定

- 使用 `node:test` + `node:assert/strict`，文件放 `src/test/`，命名 `*.test.ts`。
- 断言**完整输出字符串**（用 `[...].join('\n')` 逐行列出），不要只断言包含关系；这样才能锁住缩进、分号、引号等排版行为。
- `ts(source, overrides)` 返回去掉尾部空行的结果；`opts(overrides)` 提供全套默认选项。
- 涉及 TS 输入且需要保留声明名时，用 `preferSourceName: true`（`existing TypeScript input` 分组里的 `tsIn` 已封装）。
- 新增行为必须同时覆盖：正常路径、边界（空输入 / 空对象 / 空数组 / 深层嵌套）、以及错误路径（`assert.throws(..., /中文错误片段/)`）。

## 容易踩的坑

- **词法 token 必须填 `endOffset` / `endLine`**：逐字截取（`source.slice(start, end)`）和「行尾注释归属」都依赖它们。
- **类型表达式的终止符**：`TYPE_TERMINATORS`（`; , } ] )`）只在括号栈为空时生效；`extends` 子句另有 `EXTENDS_TERMINATORS`（`{ ,`）。
- **跨行续行**：TS 允许类型换行，只有两侧都不能续行时才结束表达式，判断逻辑在 `continuesOnNextLine()`，改动前先看用例。
- **`=>` 不能被当成 `>` 收尾**：扫描 `<...>` 与类型参数时要跳过 `=>`。
- **JSDoc 转义**：注释里的 `*/` 必须转成 `*\/`（见 `formatComment`），否则会截断生成的注释。
- **嵌套深度**：`MAX_DEPTH = 200`，通过 `enter()` 统一拦截；不要绕过。
- **输入上限**：`extension.ts` 里 `MAX_SOURCE_LENGTH = 8 MB`，超限直接拒绝，避免编辑器卡顿。
- **去重与注释冲突**：`dedupeTypes` 命中时结构相同的类型共用一个声明，注释只保留第一份，这是已知取舍。
- **`fileTarget.ts` 不解析 tsconfig `extends`**，也不会创建不存在的 `rootDir`，向上查找不越过 workspace。

## 文档与发布

- 中英双语文档：`README.md`（中文，仓库根目录，Marketplace 只读这一份）、`docs/README.en.md`（英文）。**任何用户可见的行为变更都要同时更新两份**，并保持两边的表格与示例一致；改动其中一份的相对链接（`../README.md`、`../LICENSE`）时记得另一份也要能互跳。
- `CHANGELOG.md` 用中文，按版本倒序，写「用户能感知的变化」而不是提交记录。
- 发版：改 `package.json` 的 `version` → `CHANGELOG.md` 加条目 → `npm run build`（lint + test + vsix）。
- `examples/` 与 `.tmp*` 是样例与本地调试目录，已被 `.prettierignore` / `.gitignore` 排除，不要提交其中的临时产物。
