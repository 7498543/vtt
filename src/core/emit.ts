import { enumSignature, type EnumNode, type EnumValue } from './enum';
import { typeSignature, type TypeField, type TypeNode } from './infer';
import {
  isReservedTypeName,
  isValidIdentifier,
  quoteKey,
  quoteString,
  singularize,
  toTypeName
} from './naming';

export interface EmitOptions {
  rootName: string;
  declarationKind: 'interface' | 'type';
  exported: boolean;
  keepComments: boolean;
  indentSize: number;
  useTabs: boolean;
  semicolons: boolean;
  quoteStyle: 'double' | 'single';
  readonly: boolean;
  optionalWhenMissing: boolean;
  singularizeNames: boolean;
  dedupeTypes: boolean;
  /** `User[]` vs `Array<User>`. */
  arrayStyle: 'bracket' | 'generic';
  /** Extract nested object/array element shapes as named declarations. */
  extractNestedTypes: boolean;
  /** Render comment-inferred enums as `enum` or as literal unions. */
  enumStyle: 'enum' | 'union';
}

export interface EmitResult {
  code: string;
  rootName: string;
  typeCount: number;
}

/** Extra declaration metadata carried over from TypeScript input. */
export interface EmitMeta {
  /** Verbatim `<T, U>` type parameters of the root declaration. */
  typeParameters?: string;
  /** Verbatim `extends` bases of a root interface. */
  heritage?: string[];
}

interface ObjectDeclaration {
  kind: 'object';
  name: string;
  type: { kind: 'object'; fields: TypeField[] };
  comments: string[];
}

interface EnumDeclaration {
  kind: 'enum';
  name: string;
  type: EnumNode;
}

type Declaration = ObjectDeclaration | EnumDeclaration;

class Emitter {
  private readonly declarations: Declaration[] = [];
  private readonly rendered: string[] = [];
  private readonly usedNames = new Set<string>();
  private readonly nameBySignature = new Map<string, string>();
  private readonly enumNameBySignature = new Map<string, string>();
  private readonly indent: string;
  private readonly quote: '"' | "'";
  private rootName = 'Root';
  private cursor = 0;

  constructor(
    private readonly options: EmitOptions,
    private readonly meta: EmitMeta = {}
  ) {
    this.indent = options.useTabs ? '\t' : ' '.repeat(Math.max(0, options.indentSize));
    this.quote = options.quoteStyle === 'single' ? "'" : '"';
  }

  emit(root: TypeNode, rootComments: string[]): EmitResult {
    this.rootName = this.uniqueName(toTypeName(this.options.rootName, 'Root'));
    const typeParameters = this.meta.typeParameters ?? '';

    if (root.kind === 'object' && (root.fields.length > 0 || this.meta.heritage)) {
      if (this.options.dedupeTypes) {
        this.nameBySignature.set(typeSignature(root), this.rootName);
      }
      this.declarations.push({
        kind: 'object',
        name: this.rootName,
        type: root,
        comments: this.options.keepComments ? rootComments : []
      });
      this.flushDeclarations();
    } else {
      const expr = this.typeExpr(root, `${this.rootName}Item`, '');
      const commentBlock = this.options.keepComments
        ? this.formatComment(rootComments.join('\n'), '')
        : [];
      const semi = this.options.semicolons ? ';' : '';
      const declaration = `${this.exportKeyword()}type ${this.rootName}${typeParameters} = ${expr}${semi}`;
      this.rendered.push([...commentBlock, declaration].join('\n'));
      this.flushDeclarations();
    }

    return {
      code: `${this.rendered.join('\n\n')}\n`,
      rootName: this.rootName,
      typeCount: this.rendered.length
    };
  }

  private flushDeclarations(): void {
    while (this.cursor < this.declarations.length) {
      const declaration = this.declarations[this.cursor++];
      this.rendered.push(
        declaration.kind === 'enum'
          ? this.renderEnumDeclaration(declaration)
          : this.renderObjectDeclaration(declaration)
      );
    }
  }

  private renderObjectDeclaration(declaration: ObjectDeclaration): string {
    const commentBlock = this.options.keepComments
      ? this.formatComment(declaration.comments.join('\n'), '')
      : [];
    const fields = this.renderFields(declaration.type.fields, this.indent);
    const semi = this.options.semicolons ? ';' : '';
    const isRoot = declaration.name === this.rootName;
    const typeParameters = isRoot ? (this.meta.typeParameters ?? '') : '';
    const bases = isRoot ? (this.meta.heritage ?? []) : [];

    let body: string[];
    if (this.options.declarationKind === 'interface') {
      const heritage = bases.length > 0 ? ` extends ${bases.join(', ')}` : '';
      body = [
        `${this.exportKeyword()}interface ${declaration.name}${typeParameters}${heritage} {`,
        ...fields,
        '}'
      ];
    } else {
      const heritage = bases.length > 0 ? `${bases.join(' & ')} & ` : '';
      body = [
        `${this.exportKeyword()}type ${declaration.name}${typeParameters} = ${heritage}{`,
        ...fields,
        `}${semi}`
      ];
    }

    return [...commentBlock, ...body].join('\n');
  }

