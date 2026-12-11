import { promises as fs } from 'node:fs';
import * as path from 'node:path';

export type TypeFileTargetSource =
  'current-directory' | 'ancestor-directory' | 'tsconfig-root' | 'workspace-root';

export interface TypeFileTargetOptions {
  /** Path of the file currently open in the editor, when it exists on disk. */
  activeFilePath?: string;
  /** Workspace folder that contains the active file. */
  workspaceRoot?: string;
  /** Root type name used for the suggested `.d.ts` file name. */
  typeName: string;
}

export interface TypeFileTarget {
  /** Absolute path of the suggested `.d.ts` file. */
  filePath: string;
  /** Directory the file should be created in. */
  directory: string;
  source: TypeFileTargetSource;
}

const DTS_SUFFIX = '.d.ts';
const MAX_ANCESTOR_LOOKUP = 64;

/**
 * Suggest a .d.ts destination for generated declarations instead of putting
 * files directly in the workspace root.
 *
 * Order:
 * 1. a directory containing .d.ts files, starting at the active file's folder
 *    and walking up to the workspace root;
 * 2. the `compilerOptions.rootDir` of the nearest tsconfig.json;
 * 3. the active file's folder (or the workspace root as a last resort).
 */
export async function resolveTypeFileTarget(
  options: TypeFileTargetOptions
): Promise<TypeFileTarget> {
  const typeName = sanitizeTypeName(options.typeName);
  const workspaceRoot = options.workspaceRoot ? path.resolve(options.workspaceRoot) : undefined;
  const activeFile = options.activeFilePath ? path.resolve(options.activeFilePath) : undefined;
  const startDirectory = activeFile ? path.dirname(activeFile) : (workspaceRoot ?? process.cwd());

  const searchStop = workspaceRoot ?? startDirectory;
  const declarationDirectory = await findDeclarationDirectory(startDirectory, searchStop);
  if (declarationDirectory) {
    return makeTarget(
      declarationDirectory.directory,
      typeName,
      declarationDirectory.steps === 0 ? 'current-directory' : 'ancestor-directory'
    );
  }

  const tsconfigRoot = await findTsconfigRootDir(startDirectory, searchStop);
  if (tsconfigRoot) {
    return makeTarget(tsconfigRoot, typeName, 'tsconfig-root');
  }

  return makeTarget(
    startDirectory,
    typeName,
    workspaceRoot ? 'current-directory' : 'workspace-root'
  );
}

async function findDeclarationDirectory(
  startDirectory: string,
  stopDirectory: string
): Promise<{ directory: string; steps: number } | undefined> {
  let directory = startDirectory;

  for (let steps = 0; steps < MAX_ANCESTOR_LOOKUP; steps++) {
    if (await containsDeclarationFile(directory)) {
      return { directory, steps };
    }
    if (samePath(directory, stopDirectory)) return undefined;

    const parent = path.dirname(directory);
    if (parent === directory || !isInside(parent, stopDirectory)) return undefined;
    directory = parent;
  }

  return undefined;
}

async function containsDeclarationFile(directory: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    return entries.some((entry) => entry.isFile() && entry.name.endsWith(DTS_SUFFIX));
  } catch {
    return false;
  }
}

/**
 * Read the nearest tsconfig.json and resolve its `compilerOptions.rootDir`.
 * Configs with comments / trailing commas are supported; `extends` is not
 * followed because the fallback is only used to choose a directory.
 */
async function findTsconfigRootDir(
  startDirectory: string,
  stopDirectory: string
): Promise<string | undefined> {
  let directory = startDirectory;

  for (let steps = 0; steps < MAX_ANCESTOR_LOOKUP; steps++) {
    const configPath = path.join(directory, 'tsconfig.json');
    if (await isFile(configPath)) {
      const rootDir = await readRootDir(configPath);
      if (rootDir) return rootDir;
    }
    if (samePath(directory, stopDirectory)) return undefined;

    const parent = path.dirname(directory);
    if (parent === directory || !isInside(parent, stopDirectory)) return undefined;
    directory = parent;
  }

  return undefined;
}

async function readRootDir(configPath: string): Promise<string | undefined> {
  try {
    const text = await fs.readFile(configPath, 'utf8');
    const parsed = parseJsonc(text) as {
      compilerOptions?: { rootDir?: unknown };
    };
    const rootDir = parsed.compilerOptions?.rootDir;
    if (typeof rootDir !== 'string' || rootDir.trim() === '') return undefined;

    const resolved = path.resolve(path.dirname(configPath), rootDir);
    return (await isDirectory(resolved)) ? resolved : undefined;
  } catch {
    return undefined;
  }
}

/** Minimal JSONC parser for tsconfig files (comments and trailing commas). */
export function parseJsonc(text: string): unknown {
  const withoutComments = stripComments(text.replace(/^\uFEFF/, ''));
  const withoutTrailingCommas = withoutComments.replace(/,\s*([}\]])/g, '$1');
  return JSON.parse(withoutTrailingCommas);
}

function stripComments(text: string): string {
  let result = '';
  let inString = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    const next = text[index + 1];

    if (inLineComment) {
      if (char === '\n') {
        inLineComment = false;
        result += char;
      }
      continue;
    }

    if (inBlockComment) {
      if (char === '*' && next === '/') {
        inBlockComment = false;
        index++;
      } else if (char === '\n') {
        result += '\n';
      }
      continue;
    }

    if (inString) {
      result += char;
      if (char === '\\' && next !== undefined) {
        result += next;
        index++;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }

    if (char === '"') {
      inString = true;
      result += char;
      continue;
    }

    if (char === '/' && next === '/') {
      inLineComment = true;
      index++;
      continue;
    }

    if (char === '/' && next === '*') {
      inBlockComment = true;
      index++;
      continue;
    }

    result += char;
  }

  return result;
}

function makeTarget(
  directory: string,
  typeName: string,
  source: TypeFileTargetSource
): TypeFileTarget {
  return {
    directory,
    filePath: path.join(directory, `${typeName}${DTS_SUFFIX}`),
    source
  };
}

export function sanitizeTypeName(typeName: string): string {
  const sanitized = typeName
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-')
    .replace(/^\.+/, '')
    .trim();
  return sanitized === '' ? 'types' : sanitized;
}

async function isFile(filePath: string): Promise<boolean> {
  try {
    return (await fs.stat(filePath)).isFile();
  } catch {
    return false;
  }
}

async function isDirectory(directory: string): Promise<boolean> {
  try {
    return (await fs.stat(directory)).isDirectory();
  } catch {
    return false;
  }
}

function samePath(left: string, right: string): boolean {
  return path.resolve(left) === path.resolve(right);
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}
