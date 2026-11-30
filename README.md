# Lửa Hồng — AI Profit Engine SaaS F&B Platform

> **Phiên bản Cloud SaaS Multi-Tenant (Next.js 15 + PostgreSQL + AI Profit Engine)** — Sẵn sàng đẩy lên **GitHub** và Deploy miễn phí lên **Vercel + Neon/Supabase**.

## Hướng dẫn Deploy Online Miễn Phí (GitHub + Vercel + Neon/Supabase)
1. **Đẩy mã nguồn lên GitHub** (tệp `.env` và `.data/` đã được chặn sẵn trong `.gitignore`, tuyệt đối không lộ khóa API).
2. **Tạo CSDL PostgreSQL miễn phí** trên [Neon](https://neon.tech) hoặc [Supabase](https://supabase.com) và copy chuỗi kết nối `DATABASE_URL`.
3. **Deploy lên [Vercel](https://vercel.com):**
   - Import repo GitHub vào Vercel.
   - Thêm biến môi trường (**Environment Variables**):
     - `DATABASE_URL` = chuỗi PostgreSQL từ Neon/Supabase (nếu bỏ trống, hệ thống tự dùng PGlite nội bộ để chạy thử).
     - `JWT_SECRET` và `TABLE_SESSION_SECRET` (chuỗi ngẫu nhiên ≥ 32 ký tự).
     - `GEMINI_API_KEY` (tùy chọn từ Google AI Studio Free Tier; nếu bỏ trống vẫn chạy mượt bằng Rule Engine thông minh).
     - `NEXT_PUBLIC_DEMO_SANDBOX=true`
   - Bấm **Deploy** (lệnh build mặc định `npm run build` / `next build`).

### Tài khoản Demo 4 cấp (1-Click tại `/login`)
| Vai trò | Email | Mật khẩu | Trang truy cập |
|---|---|---|---|
| **Super Admin (Chủ Web SaaS)** | `superadmin@demo.local` | `super123` | `/super-admin` (Unit Economics, cấp/thu hồi gói) |
| **Chủ quán Lửa Hồng (Tenant 1)** | `admin@demo.local` | `admin123` | `/admin` (3 Đồng hồ AI, P&L Simulator, BOM, Ca, CRM) |
| **Chủ quán Phố Đêm (Tenant 2)** | `owner2@demo.local` | `owner123` | `/admin` (Kiểm chứng cô lập Multi-Tenant) |
| **Nhân viên (Staff)** | `staff@demo.local` | `staff123` | `/staff` (Đơn bàn, Yêu cầu, SOP & Menu Quiz) |
| **Khách hàng (Customer)** | `customer@demo.local` | `customer123` | `/menu`, `/orders` (Tích dấu & Đánh giá) |

---

## Bản gốc C++20 (Local/Docker)
Digital menu, QR table ordering, AI waiter **Mia**, grill-plate replacement requests, staff dashboard and admin back-office.
Admin-only **AI Business Analyst**: profit per item/combo from cost prices, KPIs, menu engineering, budget combo optimizer, price simulator, proposals applied only after admin confirmation, and a manager chat ([docs/AI_BUSINESS_ANALYST.md](docs/AI_BUSINESS_ANALYST.md)).
**Backend in C++20 (Drogon)** — one binary serves the REST API, Server-Sent Events and the statically exported Next.js frontend. Database: **PostgreSQL** (`DATABASE_URL`) or embedded **SQLite** (zero setup).

> All menu items, prices, tables, promotions and accounts are **demo seed data** (`server/src/seed.cpp`) and fully configurable. Mia runs in **demo mode** (rule-based, offline) unless `ANTHROPIC_API_KEY` is set.

**Docs:** [docs/BACKEND_CPP.md](docs/BACKEND_CPP.md) (C++ backend: modules, request flow, TS→C++ map) · [docs/DEPLOY.md](docs/DEPLOY.md) · [docs/USER_GUIDE.md](docs/USER_GUIDE.md) · [docs/API.md](docs/API.md) (REST + SSE contract) · [docs/BUILD_CPP_WINDOWS.md](docs/BUILD_CPP_WINDOWS.md) · [docs/IMAGE_CREDITS.md](docs/IMAGE_CREDITS.md).

## Quick start on a Mac
```bash
brew install cmake drogon libpq node            # once
cp .env.example .env                             # set JWT_SECRET / TABLE_SESSION_SECRET (>= 32 chars)
bash scripts/build-server.sh                     # npm ci + npm run build (out/) + cmake build + ctest
./server/build/hotpot-server                     # http://localhost:3100 (binds 0.0.0.0, reads ./.env)
```
First start creates the schema and seeds demo data in `.data/hotpot.db` (SQLite). With `DATABASE_URL=postgresql://user:pass@host:5432/db` the same server uses PostgreSQL.
The server is in **production mode** unless `APP_ENV=development` (or `NODE_ENV=development|test`): it refuses to start while the secrets are missing, shorter than 32 characters or still placeholders (`openssl rand -hex 32`).

Open a table: `http://localhost:3100/menu?table=T05` (T01–T10), or add dishes first and pick the table in the cart. Printable QR cards: `/admin/qr`, `/admin/table-cards`, `/admin/menu-cards`.

Maintenance CLI (same `.env`/database as the server; with SQLite stop the server first — `<db>.lock`):
```bash
./server/build/hotpot-cli seed                                                # wipe + reload demo data (uploads kept)
./server/build/hotpot-cli set-password admin@demo.local 'NewPass123'          # reset any password
./server/build/hotpot-cli set-password cook@x.vn 'Pass12345' --create-staff "Cook"
```
UI development with hot reload: run the C++ server on `PORT=3400`, then `npm run dev:web` (Next dev on :3101 proxying `/api` to it).

## Configuration (.env)
| Variable | Default | Meaning |
|---|---|---|
| `HOST`, `PORT` | `0.0.0.0`, `3100` | listen address |
| `DATABASE_URL` | — | PostgreSQL connection URI; empty = SQLite |
| `DB_PATH` | `.data/hotpot.db` | SQLite file |
| `UPLOAD_DIR` | `.data/uploads` | admin photo uploads (served at `/api/uploads/<name>`) |
| `STATIC_DIR` | `out` | Next.js static export |
| `JWT_SECRET`, `TABLE_SESSION_SECRET` | — | cookie signing keys, required in production |
| `APP_URL` | request host | origin printed in table QR codes |
| `QR_KEY_REQUIRED`, `COOKIE_SECURE` | `false` | table key/PIN enforcement · Secure cookies (HTTPS) |
| `SERVICE_CHARGE_PCT`, `VAT_PCT`, `APP_TZ` | `5`, `8`, `Asia/Ho_Chi_Minh` | pricing and report time zone |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | — | optional real LLM for Mia |
| `APP_ENV` | production | `development` allows built-in dev secrets |
| `THREADS` | CPU count | HTTP worker threads |

## Demo accounts
| Role | Email | Password | Where |
|---|---|---|---|
| Admin | admin@demo.local | admin123 | `/admin`, `/staff` |
| Staff | staff@demo.local | staff123 | `/staff` |
| Customer | customer@demo.local | customer123 | optional; guests order without login |
Voucher codes: `WELCOME50` (−50,000₫ from 300,000₫), `HOTPOT15` (−15% from 400,000₫). Automatic: −10% from 500,000₫.

## Docker / PostgreSQL
```bash
cp .env.example .env && docker compose up -d --build     # app :3000 + PostgreSQL 16
docker compose exec app hotpot-cli seed                    # reseed, then: docker compose restart app
docker compose exec app hotpot-cli set-password <email> <new-password> [--create-staff "Name"]
```
See [docs/DEPLOY.md](docs/DEPLOY.md) and [docs/BUILD_CPP_WINDOWS.md](docs/BUILD_CPP_WINDOWS.md).

## Architecture
```
Browser: Next.js static export (React 19, Tailwind) in out/  ── fetch / SSE, cookies tsess (table) + auth (JWT)
   │
hotpot-server (C++20, Drogon)                              server/src/
   ├─ routes_*.cpp      REST handlers, validation, role checks (same URLs/JSON as docs/API.md)
   ├─ routes_static.cpp out/ pages: path → path.html → path/index.html, /product/<n> → product.html, 404.html
   ├─ orders.cpp · pricing.cpp     server-side quote/order (prices only from DB), promotions
   ├─ events.cpp        in-process pub/sub → /api/events (SSE)
   ├─ recommend.cpp     pure budget engine · nlu.cpp Vietnamese/English parsing
   ├─ mia/              Mia: demo dialogue, tools, Claude provider (pure, DB via hooks)
   ├─ http.cpp · crypto.cpp   cookies, HS256 JWT (OpenSSL), bcrypt (crypt_blowfish)
   ├─ db.cpp            libpq / SQLite adapter, $1 placeholders, typed JSON rows
   └─ qr.cpp · seed.cpp · menu_card.cpp · lock.cpp
PostgreSQL (db/schema.pg.sql) or SQLite (db/schema.sqlite.sql) — both embedded in the binary
```
Security: table identity only in the signed `tsess` cookie (QR key or typed number + 6-digit code, rate-limited); production refuses weak secrets; password change/reset and locking sign sessions out (`token_version`, `is_active`); orders visible only to their guest session and staff; all prices computed on the server; Mia only proposes actions that the guest confirms (`/api/chat/confirm`); roles checked in every handler.

## Folder structure
```
server/                  C++ backend (CMake): src/, src/mia/, tests/ (Catch2), third_party/ (vendored, see its README)
db/schema.pg.sql         PostgreSQL schema · db/schema.sqlite.sql SQLite twin
src/app/, src/components/, src/lib/   Next.js frontend (static export; no API routes)
scripts/build-web.mjs    frontend → out/ · scripts/build-server.sh / .ps1  full build
tests/api/               pytest: API & security contract (starts the C++ server on :3200 with a fresh DB)
tests/e2e/               pytest + Playwright journeys against the C++ server + out/
Dockerfile, docker-compose.yml, vcpkg.json, .env.example
```

## Tests
```bash
(cd server/build && ctest --output-on-failure)             # Catch2: recommend, nlu, pricing, JWT, bcrypt, menu card, Mia
python3 -m venv .venv && .venv/bin/pip install pytest requests playwright
.venv/bin/pytest tests/api                                 # SQLite
TEST_DATABASE_URL=postgresql://localhost/hotpot_test .venv/bin/pytest tests/api   # same suite on PostgreSQL
.venv/bin/pytest tests/e2e                                 # needs out/ (npm run build) and Google Chrome
cmake -S server -B server/build-asan -DHOTPOT_ASAN=ON && cmake --build server/build-asan
HOTPOT_SERVER=$PWD/server/build-asan/hotpot-server HOTPOT_CLI=$PWD/server/build-asan/hotpot-cli .venv/bin/pytest tests/api
```

## Known limitations
- Events and the table-code rate limiter are in-process: run **one** server instance (or add Redis / PostgreSQL LISTEN/NOTIFY). Clients also poll every 15 s.
- SQLite is for one machine; the CLI refuses to touch the file while the server holds `<db>.lock`.
- Mia's demo mode is rule-based; the Claude provider is unit-tested with a fake transport but not called with a real API key.
- In-page QR scanning needs HTTPS (or localhost). No payment gateway, CAPTCHA or email password reset. Stock food photos (see IMAGE_CREDITS).
- Restaurant hours/address appear in two places: `src/lib/site.ts` (frontend) and `server/src/routes_chat.cpp` (Mia).

## Next steps
Payment (VNPay/MoMo), Redis pub/sub + multi-instance, combo editor, kitchen display screen, push notifications, real food photography, CI running ctest + pytest + Playwright.
