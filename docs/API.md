# API reference

Served by the C++ server (`server/`, see [BACKEND_CPP.md](BACKEND_CPP.md)); this contract is checked by `tests/api` on SQLite and PostgreSQL.
All endpoints are JSON over HTTP under `/api`. Errors: `{ "error": "<code>", ... }` with 400/401/403/404/409/422/429.
**Identity** comes only from two signed httpOnly cookies: `tsess` (guest/table session) and `auth` (staff/admin/customer login). Bodies never decide the table, role or price.

## Session & auth
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/api/session` | – | Opens a table and issues `tsess`. `{table, k}` = scanned QR (key must match); `{table, pin?}` = typed by the guest (`"5"`/`"t5"` → `T05`). With `QR_KEY_REQUIRED=true` a valid `k` or the table's 6-digit `pin` is required (`pin_required` / `invalid_pin` / `invalid_qr_key` → 403). Unknown/disabled table → 404 `table_not_found`. Failed attempts are limited to 5 per guest session and 30 per IP in 10 min → 429 `too_many_attempts` (in-memory, per app instance). PIN/key are compared in constant time. Failures keep the current table. Response `{table, pinRequired}` |
| GET | `/api/session` | tsess | `{table:{id,number}|null, pinRequired}` |
| POST | `/api/auth/login` | – | `{email,password}` → sets `auth`. Locked account → 403 `account_locked` |
| POST | `/api/auth/password` | auth | `{currentPassword, newPassword(≥8)}`. Wrong current → 403 `wrong_password`, same as current → 422. Signs out the account's other sessions; this browser gets a fresh cookie |
| POST | `/api/auth/register` | – | always creates a `customer` |
| POST | `/api/auth/logout`, GET `/api/auth/me` | | |

## Menu & pricing
| Method | Path | Notes |
|---|---|---|
| GET | `/api/menu` | query: `group` (hotpot/bbq/side/drink/combo), `category`, `q`, `min`, `max`, `best=1`, `veg=1`, `spicy=0/1`, `sort=pop/price_asc/price_desc`. Returns `products`, `categories`, `promotions` |
| GET | `/api/products/:id` | includes `combo_items` |
| GET | `/api/img/:slug` | generated SVG placeholder image |
| POST | `/api/quote` | `{items:[{productId,quantity,note?}], voucher?}` → server-priced lines + `totals` (subtotal, discount, serviceCharge, tax, total). Unavailable/unknown product → 409 |

Totals: `net = subtotal − discount`; `service = round(net × SERVICE_CHARGE_PCT%)`; `VAT = round((net+service) × VAT_PCT%)`. Best automatic promotion applies; a voucher replaces it only if it gives a larger discount.

## Orders (tsess)
| Method | Path | Notes |
|---|---|---|
| POST | `/api/orders` | `{items, guests, orderType: dine_in|takeaway, notes?, voucher?, name?, phone?}`. Table taken from cookie. Takeaway needs name+phone. 201 `{id,status,totals}` |
| GET | `/api/orders` | own session's orders. Staff/admin: `?all=1[&status=]` |
| GET | `/api/orders/:id` | owner session or staff/admin; otherwise 404 |
| PATCH | `/api/orders/:id` | `{status}` — staff/admin: forward-only flow `pending→confirmed→preparing→serving→completed` or `cancelled`. Customer: only `pending→cancelled` |

## Service requests
Types: `grill_replacement, charcoal, utensils, water, staff, bill`. Statuses: `new, assigned, in_progress, completed, cancelled`.
| Method | Path | Notes |
|---|---|---|
| POST | `/api/service-requests` | `{type}` (tsess with a table). One active request per table+type → 409 `duplicate_active_request` (also a partial unique index) |
| GET | `/api/service-requests` | own table. Staff/admin `?all=1` |
| PATCH | `/api/service-requests/:id` | `{action: accept|start|complete|cancel, eta_minutes?}`. Staff/admin any; customer may only `cancel` on own table |

## Realtime
`GET /api/events` — Server-Sent Events. Staff/admin get everything; customers only their table. Events: `order.created`, `order.updated`, `service.created`, `service.updated`.

## Chatbot "Mia"
| Method | Path | Notes |
|---|---|---|
| GET | `/api/chat` | history, `pendingStatus`, `provider` (`demo` or `anthropic`) |
| POST | `/api/chat` | `{message, lang: vi|en}` → `{message:{content, meta:{cards, plan, budget, pending}}}` |
| DELETE | `/api/chat` | clear conversation |
| POST | `/api/chat/confirm` | `{actionId, confirm:boolean}` — the only way a proposed action (add to cart / service request) is executed. Only the creating session may resolve; second call → 409 |

Tools executed server-side (spec §12): `get_menu, get_product_details, get_available_products, get_promotions, calculate_meal_budget, recommend_meal, add_items_to_cart*, get_current_order, create_service_request*, get_order_status` (*propose only, need confirmation). A `table_id` argument that differs from the session's table → `access_denied`.

## Staff
`GET /api/staff/stats` (staff|admin).

## Admin (role `admin`; tables list also `staff`)
`/api/admin/products` (GET, POST), `/api/admin/products/:id` (PUT partial, DELETE; accept `cost_price` int ≥0 or null and `cost_is_demo`; setting `cost_price` forces `cost_is_demo=false`), `/api/admin/categories` (+`/:id`), `/api/admin/promotions` (+`/:id`), `GET /api/admin/analytics?days=`, `POST /api/admin/upload` (multipart `file`, jpg/png/webp ≤3 MB, stored in `UPLOAD_DIR`, served at `/api/uploads/:name`).

| Method | Path | Notes |
|---|---|---|
| GET | `/api/admin/tables` | admin + staff; each table includes its `pin` and occupancy |
| POST/PUT/DELETE | `/api/admin/tables` (`/:id`) | create / rename / delete |
| GET | `/api/admin/tables/:id/qr` | `{table, pin, url, dataUrl}` — URL uses `APP_URL` when set, else the request host |
| GET | `/api/admin/tables/qr` | all active tables for the print sheet: `{origin, appUrlSet, tables:[{table, pin, url, dataUrl, capacity}]}` |
| POST | `/api/admin/tables/:id/pin` | new random 6-digit code → `{id, table_number, pin}` (reprint that card) |
| GET | `/api/admin/users` | staff and admin accounts `{id,name,email,role,is_active}` |
| POST | `/api/admin/users` | `{name, email, password(≥8)}` → creates a **staff** account; duplicate email 409 |
| PATCH | `/api/admin/users/:id` | `{is_active?, password?}` for staff accounts only (admins → 403). Locking or resetting the password signs that account out everywhere |
| GET | `/api/admin/settings/menu-card` | menu poster settings `{config, saved, defaults}` (defaults when nothing saved) |
| PUT | `/api/admin/settings/menu-card` | save `{theme: charcoal\|ember\|light, heroSlug, title≤24, subtitle≤32, tagline≤80, footer≤80, groups[1–4]{key: hotpot\|grill\|combo\|side\|drinks\|dessert, label≤24, limit 1–10}, exclude[slug], circles[≤3 slug], showDesc, showPin}`; unknown keys → 422 (no prices: the poster always reads them from the menu) |
| DELETE | `/api/admin/settings/menu-card` | restore defaults |

DB fields added: `users.is_active`, `users.token_version` (bumped on password change/reset; carried in the `auth` cookie), `tables.pin` (6 digits, created automatically).

## AI Business Analyst (role `admin`; staff 403, anonymous 401)
Full contract and formulas: [AI_BUSINESS_ANALYST.md](AI_BUSINESS_ANALYST.md). Common query filter: `range=today|7d|30d|month|custom` (default `7d`), `from`/`to` (`YYYY-MM-DD`, required for custom, ≤ 366 days), `data=real|demo|all` (default `real`); bad values → 400 `{error}`.
- `GET /api/admin/ba/overview` — KPIs (revenue excl. VAT, COGS, gross profit, margin, orders, AOV, coverage), best combo, daily series, items, combos, `missing[]`.
- `GET /api/admin/ba/kpis` — six KPIs with status/target/basis, `priorities`, `lastTestRun`, `usesDemo`. `POST /api/admin/ba/kpis/run-tests` — pricing + budget test run.
- `GET /api/admin/ba/optimize` — regenerates pending proposals (replacing same type+target), menu-engineering matrix, top sellers / high margin / slow movers, `usesDemo`.
- `POST /api/admin/ba/optimize/combo` `{budget, people 1..20, mode}` — top 3 profit-maximising plans within budget.
- `POST /api/admin/ba/simulate` `{productId, newPrice | pricePct}` (+ query filter) — volume held constant; 422 `{error:"cost_missing", missing}` without a cost.
- `GET /api/admin/ba/proposals?status=`; `POST /api/admin/ba/proposals/:id/apply` `{confirm:true}` (400 without confirm or for `review_cost`, 404 unknown/replaced, 409 `{error:"not_pending"|"stale", proposal:{id,status}}`); `POST …/:id/reject`.
- `POST /api/admin/ba/chat` `{message ≤1000, history ≤20, range?, from?, to?, data?}` → `{provider:"claude"|"demo", text, toolCalls, data:{tables, proposals, plans}}`. Never changes data.
- `POST /api/admin/ba/demo-data` `{action:"generate", days, ordersPerDay}` | `{action:"fill_demo_costs", ratio?}` | `{action:"clear"}` → `{ok, counts}`.
Cost/profit fields never appear in customer or staff responses (`/api/menu`, `/api/products/:id`, quotes, orders, Mia cards).
