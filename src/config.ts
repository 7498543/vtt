import * as vscode from 'vscode';
import type { ConvertOptions } from './core/convert';

export type ConversionMode = 'replace' | 'addType';
export type SaveLocation = 'current' | 'chooseFile' | 'ask';

/** Configuration section registered in package.json. */
export const CONFIG_SECTION = 'vtt';

/** Every contributed setting key, without the section prefix. */
export const SETTING_KEYS = [
  'rootTypeName',
  'useSourceName',
  'declarationKind',
  'exported',
  'keepComments',
  'indentSize',
  'useTabs',
  'semicolons',
  'quoteStyle',
  'readonly',
  'optionalWhenMissing',
  'singularizeNames',
  'dedupeTypes',
  'arrayStyle',
  'extractNestedTypes',
  'enumStyle',
  'conversionMode',
  'saveLocation',
  'clipboardFallback'
] as const;

export function readOptions(rootName?: string, preferSourceName?: boolean): ConvertOptions {
  const config = vscode.workspace.getConfiguration(CONFIG_SECTION);

  const declarationKind = config.get<string>('declarationKind', 'interface');
  const quoteStyle = config.get<string>('quoteStyle', 'double');
  const indentSize = config.get<number>('indentSize', 2);
  const arrayStyle = config.get<string>('arrayStyle', 'bracket');
  const enumStyle = config.get<string>('enumStyle', 'enum');

  return {
    rootName: rootName ?? config.get<string>('rootTypeName', 'Root'),
    declarationKind: declarationKind === 'type' ? 'type' : 'interface',
    exported: config.get<boolean>('exported', true),
    keepComments: config.get<boolean>('keepComments', true),
    indentSize: Number.isFinite(indentSize) ? Math.min(8, Math.max(0, Math.trunc(indentSize))) : 2,
    useTabs: config.get<boolean>('useTabs', false),
    semicolons: config.get<boolean>('semicolons', true),
    quoteStyle: quoteStyle === 'single' ? 'single' : 'double',
    readonly: config.get<boolean>('readonly', false),
    optionalWhenMissing: config.get<boolean>('optionalWhenMissing', true),
    singularizeNames: config.get<boolean>('singularizeNames', true),
    dedupeTypes: config.get<boolean>('dedupeTypes', true),
    arrayStyle: arrayStyle === 'generic' ? 'generic' : 'bracket',
    extractNestedTypes: config.get<boolean>('extractNestedTypes', true),
    enumStyle: enumStyle === 'union' ? 'union' : 'enum',
    preferSourceName: preferSourceName ?? config.get<boolean>('useSourceName', true)
  };
}

export function readConversionMode(): ConversionMode {
  const value = vscode.workspace
    .getConfiguration(CONFIG_SECTION)
    .get<string>('conversionMode', 'replace');
  return value === 'addType' ? 'addType' : 'replace';
}

export function readSaveLocation(): SaveLocation {
  const value = vscode.workspace
    .getConfiguration(CONFIG_SECTION)
    .get<string>('saveLocation', 'current');
  return value === 'chooseFile' || value === 'ask' ? value : 'current';
}

export function readClipboardFallback(): boolean {
  return vscode.workspace.getConfiguration(CONFIG_SECTION).get<boolean>('clipboardFallback', true);
}

export function isTypeScriptLike(languageId: string): boolean {
  return (
    languageId === 'typescript' ||
    languageId === 'typescriptreact' ||
    languageId === 'javascript' ||
    languageId === 'javascriptreact'
  );
}
