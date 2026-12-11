import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, test } from 'node:test';
import { parseJsonc, resolveTypeFileTarget } from '../fileTarget';

function tempWorkspace(): string {
  return mkdtempSync(path.join(tmpdir(), 'vtt-file-target-'));
}

function touch(filePath: string, content = ''): void {
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function cleanup(root: string): void {
  rmSync(root, { recursive: true, force: true });
}

describe('type file placement', () => {
  test('uses a .d.ts directory in the current directory', async () => {
    const root = tempWorkspace();
    try {
      touch(path.join(root, 'src', 'types.d.ts'));
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'src', 'example.ts'),
        workspaceRoot: root,
        typeName: 'Root'
      });
      assert.equal(target.filePath, path.join(root, 'src', 'Root.d.ts'));
      assert.equal(target.source, 'current-directory');
    } finally {
      cleanup(root);
    }
  });

  test('walks up to the nearest directory containing a .d.ts file', async () => {
    const root = tempWorkspace();
    try {
      touch(path.join(root, 'src', 'global.d.ts'));
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'src', 'core', 'example.ts'),
        workspaceRoot: root,
        typeName: 'User'
      });
      assert.equal(target.filePath, path.join(root, 'src', 'User.d.ts'));
      assert.equal(target.source, 'ancestor-directory');
    } finally {
      cleanup(root);
    }
  });

  test('falls back to tsconfig compilerOptions.rootDir', async () => {
    const root = tempWorkspace();
    try {
      mkdirSync(path.join(root, 'src'), { recursive: true });
      touch(
        path.join(root, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: { rootDir: 'src', outDir: 'dist' }
        })
      );
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'main.ts'),
        workspaceRoot: root,
        typeName: 'Root'
      });
      assert.equal(target.filePath, path.join(root, 'src', 'Root.d.ts'));
      assert.equal(target.source, 'tsconfig-root');
    } finally {
      cleanup(root);
    }
  });

  test('reads JSONC tsconfig with comments and trailing commas', async () => {
    const root = tempWorkspace();
    try {
      mkdirSync(path.join(root, 'src'), { recursive: true });
      touch(
        path.join(root, 'tsconfig.json'),
        [
          '{',
          '  // project sources',
          '  "compilerOptions": {',
          '    "rootDir": "src", /* only sources */',
          '    "outDir": "dist",',
          '  },',
          '  "include": ["src/**/*.ts"],',
          '}'
        ].join('\n')
      );
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'main.ts'),
        workspaceRoot: root,
        typeName: 'Config'
      });
      assert.equal(target.filePath, path.join(root, 'src', 'Config.d.ts'));
      assert.equal(target.source, 'tsconfig-root');
    } finally {
      cleanup(root);
    }
  });

  test('never looks outside the workspace folder', async () => {
    const root = tempWorkspace();
    try {
      const project = path.join(root, 'project');
      touch(path.join(root, 'outside.d.ts'));
      touch(path.join(project, 'src', 'example.ts'));
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(project, 'src', 'example.ts'),
        workspaceRoot: project,
        typeName: 'Root'
      });
      assert.equal(target.filePath, path.join(project, 'src', 'Root.d.ts'));
      assert.equal(target.source, 'current-directory');
    } finally {
      cleanup(root);
    }
  });

  test('does not create the default directly in the project root', async () => {
    const root = tempWorkspace();
    try {
      mkdirSync(path.join(root, 'src'), { recursive: true });
      touch(
        path.join(root, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { rootDir: 'src' } })
      );
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'example.ts'),
        workspaceRoot: root,
        typeName: 'Root'
      });
      assert.notEqual(target.filePath, path.join(root, 'Root.d.ts'));
      assert.equal(target.filePath, path.join(root, 'src', 'Root.d.ts'));
    } finally {
      cleanup(root);
    }
  });

  test('sanitizes type names used as file names', async () => {
    const root = tempWorkspace();
    try {
      touch(path.join(root, 'src', 'types.d.ts'));
      const target = await resolveTypeFileTarget({
        activeFilePath: path.join(root, 'src', 'example.ts'),
        workspaceRoot: root,
        typeName: 'Foo/Bar'
      });
      assert.equal(target.filePath, path.join(root, 'src', 'Foo-Bar.d.ts'));
    } finally {
      cleanup(root);
    }
  });
});

describe('tsconfig parsing', () => {
  test('keeps comment markers inside strings', () => {
    const parsed = parseJsonc(
      '{ "compilerOptions": { "rootDir": "src" }, "url": "https://example.com//x" }'
    ) as { url: string };
    assert.equal(parsed.url, 'https://example.com//x');
  });
});
