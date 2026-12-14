/**
 * Shared message and data contracts between the extension host and the webview.
 */

/**
 * One Quick Run set configured in Settings.
 *
 * `workspacePath` is the directory where PowerShell executes. `${ws}` inside
 * the commands always means the folder VS Code has open, which is a different
 * value and is provided separately in ConfigView.vscodeWorkspace.
 */
export interface QuickRunItem {
  title: string;
  startupCommand: string;
  pasteText: string;
  workspacePath: string;
  /** Milliseconds to wait after startupCommand before pasting pasteText. */
  delay: number;
}

export interface QuickRunConfig {
  /** Raw launch command line, e.g. `powershell.exe -NoLogo`. */
  command: string;
  /** Ordered Quick Run sets; nothing runs until one is selected. */
  items: QuickRunItem[];
  /** Whether to send Enter after pasting. */
  pressEnter: boolean;
}

export type WorkspaceSource = 'workspaceFolder' | 'custom' | 'fallback';

export interface ResolvedWorkspace {
  path: string;
  source: WorkspaceSource;
  exists: boolean;
  error?: string;
}

export interface ConfigView {
  /** VS Code workspaceFolder — the value substituted for `${ws}`. */
  vscodeWorkspace: string;
  /** Resolved workspacePath of the selected set — where PowerShell runs. */
  workspace: string;
  workspaceSource: WorkspaceSource;
  workspaceExists: boolean;
  workspaceError?: string;
  items: QuickRunItem[];
  pressEnter: boolean;
}

export type SessionPhase =
  | 'idle'
  | 'starting'
  | 'waiting'
  | 'running'
  | 'pasted'
  | 'exited'
  | 'error';

export interface SessionState {
  phase: SessionPhase;
  workspace?: string;
  pastedAt?: number;
  pastedText?: string;
  pastedManually?: boolean;
  /** Whether Enter was sent together with the last paste. */
  enterSent?: boolean;
  message?: string;
  exitCode?: number;
  restartRequired?: boolean;
}

export type WebviewToExtensionMessage =
  | { type: 'ready'; cols: number; rows: number }
  | { type: 'input'; data: string }
  | { type: 'resize'; cols: number; rows: number }
  | { type: 'restart' }
  | { type: 'stop' }
  | { type: 'selectItem'; index: number }
  | { type: 'activateItem'; index: number }
  | { type: 'openSettings' }
  | { type: 'openExternal'; url: string };

export type ExtensionToWebviewMessage =
  | { type: 'init'; config: ConfigView; state: SessionState }
  | { type: 'config'; config: ConfigView; state: SessionState }
  | { type: 'state'; state: SessionState }
  | { type: 'data'; data: string }
  | { type: 'clear' }
  | { type: 'focus' }
  | { type: 'visibility'; visible: boolean };
