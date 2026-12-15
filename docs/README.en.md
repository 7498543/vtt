# VTT · Select, Convert, Done

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[中文](README.md) · English

Turn **JSON / JSONC / JavaScript object literals** into TypeScript types in one step.

Three entry points — selection, clipboard, or a whole JSON file. Comments are preserved, array elements are merged field by field, nested shapes can be extracted into named types, and almost everything is configurable: keybindings, array style, nested type extraction, comment output, source naming, replace vs. append, and where the result is saved. Enum declarations written in comments are inferred into a real `enum` or a literal union.

```jsonc
// User list API response
{
  "code": 0, // 0 means success
  "data": {
    "items": [
      { "id": 1, "name": "Ada", "profile": { "avatar": "a.png", "bio": "hello" } },
      { "id": 2, "name": "Linus", "profile": { "avatar": "l.png" } }
    ]
  }
}
```

Output:

```ts
/** User list API response */
export interface Root {
  code: number; // 0 means success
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

## Features

- **Convert what you select**: select JSON in the editor and press `Ctrl+Alt+T` (macOS: `Cmd+Alt+T`). Depending on your preference the data is replaced in place, or kept with the generated types appended after it.
- **Clipboard straight to the caret**: with nothing selected, the clipboard is read and inserted at the caret. There is also a dedicated "convert from clipboard" command.
- **Source names win**: `const user = { ... }` produces `User`; when only the value on the right is selected, the name is read from the same line (or the line above). Without a name the extension falls back to `vtt.rootTypeName`.
- **Whole-file conversion**: right-click a `.json` / `.jsonc` file in the Explorer, or use the Command Palette, to convert the entire file into a new TypeScript document.
- **Comments preserved**: line comments, block comments and trailing comments become JSDoc or trailing comments. One setting turns them all off.
- **Smart inference**: nested objects are named automatically; array elements are merged field by field and missing fields become optional; mixed arrays become unions.
- **Enum inference from comments**: write `enum: active | inactive` or `enum Status { Active = "active" }` in a comment and the field uses the generated `enum` (or a literal union).
- **Friendly names**: `users` → `User[]`, `companies` → `Company[]`, Unicode identifiers such as Chinese are supported, and illegal or reserved names are fixed automatically.
- **Array style**: emit `string[]` or `Array<string>`; union elements get parentheses automatically.
- **Nested types optional**: nested objects and array elements can be extracted into separate named types, or kept inline.
- **Comment toggle**: `vtt.keepComments` controls JSDoc / trailing comment output in one switch. Enum declarations inside comments are still read when output is off.
- **Conversion mode**: replace the original data with the generated types, or keep the data and append the types.
- **Save location**: write to the current editor, save to a chosen `.ts` / `.d.ts` file, or ask every time. The save dialog defaults to `.d.ts` and prefers directories that already contain declaration files instead of dropping files in the project root.
- **Fully configurable**: `interface` / `type`, `export`, indentation, quotes, semicolons, `readonly`, singularization, structural dedupe, enum style, source naming and save location.
- **Shortcuts everywhere**: Command Palette, editor context menu, Explorer context menu, customizable keybindings, and a one-command "toggle keep comments".

## Installation

### Option 1: install the VSIX

1. In the repository root run `npm install && npm run vsix` to produce `dist/vtt-1.3.3.vsix`.
2. In VS Code run `Extensions: Install from VSIX...` and pick the file, or:

   ```bash
   code --install-extension dist/vtt-1.3.3.vsix
   ```

## Usage

| Scenario                                   | Action                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| Convert a selection with your settings     | `Ctrl+Alt+T` / `Cmd+Alt+T`; behaviour follows `vtt.conversionMode`                                |
| Force a `type` declaration                 | `Ctrl+Alt+1` / `Cmd+Alt+1`, or right-click `VTT` → "Convert to Type"                              |
| Force an `interface` declaration           | `Ctrl+Alt+2` / `Cmd+Alt+2`, or right-click `VTT` → "Convert to Interface"                         |
| Convert with a custom root type name       | `Ctrl+Alt+5` / `Cmd+Alt+5`                                                                        |
| Convert and save to a new file             | `Ctrl+Alt+3` / `Cmd+Alt+3`, or right-click `VTT` → "Convert and save to file"                     |
| Clipboard / no selection → insert at caret | `Ctrl+Alt+4` / `Cmd+Alt+4`, or right-click `VTT` → "Convert from clipboard (paste)"               |
| Whole JSON file → new document             | Editor context menu `VTT` → "Convert current file", or right-click a `.json` file in the Explorer |
| Toggle comment output                      | Command Palette: "Toggle keep comments"                                                           |
| Open settings / configure keybindings      | Command Palette: "Open VTT settings" / "Configure VTT keybindings"                                |

> Every shortcut is a single three-key chord — no second press. `Ctrl+Alt+T` remains "convert with settings". If another extension owns a chord, remap it via "Configure VTT keybindings".

All commands appear in the Command Palette under the `VTT` category, for example:

- `VTT: Convert to TypeScript types (settings)`
- `VTT: Convert to Type`
- `VTT: Convert to Interface`
- `VTT: Convert to TypeScript types (custom name)`
- `VTT: Convert and save to a new file`
- `VTT: Convert to file…`
- `VTT: Convert from clipboard (paste)`
- `VTT: Convert current file to TypeScript types`

The editor context menu exposes a top-level `VTT` submenu with every action: convert with settings, convert to type, convert to interface, custom name, save to new file, convert to file, convert the whole JSON file, convert from clipboard, toggle comments, and settings. `.json` / `.jsonc` files in the Explorer also offer "Convert current file".

### Save location and conversion mode

`vtt.saveLocation` defaults to `current`:

- `current`: write to the active editor. A selection is replaced or appended to according to `vtt.conversionMode`; clipboard content is inserted at the caret; when no editor is available a new TypeScript document is created.
- `chooseFile`: show a save dialog on every conversion so you can pick or create a `.ts` / `.d.ts` file. Default location and file name are described below.
- `ask`: show a picker on every conversion to choose between "current editor" and "choose file".

`vtt.conversionMode` defaults to `replace`:

- `replace`: replace the selected data with the generated types. If only the value of `const user = { ... }` was selected, the whole statement is replaced so no dangling `const user =` is left behind;
- `addType`: keep the selected data and append the generated types after it (handy when you want to keep a sample payload).

Clipboard conversion ignores `addType`: the result is inserted at the current caret position.

### Where files are saved (since 1.3.2)

For `chooseFile` / `ask`, the save dialog suggests `<type name>.d.ts` and picks a directory in this order:

1. the active file's directory, if it already contains any `*.d.ts` file;
2. otherwise walk up from the current directory towards the workspace root and use the nearest directory containing `*.d.ts` (never leaving the workspace);
3. otherwise read `compilerOptions.rootDir` from the nearest `tsconfig.json` and use that source root;
4. otherwise fall back to the active file's directory.

So `Root.d.ts` is no longer dropped in the project root by default. You can still change the path in the dialog; both the `*.d.ts` and `.ts` filters are available.

## Supported input

- Standard JSON;
- JSONC: `//` and `/* */` comments, trailing commas;
- JavaScript object literals: single / double / backtick strings, unquoted keys, trailing commas, numeric keys;
- Common wrappers: `const config = { ... }`, `let` / `var`, `export const config = ...`, `export default { ... }`, `as const`, trailing semicolon;
- Declarations with a simple annotation such as `const config: Config = { ... }`; you may also select only the value on the right and the type name is taken from the variable on the same or the previous line;
- Declarations that are already TypeScript: `interface` / `type` are re-formatted with your current settings while keeping the name, type parameters, `extends`, `readonly`, `?`, method signatures and index signatures; type expressions are copied verbatim. Constructs that cannot be rewritten safely — mapped types, `enum`, `class`, multiple declarations — are passed through unchanged instead of failing;
- Hexadecimal / binary / octal / scientific numbers, `null`, `undefined`, `NaN`, `Infinity`, and plain identifiers (inferred as `unknown`).

