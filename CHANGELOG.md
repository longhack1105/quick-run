# Changelog

## 1.0.6

- Thêm `delay` cho từng bộ trong `quickRun.items` (mili giây, mặc định **500** nếu không ghi). Delay là thời gian chờ sau `startupCommand` trước khi dán `pasteText`.
- Giữ tương thích: bộ cũ thiếu `delay` vẫn chạy với 500ms.

## 1.0.5

- Dropdown mặc định đứng ở **“— Chọn bộ để chạy —”**, không tự chọn bộ đầu tiên.
- Chọn lại mục placeholder để bỏ chọn; khi đó extension không chạy gì.

## 1.0.4

- Mở panel giờ **không chạy gì tự động**: PowerShell chỉ mở prompt chờ. `startupCommand` và `pasteText` chỉ chạy khi bạn chọn bộ trong dropdown.
- Mỗi lần chạy một bộ, extension gửi **Ctrl+C ×3** và hủy toàn bộ timer/lần chạy trước, rồi mới `Set-Location` và chạy bộ mới.
- `quickRun.pasteDelayMs` và `quickRun.autoPaste` chuyển thành thiết lập cũ, không còn tác dụng.
- Thêm lệnh nội bộ `quickRun.runItem` để integration test kích hoạt từng bộ.

## 1.0.3

- Bảng không còn nút Thêm/Xóa và các ô sửa trực tiếp; chỉ còn **một dropdown** để chọn bộ Quick Run cần chạy. Mọi nội dung được setup trong `quickRun.items`.
- Mỗi bộ giờ gồm 4 phần: `title`, `startupCommand`, `pasteText` và `workspacePath`.
- `${ws}` luôn là **VS Code workspaceFolder**; `workspacePath` là nơi PowerShell thực thi — hai giá trị độc lập. Khi chọn bộ, extension đổi cwd bằng `Set-Location` rồi chạy startup/paste.
- Thêm hai dòng thông tin trên panel: `${ws}` và **Run path**, giúp phân biệt rõ hai đường dẫn.
- `quickRun.workspacePath` chuyển thành thiết lập cũ, chỉ làm fallback cho cấu hình 1.0.1/1.0.2.

## 1.0.2

- Bỏ dòng thông tin "Lệnh" ở phần trên bảng.
- Đổi thành danh sách nhiều **bộ Quick Run**: mỗi bộ gồm `title`, `startupCommand`, `pasteText`, có **một nút Chạy** chạy cả hai và một nút xóa; có nút **Thêm** để tạo bộ mới.
- Thay đổi trong bảng được lưu ngay vào `quickRun.items`; bộ đầu tiên vẫn tự động chạy Startup Command và dán Paste Text sau 5 giây như trước.
- Giữ tương thích với `quickRun.startupCommand` và `quickRun.pasteText` của bản cũ (đã đánh dấu deprecated): chúng được ghép thành một bộ.

## 1.0.1

- Bỏ khung đếm ngược tự động dán (đồng hồ, thanh tiến trình, nút Hủy, dòng xem trước) và các chỉ báo đếm ngược ở trạng thái/footer để bảng gọn hơn. Tự động dán sau 5 giây vẫn hoạt động như cũ.
- Bỏ thông báo "Chưa mở thư mục workspace nào…" khi không có workspace; extension vẫn dùng thư mục người dùng làm thư mục làm việc.

## 1.0.0

- Bảng PowerShell nhúng trong Secondary Side Bar (phần trên bên phải VS Code).
- Icon ▶ trên thanh tiêu đề editor và tab **Quick Run** để mở bảng.
- Terminal PowerShell thật qua `node-pty` + `xterm.js`, gõ lệnh trực tiếp, hỗ trợ Unicode/tiếng Việt.
- Tự động dán dòng lệnh sau 5 giây (đổi được bằng `quickRun.pasteDelayMs`).
- Thay `${ws}` bằng đường dẫn workspace trong dòng dán và lệnh khởi động.
- Cấu hình trong Settings: `command`, `workspacePath`, `pasteText`, `pasteDelayMs`, `autoPaste`, `pressEnter`, `startupCommand`.
- Theo theme sáng/tối của VS Code; thông báo lỗi và trạng thái phiên rõ ràng.
