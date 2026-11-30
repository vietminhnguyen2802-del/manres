LỬA HỒNG HOTPOT & BBQ — BẢN CHẠY SẴN CHO WINDOWS (64-bit)
=========================================================

Thư mục này chạy được ngay, không cần cài Node, Visual Studio hay CSDL.
Dữ liệu lưu trong thư mục .data\ (tự tạo ở lần chạy đầu, SQLite).

1. Giải nén vào một thư mục KHÔNG nằm trong OneDrive, ví dụ C:\hotpot-bbq

2. Tạo file cấu hình: chép .env.example thành .env rồi mở bằng Notepad
   - Sinh 2 chuỗi bí mật (PowerShell, chạy 2 lần):
       -join (1..48 | ForEach-Object { [char](((48..57)+(97..122)) | Get-Random) })
     dán vào JWT_SECRET và TABLE_SESSION_SECRET (mỗi chuỗi >= 32 ký tự).
   - APP_URL=http://<IP-máy-này>:3100   (xem IP bằng lệnh ipconfig)
   - QR_KEY_REQUIRED=true
   - Lưu với Encoding UTF-8 (KHÔNG chọn Unicode/UTF-16, nếu không file bị bỏ qua).

3. Chạy: bấm đúp hotpot-server.exe (hoặc trong PowerShell: .\hotpot-server.exe)
   Mở http://127.0.0.1:3100 trên máy này, http://<IP>:3100 trên điện thoại cùng Wi-Fi.
   Nếu cửa sổ báo "Refusing to start in production": secret trong .env chưa đạt (bước 2).

4. Mở firewall cho điện thoại (PowerShell "Run as Administrator"):
     New-NetFirewallRule -DisplayName "Hotpot BBQ 3100" -Direction Inbound -Protocol TCP -LocalPort 3100 -Action Allow -Profile Private

5. Tự chạy khi bật máy (PowerShell "Run as Administrator"):
     $a = New-ScheduledTaskAction -Execute "C:\hotpot-bbq\hotpot-server.exe" -WorkingDirectory "C:\hotpot-bbq"
     Register-ScheduledTask -TaskName "Hotpot BBQ" -Action $a -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal (New-ScheduledTaskPrincipal -UserId SYSTEM -LogonType ServiceAccount -RunLevel Highest) -Settings (New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)) -Force
     Start-ScheduledTask "Hotpot BBQ"
   Dừng: Stop-ScheduledTask "Hotpot BBQ"

6. Công cụ quản trị (DỪNG server trước khi chạy):
     .\hotpot-cli.exe set-password admin@demo.local "MatKhauMoi#2026"
     .\hotpot-cli.exe set-password nva@quan.vn "MatKhau#2026" --create-staff "Nguyen Van A"
     .\hotpot-cli.exe seed        (xoá hết dữ liệu, nạp lại dữ liệu demo)

7. Sao lưu: dừng server, chép cả thư mục .data\ sang nơi khác.

Tài khoản demo (ĐỔI NGAY): admin@demo.local / admin123, staff@demo.local / staff123
Hướng dẫn đầy đủ: docs/DEPLOY.md và docs/USER_GUIDE.md trong gói mã nguồn.
