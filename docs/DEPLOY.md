# Hướng dẫn triển khai (deploy) — Lửa Hồng Hotpot & BBQ (backend C++)

Tài liệu này hướng dẫn đưa ứng dụng lên một máy khác (máy đặt tại quán, máy chủ/VPS, hoặc laptop dùng để demo).

**Kiến trúc trong một dòng:** một file chạy **`hotpot-server`** (C++20, framework Drogon) phục vụ cả API lẫn giao diện web đã build sẵn trong thư mục **`out/`**; dữ liệu nằm trong **SQLite** (mặc định, file `.data/hotpot.db`, không cần cài gì) hoặc **PostgreSQL** (khi đặt `DATABASE_URL`); công cụ dòng lệnh **`hotpot-cli`** dùng để nạp lại dữ liệu demo (`seed`) và đổi mật khẩu (`set-password`). Lúc chạy **không cần Node.js** — Node chỉ cần khi build giao diện.

> **Mức độ kiểm chứng** — đọc kỹ trước khi làm:
> - ✅ **macOS (Apple Silicon), build bằng Homebrew**: build + 83/83 test API trên SQLite, 82/82 test API trên PostgreSQL 16 (1 test riêng cho SQLite được bỏ qua), 16/16 test giao diện (Playwright), 47 unit test C++, chạy sạch với AddressSanitizer.
> - ✅ **Docker Compose** (chạy bằng colima trên Mac): build image (211 MB), smoke test 12/12 với PostgreSQL và 12/12 với SQLite, upload ảnh, `hotpot-cli` trong container.
> - ✅ **Windows (Windows Server 2022)**: bản **portable** (giải nén là chạy) smoke 33/33, tự build bằng VS Build Tools + vcpkg, 46 unit test C++, Task Scheduler tự chạy lại sau khi khởi động máy — xem mục 0B.
> - ⚠️ **Chưa kiểm chứng**: HTTPS qua Caddy/Nginx (mục 5), chạy nền bằng launchd/systemd (mục 4.4), Docker Desktop trên Windows, máy Windows 10/11 thật.
> - Hãy thử trên máy đích trước khi khai trương và đừng bỏ qua bước kiểm tra ở mục 6.

---

## 0. Chọn cách triển khai

| Máy của bạn | Cách khuyến nghị | Trạng thái |
|---|---|---|
| **MacBook (macOS)** | Build bằng Homebrew rồi chạy trực tiếp — **mục 0A** | ✅ đã kiểm chứng |
| **Windows 10/11** | **Bản portable** (giải nén là chạy, không cài gì) — **mục 0B cách 1** | ✅ đã kiểm chứng (Windows Server 2022) |
| **Máy chủ Linux / VPS** | **Docker Compose** (app + PostgreSQL) — **mục 3** | ✅ (kiểm chứng bằng colima) |

| | Chạy trực tiếp (mục 0A/0B/4) | Docker Compose (mục 3) |
|---|---|---|
| Cơ sở dữ liệu | SQLite (mặc định) hoặc PostgreSQL tự cài | PostgreSQL 16 (container riêng) |
| Cổng mặc định | 3100 | 3000 |
| Cần cài | Mac: Xcode CLT + Homebrew; Windows: **không cần** (bản portable) — hoặc Visual Studio Build Tools + vcpkg nếu tự build | Docker (Docker Desktop, hoặc colima trên Mac) |
| Lần build đầu | Mac ~5–10 phút (cài brew) + ~2 phút build; Windows portable: không build; tự build ~15–20 phút | ~3–4 phút; build lại ~1 phút |

**Chỉ chạy MỘT tiến trình `hotpot-server` cho mỗi CSDL.** Thông báo realtime (SSE) nằm trong bộ nhớ tiến trình; với SQLite, server còn giữ **file khoá** `.data/hotpot.db.lock` để không tiến trình nào khác ghi cùng lúc.

---

## 0A. MacBook (macOS) — từng bước ✅

### Bước 1. Chuẩn bị máy
- macOS 13 trở lên (Apple Silicon hoặc Intel), RAM ≥ 8 GB, trống ≥ 3 GB.
- **Không đặt dự án trong Desktop/Documents/iCloud Drive** (iCloud đồng bộ sẽ làm hỏng hoặc khoá file CSDL). Dùng thư mục riêng, ví dụ `~/hotpot-bbq`.
- Mở **Terminal** (Cmd + Space → gõ "Terminal").

### Bước 2. Cài công cụ build
```bash
xcode-select --install                       # trình biên dịch C++ (bấm Install nếu được hỏi)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"   # nếu chưa có Homebrew
brew install cmake drogon libpq node
```
Kiểm tra: `cmake --version`, `node -v` (≥ v20).

### Bước 3. Giải nén gói
```bash
mkdir -p ~/hotpot-bbq-install && cd ~/hotpot-bbq-install
cp ~/Downloads/hotpot-bbq-cpp-YYYYMMDD/hotpot-bbq-YYYYMMDD.tar.gz* .   # đổi theo thư mục chứa gói
shasum -a 256 -c hotpot-bbq-YYYYMMDD.tar.gz.sha256     # phải ra: OK
tar -xzf hotpot-bbq-YYYYMMDD.tar.gz
mv hotpot-bbq ~/hotpot-bbq && cd ~/hotpot-bbq
```

### Bước 4. Build
```bash
bash scripts/build-server.sh
```
Lệnh này lần lượt: `npm ci` → build giao diện ra `out/` → build C++ (CMake, bản Release) → chạy unit test. Cuối cùng in ra `OK: server/build/hotpot-server and server/build/hotpot-cli`.
(Chỉ sửa C++, giao diện không đổi: `SKIP_WEB=1 bash scripts/build-server.sh`.)

### Bước 5. Tạo file cấu hình `.env`
```bash
cp .env.example .env
openssl rand -hex 32          # chạy 2 lần, lấy 2 chuỗi
ipconfig getifaddr en0        # IP Wi-Fi của Mac, ví dụ 192.168.1.50
open -e .env                  # mở bằng TextEdit
```
Sửa trong `.env` (giải thích chi tiết ở mục 2):
```
JWT_SECRET=<chuỗi ngẫu nhiên thứ nhất>
TABLE_SESSION_SECRET=<chuỗi ngẫu nhiên thứ hai>
APP_URL=http://192.168.1.50:3100
QR_KEY_REQUIRED=true
COOKIE_SECURE=false
```
Lưu lại (TextEdit: chọn **Plain Text**, không để đuôi `.txt`).

