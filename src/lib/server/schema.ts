// Multi-tenant PostgreSQL schema for AI Profit Engine SaaS F&B (Lửa Hồng + SaaS 12-table architecture).
// Idempotent: safe to run on both Neon/Supabase PostgreSQL and embedded PGlite.

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS restaurants (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  owner_id INT,
  name TEXT NOT NULL,
  model_type TEXT NOT NULL DEFAULT 'hotpot_bbq' CHECK (model_type IN ('hotpot_bbq','casual','cafe','fine_dining')),
  food_cost_target NUMERIC(5,2) NOT NULL DEFAULT 35.0,
  fixed_monthly_cost BIGINT NOT NULL DEFAULT 45000000,
  initial_capex BIGINT NOT NULL DEFAULT 650000000,
  staff_monthly_budget BIGINT NOT NULL DEFAULT 38000000,
  marketing_pct NUMERIC(5,2) NOT NULL DEFAULT 5.0,
  reserve_fund BIGINT NOT NULL DEFAULT 180000000,
  branch_count INT NOT NULL DEFAULT 1,
  seats_count INT NOT NULL DEFAULT 48,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('super_admin','tenant_admin','admin','staff','customer')),
  restaurant_id INT REFERENCES restaurants(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  token_version INT NOT NULL DEFAULT 0,
  loyalty_points INT NOT NULL DEFAULT 0,
  loyalty_stamps INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscription_plans (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE CHECK (code IN ('starter','growth','chain_pro')),
  name TEXT NOT NULL,
  name_en TEXT NOT NULL,
  price_monthly INT NOT NULL,
  max_branches INT NOT NULL,
  max_staff INT NOT NULL,
  ai_quota_monthly INT NOT NULL,
  token_budget_usd NUMERIC(10,2) NOT NULL DEFAULT 5.0,
  enabled_features_json JSONB NOT NULL DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL UNIQUE REFERENCES restaurants(id) ON DELETE CASCADE,
  plan_id INT NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','expiring_soon','grace_period','expired','cancelled')),
  billing_cycle_months INT NOT NULL DEFAULT 1,
  start_date TIMESTAMPTZ NOT NULL DEFAULT now(),
  end_date TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '30 days'),
  ai_used_count INT NOT NULL DEFAULT 0,
  granted_by_super_admin BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS billing_invoices (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  plan_id INT NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  amount BIGINT NOT NULL,
  cycle_months INT NOT NULL DEFAULT 1,
  is_demo_mode BOOLEAN NOT NULL DEFAULT true,
  invoice_code TEXT NOT NULL UNIQUE,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS ai_usage_logs (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'rule-engine',
  prompt_tokens INT NOT NULL DEFAULT 0,
  completion_tokens INT NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_rest ON ai_usage_logs(restaurant_id, created_at);

CREATE TABLE IF NOT EXISTS tables (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  table_number TEXT NOT NULL,
  capacity INT NOT NULL DEFAULT 4 CHECK (capacity > 0),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  qr_code TEXT,
  qr_key TEXT NOT NULL,
  pin TEXT NOT NULL DEFAULT '000000',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, table_number)
);

CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  group_key TEXT NOT NULL CHECK (group_key IN ('hotpot','bbq','side','drink','combo')),
  name TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE (restaurant_id, slug)
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  category_id INT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  name_en TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  description_en TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL,
  price INT NOT NULL CHECK (price >= 0),
  ingredients TEXT NOT NULL DEFAULT '',
  allergens TEXT NOT NULL DEFAULT '',
  story_text TEXT NOT NULL DEFAULT '',
  spicy_level INT NOT NULL DEFAULT 0 CHECK (spicy_level BETWEEN 0 AND 3),
  is_vegetarian BOOLEAN NOT NULL DEFAULT false,
  is_available BOOLEAN NOT NULL DEFAULT true,
  is_best_seller BOOLEAN NOT NULL DEFAULT false,
  is_recommended BOOLEAN NOT NULL DEFAULT false,
  popularity INT NOT NULL DEFAULT 0,
  protein TEXT NOT NULL DEFAULT 'none' CHECK (protein IN ('beef','pork','chicken','seafood','none')),
  kind TEXT NOT NULL DEFAULT 'side' CHECK (kind IN ('meat','seafood','veg','hotpot','side','drink','dessert','combo')),
  serves INT,
  cost_price INT CHECK (cost_price >= 0),
  cost_is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_products_rest ON products(restaurant_id);

CREATE TABLE IF NOT EXISTS combo_items (
  combo_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  PRIMARY KEY (combo_id, product_id)
);

CREATE TABLE IF NOT EXISTS promotions (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_en TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  code TEXT,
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

CREATE TABLE IF NOT EXISTS recipes_bom (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  menu_item_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  ingredient_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'gram',
  unit_qty NUMERIC(10,2) NOT NULL CHECK (unit_qty > 0),
  unit_cost NUMERIC(12,2) NOT NULL DEFAULT 0,
  is_ai_generated BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bom_rest_item ON recipes_bom(restaurant_id, menu_item_id);

CREATE TABLE IF NOT EXISTS inventory_logs (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  ingredient_name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT 'kg',
  opening_stock NUMERIC(10,2) NOT NULL DEFAULT 0,
  purchased_qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  theoretical_used_qty NUMERIC(10,2) NOT NULL DEFAULT 0,
  closing_stock NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit_cost INT NOT NULL DEFAULT 0,
  wasted_cost INT NOT NULL DEFAULT 0,
  saved_cost INT NOT NULL DEFAULT 0,
  log_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_rest_date ON inventory_logs(restaurant_id, log_date);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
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
  ai_upsell_amount INT NOT NULL DEFAULT 0,
  voucher_code TEXT,
  notes TEXT,
  customer_name TEXT,
  customer_phone TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_orders_rest_created ON orders(restaurant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_orders_session ON orders(session_id);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  category_group TEXT NOT NULL DEFAULT '',
  quantity INT NOT NULL CHECK (quantity > 0 AND quantity <= 99),
  unit_price INT NOT NULL CHECK (unit_price >= 0),
  note TEXT,
  unit_cost INT,
  is_ai_upsell BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS staff_shifts (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  staff_id INT REFERENCES users(id) ON DELETE SET NULL,
  staff_name TEXT NOT NULL DEFAULT '',
  role_slot TEXT NOT NULL DEFAULT 'floor' CHECK (role_slot IN ('kitchen','floor','cashier')),
  shift_date DATE NOT NULL,
  day_of_week TEXT NOT NULL DEFAULT '',
  time_slot TEXT NOT NULL,
  is_ai_recommended BOOLEAN NOT NULL DEFAULT true,
  expected_orders INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','confirmed','completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_shifts_rest_date ON staff_shifts(restaurant_id, shift_date);

CREATE TABLE IF NOT EXISTS customer_reviews (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  order_id TEXT REFERENCES orders(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT 'Khách tại bàn',
  rating INT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL,
  sentiment_category TEXT NOT NULL DEFAULT 'food_quality' CHECK (sentiment_category IN ('food_quality','service_speed','space_attitude')),
  sentiment_score TEXT NOT NULL DEFAULT 'positive' CHECK (sentiment_score IN ('positive','neutral','negative')),
  branch_name TEXT NOT NULL DEFAULT 'CS1 Thủ Đức',
  ai_reply_suggestion TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reviews_rest ON customer_reviews(restaurant_id, created_at);

CREATE TABLE IF NOT EXISTS sop_knowledge (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS service_requests (
  id TEXT PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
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
CREATE UNIQUE INDEX IF NOT EXISTS uq_sr_active ON service_requests(table_id, request_type)
  WHERE status IN ('new','assigned','in_progress');

CREATE TABLE IF NOT EXISTS chat_sessions (
  id TEXT PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  table_id INT REFERENCES tables(id) ON DELETE SET NULL,
  customer_id INT REFERENCES users(id) ON DELETE SET NULL,
  guest_session_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES chat_sessions(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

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

CREATE TABLE IF NOT EXISTS selection_timings (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  guest_session_id TEXT NOT NULL,
  table_id INT REFERENCES tables(id) ON DELETE SET NULL,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ordered_at TIMESTAMPTZ,
  seconds INT,
  used_mia BOOLEAN NOT NULL DEFAULT false,
  is_demo BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS kpi_test_runs (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  kind TEXT NOT NULL CHECK (kind IN ('pricing','budget')),
  tested INT NOT NULL DEFAULT 0,
  passed INT NOT NULL DEFAULT 0,
  details JSONB
);

CREATE TABLE IF NOT EXISTS ba_proposals (
  id TEXT PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  type TEXT NOT NULL CHECK (type IN ('combo_reprice','combo_swap','promote_item','new_combo','review_cost','demote_item')),
  title TEXT NOT NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','applied','rejected','stale')),
  decided_at TIMESTAMPTZ,
  decided_by INT REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS staff_profiles (
  id SERIAL PRIMARY KEY,
  restaurant_id INT NOT NULL DEFAULT 1 REFERENCES restaurants(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  position TEXT NOT NULL DEFAULT 'floor' CHECK (position IN ('kitchen','sous_chef','floor','cashier','manager')),
  employment_type TEXT NOT NULL DEFAULT 'full_time' CHECK (employment_type IN ('full_time','part_time')),
  hourly_rate INT NOT NULL DEFAULT 32000,
  monthly_base INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','on_leave','inactive')),
  hired_date DATE NOT NULL DEFAULT CURRENT_DATE,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_profiles_rest ON staff_profiles(restaurant_id);

ALTER TABLE staff_shifts ADD COLUMN IF NOT EXISTS staff_profile_id INT;
ALTER TABLE staff_shifts ADD COLUMN IF NOT EXISTS hours NUMERIC(4,1) NOT NULL DEFAULT 4.5;
ALTER TABLE staff_shifts DROP CONSTRAINT IF EXISTS staff_shifts_status_check;
ALTER TABLE staff_shifts ADD CONSTRAINT staff_shifts_status_check CHECK (status IN ('scheduled','confirmed','completed','absent'));

ALTER TABLE customer_reviews ADD COLUMN IF NOT EXISTS owner_reply TEXT NOT NULL DEFAULT '';
ALTER TABLE customer_reviews ADD COLUMN IF NOT EXISTS resolved BOOLEAN NOT NULL DEFAULT false;
`;
