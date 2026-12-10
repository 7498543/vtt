import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  convertToTypeScript,
  formatParseError,
  parseSource,
  type ConvertOptions
} from '../core/convert';

function opts(overrides: Partial<ConvertOptions> = {}): ConvertOptions {
  return {
    rootName: 'Root',
    declarationKind: 'interface',
    exported: true,
    keepComments: true,
    indentSize: 2,
    useTabs: false,
    semicolons: true,
    quoteStyle: 'double',
    readonly: false,
    optionalWhenMissing: true,
    singularizeNames: true,
    dedupeTypes: true,
    ...overrides
  };
}

function convert(source: string, overrides: Partial<ConvertOptions> = {}): string {
  return convertToTypeScript(source, opts(overrides)).code;
}

function ts(source: string, overrides: Partial<ConvertOptions> = {}): string {
  return convert(source, overrides).trimEnd();
}

describe('basic conversion', () => {
  test('JSON object becomes an exported interface', () => {
    assert.equal(
      ts('{"id":1,"name":"Ada","admin":true}'),
      [
        'export interface Root {',
        '  id: number;',
        '  name: string;',
        '  admin: boolean;',
        '}'
      ].join('\n')
    );
  });

  test('nested objects become named interfaces', () => {
    assert.equal(
      ts('{"user":{"id":1,"name":"Ada"},"address":{"city":"SH","zip":200000}}'),
      [
        'export interface Root {',
        '  user: User;',
        '  address: Address;',
        '}',
        '',
        'export interface User {',
        '  id: number;',
        '  name: string;',
        '}',
        '',
        'export interface Address {',
        '  city: string;',
        '  zip: number;',
        '}'
      ].join('\n')
    );
  });

  test('arrays of primitives and empty containers', () => {
    assert.equal(
      ts('{"tags":["a"],"list":[],"empty":{}}'),
      [
        'export interface Root {',
        '  tags: string[];',
        '  list: unknown[];',
        '  empty: Record<string, unknown>;',
        '}'
      ].join('\n')
    );
  });

  test('root arrays create a type alias and an item interface', () => {
    assert.equal(
      ts('[{"id":1},{"id":2}]'),
      [
        'export type Root = RootItem[];',
        '',
        'export interface RootItem {',
        '  id: number;',
        '}'
      ].join('\n')
    );
  });

  test('root primitives and empty objects are type aliases', () => {
    assert.equal(ts('"hello"'), 'export type Root = string;');
    assert.equal(ts('{}'), 'export type Root = Record<string, unknown>;');
    assert.equal(ts('[]'), 'export type Root = unknown[];');
  });

  test('mixed primitive arrays become unions', () => {
    assert.equal(
      ts('{"value":[1,"a",true,null]}'),
      ['export interface Root {', '  value: (number | string | boolean | null)[];', '}'].join('\n')
    );
  });

  test('nested arrays of objects', () => {
    assert.equal(
      ts('{"matrix":[[{"x":1}],[{"x":2}]]}'),
      [
        'export interface Root {',
        '  matrix: Matrix[][];',
        '}',
        '',
        'export interface Matrix {',
        '  x: number;',
        '}'
      ].join('\n')
    );
  });
});

describe('array item merging', () => {
  test('missing fields become optional and comments are kept once', () => {
    assert.equal(
      ts('{"users":[{"id":1,"name":"A"},{"id":2}]}'),
      [
        'export interface Root {',
        '  users: User[];',
        '}',
        '',
        'export interface User {',
        '  id: number;',
        '  name?: string;',
        '}'
      ].join('\n')
    );
  });

  test('optionalWhenMissing=false keeps fields required', () => {
    assert.equal(
      ts('{"users":[{"id":1,"name":"A"},{"id":2}]}', { optionalWhenMissing: false }),
      [
        'export interface Root {',
        '  users: User[];',
        '}',
        '',
        'export interface User {',
        '  id: number;',
        '  name: string;',
        '}'
      ].join('\n')
    );
  });

  test('different object shapes merge field by field', () => {
    assert.equal(
      ts('[{"a":{"x":1}},{"a":{"y":2}}]'),
      [
        'export type Root = RootItem[];',
        '',
        'export interface RootItem {',
        '  a: A;',
        '}',
        '',
        'export interface A {',
        '  x?: number;',
        '  y?: number;',
        '}'
      ].join('\n')
    );
  });

  test('object types in arrays are unified', () => {
    assert.equal(
      ts('{"items":[{"kind":"a","a":1},{"kind":"b","b":true}]}'),
      [
        'export interface Root {',
        '  items: Item[];',
        '}',
        '',
        'export interface Item {',
        '  kind: string;',
        '  a?: number;',
        '  b?: boolean;',
        '}'
      ].join('\n')
    );
  });
});

