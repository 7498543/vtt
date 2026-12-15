import { enumSignature, findEnumDirective, type EnumNode } from './enum';
import type { ParsedDocument, SourceEntry, SourceValue } from './parser';

export type PrimitiveName = 'string' | 'number' | 'boolean' | 'null' | 'undefined';

export interface TypeField {
  key: string;
  type: TypeNode;
  optional: boolean;
  /** TS input only: the member was declared optional with `?`, always kept. */
  explicitOptional?: boolean;
  /** TS input only: the member was declared `readonly`. */
  readonly?: boolean;
  leading: string[];
  trailing?: string;
  /** TS input only: a member that cannot be modelled, kept as written. */
  raw?: string;
}

export type TypeNode =
  | { kind: 'primitive'; name: PrimitiveName }
  | { kind: 'unknown' }
  | { kind: 'array'; element: TypeNode }
  | { kind: 'object'; fields: TypeField[] }
  | { kind: 'union'; members: TypeNode[] }
  /** A type expression copied verbatim from TypeScript input. */
  | { kind: 'raw'; text: string }
  | EnumNode;

const PRIMITIVE: Record<Exclude<PrimitiveName, 'null' | 'undefined'>, TypeNode> = {
  string: { kind: 'primitive', name: 'string' },
  number: { kind: 'primitive', name: 'number' },
  boolean: { kind: 'primitive', name: 'boolean' }
};

const NULL_TYPE: TypeNode = { kind: 'primitive', name: 'null' };
const UNDEFINED_TYPE: TypeNode = { kind: 'primitive', name: 'undefined' };
const UNKNOWN_TYPE: TypeNode = { kind: 'unknown' };

export function inferDocument(document: ParsedDocument): TypeNode {
  return inferValue(document.root);
}

export function inferValue(value: SourceValue): TypeNode {
  switch (value.kind) {
    case 'object':
      return inferObject(value.entries);
    case 'array':
      return {
        kind: 'array',
        element: value.items.length === 0 ? UNKNOWN_TYPE : mergeTypes(value.items.map(inferValue))
      };
    case 'string':
      return PRIMITIVE.string;
    case 'number':
      return PRIMITIVE.number;
    case 'boolean':
      return PRIMITIVE.boolean;
    case 'null':
      return NULL_TYPE;
    case 'undefined':
      return UNDEFINED_TYPE;
    case 'unknown':
      return UNKNOWN_TYPE;
    case 'typeText':
      return { kind: 'raw', text: value.text };
  }
}

function inferObject(entries: SourceEntry[]): TypeNode {
  const fields: TypeField[] = [];
  const byKey = new Map<string, TypeField>();

  for (const entry of entries) {
    if (entry.raw !== undefined) {
      // Method / index / call signatures from TS input are kept as written.
      fields.push({
        key: entry.key,
        type: UNKNOWN_TYPE,
        optional: false,
        leading: entry.leading,
        trailing: entry.trailing,
        raw: entry.raw
      });
      continue;
    }

    const leadingHint = findEnumDirective(entry.leading);
    const trailingHint = entry.trailing ? findEnumDirective([entry.trailing]) : undefined;

    let type = inferValue(entry.value);
    let leading = entry.leading;
    let trailing = entry.trailing;

    const enumNode = leadingHint?.definition ?? trailingHint?.definition;
    if (enumNode) {
      if (type.kind === 'array' && canCarryEnum(type.element)) {
        type = { kind: 'array', element: enumNode };
        leading = leadingHint ? leadingHint.cleanedComments : leading;
        if (trailingHint) trailing = trailingHint.cleanedComments[0];
      } else if (canCarryEnum(type)) {
        type = enumNode;
        leading = leadingHint ? leadingHint.cleanedComments : leading;
        if (trailingHint) trailing = trailingHint.cleanedComments[0];
      }
    }

    const existing = byKey.get(entry.key);
    if (existing) {
      // Duplicate keys in one literal: keep a conservative union of both.
      existing.type = mergeTypes([existing.type, type]);
      if (trailing) {
        existing.trailing = existing.trailing ? `${existing.trailing}\n${trailing}` : trailing;
      }
      continue;
    }

    const field: TypeField = {
      key: entry.key,
      type,
      optional: entry.optional ?? false,
      explicitOptional: entry.optional,
      readonly: entry.readonly,
      leading,
      trailing
    };
    byKey.set(entry.key, field);
    fields.push(field);
  }

  return { kind: 'object', fields };
}