  private renderEnumDeclaration(declaration: EnumDeclaration): string {
    const { name, type } = declaration;
    const semi = this.options.semicolons ? ';' : '';

    // TypeScript enums only accept number/string members; a boolean-valued
    // directive therefore falls back to a literal union even in `enum` mode.
    const useUnion =
      this.options.enumStyle === 'union' ||
      type.members.some((member) => typeof member.value === 'boolean');
    if (useUnion) {
      const seen = new Set<string>();
      const values: string[] = [];
      for (const member of type.members) {
        const key = `${typeof member.value}:${String(member.value)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        values.push(this.renderEnumValue(member.value));
      }
      return `${this.exportKeyword()}type ${name} = ${values.join(' | ')}${semi}`;
    }

    const lines = [`${this.exportKeyword()}enum ${name} {`];
    type.members.forEach((member, index) => {
      const comma = index < type.members.length - 1 ? ',' : '';
      lines.push(
        `${this.indent}${this.renderEnumMemberName(member.name)} = ${this.renderEnumValue(member.value)}${comma}`
      );
    });
    lines.push('}');
    return lines.join('\n');
  }

  private renderEnumMemberName(name: string): string {
    return isValidIdentifier(name) && !isReservedTypeName(name) ? name : quoteKey(name, this.quote);
  }

  private renderEnumValue(value: EnumValue): string {
    if (typeof value === 'string') return quoteString(value, this.quote);
    if (typeof value === 'boolean') return value ? 'true' : 'false';
    return String(value);
  }

  private renderFields(fields: TypeField[], indent: string): string[] {
    const lines: string[] = [];
    const semi = this.options.semicolons ? ';' : '';

    for (const field of fields) {
      const leading = this.options.keepComments ? field.leading : [];

      if (field.raw !== undefined) {
        // TS input: method / index / call signatures are kept as written.
        if (leading.length > 0) {
          const doc = this.formatComment(leading.join('\n'), indent);
          if (doc.length > 0) lines.push(...doc);
        }
        lines.push(...this.renderRawMember(field.raw, indent, semi));
        continue;
      }

      const type = this.typeExpr(field.type, field.key, indent);
      const optional =
        field.optional && (field.explicitOptional || this.options.optionalWhenMissing) ? '?' : '';
      const readonly = field.readonly || this.options.readonly ? 'readonly ' : '';

      const trailing = this.options.keepComments ? field.trailing : undefined;
      const multiLineTrailing = trailing && trailing.includes('\n') ? trailing : undefined;
      const inlineTrailing =
        trailing && !trailing.includes('\n') ? trailing.replace(/\s+/g, ' ').trim() : undefined;

      const docParts = [...leading];
      if (multiLineTrailing) docParts.push(multiLineTrailing);

      if (docParts.length > 0) {
        const doc = this.formatComment(docParts.join('\n'), indent);
        if (doc.length > 0) lines.push(...doc);
      }

      const key = quoteKey(field.key, this.quote);
      const trailingSuffix = inlineTrailing ? ` // ${inlineTrailing}` : '';
      lines.push(`${indent}${readonly}${key}${optional}: ${type}${semi}${trailingSuffix}`);
    }

    return lines;
  }

  /** Re-indent a member copied verbatim from TypeScript input. */
  private renderRawMember(raw: string, indent: string, semi: string): string[] {
    const lines = raw.split(/\r\n|\r|\n/);
    const first = lines[0].trim();
    if (lines.length === 1) return [`${indent}${first}${endsWithSemicolon(first) ? '' : semi}`];

    const rest = lines.slice(1);
    const shared = commonIndent(rest);
    const body = rest.map((line) => `${indent}${line.slice(shared).replace(/\s+$/, '')}`);
    const last = body[body.length - 1].trimEnd();
    if (!endsWithSemicolon(last)) body[body.length - 1] = `${last}${semi}`;
    return [`${indent}${first}`, ...body];
  }

  /** Verbatim type expressions keep their text; simple literals follow the quote setting. */
  private rawType(text: string): string {
    const match = /^(?:'([^'\\]*)'|"([^"\\]*)")$/.exec(text);
    if (!match) return text;
    return quoteString(match[1] ?? match[2], this.quote);
  }

  private typeExpr(type: TypeNode, suggestion: string, indent: string): string {
    switch (type.kind) {
      case 'primitive':
        return type.name;
      case 'unknown':
        return 'unknown';
      case 'raw':
        return this.rawType(type.text);
      case 'object':
        if (type.fields.length === 0) return 'Record<string, unknown>';
        return this.options.extractNestedTypes
          ? this.nameObject(type, suggestion)
          : this.inlineObject(type, indent);
      case 'enum':
        return this.nameEnum(type, suggestion);
      case 'array': {
        const elementSuggestion =
          type.element.kind !== 'array' &&
          this.options.singularizeNames &&
          this.containsNamedType(type.element)
            ? singularize(suggestion)
            : suggestion;
        const inner = this.typeExpr(type.element, elementSuggestion, indent);
        if (this.options.arrayStyle === 'generic') return `Array<${inner}>`;
        return type.element.kind === 'union' ? `(${inner})[]` : `${inner}[]`;
      }
      case 'union':
        return type.members.map((member) => this.typeExpr(member, suggestion, indent)).join(' | ');
    }
  }

  private inlineObject(type: { kind: 'object'; fields: TypeField[] }, indent: string): string {
    const innerIndent = indent + this.indent;
    const lines = this.renderFields(type.fields, innerIndent);
    return `{\n${lines.join('\n')}\n${indent}}`;
  }

  private containsNamedType(type: TypeNode): boolean {
    if (type.kind === 'object' || type.kind === 'enum') return true;
    if (type.kind === 'union') return type.members.some((member) => this.containsNamedType(member));
    if (type.kind === 'array') return this.containsNamedType(type.element);
    return false;
  }

  private nameObject(type: { kind: 'object'; fields: TypeField[] }, suggestion: string): string {
    const signature = typeSignature(type);
    if (this.options.dedupeTypes) {
      const existing = this.nameBySignature.get(signature);
      if (existing) return existing;
    }

    const name = this.uniqueName(toTypeName(suggestion, 'Item'));
    if (this.options.dedupeTypes) this.nameBySignature.set(signature, name);
    this.declarations.push({ kind: 'object', name, type, comments: [] });
    return name;
  }

  private nameEnum(type: EnumNode, suggestion: string): string {
    const signature = enumSignature(type);
    if (this.options.dedupeTypes) {
      const existing = this.enumNameBySignature.get(signature);
      if (existing) return existing;
    }

    const base = type.explicitName
      ? toTypeName(type.explicitName, 'Enum')
      : toTypeName(suggestion, 'Enum');
    const name = this.uniqueName(base);
    if (this.options.dedupeTypes) this.enumNameBySignature.set(signature, name);
    this.declarations.push({ kind: 'enum', name, type });
    return name;
  }

  private uniqueName(base: string): string {
    let name = base;
    let suffix = 1;
    while (this.usedNames.has(name)) {
      suffix++;
      name = `${base}${suffix}`;
    }
    this.usedNames.add(name);
    return name;
  }

  private exportKeyword(): string {
    return this.options.exported ? 'export ' : '';
  }

  private formatComment(text: string, indent: string): string[] {
    const cleaned = text.split(/\r\n|\r|\n/).map((line) => line.replace(/\s+$/, ''));

    while (cleaned.length > 0 && cleaned[0].trim() === '') cleaned.shift();
    while (cleaned.length > 0 && cleaned[cleaned.length - 1].trim() === '') cleaned.pop();
    if (cleaned.length === 0) return [];

    const escaped = cleaned.map((line) => line.replace(/\*\//g, '*\\/'));

    if (escaped.length === 1) {
      return [`${indent}/** ${escaped[0]} */`];
    }

    return [
      `${indent}/**`,
      ...escaped.map((line) => `${indent} * ${line}`.replace(/\s+$/, '')),
      `${indent} */`
    ];
  }
}

function endsWithSemicolon(text: string): boolean {
  const trimmed = text.trimEnd();
  return trimmed.endsWith(';') || trimmed.endsWith(',');
}

/** Smallest indentation shared by every non-empty line. */
function commonIndent(lines: string[]): number {
  let shared: number | undefined;
  for (const line of lines) {
    if (line.trim() === '') continue;
    const width = line.length - line.trimStart().length;
    shared = shared === undefined ? width : Math.min(shared, width);
  }
  return shared ?? 0;
}

export function emitTypeScript(
  root: TypeNode,
  rootComments: string[],
  options: EmitOptions,
  meta?: EmitMeta
): EmitResult {
  return new Emitter(options, meta).emit(root, rootComments);
}
