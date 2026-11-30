# Backend C++ — cấu trúc, luồng xử lý, đối chiếu với bản TypeScript

Tài liệu dành cho sinh viên trình bày đồ án: backend viết bằng **C++20** trên framework **Drogon**, thay thế 100% các route `src/app/api/**` của bản Next.js trước đó. Giao diện web giữ nguyên (Next.js xuất tĩnh ra `out/`), hợp đồng API giữ nguyên (`docs/API.md`), và được kiểm chứng bằng chính bộ test Python cũ (`tests/api`, 83 test).

## 1. Tổng quan

```
Trình duyệt ──HTTP──▶ hotpot-server (1 tiến trình C++)
                        ├─ /api/*      → routes_*.cpp (REST, JSON)
                        ├─ /api/events → SSE (đẩy sự kiện realtime)
                        └─ còn lại     → file tĩnh trong out/ (HTML/JS/CSS/ảnh)
                                 │
                       PostgreSQL (libpq) hoặc SQLite (file .data/hotpot.db)
```

- **Một binary**: `hotpot-server` (máy chủ) và `hotpot-cli` (công cụ `seed`, `set-password`). Lúc chạy không cần Node.js.
- **Đa luồng**: Drogon dùng mô hình event loop (mỗi CPU một luồng I/O). Truy vấn CSDL chạy đồng bộ qua một pool kết nối có mutex/condition variable (`db.cpp`).
- **Hai CSDL, một bộ SQL**: câu lệnh viết với tham số `$1..$n`; với SQLite, `db.cpp` tự đổi sang `?1..?n` và đổi `now()`/`ILIKE`. Hai schema tương đương: `db/schema.pg.sql`, `db/schema.sqlite.sql` (nhúng vào binary lúc build).

## 2. Cấu trúc thư mục `server/`

| File | Vai trò |
|---|---|
| `src/main.cpp` | Đọc `.env`, kiểm tra secret (production), mở CSDL, đăng ký route, chạy Drogon |
| `src/cli.cpp` | `hotpot-cli seed` / `set-password` |
| `src/app.*` | Cấu hình (`Config`), CSDL toàn cục, kiểm tra secret, khởi tạo schema + seed |
| `src/db.*` | Lớp truy cập CSDL: `PgConn` (libpq), `SqliteConn` (sqlite3), pool, transaction, chuyển kiểu cột → JSON (int, bool, timestamp ISO, JSON) |
| `src/http.*` | Trả JSON, đọc body, cookie (HttpOnly, SameSite=Lax, Secure), `getUser`, `getGuest`, `requireRole` |
| `src/validate.*` | Kiểm tra dữ liệu đầu vào (thay cho thư viện zod) |
| `src/crypto.*` | HMAC-SHA256 (OpenSSL), JWT HS256, bcrypt (crypt_blowfish), so sánh thời gian hằng |
| `src/pricing.*` | Tạm tính, giảm giá, phí dịch vụ, VAT — **chỉ tính ở máy chủ** |
| `src/orders.*` | Báo giá (`quote`), đặt đơn trong transaction, tạo yêu cầu dịch vụ chống trùng |
| `src/events.*` | Pub/sub trong tiến trình cho SSE: nhân viên nhận mọi sự kiện, khách chỉ sự kiện của bàn mình |
| `src/recommend.*` | Thuật toán gợi ý thực đơn theo ngân sách (hàm thuần, có unit test) |
| `src/nlu.*`, `src/text.*` | Hiểu câu tiếng Việt có/không dấu, tiền “600k/1tr2”, số người; bỏ dấu, định dạng VNĐ |
| `src/mia/` | Trợ lý Mia: hội thoại demo, công cụ (tools), provider Claude — không truy cập CSDL trực tiếp, nhận dữ liệu qua `Hooks` |
| `src/routes_auth.cpp` | Đăng nhập, đăng ký, đổi mật khẩu, phiên bàn (QR/số bàn + mã PIN, giới hạn số lần sai) |
| `src/routes_menu.cpp` | Thực đơn, chi tiết món, báo giá, ảnh SVG dự phòng, ảnh upload |
| `src/routes_orders.cpp` | Đơn hàng, yêu cầu dịch vụ, thống kê nhân viên, SSE |
| `src/routes_admin.cpp` | Báo cáo, CRUD món/danh mục/khuyến mãi/bàn, QR, PIN, upload, tài khoản, cấu hình thẻ menu |
| `src/ba.*` | AI Business Analyst, phần thuần (không CSDL): công thức doanh thu/giá vốn/lãi gộp (số nguyên VND), menu engineering, bộ tối ưu combo (nhánh-cận), mô phỏng giá, sinh đề xuất, kiểm tra stale, KPI |
| `src/ba_data.*` | AI Business Analyst, phần CSDL: migration idempotent (`migrateBa`), nạp catalog/đơn/thời gian chọn món, dữ liệu demo, lưu đề xuất, chạy kiểm thử KPI |
| `src/routes_ba.cpp` | `/api/admin/ba/*` (chỉ admin) và các tool backend cho chat phân tích |
| `src/mia/analyst.*` | Chat AI Business Analyst: vòng tool-use Claude (dùng lại transport của Mia) hoặc chế độ demo nhận diện ý định tiếng Việt; số liệu luôn lấy từ tool |
| `src/routes_chat.cpp` | `/api/chat`, `/api/chat/confirm`: lưu hội thoại, gọi `mia::reply`, thực thi hành động đã xác nhận |
| `src/routes_static.cpp` | Phục vụ `out/`: `/menu` → `menu.html`, `/admin` → `admin.html`, `/product/<n>` → `product.html`, còn lại `404.html` |
| `src/qr.*` | Sinh mã QR (thư viện qrcodegen) và tự mã hoá PNG (zlib) thành data URL |
| `src/seed.*`, `src/lock.*`, `src/menu_card.*` | Dữ liệu demo; khoá file SQLite theo PID; cấu hình thẻ menu |
| `tests/` | Unit test Catch2 (recommend, nlu, pricing, JWT, bcrypt, menu card, business analyst `test_ba.cpp`) và `tests/mia/` |
| `third_party/` | Mã nguồn vendor: crypt_blowfish (public domain), qrcodegen (MIT), Catch2 (BSL-1.0) |

