# Quick Run — PowerShell Panel

Extension VS Code mở **bảng PowerShell ở thanh bên phải** (Secondary Side Bar). Bảng mở PowerShell ở trạng thái **chờ, không chạy gì cả**; chỉ khi bạn chọn bộ trong dropdown thì lệnh mới bắt đầu. Mọi nội dung được cấu hình trong Settings.

## Ý tưởng chính

- Mỗi **bộ Quick Run** gồm 5 phần, tất cả setup trong Settings:
  - `title` — tên hiển thị trong dropdown,
  - `startupCommand` — lệnh PowerShell chạy trước,
  - `pasteText` — nội dung dán sau đó,
  - `workspacePath` — **nơi PowerShell chạy lệnh**,
  - `delay` — mili giây chờ sau `startupCommand` trước khi dán `pasteText` (mặc định **500**).
- `${ws}` **luôn là VS Code workspaceFolder** (thư mục bạn mở trong VS Code). Nó **khác với** `workspacePath`: bộ có thể chạy ở `packages/app` nhưng `${ws}` vẫn trỏ tới thư mục gốc VS Code đang mở.
- Mỗi lần chọn một bộ, extension:
  1. gửi **Ctrl+C nhiều lần** để hủy mọi lệnh/phiên chạy trước đó,
  2. hủy luôn các timer còn chờ của lần chạy trước,
  3. đổi PowerShell tới `workspacePath` của bộ mới (`Set-Location`),
  4. chạy `startupCommand`, chờ `delay` (mặc định 0,5s), rồi dán `pasteText`.
- Lúc mở panel **không có lệnh nào chạy tự động** — kể cả `startupCommand` lẫn `pasteText` của bộ đầu tiên.
- Không có nút Thêm/Xóa/Sửa trong panel; dùng Settings hoặc `settings.json`.

## Yêu cầu

- VS Code **1.106 trở lên** (hỗ trợ extension đóng góp Secondary Side Bar).
- Windows x64, đã đóng gói `node-pty` runtime cho `win32-x64`. Dùng Windows PowerShell 5.1 hoặc PowerShell 7 (`pwsh.exe`).
- Workspace phải ở chế độ Trusted.

## Cài đặt

```powershell
code --install-extension quick-run-1.0.6.vsix
```

Hoặc trong VS Code: **Extensions** → `...` → **Install from VSIX...** → chọn `quick-run-1.0.6.vsix`, rồi **Developer: Reload Window**.

> Bản cũ dùng `quickRun.startupCommand`, `quickRun.pasteText` và `quickRun.workspacePath` vẫn được đọc: extension ghép chúng thành **một bộ**, trong đó `workspacePath` cũ trở thành `workspacePath` của bộ. Để dùng nhiều bộ, hãy chuyển sang `quickRun.items`.

## Cách sử dụng

1. Mở thư mục workspace trong VS Code.
2. Bấm icon ▶ trên thanh tiêu đề editor (góc trên phải) hoặc tab **Quick Run** ở thanh bên. Nếu chưa thấy icon, dùng Command Palette: **Quick Run: Mở bảng Quick Run**.
3. Panel khởi chạy PowerShell trong `workspacePath` của bộ đầu tiên nhưng **chỉ mở prompt**, không chạy lệnh nào.
4. Trong dropdown **Quick Run — chọn bộ để chạy**, chọn một bộ để chạy. Mỗi lần chọn đều hủy lệnh trước đó (Ctrl+C ×3) rồi mới chạy bộ vừa chọn. Muốn chạy lại cùng bộ, chọn lại mục “— Chọn bộ để chạy —” rồi chọn lại bộ.
5. Hai dòng thông tin trên panel:
   - `${ws}` — VS Code workspaceFolder,
   - **Run path** — `workspacePath` đã resolve của bộ đang chọn (nơi PowerShell thực thi).
6. Toolbar:
   - ↻ Khởi động lại PowerShell,
   - ■ Dừng,
   - ⚙ Mở Settings.

Mặc định dòng dán **chưa được Enter**; nhấn Enter trong terminal hoặc bật `quickRun.pressEnter`. Không có đồng hồ đếm ngược.

## Settings