describe('comments', () => {
  test('line, block and trailing comments become JSDoc', () => {
    assert.equal(
      ts('{\n  // 用户 ID\n  "id": 1, // 主键\n  /*\n   * 名称\n   */\n  "name": "Ada"\n}'),
      [
        'export interface Root {',
        '  /** 用户 ID */',
        '  id: number; // 主键',
        '  /** 名称 */',
        '  name: string;',
        '}'
      ].join('\n')
    );
  });

  test('multi-line comments use a JSDoc block', () => {
    assert.equal(
      ts('{\n  // 第一行\n  // 第二行\n  "id": 1\n}'),
      [
        'export interface Root {',
        '  /**',
        '   * 第一行',
        '   * 第二行',
        '   */',
        '  id: number;',
        '}'
      ].join('\n')
    );
  });

  test('keepComments=false drops all comments', () => {
    assert.equal(
      ts('{\n  // 用户 ID\n  "id": 1 // 主键\n}', { keepComments: false }),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
  });

  test('comments before the root value become a root JSDoc', () => {
    assert.equal(
      ts('// 接口响应\n{"code":0}'),
      ['/** 接口响应 */', 'export interface Root {', '  code: number;', '}'].join('\n')
    );
  });

  test('a comment before the comma is kept for the next member', () => {
    assert.equal(
      ts('{\n  "a": 1\n  // 下一个字段\n  , "b": 2\n}'),
      [
        'export interface Root {',
        '  a: number;',
        '  /** 下一个字段 */',
        '  b: number;',
        '}'
      ].join('\n')
    );
  });

  test('closing JSDoc terminators are escaped', () => {
    assert.equal(
      ts('{\n  // a */ b\n  "id": 1\n}'),
      ['export interface Root {', '  /** a *\\/ b */', '  id: number;', '}'].join('\n')
    );
  });
});

describe('JSONC and JavaScript literals', () => {
  test('single quotes, unquoted keys, trailing commas and const wrapper', () => {
    assert.equal(
      ts("const config = { id: 1, name: 'Ada', nested: { ok: true, }, };"),
      [
        'export interface Root {',
        '  id: number;',
        '  name: string;',
        '  nested: Nested;',
        '}',
        '',
        'export interface Nested {',
        '  ok: boolean;',
        '}'
      ].join('\n')
    );
  });

  test('export const and other declaration wrappers are tolerated', () => {
    assert.equal(
      ts('export const config = { id: 1 } as const;'),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
    assert.equal(
      ts('var legacy = { ok: true };'),
      ['export interface Root {', '  ok: boolean;', '}'].join('\n')
    );
  });

  test('export default and as const wrappers are tolerated', () => {
    assert.equal(
      ts('export default { id: 1 } as const;'),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
  });

  test('escaped strings, unicode keys and numeric keys', () => {
    assert.equal(
      ts('{"a\\u0062":1,"中 文":"x","0":"zero"}'),
      [
        'export interface Root {',
        '  ab: number;',
        '  "中 文": string;',
        '  "0": string;',
        '}'
      ].join('\n')
    );
  });

  test('control characters in keys are escaped', () => {
    assert.equal(
      ts('{"a\\u0001b":1,"line\\u2028break":2}'),
      [
        'export interface Root {',
        '  "a\\u0001b": number;',
        '  "line\\u2028break": number;',
        '}'
      ].join('\n')
    );
  });

  test('undefined and unknown identifiers', () => {
    assert.equal(
      ts('{a: undefined, b: someEnumValue, c: [undefined]}'),
      ['export interface Root {', '  a: undefined;', '  b: unknown;', '  c: undefined[];', '}'].join('\n')
    );
  });

  test('duplicate keys are merged conservatively', () => {
    assert.equal(
      ts('{"a":1,"a":"x"}'),
      ['export interface Root {', '  a: number | string;', '}'].join('\n')
    );
  });
});

describe('options', () => {
  test('type aliases, no export, readonly and 4 spaces', () => {
    assert.equal(
      ts('{"user":{"id":1}}', {
        declarationKind: 'type',
        exported: false,
        readonly: true,
        indentSize: 4
      }),
      [
        'type Root = {',
        '    readonly user: User;',
        '};',
        '',
        'type User = {',
        '    readonly id: number;',
        '};'
      ].join('\n')
    );
  });

  test('single quotes and no semicolons', () => {
    assert.equal(
      ts('{"first-name":"Ada","id":1}', { quoteStyle: 'single', semicolons: false }),
      ['export interface Root {', "  'first-name': string", '  id: number', '}'].join('\n')
    );
  });

  test('tabs', () => {
    assert.equal(
      ts('{"id":1}', { useTabs: true }),
      ['export interface Root {', '\tid: number;', '}'].join('\n')
    );
  });

  test('root name is sanitized for TypeScript', () => {
    assert.equal(ts('{"id":1}', { rootName: 'api response' }).split('\n')[0], 'export interface ApiResponse {');
    assert.equal(ts('{"id":1}', { rootName: '2fa' }).split('\n')[0], 'export interface T2fa {');
    assert.equal(ts('{"id":1}', { rootName: 'Array' }).split('\n')[0], 'export interface ArrayType {');
    assert.equal(ts('{"id":1}', { rootName: '配置' }).split('\n')[0], 'export interface 配置 {');
  });

  test('array element names are singularized', () => {
    assert.equal(
      ts('{"users":[{"id":1}],"companies":[{"id":1}],"statuses":[{"id":1}],"boxes":[{"id":1}]}', {
        dedupeTypes: false
      }),
      [
        'export interface Root {',
        '  users: User[];',
        '  companies: Company[];',
        '  statuses: Status[];',
        '  boxes: Box[];',
        '}',
        '',
        'export interface User {',
        '  id: number;',
        '}',
        '',
        'export interface Company {',
        '  id: number;',
        '}',
        '',
        'export interface Status {',
        '  id: number;',
        '}',
        '',
        'export interface Box {',
        '  id: number;',
        '}'
      ].join('\n')
    );
  });

  test('identical structures reuse one type name', () => {
    assert.equal(
      ts('{"a":{"x":1},"b":{"x":2}}', { dedupeTypes: true }),
      [
        'export interface Root {',
        '  a: A;',
        '  b: A;',
        '}',
        '',
        'export interface A {',
        '  x: number;',
        '}'
      ].join('\n')
    );
  });

  test('dedupeTypes=false declares both', () => {
    assert.equal(
      ts('{"a":{"x":1},"b":{"x":2}}', { dedupeTypes: false }),
      [
        'export interface Root {',
        '  a: A;',
        '  b: B;',
        '}',
        '',
        'export interface A {',
        '  x: number;',
        '}',
        '',
        'export interface B {',
        '  x: number;',
        '}'
      ].join('\n')
    );
  });

  test('name collisions get numeric suffixes', () => {
    assert.equal(
      ts('{"left":{"node":{"x":1}},"right":{"node":{"y":2}}}'),
      [
        'export interface Root {',
        '  left: Left;',
        '  right: Right;',
        '}',
        '',
        'export interface Left {',
        '  node: Node;',
        '}',
        '',
        'export interface Right {',
        '  node: Node2;',
        '}',
        '',
        'export interface Node {',
        '  x: number;',
        '}',
        '',
        'export interface Node2 {',
        '  y: number;',
        '}'
      ].join('\n')
    );
  });
});

describe('parser errors', () => {
  test('empty input', () => {
    assert.throws(() => convert('  '), /内容为空/);
  });

  test('unterminated object', () => {
    assert.throws(() => convert('{"a":1'), /对象没有闭合/);
  });

  test('unterminated array', () => {
    assert.throws(() => convert('[1,2'), /数组没有闭合/);
  });

  test('missing colon', () => {
    assert.throws(() => convert('{"a" 1}'), /缺少 “:”/);
  });

  test('trailing content', () => {
    assert.throws(() => convert('{"a":1} extra'), /多余的内容 “extra”/);
  });

  test('unterminated string and block comment', () => {
    assert.throws(() => convert('{"a":"x}'), /字符串没有闭合/);
    assert.throws(() => convert('{/* nope'), /块注释没有闭合/);
  });

  test('parse errors include line and column', () => {
    try {
      convert('{\n  "a" 1\n}');
      assert.fail('should have thrown');
    } catch (error) {
      const message = formatParseError(error);
      assert.match(message, /第 2 行，第 7 列/);
    }
  });

  test('deeply nested input hits the depth guard', () => {
    const source = '['.repeat(250) + ']'.repeat(250);
    assert.throws(() => parseSource(source), /嵌套层级过深/);
  });
});