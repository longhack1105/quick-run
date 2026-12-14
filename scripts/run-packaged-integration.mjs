// Installs the packaged VSIX into a throwaway VS Code profile and runs the
// same end-to-end integration test against the installed extension.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
const defaultVsixName = `${manifest.name}-${manifest.version}.vsix`;
const vsixPath = path.join(projectRoot, process.argv[2] || defaultVsixName);
const codeExe =
  process.env.VSCODE_EXE ||
  path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'),
    'Programs',
    'Microsoft VS Code',
    'Code.exe'
  );

if (!fs.existsSync(vsixPath)) {
  console.error(`Không tìm thấy VSIX: ${vsixPath}`);
  process.exit(1);
}

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'quick-run-vsix-'));
const workspaceDir = path.join(tempRoot, 'workspace');
const userDataDir = path.join(tempRoot, 'user-data');
const extensionsDir = path.join(tempRoot, 'extensions');
const resultPath = path.join(tempRoot, 'result.json');
fs.mkdirSync(workspaceDir, { recursive: true });
fs.mkdirSync(userDataDir, { recursive: true });
fs.mkdirSync(extensionsDir, { recursive: true });

const env = { ...process.env, QR_TEST_RESULT: resultPath };
delete env.ELECTRON_RUN_AS_NODE;

// Locate VS Code's CLI entry (bin/code.cmd runs Code.exe with ELECTRON_RUN_AS_NODE=1
// against this cli.js). Launching Code.exe directly would open the GUI instead.
const codeBase = path.dirname(codeExe);
let cliJs = '';
for (const entry of fs.readdirSync(codeBase)) {
  const candidate = path.join(codeBase, entry, 'resources', 'app', 'out', 'cli.js');
  if (fs.existsSync(candidate)) {
    cliJs = candidate;
    break;
  }
}
if (!cliJs) {
  const fallback = path.join(codeBase, 'resources', 'app', 'out', 'cli.js');
  if (fs.existsSync(fallback)) {
    cliJs = fallback;
  }
}
if (!cliJs) {
  console.error(`Không tìm thấy cli.js của VS Code trong: ${codeBase}`);
  fs.rmSync(tempRoot, { recursive: true, force: true });
  process.exit(1);
}

console.log('Đang cài VSIX vào profile tạm...');
const install = spawnSync(
  codeExe,
  [
    cliJs,
    '--install-extension',
    vsixPath,
    '--extensions-dir',
    extensionsDir,
    '--user-data-dir',
    userDataDir,
    '--force'
  ],
  { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, encoding: 'utf8', timeout: 60_000 }
);
if (install.stdout) {
  console.log(install.stdout.trim());
}
if (install.status !== 0) {
  console.error(install.stderr || 'Cài VSIX thất bại');
  fs.rmSync(tempRoot, { recursive: true, force: true });
  process.exit(1);
}

const installedDir = path.join(
  extensionsDir,
  `${manifest.publisher}.${manifest.name}-${manifest.version}`
);
if (!fs.existsSync(installedDir)) {
  console.error(`Không thấy thư mục extension đã cài: ${installedDir}`);
  fs.rmSync(tempRoot, { recursive: true, force: true });
  process.exit(1);
}
console.log('Đã cài vào:', installedDir);

// VS Code only runs --extensionTestsPath together with --extensionDevelopmentPath,
// so point it at the exact folder that was unpacked from the VSIX by the installer.
const runExtensionsDir = path.join(tempRoot, 'run-extensions');
fs.mkdirSync(runExtensionsDir, { recursive: true });

const args = [
  `--extensionDevelopmentPath=${installedDir}`,
  `--extensionTestsPath=${path.join(projectRoot, 'test', 'integration', 'index.js')}`,
  `--user-data-dir=${userDataDir}`,
  `--extensions-dir=${runExtensionsDir}`,
  '--disable-workspace-trust',
  '--disable-gpu',
  '--skip-welcome',
  '--skip-release-notes',
  '--disable-updates',
  '--new-window',
  workspaceDir
];

console.log('Đang chạy integration test với extension đã giải nén từ VSIX...');
const started = Date.now();
const run = spawnSync(codeExe, args, { env, stdio: 'inherit', timeout: 120_000 });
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

if (run.status !== 0 || !result || result.success !== true) {
  console.error('Packaged VSIX integration test THẤT BẠI');
  process.exit(1);
}
console.log('Packaged VSIX integration test THÀNH CÔNG');