> Nên đặt **IP cố định** cho Mac trong router, nếu không IP đổi sau khi khởi động lại router và QR in sẵn sẽ hỏng.

### Bước 6. Chạy
```bash
./server/build/hotpot-server        # hoặc: npm start — giữ cửa sổ Terminal này mở
```
Thấy dòng `Lửa Hồng server on http://0.0.0.0:3100 (SQLite …/.data/hotpot.db, static …/out)` là xong. Lần đầu server tự tạo bảng và nạp dữ liệu demo. Mở `http://localhost:3100`.

Nếu báo *"Refusing to start in production …"* thì secret ở bước 5 chưa đạt (trống, ngắn hơn 32 ký tự, hoặc còn giá trị mẫu). Chỉ khi **thử nghiệm trên máy mình**, có thể thêm dòng `APP_ENV=development` vào `.env` để bỏ qua kiểm tra này — **không dùng khi chạy thật**.

### Bước 7. Cho phép điện thoại truy cập
- Lần đầu chạy, macOS có thể hỏi *"Do you want the application hotpot-server to accept incoming network connections?"* → **Allow**.
- Lỡ bấm Deny: **System Settings → Network → Firewall → Options…** → `hotpot-server` → **Allow incoming connections**.
- Thử trên điện thoại (cùng Wi-Fi): `http://192.168.1.50:3100`.

### Bước 8. Không cho Mac ngủ
- Luôn **cắm sạc**; **System Settings → Battery → Options…** → bật *Prevent automatic sleeping on power adapter when the display is off*.
- Hoặc mở thêm một cửa sổ Terminal chạy `caffeinate -dimsu` trong giờ mở cửa.
- ⚠️ Gập màn hình MacBook sẽ làm máy ngủ (trừ chế độ clamshell có màn hình ngoài + sạc).

### Bước 9. Chạy nền và tự khởi động khi đăng nhập ⚠️ chưa kiểm chứng
Tạo file `~/Library/LaunchAgents/vn.luahong.hotpot.plist` (đổi `TEN_BAN` thành tên tài khoản Mac, `whoami` để xem):
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>vn.luahong.hotpot</string>
  <key>WorkingDirectory</key><string>/Users/TEN_BAN/hotpot-bbq</string>
  <key>ProgramArguments</key><array><string>/Users/TEN_BAN/hotpot-bbq/server/build/hotpot-server</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>/Users/TEN_BAN/hotpot-bbq/.data/server.log</string>
  <key>StandardErrorPath</key><string>/Users/TEN_BAN/hotpot-bbq/.data/server.log</string>
</dict></plist>
```
```bash
launchctl load ~/Library/LaunchAgents/vn.luahong.hotpot.plist      # bật
launchctl unload ~/Library/LaunchAgents/vn.luahong.hotpot.plist    # tắt (bắt buộc trước khi chạy hotpot-cli)
tail -f ~/hotpot-bbq/.data/server.log                              # xem log
```
`WorkingDirectory` phải là thư mục dự án vì server đọc `.env` và `out/` ở đó.

Sau đó làm tiếp **mục 6 (kiểm tra)** và **mục 7 (đổi mật khẩu demo, in QR)**.

---

## 0B. Windows 10/11 ✅ (kiểm chứng trên Windows Server 2022)

Có ba cách. **Khuyến nghị cách 1 (bản portable)**: không cài trình biên dịch, không cài Node, giải nén là chạy.

| | Cách 1 — Bản portable | Cách 2 — Tự build | Cách 3 — Docker Desktop |
|---|---|---|---|
| Cần cài | Không gì cả | VS 2022 Build Tools + Git + vcpkg (~15 GB) | WSL2 + Docker Desktop |
| Thời gian | ~2 phút | Lần đầu ~15–20 phút, build lại 15 giây – 1,5 phút | ~5 phút sau khi cài Docker |
| Trạng thái | ✅ đã chạy thật (smoke 33/33, tự chạy lại sau khởi động máy) | ✅ đã build + test thật | ⚠️ chưa thử trên Windows |

> Đã kiểm chứng trên Windows Server 2022 (cùng lõi với Windows 10/11). Bản portable kèm sẵn thư viện Visual C++ (không cần cài *VC++ Redistributable*), nhưng mới thử trên máy đã có Build Tools — nếu máy hoàn toàn mới báo thiếu `MSVCP140.dll`/`VCRUNTIME140.dll`, cài **Microsoft Visual C++ Redistributable 2015–2022 (x64)** từ trang Microsoft.

### Cách 1 — Bản portable (khuyến nghị) ✅

**Bước 1. Chuẩn bị.** Windows 10/11 64-bit. **Không đặt trong thư mục OneDrive** (Desktop/Documents thường bị đồng bộ) — dùng `C:\hotpot-bbq`. Mở **PowerShell** (Start → gõ "PowerShell").

**Bước 2. Giải nén và kiểm tra gói**
```powershell
cd $HOME\Downloads
Get-FileHash .\hotpot-bbq-windows-portable-YYYYMMDD.zip -Algorithm SHA256   # so với chuỗi trong file .sha256
Get-Content .\hotpot-bbq-windows-portable-YYYYMMDD.zip.sha256
Expand-Archive .\hotpot-bbq-windows-portable-YYYYMMDD.zip -DestinationPath C:\hotpot-bbq
cd C:\hotpot-bbq
dir      # phải thấy hotpot-server.exe, hotpot-cli.exe, các file .dll, thư mục out, .env.example, README-WINDOWS.txt
```

**Bước 3. Tạo file cấu hình `.env`**
```powershell
Copy-Item .env.example .env
-join (1..48 | ForEach-Object { [char](((48..57)+(97..122)) | Get-Random) })   # chạy 2 lần, lấy 2 chuỗi bí mật
ipconfig                                                                       # xem "IPv4 Address", ví dụ 192.168.1.60
notepad .env
```
Sửa trong `.env`:
```
JWT_SECRET=<chuỗi thứ nhất>
TABLE_SESSION_SECRET=<chuỗi thứ hai>
APP_URL=http://192.168.1.60:3100
QR_KEY_REQUIRED=true
COOKIE_SECURE=false
```
Lưu bằng Notepad với **Encoding UTF-8**, giữ đúng tên `.env` (không thành `.env.txt` — kiểm tra bằng `dir`).

> ❗ **Bẫy encoding:** file `.env` lưu dạng **UTF-16** bị **bỏ qua hoàn toàn mà không báo lỗi**. UTF-16 sinh ra khi dùng `>`/`Out-File` trong PowerShell 5.1 hoặc chọn *Unicode* trong Notepad. Dấu hiệu: server báo *"Refusing to start in production: JWT_SECRET is not set"* dù bạn đã điền.

**Bước 4. Chạy**
```powershell
.\hotpot-server.exe          # giữ cửa sổ mở; mở http://127.0.0.1:3100
```
Lần đầu server tự tạo CSDL `C:\hotpot-bbq\.data\hotpot.db` và nạp dữ liệu demo.

**Bước 5. Mở firewall** (PowerShell **Run as Administrator**; mạng Wi-Fi của quán phải là **Private**: Settings → Network & Internet → Wi-Fi → tên mạng → *Network profile type* → Private):
```powershell
New-NetFirewallRule -DisplayName "Hotpot BBQ 3100" -Direction Inbound -Protocol TCP -LocalPort 3100 -Action Allow -Profile Private
```
Thử trên điện thoại cùng Wi-Fi: `http://192.168.1.60:3100`.

