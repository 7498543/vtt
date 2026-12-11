import { toPascalCase } from './naming';

export type EnumValue = string | number | boolean;

export interface EnumMember {
  name: string;
  value: EnumValue;
}

/** A TypeScript enum definition inferred from a comment directive. */
export interface EnumNode {
  kind: 'enum';
  /** Name written in the comment (`enum Status { ... }`), if any. */
  explicitName?: string;
  members: EnumMember[];
}

export interface EnumDirective {
  definition: EnumNode;
  /** Comments with the enum directive removed. */
  cleanedComments: string[];
}

const KEYWORD = /(?:enum(?![A-Za-z0-9_$])|枚举)/i;
const NAMED_ENUM = /(?:enum(?![A-Za-z0-9_$])|枚举)\s+([A-Za-z_$][\w$]*)\s*\{([\s\S]*?)\}/i;
const LIST_SEPARATOR = /[|,，、;；\n]+/;
const HAS_LIST_SYNTAX = /[|,，、;；\n=:：]/;

interface CommentSegment {
  text: string;
  start: number;
}

/**
 * Find an enum declaration in comments such as:
 *
 *   // 枚举: active | inactive | banned
 *   // enum Status { Active = "active", Disabled = "disabled" }
 *   /** 状态枚举（0=关闭, 1=开启） *\/
 *
 * The directive itself is removed from the comments handed back to the
 * emitter, so it is never repeated as a field JSDoc.
 */
export function findEnumDirective(comments: string[]): EnumDirective | undefined {
  if (comments.length === 0) return undefined;

  const { text, segments } = joinComments(comments);
  const keyword = KEYWORD.exec(text);
  if (!keyword) return undefined;

  const named = NAMED_ENUM.exec(text);
  if (named) {
    const members = parseEnumBody(named[2]);
    if (members.length > 0) {
      const end = named.index + named[0].length;
      return {
        definition: {
          kind: 'enum',
          explicitName: named[1],
          members
        },
        cleanedComments: stripRange(segments, named.index, end)
      };
    }
  }

  let rest = text.slice(keyword.index + keyword[0].length);
  rest = rest.replace(/^\s*[=:：]\s*/, '');

  // `enum Status: active | inactive` (name must be followed by a separator).
  let explicitName: string | undefined;
  const namedList = /^([A-Za-z_$][\w$]*)\s*[=:：]\s*/.exec(rest);
  if (namedList) {
    explicitName = namedList[1];
    rest = rest.slice(namedList[0].length);
  }

  rest = rest.trim();
  if (rest === '' || !HAS_LIST_SYNTAX.test(rest)) return undefined;

  const members = parseValueList(rest);
  if (members.length === 0) return undefined;

  return {
    definition: { kind: 'enum', explicitName, members },
    cleanedComments: stripRange(segments, keyword.index, text.length)
  };
}

export function enumSignature(node: EnumNode): string {
  return `e:${node.explicitName ?? ''}:${node.members
    .map((member) => `${member.name}=${typeof member.value}:${String(member.value)}`)
    .join(',')}`;
}

function joinComments(comments: string[]): { text: string; segments: CommentSegment[] } {
  const segments: CommentSegment[] = [];
  let offset = 0;
  for (const text of comments) {
    segments.push({ text, start: offset });
    offset += text.length + 1; // the newline used by join
  }
  return { text: comments.join('\n'), segments };
}

function stripRange(segments: CommentSegment[], start: number, end: number): string[] {
  const result: string[] = [];
  for (const segment of segments) {
    const segmentEnd = segment.start + segment.text.length;
    if (segmentEnd <= start || segment.start >= end) {
      result.push(segment.text);
      continue;
    }

    const overlapStart = Math.max(start, segment.start);
    const overlapEnd = Math.min(end, segmentEnd);
    const prefix = segment.text
      .slice(0, overlapStart - segment.start)
      .replace(/\s+$/, '')
      .trim();
    if (prefix) result.push(prefix);
    if (overlapEnd === segmentEnd) continue;

    const suffix = segment.text.slice(overlapEnd - segment.start).trim();
    if (suffix) result.push(suffix);
  }
  return result;
}

function parseEnumBody(body: string): EnumMember[] {
  const members: EnumMember[] = [];
  const used = new Set<string>();

  for (const raw of body.split(/,|;|\n/)) {
    const item = raw.replace(/\/\/.*$/, '').trim();
    if (!item || item.startsWith('//')) continue;

    const separator = splitFirstSeparator(item);
    let label: string;
    let value: EnumValue | undefined;

    if (separator) {
      const [left, right] = separator;
      const leftLiteral = parseLiteral(left);
      const rightLiteral = parseLiteral(right);

      if (leftLiteral !== undefined && rightLiteral === undefined) {
        value = leftLiteral;
        label = right;
      } else if (leftLiteral === undefined && rightLiteral !== undefined) {
        label = left;
        value = rightLiteral;
      } else if (leftLiteral !== undefined && rightLiteral !== undefined) {
        label = left;
        value = rightLiteral;
      } else {
        label = left;
        value = right;
      }
    } else {
      const literal = parseLiteral(item);
      value = literal ?? item;
      label = deriveMemberName(value, members.length);
    }

    label = cleanLabel(label);
    if (!label) label = deriveMemberName(value ?? item, members.length);
    if (!label) continue;

    const name = uniqueMemberName(label, used);
    members.push({ name, value: value as EnumValue });
  }

  return members;
}

