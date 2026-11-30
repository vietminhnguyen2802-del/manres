// /api/admin/*: analytics, menu/category/promotion CRUD, tables + QR + PIN, uploads, staff accounts, menu-card settings.
#include <filesystem>
#include <fstream>

#include "app.hpp"
#include "crypto.hpp"
#include "http.hpp"
#include "menu_card.hpp"
#include "qr.hpp"
#include "routes.hpp"
#include "text.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {
namespace {

#define ADMIN_ONLY(req)                                  \
  Res err_;                                              \
  if (!requireRole(req, {"admin"}, err_)) return cb(err_)

long long toId(const std::string& s) { try { return std::stoll(s); } catch (...) { return -1; } }

Json::Value okBody() { Json::Value v(Json::objectValue); v["ok"] = true; return v; }

Json::Value listOf(const std::string& key, const Rows& rows) {
  Json::Value out(Json::objectValue), a(Json::arrayValue);
  for (auto& r : rows) a.append(r);
  out[key] = a;
  return out;
}

const char* TABLE_NUM = "[A-Za-z0-9-]{1,10}";
const char* DATE = "\\d{4}-\\d{2}-\\d{2}";

// PromoInput: full promotion (create or replace).
struct Promo {
  std::string name, nameEn, description, type, start, end;
  std::optional<std::string> code;
  long long value = 0, minOrder = 0;
  bool active = true;
  std::optional<long long> maxUses;
};
std::optional<Promo> parsePromo(const Json::Value& b, std::vector<std::string>& errs) {
  Validator v(b);
  Promo p;
  auto name = v.str("name", {.required = true, .min = 1, .max = 120});
  auto en = v.str("name_en", {.max = 120});
  auto desc = v.str("description", {.max = 300});
  p.code = v.str("code", {.max = 30, .nullable = true, .pattern = "[A-Za-z0-9_-]*"});
  auto type = v.oneOf("discount_type", true, {"percent", "fixed"});
  auto value = v.integer("discount_value", true, 1, 100000000);
  auto minOrder = v.integer("min_order", false, 0);
  auto start = v.str("start_date", {.required = true, .pattern = DATE});
  auto end = v.str("end_date", {.required = true, .pattern = DATE});
  auto active = v.boolean("is_active", false);
  p.maxUses = v.integer("max_uses", false, 1, std::numeric_limits<long long>::max(), true);
  if (v.ok() && *end < *start) v.fail("end_date", "end_date before start_date");
  if (v.ok() && *type == "percent" && *value > 100) v.fail("discount_value", "percent > 100");
  if (!v.ok()) { errs = v.errors; return std::nullopt; }
  p.name = *name; p.nameEn = en.value_or(""); p.description = desc.value_or(""); p.type = *type; p.value = *value;
  p.minOrder = minOrder.value_or(0); p.start = *start; p.end = *end; p.active = active.value_or(true);
  return p;
}

// ProductPatch: every field optional and typed; unknown keys are ignored like zod's default strip.
struct ProductFields { std::vector<std::pair<std::string, Param>> set; };
bool parseProductFields(const Json::Value& b, ProductFields& f, std::vector<std::string>& errs) {
  Validator v(b);
  if (!v.isObject()) { errs = v.errors; return false; }
  auto addS = [&](const char* k, size_t min, size_t max) { if (auto s = v.str(k, {.min = min, .max = max})) f.set.emplace_back(k, *s); };
  auto addI = [&](const char* k, long long min, long long max) { if (auto i = v.integer(k, false, min, max)) f.set.emplace_back(k, *i); };
  auto addB = [&](const char* k) { if (auto x = v.boolean(k, false)) f.set.emplace_back(k, *x); };
  addI("category_id", 1, std::numeric_limits<long long>::max());
  addS("name", 1, 120); addS("name_en", 0, 120); addS("description", 0, 500); addS("description_en", 0, 500); addS("image_url", 0, 300);
  addI("price", 0, 100000000); addS("ingredients", 0, 500); addI("spicy_level", 0, 3);
  addB("is_vegetarian"); addB("is_available"); addB("is_best_seller"); addB("is_recommended");
  if (auto x = v.oneOf("protein", false, {"beef", "pork", "chicken", "seafood", "none"})) f.set.emplace_back("protein", *x);
  if (auto x = v.oneOf("kind", false, {"meat", "seafood", "veg", "hotpot", "side", "drink", "dessert", "combo"})) f.set.emplace_back("kind", *x);
  // Unit cost (nullable); a cost typed in by the admin is real, so it clears cost_is_demo.
  if (v.isObject() && v.raw().isMember("cost_price")) {  // explicit null clears the cost
    auto c = v.integer("cost_price", false, 0, 100000000, true);
    f.set.emplace_back("cost_price", c ? Param(*c) : Param());
    f.set.emplace_back("cost_is_demo", false);
  } else if (auto x = v.boolean("cost_is_demo", false)) {
    f.set.emplace_back("cost_is_demo", *x);
  }
  if (!v.ok()) { errs = v.errors; return false; }
  return true;
}
const Param* field(const ProductFields& f, const std::string& k) {
  for (auto& [n, p] : f.set) if (n == k) return &p;
  return nullptr;
}

}  // namespace

