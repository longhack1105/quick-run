const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function log(event) {
  const logPath = process.env.QR_DEMO_LOG;
  if (logPath) {
    fs.appendFileSync(logPath, `${Date.now()} ${event}\n`, 'utf8');
  }
}

async function setConfig(values) {
  const cfg = vscode.workspace.getConfiguration('quickRun');
  for (const [key, value] of Object.entries(values)) {
    await cfg.update(key, value, vscode.ConfigurationTarget.Workspace);
  }
}

exports.run = async function run() {
  const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
  if (!folder) {
    throw new Error('Demo workspace missing');
  }

  if (process.env.QR_DEMO_LIGHT === '1') {
    const workbench = vscode.workspace.getConfiguration('workbench');
    await workbench.update('colorTheme', 'Default Light Modern', vscode.ConfigurationTarget.Global);
    await sleep(900);
  }

  // Show a file so the editor title bar (and its Quick Run icon) is visible.
  const readme = path.join(folder.uri.fsPath, 'README.md');
  await vscode.window.showTextDocument(vscode.Uri.file(readme));

  await setConfig({
    command: 'powershell.exe -NoLogo',
    workspacePath: '${workspaceFolder}',
    pasteText: 'Write-Host "Workspace: ${ws}"',
    pasteDelayMs: 5000,
    autoPaste: true,
    pressEnter: false,
    startupCommand: ''
  });

  await vscode.commands.executeCommand('quickRun.open');
  log('open-called');
  await sleep(6400);
  log('pasted');

  await sleep(3500);
  await setConfig({ command: 'definitely-not-a-real-shell-xyz.exe -NoLogo' });
  await sleep(300);
  await vscode.commands.executeCommand('quickRun.restart');
  log('restart-error');
  await sleep(2500);
  log('error-visible');

  await sleep(3500);
  await setConfig({
    command: 'powershell.exe -NoLogo',
    pasteDelayMs: 5000,
    pressEnter: false
  });
  await sleep(300);
  await vscode.commands.executeCommand('quickRun.restart');
  log('restart-ok');
  await sleep(2200);
  log('countdown2');
  await sleep(4500);
  log('recovered');

  await sleep(2500);
  await setConfig({ pasteText: 'exit', pressEnter: true, pasteDelayMs: 1500 });
  await sleep(300);
  await vscode.commands.executeCommand('quickRun.restart');
  log('restart-exit');
  await sleep(4000);
  log('exited-visible');

  await sleep(20000);
  log('done');
};
