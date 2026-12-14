// Opens a temporary VS Code window with the extension and runs test/demo/index.js
// so the panel can be inspected visually. Not part of the packaged extension.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');
const codeExe =
  process.env.VSCODE_EXE ||
  path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Programs',
    'Microsoft VS Code',
    'Code.exe'
  );

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-run-demo-'));
const workspaceDir = path.join(tempRoot, 'quick-run-demo');
const userDataDir = path.join(tempRoot, 'user-data');
const extensionsDir = path.join(tempRoot, 'extensions');
const logPath = path.join(tempRoot, 'demo.log');
fs.mkdirSync(path.join(workspaceDir, 'src'), { recursive: true });
fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(extensionsDir, { recursive: true });
fs.writeFileSync(path.join(workspaceDir, 'README.md'), '# Quick Run demo workspace\n', 'utf8');
fs.writeFileSync(path.join(workspaceDir, 'src', 'app.js'), 'console.log("hello");\n', 'utf8');
fs.writeFileSync(logPath, '', 'utf8');

const infoPath = path.join(projectRoot, 'test', '.tmp', 'demo-info.json');
fs.mkdirSync(path.dirname(infoPath), { recursive: true });
fs.writeFileSync(infoPath, JSON.stringify({ tempRoot, workspaceDir, logPath }, null, 2), 'utf8');

const args = [
  `--extensionDevelopmentPath=${projectRoot}`,
  `--extensionTestsPath=${path.join(projectRoot, 'test', 'demo', 'index.js')}`,
  `--user-data-dir=${userDataDir}`,
  `--extensions-dir=${extensionsDir}`,
  '--disable-workspace-trust',
  '--disable-gpu',
  '--skip-welcome',
  '--skip-release-notes',
  '--disable-updates',
  '--new-window',
  workspaceDir
];

const env = { ...process.env, QR_DEMO_LOG: logPath };
delete env.ELECTRON_RUN_AS_NODE;

const child = spawn(codeExe, args, { env, stdio: 'ignore' });
console.log(JSON.stringify({ tempRoot, workspaceDir, logPath, pid: child.pid }));
child.on('exit', (code) => {
  console.log(`VS Code demo exited with code ${code}`);
  try {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  } catch {
    // Ignore cleanup failures.
  }
});