**Bước 6. Không cho máy ngủ:** Settings → System → Power → *When plugged in, put my device to sleep after* → **Never**; hoặc (Administrator) `powercfg /change standby-timeout-ac 0`. Laptop: Control Panel → Power Options → *Choose what closing the lid does* → **Do nothing** khi cắm sạc.

**Bước 7. Tự chạy khi bật máy (Task Scheduler)** ✅ — PowerShell **Run as Administrator** (đóng cửa sổ server ở bước 4 trước):
```powershell
$a = New-ScheduledTaskAction -Execute "C:\hotpot-bbq\hotpot-server.exe" -WorkingDirectory "C:\hotpot-bbq"
Register-ScheduledTask -TaskName "Hotpot BBQ" -Action $a -Trigger (New-ScheduledTaskTrigger -AtStartup) -Principal (New-ScheduledTaskPrincipal -UserId SYSTEM -LogonType ServiceAccount -RunLevel Highest) -Settings (New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)) -Force
Start-ScheduledTask "Hotpot BBQ"
```
- Đã kiểm chứng: server chạy dưới tài khoản SYSTEM, không cần ai đăng nhập, **tự lên lại vài giây sau khi máy khởi động**.
- Dừng: `Stop-ScheduledTask "Hotpot BBQ"` (bắt buộc trước khi chạy `hotpot-cli`). Gỡ: `Unregister-ScheduledTask "Hotpot BBQ" -Confirm:$false`.
- Cách này không ghi file log; khi cần xem lỗi, dừng task rồi chạy tay `.\hotpot-server.exe` trong PowerShell.

**Bước 8. Công cụ dòng lệnh** (dừng server trước — SQLite chỉ cho một tiến trình ghi):
```powershell
C:\hotpot-bbq\hotpot-cli.exe set-password admin@demo.local "MatKhauMoi#2026"
C:\hotpot-bbq\hotpot-cli.exe seed          # đưa về dữ liệu demo (xoá toàn bộ đơn)
```
`hotpot-cli` tự tìm `.env` và `.data` theo thư mục chứa file `.exe`, nên chạy từ thư mục nào cũng được.

Sau đó làm tiếp **mục 6** (kiểm tra) và **mục 7** (đổi mật khẩu demo, in QR/thẻ).

### Cách 2 — Tự build bằng Visual Studio Build Tools + vcpkg ✅

Dùng khi muốn sửa mã C++ hoặc tự tạo bản portable. Cần trống **≥ 15 GB**.

1. Cài **Visual Studio 2022 Build Tools** (workload C++) — giao diện cài đặt chọn *Desktop development with C++*, hoặc chạy lệnh (~4 phút):
   ```powershell
   .\vs_buildtools.exe --quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended
   ```
2. Cài **Git for Windows** (git-scm.com).
3. Cài **vcpkg**:
   ```powershell
   git clone https://github.com/microsoft/vcpkg C:\vcpkg
   C:\vcpkg\bootstrap-vcpkg.bat -disableMetrics
   ```
