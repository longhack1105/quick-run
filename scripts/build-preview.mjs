// Renders the real webview HTML/CSS/JS in headless Chrome with mocked VS Code
// theme variables and messages. Used for quick visual checks without opening
// VS Code windows. Not part of the packaged extension.
import * as esbuild from 'esbuild';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const projectRoot = path.resolve(import.meta.dirname, '..');
const previewDir = path.join(projectRoot, 'test', '.tmp', 'preview');
fs.mkdirSync(previewDir, { recursive: true });

await esbuild.build({
  entryPoints: [path.join(projectRoot, 'src', 'html.ts')],
  outfile: path.join(previewDir, 'html.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  logLevel: 'warning'
});
const require = createRequire(import.meta.url);
const { renderWebviewHtml } = require(path.join(previewDir, 'html.cjs'));

const DARK_CSS = `
html { background: #181818; }
body.vscode-dark {
  --vscode-font-family: "Segoe UI", -apple-system, sans-serif;
  --vscode-font-size: 13px;
  --vscode-editor-font-family: Consolas, "Cascadia Mono", "Courier New", monospace;
  --vscode-editor-font-size: 13px;
  --vscode-sideBar-background: #181818;
  --vscode-sideBar-foreground: #cccccc;
  --vscode-foreground: #cccccc;
  --vscode-descriptionForeground: #9d9d9d;
  --vscode-icon-foreground: #c5c5c5;
  --vscode-editor-background: #1f1f1f;
  --vscode-terminal-background: #1f1f1f;
  --vscode-terminal-foreground: #cccccc;
  --vscode-terminalCursor-foreground: #ffffff;
  --vscode-terminal-selectionBackground: #264f78;
  --vscode-terminal-inactiveSelectionBackground: #3a3d41;
  --vscode-terminal-ansiBlack: #000000;
  --vscode-terminal-ansiRed: #cd3131;
  --vscode-terminal-ansiGreen: #0dbc79;
  --vscode-terminal-ansiYellow: #e5e510;
  --vscode-terminal-ansiBlue: #2472c8;
  --vscode-terminal-ansiMagenta: #bc3fbc;
  --vscode-terminal-ansiCyan: #11a8cd;
  --vscode-terminal-ansiWhite: #e5e5e5;
  --vscode-terminal-ansiBrightBlack: #666666;
  --vscode-terminal-ansiBrightRed: #f14c4c;
  --vscode-terminal-ansiBrightGreen: #23d18b;
  --vscode-terminal-ansiBrightYellow: #f5f543;
  --vscode-terminal-ansiBrightBlue: #3b8eea;
  --vscode-terminal-ansiBrightMagenta: #d670d6;
  --vscode-terminal-ansiBrightCyan: #29b8db;
  --vscode-terminal-ansiBrightWhite: #ffffff;
  --vscode-editorWidget-background: #202020;
  --vscode-widget-border: #313131;
  --vscode-panel-border: #2b2b2b;
  --vscode-badge-background: #616161;
  --vscode-badge-foreground: #f8f8f8;
  --vscode-toolbar-hoverBackground: rgba(90, 93, 94, 0.31);
  --vscode-toolbar-activeBackground: rgba(99, 102, 103, 0.31);
  --vscode-focusBorder: #0078d4;
  --vscode-textLink-foreground: #4daafc;
  --vscode-textLink-activeForeground: #4daafc;
  --vscode-button-background: #0078d4;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #026ec1;
  --vscode-charts-green: #89d185;
  --vscode-charts-blue: #3794ff;
  --vscode-charts-red: #f14c4c;
  --vscode-errorForeground: #f85149;
  --vscode-inputValidation-errorBackground: #5a1d1d;
  --vscode-inputValidation-errorBorder: #be1100;
  --vscode-scrollbarSlider-background: rgba(121, 121, 121, 0.4);
  --vscode-scrollbarSlider-hoverBackground: rgba(100, 100, 100, 0.7);
  --vscode-scrollbarSlider-activeBackground: rgba(191, 191, 191, 0.4);
}
`;

const LIGHT_CSS = `
html { background: #f8f8f8; }
body.vscode-light {
  --vscode-font-family: "Segoe UI", -apple-system, sans-serif;
  --vscode-font-size: 13px;
  --vscode-editor-font-family: Consolas, "Cascadia Mono", "Courier New", monospace;
  --vscode-editor-font-size: 13px;
  --vscode-sideBar-background: #f8f8f8;
  --vscode-sideBar-foreground: #3b3b3b;
  --vscode-foreground: #3b3b3b;
  --vscode-descriptionForeground: #6f6f6f;
  --vscode-icon-foreground: #424242;
  --vscode-editor-background: #ffffff;
  --vscode-terminal-background: #ffffff;
  --vscode-terminal-foreground: #333333;
  --vscode-terminalCursor-foreground: #000000;
  --vscode-terminal-selectionBackground: #add6ff;
  --vscode-terminal-inactiveSelectionBackground: #e5ebf1;
  --vscode-terminal-ansiBlack: #000000;
  --vscode-terminal-ansiRed: #cd3131;
  --vscode-terminal-ansiGreen: #00bc00;
  --vscode-terminal-ansiYellow: #949800;
  --vscode-terminal-ansiBlue: #0451a5;
  --vscode-terminal-ansiMagenta: #bc05bc;
  --vscode-terminal-ansiCyan: #0598bc;
  --vscode-terminal-ansiWhite: #555555;
  --vscode-terminal-ansiBrightBlack: #666666;
  --vscode-terminal-ansiBrightRed: #cd3131;
  --vscode-terminal-ansiBrightGreen: #14ce14;
  --vscode-terminal-ansiBrightYellow: #b5ba00;
  --vscode-terminal-ansiBrightBlue: #0451a5;
  --vscode-terminal-ansiBrightMagenta: #bc05bc;
  --vscode-terminal-ansiBrightCyan: #0598bc;
  --vscode-terminal-ansiBrightWhite: #a5a5a5;
  --vscode-editorWidget-background: #f8f8f8;
  --vscode-widget-border: #e5e5e5;
  --vscode-panel-border: #e5e5e5;
  --vscode-badge-background: #c4c4c4;
  --vscode-badge-foreground: #333333;
  --vscode-toolbar-hoverBackground: rgba(184, 184, 184, 0.31);
  --vscode-toolbar-activeBackground: rgba(166, 166, 166, 0.31);
  --vscode-focusBorder: #005fb8;
  --vscode-textLink-foreground: #005fb8;
  --vscode-textLink-activeForeground: #005fb8;
  --vscode-button-background: #005fb8;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #0258a8;
  --vscode-charts-green: #388a34;
  --vscode-charts-blue: #0066b8;
  --vscode-charts-red: #e51400;
  --vscode-errorForeground: #e51400;
  --vscode-inputValidation-errorBackground: #f2dede;
  --vscode-inputValidation-errorBorder: #be1100;
  --vscode-scrollbarSlider-background: rgba(100, 100, 100, 0.4);
  --vscode-scrollbarSlider-hoverBackground: rgba(100, 100, 100, 0.7);
  --vscode-scrollbarSlider-activeBackground: rgba(0, 0, 0, 0.5);
}
`;

const BASE_CONFIG = {
  command: 'powershell.exe -NoLogo',
  vscodeWorkspace: 'E:\\Files\\project\\my-app',
  workspace: 'C:\\Users\\long',
  workspaceSource: 'fallback',
  workspaceExists: true,
  items: [
    {
      title: 'Quick Run 1',
      startupCommand: '',
      pasteText: 'Write-Host "Workspace: ${ws}"',
      workspacePath: '${workspaceFolder}',
      delay: 500
    }
  ],
  pasteDelayMs: 5000,
  autoPaste: true,
  pressEnter: false
};

const MULTI_ITEMS = [
  {
    title: 'App folder',
    startupCommand: 'Write-Host "WS: ${ws}"',
    pasteText: 'cd "${ws}"',
    workspacePath: 'packages/app',
    delay: 500
  },
  {
    title: 'Repo root',
    startupCommand: 'git status',
    pasteText: 'Get-Location',
    workspacePath: '${workspaceFolder}',
    delay: 1500
  }
];

const BANNER =
  'Windows PowerShell\r\nCopyright (C) Microsoft Corporation. All rights reserved.\r\n\r\n';

const scenarios = [
  {
    name: 'empty-waiting-dark',
    theme: 'dark',
    config: BASE_CONFIG,
    state: { phase: 'waiting', workspace: 'C:\\Users\\long' },
    data: `${BANNER}PS C:\\Users\\long> `
  },
  {
    name: 'empty-waiting-light',
    theme: 'light',
    config: BASE_CONFIG,
    state: { phase: 'waiting', workspace: 'C:\\Users\\long' },
    data: `${BANNER}PS C:\\Users\\long> `
  },
  {
    name: 'multi-dark',
    theme: 'dark',
    config: {
      ...BASE_CONFIG,
      vscodeWorkspace: 'E:\\Files\\project\\my-app',
      workspace: 'E:\\Files\\project\\my-app\\packages\\app',
      workspaceSource: 'custom',
      items: MULTI_ITEMS
    },
    state: {
      phase: 'pasted',
      workspace: 'E:\\Files\\project\\my-app\\packages\\app',
      pastedAt: 1797260000000,
      pastedManually: false,
      enterSent: false
    },
    data: `${BANNER}PS E:\\Files\\project\\my-app\\packages\\app> \x1b[93mWrite-Host\x1b[0m \x1b[36m"WS: E:\\Files\\project\\my-app"\x1b[0m`
  },
  {
    name: 'multi-light',
    theme: 'light',
    config: {
      ...BASE_CONFIG,
      vscodeWorkspace: 'E:\\Files\\project\\my-app',
      workspace: 'E:\\Files\\project\\my-app\\packages\\app',
      workspaceSource: 'custom',
      items: MULTI_ITEMS
    },
    state: { phase: 'running', workspace: 'E:\\Files\\project\\my-app\\packages\\app' },
    data: `${BANNER}PS E:\\Files\\project\\my-app\\packages\\app> `
  },
  {
    name: 'pasted-dark',
    theme: 'dark',
    config: { ...BASE_CONFIG, workspace: 'E:\\Files\\project\\my-app', workspaceSource: 'workspaceFolder' },
    state: {
      phase: 'pasted',
      workspace: 'E:\\Files\\project\\my-app',
      pastedAt: 1797260000000,
      pastedManually: false,
      enterSent: false
    },
    data: `${BANNER}PS E:\\Files\\project\\my-app> \x1b[93mWrite-Host\x1b[0m \x1b[36m"Workspace: E:\\Files\\project\\my-app"\x1b[0m`
  },
  {
    name: 'error-dark',
    theme: 'dark',
    config: { ...BASE_CONFIG, workspace: 'E:\\Files\\project\\my-app', workspaceSource: 'workspaceFolder' },
    state: {
      phase: 'error',
      workspace: 'E:\\Files\\project\\my-app',
      message:
        'Không thể khởi chạy "definitely-not-a-real-shell-xyz.exe -NoLogo" trong "E:\\Files\\project\\my-app": File not found'
    },
    data: `${BANNER}PS E:\\Files\\project\\my-app> `
  }
];

const nonce = 'preview-nonce';
const webviewCss = fs.readFileSync(path.join(projectRoot, 'media', 'webview.css'), 'utf8');
const webviewJs = fs.readFileSync(path.join(projectRoot, 'media', 'webview.js'), 'utf8');
const chromeCandidates = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
];
const chrome = chromeCandidates.find((candidate) => fs.existsSync(candidate));
if (!chrome) {
  console.error('Không tìm thấy Chrome/Edge để chạy preview.');
  process.exit(1);
}