void registerAdminRoutes() {
  // ---- analytics ----
  app().registerHandler("/api/admin/analytics", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    long long days = 7;
    try { days = std::stoll(query(req, "days")); } catch (...) {}
    if (days <= 0) days = 7;
    days = std::min(90LL, std::max(1LL, days));
    auto& d = db();
    auto since = d.ago(static_cast<int>(days), "days");
    Json::Value out(Json::objectValue);
    out["days"] = Json::Int64(days);
    auto put = [&](const char* key, const Rows& rows) { Json::Value a(Json::arrayValue); for (auto& r : rows) a.append(r); out[key] = a; };
    if (d.pg()) {
      auto tzEnv = env("APP_TZ");
      std::string tz = fullMatch(tzEnv, "[A-Za-z_/]+") ? tzEnv : "Asia/Ho_Chi_Minh";
      auto L = "(created_at AT TIME ZONE '" + tz + "')";
      auto Lo = "(o.created_at AT TIME ZONE '" + tz + "')";
      (void)Lo;
      out["kpi"] = d.one("SELECT COALESCE(sum(total),0)::int AS revenue, count(*)::int AS orders, COALESCE(round(avg(total)),0)::int AS avg_order_value FROM orders WHERE status<>'cancelled' AND created_at > " + since);
      put("daily", d.query("SELECT to_char(" + L + "::date,'MM-DD') AS day, sum(total)::int AS revenue, count(*)::int AS orders FROM orders WHERE status<>'cancelled' AND created_at > " + since + " GROUP BY " + L + "::date ORDER BY " + L + "::date"));
      put("hours", d.query("SELECT EXTRACT(HOUR FROM " + L + ")::int AS hour, count(*)::int AS orders FROM orders WHERE status<>'cancelled' AND created_at > " + since + " GROUP BY 1 ORDER BY 1"));
      put("grill", d.query("SELECT to_char(" + L + "::date,'MM-DD') AS day, count(*)::int AS requests FROM service_requests WHERE request_type='grill_replacement' AND created_at > " + since + " GROUP BY " + L + "::date ORDER BY " + L + "::date"));
      out["response"] = d.one("SELECT COALESCE(round(avg(EXTRACT(EPOCH FROM (accepted_at-created_at))))::int,0) AS avg_response_seconds, count(*)::int AS requests FROM service_requests WHERE accepted_at IS NOT NULL AND created_at > " + since);
    } else {
      auto L = "datetime(created_at, '" + std::to_string(config().tzOffsetSeconds) + " seconds')";
      out["kpi"] = d.one("SELECT COALESCE(sum(total),0) AS revenue, count(*) AS orders, COALESCE(CAST(round(avg(total)) AS INTEGER),0) AS avg_order_value FROM orders WHERE status<>'cancelled' AND created_at > " + since);
      put("daily", d.query("SELECT strftime('%m-%d'," + L + ") AS day, sum(total) AS revenue, count(*) AS orders FROM orders WHERE status<>'cancelled' AND created_at > " + since + " GROUP BY date(" + L + ") ORDER BY date(" + L + ")"));
      put("hours", d.query("SELECT CAST(strftime('%H'," + L + ") AS INTEGER) AS hour, count(*) AS orders FROM orders WHERE status<>'cancelled' AND created_at > " + since + " GROUP BY 1 ORDER BY 1"));
      put("grill", d.query("SELECT strftime('%m-%d'," + L + ") AS day, count(*) AS requests FROM service_requests WHERE request_type='grill_replacement' AND created_at > " + since + " GROUP BY date(" + L + ") ORDER BY date(" + L + ")"));
      out["response"] = d.one("SELECT COALESCE(CAST(round(avg((julianday(accepted_at)-julianday(created_at))*86400)) AS INTEGER),0) AS avg_response_seconds, count(*) AS requests FROM service_requests WHERE accepted_at IS NOT NULL AND created_at > " + since);
    }
    put("best", d.query("SELECT oi.name, sum(oi.quantity) AS qty, sum(oi.quantity*oi.unit_price) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' AND o.created_at > " + since + " GROUP BY oi.name ORDER BY qty DESC LIMIT 8"));
    put("byCat", d.query("SELECT CASE oi.category_group WHEN 'hotpot' THEN 'Hotpot' WHEN 'bbq' THEN 'BBQ' WHEN 'side' THEN 'Sides' WHEN 'drink' THEN 'Drinks' WHEN 'combo' THEN 'Combo' ELSE 'Other' END AS category, "
                         "sum(oi.quantity*oi.unit_price) AS revenue FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE o.status<>'cancelled' AND o.created_at > " + since + " GROUP BY 1 ORDER BY 2 DESC"));
    cb(json(out));
  }, {Get});

  // ---- categories ----
  app().registerHandler("/api/admin/categories", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    cb(json(listOf("categories", db().query("SELECT * FROM categories ORDER BY sort_order,id"))));
  }, {Get});
  app().registerHandler("/api/admin/categories", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto name = v.str("name", {.required = true, .min = 1, .max = 80});
    auto en = v.str("name_en", {.max = 80});
    auto group = v.oneOf("group_key", true, {"hotpot", "bbq", "side", "drink", "combo"});
    auto desc = v.str("description", {.max = 200, .nullable = true});
    auto sort = v.integer("sort_order", false);
    if (!v.ok()) return cb(validationFailed(v.errors));
    try {
      auto c = db().one("INSERT INTO categories(slug,group_key,name,name_en,description,sort_order) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
                        {slugify(*name), *group, *name, en && !en->empty() ? *en : *name, desc, sort.value_or(0)});
      cb(json(c, 201));
    } catch (const DbError&) { cb(bad("conflict", 409)); }
  }, {Post});
  app().registerHandler("/api/admin/categories/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto name = v.str("name", {.required = true, .min = 1, .max = 80});
    auto en = v.str("name_en", {.max = 80});
    auto desc = v.str("description", {.max = 200, .nullable = true});
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto c = db().one("UPDATE categories SET name=$2,name_en=COALESCE(NULLIF($3,''),$2),description=$4 WHERE id=$1 RETURNING *", {toId(id), *name, en.value_or(""), desc});
    cb(c.isNull() ? bad("not_found", 404) : json(c));
  }, {Put});
  app().registerHandler("/api/admin/categories/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    if (!db().one("SELECT 1 AS x FROM products WHERE category_id=$1 LIMIT 1", {toId(id)}).isNull()) return cb(bad("category_not_empty", 409));
    auto r = db().query("DELETE FROM categories WHERE id=$1 RETURNING id", {toId(id)});
    cb(r.empty() ? bad("not_found", 404) : json(okBody()));
  }, {Delete});

  // ---- products ----
  app().registerHandler("/api/admin/products", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    cb(json(listOf("products", db().query("SELECT p.*, c.name AS category_name FROM products p JOIN categories c ON c.id=p.category_id ORDER BY p.id"))));
  }, {Get});
  app().registerHandler("/api/admin/products", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    ProductFields f;
    std::vector<std::string> errs;
    Validator sv(*b);
    auto slugIn = sv.str("slug", {.max = 80});
    if (!parseProductFields(*b, f, errs) || !sv.ok()) { errs.insert(errs.end(), sv.errors.begin(), sv.errors.end()); return cb(validationFailed(errs)); }
    auto name = field(f, "name"), price = field(f, "price"), cat = field(f, "category_id");
    if (!name || !price || !cat) return cb(validationFailed({": name, price, category_id required"}));
    auto str = [&](const char* k, const std::string& def) { auto p = field(f, k); return p ? p->s : def; };
    auto boolv = [&](const char* k, bool def) { auto p = field(f, k); return p ? p->b : def; };
    auto intv = [&](const char* k, long long def) { auto p = field(f, k); return p ? p->i : def; };
    auto slug = slugIn && !slugIn->empty() ? *slugIn : slugify(name->s) + "-" + base36(randomU64()).substr(0, 3);
    auto en = str("name_en", ""), desc = str("description", ""), descEn = str("description_en", ""), img = str("image_url", "");
    try {
      auto cost = field(f, "cost_price");
      auto p = db().one("INSERT INTO products(category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,spicy_level,is_vegetarian,is_available,is_best_seller,is_recommended,protein,kind,cost_price,cost_is_demo) "
                        "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *",
                        {cat->i, slug, name->s, en.empty() ? name->s : en, desc, descEn.empty() ? desc : descEn, img.empty() ? "/api/img/" + slug : img, price->i, str("ingredients", ""),
                         intv("spicy_level", 0), boolv("is_vegetarian", false), boolv("is_available", true), boolv("is_best_seller", false), boolv("is_recommended", false),
                         str("protein", "none"), str("kind", "side"), cost ? *cost : Param(), boolv("cost_is_demo", false)});
      cb(json(p, 201));
    } catch (const DbError& e) { cb(bad(e.isForeignKey() ? "category_not_found" : "conflict", 409)); }
  }, {Post});
  // Partial update so toggles (availability, best seller) can send just their field.
  app().registerHandler("/api/admin/products/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    ProductFields f;
    std::vector<std::string> errs;
    if (!parseProductFields(*b, f, errs)) return cb(validationFailed(errs));
    if (f.set.empty()) return cb(bad("nothing_to_update", 422));
    Params ps{toId(id)};
    std::vector<std::string> sets;
    for (auto& [k, p] : f.set) { ps.push_back(p); sets.push_back(k + "=$" + std::to_string(ps.size())); }
    try {
      auto p = db().one("UPDATE products SET " + join(sets, ",") + ", updated_at=now() WHERE id=$1 RETURNING *", ps);
      cb(p.isNull() ? bad("not_found", 404) : json(p));
    } catch (const DbError&) { cb(bad("conflict", 409)); }
  }, {Put});
  app().registerHandler("/api/admin/products/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto r = db().query("DELETE FROM products WHERE id=$1 RETURNING id", {toId(id)});
    cb(r.empty() ? bad("not_found", 404) : json(okBody()));
  }, {Delete});

  // ---- promotions ----
  app().registerHandler("/api/admin/promotions", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    cb(json(listOf("promotions", db().query("SELECT * FROM promotions ORDER BY id DESC"))));
  }, {Get});
  app().registerHandler("/api/admin/promotions", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    std::vector<std::string> errs;
    auto p = parsePromo(*b, errs);
    if (!p) return cb(validationFailed(errs));
    try {
      auto row = db().one("INSERT INTO promotions(name,name_en,description,code,discount_type,discount_value,min_order,start_date,end_date,is_active,max_uses) VALUES($1,$2,$3,NULLIF($4,''),$5,$6,$7,$8,$9,$10,$11) RETURNING *",
                          {p->name, p->nameEn.empty() ? p->name : p->nameEn, p->description, p->code, p->type, p->value, p->minOrder, p->start, p->end, p->active, p->maxUses});
      cb(json(row, 201));
    } catch (const DbError&) { cb(bad("code_exists", 409)); }
  }, {Post});
  // A bare {is_active} toggle is allowed; anything else must be a full valid promotion.
  app().registerHandler("/api/admin/promotions/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (b && b->isObject() && b->size() == 1 && (*b)["is_active"].isBool()) {
      auto row = db().one("UPDATE promotions SET is_active=$2 WHERE id=$1 RETURNING *", {toId(id), (*b)["is_active"].asBool()});
      return cb(row.isNull() ? bad("not_found", 404) : json(row));
    }
    std::vector<std::string> errs;
    auto p = b ? parsePromo(*b, errs) : std::nullopt;
    if (!p) return cb(bad("validation_failed", 422));
    try {
      auto row = db().one("UPDATE promotions SET name=$2,name_en=$3,description=$4,code=NULLIF($5,''),discount_type=$6,discount_value=$7,min_order=$8,start_date=$9,end_date=$10,is_active=$11,max_uses=$12 WHERE id=$1 RETURNING *",
                          {toId(id), p->name, p->nameEn.empty() ? p->name : p->nameEn, p->description, p->code, p->type, p->value, p->minOrder, p->start, p->end, p->active, p->maxUses});
      cb(row.isNull() ? bad("not_found", 404) : json(row));
    } catch (const DbError&) { cb(bad("code_exists", 409)); }
  }, {Put});
  app().registerHandler("/api/admin/promotions/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto r = db().query("DELETE FROM promotions WHERE id=$1 RETURNING id", {toId(id)});
    cb(r.empty() ? bad("not_found", 404) : json(okBody()));
  }, {Delete});

  // ---- menu-card settings ----
  app().registerHandler("/api/admin/settings/menu-card", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto row = db().one("SELECT value FROM settings WHERE key=$1", {"menu_card"});
    Json::Value saved;
    if (!row.isNull()) if (auto j = parseJson(row["value"].asString())) saved = *j;
    Json::Value out(Json::objectValue);
    out["config"] = normalizeMenuCard(saved);
    out["saved"] = !row.isNull();
    out["defaults"] = defaultMenuCard();
    cb(json(out));
  }, {Get});
  app().registerHandler("/api/admin/settings/menu-card", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    if (req->getBody().size() > 16000) return cb(bad("too_large", 413));
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    std::vector<std::string> errs;
    auto cfg = validateMenuCard(*b, errs);
    if (!cfg) return cb(validationFailed(errs));
    db().query("INSERT INTO settings(key,value) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value", {"menu_card", toJson(*cfg)});
    Json::Value out(Json::objectValue);
    out["config"] = *cfg;
    out["saved"] = true;
    cb(json(out));
  }, {Put});
  // Restore defaults by removing the stored row.
  app().registerHandler("/api/admin/settings/menu-card", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    db().query("DELETE FROM settings WHERE key=$1", {"menu_card"});
    Json::Value out(Json::objectValue);
    out["config"] = defaultMenuCard();
    out["saved"] = false;
    cb(json(out));
  }, {Delete});

  // ---- tables ----
  app().registerHandler("/api/admin/tables", [](const Req& req, Cb&& cb) {
    Res err;
    if (!requireRole(req, {"admin", "staff"}, err)) return cb(err);
    cb(json(listOf("tables", db().query("SELECT t.id,t.table_number,t.capacity,t.status,t.pin, "
                                         "EXISTS(SELECT 1 FROM orders o WHERE o.table_id=t.id AND o.status NOT IN ('completed','cancelled')) AS occupied, "
                                         "(SELECT count(*) FROM orders o WHERE o.table_id=t.id AND o.status NOT IN ('completed','cancelled')) AS open_orders, "
                                         "(SELECT count(*) FROM service_requests s WHERE s.table_id=t.id AND s.status IN ('new','assigned','in_progress')) AS open_requests "
                                         "FROM tables t ORDER BY t.table_number"))));
  }, {Get});
  app().registerHandler("/api/admin/tables", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto num = v.str("table_number", {.required = true, .pattern = TABLE_NUM});
    auto cap = v.integer("capacity", false, 1, 50);
    if (!v.ok()) return cb(validationFailed(v.errors));
    try {
      auto t = db().one("INSERT INTO tables(table_number,capacity,qr_key) VALUES($1,$2,$3) RETURNING id,table_number,capacity,status", {upper(*num), cap.value_or(4), randomHex(4)});
      cb(json(t, 201));
    } catch (const DbError&) { cb(bad("table_exists", 409)); }
  }, {Post});
  // All active tables' QR codes for the printable sheet.
  app().registerHandler("/api/admin/tables/qr", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto oi = qrOriginInfo(req);
    auto& origin = oi.origin;
    Json::Value tables(Json::arrayValue);
    for (auto& t : db().query("SELECT id,table_number,capacity,qr_key,pin FROM tables WHERE status='active' ORDER BY table_number")) {
      auto q = tableQr(origin, t);
      q["capacity"] = t["capacity"];
      db().query("UPDATE tables SET qr_code=$2 WHERE id=$1", {t["id"].asInt64(), q["url"].asString()});
      tables.append(q);
    }
    Json::Value out(Json::objectValue);
    addOriginMeta(out, oi);
    out["appUrlSet"] = envSet("APP_URL");
    out["tables"] = tables;
    cb(json(out));
  }, {Get});
  app().registerHandler("/api/admin/tables/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto num = v.str("table_number", {.required = true, .pattern = TABLE_NUM});
    auto cap = v.integer("capacity", true, 1, 50);
    auto status = v.present("status") ? v.oneOf("status", true, {"active", "disabled"}) : std::optional<std::string>("active");
    if (!v.ok()) return cb(validationFailed(v.errors));
    try {
      auto t = db().one("UPDATE tables SET table_number=$2,capacity=$3,status=$4 WHERE id=$1 RETURNING id,table_number,capacity,status", {toId(id), upper(*num), *cap, *status});
      cb(t.isNull() ? bad("not_found", 404) : json(t));
    } catch (const DbError&) { cb(bad("table_exists", 409)); }
  }, {Put});
  app().registerHandler("/api/admin/tables/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto r = db().query("DELETE FROM tables WHERE id=$1 RETURNING id", {toId(id)});
    cb(r.empty() ? bad("not_found", 404) : json(okBody()));
  }, {Delete});
  app().registerHandler("/api/admin/tables/{id}/qr", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto t = db().one("SELECT table_number,qr_key,pin FROM tables WHERE id=$1", {toId(id)});
    if (t.isNull()) return cb(bad("not_found", 404));
    auto oi = qrOriginInfo(req);
    auto q = tableQr(oi.origin, t);
    db().query("UPDATE tables SET qr_code=$2 WHERE id=$1", {toId(id), q["url"].asString()});
    addOriginMeta(q, oi);
    cb(json(q));
  }, {Get});
  // Rotate a table's 6-digit code (reprint that table's card afterwards).
  app().registerHandler("/api/admin/tables/{id}/pin", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto pin = padStart(std::to_string(randomInt(0, 1000000)), 6, '0');
    auto t = db().one("UPDATE tables SET pin=$2 WHERE id=$1 RETURNING id,table_number,pin", {toId(id), pin});
    cb(t.isNull() ? bad("not_found", 404) : json(t));
  }, {Post});

  // ---- uploads (local disk under UPLOAD_DIR) ----
  app().registerHandler("/api/admin/upload", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    MultiPartParser mp;
    if (mp.parse(req) != 0) return cb(bad("file_required", 422));
    const HttpFile* f = nullptr;
    for (auto& x : mp.getFiles()) if (x.getItemName() == "file") { f = &x; break; }
    if (!f) return cb(bad("file_required", 422));
    std::string ext;
    switch (f->getContentType()) {
      case CT_IMAGE_JPG: ext = ".jpg"; break;
      case CT_IMAGE_PNG: ext = ".png"; break;
      case CT_IMAGE_WEBP: ext = ".webp"; break;
      default: return cb(bad("unsupported_type", 415));
    }
    if (f->fileLength() > 3 * 1024 * 1024) return cb(bad("file_too_large", 413));
    auto name = uuid4() + ext;
    std::filesystem::create_directories(config().uploadDir);
    std::ofstream(std::filesystem::path(config().uploadDir) / name, std::ios::binary).write(f->fileData(), static_cast<std::streamsize>(f->fileLength()));
    Json::Value out(Json::objectValue);
    out["url"] = "/api/uploads/" + name;
    cb(json(out, 201));
  }, {Post});

  // ---- staff accounts ----
  app().registerHandler("/api/admin/users", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    cb(json(listOf("users", db().query("SELECT id,name,email,role,is_active,created_at FROM users WHERE role IN ('staff','admin') ORDER BY role, id"))));
  }, {Get});
  // Admins create staff accounts only; admin accounts are not created from the UI.
  app().registerHandler("/api/admin/users", [](const Req& req, Cb&& cb) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto name = v.str("name", {.required = true, .min = 1, .max = 80, .trim = true});
    auto email = v.email("email", true);
    auto pw = v.str("password", {.required = true, .min = 8, .max = 100});
    if (!v.ok()) return cb(validationFailed(v.errors));
    if (!db().one("SELECT 1 AS x FROM users WHERE lower(email)=lower($1)", {*email}).isNull()) return cb(bad("email_taken", 409));
    auto row = db().one("INSERT INTO users(name,email,password_hash,role) VALUES($1,$2,$3,'staff') RETURNING id,name,email,role,is_active", {*name, *email, bcryptHash(*pw, 10)});
    Json::Value out(Json::objectValue);
    out["user"] = row;
    cb(json(out, 201));
  }, {Post});
  // Lock/unlock a staff account and/or reset its password (old sessions are signed out). Admin accounts cannot be changed here.
  app().registerHandler("/api/admin/users/{id}", [](const Req& req, Cb&& cb, const std::string& id) {
    ADMIN_ONLY(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto active = v.boolean("is_active", false);
    auto pw = v.str("password", {.min = 8, .max = 100});
    if (v.ok() && !active && !pw) v.fail("", "nothing to change");
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto t = db().one("SELECT id, role FROM users WHERE id=$1", {toId(id)});
    if (t.isNull()) return cb(bad("not_found", 404));
    if (t["role"].asString() != "staff") return cb(bad("only_staff_can_be_changed", 403));
    if (active) db().query("UPDATE users SET is_active=$2 WHERE id=$1", {toId(id), *active});
    if (pw) db().query("UPDATE users SET password_hash=$2, token_version=token_version+1 WHERE id=$1", {toId(id), bcryptHash(*pw, 10)});
    Json::Value out(Json::objectValue);
    out["user"] = db().one("SELECT id,name,email,role,is_active FROM users WHERE id=$1", {toId(id)});
    cb(json(out));
  }, {Patch});
}

}  // namespace hb
