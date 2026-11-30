-- PostgreSQL schema for the C++ server (db/schema.sqlite.sql is the SQLite twin). Idempotent.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','staff','admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Admins can lock staff accounts; locked users cannot log in and existing sessions stop working.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;
-- Bumped on password change/reset; auth cookies carry it, so older sessions stop working.
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS tables (
  id SERIAL PRIMARY KEY,
  table_number TEXT NOT NULL UNIQUE,
  capacity INT NOT NULL DEFAULT 4 CHECK (capacity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  qr_code TEXT,
  qr_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Short table code printed on the QR card; required with the table number when QR_KEY_REQUIRED=true.
-- Volatile default gives every existing and new table its own 6-digit code.
ALTER TABLE tables ADD COLUMN IF NOT EXISTS pin TEXT NOT NULL DEFAULT lpad(floor(random() * 1000000)::int::text, 6, '0');

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  group_key TEXT NOT NULL CHECK (group_key IN ('hotpot','bbq','side','drink','combo')),
  name TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  price INT NOT NULL CHECK (price >= 0),
  ingredients TEXT NOT NULL DEFAULT '',
  spicy_level INT NOT NULL DEFAULT 0 CHECK (spicy_level BETWEEN 0 AND 3),
  is_vegetarian BOOLEAN NOT NULL DEFAULT false,
  is_available BOOLEAN NOT NULL DEFAULT true,
  is_best_seller BOOLEAN NOT NULL DEFAULT false,
  is_recommended BOOLEAN NOT NULL DEFAULT false,
  popularity INT NOT NULL DEFAULT 0,
  protein TEXT NOT NULL DEFAULT 'none' CHECK (protein IN ('beef','pork','chicken','seafood','none')),
  kind TEXT NOT NULL DEFAULT 'side' CHECK (kind IN ('meat','seafood','veg','hotpot','side','drink','dessert','combo')),
  serves INT,
  -- Business analyst: unit cost (NULL = not entered); cost_is_demo marks sample costs. Old DBs get these via migrateBa().
  cost_price INT CHECK (cost_price >= 0),
  cost_is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_available ON products(is_available);

CREATE TABLE IF NOT EXISTS combo_items (
  combo_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  PRIMARY KEY (combo_id, product_id)
);

CREATE TABLE IF NOT EXISTS promotions (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  code TEXT UNIQUE,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent','fixed')),
  discount_value INT NOT NULL CHECK (discount_value > 0),
  min_order INT NOT NULL DEFAULT 0,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  max_uses INT,
  used_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  table_id INT REFERENCES tables(id) ON DELETE SET NULL,
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  session_id TEXT NOT NULL,
  order_type TEXT NOT NULL DEFAULT 'dine_in' CHECK (order_type IN ('dine_in','takeaway')),
  number_of_guests INT NOT NULL DEFAULT 1 CHECK (number_of_guests > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','preparing','serving','completed','cancelled')),
  subtotal INT NOT NULL,
  discount INT NOT NULL DEFAULT 0,
  service_charge INT NOT NULL,
  tax INT NOT NULL,
  total INT NOT NULL,
  voucher_code TEXT,
  notes TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orders_table ON orders(table_id);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders(session_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created ON orders(created_at);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category_group TEXT NOT NULL DEFAULT '',
  quantity INT NOT NULL CHECK (quantity > 0 AND quantity <= 99),
  unit_price INT NOT NULL CHECK (unit_price >= 0),
  note TEXT,
  unit_cost INT
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  table_id INT NOT NULL REFERENCES tables(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('grill_replacement','charcoal','utensils','water','staff','bill')),
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','assigned','in_progress','completed','cancelled')),
  assigned_staff_id INT REFERENCES users(id) ON DELETE SET NULL,
  eta_minutes INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  accepted_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_sr_table ON service_requests(table_id);
CREATE INDEX IF NOT EXISTS idx_sr_status ON service_requests(status);
-- At most one active request per table and type (duplicate prevention at DB level).
CREATE UNIQUE INDEX IF NOT EXISTS uq_sr_active ON service_requests(table_id, request_type)
  WHERE status IN ('new','assigned','in_progress');

CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  table_id INT REFERENCES tables(id) ON DELETE SET NULL,
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  guest_session_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_guest ON chat_sessions(guest_session_id);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id);

-- Actions proposed by Mia that need explicit customer confirmation.
CREATE TABLE IF NOT EXISTS pending_actions (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL CHECK (action_type IN ('add_to_cart','service_request')),
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- AI Business Analyst (docs/AI_BUSINESS_ANALYST.md): table-session to first-order timings, KPI test runs, proposals.
CREATE TABLE IF NOT EXISTS selection_timings (
  id SERIAL PRIMARY KEY,
  guest_session_id TEXT NOT NULL,
  table_id INT REFERENCES tables(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ordered_at TIMESTAMPTZ,
  seconds INT,
  used_mia BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_selection_timings_guest ON selection_timings(guest_session_id);
CREATE INDEX IF NOT EXISTS idx_selection_timings_started ON selection_timings(started_at);

CREATE TABLE IF NOT EXISTS kpi_test_runs (
  id SERIAL PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL CHECK (kind IN ('pricing','budget')),
  tested INT NOT NULL DEFAULT 0,
  passed INT NOT NULL DEFAULT 0,
  details JSONB
);

-- Analyst proposals waiting for an admin decision; also the change log.
CREATE TABLE IF NOT EXISTS ba_proposals (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL CHECK (type IN ('combo_reprice','combo_swap','promote_item','new_combo','review_cost','demote_item')),
  title TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','rejected','stale')),
  decided_at TIMESTAMPTZ,
  decided_by INT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_ba_proposals_status ON ba_proposals(status);
