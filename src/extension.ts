import * as crypto from 'node:crypto';
import * as os from 'node:os';
import * as vscode from 'vscode';
import type { IDisposable, IPty } from 'node-pty';
import { renderWebviewHtml } from './html';
import {
  DEFAULT_COMMAND,
  DEFAULT_ITEM_DELAY_MS,
  DEFAULT_ITEM_TITLE,
  DEFAULT_ITEMS,
  DEFAULT_PASTE_TEXT,
  DEFAULT_WORKSPACE_PATH,
  getEffectiveCommand,
  normalizeItems,
  powershellLiteral,
  renderTemplate,
  resolveWorkspace,
  sameResolvedPath,
  splitCommandLine
} from './logic';
import type {
  ConfigView,
  ExtensionToWebviewMessage,
  QuickRunConfig,
  QuickRunItem,
  SessionPhase,
  SessionState,
  WebviewToExtensionMessage
} from './types';

const VIEW_ID = 'quickRun.panel';
const OPEN_VIEW_COMMAND = 'workbench.view.extension.quickRun';

interface LaunchSnapshot {
  effectiveCommand: string;
}

interface InspectedSetting<T> {
  globalValue?: T;
  workspaceValue?: T;
  workspaceFolderValue?: T;
}

function explicitSettingValue<T>(inspected: InspectedSetting<T> | undefined): T | undefined {
  if (!inspected) {
    return undefined;
  }
  if (inspected.workspaceFolderValue !== undefined) {
    return inspected.workspaceFolderValue;
  }
  if (inspected.workspaceValue !== undefined) {
    return inspected.workspaceValue;
  }
  return inspected.globalValue;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function loadPty(): typeof import('node-pty') {
  // Loaded lazily so a missing native module turns into an in-panel error
  // instead of preventing the whole extension from activating.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('node-pty') as typeof import('node-pty');
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new QuickRunViewProvider(context);

  context.subscriptions.push(
    provider,
    vscode.window.registerWebviewViewProvider(VIEW_ID, provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode.commands.registerCommand('quickRun.open', async () => {
      await vscode.commands.executeCommand(OPEN_VIEW_COMMAND);
      provider.focus();
    }),
    vscode.commands.registerCommand('quickRun.restart', () => {
      provider.restart();
    }),
    vscode.commands.registerCommand('quickRun.runItem', (index?: number) => {
      provider.runItem(typeof index === 'number' ? index : -1);
    })
  );
}

export function deactivate(): void {
  // Everything is disposed through context.subscriptions.
}

class QuickRunViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  private readonly configListener: vscode.Disposable;
  private viewSubscriptions: vscode.Disposable[] = [];
  private messageQueue: Promise<void> = Promise.resolve();

  private view?: vscode.WebviewView;
  private ready = false;
  private initialStartDone = false;
  private viewVisible = false;
  private selectedIndex = -1;

  private pty?: IPty;
  private ptyData?: IDisposable;
  private ptyExit?: IDisposable;
  private generation = 0;
  private cols = 80;
  private rows = 24;

  private phase: SessionPhase = 'idle';
  private pastedAt?: number;
  private pastedText?: string;
  private pastedManually = false;
  private enterSent = false;
  private exitCode?: number;
  private message?: string;

  /** Current PowerShell cwd, taken from the selected set's workspacePath. */
  private sessionWorkspace?: string;
  private sessionLaunch?: LaunchSnapshot;

  /** One generation per user run, so older queued actions can be discarded. */
  private runGeneration = 0;
  private runTimers: NodeJS.Timeout[] = [];
  private ctrlTimers: NodeJS.Timeout[] = [];
  private stopRequested = false;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.configListener = vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('quickRun')) {
        this.handleConfigurationChange(event);
      }
    });
  }

  dispose(): void {
    this.configListener.dispose();
    this.disposeViewSubscriptions();
    this.killPty();
    this.view = undefined;
    this.ready = false;
    this.initialStartDone = false;
  }

  private disposeViewSubscriptions(): void {
    for (const subscription of this.viewSubscriptions.splice(0)) {
      try {
        subscription.dispose();
      } catch {
        // Ignore disposal errors from an already disposed view.
      }
    }
  }

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext
  ): void {
    this.disposeViewSubscriptions();
    this.killPty();
    this.resetSessionFields();
    this.messageQueue = Promise.resolve();
    this.selectedIndex = -1;

    this.view = webviewView;
    this.ready = false;
    this.initialStartDone = false;
    this.viewVisible = webviewView.visible;

    const mediaRoot = vscode.Uri.joinPath(this.context.extensionUri, 'media');
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [mediaRoot]
    };
    webviewView.webview.html = this.getHtml(webviewView.webview, mediaRoot);

    const messageSubscription = webviewView.webview.onDidReceiveMessage(
      (message: WebviewToExtensionMessage) => {
        // Serialize messages so selecting a set always finishes before its
        // activation message is handled.
        this.messageQueue = this.messageQueue
          .then(() => this.handleMessage(message))
          .catch((error) => {
            console.error('[quickRun] message handling failed:', error);
          });
      }
    );
    const visibilitySubscription = webviewView.onDidChangeVisibility(() => {
      if (this.view !== webviewView) {
        return;
      }
      this.viewVisible = webviewView.visible;
      this.post({ type: 'visibility', visible: webviewView.visible });
      if (webviewView.visible) {
        this.post({ type: 'state', state: this.buildState() });
      }
    });
    const disposeSubscription = webviewView.onDidDispose(() => {
      if (this.view !== webviewView) {
        return;
      }
      this.killPty();
      this.resetSessionFields();
      this.view = undefined;
      this.ready = false;
      this.initialStartDone = false;
      this.viewVisible = false;
      this.disposeViewSubscriptions();
    });

    this.viewSubscriptions = [messageSubscription, visibilitySubscription, disposeSubscription];
  }

  /** Restart requested from the command palette or the panel. Still runs nothing. */
  restart(): void {
    if (!this.view || !this.initialStartDone) {
      void vscode.commands.executeCommand(OPEN_VIEW_COMMAND);
      return;
    }
    void this.startSession();
  }

  /** Run a configured set by index (dropdown, or internal test command). */
  runItem(index: number): void {
    if (!Number.isInteger(index) || index < 0) {
      return;
    }
    this.selectItem(index);
    this.activateItem(index);
  }

  /** Focus the terminal when the panel is opened again while already visible. */
  focus(): void {
    if (this.view && this.ready) {
      this.post({ type: 'focus' });
    }
  }

  private async handleMessage(message: WebviewToExtensionMessage): Promise<void> {
    if (!this.view || !message || typeof message !== 'object') {
      return;
    }

    switch (message.type) {
      case 'ready':
        this.handleReady(message.cols, message.rows);
        break;
      case 'input':
        if (this.pty && typeof message.data === 'string') {
          try {
            this.pty.write(message.data);
          } catch {
            // The process may have just exited; onExit will report the state.
          }
        }
        break;
      case 'resize':
        this.handleResize(message.cols, message.rows);
        break;
      case 'restart':
        this.restart();
        break;
      case 'stop':
        this.stop();
        break;
      case 'selectItem':
        this.selectItem(message.index);
        break;
      case 'activateItem':
        this.activateItem(message.index);
        break;
      case 'openSettings':
        void vscode.commands.executeCommand('workbench.action.openSettings', '@ext:quickrun.quick-run');
        break;
      case 'openExternal':
        if (typeof message.url === 'string' && /^https?:\/\//i.test(message.url)) {
          void vscode.env.openExternal(vscode.Uri.parse(message.url));
        }
        break;
      default:
        break;
    }
  }

  private handleReady(cols: number, rows: number): void {
    this.updateDimensions(cols, rows);
    this.ready = true;

    this.post({ type: 'init', config: this.buildConfigView(), state: this.buildState() });

    if (!this.initialStartDone) {
      this.initialStartDone = true;
      // Only opens an idle PowerShell session; no startup command or paste.
      void this.startSession();
      return;
    }

    if (this.pty) {
      this.resizePty();
      this.publishState();
      if (this.viewVisible) {
        this.post({ type: 'focus' });
      }
    } else {
      this.publishState();
    }
  }

  private handleResize(cols: number, rows: number): void {
    if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 2 || rows < 1) {
      return;
    }
    this.updateDimensions(cols, rows);
    this.resizePty();
  }

  private updateDimensions(cols: number, rows: number): void {
    if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 2 || rows < 1) {
      return;
    }
    this.cols = Math.min(500, Math.max(20, Math.round(cols)));
    this.rows = Math.min(250, Math.max(4, Math.round(rows)));
  }

  private resizePty(): void {
    if (!this.pty) {
      return;
    }
    try {
      this.pty.resize(this.cols, this.rows);
    } catch {
      // Ignore resize failures on a process that is shutting down.
    }
  }

  private readConfig(): QuickRunConfig {
    const config = vscode.workspace.getConfiguration('quickRun');
    return {
      command: config.get<string>('command', DEFAULT_COMMAND) ?? DEFAULT_COMMAND,
      items: this.readItems(config),
      pressEnter: config.get<boolean>('pressEnter', false)
    };
  }

  private readItems(config: vscode.WorkspaceConfiguration): QuickRunItem[] {
    const explicit = explicitSettingValue(config.inspect<QuickRunItem[]>('items'));
    if (explicit !== undefined) {
      return normalizeItems(explicit);
    }

    // Backwards compatibility with the scalar settings from older versions.
    const legacyStartup = explicitSettingValue(config.inspect<string>('startupCommand'));
    const legacyPaste = explicitSettingValue(config.inspect<string>('pasteText'));
    const legacyWorkspace = explicitSettingValue(config.inspect<string>('workspacePath'));
    if (legacyStartup !== undefined || legacyPaste !== undefined || legacyWorkspace !== undefined) {
      return [
        {
          title: DEFAULT_ITEM_TITLE,
          startupCommand: legacyStartup ?? '',
          pasteText: legacyPaste ?? config.get<string>('pasteText', DEFAULT_PASTE_TEXT) ?? '',
          workspacePath:
            legacyWorkspace ??
            config.get<string>('workspacePath', DEFAULT_WORKSPACE_PATH) ??
            DEFAULT_WORKSPACE_PATH,
          delay: DEFAULT_ITEM_DELAY_MS
        }
      ];
    }

    return normalizeItems(config.get<QuickRunItem[]>('items', DEFAULT_ITEMS));
  }

  private vscodeWorkspacePath(): string {
    const folder = (vscode.workspace.workspaceFolders ?? [])[0];
    return folder ? folder.uri.fsPath : os.homedir();
  }

  private workspaceContext() {
    return {
      workspaceFolders: (vscode.workspace.workspaceFolders ?? []).map((folder) => ({
        name: folder.name,
        path: folder.uri.fsPath
      })),
      homeDir: os.homedir(),
      platform: process.platform
    };
  }

  private buildConfigView(index = this.selectedIndex): ConfigView {
    const cfg = this.readConfig();
    const item = cfg.items[index] ?? cfg.items[0];
    const resolved = resolveWorkspace(
      item?.workspacePath ?? DEFAULT_WORKSPACE_PATH,
      this.workspaceContext()
    );

    return {
      vscodeWorkspace: this.vscodeWorkspacePath(),
      workspace: resolved.path,
      workspaceSource: resolved.source,
      workspaceExists: resolved.exists,
      workspaceError: resolved.error,
      items: cfg.items,
      pressEnter: cfg.pressEnter
    };
  }

  private selectItem(index: number): void {
    if (!Number.isInteger(index)) {
      return;
    }
    const count = this.readConfig().items.length;
    this.selectedIndex = index >= 0 && index < count ? index : -1;
    this.emitConfig();
  }

  private buildState(): SessionState {
    return {
      phase: this.phase,
      workspace: this.sessionWorkspace,
      pastedAt: this.pastedAt,
      pastedText: this.pastedText,
      pastedManually: this.pastedManually,
      enterSent: this.enterSent,
      message: this.message,
      exitCode: this.exitCode,
      restartRequired: this.isRestartRequired()
    };
  }

  private isRestartRequired(): boolean {
    if (!this.sessionLaunch || !this.pty) {
      return false;
    }
    return getEffectiveCommand(this.readConfig().command) !== this.sessionLaunch.effectiveCommand;
  }

  private publishState(): void {
    this.post({ type: 'state', state: this.buildState() });
  }

  private emitConfig(): void {
    this.post({ type: 'config', config: this.buildConfigView(), state: this.buildState() });
  }

  private post(message: ExtensionToWebviewMessage): void {
    if (!this.view || !this.ready) {
      return;
    }
    void Promise.resolve(this.view.webview.postMessage(message)).catch(() => {
      // The webview can disappear between the ready check and delivery.
    });
  }

  /** Opens an idle PowerShell session. No command is executed automatically. */
  private async startSession(): Promise<void> {
    this.killPty();
    this.resetSessionFields();

    const generation = this.generation;
    const cfg = this.readConfig();
    const launchView = this.buildConfigView(0);
    const effectiveCommand = getEffectiveCommand(cfg.command);

    this.post({ type: 'config', config: this.buildConfigView(), state: this.buildState() });
    this.post({ type: 'clear' });

    this.phase = 'starting';
    this.sessionWorkspace = launchView.workspace;
    this.sessionLaunch = { effectiveCommand };
    this.publishState();

    if (!launchView.workspaceExists) {
      this.failStart(launchView.workspaceError ?? 'Thư mục chạy lệnh không hợp lệ.');
      return;
    }
    if (!effectiveCommand) {
      this.failStart('Chưa cấu hình lệnh PowerShell (quickRun.command).');
      return;
    }

    let parsed;
    try {
      parsed = splitCommandLine(effectiveCommand);
    } catch (error) {
      this.failStart(errorMessage(error));
      return;
    }

    let ptyLib: typeof import('node-pty');
    try {
      ptyLib = loadPty();
    } catch (error) {
      this.failStart(`Không tải được node-pty: ${errorMessage(error)}`);
      return;
    }

    let proc: IPty;
    try {
      proc = ptyLib.spawn(parsed.file, parsed.args, {
        name: 'xterm-256color',
        cols: this.cols,
        rows: this.rows,
        cwd: launchView.workspace,
        env: {
          ...process.env,
          TERM: 'xterm-256color',
          COLORTERM: 'truecolor'
        }
      });
    } catch (error) {
      this.failStart(
        `Không thể khởi chạy "${effectiveCommand}" trong "${launchView.workspace}": ${errorMessage(error)}`
      );
      return;
    }

    if (generation !== this.generation) {
      try {
        proc.kill();
      } catch {
        // Already gone.
      }
      return;
    }

    this.pty = proc;
    this.stopRequested = false;

    this.ptyData = proc.onData((data) => {
      if (this.generation !== generation) {
        return;
      }
      this.post({ type: 'data', data });
    });

    this.ptyExit = proc.onExit(({ exitCode }) => {
      if (this.generation !== generation) {
        return;
      }
      this.handleExit(exitCode);
    });

    this.phase = 'running';
    this.publishState();
    if (this.viewVisible) {
      this.post({ type: 'focus' });
    }
  }

  private failStart(message: string): void {
    this.killPty();
    this.phase = 'error';
    this.message = message;
    this.exitCode = undefined;
    this.publishState();
  }

  /** Discards queued work and interrupts whatever PowerShell is doing. */
  private clearRunTimers(): void {
    this.runGeneration++;
    for (const timer of this.runTimers.splice(0)) {
      clearTimeout(timer);
    }
    for (const timer of this.ctrlTimers.splice(0)) {
      clearTimeout(timer);
    }
  }

  /** Schedules work that belongs to the current user run only. */
  private scheduleRun(action: () => void, delayMs: number): void {
    const generation = this.runGeneration;
    const timer = setTimeout(() => {
      this.runTimers = this.runTimers.filter((entry) => entry !== timer);
      if (generation === this.runGeneration) {
        action();
      }
    }, delayMs);
    this.runTimers.push(timer);
  }

  private interruptPreviousRuns(): void {
    this.clearRunTimers();
    const proc = this.pty;
    if (!proc) {
      return;
    }
    // Several Ctrl+C presses clear nested/long-running commands in ConPTY.
    for (let i = 0; i < 3; i++) {
      const timer = setTimeout(() => {
        if (this.pty !== proc) {
          return;
        }
        try {
          proc.write('\x03');
        } catch {
          // Process may already have exited; onExit handles it.
        }
      }, i * 70);
      this.ctrlTimers.push(timer);
    }
  }

  private killPty(): void {
    this.generation++;
    this.clearRunTimers();

    this.ptyData?.dispose();
    this.ptyData = undefined;
    this.ptyExit?.dispose();
    this.ptyExit = undefined;

    const proc = this.pty;
    this.pty = undefined;

    if (proc) {
      try {
        proc.kill();
      } catch {
        // The process may already have exited.
      }
    }
  }

  private resetSessionFields(): void {
    this.phase = 'idle';
    this.pastedAt = undefined;
    this.pastedText = undefined;
    this.pastedManually = false;
    this.enterSent = false;
    this.exitCode = undefined;
    this.message = undefined;
    this.sessionWorkspace = undefined;
    this.sessionLaunch = undefined;
    this.stopRequested = false;
  }

  private handleExit(code: number): void {
    const stopped = this.stopRequested;

    this.ptyData?.dispose();
    this.ptyData = undefined;
    this.ptyExit?.dispose();
    this.ptyExit = undefined;
    this.pty = undefined;
    this.clearRunTimers();

    this.phase = 'exited';
    this.exitCode = code;
    this.message = stopped
      ? 'Đã dừng PowerShell.'
      : code === 0
        ? 'Phiên PowerShell đã kết thúc.'
        : `PowerShell đã thoát với mã ${code}.`;
    this.publishState();
  }

  private stop(): void {
    if (!this.pty) {
      return;
    }
    this.stopRequested = true;
    this.killPty();

    this.phase = 'exited';
    this.exitCode = undefined;
    this.message = 'Đã dừng PowerShell.';
    this.publishState();
  }

  /**
   * Runs one whole set: cancel everything from earlier runs, move to its
   * workspacePath, run its startup command, then paste its text. `${ws}`
   * always means the VS Code workspaceFolder, never this run path.
   */
  private activateItem(index: number): void {
    const proc = this.pty;
    if (!proc) {
      return;
    }
    const cfg = this.readConfig();
    const item = Number.isInteger(index) ? cfg.items[index] : undefined;
    if (!item) {
      return;
    }

    this.selectedIndex = index;
    const resolved = resolveWorkspace(item.workspacePath, this.workspaceContext());
    if (!resolved.exists) {
      this.emitConfig();
      return;
    }

    const vscodeWorkspace = this.vscodeWorkspacePath();
    const startupText = renderTemplate(item.startupCommand, vscodeWorkspace).trim();
    const pasteText = renderTemplate(item.pasteText, vscodeWorkspace);
    if (!startupText && !pasteText.trim()) {
      this.emitConfig();
      return;
    }

    this.interruptPreviousRuns();

    this.scheduleRun(() => {
      if (this.pty !== proc) {
        return;
      }

      if (!sameResolvedPath(this.sessionWorkspace ?? '', resolved.path, process.platform)) {
        try {
          proc.write(`Set-Location -LiteralPath ${powershellLiteral(resolved.path)}\r`);
          this.sessionWorkspace = resolved.path;
        } catch {
          // Ignore write errors; process exit is handled by onExit.
        }
      }

      if (startupText) {
        try {
          proc.write(`${startupText}\r`);
        } catch {
          // Ignore write errors; process exit is handled by onExit.
        }
      }

      if (pasteText.trim()) {
        this.scheduleRun(
          () => this.performPaste('manual', item.pasteText),
          startupText ? item.delay : 0
        );
      } else {
        this.publishState();
      }
    }, 250);

    this.emitConfig();
    if (this.viewVisible) {
      this.post({ type: 'focus' });
    }
  }

  private performPaste(trigger: 'auto' | 'manual', template?: string): void {
    const proc = this.pty;
    if (!proc) {
      return;
    }

    const cfg = this.readConfig();
    const rawTemplate = template !== undefined ? template : (cfg.items[0]?.pasteText ?? '');
    const text = renderTemplate(rawTemplate, this.vscodeWorkspacePath());

    if (!text.trim()) {
      this.phase = 'running';
      this.publishState();
      return;
    }

    try {
      proc.write(text);
      if (cfg.pressEnter) {
        // Kept as a separate keystroke so PowerShell treats paste and Enter
        // as two inputs. It is cancellable by the next run.
        this.scheduleRun(() => {
          try {
            proc.write('\r');
          } catch {
            // Ignore; onExit handles a dead process.
          }
        }, 80);
      }
    } catch (error) {
      this.phase = 'running';
      this.message = `Không thể dán vào PowerShell: ${errorMessage(error)}`;
      this.publishState();
      return;
    }

    this.phase = 'pasted';
    this.pastedAt = Date.now();
    this.pastedText = text;
    this.pastedManually = trigger === 'manual';
    this.enterSent = cfg.pressEnter;
    this.message = undefined;
    this.publishState();
  }

  private handleConfigurationChange(event: vscode.ConfigurationChangeEvent): void {
    this.emitConfig();

    if (
      !this.pty &&
      this.phase === 'error' &&
      this.initialStartDone &&
      this.view &&
      event.affectsConfiguration('quickRun.command')
    ) {
      void this.startSession();
    }
  }

  private getHtml(webview: vscode.Webview, mediaRoot: vscode.Uri): string {
    const nonce = crypto.randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'webview.js'));
    const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(mediaRoot, 'webview.css'));
    const version = encodeURIComponent(String(this.context.extension.packageJSON.version ?? '0'));

    return renderWebviewHtml({
      cspSource: webview.cspSource,
      scriptUri: scriptUri.toString(),
      styleUri: styleUri.toString(),
      nonce,
      version
    });
  }
}
