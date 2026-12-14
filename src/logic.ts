import * as fs from 'node:fs';
import * as path from 'node:path';
import type { QuickRunItem, ResolvedWorkspace, WorkspaceSource } from './types';

export const DEFAULT_COMMAND = 'powershell.exe -NoLogo';
export const DEFAULT_PASTE_TEXT = 'Write-Host "Workspace: ${ws}"';
export const DEFAULT_ITEM_TITLE = 'Workspace';
export const DEFAULT_WORKSPACE_PATH = '${workspaceFolder}';
export const DEFAULT_ITEM_DELAY_MS = 500;
export const DEFAULT_ITEMS: QuickRunItem[] = [
  {
    title: DEFAULT_ITEM_TITLE,
    startupCommand: '',
    pasteText: DEFAULT_PASTE_TEXT,
    workspacePath: DEFAULT_WORKSPACE_PATH,
    delay: DEFAULT_ITEM_DELAY_MS
  }
];
export const DEFAULT_PASTE_DELAY_MS = 5000;
export const MAX_PASTE_DELAY_MS = 600_000;

export interface WorkspaceFolderInfo {
  name: string;
  path: string;
}

export interface WorkspaceContext {
  workspaceFolders: WorkspaceFolderInfo[];
  homeDir: string;
  platform?: NodeJS.Platform;
}

export interface ParsedCommandLine {
  file: string;
  args: string[];
}

/**
 * Splits a command line into an executable and arguments, honouring single and
 * double quotes so paths containing spaces (e.g. "C:/Program Files/...") work.
 */
export function splitCommandLine(input: string): ParsedCommandLine {
  const tokens: string[] = [];
  let current = '';
  let tokenStarted = false;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (quote === '"') {
      if (ch === '\\' && input[i + 1] === '"') {
        current += '"';
        i++;
        continue;
      }
      if (ch === '"') {
        quote = null;
        continue;
      }
      current += ch;
      continue;
    }

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
        continue;
      }
      current += ch;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      tokenStarted = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (tokenStarted) {
        tokens.push(current);
        current = '';
        tokenStarted = false;
      }
      continue;
    }

    current += ch;
    tokenStarted = true;
  }

  if (quote !== null) {
    throw new Error('Dấu ngoặc kép chưa được đóng trong lệnh PowerShell.');
  }
  if (tokenStarted) {
    tokens.push(current);
  }
  if (tokens.length === 0) {
    throw new Error('Lệnh PowerShell đang trống.');
  }

  return { file: tokens[0], args: tokens.slice(1) };
}

/**
 * The default launch command targets Windows PowerShell. On other platforms the
 * default is mapped to PowerShell 7 (`pwsh`) if it is still unchanged.
 */
export function getEffectiveCommand(
  rawCommand: string,
  platform: NodeJS.Platform = process.platform
): string {
  const trimmed = (rawCommand ?? '').trim();
  if (!trimmed) {
    return '';
  }
  if (platform !== 'win32' && trimmed === DEFAULT_COMMAND) {
    return 'pwsh -NoLogo';
  }
  return trimmed;
}

/**
 * Resolves the configured workspace setting into an absolute directory.
 * Supported placeholders: `${workspaceFolder}`, `${workspaceFolder:Name}`, `${ws}`.
 */
