import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { after, before, describe, it } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const logic = require('./.tmp/logic.cjs');

describe('splitCommandLine', () => {
  it('splits a simple command', () => {
    assert.deepEqual(logic.splitCommandLine('powershell.exe -NoLogo -NoProfile'), {
      file: 'powershell.exe',
      args: ['-NoLogo', '-NoProfile']
    });
  });

  it('keeps quoted executable paths with spaces intact', () => {
    assert.deepEqual(
      logic.splitCommandLine('"C:/Program Files/PowerShell/7/pwsh.exe" -NoLogo -NoExit'),
      {
        file: 'C:/Program Files/PowerShell/7/pwsh.exe',
        args: ['-NoLogo', '-NoExit']
      }
    );
  });

  it('supports quoted arguments and single quotes', () => {
    assert.deepEqual(
      logic.splitCommandLine(`pwsh -NoLogo -Command "Write-Host 'hello world'"`),
      {
        file: 'pwsh',
        args: ['-NoLogo', '-Command', "Write-Host 'hello world'"]
      }
    );
    assert.deepEqual(logic.splitCommandLine(`'C:/My Tools/pwsh.exe' -NoLogo`), {
      file: 'C:/My Tools/pwsh.exe',
      args: ['-NoLogo']
    });
  });

  it('supports escaped double quotes inside double quotes', () => {
    assert.deepEqual(logic.splitCommandLine('pwsh -Command "echo \\"hi\\""'), {
      file: 'pwsh',
      args: ['-Command', 'echo "hi"']
    });
  });

  it('collapses extra whitespace and keeps empty quoted arguments', () => {
    assert.deepEqual(logic.splitCommandLine('  pwsh   -NoLogo   ""  '), {
      file: 'pwsh',
      args: ['-NoLogo', '']
    });
  });

  it('throws on empty commands or unclosed quotes', () => {
    assert.throws(() => logic.splitCommandLine('   '), /trống/);
    assert.throws(() => logic.splitCommandLine('pwsh "unclosed'), /ngoặc kép/);
  });
});

describe('getEffectiveCommand', () => {
  it('keeps the default command on Windows', () => {
    assert.equal(logic.getEffectiveCommand('powershell.exe -NoLogo', 'win32'), 'powershell.exe -NoLogo');
  });

  it('maps the untouched default to pwsh on non-Windows platforms', () => {
    assert.equal(logic.getEffectiveCommand('powershell.exe -NoLogo', 'linux'), 'pwsh -NoLogo');
    assert.equal(logic.getEffectiveCommand('powershell.exe -NoLogo', 'darwin'), 'pwsh -NoLogo');
  });

  it('does not rewrite custom commands', () => {
    assert.equal(logic.getEffectiveCommand('powershell.exe -NoProfile', 'linux'), 'powershell.exe -NoProfile');
    assert.equal(logic.getEffectiveCommand('  pwsh -NoLogo  ', 'win32'), 'pwsh -NoLogo');
  });

  it('returns an empty string for blank commands', () => {
    assert.equal(logic.getEffectiveCommand('   ', 'win32'), '');
  });
});

describe('renderTemplate', () => {
  it('replaces ${ws} and ${workspaceFolder}, case-insensitively', () => {
    assert.equal(
      logic.renderTemplate('cd "${ws}" && echo "${WORKSPACEFOLDER}" && echo ${Ws}', 'D:/my app'),
      'cd "D:/my app" && echo "D:/my app" && echo D:/my app'
    );
  });

  it('does not interpret $ replacement patterns in workspace paths', () => {
    assert.equal(logic.renderTemplate('echo "${ws}"', "D:/a/$&/b"), 'echo "D:/a/$&/b"');
  });

  it('leaves unknown placeholders untouched', () => {
    assert.equal(logic.renderTemplate('echo "${other}" "${ws}"', 'C:/ws'), 'echo "${other}" "C:/ws"');
  });

  it('always uses the supplied VS Code workspaceFolder for ${ws}', () => {
    assert.equal(
      logic.renderTemplate('cd "${ws}" && echo ${workspaceFolder}', 'D:/vscode-folder'),
      'cd "D:/vscode-folder" && echo D:/vscode-folder'
    );
  });
});

describe('powershellLiteral', () => {
  it('escapes single quotes for PowerShell Set-Location', () => {
    assert.equal(logic.powershellLiteral("D:/O'Brien/run"), "'D:/O''Brien/run'");
  });
});

describe('sameResolvedPath', () => {
  it('compares Windows paths case-insensitively', () => {
    assert.equal(logic.sameResolvedPath('D:/Run', 'd:\\run', 'win32'), true);
    assert.equal(logic.sameResolvedPath('D:/Run', 'D:/Other', 'win32'), false);
  });
});

describe('sanitizeDelay', () => {
  it('defaults invalid values to 5000ms', () => {
    assert.equal(logic.sanitizeDelay(Number.NaN), 5000);
    assert.equal(logic.sanitizeDelay(undefined), 5000);
    assert.equal(logic.sanitizeDelay('abc'), 5000);
  });

  it('clamps negative, huge, and decimal values', () => {
    assert.equal(logic.sanitizeDelay(-100), 0);
    assert.equal(logic.sanitizeDelay(99999999), 600000);
    assert.equal(logic.sanitizeDelay(1234.6), 1235);
  });

  it('accepts a custom fallback for per-item delay', () => {
    assert.equal(logic.sanitizeDelay(undefined, 500), 500);
    assert.equal(logic.sanitizeDelay('abc', 500), 500);
    assert.equal(logic.sanitizeDelay(1200, 500), 1200);
  });
});

