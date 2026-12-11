/** Name helpers shared by the emitter and the UI. */

const RESERVED = new Set([
  // TypeScript / JavaScript keywords
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'as',
  'implements',
  'interface',
  'let',
  'package',
  'private',
  'protected',
  'public',
  'static',
  'yield',
  'any',
  'boolean',
  'constructor',
  'declare',
  'get',
  'module',
  'require',
  'number',
  'set',
  'string',
  'symbol',
  'type',
  'from',
  'of',
  'unknown',
  'never',
  'object',
  'readonly',
  'keyof',
  'unique',
  'infer',
  'is',
  'asserts',
  'satisfies',
  'async',
  'await',
  // Widely used global type names that make poor local type names
  'Array',
  'Boolean',
  'Date',
  'Error',
  'Function',
  'Map',
  'Number',
  'Object',
  'Promise',
  'Record',
  'Set',
  'String',
  'Symbol',
  'WeakMap',
  'WeakSet'
]);

const IRREGULAR_PLURALS: Record<string, string> = {
  children: 'child',
  people: 'person',
  men: 'man',
  women: 'woman',
  teeth: 'tooth',
  feet: 'foot',
  mice: 'mouse',
  geese: 'goose',
  data: 'data',
  media: 'media',
  series: 'series',
  species: 'species',
  news: 'news',
  analysis: 'analysis',
  status: 'status'
};

export function isValidIdentifier(key: string): boolean {
  return /^[\p{ID_Start}_$][\p{ID_Continue}_$\u200c\u200d]*$/u.test(key);
}

/** `user_info` -> `UserInfo`, `userInfo` -> `UserInfo`, `2fa` -> `T2fa`. */
export function toPascalCase(raw: string, fallback = 'Item'): string {
  const words = raw
    .replace(/['"`]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

  let name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('');
  if (!name) name = fallback;
  if (/^\p{N}/u.test(name)) name = `T${name}`;
  return name;
}

/** Produce a declaration-safe name from arbitrary user input. */
export function toTypeName(raw: string, fallback = 'Item'): string {
  let name = toPascalCase(raw, fallback);
  if (RESERVED.has(name)) name += 'Type';
  return name;
}

export function isReservedTypeName(name: string): boolean {
  return RESERVED.has(name);
}

/** Best-effort English singularization, used for `users: User[]`. */
export function singularize(word: string): string {
  const lower = word.toLowerCase();
  const irregular = IRREGULAR_PLURALS[lower];
  if (irregular) {
    // Preserve simple capitalization (`Users` -> `User`).
    return word[0] === word[0].toUpperCase()
      ? irregular.charAt(0).toUpperCase() + irregular.slice(1)
      : irregular;
  }

  if (lower.length > 3 && lower.endsWith('ies')) {
    return `${word.slice(0, -3)}y`;
  }
  if (
    lower.length > 3 &&
    (lower.endsWith('ses') ||
      lower.endsWith('xes') ||
      lower.endsWith('zes') ||
      lower.endsWith('ches') ||
      lower.endsWith('shes'))
  ) {
    return word.slice(0, -2);
  }
  if (
    lower.length > 2 &&
    lower.endsWith('s') &&
    !lower.endsWith('ss') &&
    !lower.endsWith('us') &&
    !lower.endsWith('is')
  ) {
    return word.slice(0, -1);
  }
  return word;
}

/** Quote a string literal, always including the delimiters. */
export function quoteString(value: string, quote: '"' | "'"): string {
  let escaped = '';
  for (const ch of value) {
    switch (ch) {
      case '\\':
        escaped += '\\\\';
        break;
      case '\n':
        escaped += '\\n';
        break;
      case '\r':
        escaped += '\\r';
        break;
      case '\t':
        escaped += '\\t';
        break;
      default: {
        const code = ch.codePointAt(0) ?? 0;
        if (code < 0x20 || code === 0x2028 || code === 0x2029) {
          escaped += `\\u${code.toString(16).padStart(4, '0')}`;
        } else {
          escaped += ch === quote ? `\\${quote}` : ch;
        }
      }
    }
  }
  return `${quote}${escaped}${quote}`;
}

/** Quote a property key for TypeScript, only when it is not a plain identifier. */
export function quoteKey(key: string, quote: '"' | "'"): string {
  if (isValidIdentifier(key)) return key;

  let escaped = '';
  for (const ch of key) {
    switch (ch) {
      case '\\':
        escaped += '\\\\';
        break;
      case '\n':
        escaped += '\\n';
        break;
      case '\r':
        escaped += '\\r';
        break;
      case '\t':
        escaped += '\\t';
        break;
      default: {
        const code = ch.codePointAt(0) ?? 0;
        if (code < 0x20 || code === 0x2028 || code === 0x2029) {
          escaped += `\\u${code.toString(16).padStart(4, '0')}`;
        } else {
          escaped += ch === quote ? `\\${quote}` : ch;
        }
      }
    }
  }
  return `${quote}${escaped}${quote}`;
}
