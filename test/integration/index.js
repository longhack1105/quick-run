const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await predicate();
      if (value) {
        return value;
      }
    } catch (error) {
      lastError = error;
    }
    await sleep(100);
  }
  throw new Error(
    `Timed out waiting for ${label} after ${timeoutMs}ms${lastError ? `: ${lastError.message}` : ''}`
  );
}

async function readMarker(filePath, timeoutMs, label) {
  return waitFor(
    () => {
      try {
        return fs.readFileSync(filePath, 'utf8').trim() || false;
      } catch (error) {
        // PowerShell may still hold the file handle for a few milliseconds
        // right after Set-Content creates it.
        if (error && ['EBUSY', 'ENOENT', 'EPERM'].includes(error.code)) {
          return false;
        }
        throw error;
      }
    },
    timeoutMs,
    label
  );
}

function writeResult(result) {
  const resultPath = process.env.QR_TEST_RESULT;
  if (resultPath) {
    fs.writeFileSync(resultPath, JSON.stringify(result, null, 2), 'utf8');
  }
}

async function setConfig(values) {
  const config = vscode.workspace.getConfiguration('quickRun');
  for (const [key, value] of Object.entries(values)) {
    await config.update(key, value, vscode.ConfigurationTarget.Workspace);
  }
}

exports.run = async function run() {
  const details = { steps: [], markers: {} };
  try {
    const folder = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0];
    assert.ok(folder, 'Integration test workspace must be open');
    const ws = folder.uri.fsPath;
    details.workspace = ws;

    const config = vscode.workspace.getConfiguration('quickRun');
    assert.equal(config.get('command'), 'powershell.exe -NoLogo', 'default command');
    assert.equal(config.get('workspacePath'), '${workspaceFolder}', 'default workspacePath');
    assert.equal(config.get('pasteText'), 'Write-Host "Workspace: ${ws}"', 'default pasteText');
    assert.equal(config.get('pasteDelayMs'), 5000, 'default pasteDelayMs');
    assert.equal(config.get('autoPaste'), true, 'default autoPaste');
    assert.equal(config.get('pressEnter'), false, 'default pressEnter');
    assert.equal(config.get('startupCommand'), '', 'default startupCommand');
    assert.deepEqual(
      config.get('items'),
      [
        {
          title: 'Workspace',
          startupCommand: '',
          pasteText: 'Write-Host "Workspace: ${ws}"',
          workspacePath: '${workspaceFolder}',
          delay: 500
        }
      ],
      'default items'
    );
    details.steps.push('defaults verified');

    const startupMarker = path.join(ws, 'startup-marker.txt');
    const pasteMarker = path.join(ws, 'paste-marker.txt');
    fs.rmSync(startupMarker, { force: true });
    fs.rmSync(pasteMarker, { force: true });

    await setConfig({
      command: 'powershell.exe -NoLogo -NoProfile',
      items: [
        {
          title: 'Integration',
          workspacePath: '${workspaceFolder}',
          delay: 500,
          startupCommand: 'Set-Content -LiteralPath "startup-marker.txt" -Value "started:${ws}" -Encoding ascii',
          pasteText: 'Set-Content -LiteralPath "paste-marker.txt" -Value "${ws}" -Encoding ascii'
        }
      ],
      pressEnter: true
    });
    details.steps.push('phase 1 settings applied');

    // Nothing may run just because the panel opened.
    await vscode.commands.executeCommand('quickRun.open');
    details.steps.push('quickRun.open executed');
    await sleep(6500);
    assert.equal(fs.existsSync(startupMarker), false, 'no automatic startup command');
    assert.equal(fs.existsSync(pasteMarker), false, 'no automatic paste');
    details.steps.push('no auto-run verified after 6.5s');

    // Selecting/running a set starts it explicitly.
    const runStart = Date.now();
    await vscode.commands.executeCommand('quickRun.runItem', 0);
    await waitFor(() => fs.existsSync(startupMarker), 12000, 'startup marker');
    const startupContent = await readMarker(startupMarker, 3000, 'readable startup marker');
    details.markers.startup = { elapsedMs: Date.now() - runStart, content: startupContent };
    assert.equal(startupContent, `started:${ws}`, 'startup command should receive ${ws}');

    await waitFor(() => fs.existsSync(pasteMarker), 12000, 'paste marker');
    const pasteContent = await readMarker(pasteMarker, 3000, 'readable paste marker');
    details.markers.paste = { elapsedMs: Date.now() - runStart, content: pasteContent };
    assert.equal(pasteContent, ws, 'paste text should receive ${ws}');
    details.steps.push('explicit run verified');

    // Phase 2: a long command starts, then a second run must cancel it with
    // repeated Ctrl+C before running in another workspacePath.
    const subName = 'sub workspace';
    const subDir = path.join(ws, subName);
    fs.mkdirSync(subDir, { recursive: true });
    const longMarker = path.join(ws, 'long-marker.txt');
    const cancelMarker = path.join(subDir, 'cancel-marker.txt');
    const cancelPasteMarker = path.join(subDir, 'cancel-paste-marker.txt');
    for (const file of [longMarker, cancelMarker, cancelPasteMarker]) {
      fs.rmSync(file, { force: true });
    }

    await setConfig({
      items: [
        {
          title: 'Long',
          workspacePath: '${workspaceFolder}',
          startupCommand: 'Start-Sleep -Seconds 4; Set-Content -LiteralPath "long-marker.txt" -Value "should-not-exist" -Encoding ascii',
          pasteText: ''
        },
        {
          title: 'Cancel',
          workspacePath: subName,
          startupCommand: 'Set-Content -LiteralPath "cancel-marker.txt" -Value "started:${ws}" -Encoding ascii',
          pasteText: 'Set-Content -LiteralPath "cancel-paste-marker.txt" -Value "${ws}" -Encoding ascii'
        }
      ]
    });
    await sleep(400);

    await vscode.commands.executeCommand('quickRun.runItem', 0);
    await sleep(800);
    assert.equal(fs.existsSync(longMarker), false, 'long command still sleeping before cancel');

    await vscode.commands.executeCommand('quickRun.runItem', 1);
    await waitFor(() => fs.existsSync(cancelMarker), 12000, 'cancel run marker');
    const cancelContent = await readMarker(cancelMarker, 3000, 'readable cancel run marker');
    details.markers.cancelStartup = { runPath: subDir, content: cancelContent };
    assert.equal(cancelContent, `started:${ws}`, 'second run should use its own set');

    await waitFor(() => fs.existsSync(cancelPasteMarker), 12000, 'cancel run paste marker');
    const cancelPasteContent = await readMarker(cancelPasteMarker, 3000, 'readable cancel paste marker');
    details.markers.cancelPaste = { runPath: subDir, content: cancelPasteContent };
    assert.equal(cancelPasteContent, ws, '${ws} stays the VS Code workspaceFolder');

    // Longer than the 4s Start-Sleep: if Ctrl+C failed, this marker would exist.
    await sleep(5200);
    assert.equal(fs.existsSync(longMarker), false, 'previous command must be cancelled by Ctrl+C');
    details.steps.push('previous run cancellation verified');

    details.success = true;
    writeResult(details);
  } catch (error) {
    details.success = false;
    details.error = error && error.stack ? error.stack : String(error);
    writeResult(details);
    throw error;
  }
};