### Bảng và cột cho AI Business Analyst

`products.cost_price` (NULL = chưa nhập), `products.cost_is_demo`, `orders.is_demo` (đơn seed `seed-%` và đơn demo), `order_items.unit_cost` (chụp giá vốn lúc đặt; không chụp giá vốn demo vào đơn thật), bảng mới `selection_timings` (mở bàn → đơn đầu tiên, có dùng Mia hay không), `kpi_test_runs`, `ba_proposals`. CSDL mới lấy từ `db/schema.*.sql`; CSDL cũ được `migrateBa()` thêm cột khi khởi động (kiểm tra `pragma_table_info` / `information_schema` trước khi `ALTER TABLE … ADD COLUMN`), chạy lại nhiều lần không sao.

## 3. Luồng một request — ví dụ đặt món

1. Trình duyệt gửi `POST /api/orders` kèm cookie `tsess` và body `{items:[{productId, quantity}], guests}`.
2. Drogon chuyển request tới lambda đăng ký trong `registerOrderRoutes()`.
3. `Validator` kiểm tra body (số món 1–60, số lượng 1–99, …) → sai thì trả `422 validation_failed`.
4. `getGuest()` giải mã và xác thực chữ ký JWT trong cookie `tsess` → biết **bàn nào** (body không bao giờ quyết định bàn).
5. `placeOrder()` gọi `quote()`: lấy giá **từ CSDL**, áp khuyến mãi tốt nhất, tính phí dịch vụ + VAT; giá do client gửi bị bỏ qua.
6. Ghi `orders` + `order_items` trong **một transaction**; tăng lượt dùng voucher.
7. `publish("order.created", tableId, …)` đẩy sự kiện qua SSE tới màn hình nhân viên.
8. Trả `201 {id, status:"pending", totals}`.

Yêu cầu **thay vỉ nướng** (`POST /api/service-requests`) đi theo cùng mẫu; chống gửi trùng ở hai lớp: kiểm tra trước khi ghi và **unique index một phần** `uq_sr_active` trong CSDL (đúng cả khi 6 request đến đồng thời).

## 4. Đối chiếu TypeScript → C++

