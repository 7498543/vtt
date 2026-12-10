import { typeSignature, type TypeField, type TypeNode } from './infer';
import { quoteKey, singularize, toTypeName } from './naming';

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
}

export interface EmitResult {
  code: string;
  rootName: string;
  typeCount: number;
}

interface Declaration {
  name: string;
  type: { kind: 'object'; fields: TypeField[] };
  comments: string[];
}

class Emitter {
  private readonly declarations: Declaration[] = [];
  private readonly rendered: string[] = [];
  private readonly usedNames = new Set<string>();
  private readonly nameBySignature = new Map<string, string>();
  private readonly indent: string;
  private readonly quote: '"' | "'";
  private rootName = 'Root';
  private cursor = 0;

  constructor(private readonly options: EmitOptions) {
    this.indent = options.useTabs ? '\t' : ' '.repeat(Math.max(0, options.indentSize));
    this.quote = options.quoteStyle === 'single' ? "'" : '"';
  }

  emit(root: TypeNode, rootComments: string[]): EmitResult {
    this.rootName = this.uniqueName(toTypeName(this.options.rootName, 'Root'));

    if (root.kind === 'object' && root.fields.length > 0) {
      if (this.options.dedupeTypes) {
        this.nameBySignature.set(typeSignature(root), this.rootName);
      }
      this.declarations.push({
        name: this.rootName,
        type: root,
        comments: this.options.keepComments ? rootComments : []
      });
      this.flushDeclarations();
    } else {
      const expr = this.typeExpr(root, `${this.rootName}Item`);
      const commentBlock = this.options.keepComments
        ? this.formatComment(rootComments.join('\n'), '')
        : [];
      const semi = this.options.semicolons ? ';' : '';
      const declaration = `${this.exportKeyword()}type ${this.rootName} = ${expr}${semi}`;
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
      this.rendered.push(this.renderObjectDeclaration(declaration));
    }
  }

  private renderObjectDeclaration(declaration: Declaration): string {
    const commentBlock = this.options.keepComments
      ? this.formatComment(declaration.comments.join('\n'), '')
      : [];
    const fields = this.renderFields(declaration.type.fields);
    const semi = this.options.semicolons ? ';' : '';

    let body: string[];
    if (this.options.declarationKind === 'interface') {
      body = [
        `${this.exportKeyword()}interface ${declaration.name} {`,
        ...fields,
        '}'
      ];
    } else {
      body = [
        `${this.exportKeyword()}type ${declaration.name} = {`,
        ...fields,
        `}${semi}`
      ];
    }

    return [...commentBlock, ...body].join('\n');
  }

  private renderFields(fields: TypeField[]): string[] {
    const lines: string[] = [];
    const semi = this.options.semicolons ? ';' : '';

    for (const field of fields) {
      const type = this.typeExpr(field.type, field.key);
      const optional = field.optional && this.options.optionalWhenMissing ? '?' : '';
      const readonly = this.options.readonly ? 'readonly ' : '';

      let trailing = this.options.keepComments ? field.trailing : undefined;
      const multiLineTrailing = trailing && trailing.includes('\n') ? trailing : undefined;
      const inlineTrailing = trailing && !trailing.includes('\n')
        ? trailing.replace(/\s+/g, ' ').trim()
        : undefined;

      const leading = this.options.keepComments ? field.leading : [];
      const docParts = [...leading];
      if (multiLineTrailing) docParts.push(multiLineTrailing);

      if (docParts.length > 0) {
        const doc = this.formatComment(docParts.join('\n'), this.indent);
        if (doc.length > 0) lines.push(...doc);
      }

      const key = quoteKey(field.key, this.quote);
      const trailingSuffix = inlineTrailing ? ` // ${inlineTrailing}` : '';
      lines.push(`${this.indent}${readonly}${key}${optional}: ${type}${semi}${trailingSuffix}`);
    }

    return lines;
  }

  private typeExpr(type: TypeNode, suggestion: string): string {
    switch (type.kind) {
      case 'primitive':
        return type.name;
      case 'unknown':
        return 'unknown';
      case 'object':
        if (type.fields.length === 0) return 'Record<string, unknown>';
        return this.nameObject(type, suggestion);
      case 'array': {
        const elementSuggestion =
          type.element.kind !== 'array' && this.containsObject(type.element) && this.options.singularizeNames
            ? singularize(suggestion)
            : suggestion;
        const inner = this.typeExpr(type.element, elementSuggestion);
        return type.element.kind === 'union' ? `(${inner})[]` : `${inner}[]`;
      }
      case 'union':
        return type.members
          .map((member) => this.typeExpr(member, suggestion))
          .join(' | ');
    }
  }

  private containsObject(type: TypeNode): boolean {
    if (type.kind === 'object') return true;
    if (type.kind === 'union') return type.members.some((member) => this.containsObject(member));
    if (type.kind === 'array') return this.containsObject(type.element);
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
    this.declarations.push({ name, type, comments: [] });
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
    const cleaned = text
      .split(/\r\n|\r|\n/)
      .map((line) => line.replace(/\s+$/, ''));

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

export function emitTypeScript(
  root: TypeNode,
  rootComments: string[],
  options: EmitOptions
): EmitResult {
  return new Emitter(options).emit(root, rootComments);
}