| Setting | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `quickRun.command` | `powershell.exe -NoLogo` | Lệnh khởi chạy PowerShell. Có thể dùng `pwsh.exe -NoLogo -NoProfile` hoặc đường dẫn đầy đủ trong dấu ngoặc kép. |
| `quickRun.items` | 1 bộ `Workspace` | Danh sách `{ title, startupCommand, pasteText, workspacePath, delay }`. `delay` tính bằng ms, mặc định 500 nếu bỏ qua. Chỉ chạy khi chọn từ dropdown; `workspacePath` của bộ đầu tiên là cwd lúc mở PowerShell. |
| `quickRun.pasteDelayMs` | `5000` | Cũ, không còn dùng (không tự động dán). |
| `quickRun.autoPaste` | `true` | Cũ, không còn dùng (không tự động chạy lúc mở panel). |
| `quickRun.pressEnter` | `false` | Gửi Enter sau khi dán để chạy ngay. |
| `quickRun.workspacePath` | `${workspaceFolder}` | Cũ, chỉ làm fallback khi chưa có `quickRun.items`. |
| `quickRun.startupCommand` / `quickRun.pasteText` | — | Cũ, chỉ dùng khi chưa có `quickRun.items`. |

### `${ws}` khác `workspacePath`

Ví dụ VS Code mở `E:\project\my-app`, còn bộ chạy ở `packages/app`:

```json
{
  "quickRun.command": "powershell.exe -NoLogo",
  "quickRun.items": [
    {
      "title": "App folder",
      "startupCommand": "Write-Host \"VS Code folder: ${ws}\"",
      "pasteText": "Get-Location",
      "workspacePath": "packages/app",
      "delay": 500
    },
    {
      "title": "Git root",
      "startupCommand": "git status",
      "pasteText": "cd \"${ws}\"",
      "workspacePath": "${workspaceFolder}",
      "delay": 1500
    }
  ],
  "quickRun.pressEnter": false
}
```

Ở bộ **App folder**, PowerShell chạy tại `E:\project\my-app\packages\app`, nhưng `${ws}` trong lệnh vẫn là `E:\project\my-app`.

`workspacePath` hỗ trợ: `${workspaceFolder}`, `${ws}`, `${workspaceFolder:tên}`, đường dẫn tuyệt đối, đường dẫn tương đối so với VS Code workspace, và `~`. Nếu đường dẫn có dấu cách, extension tự quote khi gọi `Set-Location`.

## Lưu ý & xử lý sự cố

- **Dropdown bị mờ:** chỉ bật khi PowerShell đang chạy và đã có ít nhất một bộ trong Settings.
- **Lệnh trước chưa dừng:** mỗi lần chọn bộ, extension gửi Ctrl+C ×3 và hủy timer của lần cũ. Nếu process bên ngoài vẫn chạy, bấm ■ rồi ↻ để làm sạch hoàn toàn.
- **Run path báo lỗi đỏ:** sửa `workspacePath` của bộ đang chọn, hoặc bấm ↻ nếu lỗi lúc khởi động.
- **Muốn `${ws}` là thư mục con:** đừng đổi nghĩa `${ws}`; hãy dùng `cd "${ws}\packages\app"` trong lệnh hoặc đặt `workspacePath`.
- **Thay đổi `command`:** bấm ↻ để áp dụng; thay đổi `items` có hiệu lực ngay khi chọn bộ tiếp theo.
- **Icon ▶ không hiện:** icon nằm trên thanh tiêu đề editor; dùng tab **Quick Run** hoặc Command Palette khi chưa mở file.

## Phát triển

```powershell
npm install          # cài dependency
npm run build        # bundle extension + webview
npm run typecheck    # TypeScript
npm test             # unit test logic và chuẩn hóa items
npm run integration  # integration trong VS Code tạm
npm run package      # đóng gói quick-run-1.0.6.vsix
npm run integration:vsix  # test VSIX đã cài
```

Cấu trúc chính:

```
src/
  extension.ts   # provider, node-pty, chọn/kích hoạt bộ, Set-Location theo workspacePath
  logic.ts       # parse lệnh, resolve workspace, ${ws}, normalizeItems
  types.ts       # contract message host ↔ webview
  html.ts        # HTML webview
  webview/       # xterm.js, dropdown, theme sáng/tối
media/           # icon + webview.js/css đã build
test/            # unit test, integration test, preview
scripts/         # build/test/preview
```

## Giấy phép

MIT — dùng [node-pty](https://github.com/microsoft/node-pty) và [xterm.js](https://xtermjs.org/) (đều MIT).