| Bản TypeScript (đã xoá) | Bản C++ |
|---|---|
| `src/app/api/**/route.ts` | `server/src/routes_*.cpp` |
| `lib/db.ts` (pg / PGlite) | `db.cpp` (libpq / SQLite) |
| `lib/auth.ts` (jose) + `lib/secrets.ts` | `http.cpp` + `crypto.cpp` (OpenSSL HMAC) + `app.cpp` |
| `bcryptjs` | `crypt_blowfish` (đọc được hash cũ `$2a$/$2b$`) |
| zod schemas, `lib/admin-schemas.ts` | `validate.cpp` + kiểm tra trong từng handler |
| `lib/pricing.ts`, `lib/orders.ts`, `lib/service-requests.ts` | `pricing.cpp`, `orders.cpp` |
| `lib/events.ts` (ReadableStream) | `events.cpp` (`newAsyncStreamResponse`) |
| `lib/recommend.ts`, `lib/chat/nlu.ts` | `recommend.cpp`, `nlu.cpp` (`std::regex`) |
| `lib/chat/{mock,tools,anthropic}.ts` | `mia/{demo,tools,anthropic}.cpp` |
| `lib/qr.ts` (qrcode) | `qr.cpp` (qrcodegen + PNG tự viết) |
| `lib/seed.ts`, `scripts/seed.ts`, `scripts/set-password.js` | `seed.cpp`, `hotpot-cli` |
| `lib/pglock.ts` (PGlite) | `lock.cpp` (khoá file SQLite) |
| `tests/*.test.ts` (Vitest) | `server/tests/*.cpp` (Catch2, `ctest`) |

## 5. Build và chạy (macOS)

```bash
brew install cmake drogon libpq node
bash scripts/build-server.sh          # build frontend out/ + server + chạy ctest
cp .env.example .env                  # sửa JWT_SECRET, TABLE_SESSION_SECRET (>= 32 ký tự)
./server/build/hotpot-server          # http://localhost:3100
```
Chỉ build server: `cmake -S server -B server/build -DCMAKE_BUILD_TYPE=Release && cmake --build server/build -j`.
Windows: xem `docs/BUILD_CPP_WINDOWS.md` (vcpkg + MSVC, hoặc Docker Desktop).

Lưu ý: bản Drogon của Homebrew không bật PostgreSQL, nên backend **không dùng ORM của Drogon** mà gọi thẳng libpq và sqlite3 — vừa build được trên Mac, vừa đọc được kiểu cột để trả JSON đúng kiểu.

## 6. Kiểm thử

| Bộ test | Lệnh | Kiểm tra gì |
|---|---|---|
| Unit C++ (Catch2) | `cd server/build && ctest` | gợi ý ngân sách, hiểu câu, tính giá, JWT, bcrypt, thẻ menu, Mia |
| API (pytest) | `.venv/bin/pytest tests/api` | hợp đồng API + bảo mật trên binary C++ (SQLite); `TEST_DATABASE_URL=… ` để chạy trên PostgreSQL |
| E2E (Playwright) | `.venv/bin/pytest tests/e2e` | đặt món, thay vỉ nướng realtime, Mia, admin, in thẻ — giao diện thật trên server C++ |
| Bộ nhớ | build `-DHOTPOT_ASAN=ON`, chạy lại API test | AddressSanitizer + UndefinedBehaviorSanitizer |

## 7. Câu hỏi hội đồng hay gặp

- **Vì sao không dùng ORM của Drogon?** Bản Homebrew không có PostgreSQL; tự viết lớp mỏng trên libpq/sqlite3 giúp kiểm soát kiểu dữ liệu và chạy cùng SQL trên hai CSDL.
- **Đồng thời (concurrency)?** Drogon xử lý nhiều request song song trên các luồng I/O; pool kết nối PostgreSQL bảo vệ bằng mutex + condition variable; SQLite dùng một kết nối (SQLite tự tuần tự hoá ghi). Danh sách client SSE và bộ đếm giới hạn số lần thử được bảo vệ bằng mutex.
- **Realtime?** Server-Sent Events: một kết nối HTTP mở, máy chủ đẩy từng sự kiện (chunked), ping mỗi 20 giây; client có polling 15 giây dự phòng.
- **Bảo mật?** Cookie ký HMAC, bcrypt, so sánh thời gian hằng, giới hạn số lần nhập mã bàn, giá tính ở máy chủ, phân quyền mỗi handler, chặn `..` khi phục vụ file, từ chối khởi động khi secret yếu.
- **Giới hạn?** Event bus và bộ giới hạn nằm trong bộ nhớ một tiến trình → chạy một instance; muốn mở rộng cần Redis hoặc PostgreSQL LISTEN/NOTIFY.