When a name is found, it is used as the root type name (e.g. `const user = ...` → `User`); otherwise `vtt.rootTypeName` is used. Turn off `vtt.useSourceName` to always use the configured root name.

## Configuration

Search for `VTT` in VS Code settings, or edit `settings.json`:

> Since 1.2.1 command IDs and setting keys share the `vtt.` prefix and the old `toTs.*` settings are no longer supported; update your custom keybindings and `settings.json` after upgrading.

| Setting                   | Type                               | Default     | Description                                                              |
| ------------------------- | ---------------------------------- | ----------- | ------------------------------------------------------------------------ |
| `vtt.rootTypeName`        | string                             | `Root`      | Root type name used when no name can be inferred from the selection      |
| `vtt.useSourceName`       | boolean                            | `true`      | Prefer names such as `const user = ...` as the root type name            |
| `vtt.declarationKind`     | `interface` \| `type`              | `interface` | Declare object types with `interface` or a `type` alias                  |
| `vtt.exported`            | boolean                            | `true`      | Add the `export` keyword                                                 |
| `vtt.keepComments`        | boolean                            | `true`      | Preserve comments as JSDoc / trailing comments                           |
| `vtt.indentSize`          | number                             | `2`         | Indentation width in spaces (0–8)                                        |
| `vtt.useTabs`             | boolean                            | `false`     | Indent with tabs                                                         |
| `vtt.semicolons`          | boolean                            | `true`      | End members and type aliases with semicolons                             |
| `vtt.quoteStyle`          | `double` \| `single`               | `double`    | Quote style for keys that need quoting                                   |
| `vtt.readonly`            | boolean                            | `false`     | Add `readonly` to every field                                            |
| `vtt.optionalWhenMissing` | boolean                            | `true`      | Mark fields missing from some array elements as optional                 |
| `vtt.singularizeNames`    | boolean                            | `true`      | Singularize array element type names (`users` → `User`)                  |
| `vtt.dedupeTypes`         | boolean                            | `true`      | Reuse one declaration for structurally identical types                   |
| `vtt.arrayStyle`          | `bracket` \| `generic`             | `bracket`   | Write `T[]` or `Array<T>`                                                |
| `vtt.extractNestedTypes`  | boolean                            | `true`      | Extract nested objects / array elements into named types; off = inline   |
| `vtt.enumStyle`           | `enum` \| `union`                  | `enum`      | Infer comment enums as `enum` or as literal unions                       |
| `vtt.conversionMode`      | `replace` \| `addType`             | `replace`   | Replace the original data, or keep it and append the types               |
| `vtt.saveLocation`        | `current` \| `chooseFile` \| `ask` | `current`   | Write to the editor, save to a file (default `.d.ts`), or ask every time |
| `vtt.clipboardFallback`   | boolean                            | `true`      | Read the clipboard and insert at the caret when nothing is selected      |

