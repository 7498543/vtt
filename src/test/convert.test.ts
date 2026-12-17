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
    arrayStyle: 'bracket',
    extractNestedTypes: true,
    enumStyle: 'enum',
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
      ['export interface Root {', '  a: number;', '  /** 下一个字段 */', '  b: number;', '}'].join(
        '\n'
      )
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

  test('a dangling comma from copying one array element is ignored', () => {
    const element = [
      '{',
      '\t\t\t\t"id": 1,',
      '\t\t\t\t"execute_name": "ji",',
      '\t\t\t\t"reason": "添加别称",',
      '\t\t\t\t"type_name": "发块"',
      '\t\t\t},'
    ].join('\n');

    assert.equal(
      ts(element),
      [
        'export interface Root {',
        '  id: number;',
        '  execute_name: string;',
        '  reason: string;',
        '  type_name: string;',
        '}'
      ].join('\n')
    );
    assert.equal(
      ts('interface A {\n  a: string;\n},'),
      ['export interface Root {', '  a: string;', '}'].join('\n')
    );
    assert.equal(
      ts(['{"a":1},', '// 从数组里复制的最后一个元素'].join('\n')),
      ['export interface Root {', '  a: number;', '}'].join('\n')
    );
    assert.throws(() => convert('{"a":1}, {"b":2}'), /多余的内容 “{”/);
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
      [
        'export interface Root {',
        '  a: undefined;',
        '  b: unknown;',
        '  c: undefined[];',
        '}'
      ].join('\n')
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
    assert.equal(
      ts('{"id":1}', { rootName: 'api response' }).split('\n')[0],
      'export interface ApiResponse {'
    );
    assert.equal(ts('{"id":1}', { rootName: '2fa' }).split('\n')[0], 'export interface T2fa {');
    assert.equal(
      ts('{"id":1}', { rootName: 'Array' }).split('\n')[0],
      'export interface ArrayType {'
    );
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

describe('array style preference', () => {
  test('generic style uses Array<T>', () => {
    assert.equal(
      ts('{"tags":["a"],"list":[],"mix":[1,"a"]}', { arrayStyle: 'generic' }),
      [
        'export interface Root {',
        '  tags: Array<string>;',
        '  list: Array<unknown>;',
        '  mix: Array<number | string>;',
        '}'
      ].join('\n')
    );
  });

  test('generic style applies to root arrays', () => {
    assert.equal(
      ts('[{"id":1},{"id":2,"name":"A"}]', { arrayStyle: 'generic' }),
      [
        'export type Root = Array<RootItem>;',
        '',
        'export interface RootItem {',
        '  id: number;',
        '  name?: string;',
        '}'
      ].join('\n')
    );
  });

  test('generic style nests ordinary arrays', () => {
    assert.equal(
      ts('{"matrix":[[{"x":1}]]}', { arrayStyle: 'generic' }),
      [
        'export interface Root {',
        '  matrix: Array<Array<Matrix>>;',
        '}',
        '',
        'export interface Matrix {',
        '  x: number;',
        '}'
      ].join('\n')
    );
  });

  test('bracket style parenthesizes union element types', () => {
    assert.equal(
      ts('{"values":[1,"a",true]}'),
      ['export interface Root {', '  values: (number | string | boolean)[];', '}'].join('\n')
    );
  });
});

describe('nested type extraction preference', () => {
  test('keeps nested objects and arrays inline when disabled', () => {
    assert.equal(
      ts('{"user":{"id":1,"name":"Ada"},"tags":[{"id":1}]}', {
        extractNestedTypes: false
      }),
      [
        'export interface Root {',
        '  user: {',
        '    id: number;',
        '    name: string;',
        '  };',
        '  tags: {',
        '    id: number;',
        '  }[];',
        '}'
      ].join('\n')
    );
  });

  test('inlines nested object comments', () => {
    assert.equal(
      ts('{\n  "user": {\n    // 名称\n    "name": "Ada"\n  }\n}', {
        extractNestedTypes: false
      }),
      [
        'export interface Root {',
        '  user: {',
        '    /** 名称 */',
        '    name: string;',
        '  };',
        '}'
      ].join('\n')
    );
  });

  test('extracts array element objects when enabled', () => {
    assert.equal(
      ts('{"tags":[{"id":1}]}'),
      [
        'export interface Root {',
        '  tags: Tag[];',
        '}',
        '',
        'export interface Tag {',
        '  id: number;',
        '}'
      ].join('\n')
    );
  });
});

describe('enum inference from comments', () => {
  test('value list directive infers a string enum', () => {
    assert.equal(
      ts('{\n  // 枚举: active | inactive | banned\n  "status": "active"\n}'),
      [
        'export interface Root {',
        '  status: Status;',
        '}',
        '',
        'export enum Status {',
        '  Active = "active",',
        '  Inactive = "inactive",',
        '  Banned = "banned"',
        '}'
      ].join('\n')
    );
  });

  test('named enum directive reuses its name and member values', () => {
    assert.equal(
      ts(
        '{\n  // enum UserState { Active = "active", Disabled = "disabled" }\n  "state": "active"\n}'
      ),
      [
        'export interface Root {',
        '  state: UserState;',
        '}',
        '',
        'export enum UserState {',
        '  Active = "active",',
        '  Disabled = "disabled"',
        '}'
      ].join('\n')
    );
  });

  test('numeric enum directive keeps numeric values', () => {
    assert.equal(
      ts('{\n  // 枚举: 0=Off, 1=On\n  "enabled": 1\n}'),
      [
        'export interface Root {',
        '  enabled: Enabled;',
        '}',
        '',
        'export enum Enabled {',
        '  Off = 0,',
        '  On = 1',
        '}'
      ].join('\n')
    );
  });

  test('union style emits an alias', () => {
    assert.equal(
      ts('{\n  // 枚举：待支付 | 已支付\n  "status": "待支付"\n}', {
        enumStyle: 'union'
      }),
      [
        'export interface Root {',
        '  status: Status;',
        '}',
        '',
        'export type Status = "待支付" | "已支付";'
      ].join('\n')
    );
  });

  test('array field enum names are singularized', () => {
    assert.equal(
      ts('{\n  // 枚举: admin | user\n  "roles": ["admin"]\n}'),
      [
        'export interface Root {',
        '  roles: Role[];',
        '}',
        '',
        'export enum Role {',
        '  Admin = "admin",',
        '  User = "user"',
        '}'
      ].join('\n')
    );
  });

  test('directive is removed while the remaining comment is kept', () => {
    assert.equal(
      ts('{\n  // 用户状态\n  // 枚举: active | inactive\n  "status": "active" // 当前值\n}'),
      [
        'export interface Root {',
        '  /** 用户状态 */',
        '  status: Status; // 当前值',
        '}',
        '',
        'export enum Status {',
        '  Active = "active",',
        '  Inactive = "inactive"',
        '}'
      ].join('\n')
    );
  });

  test('comments without a value list are left untouched', () => {
    assert.equal(
      ts('{\n  // 枚举类型字段\n  "status": "active"\n}'),
      ['export interface Root {', '  /** 枚举类型字段 */', '  status: string;', '}'].join('\n')
    );
  });

  test('inference still works when comments are disabled', () => {
    assert.equal(
      ts('{\n  // 枚举: active | inactive\n  "status": "active"\n}', {
        keepComments: false
      }),
      [
        'export interface Root {',
        '  status: Status;',
        '}',
        '',
        'export enum Status {',
        '  Active = "active",',
        '  Inactive = "inactive"',
        '}'
      ].join('\n')
    );
  });

  test('inline nested enums are still declared', () => {
    assert.equal(
      ts('{\n  "inner": {\n    // 枚举: a | b\n    "status": "a"\n  }\n}', {
        extractNestedTypes: false
      }),
      [
        'export interface Root {',
        '  inner: {',
        '    status: Status;',
        '  };',
        '}',
        '',
        'export enum Status {',
        '  A = "a",',
        '  B = "b"',
        '}'
      ].join('\n')
    );
  });
  test('boolean enum values fall back to a literal union', () => {
    assert.equal(
      ts('{\n  // 枚举: true | false\n  "enabled": true\n}'),
      [
        'export interface Root {',
        '  enabled: Enabled;',
        '}',
        '',
        'export type Enabled = true | false;'
      ].join('\n')
    );
  });
});

describe('source names', () => {
  test('named wrappers become the root type name', () => {
    assert.equal(
      ts('const user = { id: 1 }', { preferSourceName: true }),
      ['export interface User {', '  id: number;', '}'].join('\n')
    );
  });

  test('typed, exported and bare assignments are recognized', () => {
    assert.equal(
      ts('export const apiResponse: ApiResponse = { ok: true }', { preferSourceName: true }),
      ['export interface ApiResponse {', '  ok: boolean;', '}'].join('\n')
    );
    assert.equal(parseSource('users = [{ id: 1 }]').sourceName, 'users');
    assert.equal(parseSource('const 用户 = { id: 1 }').sourceName, '用户');
  });

  test('the configured root name is used when no source name exists', () => {
    assert.equal(
      ts('{ id: 1 }', { preferSourceName: true }),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
    assert.equal(
      ts('export default { id: 1 }', { preferSourceName: true }),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
  });

  test('source names can be disabled or supplied from editor context', () => {
    assert.equal(
      ts('const user = { id: 1 }', { preferSourceName: false }),
      ['export interface Root {', '  id: number;', '}'].join('\n')
    );
    assert.equal(
      ts('{ id: 1 }', { preferSourceName: true, sourceNameOverride: 'account' }),
      ['export interface Account {', '  id: number;', '}'].join('\n')
    );
  });

  test('an array source name becomes the array type name', () => {
    assert.equal(
      convertToTypeScript('const users = [{ id: 1 }]', opts({ preferSourceName: true })).code.split(
        '\n'
      )[0],
      'export type Users = UsersItem[];'
    );
  });
});

describe('existing TypeScript input', () => {
  /** TypeScript input keeps the name it was declared with. */
  function tsIn(source: string, overrides: Partial<ConvertOptions> = {}): string {
    return ts(source, { preferSourceName: true, ...overrides });
  }

  test('an interface keeps its name, literal types and members', () => {
    assert.equal(
      tsIn(
        [
          'export interface AssignedCustomer {',
          '  customer_id: 58;',
          "  custom_name: '测试新分配';",
          '}'
        ].join('\n')
      ),
      [
        'export interface AssignedCustomer {',
        '  customer_id: 58;',
        '  custom_name: "测试新分配";',
        '}'
      ].join('\n')
    );
  });

  test('a type alias body is copied verbatim', () => {
    assert.equal(tsIn("type Status = 'a' | 'b';"), "export type Status = 'a' | 'b';");
    assert.equal(
      tsIn('type Maybe<T> = T extends string ? A : B;'),
      'export type Maybe<T> = T extends string ? A : B;'
    );
  });

  test('generics and extends are preserved', () => {
    assert.equal(
      tsIn(
        [
          'interface Page<T> extends Base<T>, Other {',
          '  items: T[];',
          '  total: number;',
          '}'
        ].join('\n')
      ),
      [
        'export interface Page<T> extends Base<T>, Other {',
        '  items: T[];',
        '  total: number;',
        '}'
      ].join('\n')
    );
  });

  test('extends becomes an intersection for type aliases', () => {
    assert.equal(
      tsIn(['interface Page extends Base {', '  total: number;', '}'].join('\n'), {
        declarationKind: 'type'
      }),
      ['export type Page = Base & {', '  total: number;', '};'].join('\n')
    );
  });

  test('readonly and optional modifiers survive', () => {
    assert.equal(
      tsIn(['interface User {', '  readonly id: number;', '  name?: string;', '}'].join('\n'), {
        optionalWhenMissing: false
      }),
      ['export interface User {', '  readonly id: number;', '  name?: string;', '}'].join('\n')
    );
  });

  test('method and index signatures are kept as written', () => {
    assert.equal(
      tsIn(
        [
          'interface Api {',
          '  get(id: string): Promise<Foo>;',
          '  [key: string]: unknown;',
          '}'
        ].join('\n')
      ),
      [
        'export interface Api {',
        '  get(id: string): Promise<Foo>;',
        '  [key: string]: unknown;',
        '}'
      ].join('\n')
    );
  });

  test('nested object type literals are still expanded', () => {
    assert.equal(
      tsIn(['interface User {', '  address: { city: string };', '}'].join('\n')),
      [
        'export interface User {',
        '  address: Address;',
        '}',
        '',
        'export interface Address {',
        '  city: string;',
        '}'
      ].join('\n')
    );
  });

  test('comments above members become JSDoc', () => {
    assert.equal(
      tsIn(['interface User {', '  /** 用户 ID */', '  id: number;', '}'].join('\n')),
      ['export interface User {', '  /** 用户 ID */', '  id: number;', '}'].join('\n')
    );
  });

  test('unsupported declarations are passed through unchanged', () => {
    const mapped = ['type Mapped<T> = {', '  [K in keyof T]: T[K];', '};'].join('\n');
    assert.equal(tsIn(mapped), mapped);

    const twoInterfaces = [
      'interface A {',
      '  a: string;',
      '}',
      '',
      'interface B {',
      '  b: string;',
      '}'
    ].join('\n');
    assert.equal(tsIn(twoInterfaces), twoInterfaces);

    const enumSource = ['enum Color {', '  Red = 1,', '  Blue = 2', '}'].join('\n');
    assert.equal(tsIn(enumSource), enumSource);
  });

  test('a dangling comma after the declaration is ignored', () => {
    assert.equal(
      tsIn(['interface A {', '  a: string;', '},'].join('\n')),
      ['export interface A {', '  a: string;', '}'].join('\n')
    );
  });

  test('the declaration name is reused as the root type name', () => {
    assert.equal(parseSource('interface User { id: number }').sourceName, 'User');
    assert.equal(parseSource('export declare type Alias = string;').sourceName, 'Alias');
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
