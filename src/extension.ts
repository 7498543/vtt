import * as vscode from 'vscode';
import { convertToTypeScript, formatParseError } from './core/convert';
import { resolveTypeFileTarget } from './fileTarget';
import {
  CONFIG_SECTION,
  isTypeScriptLike,
  readClipboardFallback,
  readConversionMode,
  readOptions,
  readSaveLocation,
  type ConversionMode,
  type SaveLocation
} from './config';
const EXTENSION_ID = 'qy.vtt';
const MAX_SOURCE_LENGTH = 8 * 1024 * 1024;

/** Command IDs registered in package.json. */
const COMMAND_IDS = {
  convert: 'vtt.convert',
  convertType: 'vtt.convertType',
  convertInterface: 'vtt.convertInterface',
  convertWithName: 'vtt.convertWithName',
  convertClipboard: 'vtt.convertClipboard',
  convertNewFile: 'vtt.convertNewFile',
  convertToFile: 'vtt.convertToFile',
  convertFile: 'vtt.convertFile',
  toggleKeepComments: 'vtt.toggleKeepComments',
  openSettings: 'vtt.openSettings',
  openKeybindings: 'vtt.openKeybindings'
} as const;

interface ConvertRequest {
  /** Explicit text; used by "convert file". */
  text?: string;
  /** Always read the clipboard. */
  clipboard?: boolean;
  /** Ask for a root type name. */
  promptForName?: boolean;
  /** Force the declaration shape for this invocation. */
  declarationKind?: 'type' | 'interface';
  /** Force a destination for this invocation. */
  saveLocation?: SaveLocation;
  /** Output defaults to a new document (e.g. for a whole file). */
  forceNewDocument?: boolean;
}

interface SelectedInput {
  text: string;
  from: 'selection' | 'clipboard' | 'file';
  editor?: vscode.TextEditor;
  selection?: vscode.Selection;
  /** Caret captured when the command ran, used for clipboard insertion. */
  insertPosition?: vscode.Position;
  /** Name inferred from the surrounding editor text for value-only selections. */
  sourceName?: string;
  /** When only the value in `const user = ...` is selected, replace the statement. */
  replaceRange?: vscode.Selection;
}

type Destination = 'current' | 'chooseFile' | 'newDocument';