function canCarryEnum(type: TypeNode): boolean {
  if (type.kind === 'unknown') return true;
  if (type.kind !== 'primitive') return false;
  return type.name === 'string' || type.name === 'number' || type.name === 'boolean';
}

/**
 * Merge value types observed at the same position (usually array items) into
 * one TypeScript type. Objects are unified field-by-field, missing fields
 * become optional, and identical primitive members collapse.
 */
export function mergeTypes(types: TypeNode[]): TypeNode {
  if (types.length === 0) return UNKNOWN_TYPE;
  if (types.length === 1) return types[0];

  const flattened: TypeNode[] = [];
  for (const type of types) {
    if (type.kind === 'union') flattened.push(...type.members);
    else flattened.push(type);
  }

  if (flattened.some((type) => type.kind === 'unknown')) return UNKNOWN_TYPE;

  const objects: Array<{ kind: 'object'; fields: TypeField[] }> = [];
  const arrays: Array<{ kind: 'array'; element: TypeNode }> = [];
  const others: TypeNode[] = [];
  const order: string[] = [];

  for (const type of flattened) {
    if (type.kind === 'object') {
      if (objects.length === 0) order.push('object');
      objects.push(type);
    } else if (type.kind === 'array') {
      if (arrays.length === 0) order.push('array');
      arrays.push(type);
    } else {
      const signature = typeSignature(type);
      if (!order.includes(signature)) {
        order.push(signature);
        others.push(type);
      }
    }
  }

  const merged: TypeNode[] = [];
  for (const item of order) {
    if (item === 'object') merged.push(mergeObjects(objects));
    else if (item === 'array') {
      merged.push({
        kind: 'array',
        element: mergeTypes(arrays.map((array) => array.element))
      });
    } else {
      const found = others.find((type) => typeSignature(type) === item);
      if (found) merged.push(found);
    }
  }

  if (merged.length === 1) return merged[0];
  return { kind: 'union', members: merged };
}

function mergeObjects(objects: Array<{ kind: 'object'; fields: TypeField[] }>): TypeNode {
  const total = objects.length;
  if (total === 1) return objects[0];

  const order: string[] = [];
  const occurrences = new Map<string, TypeField[]>();
  const verbatim: TypeField[] = [];

  for (const object of objects) {
    for (const field of object.fields) {
      if (field.raw !== undefined) {
        // Members kept as written cannot be merged; keep each distinct one.
        if (!verbatim.some((kept) => kept.raw === field.raw)) verbatim.push(field);
        continue;
      }
      const list = occurrences.get(field.key);
      if (list) {
        list.push(field);
      } else {
        occurrences.set(field.key, [field]);
        order.push(field.key);
      }
    }
  }

  const fields: TypeField[] = order.map((key) => {
    const list = occurrences.get(key)!;
    let leading: string[] = [];
    let trailing: string | undefined;

    for (const field of list) {
      if (field.leading.length) leading = mergeComments(leading, field.leading);
      if (field.trailing) trailing = trailing ?? field.trailing;
    }

    return {
      key,
      type: mergeTypes(list.map((field) => field.type)),
      optional: list.some((field) => field.optional) || list.length < total,
      explicitOptional: list.some((field) => field.explicitOptional) || undefined,
      readonly: list.every((field) => field.readonly) || undefined,
      leading,
      trailing
    };
  });

  return { kind: 'object', fields: [...fields, ...verbatim] };
}

function mergeComments(left: string[], right: string[]): string[] {
  if (left.length === 0) return right;
  if (right.length === 0) return left;
  // Prefer the first comment block; append distinct later ones.
  const rightText = right.join('\n');
  return left.join('\n').includes(rightText) ? left : [...left, ...right];
}

/** Stable structural signature, used to reuse identical type declarations. */
export function typeSignature(type: TypeNode): string {
  switch (type.kind) {
    case 'primitive':
      return `p:${type.name}`;
    case 'unknown':
      return 'unknown';
    case 'array':
      return `a(${typeSignature(type.element)})`;
    case 'object':
      return `o{${type.fields
        .map((field) => `${field.key}${field.optional ? '?' : ''}:${typeSignature(field.type)}`)
        .sort()
        .join(',')}}`;
    case 'union':
      return `u(${type.members.map(typeSignature).sort().join('|')})`;
    case 'raw':
      return `r(${type.text})`;
    case 'enum':
      return enumSignature(type);
  }
}