function parseValueList(text: string): EnumMember[] {
  const members: EnumMember[] = [];
  const used = new Set<string>();

  for (const raw of text.replace(/\}\s*$/, '').split(LIST_SEPARATOR)) {
    const item = cleanItem(raw);
    if (!item) continue;

    const separator = splitFirstSeparator(item);
    let label: string;
    let value: EnumValue;

    if (separator) {
      const [left, right] = separator;
      const leftLiteral = parseLiteral(left);
      const rightLiteral = parseLiteral(right);

      if (leftLiteral !== undefined && rightLiteral === undefined) {
        value = leftLiteral;
        label = right;
      } else if (leftLiteral === undefined && rightLiteral !== undefined) {
        label = left;
        value = rightLiteral;
      } else if (leftLiteral !== undefined && rightLiteral !== undefined) {
        label = left;
        value = rightLiteral;
      } else {
        label = left;
        value = right;
      }
    } else {
      const literal = parseLiteral(item);
      value = literal ?? item;
      label = deriveMemberName(value, members.length);
    }

    label = cleanLabel(label);
    if (!label) label = deriveMemberName(value, members.length);
    if (!label) continue;

    members.push({ name: uniqueMemberName(label, used), value });
  }

  return members;
}

function splitFirstSeparator(text: string): [string, string] | undefined {
  let quote: string | undefined;
  for (let index = 0; index < text.length; index++) {
    const ch = text[index];
    if (quote) {
      if (ch === '\\') index++;
      else if (ch === quote) quote = undefined;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '=' || ch === ':' || ch === '：') {
      return [text.slice(0, index).trim(), text.slice(index + 1).trim()];
    }
  }
  return undefined;
}

function cleanItem(text: string): string {
  return text
    .trim()
    .replace(/[。；;]+$/, '')
    .replace(/\s*(?:（[^）]*）|\([^)]*\))\s*$/, '')
    .trim();
}

function cleanLabel(text: string): string {
  const trimmed = text.trim();
  const quoted = decodeQuoted(trimmed);
  return quoted ?? trimmed;
}

function deriveMemberName(value: EnumValue | string, index: number): string {
  if (typeof value === 'number') return `Value${index + 1}`;
  if (typeof value === 'boolean') return value ? 'True' : 'False';
  return toPascalCase(value, '') || `Value${index + 1}`;
}

function uniqueMemberName(name: string, used: Set<string>): string {
  let candidate = name || 'Value';
  let suffix = 1;
  while (used.has(candidate)) {
    suffix++;
    candidate = `${name}${suffix}`;
  }
  used.add(candidate);
  return candidate;
}

function parseLiteral(text: string): EnumValue | undefined {
  const trimmed = text.trim();
  const quoted = decodeQuoted(trimmed);
  if (quoted !== undefined) return quoted;

  if (
    /^-?(?:0[xX][0-9a-fA-F]+|0[bB][01]+|0[oO][0-7]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)$/.test(trimmed)
  ) {
    const number = Number(trimmed);
    if (Number.isFinite(number)) return number;
  }

  if (/^true$/i.test(trimmed)) return true;
  if (/^false$/i.test(trimmed)) return false;
  return undefined;
}

function decodeQuoted(text: string): string | undefined {
  if (text.length < 2) return undefined;
  const quote = text[0];
  if ((quote !== '"' && quote !== "'" && quote !== '`') || text[text.length - 1] !== quote) {
    return undefined;
  }

  let result = '';
  for (let index = 1; index < text.length - 1; index++) {
    const ch = text[index];
    if (ch !== '\\') {
      result += ch;
      continue;
    }

    const next = text[++index];
    if (next === undefined) break;
    switch (next) {
      case 'n':
        result += '\n';
        break;
      case 'r':
        result += '\r';
        break;
      case 't':
        result += '\t';
        break;
      case 'b':
        result += '\b';
        break;
      case 'f':
        result += '\f';
        break;
      case 'v':
        result += '\v';
        break;
      case '0':
        result += '\0';
        break;
      case 'x': {
        const hex = text.slice(index + 1, index + 3);
        if (/^[0-9a-fA-F]{2}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          index += 2;
        }
        break;
      }
      case 'u': {
        if (text[index + 1] === '{') {
          const close = text.indexOf('}', index + 2);
          const hex = close === -1 ? '' : text.slice(index + 2, close);
          if (/^[0-9a-fA-F]+$/.test(hex)) {
            result += String.fromCodePoint(parseInt(hex, 16));
            index = close;
          }
          break;
        }
        const hex = text.slice(index + 1, index + 5);
        if (/^[0-9a-fA-F]{4}$/.test(hex)) {
          result += String.fromCharCode(parseInt(hex, 16));
          index += 4;
        }
        break;
      }
      default:
        result += next;
        break;
    }
  }
  return result;
}