interface DestinationPick extends vscode.QuickPickItem {
  value: 'current' | 'chooseFile';
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(COMMAND_IDS.convert, () => runConvert({})),
    vscode.commands.registerCommand(COMMAND_IDS.convertType, () =>
      runConvert({ declarationKind: 'type' })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertInterface, () =>
      runConvert({ declarationKind: 'interface' })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertWithName, () =>
      runConvert({ promptForName: true })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertClipboard, () =>
      runConvert({ clipboard: true })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertNewFile, () =>
      runConvert({ saveLocation: 'chooseFile' })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertToFile, () =>
      runConvert({ saveLocation: 'chooseFile' })
    ),
    vscode.commands.registerCommand(COMMAND_IDS.convertFile, (uri?: unknown) =>
      convertFile(uri instanceof vscode.Uri ? uri : undefined)
    ),
    vscode.commands.registerCommand(COMMAND_IDS.toggleKeepComments, () => toggleKeepComments()),
    vscode.commands.registerCommand(COMMAND_IDS.openSettings, () =>
      vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${EXTENSION_ID}`)
    ),
    vscode.commands.registerCommand(COMMAND_IDS.openKeybindings, () =>
      vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', COMMAND_IDS.convert)
    )
  );
}

export function deactivate(): void {
  // Nothing to clean up: all resources are tied to context.subscriptions.
}

async function runConvert(request: ConvertRequest): Promise<void> {
  let input: SelectedInput;
  try {
    input = await resolveInput(request);
  } catch (error) {
    void vscode.window.showErrorMessage(`VTT：${messageOf(error)}`);
    return;
  }

  if (input.text.length > MAX_SOURCE_LENGTH) {
    void vscode.window.showErrorMessage('VTT：内容过大（超过 8 MB），请缩小选中范围后再试。');
    return;
  }

  let options = readOptions();
  if (request.promptForName) {
    const name = await vscode.window.showInputBox({
      title: '转换为 TypeScript 类型',
      prompt: '输入根类型名称（例如 User、ApiResponse）',
      value: options.rootName,
      valueSelection: [0, options.rootName.length],
      validateInput: (value) => (value.trim() === '' ? '名称不能为空' : undefined)
    });
    if (name === undefined) return;
    // A name typed by the user must win over a name found in the source.
    options = readOptions(name.trim(), false);
  }
  if (input.sourceName) {
    options = { ...options, sourceNameOverride: input.sourceName };
  }
  if (request.declarationKind) {
    // Context-menu / dedicated command: override the configured declaration kind.
    options = { ...options, declarationKind: request.declarationKind };
  }

  let code: string;
  let typeName: string;
  let typeCount: number;
  try {
    const result = convertToTypeScript(input.text, options);
    code = result.code;
    typeName = result.rootName;
    typeCount = result.typeCount;
  } catch (error) {
    const detail = formatParseError(error);
    void vscode.window.showErrorMessage(`VTT：无法解析内容。${detail}`);
    return;
  }

  const summary = `已生成 ${typeCount} 个类型（${typeName}）`;
  const destination = request.forceNewDocument
    ? 'newDocument'
    : await resolveDestination(input, request.saveLocation);

  if (destination === undefined) return;

  if (destination === 'chooseFile') {
    await saveToFile(code, typeName, summary);
    return;
  }

  if (destination === 'newDocument' || !canWriteToCurrent(input)) {
    await openNewDocument(code, summary);
    return;
  }

  const editor = input.editor!;
  const conversionMode = readConversionMode();
  const applied = await applyToCurrentEditor(editor, input, code, conversionMode);
  if (!applied) {
    void vscode.window.showErrorMessage('VTT：写入编辑器失败，请重试。');
    return;
  }

  const message =
    input.from === 'selection' && conversionMode === 'addType'
      ? `VTT：已新增 ${typeCount} 个类型（${typeName}），原数据已保留`
      : `VTT：${summary}`;
  vscode.window.setStatusBarMessage(message, 4000);
}

async function resolveInput(request: ConvertRequest): Promise<SelectedInput> {
  if (request.text !== undefined) {
    return { text: request.text, from: 'file' };
  }

  if (!request.clipboard) {
    const editor = vscode.window.activeTextEditor;
    if (editor && !editor.selection.isEmpty) {
      const context = inferContextName(editor, editor.selection);
      return {
        text: editor.document.getText(editor.selection),
        from: 'selection',
        editor,
        selection: editor.selection,
        sourceName: context?.name,
        replaceRange: context
          ? contextReplaceRange(editor, editor.selection, context.line)
          : undefined
      };
    }

    if (!readClipboardFallback()) {
      throw new Error('没有选中内容。请先选中要转换的文本，或在设置中开启剪贴板回退。');
    }
  }

  const clipboard = await vscode.env.clipboard.readText();
  if (clipboard.trim() === '') {
    throw new Error('没有选中内容，剪贴板也是空的。');
  }

  const editor = vscode.window.activeTextEditor;
  return {
    text: clipboard,
    from: 'clipboard',
    editor,
    insertPosition: editor?.selection.active
  };
}

async function resolveDestination(
  input: SelectedInput,
  override?: SaveLocation
): Promise<Destination | undefined> {
  const location = override ?? readSaveLocation();
  if (location === 'ask') {
    const picked = await vscode.window.showQuickPick<DestinationPick>(
      [
        {
          label: '$(editor) 当前编辑器',
          description: canWriteToCurrent(input)
            ? input.from === 'clipboard'
              ? '在光标处插入'
              : '写入当前选中位置'
            : '没有可写入的编辑器，将新建文档',
          value: 'current'
        },
        {
          label: '$(file) 选择文件…',
          description: '选择或新建一个 .ts 文件并保存',
          value: 'chooseFile'
        }
      ],
      {
        title: 'VTT：选择保存位置',
        placeHolder: '本次转换结果保存到哪里？',
        ignoreFocusOut: true
      }
    );
    return picked?.value;
  }
  return location;
}

function canWriteToCurrent(input: SelectedInput): boolean {
  if (!input.editor) return false;
  if (input.from === 'clipboard') return true;
  return input.from === 'selection' && isTypeScriptLike(input.editor.document.languageId);
}

async function applyToCurrentEditor(
  editor: vscode.TextEditor,
  input: SelectedInput,
  code: string,
  mode: ConversionMode
): Promise<boolean> {
  const eol = editor.document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  let start: vscode.Position;
  let insertedLength: number;
  let apply: (edit: vscode.TextEditorEdit) => void;

  if (input.from === 'clipboard') {
    const position = input.insertPosition ?? editor.selection.active;
    const indented = indentForSelection(code, editor, position);
    start = position;
    insertedLength = indented.length;
    apply = (edit) => edit.insert(position, indented);
  } else if (mode === 'replace' && input.selection) {
    const target = input.replaceRange ?? input.selection;
    const indented = indentForSelection(code, editor, target.start);
    start = target.start;
    insertedLength = indented.length;
    apply = (edit) => edit.replace(target, indented);
  } else if (input.selection) {
    const selection = input.selection;
    const endLineIndex =
      selection.end.character === 0 && selection.end.line > selection.start.line
        ? selection.end.line - 1
        : selection.end.line;
    const endLine = editor.document.lineAt(endLineIndex);
    const indent = lineIndent(editor, selection.start);
    const indented = indentBlock(code, indent);
    const separation = eol + eol;
    const position = endLine.range.end;
    const block = separation + indented;
    const startOffset = editor.document.offsetAt(position) + separation.length;
    start = editor.document.positionAt(startOffset);
    insertedLength = indented.length;
    apply = (edit) => edit.insert(position, block);
  } else {
    return false;
  }

  const applied = await editor.edit(apply);
  if (!applied) return false;

  const startOffset = editor.document.offsetAt(start);
  const end = editor.document.positionAt(startOffset + insertedLength);
  const inserted = new vscode.Selection(start, end);
  editor.selection = inserted;
  editor.revealRange(inserted, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  return true;
}

async function openNewDocument(code: string, summary: string): Promise<void> {
  const document = await vscode.workspace.openTextDocument({
    content: code,
    language: 'typescript'
  });
  await vscode.window.showTextDocument(document, { preview: false });
  vscode.window.setStatusBarMessage(`VTT：${summary}`, 4000);
}

async function saveToFile(code: string, typeName: string, summary: string): Promise<void> {
  const activeEditor = vscode.window.activeTextEditor;
  const activeUri =
    activeEditor && activeEditor.document.uri.scheme === 'file'
      ? activeEditor.document.uri
      : undefined;
  const folder = activeUri
    ? vscode.workspace.getWorkspaceFolder(activeUri)
    : vscode.workspace.workspaceFolders?.[0];
  const workspaceRoot = folder?.uri.fsPath;

  let defaultUri: vscode.Uri | undefined;
  if (activeUri || workspaceRoot) {
    // Prefer a .d.ts directory near the active file, then tsconfig rootDir,
    // instead of dropping generated files in the workspace root.
    const target = await resolveTypeFileTarget({
      activeFilePath: activeUri?.fsPath,
      workspaceRoot,
      typeName
    });
    defaultUri = vscode.Uri.file(target.filePath);
  }

  const uri = await vscode.window.showSaveDialog({
    title: 'VTT：保存生成的类型（默认 .d.ts）',
    saveLabel: '保存',
    filters: {
      'TypeScript 声明文件': ['d.ts'],
      TypeScript: ['ts']
    },
    defaultUri
  });
  if (!uri) return;

  try {
    await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(code));
    const document = await vscode.workspace.openTextDocument(uri);
    await vscode.window.showTextDocument(document, { preview: false });
    vscode.window.setStatusBarMessage(
      `VTT：${summary}，已保存到 ${vscode.workspace.asRelativePath(uri)}`,
      5000
    );
  } catch (error) {
    void vscode.window.showErrorMessage(`VTT：保存失败。${messageOf(error)}`);
  }
}

async function convertFile(uri?: vscode.Uri): Promise<void> {
  let text: string;

  try {
    if (uri) {
      const openDocument = vscode.workspace.textDocuments.find(
        (document) => document.uri.toString() === uri.toString()
      );
      if (openDocument) {
        text = openDocument.getText();
      } else {
        const bytes = await vscode.workspace.fs.readFile(uri);
        text = new TextDecoder('utf-8').decode(bytes);
      }
    } else {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        throw new Error('没有打开的文件。');
      }
      text = editor.document.getText();
    }
  } catch (error) {
    void vscode.window.showErrorMessage(`VTT：${messageOf(error)}`);
    return;
  }

  await runConvert({
    text,
    forceNewDocument: true
  });
}

async function toggleKeepComments(): Promise<void> {
  const config = vscode.workspace.getConfiguration(CONFIG_SECTION);
  const current = config.get<boolean>('keepComments', true);
  const inspected = config.inspect<boolean>('keepComments');
  const target =
    inspected?.workspaceValue !== undefined || inspected?.workspaceFolderValue !== undefined
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;

  await config.update('keepComments', !current, target);
  vscode.window.setStatusBarMessage(`VTT：已${current ? '关闭' : '开启'}“保留注释”`, 4000);
}

/**
 * When only the value of `const user = { ... }` is selected, pick the variable
 * name from the surrounding line so it can be used as the type name.
 */
interface ContextName {
  name: string;
  /** Line containing `const/let/var ... =`. */
  line: number;
}

function inferContextName(
  editor: vscode.TextEditor,
  selection: vscode.Selection
): ContextName | undefined {
  const line = editor.document.lineAt(selection.start.line).text;
  const prefix = line.slice(0, selection.start.character);
  const pattern = /(?:^|\s)(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*$/;
  const sameLine = pattern.exec(prefix);
  if (sameLine) return { name: sameLine[1], line: selection.start.line };

  let lineNo = selection.start.line - 1;
  while (lineNo >= 0 && editor.document.lineAt(lineNo).text.trim() === '') lineNo--;
  if (lineNo < 0) return undefined;
  const found = pattern.exec(editor.document.lineAt(lineNo).text.trim());
  return found ? { name: found[1], line: lineNo } : undefined;
}

/**
 * Replacing just the value would leave `const user = ` dangling, so replace
 * from the declaration's indentation through the value and its trailing `;`.
 */
function contextReplaceRange(
  editor: vscode.TextEditor,
  selection: vscode.Selection,
  declarationLine: number
): vscode.Selection {
  const lineText = editor.document.lineAt(declarationLine).text;
  const indent = /^[\t ]*/.exec(lineText)?.[0].length ?? 0;
  const start = new vscode.Position(declarationLine, indent);
  const endLine = editor.document.lineAt(selection.end.line);
  const rest = endLine.text.slice(selection.end.character);
  const end = /^\s*;?\s*$/.test(rest) ? endLine.range.end : selection.end;
  return new vscode.Selection(start, end);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function lineIndent(editor: vscode.TextEditor, position: vscode.Position): string {
  const line = editor.document.lineAt(position.line).text;
  return /^[\t ]*/.exec(line)?.[0] ?? '';
}

/**
 * Keep generated declarations aligned when converting inside an indented block.
 */
function indentForSelection(
  code: string,
  editor: vscode.TextEditor,
  start: vscode.Position
): string {
  const line = editor.document.lineAt(start.line).text;
  const indent = /^[\t ]*/.exec(line)?.[0] ?? '';
  if (!indent || start.character > indent.length) return code;
  return code.replace(/\n(?!$)/g, `\n${indent}`);
}

/** Indent the first line too, for code inserted on a fresh line. */
function indentBlock(code: string, indent: string): string {
  if (!indent) return code;
  return indent + code.replace(/\n(?!$)/g, `\n${indent}`);
}
