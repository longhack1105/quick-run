export interface WebviewHtmlOptions {
  /** Value of `webview.cspSource` (or `*` for a local preview). */
  cspSource: string;
  scriptUri: string;
  styleUri: string;
  nonce: string;
  version: string;
}

export function renderWebviewHtml(options: WebviewHtmlOptions): string {
  const { cspSource, scriptUri, styleUri, nonce, version } = options;

  const csp = [
    "default-src 'none'",
    `img-src ${cspSource} data:`,
    `style-src ${cspSource} 'unsafe-inline'`,
    `font-src ${cspSource}`,
    `script-src 'nonce-${nonce}'`
  ].join('; ');

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="stylesheet" href="${styleUri}?v=${version}" />
  <title>Quick Run</title>
</head>
<body>
  <svg class="svg-sprite" aria-hidden="true" focusable="false">
    <symbol id="icon-play" viewBox="0 0 24 24">
      <path d="M8 5.2v13.6L19 12 8 5.2Z" fill="currentColor" stroke="none" />
    </symbol>
    <symbol id="icon-paste" viewBox="0 0 24 24">
      <path d="M12 4v10" />
      <path d="m8.5 10.5 3.5 3.5 3.5-3.5" />
      <path d="M5 19h14" />
    </symbol>
    <symbol id="icon-plus" viewBox="0 0 24 24">
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </symbol>
    <symbol id="icon-trash" viewBox="0 0 24 24">
      <path d="M4 7h16" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="m6.5 7 .8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12" />
      <path d="M10 11v5.5" />
      <path d="M14 11v5.5" />
    </symbol>
    <symbol id="icon-restart" viewBox="0 0 24 24">
      <path d="M20 11a8 8 0 1 0-2.35 6.35" />
      <path d="M20 4v7h-7" />
    </symbol>
    <symbol id="icon-stop" viewBox="0 0 24 24">
      <rect x="6.5" y="6.5" width="11" height="11" rx="1.8" />
    </symbol>
    <symbol id="icon-settings" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </symbol>
    <symbol id="icon-alert" viewBox="0 0 24 24">
      <path d="M12 4.5 21 19.5H3L12 4.5Z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="16.9" r="0.7" fill="currentColor" stroke="none" />
    </symbol>
  </svg>

  <div id="app">
    <header class="topbar">
      <div class="status" id="status" data-phase="idle" role="status" aria-live="polite">
        <span class="status-dot" aria-hidden="true"></span>
        <span class="status-text" id="statusText">Đang khởi động…</span>
      </div>
      <div class="toolbar" role="toolbar" aria-label="Điều khiển Quick Run">
        <button class="icon-btn" id="btnRestart" type="button" title="Khởi động lại PowerShell" aria-label="Khởi động lại PowerShell">
          <svg class="icon" aria-hidden="true"><use href="#icon-restart"></use></svg>
        </button>
        <button class="icon-btn" id="btnStop" type="button" title="Dừng PowerShell" aria-label="Dừng PowerShell">
          <svg class="icon" aria-hidden="true"><use href="#icon-stop"></use></svg>
        </button>
        <span class="toolbar-sep" aria-hidden="true"></span>
        <button class="icon-btn" id="btnSettings" type="button" title="Mở cài đặt Quick Run" aria-label="Mở cài đặt Quick Run">
          <svg class="icon" aria-hidden="true"><use href="#icon-settings"></use></svg>
        </button>
      </div>
    </header>

    <section class="meta" aria-label="Thông tin phiên">
      <div class="meta-row" id="rowVscodeWorkspace">
        <span class="meta-label">\${ws}</span>
        <span class="meta-value mono" id="metaVscodeWorkspace">—</span>
      </div>
      <div class="meta-row" id="rowWorkspace">
        <span class="meta-label">Run path</span>
        <span class="meta-value mono" id="metaWorkspace">—</span>
        <span class="meta-tag hidden" id="workspaceTag"></span>
      </div>
    </section>

    <div class="banner hidden" id="workspaceWarning" role="alert"></div>

    <div class="banner banner-info hidden" id="restartNotice">
      <span>Cấu hình khởi chạy đã thay đổi.</span>
      <button class="link-btn" id="btnApplyRestart" type="button">Khởi động lại để áp dụng</button>
    </div>

    <section class="runner" id="runner" aria-label="Chọn bộ Quick Run để chạy">
      <div class="list-head">
        <span class="list-title">Quick Run — chọn bộ để chạy</span>
      </div>
      <select class="item-select" id="itemSelect" aria-label="Chọn bộ Quick Run để chạy"></select>
      <div class="runner-hint" id="runnerHint">Chọn một bộ để chạy ngay.</div>
    </section>

    <section class="terminal-card" id="terminalCard">
      <div id="terminal" aria-label="PowerShell terminal"></div>
      <div class="overlay hidden" id="overlay" role="alert">
        <div class="overlay-icon" aria-hidden="true">
          <svg class="icon"><use href="#icon-alert"></use></svg>
        </div>
        <div class="overlay-title" id="overlayTitle">Không thể khởi động PowerShell</div>
        <div class="overlay-message" id="overlayMessage"></div>
        <button class="primary-btn" id="btnOverlayRestart" type="button">Khởi động lại</button>
      </div>
    </section>

    <footer class="footer">
      <span class="footer-hint" id="footerHint">Gõ lệnh trực tiếp vào terminal.</span>
      <span class="footer-meta mono" id="footerMeta"></span>
    </footer>
  </div>

  <script nonce="${nonce}" src="${scriptUri}?v=${version}"></script>
</body>
</html>`;
}