describe('normalizeItems', () => {
  it('keeps valid sets and strips unknown fields', () => {
    assert.deepEqual(
      logic.normalizeItems([
        {
          title: 'Build',
          startupCommand: 'npm run build',
          pasteText: 'git status',
          workspacePath: 'packages/app',
          delay: 1200,
          extra: 'ignored'
        },
        { title: 123, startupCommand: 'pwsh -NoLogo', pasteText: 42, workspacePath: '' }
      ]),
      [
        {
          title: 'Build',
          startupCommand: 'npm run build',
          pasteText: 'git status',
          workspacePath: 'packages/app',
          delay: 1200
        },
        {
          title: '',
          startupCommand: 'pwsh -NoLogo',
          pasteText: '',
          workspacePath: '${workspaceFolder}',
          delay: 500
        }
      ]
    );
  });

  it('accepts older field names from the split-list format', () => {
    assert.deepEqual(
      logic.normalizeItems([
        { title: 'Old', command: 'echo hi', text: 'cd "${ws}"', workspace: 'sub folder' }
      ]),
      [
        {
          title: 'Old',
          startupCommand: 'echo hi',
          pasteText: 'cd "${ws}"',
          workspacePath: 'sub folder',
          delay: 500
        }
      ]
    );
  });

  it('drops invalid entries and non-arrays', () => {
    assert.deepEqual(
      logic.normalizeItems([
        null,
        'nope',
        12,
        { title: 'Ok', startupCommand: 'echo hi', pasteText: '', workspacePath: 'D:/run' }
      ]),
      [
        {
          title: 'Ok',
          startupCommand: 'echo hi',
          pasteText: '',
          workspacePath: 'D:/run',
          delay: 500
        }
      ]
    );
    assert.deepEqual(logic.normalizeItems(undefined), []);
  });
});

describe('resolveWorkspace', () => {
  let tempRoot;
  let workspaceA;
  let workspaceB;
  let nested;
  let homeDir;
  let filePath;

  before(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-run-test-'));
    workspaceA = path.join(tempRoot, 'alpha');
    workspaceB = path.join(tempRoot, 'beta');
    nested = path.join(workspaceA, 'packages', 'app');
    homeDir = path.join(tempRoot, 'home');
    filePath = path.join(tempRoot, 'not-a-folder.txt');
    fs.mkdirSync(nested, { recursive: true });
    fs.mkdirSync(workspaceB, { recursive: true });
    fs.mkdirSync(homeDir, { recursive: true });
    fs.writeFileSync(filePath, 'x');
  });

  after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  const context = (folders) => ({
    workspaceFolders: folders,
    homeDir
  });

  it('resolves the default ${workspaceFolder} placeholder', () => {
    const result = logic.resolveWorkspace('${workspaceFolder}', context([{ name: 'alpha', path: workspaceA }]));
    assert.equal(result.path, path.normalize(workspaceA));
    assert.equal(result.source, 'workspaceFolder');
    assert.equal(result.exists, true);
    assert.equal(result.error, undefined);
  });

  it('treats an empty setting like ${workspaceFolder}', () => {
    const result = logic.resolveWorkspace('   ', context([{ name: 'alpha', path: workspaceA }]));
    assert.equal(result.path, path.normalize(workspaceA));
    assert.equal(result.source, 'workspaceFolder');
  });

  it('falls back to the home directory when no workspace is open', () => {
    const result = logic.resolveWorkspace('${workspaceFolder}', context([]));
    assert.equal(result.path, path.normalize(homeDir));
    assert.equal(result.source, 'fallback');
    assert.equal(result.exists, true);
    assert.equal(result.error, undefined);
  });

  it('resolves custom absolute paths', () => {
    const result = logic.resolveWorkspace(workspaceB, context([{ name: 'alpha', path: workspaceA }]));
    assert.equal(result.path, path.normalize(workspaceB));
    assert.equal(result.source, 'custom');
    assert.equal(result.exists, true);
  });

  it('resolves relative paths against the workspace folder', () => {
    const result = logic.resolveWorkspace('packages/app', context([{ name: 'alpha', path: workspaceA }]));
    assert.equal(result.path, path.normalize(nested));
    assert.equal(result.exists, true);
  });

  it('supports ${ws} and suffixes', () => {
    const result = logic.resolveWorkspace('${ws}/packages/app', context([{ name: 'alpha', path: workspaceA }]));
    assert.equal(result.path, path.normalize(nested));
    assert.equal(result.source, 'custom');
    assert.equal(result.exists, true);
  });

  it('supports ~ and ~/sub paths', () => {
    assert.equal(logic.resolveWorkspace('~', context([])).path, path.normalize(homeDir));
    assert.equal(
      logic.resolveWorkspace('~/child', context([])).path,
      path.normalize(path.join(homeDir, 'child'))
    );
  });

  it('supports named workspace folders', () => {
    const folders = [
      { name: 'alpha', path: workspaceA },
      { name: 'beta', path: workspaceB }
    ];
    const result = logic.resolveWorkspace('${workspaceFolder:beta}', context(folders));
    assert.equal(result.path, path.normalize(workspaceB));
    assert.equal(result.exists, true);

    const missing = logic.resolveWorkspace('${workspaceFolder:gamma}', context(folders));
    assert.equal(missing.exists, false);
    assert.match(missing.error, /gamma/);
  });

  it('reports missing directories and files', () => {
    const missing = logic.resolveWorkspace(path.join(tempRoot, 'does-not-exist'), context([]));
    assert.equal(missing.exists, false);
    assert.match(missing.error, /không tồn tại/);

    const notDir = logic.resolveWorkspace(filePath, context([]));
    assert.equal(notDir.exists, false);
    assert.match(notDir.error, /không phải là thư mục/);
  });
});
