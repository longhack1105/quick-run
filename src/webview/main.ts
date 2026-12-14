import { Terminal, type ITheme } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import './style.css';
import type {
  ConfigView,
  ExtensionToWebviewMessage,
  QuickRunItem,
  SessionState,
  WebviewToExtensionMessage
} from '../types';

interface VsCodeApi {
  postMessage(message: unknown): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();

function post(message: WebviewToExtensionMessage): void {
  vscode.postMessage(message);
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

/* ---------- DOM ---------- */

const statusEl = byId<HTMLDivElement>('status');
const statusText = byId<HTMLSpanElement>('statusText');
const btnRestart = byId<HTMLButtonElement>('btnRestart');
const btnStop = byId<HTMLButtonElement>('btnStop');
const btnSettings = byId<HTMLButtonElement>('btnSettings');
const metaVscodeWorkspace = byId<HTMLSpanElement>('metaVscodeWorkspace');
const metaWorkspace = byId<HTMLSpanElement>('metaWorkspace');
const rowWorkspace = byId<HTMLDivElement>('rowWorkspace');
const workspaceTag = byId<HTMLSpanElement>('workspaceTag');
const workspaceWarning = byId<HTMLDivElement>('workspaceWarning');
const restartNotice = byId<HTMLDivElement>('restartNotice');
const btnApplyRestart = byId<HTMLButtonElement>('btnApplyRestart');
const itemSelect = byId<HTMLSelectElement>('itemSelect');
const runnerHint = byId<HTMLDivElement>('runnerHint');
const terminalCard = byId<HTMLElement>('terminalCard');
const terminalHost = byId<HTMLDivElement>('terminal');
const overlay = byId<HTMLDivElement>('overlay');
const overlayTitle = byId<HTMLDivElement>('overlayTitle');
const overlayMessage = byId<HTMLDivElement>('overlayMessage');
const btnOverlayRestart = byId<HTMLButtonElement>('btnOverlayRestart');
const footerHint = byId<HTMLSpanElement>('footerHint');
const footerMeta = byId<HTMLSpanElement>('footerMeta');

/* ---------- State ---------- */

let config: ConfigView | null = null;
let state: SessionState = { phase: 'idle' };
let items: QuickRunItem[] = [];
let selectedIndex = -1;
let fitRaf = 0;
let themeTimer: number | undefined;

/* ---------- Terminal theme ---------- */

const DARK_ANSI = {
  black: '#000000',
  red: '#cd3131',
  green: '#0dbc79',
  yellow: '#e5e510',
  blue: '#2472c8',
  magenta: '#bc3fbc',
  cyan: '#11a8cd',
  white: '#e5e5e5',
  brightBlack: '#666666',
  brightRed: '#f14c4c',
  brightGreen: '#23d18b',
  brightYellow: '#f5f543',
  brightBlue: '#3b8eea',
  brightMagenta: '#d670d6',
  brightCyan: '#29b8db',
  brightWhite: '#ffffff'
};

const LIGHT_ANSI = {
  black: '#000000',
  red: '#cd3131',
  green: '#00bc00',
  yellow: '#949800',
  blue: '#0451a5',
  magenta: '#bc05bc',
  cyan: '#0598bc',
  white: '#555555',
  brightBlack: '#666666',
  brightRed: '#cd3131',
  brightGreen: '#14ce14',
  brightYellow: '#b5ba00',
  brightBlue: '#0451a5',
  brightMagenta: '#bc05bc',
  brightCyan: '#0598bc',
  brightWhite: '#a5a5a5'
};

function readCssVar(name: string, fallback = ''): string {
  const value = getComputedStyle(document.body).getPropertyValue(name).trim();
  return value || fallback;
}

function buildTerminalTheme(): ITheme {
  const isLight =
    document.body.classList.contains('vscode-light') ||
    document.body.classList.contains('vscode-high-contrast-light');
  const palette = isLight ? LIGHT_ANSI : DARK_ANSI;

  const background =
    readCssVar('--vscode-terminal-background') ||
    readCssVar('--vscode-editor-background', isLight ? '#ffffff' : '#1e1e1e');
  const foreground =
    readCssVar('--vscode-terminal-foreground') ||
    readCssVar('--vscode-editor-foreground', isLight ? '#333333' : '#cccccc');

  return {
    background,
    foreground,
    cursor: readCssVar('--vscode-terminalCursor-foreground', foreground),
    cursorAccent: background,
    selectionBackground: readCssVar(
      '--vscode-terminal-selectionBackground',
      isLight ? 'rgba(0, 0, 0, 0.16)' : 'rgba(255, 255, 255, 0.22)'
    ),
    selectionInactiveBackground: readCssVar(
      '--vscode-terminal-inactiveSelectionBackground',
      isLight ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.1)'
    ),
    black: readCssVar('--vscode-terminal-ansiBlack', palette.black),
    red: readCssVar('--vscode-terminal-ansiRed', palette.red),
    green: readCssVar('--vscode-terminal-ansiGreen', palette.green),
    yellow: readCssVar('--vscode-terminal-ansiYellow', palette.yellow),
    blue: readCssVar('--vscode-terminal-ansiBlue', palette.blue),
    magenta: readCssVar('--vscode-terminal-ansiMagenta', palette.magenta),
    cyan: readCssVar('--vscode-terminal-ansiCyan', palette.cyan),
    white: readCssVar('--vscode-terminal-ansiWhite', palette.white),
    brightBlack: readCssVar('--vscode-terminal-ansiBrightBlack', palette.brightBlack),
    brightRed: readCssVar('--vscode-terminal-ansiBrightRed', palette.brightRed),
    brightGreen: readCssVar('--vscode-terminal-ansiBrightGreen', palette.brightGreen),
    brightYellow: readCssVar('--vscode-terminal-ansiBrightYellow', palette.brightYellow),
    brightBlue: readCssVar('--vscode-terminal-ansiBrightBlue', palette.brightBlue),
    brightMagenta: readCssVar('--vscode-terminal-ansiBrightMagenta', palette.brightMagenta),
    brightCyan: readCssVar('--vscode-terminal-ansiBrightCyan', palette.brightCyan),
    brightWhite: readCssVar('--vscode-terminal-ansiBrightWhite', palette.brightWhite)
  };
}

function editorFontFamily(): string {
  const configured = readCssVar('--vscode-editor-font-family');
  return configured || '"Cascadia Mono", "Cascadia Code", Consolas, "Courier New", monospace';
}

function editorFontSize(): number {
  const parsed = Number.parseFloat(readCssVar('--vscode-editor-font-size', '13px'));
  if (!Number.isFinite(parsed)) {
    return 13;
  }
  return Math.min(15, Math.max(11, parsed));
}

/* ---------- Terminal ---------- */

const terminal = new Terminal({
  cursorBlink: true,
  cursorStyle: 'bar',
  fontFamily: editorFontFamily(),
  fontSize: editorFontSize(),
  lineHeight: 1.25,
  letterSpacing: 0,
  scrollback: 5000,
  rightClickSelectsWord: true,
  theme: buildTerminalTheme()
});

const fitAddon = new FitAddon();
terminal.loadAddon(fitAddon);
terminal.loadAddon(
  new WebLinksAddon((_event, uri) => {
    post({ type: 'openExternal', url: uri });
  })
);

terminal.open(terminalHost);

terminal.onData((data) => {
  post({ type: 'input', data });
});

terminal.onResize(({ cols, rows }) => {
  post({ type: 'resize', cols, rows });
});

terminal.attachCustomKeyEventHandler((event) => {
  if (event.type !== 'keydown') {
    return true;
  }
  const key = event.key.toLowerCase();
  const isCopyShortcut = (event.ctrlKey || event.metaKey) && key === 'c';
  if (isCopyShortcut && terminal.hasSelection()) {
    const selection = terminal.getSelection();
    if (selection) {
      void navigator.clipboard.writeText(selection).catch(() => undefined);
      return false;
    }
  }
  return true;
});

function applyTerminalTheme(): void {
  const theme = buildTerminalTheme();
  terminal.options.theme = theme;
  terminalCard.style.setProperty('--qr-term-bg', theme.background ?? 'transparent');
}

function fitNow(focus = false): void {
  if (terminalCard.clientWidth < 30 || terminalCard.clientHeight < 30) {
    return;
  }
  try {
    fitAddon.fit();
  } catch {
    return;
  }
  if (focus) {
    terminal.focus();
  }
}

function scheduleFit(focus = false): void {
  if (fitRaf) {
    cancelAnimationFrame(fitRaf);
  }
  fitRaf = requestAnimationFrame(() => {
    fitRaf = 0;
    fitNow(focus);
  });
}

const resizeObserver = new ResizeObserver(() => scheduleFit());
resizeObserver.observe(terminalCard);
window.addEventListener('resize', () => scheduleFit());

const themeObserver = new MutationObserver(() => {
  if (themeTimer !== undefined) {
    window.clearTimeout(themeTimer);
  }
  themeTimer = window.setTimeout(() => {
    themeTimer = undefined;
    applyTerminalTheme();
    scheduleFit();
  }, 30);
});
themeObserver.observe(document.body, {
  attributes: true,
  attributeFilter: ['class', 'style', 'data-vscode-theme-kind']
});

/* ---------- Helpers ---------- */

function truncateMiddle(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }
  const head = Math.max(8, Math.floor((maxLength - 1) * 0.35));
  const tail = maxLength - 1 - head;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

function hasLivePty(): boolean {
  return state.phase === 'waiting' || state.phase === 'running' || state.phase === 'pasted';
}

function formatClock(timestamp: number): string {
  try {
    return new Date(timestamp).toLocaleTimeString('vi-VN', { hour12: false });
  } catch {
    return new Date(timestamp).toLocaleTimeString();
  }
}

/* ---------- Action dropdown ---------- */

function renderSelect(): void {
  itemSelect.replaceChildren();

  const placeholder = document.createElement('option');
  placeholder.value = '-1';
  placeholder.textContent = items.length ? '— Chọn bộ để chạy —' : 'Chưa có bộ trong Settings';
  itemSelect.appendChild(placeholder);

  items.forEach((item, index) => {
    const option = document.createElement('option');
    option.value = String(index);
    option.textContent = item.title.trim() || `Bộ ${index + 1}`;
    itemSelect.appendChild(option);
  });

  itemSelect.value = selectedIndex >= 0 && selectedIndex < items.length ? String(selectedIndex) : '-1';
  itemSelect.disabled = !hasLivePty() || items.length === 0;

  if (items.length === 0) {
    runnerHint.textContent = 'Mở Settings → Quick Run để thêm bộ.';
  } else if (!hasLivePty()) {
    runnerHint.textContent = 'Khởi động PowerShell để chạy bộ.';
  } else {
    runnerHint.textContent = 'Chọn để chạy; lệnh trước đó sẽ bị hủy (Ctrl+C ×3).';
  }
}

function applyConfig(next: ConfigView): void {
  config = next;
  items = next.items ?? [];
  if (selectedIndex >= 0 && selectedIndex >= items.length) {
    selectedIndex = -1;
  }
  renderSelect();
}

itemSelect.addEventListener('change', () => {
  const index = Number(itemSelect.value);
  if (!Number.isInteger(index)) {
    return;
  }
  if (index === -1) {
    selectedIndex = -1;
    post({ type: 'selectItem', index: -1 });
    return;
  }
  if (index < 0 || index >= items.length) {
    return;
  }
  selectedIndex = index;
  post({ type: 'selectItem', index });
  post({ type: 'activateItem', index });
});

/* ---------- Rendering ---------- */

function renderConfig(): void {
  if (!config) {
    return;
  }

  const vscodeWorkspace = config.vscodeWorkspace || '—';
  metaVscodeWorkspace.textContent = truncateMiddle(vscodeWorkspace, 46);
  metaVscodeWorkspace.title = vscodeWorkspace;

  const live = hasLivePty();
  const showingSession = live && !!state.workspace;
  const runPath = showingSession ? (state.workspace as string) : config.workspace;
  metaWorkspace.textContent = truncateMiddle(runPath, 46);
  metaWorkspace.title = runPath;
  rowWorkspace.classList.toggle('is-error', !config.workspaceExists);

  const showTag = !showingSession && config.workspaceSource !== 'workspaceFolder';
  workspaceTag.classList.toggle('hidden', !showTag);
  workspaceTag.textContent =
    config.workspaceSource === 'custom' ? 'tùy chỉnh' : config.workspaceSource === 'fallback' ? 'mặc định' : '';

  const errorText = !config.workspaceExists
    ? config.workspaceError ?? 'Thư mục chạy lệnh không hợp lệ.'
    : '';
  workspaceWarning.textContent = errorText;
  workspaceWarning.classList.toggle('hidden', !errorText);
}

function statusLabel(): string {
  switch (state.phase) {
    case 'starting':
      return 'Đang khởi động…';
    case 'waiting':
    case 'running':
      return 'PowerShell đang chạy';
    case 'pasted':
      return state.pastedManually ? 'Đã dán dòng lệnh' : 'Đã tự động dán';
    case 'exited':
      return 'PowerShell đã dừng';
    case 'error':
      return 'Không thể khởi động';
    default:
      return 'Sẵn sàng';
  }
}

function renderFooter(): void {
  let meta = '';
  switch (state.phase) {
    case 'pasted':
      meta = state.pastedAt ? `Đã dán ${formatClock(state.pastedAt)}` : 'Đã dán';
      break;
    case 'exited':
      meta = 'Đã dừng';
      break;
    case 'error':
      meta = 'Lỗi khởi chạy';
      break;
    default:
      meta = '';
  }

  footerMeta.textContent = meta;
  footerHint.textContent =
    state.phase === 'pasted' && !state.enterSent ? 'Nhấn Enter để chạy.' : 'Gõ lệnh trực tiếp vào terminal.';
}

function renderState(): void {
  statusEl.dataset.phase = state.phase === 'waiting' ? 'running' : state.phase;
  statusText.textContent = statusLabel();
  statusEl.title = state.message ?? '';
  btnStop.disabled = !hasLivePty();
  restartNotice.classList.toggle('hidden', !state.restartRequired);

  const showOverlay = state.phase === 'error' || state.phase === 'exited';
  overlay.classList.toggle('hidden', !showOverlay);
  if (showOverlay) {
    const isError = state.phase === 'error';
    overlay.dataset.kind = isError ? 'error' : 'exited';
    if (isError) {
      overlayTitle.textContent = 'Không thể khởi động PowerShell';
      overlayMessage.textContent = state.message ?? 'Hãy kiểm tra lại cài đặt Quick Run.';
    } else {
      const stopped = state.message === 'Đã dừng PowerShell.';
      overlayTitle.textContent = stopped ? 'Đã dừng PowerShell' : 'PowerShell đã thoát';
      overlayMessage.textContent = stopped
        ? 'Nhấn Khởi động lại để mở phiên PowerShell mới.'
        : state.message ?? 'Nhấn Khởi động lại để mở phiên mới.';
    }
    overlayMessage.classList.toggle('hidden', !overlayMessage.textContent);
  }

  renderSelect();
  renderFooter();
}

/* ---------- Messages ---------- */

window.addEventListener('message', (event: MessageEvent<ExtensionToWebviewMessage>) => {
  const message = event.data;
  if (!message || typeof message !== 'object') {
    return;
  }

  switch (message.type) {
    case 'init':
      applyConfig(message.config);
      state = message.state;
      applyTerminalTheme();
      renderConfig();
      renderState();
      scheduleFit();
      break;
    case 'config':
      applyConfig(message.config);
      state = message.state;
      renderConfig();
      renderState();
      break;
    case 'state':
      state = message.state;
      renderConfig();
      renderState();
      if (state.phase === 'waiting' || state.phase === 'pasted') {
        scheduleFit();
      }
      break;
    case 'data':
      terminal.write(message.data);
      break;
    case 'clear':
      terminal.reset();
      break;
    case 'focus':
      scheduleFit(true);
      break;
    case 'visibility':
      if (message.visible) {
        applyTerminalTheme();
        scheduleFit(true);
      }
      break;
    default:
      break;
  }
});

/* ---------- UI events ---------- */

btnRestart.addEventListener('click', () => post({ type: 'restart' }));
btnOverlayRestart.addEventListener('click', () => post({ type: 'restart' }));
btnApplyRestart.addEventListener('click', () => post({ type: 'restart' }));
btnStop.addEventListener('click', () => post({ type: 'stop' }));
btnSettings.addEventListener('click', () => post({ type: 'openSettings' }));

/* ---------- Boot ---------- */

applyTerminalTheme();
renderState();
fitNow();

post({ type: 'ready', cols: terminal.cols, rows: terminal.rows });
requestAnimationFrame(() => scheduleFit());
