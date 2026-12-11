/**
 * A small, dependency-free parser for JSON, JSONC and JavaScript object
 * literals. It keeps comments around so they can be re-emitted as JSDoc.
 *
 * Why not `JSON.parse`? It loses key order for integer-like keys and rejects
 * the comments / trailing commas / single quotes that real-world configs use.
 */

export interface SourceEntry {
  key: string;
  value: SourceValue;
  /** Full-line comments that appeared directly above the member. */
  leading: string[];
  /** A comment that followed the member on the same line. */
  trailing?: string;
}

export type SourceValue =
  | { kind: 'object'; entries: SourceEntry[] }
  | { kind: 'array'; items: SourceValue[] }
  | { kind: 'string'; value: string }
  | { kind: 'number'; value: string }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'null' }
  | { kind: 'undefined' }
  | { kind: 'unknown'; raw: string };

export interface ParsedDocument {
  root: SourceValue;
  /** Comments before the root value. */
  leading: string[];
  /** Variable/assignment name around the value, when one was present. */
  sourceName?: string;
}

export class ParseError extends Error {
  constructor(
    message: string,
    readonly line: number,
    readonly column: number,
    readonly offset: number
  ) {
    super(message);
    this.name = 'ParseError';
  }
}

interface Token {
  type: 'punct' | 'string' | 'number' | 'word' | 'comment' | 'eof';
  value: string;
  line: number;
  column: number;
  offset: number;
  endLine: number;
  block?: boolean;
}

const MAX_DEPTH = 200;

function isLineBreak(ch: string): boolean {
  return ch === '\n' || ch === '\r';
}

function isIdentifierStart(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{ID_Start}_$]/u.test(ch);
}

function isIdentifierPart(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{ID_Continue}_$\u200c\u200d]/u.test(ch);
}

/**
 * Normalize a raw comment body into plain text:
 *  - `// hello`              -> `hello`
 *  - `/**\n * hi\n * there\n *\/` -> `hi\nthere`
 */
