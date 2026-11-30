# Build backend C++ (nháp) — macOS, Windows, Docker

> Nháp cho bản backend C++ (Drogon). Nội dung sẽ được hợp nhất vào `docs/DEPLOY.md`.
> Lúc chạy chỉ cần **một file chạy** `hotpot-server` + thư mục `out/` (giao diện đã build) + CSDL (SQLite tự tạo, hoặc PostgreSQL).

## Chọn cách

| | Docker (khuyến nghị cho Windows) | macOS (Homebrew) | Windows tự build (vcpkg) |
|---|---|---|---|
| Cần cài | Docker Desktop (hoặc colima trên Mac) | Xcode Command Line Tools, Homebrew | Visual Studio 2022 Build Tools, Git, CMake, Node 22, vcpkg |
| Lần build đầu | ~3 phút (đo trên Mac Apple Silicon, colima 6 CPU: Drogon ~1,5 phút, giao diện ~50 giây, server + test ~1 phút); build lại ~1 phút | ~5–10 phút (cài brew) + ~1–2 phút build | **30–60 phút** (vcpkg biên dịch Drogon, OpenSSL, libpq… từ mã nguồn) |
| CSDL | PostgreSQL 16 trong compose | SQLite mặc định, hoặc PostgreSQL | SQLite mặc định, hoặc PostgreSQL |

## Docker / Docker Compose

```bash
cp .env.example .env        # đổi JWT_SECRET, TABLE_SESSION_SECRET (≥ 32 ký tự), APP_URL…
docker compose up -d --build
docker compose logs -f app
```
- Ứng dụng: `http://<IP>:3000`. Trong container server luôn nghe cổng 3000; đổi cổng ngoài ở `ports` trong `docker-compose.yml`.
- Công cụ dòng lệnh trong container:
  - `docker compose exec app hotpot-cli seed` — nạp lại dữ liệu demo (xoá dữ liệu cũ).
  - `docker compose exec app hotpot-cli set-password <email> '<mật-khẩu>' [--create-staff "Tên"]`.
- Image gồm 4 tầng: `web` (Node build giao diện tĩnh `out/`), `deps` (Debian + Drogon v1.9.14 build tĩnh, bật PostgreSQL + SQLite), `build` (CMake + chạy unit test), `runtime` (debian-slim, user không phải root, `/data` chứa ảnh upload và file SQLite).
- Docker Desktop trên Windows: cài Docker Desktop (bật WSL 2), mở PowerShell trong thư mục dự án và chạy hai lệnh trên.
- Chạy **không có PostgreSQL** (SQLite trong volume `/data`), không dùng compose:
  ```bash
  docker build -t hotpot-bbq-app .
  docker run -d --name hotpot -p 3000:3000 --env-file .env -e PORT=3000 -v hotpot-data:/data hotpot-bbq-app
  ```
  ⚠️ Luôn thêm `-e PORT=3000`: nếu `.env` có dòng `PORT=3100` (dùng cho cách chạy không Docker) thì `docker run --env-file` sẽ làm server nghe 3100 trong container và trang không mở được. Compose đã tự ép `PORT=3000`.
- Với SQLite, `hotpot-cli` chỉ chạy khi app đã dừng (khoá chống hai tiến trình cùng ghi): `docker stop hotpot`, rồi `docker run --rm --env-file .env -v hotpot-data:/data hotpot-bbq-app hotpot-cli set-password <email> '<mk>'`, rồi `docker start hotpot`. Với PostgreSQL (compose) chạy thẳng `docker compose exec app hotpot-cli …`.

## macOS (Homebrew)

```bash
xcode-select --install                 # nếu chưa có trình biên dịch
brew install cmake drogon libpq node
./scripts/build-server.sh              # npm ci + build giao diện + cmake + ctest
cp .env.example .env                   # sửa secret, APP_URL
./server/build/hotpot-server           # đọc .env ở thư mục hiện tại, mặc định cổng 3100
```
`SKIP_WEB=1 ./scripts/build-server.sh` để chỉ build lại server khi giao diện không đổi.

## Windows tự build bằng vcpkg (không dùng Docker)

1. Cài **Visual Studio 2022 Build Tools** với workload *Desktop development with C++* (gồm MSVC, Windows SDK, CMake).
2. Cài **Git** và **Node.js 22 LTS**.
3. Cài vcpkg:
   ```powershell
   git clone https://github.com/microsoft/vcpkg C:\vcpkg
   C:\vcpkg\bootstrap-vcpkg.bat
   setx VCPKG_ROOT C:\vcpkg
   ```
   Mở cửa sổ **Developer PowerShell for VS 2022** mới.
4. Trong thư mục dự án:
   ```powershell
   .\scripts\build-server.ps1
   ```
   Lần đầu vcpkg đọc `vcpkg.json` và biên dịch Drogon, jsoncpp, OpenSSL, libpq, SQLite, Catch2 — mất **30–60 phút**; các lần sau dùng cache.
5. Chạy: `Copy-Item .env.example .env` (lưu UTF-8), rồi `.\server\build\Release\hotpot-server.exe`. Các file `.dll` cần thiết được vcpkg chép cạnh file `.exe`.

> ⚠️ Cách 5 bước trên **chưa kiểm chứng trên máy Windows**. Với máy chỉ dùng để chạy (không phát triển), dùng Docker Desktop đơn giản hơn nhiều.

## Biến cấu hình của server C++

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `HOST` | `0.0.0.0` | |
| `PORT` | `3100` (Docker: `3000`) | |
| `STATIC_DIR` | `./out` | Giao diện đã build |
| `UPLOAD_DIR` | `./.data/uploads` (Docker: `/data/uploads`) | |
| `DB_PATH` | `./.data/hotpot.db` (Docker: `/data/hotpot.db`) | SQLite, dùng khi `DATABASE_URL` trống |
| `DATABASE_URL` | trống | PostgreSQL, ví dụ `postgresql://user:pass@host:5432/db` |
| `APP_ENV` / `NODE_ENV` | production | `development`/`test` tắt kiểm tra secret yếu |

Các biến còn lại (`JWT_SECRET`, `TABLE_SESSION_SECRET`, `APP_URL`, `QR_KEY_REQUIRED`, `COOKIE_SECURE`, `SERVICE_CHARGE_PCT`, `VAT_PCT`, `APP_TZ`, `ANTHROPIC_API_KEY`) giữ nguyên ý nghĩa như bản trước.
