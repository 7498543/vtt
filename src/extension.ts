import * as vscode from 'vscode';
import {
  convertToTypeScript,
  formatParseError,
  type ConvertOptions
} from './core/convert';
import {
  isTypeScriptLike,
  readClipboardFallback,
  readOptions,
  readOutputMode,
  type OutputMode
} from './config';

const EXTENSION_ID = 'qy.to-ts';
const MAX_SOURCE_LENGTH = 8 * 1024 * 1024;

interface ConvertRequest {
  /** Explicit text; used by "convert file". */
  text?: string;
  /** Always read the clipboard. */
  clipboard?: boolean;
  /** Ask for a root type name. */
  promptForName?: boolean;
  /** Output defaults to a new document (e.g. for a whole file). */
  forceNewDocument?: boolean;
}

interface SelectedInput {
  text: string;
  from: 'selection' | 'clipboard' | 'file';
  editor?: vscode.TextEditor;
  selection?: vscode.Selection;
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('toTs.convert', () => runConvert({})),
    vscode.commands.registerCommand('toTs.convertWithName', () =>
      runConvert({ promptForName: true })
    ),
    vscode.commands.registerCommand('toTs.convertClipboard', () =>
      runConvert({ clipboard: true })
    ),
    vscode.commands.registerCommand('toTs.convertFile', (uri?: unknown) =>
      convertFile(uri instanceof vscode.Uri ? uri : undefined)
    ),
    vscode.commands.registerCommand('toTs.toggleKeepComments', () => toggleKeepComments()),
    vscode.commands.registerCommand('toTs.openSettings', () =>
      vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${EXTENSION_ID}`)
    ),
    vscode.commands.registerCommand('toTs.openKeybindings', () =>
      vscode.commands.executeCommand('workbench.action.openGlobalKeybindings', 'toTs.convert')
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
    void vscode.window.showErrorMessage(`To TS：${messageOf(error)}`);
    return;
  }

  if (input.text.length > MAX_SOURCE_LENGTH) {
    void vscode.window.showErrorMessage('To TS：内容过大（超过 8 MB），请缩小选中范围后再试。');
    return;
  }

  let rootName = readOptions().rootName;
  if (request.promptForName) {
    const name = await vscode.window.showInputBox({
      title: '转换为 TypeScript 类型',
      prompt: '输入根类型名称（例如 User、ApiResponse）',
      value: rootName,
      valueSelection: [0, rootName.length],
      validateInput: (value) => (value.trim() === '' ? '名称不能为空' : undefined)
    });
    if (name === undefined) return;
    rootName = name.trim();
  }

  const options: ConvertOptions = readOptions(rootName);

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
    void vscode.window.showErrorMessage(`To TS：无法解析内容。${detail}`);
    return;
  }

  const mode: OutputMode = request.forceNewDocument ? 'newDocument' : readOutputMode();
  const resolvedMode = resolveOutputMode(mode, input);
  const summary = `已生成 ${typeCount} 个类型（${typeName}）`;

  if (resolvedMode === 'clipboard') {
    await vscode.env.clipboard.writeText(code);
    vscode.window.setStatusBarMessage(`To TS：${summary}，已复制到剪贴板`, 4000);
    return;
  }

  if (resolvedMode === 'newDocument') {
    const document = await vscode.workspace.openTextDocument({
      content: code,
      language: 'typescript'
    });
    await vscode.window.showTextDocument(document, { preview: false });
    vscode.window.setStatusBarMessage(`To TS：${summary}`, 4000);
    return;
  }

  const editor = input.editor ?? vscode.window.activeTextEditor;
  if (!editor) {
    await vscode.env.clipboard.writeText(code);
    vscode.window.setStatusBarMessage(`To TS：${summary}，已复制到剪贴板`, 4000);
    return;
  }

  const target = editor.selection;
  const indentedCode = indentForSelection(code, editor, target.start);
  const applied = await editor.edit((editBuilder) => {
    if (resolvedMode === 'replaceSelection') {
      editBuilder.replace(target, indentedCode);
    } else {
      editBuilder.insert(target.active, indentedCode);
    }
  });

  if (!applied) {
    void vscode.window.showErrorMessage('To TS：写入编辑器失败，请重试。');
    return;
  }

  const start = resolvedMode === 'replaceSelection' ? target.start : target.active;
  const startOffset = editor.document.offsetAt(start);
  const end = editor.document.positionAt(startOffset + indentedCode.length);
  const inserted = new vscode.Selection(start, end);
  editor.selection = inserted;
  editor.revealRange(inserted, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
  vscode.window.setStatusBarMessage(`To TS：${summary}`, 4000);
}

async function resolveInput(request: ConvertRequest): Promise<SelectedInput> {
  if (request.text !== undefined) {
    return { text: request.text, from: 'file' };
  }

  if (!request.clipboard) {
    const editor = vscode.window.activeTextEditor;
    if (editor && !editor.selection.isEmpty) {
      return {
        text: editor.document.getText(editor.selection),
        from: 'selection',
        editor,
        selection: editor.selection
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
  return { text: clipboard, from: 'clipboard' };
}

function resolveOutputMode(mode: OutputMode, input: SelectedInput): OutputMode {
  if (mode !== 'auto') {
    if (mode === 'replaceSelection' && !input.selection) return 'newDocument';
    if (mode === 'insertAtCursor' && !(input.editor ?? vscode.window.activeTextEditor)) {
      return 'newDocument';
    }
    return mode;
  }

  if (input.from === 'selection' && input.editor && isTypeScriptLike(input.editor.document.languageId)) {
    return 'replaceSelection';
  }

  return 'newDocument';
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
    void vscode.window.showErrorMessage(`To TS：${messageOf(error)}`);
    return;
  }

  await runConvert({
    text,
    forceNewDocument: true
  });
}

async function toggleKeepComments(): Promise<void> {
  const config = vscode.workspace.getConfiguration('toTs');
  const current = config.get<boolean>('keepComments', true);
  const inspected = config.inspect<boolean>('keepComments');
  const target =
    inspected?.workspaceValue !== undefined || inspected?.workspaceFolderValue !== undefined
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;

  await config.update('keepComments', !current, target);
  vscode.window.setStatusBarMessage(
    `To TS：已${current ? '关闭' : '开启'}“保留注释”`,
    4000
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Keep generated declarations aligned when converting inside an indented block.
 */
function indentForSelection(code: string, editor: vscode.TextEditor, start: vscode.Position): string {
  const line = editor.document.lineAt(start.line).text;
  const indent = /^[\t ]*/.exec(line)?.[0] ?? '';
  if (!indent || start.character > indent.length) return code;
  return code.replace(/\n(?!$)/g, `\n${indent}`);
}