4. Giải nén gói mã nguồn `hotpot-bbq-YYYYMMDD.tar.gz` (đã có sẵn giao diện build `out\`, nên không cần Node):
   ```powershell
   tar -xzf $HOME\Downloads\hotpot-bbq-YYYYMMDD.tar.gz -C C:\      # tạo ra C:\hotpot-bbq
   cd C:\hotpot-bbq
   powershell -ExecutionPolicy Bypass -File .\scripts\build-server.ps1 -SkipWeb            # thêm -Portable để đóng zip portable
   ```
   PowerShell thường là đủ (không cần *Developer PowerShell*); script tự tìm CMake của Visual Studio và dừng ngay nếu có bước lỗi.
   - Lần đầu vcpkg biên dịch Drogon, OpenSSL, libpq, SQLite… (~11 phút); lần sau dùng cache: build lại 15 giây – 1,5 phút.
   - Kết quả: `server\build\Release\hotpot-server.exe`, `hotpot-cli.exe` và các `.dll` cạnh đó; với `-Portable` có thêm file zip trong thư mục `dist\`.
5. Tạo `.env` và chạy như **cách 1, bước 3–8** (đường dẫn exe là `C:\hotpot-bbq\server\build\Release\hotpot-server.exe`, `-WorkingDirectory "C:\hotpot-bbq"`).

Lỗi *"running scripts is disabled on this system"*: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (chọn **Y**), hoặc dùng `powershell -ExecutionPolicy Bypass -File …` như trên.

### Cách 3 — Docker Desktop ⚠️ chưa thử trên Windows
1. PowerShell (Run as Administrator): `wsl --install`, khởi động lại máy.
2. Cài **Docker Desktop** (bật *Use WSL 2 based engine*), chờ trạng thái *Engine running*.
3. Giải nén gói mã nguồn vào `C:\hotpot-bbq`, tạo `.env` như cách 1 bước 3 nhưng `APP_URL=http://<IP>:3000`.
4. Trong `C:\hotpot-bbq`: `docker compose up -d --build`, rồi làm tiếp như **mục 3**. Mở firewall cổng **3000** thay vì 3100.

---

## 1. Chuẩn bị gói cài đặt

Bộ phát hành gồm hai gói, mỗi gói kèm file `.sha256` để kiểm tra không bị hỏng khi chép:

| Gói | Dùng cho | Nội dung |
|---|---|---|
| `hotpot-bbq-YYYYMMDD.tar.gz` | Mã nguồn — Mac, Linux, Docker, tự build trên Windows | `server/` (mã C++ + CMake), `src/` (mã giao diện), **`out/` (giao diện đã build sẵn)**, `db/` (schema PostgreSQL và SQLite), `docs/`, `tests/`, `scripts/`, `Dockerfile`, `docker-compose.yml`, `.env.example` |
| `hotpot-bbq-windows-portable-YYYYMMDD.zip` | Windows — chạy ngay, không build | `hotpot-server.exe`, `hotpot-cli.exe`, các `.dll` cần thiết (gồm thư viện Visual C++), `out\`, `.env.example`, `README-WINDOWS.txt` |

Không gói nào chứa `.env` (vì có bí mật) hay dữ liệu (`.data/`) — server tự tạo CSDL lần đầu chạy. Gói mã nguồn không chứa file đã biên dịch (`server/build/`); script build tạo lại `out/` trên Mac (Windows dùng `-SkipWeb` để giữ `out/` có sẵn).

---

## 2. Các biến cấu hình (file `.env`)

Server đọc `.env` **trong thư mục bạn đứng khi chạy** `hotpot-server`/`hotpot-cli` (thường là thư mục dự án). Biến đã đặt sẵn trong môi trường hệ thống được ưu tiên hơn `.env`.

| Biến | Ý nghĩa | Cần làm gì |
|---|---|---|
| `HOST` | Địa chỉ lắng nghe. | Giữ `0.0.0.0` (cho máy khác trong mạng truy cập). |
| `PORT` | Cổng. | Mặc định `3100`. Docker luôn dùng `3000` bên trong container (xem lưu ý dưới bảng). |
| `DATABASE_URL` | PostgreSQL, ví dụ `postgresql://user:pass@localhost:5432/hotpot`. **Để trống = dùng SQLite.** | Docker Compose tự đặt; chạy trực tiếp thì để trống hoặc điền. |
| `DB_PATH` | File SQLite. | Mặc định `.data/hotpot.db` (Docker: `/data/hotpot.db`). |
| `UPLOAD_DIR` | Thư mục ảnh admin upload. | Mặc định `.data/uploads` (Docker: `/data/uploads`). |
| `STATIC_DIR` | Thư mục giao diện đã build. | Mặc định `out`. |
| `JWT_SECRET` | Khoá ký phiên đăng nhập. | **BẮT BUỘC đổi**, ≥ 32 ký tự ngẫu nhiên. |
| `TABLE_SESSION_SECRET` | Khoá ký phiên bàn (quét QR). | **BẮT BUỘC đổi**, ≥ 32 ký tự, khác `JWT_SECRET`. |
| `APP_ENV` | `development` = tắt kiểm tra secret, chỉ dùng khi thử trên máy mình. | **Để trống khi chạy thật.** |
| `QR_KEY_REQUIRED` | `true` = chỉ vào được bàn bằng QR có mã bí mật `&k=...`, hoặc nhập tay số bàn kèm **mã bàn 6 số** in trên thẻ. `false` = nhập số bàn là đủ. | **Khuyến nghị `true`** khi chạy thật. |
| `COOKIE_SECURE` | `true` khi chạy qua HTTPS. | Để `false` khi chạy `http://`; đặt `true` sau khi có HTTPS (mục 5). Để `true` mà vào bằng `http://<IP>` thì đăng nhập không giữ được (riêng `http://localhost` vẫn chạy — đừng dựa vào đó để kết luận cấu hình đúng). |
| `APP_URL` | Địa chỉ công khai in vào mã QR, ví dụ `http://192.168.1.50:3100` hoặc `https://order.quan-cua-ban.vn`. | **Chạy thật: điền** tên miền hoặc IP cố định (không có `/` cuối). Để trống thì server tự chọn theo thứ tự: (1) địa chỉ bạn đang dùng để mở trang admin, nếu đó là IP/tên miền; (2) nếu mở admin bằng `localhost`, **tự dò IP mạng (LAN) hiện tại của máy** — tiện khi demo ở nhiều nơi; (3) không dò được (hoặc chạy trong Docker) thì giữ `localhost` và trang admin hiện **cảnh báo vàng**. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Bật Claude thật cho Mia **và** cho khung chat của **AI Business Analyst** (trang admin). | Tuỳ chọn. Trống = cả hai chạy **chế độ demo** (bộ hiểu câu + thuật toán/mẫu trả lời cài sẵn; số liệu vẫn do server tính). Key chỉ nằm ở server, không gửi xuống trình duyệt. Phần Claude **chưa thử với API thật**. |
| `SERVICE_CHARGE_PCT`, `VAT_PCT` | Phí phục vụ, VAT (%). | Mặc định `5`, `8`. |
| `APP_TZ` | Múi giờ báo cáo. | Mặc định `Asia/Ho_Chi_Minh`. |

**Biến của bản cũ (Node.js) không còn dùng:** `PGLITE_DIR`, `HOSTNAME`, `NODE_ENV=production` (server C++ mặc định đã là chế độ chạy thật).

Tạo chuỗi bí mật (chạy 2 lần): `openssl rand -hex 32` (Mac/Linux) hoặc lệnh `node -e …` ở mục 0B bước 5 (Windows).

> 🔒 Server **từ chối khởi động** nếu `JWT_SECRET` hoặc `TABLE_SESSION_SECRET` trống, ngắn hơn 32 ký tự, hoặc còn chứa `change-me`/`dev-only`, với thông báo *"Refusing to start in production …"* — trừ khi đặt `APP_ENV=development`.

> ⚠️ **Bẫy `PORT` với Docker:** nếu `.env` có `PORT=3100` mà chạy `docker run --env-file .env …`, server trong container sẽ nghe 3100 và trang không mở được. Luôn thêm `-e PORT=3000` khi dùng `docker run`. `docker compose` đã tự ép `PORT=3000`.

Đổi bất kỳ biến nào xong cần **khởi động lại** server.

---

## 3. Docker Compose (app + PostgreSQL) ✅ (kiểm chứng bằng colima)

### 3.1 Cài Docker
- Linux: https://docs.docker.com/engine/install/ (kèm plugin Docker Compose v2).
- Windows: Docker Desktop (mục 0B cách 1). Mac: Docker Desktop hoặc `brew install colima docker docker-compose && colima start --cpu 4 --memory 6`.
- Kiểm tra: `docker --version`, `docker compose version`.

### 3.2 Cấu hình và chạy
```bash
cd hotpot-bbq
cp .env.example .env       # sửa JWT_SECRET, TABLE_SESSION_SECRET, APP_URL=http://<IP>:3000, QR_KEY_REQUIRED=true
docker compose up -d --build
docker compose logs -f app
```
Image được build qua 4 tầng: giao diện (Node) → thư viện Drogon → server C++ + unit test → image chạy gọn (~211 MB, không chạy bằng root). Lần đầu ~3–4 phút, các lần sau ~1 phút.

Compose gồm:
- `db`: PostgreSQL 16, dữ liệu trong volume `pgdata`, **không mở cổng ra ngoài**.
- `app`: `hotpot-server`, cổng **3000**, ảnh upload trong volume `uploads`.

Lần đầu app tự tạo bảng và nạp dữ liệu demo.

Lệnh dòng lệnh trong container (PostgreSQL nên **không cần dừng app**):
```bash
docker compose exec app hotpot-cli set-password admin@demo.local 'MatKhauMoi#2026'
docker compose exec app hotpot-cli seed          # nạp lại dữ liệu demo (xoá dữ liệu cũ)
```

### 3.3 Cổng
Truy cập `http://<IP-máy-chủ>:3000`. Cổng 3000 bận (*port is already allocated*) → sửa phần `app` trong `docker-compose.yml`:
```yaml
    ports:
      - "3310:3000"     # cổng-ngoài:cổng-trong — chỉ sửa số bên trái
```
rồi đặt `APP_URL=http://<IP>:3310` và `docker compose up -d`.

### 3.4 Docker không có PostgreSQL (SQLite trong volume)
```bash
docker build -t hotpot-bbq-app .
docker run -d --name hotpot -p 3000:3000 --env-file .env -e PORT=3000 -v hotpot-data:/data hotpot-bbq-app
```
Với SQLite, `hotpot-cli` chỉ chạy khi app đã dừng: `docker stop hotpot` → `docker run --rm --env-file .env -v hotpot-data:/data hotpot-bbq-app hotpot-cli set-password <email> '<mk>'` → `docker start hotpot`.

---

## 4. Chạy trực tiếp (không Docker) ✅ trên macOS

### 4.1 Công cụ
- macOS: `brew install cmake drogon libpq node` (mục 0A).
- Linux (Debian/Ubuntu): cần CMake, trình biên dịch C++20, Drogon 1.9 (build từ mã nguồn — xem tầng `deps` trong `Dockerfile` để biết gói và tham số), `libpq-dev`, `libsqlite3-dev`, Node 22. ⚠️ Chưa kiểm chứng ngoài Docker.
- Windows: mục 0B cách 2.

### 4.2 Build và chạy
```bash
bash scripts/build-server.sh        # Windows: .\scripts\build-server.ps1
cp .env.example .env                # sửa như mục 2
./server/build/hotpot-server        # hoặc npm start
```
Kết quả build: `server/build/hotpot-server`, `server/build/hotpot-cli` (Windows: `server\build\Release\*.exe`). Giao diện nằm trong `out/`. Server tự tạo `.data/` (CSDL SQLite + ảnh upload).

### 4.3 Dùng PostgreSQL thay SQLite (tuỳ chọn) ✅ (PostgreSQL 16)
```bash
createdb hotpot
# trong .env:
DATABASE_URL=postgresql://<user>@localhost:5432/hotpot
```
Khi khởi động, server tự tạo bảng (`CREATE TABLE IF NOT EXISTS`) và nạp dữ liệu demo nếu CSDL trống. Với PostgreSQL không có file khoá — `hotpot-cli` chạy được khi app đang chạy.

### 4.4 Chạy nền, tự khởi động lại khi máy reboot ⚠️ chưa kiểm chứng
- macOS: launchd (mục 0A bước 9). Windows: Task Scheduler (mục 0B bước 8).
- Linux — systemd, tạo `/etc/systemd/system/hotpot.service`:
```ini
[Unit]
Description=Lua Hong Hotpot & BBQ (C++)
After=network.target

[Service]
Type=simple
User=hotpot
WorkingDirectory=/opt/hotpot-bbq
ExecStart=/opt/hotpot-bbq/server/build/hotpot-server
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```
```bash
sudo useradd -r -m hotpot && sudo chown -R hotpot /opt/hotpot-bbq
sudo systemctl daemon-reload && sudo systemctl enable --now hotpot
journalctl -u hotpot -f
```
`WorkingDirectory` phải là thư mục chứa `.env` và `out/`.

---

## 5. HTTPS và tên miền (khuyến nghị khi chạy thật) ⚠️ chưa kiểm chứng

Khách quét QR bằng điện thoại nên dùng HTTPS với tên miền thật; HTTPS còn cho phép **quét QR bằng camera ngay trong trang**. Chạy một reverse proxy phía trước. Ứng dụng có kênh realtime **SSE** (`/api/events`) nên **phải tắt buffering** trên proxy.

Sau khi có HTTPS:
1. Trong `.env`: `APP_URL=https://order.quan-cua-ban.vn` và `COOKIE_SECURE=true`.
2. Khởi động lại server (Docker: `docker compose up -d`), rồi **in lại QR** (mục 7.3).

### Caddy (tự lấy chứng chỉ HTTPS)
`/etc/caddy/Caddyfile`:
```
order.quan-cua-ban.vn {
    reverse_proxy localhost:3000 {
        flush_interval -1
    }
}
```
(Đổi `3000` thành `3100` nếu chạy trực tiếp.) `sudo systemctl reload caddy`. Cần trỏ DNS về IP máy chủ và mở cổng 80/443.

### Nginx
```nginx
server {
    listen 80;
    server_name order.quan-cua-ban.vn;
    # cấp chứng chỉ: sudo certbot --nginx -d order.quan-cua-ban.vn

    location / {
        proxy_pass http://127.0.0.1:3000;     # 3100 nếu chạy trực tiếp
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header Connection "";
        proxy_buffering off;                  # BẮT BUỘC cho SSE
        proxy_cache off;
        proxy_read_timeout 3600s;
    }
}
```
Thiếu `proxy_buffering off` thì nhân viên nhận thông báo chậm (giao diện vẫn tự tải lại mỗi 15 giây làm dự phòng).

---

## 6. Kiểm tra sau khi triển khai

1. `curl -s -o /dev/null -w '%{http_code}\n' http://<địa-chỉ>/api/menu` → phải ra `200`.
2. Mở `http://<địa-chỉ>/menu?table=T05` trên điện thoại → thấy thực đơn và nhãn "Bàn T05".
3. Đặt thử 1 món → vào `/orders` thấy đơn.
4. Trên máy tính, đăng nhập `/login` bằng tài khoản staff → `/staff` thấy đơn vừa đặt.
5. Trên điện thoại ở `/orders` bấm **YÊU CẦU THAY VỈ NƯỚNG** → màn hình staff hiện thẻ đỏ ngay (không cần tải lại).
6. Đăng nhập admin → **Bàn & QR** → **QR** của một bàn → URL dưới mã QR phải bắt đầu bằng `APP_URL`.
7. Nếu `QR_KEY_REQUIRED=true`: mở `/menu?table=T05` (không có `&k=`) mà vẫn đặt được là cấu hình chưa đúng — kiểm tra `.env` và đã khởi động lại chưa.
8. Mở `/credits` → có bảng nguồn ảnh (bắt buộc giữ khi còn dùng ảnh CC BY).

Kiểm tra xong, **reset dữ liệu** (mục 8.3) trước khi khai trương.

---

## 7. Đổi mật khẩu demo, tạo tài khoản nhân viên, in QR và thẻ

Tài khoản demo: `admin@demo.local / admin123`, `staff@demo.local / staff123`, `customer@demo.local / customer123`. **Phải đổi cả ba trước khi dùng thật.** (Trang `/login` có **Tạo tài khoản** nhưng chỉ tạo tài khoản **khách**.)

### 7.1 Cách chính — trong trang quản trị ✅
Đăng nhập admin → `/admin` → mục **Tài khoản** (`/admin#Accounts`):
- **Đổi mật khẩu của tôi**: *Mật khẩu hiện tại* + *Mật khẩu mới (≥ 8 ký tự)* → **Lưu**.
- **Tạo tài khoản nhân viên**: tên, email, mật khẩu (≥ 8 ký tự) → **Tạo** (chỉ vai trò staff).
- **Khoá / Mở khoá** nhân viên (bị đăng xuất ngay); **Đặt lại mật khẩu** cho nhân viên (đăng xuất mọi phiên cũ). Admin không bị khoá được.
- Nhân viên tự đổi mật khẩu bằng nút **Đổi mật khẩu** (biểu tượng chìa khoá) trên `/staff`.

Tài khoản khách demo `customer@demo.local` không có giao diện đổi mật khẩu → dùng cách 7.2.

### 7.2 Cách dự phòng — `hotpot-cli set-password` ✅
Dùng khi quên mật khẩu admin, đổi mật khẩu khách demo, hoặc tạo staff không qua giao diện. Công cụ đọc `.env` trong thư mục hiện tại nên dùng đúng CSDL của server.

**Chạy trực tiếp** (trong thư mục dự án):
```bash
./server/build/hotpot-cli set-password admin@demo.local 'MatKhauMoi#2026'
./server/build/hotpot-cli set-password customer@demo.local 'MatKhauMoi#2026'
./server/build/hotpot-cli set-password nva@quan.vn 'MatKhau#2026' --create-staff "Nguyen Van A"
```
- Windows: `.\server\build\Release\hotpot-cli.exe set-password …`. Mac/Linux cũng có thể gõ `npm run set-password -- <email> '<mk>'`.
- **SQLite: dừng server trước** — nếu server đang chạy, lệnh từ chối với *"database … is in use by process …; stop the app first"*. PostgreSQL: không cần dừng.
- Kết quả đúng: *"Password updated for admin@demo.local (admin) in …"* hoặc *"Created staff account …"*.
- Mật khẩu ≥ 8 ký tự; đặt trong dấu nháy đơn `'...'` nếu có `#`, `$`, `!`.

**Docker Compose:** `docker compose exec app hotpot-cli set-password <email> '<mk>' [--create-staff "Tên"]`.

Xoá hẳn tài khoản khách demo (PostgreSQL/Docker):
```bash
docker compose exec -T db psql -U hotpot -d hotpot -c "DELETE FROM users WHERE email='customer@demo.local';"
```

### 7.3 In QR, thẻ đặt bàn, thẻ menu
Mã QR chứa địa chỉ đầy đủ — **QR đã in vẫn trỏ địa chỉ cũ**. Sau khi đặt/đổi `APP_URL` và khởi động lại:
1. Admin → **Bàn & QR** → **In QR tất cả bàn** (`/admin/qr`). Có 3 kiểu: **tờ QR đơn giản**, **thẻ đặt bàn gấp đôi** (`/admin/table-cards`), **thẻ menu poster** (`/admin/menu-cards`, chỉnh được và **Lưu cấu hình** vào CSDL).
2. Mỗi trang in (và popup **QR** của từng bàn) ghi rõ **"Địa chỉ trong QR: … (nguồn: …)"** — nguồn là `APP_URL`, *địa chỉ đang mở trang*, hoặc *tự dò IP mạng của máy*. Thấy **cảnh báo vàng** (QR đang là `localhost`, điện thoại khách không mở được) → đặt `APP_URL` (mục 2) hoặc mở trang admin bằng IP mạng của máy, rồi tải lại trang.
   - Khi nguồn là *tự dò IP*: IP đó thuộc mạng Wi-Fi hiện tại. **QR đã in là cố định** — đổi mạng/IP thì phải in lại. Chạy thật nên đặt `APP_URL` bằng tên miền, hoặc cố định IP cho máy trong router (DHCP reservation).
3. In khổ A4, tỉ lệ **100%**, bật **Hình nền / Background graphics**.

Mã bí mật `k` và **mã bàn 6 số** của từng bàn nằm trong CSDL; QR/thẻ cũ chỉ sai khi địa chỉ đổi, khi bấm **Đổi mã**, hoặc **khi CSDL bị reset** (mục 8.3). Nhập sai mã bàn 5 lần/phiên hoặc 30 lần/IP trong 10 phút → tạm khoá 10 phút.

---

## 8. Backup, restore, reset, cập nhật

Cần sao lưu: (1) cơ sở dữ liệu, (2) ảnh admin upload. Ảnh món có sẵn trong gói không cần backup.

### 8.1 SQLite (chạy trực tiếp) ✅
**Dừng server**, rồi nén cả thư mục `.data` (gồm `hotpot.db` và `uploads/`):
```bash
tar czf backup-$(date +%Y%m%d).tgz .data          # Windows PowerShell: tar czf backup-20261108.tgz .data
```
Restore: dừng server, giải nén lại vào thư mục dự án (`tar xzf backup-....tgz`), chạy lại.
Backup khi server **đang chạy** (không dừng được): `sqlite3 .data/hotpot.db ".backup .data/backup.db"` rồi nén `backup.db` + `uploads/`.

### 8.2 PostgreSQL / Docker ✅
```bash
docker compose exec -T db pg_dump -U hotpot hotpot > backup-$(date +%Y%m%d).sql
docker run --rm -v hotpot-bbq_uploads:/data -v "$PWD":/backup alpine tar czf /backup/uploads-$(date +%Y%m%d).tgz -C /data .
```
Tên volume có tiền tố theo tên thư mục — xem bằng `docker volume ls`. Restore vào hệ thống **mới/trống**:
```bash
docker compose up -d --wait db
docker compose exec -T db psql -U hotpot -d hotpot < backup-YYYYMMDD.sql
docker run --rm -v hotpot-bbq_uploads:/data -v "$PWD":/backup alpine tar xzf /backup/uploads-YYYYMMDD.tgz -C /data
docker compose up -d
```
PostgreSQL cài riêng (không Docker): `pg_dump "$DATABASE_URL" > backup.sql`, restore bằng `psql "$DATABASE_URL" < backup.sql`, và nén `.data/uploads` riêng.

### 8.3 Reset về dữ liệu demo (xoá TOÀN BỘ đơn, món tự thêm, tài khoản đã đổi…)
- **Chạy trực tiếp, SQLite**: dừng server → `./server/build/hotpot-cli seed` (hoặc `npm run seed`) → chạy lại server. Ảnh upload được giữ.
- **PostgreSQL** (trực tiếp hoặc Docker): `hotpot-cli seed` / `docker compose exec app hotpot-cli seed` (không cần dừng), rồi khởi động lại app.
- **Docker, xoá sạch tất cả**: `docker compose down -v && docker compose up -d --build` (xoá cả CSDL **và ảnh upload**).

Sau khi reset, mật khẩu demo quay về `admin123`/`staff123`/`customer123`, **mã `k` và mã bàn đổi** → đổi lại mật khẩu (mục 7) và in lại QR/thẻ (mục 7.3).

### 8.4 Cập nhật phiên bản mới
1. **Backup** (8.1/8.2).
2. Giải nén gói mới sang thư mục khác; chép `.env` cũ và thư mục `.data` (nếu dùng SQLite) sang.
3. Chạy trực tiếp: dừng server → `bash scripts/build-server.sh` (Windows: `.\scripts\build-server.ps1`) → chạy lại. Docker: `docker compose up -d --build`.

> **Nâng cấp lên bản có AI Business Analyst:** không cần làm gì với CSDL. Mỗi lần khởi động, server tự tạo các bảng mới (`selection_timings`, `kpi_test_runs`, `ba_proposals`) và tự thêm các cột mới (`products.cost_price`, `products.cost_is_demo`, `orders.is_demo`, `order_items.unit_cost`) nếu CSDL cũ chưa có — chạy được cả với SQLite và PostgreSQL, chạy lại nhiều lần không sao (idempotent). Đơn mẫu có sẵn từ lúc cài được đánh dấu là demo. **Vẫn nên backup CSDL (bước 1) trước khi nâng cấp** bản đang chạy thật.
>
> ⚠️ Ngoài các cột trên, server chỉ tạo bảng bằng `CREATE TABLE IF NOT EXISTS` — **không tự thêm/đổi cột khác** của bảng đã có. Bản mới đổi cấu trúc bảng theo cách khác thì cần so sánh `db/schema.sqlite.sql` / `db/schema.pg.sql` và sửa thủ công. Chưa có công cụ migration tổng quát.

---

## 9. Firewall và cổng

- Có reverse proxy: chỉ mở **80 và 443**, **không** mở 3000/3100.
- Mạng nội bộ không proxy: mở **3100** (chạy trực tiếp) hoặc **3000** (Docker).
- Ubuntu với `ufw`: `sudo ufw allow 22/tcp && sudo ufw allow 80,443/tcp && sudo ufw enable`.
- Cổng 5432 của PostgreSQL trong compose **không publish** ra ngoài — giữ nguyên.
- Điện thoại khách phải tới được địa chỉ trong QR. Dùng IP nội bộ (192.168.x.x) thì khách chỉ quét được khi dùng Wi-Fi của quán.

---

## 10. Xử lý sự cố thường gặp

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| Server không chạy, báo *"Refusing to start in production …"* | `JWT_SECRET`/`TABLE_SESSION_SECRET` trống, < 32 ký tự hoặc còn giá trị mẫu; hoặc `.env` không được đọc (chạy từ thư mục khác, hoặc Windows lưu UTF-16) | Đứng trong thư mục dự án khi chạy; sinh secret mới (mục 2); lưu `.env` dạng UTF-8 |
| Mac báo `dyld: Library not loaded …` (thiếu thư viện Drogon/jsoncpp/libpq) | Máy chạy chưa cài thư viện Homebrew, hoặc đã gỡ/nâng cấp `drogon` | `brew install drogon libpq` rồi build lại (`bash scripts/build-server.sh`) |
| Windows báo thiếu `*.dll` khi chạy `hotpot-server.exe` | Chạy file `.exe` bị chép ra chỗ khác, xa các file `.dll` | Chạy tại `server\build\Release\` (các `.dll` nằm cạnh `.exe`), hoặc chép cả thư mục |
| Báo cổng đã bị dùng / không mở được cổng | Chương trình khác (hoặc một `hotpot-server` khác) đang dùng 3100/3000 | Tắt tiến trình kia, hoặc đặt `PORT=8080` trong `.env`; Docker: sửa `ports` (mục 3.3) |
| `hotpot-cli` báo *"database … is in use by process …; stop the app first"* | Server đang chạy và giữ CSDL SQLite (khoá chống hỏng dữ liệu) | Dừng server (Ctrl+C, `launchctl unload`, `schtasks /End`, `docker stop`) rồi chạy lại lệnh |
| Docker: trang không mở được dù container chạy | `docker run --env-file .env` với `PORT=3100` trong `.env` | Thêm `-e PORT=3000` (mục 2), hoặc dùng `docker compose` |
| Quét QR ra trang không mở được / QR chứa `localhost` | `APP_URL` sai; hoặc để trống mà máy không dò được IP mạng (chạy trong Docker, mất Wi-Fi); hoặc IP máy đã đổi sau khi in; hoặc điện thoại không cùng mạng | Xem dòng *"Địa chỉ trong QR"* ở trang in. Đặt `APP_URL` đúng (tên miền/IP cố định), khởi động lại, **in lại** QR (7.3). Trong Docker luôn phải đặt `APP_URL`. |
| QR báo *"invalid_qr_key"* / không vào được bàn | `QR_KEY_REQUIRED=true` nhưng QR cũ (sau reset CSDL hoặc đổi mã) | In lại QR/thẻ từ admin |
| Khách báo *"Mã bàn không đúng"* / *"Thử sai quá nhiều lần"* (lỗi 429) | Nhập sai mã bàn 6 số, hoặc thẻ in cũ | Kiểm tra mã ở **Bàn & QR**, in lại thẻ; khoá tự hết sau 10 phút, hoặc khách quét QR |
| Nút **Quét QR trên bàn** trong giỏ hàng bị tắt | Camera trong trình duyệt chỉ chạy trên HTTPS (hoặc `localhost`) | Bình thường khi chạy `http://<IP>` — khách nhập số bàn. Muốn quét trong trang: cài HTTPS (mục 5) |
| Đăng nhập xong vẫn về `/login` | `COOKIE_SECURE=true` nhưng đang vào bằng `http://<IP>` | Dùng HTTPS, hoặc đặt `COOKIE_SECURE=false` khi chỉ chạy HTTP |
| Đăng nhập báo *"Tài khoản đã bị khoá"* | Admin đã khoá nhân viên này | Admin → **Tài khoản** → **Mở khoá** |
| Khách mất bàn sau một thời gian | Phiên bàn hết hạn sau 12 giờ | Quét lại QR hoặc chọn bàn lại trong giỏ hàng (giỏ không mất) |
| Nhân viên không nhận thông báo ngay | Proxy bật buffering, hoặc chạy nhiều tiến trình server | `proxy_buffering off`; chỉ chạy 1 tiến trình (mục 0, 5) |
| Staff không nghe chuông | Trình duyệt chặn âm thanh khi chưa tương tác | Bấm vào trang 1 lần → **Thông báo** → bật **Âm thanh** → **Thử âm báo** |
| Trang lỗi 500 hoặc trắng, log có lỗi CSDL SQLite | File CSDL hỏng (tắt máy đột ngột lúc đang ghi, hoặc ổ đầy) | Khôi phục backup (mục 8.1). Backup định kỳ |
| App Docker lỗi kết nối DB | `db` chưa sẵn sàng hoặc volume cũ khác mật khẩu | `docker compose logs db`; volume cũ hỏng: `docker compose down -v` (mất dữ liệu) |
| Mia ghi *"Trợ lý demo · không dùng AI trực tuyến"* | Chưa đặt `ANTHROPIC_API_KEY` | Bình thường — chế độ demo đầy đủ chức năng |
| Lỗi 401 sau khi đổi secret | Phiên cũ mất hiệu lực | Đăng nhập lại / khách quét lại QR |

---

## 11. Các giới hạn cần biết khi chạy thật

- Chỉ chạy **một tiến trình** server cho mỗi CSDL (realtime SSE và bộ đếm giới hạn nhập mã bàn nằm trong bộ nhớ tiến trình; bộ đếm mất khi khởi động lại).
- Chưa có thanh toán trực tuyến, chưa có CAPTCHA; đăng nhập chưa giới hạn số lần thử.
- Giờ mở cửa và địa chỉ hiển thị trên web nằm ở `src/lib/site.ts`, còn câu trả lời của Mia lấy từ `server/src/routes_chat.cpp` — đổi thông tin quán thì **sửa cả hai chỗ** rồi build lại.
- Mia chạy chế độ demo; kết nối Claude đã viết nhưng chưa thử với API thật.
- Quét QR bằng camera trong trang mới được test tự động ở mức hiển thị nút; chưa thử với camera điện thoại thật.
- Chưa có công cụ migration tổng quát khi cấu trúc bảng thay đổi; riêng các cột/bảng của AI Business Analyst được server tự thêm khi khởi động (mục 8.4).
- AI Business Analyst (admin): chat dùng Claude chỉ khi có `ANTHROPIC_API_KEY`, nếu không thì chạy chế độ demo; chưa có dữ liệu tồn kho; giá vốn demo chỉ là tỉ lệ ước theo nhóm; ước tính tác động giả định sản lượng không đổi. Xem `docs/USER_GUIDE.md` mục 3.7.
- Dữ liệu thực đơn, giá, bàn, khuyến mãi là **dữ liệu demo cấu hình được** — chỉnh trong trang admin trước khi khai trương.
- Chi tiết kỹ thuật backend: `docs/BACKEND_CPP.md`; hợp đồng API: `docs/API.md`; nháp build Windows: `docs/BUILD_CPP_WINDOWS.md`.
