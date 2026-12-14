// Launches a throwaway VS Code instance and runs test/integration/index.js in
// the real extension host. Usage: node scripts/run-integration.mjs
import { spawnSync } from 'node:child_process';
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

if (!fs.existsSync(codeExe)) {
  console.error(`Không tìm thấy VS Code tại: ${codeExe}`);
  process.exit(1);
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-run-it-'));
const workspaceDir = path.join(tempRoot, 'workspace');
const userDataDir = path.join(tempRoot, 'user-data');
const extensionsDir = path.join(tempRoot, 'extensions');
const resultPath = path.join(tempRoot, 'result.json');
fs.mkdirSync(workspaceDir, { recursive: true });
fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(extensionsDir, { recursive: true });

const args = [
  `--extensionDevelopmentPath=${projectRoot}`,
  `--extensionTestsPath=${path.join(projectRoot, 'test', 'integration', 'index.js')}`,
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

console.log('Đang chạy integration test trong VS Code...');
const started = Date.now();
const env = { ...process.env, QR_TEST_RESULT: resultPath };
// Some tooling shells export ELECTRON_RUN_AS_NODE=1; VS Code must launch as a
// GUI Electron app for the extension host tests, not as plain Node.
delete env.ELECTRON_RUN_AS_NODE;
const run = spawnSync(codeExe, args, {
  env,
  stdio: 'inherit',
  timeout: 120_000,
  windowsHide: false
});
const elapsed = Date.now() - started;

let result;
if (fs.existsSync(resultPath)) {
  result = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
}

console.log(`\nThời gian chạy: ${(elapsed / 1000).toFixed(1)}s, exit code: ${run.status}`);
if (result) {
  console.log(JSON.stringify(result, null, 2));
}

fs.rmSync(tempRoot, { recursive: true, force: true });

if (run.error) {
  console.error('Lỗi khi chạy VS Code:', run.error);
  process.exit(1);
}
if (run.status !== 0 || !result || result.success !== true) {
  console.error('Integration test THẤT BẠI');
  process.exit(1);
}
console.log('Integration test THÀNH CÔNG');