for (const scenario of scenarios) {
  const themeCss = scenario.theme === 'light' ? LIGHT_CSS : DARK_CSS;
  const themeClass = scenario.theme === 'light' ? 'vscode-light' : 'vscode-dark';
  const htmlPath = path.join(previewDir, `${scenario.name}.html`);
  const pngPath = path.join(previewDir, `${scenario.name}.png`);

  let html = renderWebviewHtml({
    cspSource: '*',
    scriptUri: '../../media/webview.js',
    styleUri: '../../media/webview.css',
    nonce,
    version: 'preview'
  });

  html = html
    .replace(
      /<link rel="stylesheet" href="[^"]*" \/>/,
      `<style>${themeCss}\n${webviewCss}</style>`
    )
    .replace('<body>', `<body class="${themeClass}">`)
    .replace(
      /<script nonce="[^"]*" src="[^"]*"><\/script>/,
      `<script nonce="${nonce}">
window.__posted = [];
window.acquireVsCodeApi = function () {
  return {
    postMessage: function (message) { window.__posted.push(message); },
    getState: function () { return null; },
    setState: function () {}
  };
};
</script>
<script nonce="${nonce}">
${webviewJs}
</script>
<script nonce="${nonce}">
(function () {
  var payload = ${JSON.stringify({
    config: scenario.config,
    state: scenario.state,
    data: scenario.data
  })};
  window.postMessage({ type: 'init', config: payload.config, state: payload.state }, '*');
  window.postMessage({ type: 'clear' }, '*');
  window.postMessage({ type: 'data', data: payload.data }, '*');
})();
</script>`
    );

  fs.writeFileSync(htmlPath, html, 'utf8');

  // Headless Chrome enforces a minimum window width (~500 CSS px), so render
  // the panel inside a 330x860 iframe to emulate a narrow secondary sidebar.
  const wrapperPath = path.join(previewDir, `${scenario.name}-wrapper.html`);
  fs.writeFileSync(
    wrapperPath,
    `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      html, body { margin: 0; background: #000; }
      iframe { display: block; width: 330px; height: 860px; border: 0; }
    </style></head><body><iframe src="${scenario.name}.html"></iframe></body></html>`,
    'utf8'
  );

  const profileDir = path.join(previewDir, 'chrome-profile');
  fs.mkdirSync(profileDir, { recursive: true });
  const url = `file:///${wrapperPath.replace(/\\/g, '/')}`;
  const shot = spawnSync(
    chrome,
    [
      '--headless=new',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      `--user-data-dir=${profileDir}`,
      '--force-device-scale-factor=2',
      '--window-size=500,900',
      '--virtual-time-budget=3000',
      `--screenshot=${pngPath}`,
      url
    ],
    { encoding: 'utf8', timeout: 30_000 }
  );

  if (!fs.existsSync(pngPath)) {
    console.error(`Không tạo được ảnh ${scenario.name}:`, shot.stderr);
    process.exitCode = 1;
  } else {
    console.log('Đã tạo', pngPath);
  }
}