export function resolveWorkspace(rawSetting: string, ctx: WorkspaceContext): ResolvedWorkspace {
  const raw = (rawSetting ?? '').trim() || '${workspaceFolder}';
  const folders = ctx.workspaceFolders ?? [];
  const primary = folders[0];
  const baseDir = primary ? primary.path : ctx.homeDir;

  const usesPlaceholder = /\$\{(?:workspaceFolder(?::[^}]*)?|ws)\}/i.test(raw);
  const isPureFolderPlaceholder = /^\$\{(?:workspaceFolder|ws)\}$/i.test(raw);

  let source: WorkspaceSource;
  if (isPureFolderPlaceholder) {
    source = primary ? 'workspaceFolder' : 'fallback';
  } else if (usesPlaceholder && !primary) {
    source = 'fallback';
  } else {
    source = 'custom';
  }

  let expanded = raw
    .replace(/\$\{workspaceFolder(?::([^}]+))?\}/gi, (_match, name?: string) => {
      if (name) {
        const wanted = name.trim().toLowerCase();
        const found = folders.find((folder) => folder.name.toLowerCase() === wanted);
        return found ? found.path : `\${workspaceFolder:${name}}`;
      }
      return baseDir;
    })
    .replace(/\$\{ws\}/gi, baseDir);

  if (expanded === '~') {
    expanded = ctx.homeDir;
  } else if (expanded.startsWith('~/') || expanded.startsWith('~\\')) {
    expanded = path.join(ctx.homeDir, expanded.slice(2));
  }

  const unresolved = expanded.match(/\$\{[^}]+\}/);
  if (unresolved) {
    return {
      path: expanded,
      source: 'custom',
      exists: false,
      error: `Không tìm thấy workspace folder cho "${unresolved[0]}".`
    };
  }

  const absolute = path.isAbsolute(expanded) ? path.normalize(expanded) : path.resolve(baseDir, expanded);

  let exists = false;
  let isDirectory = false;
  try {
    const stat = fs.statSync(absolute);
    exists = true;
    isDirectory = stat.isDirectory();
  } catch {
    // Directory does not exist or cannot be accessed.
  }

  let error: string | undefined;
  if (!exists) {
    error = `Thư mục workspace không tồn tại: ${absolute}`;
  } else if (!isDirectory) {
    error = `Đường dẫn workspace không phải là thư mục: ${absolute}`;
  }

  return {
    path: absolute,
    source,
    exists: exists && isDirectory,
    error
  };
}

/**
 * Replaces `${ws}` / `${workspaceFolder}` inside a command or paste text.
 * The value passed here is the VS Code workspaceFolder, NOT the set's
 * Workspace Path where PowerShell actually runs.
 */
export function renderTemplate(template: string, vscodeWorkspacePath: string): string {
  return (template ?? '')
    .replace(/\$\{ws\}/gi, () => vscodeWorkspacePath)
    .replace(/\$\{workspaceFolder\}/gi, () => vscodeWorkspacePath);
}

/** Escapes a path for use as a PowerShell single-quoted literal. */
export function powershellLiteral(value: string): string {
  return `'${String(value ?? '').replace(/'/g, "''")}'`;
}

/** Compares two absolute paths, case-insensitively on Windows. */
export function sameResolvedPath(
  a: string,
  b: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  const left = path.resolve(a);
  const right = path.resolve(b);
  return platform === 'win32'
    ? left.toLowerCase() === right.toLowerCase()
    : left === right;
}

export function sanitizeDelay(value: unknown, fallbackMs = DEFAULT_PASTE_DELAY_MS): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) {
    return fallbackMs;
  }
  return Math.min(MAX_PASTE_DELAY_MS, Math.max(0, Math.round(numeric)));
}

/**
 * Normalizes one or more Quick Run sets. Older field names (`command` /
 * `text`) are accepted so a half-migrated settings.json does not lose data.
 */
export function normalizeItems(value: unknown): QuickRunItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: QuickRunItem[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') {
      continue;
    }
    const record = entry as Record<string, unknown>;
    result.push({
      title: typeof record.title === 'string' ? record.title : '',
      startupCommand:
        typeof record.startupCommand === 'string'
          ? record.startupCommand
          : typeof record.command === 'string'
            ? record.command
            : '',
      pasteText:
        typeof record.pasteText === 'string'
          ? record.pasteText
          : typeof record.text === 'string'
            ? record.text
            : '',
      workspacePath:
        typeof record.workspacePath === 'string' && record.workspacePath.trim()
          ? record.workspacePath
          : typeof record.workspace === 'string' && record.workspace.trim()
            ? record.workspace
            : DEFAULT_WORKSPACE_PATH,
      delay: sanitizeDelay(record.delay, DEFAULT_ITEM_DELAY_MS)
    });
  }
  return result;
}

export function formatDelay(ms: number): string {
  if (ms % 1000 === 0) {
    return `${ms / 1000}s`;
  }
  return `${(ms / 1000).toFixed(1)}s`;
}