function normalizeComment(raw: string, block: boolean): string {
  let text = raw;
  if (block) {
    text = text.replace(/^\/\*+/, '').replace(/\*+\/$/, '');
    const lines = text.split(/\r\n|\r|\n/);
    const cleaned = lines.map((line) => line.replace(/^\s*\*?\s?/, '').trimEnd());
    while (cleaned.length > 0 && cleaned[0].trim() === '') cleaned.shift();
    while (cleaned.length > 0 && cleaned[cleaned.length - 1].trim() === '') cleaned.pop();
    text = cleaned.join('\n');
  } else {
    text = text.replace(/^\/\//, '').trim();
  }
  return text.trim() === '' ? '' : text;
}

class Lexer {
  private index = 0;
  private line = 1;
  private column = 1;
  readonly tokens: Token[] = [];

  constructor(private readonly source: string) {}

  tokenize(): Token[] {
    if (this.source.charCodeAt(0) === 0xfeff) {
      this.advance(); // swallow BOM
    }

    while (this.index < this.source.length) {
      const ch = this.peek();

      if (/\s/u.test(ch!)) {
        this.advance();
        continue;
      }

      const startLine = this.line;
      const startColumn = this.column;
      const startOffset = this.index;

      if (ch === '/' && this.peek(1) === '/') {
        this.advance();
        this.advance();
        const start = this.index;
        while (this.index < this.source.length && !isLineBreak(this.peek()!)) {
          this.advance();
        }
        const raw = this.source.slice(start, this.index);
        this.push(
          'comment',
          normalizeComment(`//${raw}`, false),
          startLine,
          startColumn,
          startOffset
        );
        continue;
      }

      if (ch === '/' && this.peek(1) === '*') {
        this.advance();
        this.advance();
        const start = this.index;
        let terminated = false;
        while (this.index < this.source.length) {
          if (this.peek() === '*' && this.peek(1) === '/') {
            const raw = `/*${this.source.slice(start, this.index)}*/`;
            this.advance();
            this.advance();
            terminated = true;
            this.push(
              'comment',
              normalizeComment(raw, true),
              startLine,
              startColumn,
              startOffset,
              true
            );
            break;
          }
          this.advance();
        }
        if (!terminated) {
          throw new ParseError('块注释没有闭合（缺少 */）', startLine, startColumn, startOffset);
        }
        continue;
      }

      if (
        ch === '{' ||
        ch === '}' ||
        ch === '[' ||
        ch === ']' ||
        ch === ':' ||
        ch === ',' ||
        ch === '=' ||
        ch === ';'
      ) {
        this.advance();
        this.push('punct', ch, startLine, startColumn, startOffset);
        continue;
      }

      if (ch === '"' || ch === "'" || ch === '`') {
        const value = this.readString(ch, startLine, startColumn, startOffset);
        const token = this.push('string', value, startLine, startColumn, startOffset);
        token.endLine = this.line;
        continue;
      }

      if (ch === '+' || ch === '-' || ch === '.' || (ch! >= '0' && ch! <= '9')) {
        if (this.tryReadNumber(startLine, startColumn, startOffset)) continue;
      }

      if (isIdentifierStart(ch)) {
        const start = this.index;
        this.advance();
        while (isIdentifierPart(this.peek())) this.advance();
        this.push(
          'word',
          this.source.slice(start, this.index),
          startLine,
          startColumn,
          startOffset
        );
        continue;
      }

      throw new ParseError(`无法识别的字符 “${ch}”`, startLine, startColumn, startOffset);
    }

    this.push('eof', '', this.line, this.column, this.index);
    return this.tokens;
  }

  private push(
    type: Token['type'],
    value: string,
    line: number,
    column: number,
    offset: number,
    block?: boolean
  ): Token {
    const token: Token = { type, value, line, column, offset, endLine: line, block };
    this.tokens.push(token);
    return token;
  }

  private readString(quote: string, line: number, column: number, offset: number): string {
    this.advance(); // opening quote
    let out = '';

    while (this.index < this.source.length) {
      const ch = this.peek();
      if (ch === quote) {
        this.advance();
        return out;
      }
      if (isLineBreak(ch!)) {
        throw new ParseError('字符串没有闭合（字符串中出现了换行）', line, column, offset);
      }
      if (ch === '\\') {
        this.advance();
        out += this.readEscape(line, column, offset);
        continue;
      }
      out += ch;
      this.advance();
    }

    throw new ParseError('字符串没有闭合', line, column, offset);
  }

  private readEscape(line: number, column: number, offset: number): string {
    const ch = this.peek();
    if (ch === undefined) {
      throw new ParseError('字符串在转义符后意外结束', line, column, offset);
    }
    this.advance();

    switch (ch) {
      case 'n':
        return '\n';
      case 'r':
        return '\r';
      case 't':
        return '\t';
      case 'b':
        return '\b';
      case 'f':
        return '\f';
      case 'v':
        return '\v';
      case '0':
        return '\0';
      case '\n':
        return '';
      case '\r':
        if (this.peek() === '\n') this.advance();
        return '';
      case 'x': {
        const hex = this.source.slice(this.index, this.index + 2);
        if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
          throw new ParseError('无效的 \\x 转义', line, column, offset);
        }
        this.advance();
        this.advance();
        return String.fromCharCode(parseInt(hex, 16));
      }
      case 'u': {
        if (this.peek() === '{') {
          this.advance();
          let hex = '';
          while (this.peek() !== '}' && this.peek() !== undefined) {
            hex += this.peek();
            this.advance();
          }
          if (this.peek() !== '}' || !/^[0-9a-fA-F]{1,6}$/.test(hex)) {
            throw new ParseError('无效的 \\u{...} 转义', line, column, offset);
          }
          this.advance();
          return String.fromCodePoint(parseInt(hex, 16));
        }
        const hex = this.source.slice(this.index, this.index + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
          throw new ParseError('无效的 \\u 转义', line, column, offset);
        }
        for (let i = 0; i < 4; i++) this.advance();
        return String.fromCharCode(parseInt(hex, 16));
      }
      default:
        // Covers \\ \" \' \/ and JS-style identity escapes.
        return ch;
    }
  }

  private tryReadNumber(line: number, column: number, offset: number): boolean {
    const rest = this.source.slice(this.index);
    const match =
      /^[+-]?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/.exec(
        rest
      );
    if (!match) return false;

    const raw = match[0];
    if (raw === '+' || raw === '-' || raw === '.') return false;
    const next = this.source[this.index + raw.length];
    if (next !== undefined && isIdentifierPart(next)) {
      throw new ParseError(`无效的数字 “${raw}${next}”`, line, column, offset);
    }

    for (let i = 0; i < raw.length; i++) this.advance();
    this.push('number', raw, line, column, offset);
    return true;
  }

  private peek(offset = 0): string | undefined {
    return this.source[this.index + offset];
  }

  private advance(): string {
    const ch = this.source[this.index];
    this.index++;
    if (ch === '\n') {
      this.line++;
      this.column = 1;
    } else if (ch === '\r') {
      if (this.source[this.index] === '\n') this.index++;
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return ch;
  }
}

class Parser {
  private pos = 0;
  private depth = 0;

  constructor(private readonly tokens: Token[]) {}

  parseDocument(): ParsedDocument {
    const leading: string[] = [];
    while (this.peek().type === 'comment') {
      const text = this.next().value;
      if (text) leading.push(text);
    }

    const sourceName = this.skipAssignmentWrapper();

    if (this.peek().type === 'eof') {
      throw new ParseError(
        '没有找到可转换的内容',
        this.peek().line,
        this.peek().column,
        this.peek().offset
      );
    }

    const root = this.parseValue();

    this.skipTrailingAssertion();

    if (this.peek().type === 'punct' && this.peek().value === ';') {
      this.next();
    }
    this.skipComments();

    if (this.peek().type !== 'eof') {
      const token = this.peek();
      throw new ParseError(
        `根节点之后还有多余的内容 “${token.value}”`,
        token.line,
        token.column,
        token.offset
      );
    }

    return { root, leading, sourceName };
  }

  /**
   * Tolerate common copy/paste wrappers and capture their name:
   *   const config = { ... };
   *   export const config: Config = { ... };
   *   export default { ... };
   *   config = { ... };
   * `export default` has no name. A bare name is only treated as a wrapper
   * when it is immediately followed by `=`, so plain values are unaffected.
   */
  private skipAssignmentWrapper(): string | undefined {
    this.skipComments();
    const start = this.pos;
    let keyword = this.peek();

    if (keyword.type === 'word' && keyword.value === 'export') {
      this.next();
      this.skipComments();
      const second = this.peek();
      if (second.type === 'word' && second.value === 'default') {
        this.next();
        this.skipComments();
        return undefined;
      }
      keyword = second;
    }

    if (
      keyword.type === 'word' &&
      (keyword.value === 'const' || keyword.value === 'let' || keyword.value === 'var')
    ) {
      this.next();
      this.skipComments();
      const name = this.peek();
      if (name.type !== 'word') {
        this.pos = start;
        return undefined;
      }
      this.next();
      this.skipComments();

      if (this.peek().type === 'punct' && this.peek().value === ':') {
        this.skipTypeAnnotation();
      }

      const equals = this.peek();
      if (equals.type === 'punct' && equals.value === '=') {
        this.next();
        this.skipComments();
        return name.value;
      }
    } else if (keyword.type === 'word') {
      const name = keyword;
      this.next();
      this.skipComments();
      if (this.peek().type === 'punct' && this.peek().value === '=') {
        this.next();
        this.skipComments();
        return name.value;
      }
    }

    this.pos = start;
    return undefined;
  }

  /** Skip a simple `: Type` annotation up to the assignment's `=`. */
  private skipTypeAnnotation(): void {
    // Current token is ':'.
    this.next();
    const close: Record<string, string> = { '(': ')', '[': ']', '{': '}', '<': '>' };
    const stack: string[] = [];

    while (this.peek().type !== 'eof') {
      const token = this.peek();
      if (token.type === 'punct') {
        if (token.value === '=' && stack.length === 0) return;
        const expected = close[token.value];
        if (expected) {
          stack.push(expected);
        } else if (stack.length > 0 && token.value === stack[stack.length - 1]) {
          stack.pop();
        }
      }
      this.next();
    }
  }

  /** Accept `... } as const;` after the value. */
  private skipTrailingAssertion(): void {
    this.skipComments();
    const token = this.peek();
    if (token.type === 'word' && token.value === 'as') {
      this.next();
      this.skipComments();
      const next = this.peek();
      if (next.type === 'word' && next.value === 'const') {
        this.next();
        this.skipComments();
      }
    }
  }

  private parseValue(): SourceValue {
    this.skipComments();
    const token = this.peek();

    switch (token.type) {
      case 'punct': {
        if (token.value === '{') return this.parseObject();
        if (token.value === '[') return this.parseArray();
        break;
      }
      case 'string':
        this.next();
        return { kind: 'string', value: token.value };
      case 'number':
        this.next();
        return { kind: 'number', value: token.value };
      case 'word':
        this.next();
        switch (token.value) {
          case 'true':
          case 'false':
            return { kind: 'boolean', value: token.value === 'true' };
          case 'null':
            return { kind: 'null' };
          case 'undefined':
            return { kind: 'undefined' };
          case 'NaN':
          case 'Infinity':
            return { kind: 'number', value: token.value };
          default:
            return { kind: 'unknown', raw: token.value };
        }
      case 'eof':
        throw new ParseError('内容意外结束', token.line, token.column, token.offset);
      default:
        break;
    }

    throw new ParseError(
      `这里应该是一个值，却遇到了 “${token.value}”`,
      token.line,
      token.column,
      token.offset
    );
  }

  private parseObject(): SourceValue {
    this.enter('对象嵌套层级过深');
    this.expectPunct('{');

    const entries: SourceEntry[] = [];
    let pending: string[] = [];
    let last: SourceEntry | undefined;
    let lastValueLine = 0;

    for (;;) {
      // Comments between members: same-line ones belong to the previous member.
      while (this.peek().type === 'comment') {
        const comment = this.next();
        if (!comment.value) continue;
        if (last && comment.line === lastValueLine) {
          last.trailing = appendComment(last.trailing, comment.value);
        } else {
          pending.push(comment.value);
        }
      }

      if (this.peek().type === 'eof') {
        const token = this.peek();
        throw new ParseError('对象没有闭合（缺少 }）', token.line, token.column, token.offset);
      }

      if (this.isPunct('}')) {
        this.next();
        break;
      }

      // Tolerate extra commas: `{ a: 1, , b: 2 }`.
      if (this.isPunct(',')) {
        this.next();
        continue;
      }

      const key = this.parseKey();
      this.expectPunct(':');
      const value = this.parseValue();

      const entry: SourceEntry = { key, value, leading: pending };
      pending = [];
      entries.push(entry);
      last = entry;
      lastValueLine = this.previousEndLine();

      // Comments directly after the value: same-line comments trail the
      // member, later comments wait for the next member (even if they appear
      // before the comma, which JSONC permits).
      while (this.peek().type === 'comment') {
        const comment = this.next();
        if (!comment.value) continue;
        if (comment.line === lastValueLine) {
          entry.trailing = appendComment(entry.trailing, comment.value);
        } else {
          pending.push(comment.value);
        }
      }

      if (this.isPunct(',')) {
        this.next();
        continue;
      }
      if (this.isPunct('}')) {
        this.next();
        break;
      }

      if (this.peek().type === 'eof') {
        const token = this.peek();
        throw new ParseError('对象没有闭合（缺少 }）', token.line, token.column, token.offset);
      }

      const token = this.peek();
      throw new ParseError(
        `对象成员之间缺少逗号（在 “${token.value || '结尾'}” 之前）`,
        token.line,
        token.column,
        token.offset
      );
    }

    this.depth--;
    return { kind: 'object', entries };
  }

  private parseArray(): SourceValue {
    this.enter('数组嵌套层级过深');
    this.expectPunct('[');

    const items: SourceValue[] = [];

    for (;;) {
      this.skipComments();

      if (this.peek().type === 'eof') {
        const token = this.peek();
        throw new ParseError('数组没有闭合（缺少 ]）', token.line, token.column, token.offset);
      }

      if (this.isPunct(']')) {
        this.next();
        break;
      }
      if (this.isPunct(',')) {
        this.next();
        continue;
      }

      items.push(this.parseValue());
      this.skipComments();

      if (this.isPunct(',')) {
        this.next();
        continue;
      }
      if (this.isPunct(']')) {
        this.next();
        break;
      }

      if (this.peek().type === 'eof') {
        const token = this.peek();
        throw new ParseError('数组没有闭合（缺少 ]）', token.line, token.column, token.offset);
      }

      const token = this.peek();
      throw new ParseError(
        `数组元素之间缺少逗号（在 “${token.value || '结尾'}” 之前）`,
        token.line,
        token.column,
        token.offset
      );
    }

    this.depth--;
    return { kind: 'array', items };
  }

  private parseKey(): string {
    this.skipComments();
    const token = this.peek();
    if (token.type === 'string' || token.type === 'word' || token.type === 'number') {
      this.next();
      return token.value;
    }
    throw new ParseError(
      `对象的属性名必须是字符串或标识符，却遇到了 “${token.value || '结尾'}”`,
      token.line,
      token.column,
      token.offset
    );
  }

  private enter(message: string): void {
    this.depth++;
    if (this.depth > MAX_DEPTH) {
      const token = this.peek();
      throw new ParseError(message, token.line, token.column, token.offset);
    }
  }

  private skipComments(): void {
    while (this.peek().type === 'comment') this.next();
  }

  private expectPunct(value: string): void {
    const token = this.peek();
    if (token.type !== 'punct' || token.value !== value) {
      throw new ParseError(
        `缺少 “${value}”，却遇到了 “${token.value || '结尾'}”`,
        token.line,
        token.column,
        token.offset
      );
    }
    this.next();
  }

  private isPunct(value: string): boolean {
    const token = this.peek();
    return token.type === 'punct' && token.value === value;
  }

  private previousEndLine(): number {
    return this.tokens[this.pos - 1]?.endLine ?? 0;
  }

  private peek(): Token {
    return this.tokens[Math.min(this.pos, this.tokens.length - 1)];
  }

  private next(): Token {
    return this.tokens[this.pos++];
  }
}

function appendComment(existing: string | undefined, next: string): string {
  return existing ? `${existing}\n${next}` : next;
}

/**
 * Parse JSON / JSONC / a JS object literal.
 * Throws {@link ParseError} with a human readable Chinese message on failure.
 */
export function parseSource(source: string): ParsedDocument {
  if (source.trim() === '') {
    throw new ParseError('内容为空', 1, 1, 0);
  }

  const tokens = new Lexer(source).tokenize();
  return new Parser(tokens).parseDocument();
}

export function formatParseError(error: unknown): string {
  if (error instanceof ParseError) {
    return `${error.message}（第 ${error.line} 行，第 ${error.column} 列）`;
  }
  return error instanceof Error ? error.message : String(error);
}