Example `settings.json`:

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

### Custom keybindings

1. Open the Command Palette and run `VTT: Configure VTT keybindings`;
2. or edit `keybindings.json` directly:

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

All default chords can be remapped to any non-conflicting single chord in `keybindings.json`.

## Comment rules

- Line / block comments above a member → `/** ... */` above that member;
- Trailing comments on the same line → `// ...` on the same line;
- Multi-line trailing comments → promoted to multi-line JSDoc above the member;
- Comments before the root value → JSDoc of the root type;
- `*/` inside JSDoc is escaped as `*\/` so it cannot break the comment.

With `vtt.keepComments` off, no comments are emitted, but enum declarations inside comments still participate in inference.

## Enum inference from comments

When a comment above a field (line or block) contains an enum declaration, the field uses the generated enum type instead of `string` / `number`.

Value list form:

```jsonc
{
  // User status
  // enum: active | inactive | banned
  "status": "active", // current value; trailing comment is kept
  // enum: 0=Off, 1=On
  "enabled": 1
}
```

```ts
export interface Root {
  /** User status */
  status: Status; // current value; trailing comment is kept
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

The named form reuses the enum and member names written in the comment:

```jsonc
{
  // enum UserState { Active = "active", Disabled = "disabled" }
  "state": "active"
}
```

`enum` is the default; set `vtt.enumStyle` to `union` to emit a literal union instead:

```ts
export type UserState = 'active' | 'disabled';
```

Enums on array fields use the singular name automatically: `roles` + `enum: admin | user` → `roles: Role[]`.

## Known limitations

- `addType` appends types on the line after the selection ends; if you select a fragment in the middle of an expression, select the whole statement (e.g. `const user = {...};`) so the insertion point makes sense;
- `chooseFile` writes the result into the chosen file (the save dialog overwrites files with the same name) and does not append to existing content. The default `.d.ts` location follows "current directory → parent directories → tsconfig `rootDir` → current directory"; `tsconfig` `extends` is not resolved and non-existent `rootDir` directories are not created;
- Comments on array elements are currently not preserved;
- Enum inference only recognizes `enum:` / `枚举:` (also the full-width `枚举：`) or `enum Name { ... }` declarations in field comments; prose that merely mentions "enum" does not trigger it;
- Comment enums only shape the type; actual values are not validated against the enum;
- With `dedupeTypes` on, structurally identical types with different comments reuse the first declaration (turn it off when each type needs its own comment);
- Very large input (> 8 MB) is rejected to keep the editor responsive.

## Privacy

The extension runs entirely locally. It collects nothing, uploads nothing, and makes no network requests.

## License

[BSD-3-Clause](LICENSE)
