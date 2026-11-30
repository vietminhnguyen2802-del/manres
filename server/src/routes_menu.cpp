// Public menu, product details, server-side quotes, generated SVG tiles and uploaded images.
#include <filesystem>
#include <fstream>
#include <map>
#include <regex>

#include "app.hpp"
#include "http.hpp"
#include "orders.hpp"
#include "routes.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {

// items[] of {productId, quantity 1..99, note<=200}, 1..60 lines; prices in the request are ignored by design.
// Cost/profit columns are admin-only (AI Business Analyst); strip them from customer responses.
static void stripCost(Json::Value& p) {
  p.removeMember("cost_price");
  p.removeMember("cost_is_demo");
}

bool parseLines(const Json::Value& b, std::vector<CartLine>& out, std::vector<std::string>& errs) {
  const auto& items = b["items"];
  if (!items.isArray()) { errs.push_back("items: Expected array"); return false; }
  if (items.size() < 1 || items.size() > 60) { errs.push_back("items: Expected 1-60 items"); return false; }
  for (Json::ArrayIndex i = 0; i < items.size(); ++i) {
    Validator v(items[i]);
    auto pid = v.integer("productId", true, 1);
    auto qty = v.integer("quantity", true, 1, 99);
    auto note = v.str("note", {.max = 200});
    for (auto& e : v.errors) errs.push_back("items." + std::to_string(i) + "." + e);
    if (!v.ok()) return false;
    out.push_back({*pid, static_cast<int>(*qty), note});
  }
  return true;
}

void registerMenuRoutes() {
  app().registerHandler("/api/menu", [](const Req& req, Cb&& cb) {
    std::vector<std::string> where;
    Params ps;
    auto add = [&](const std::string& col, const std::string& op, Param v) { ps.push_back(std::move(v)); where.push_back(col + " " + op + " $" + std::to_string(ps.size())); };
    if (!query(req, "group").empty()) add("c.group_key", "=", query(req, "group"));
    if (!query(req, "category").empty()) add("c.slug", "=", query(req, "category"));
    if (!query(req, "q").empty()) {
      ps.emplace_back("%" + query(req, "q") + "%");
      auto n = std::to_string(ps.size());
      where.push_back("(p.name ILIKE $" + n + " OR p.name_en ILIKE $" + n + ")");
    }
    auto num = [](const std::string& s) { try { return std::stoll(s); } catch (...) { return 0LL; } };
    if (!query(req, "min").empty()) add("p.price", ">=", num(query(req, "min")));
    if (!query(req, "max").empty()) add("p.price", "<=", num(query(req, "max")));
    if (query(req, "best") == "1") where.push_back("p.is_best_seller");
    if (query(req, "veg") == "1") where.push_back("p.is_vegetarian");
    if (query(req, "spicy") == "1") where.push_back("p.spicy_level > 0");
    if (query(req, "spicy") == "0") where.push_back("p.spicy_level = 0");
    auto sort = query(req, "sort");
    std::string order = sort == "price_asc" ? "p.price ASC" : sort == "price_desc" ? "p.price DESC" : "p.popularity DESC";
    auto products = db().query("SELECT p.*, c.slug AS category_slug, c.name AS category_name, c.name_en AS category_name_en, c.group_key FROM products p JOIN categories c ON c.id=p.category_id " +
                                   (where.empty() ? "" : "WHERE " + join(where, " AND ")) + " ORDER BY " + order + ", p.id", ps);
    // Combo contents so combo cards can list what is included.
    std::vector<int64_t> comboIds;
    for (auto& p : products) if (p["kind"].asString() == "combo") comboIds.push_back(p["id"].asInt64());
    if (!comboIds.empty()) {
      Params cp;
      auto in = Database::inList(comboIds, cp);
      auto items = db().query("SELECT ci.combo_id, ci.quantity, p.id, p.name, p.name_en FROM combo_items ci JOIN products p ON p.id=ci.product_id WHERE ci.combo_id IN " + in + " ORDER BY ci.combo_id, p.id", cp);
      for (auto& p : products) {
        if (p["kind"].asString() != "combo") continue;
        Json::Value list(Json::arrayValue);
        for (auto& i : items) if (i["combo_id"].asInt64() == p["id"].asInt64()) list.append(i);
        p["combo_items"] = list;
      }
    }
    Json::Value out(Json::objectValue), pa(Json::arrayValue), ca(Json::arrayValue), pr(Json::arrayValue);
    for (auto& p : products) { stripCost(p); pa.append(p); }
    for (auto& c : db().query("SELECT * FROM categories ORDER BY sort_order")) ca.append(c);
    auto today = utcDate();
    for (auto& p : db().query("SELECT id,name,name_en,description,code,discount_type,discount_value,min_order,start_date,end_date FROM promotions WHERE is_active AND start_date<=$1 AND end_date>=$1 ORDER BY id", {today})) pr.append(p);
    out["products"] = pa;
    out["categories"] = ca;
    out["promotions"] = pr;
    cb(json(out));
  }, {Get});

  app().registerHandler("/api/products/{id}", [](const Req&, Cb&& cb, const std::string& idStr) {
    if (!fullMatch(idStr, "-?\\d{1,15}")) return cb(bad("not_found", 404));
    long long id = std::stoll(idStr);
    auto p = db().one("SELECT p.*, c.name AS category_name, c.name_en AS category_name_en, c.group_key FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=$1", {id});
    if (p.isNull()) return cb(bad("not_found", 404));
    Json::Value items(Json::arrayValue);
    for (auto& r : db().query("SELECT ci.quantity, p.id, p.name, p.name_en, p.price FROM combo_items ci JOIN products p ON p.id=ci.product_id WHERE ci.combo_id=$1", {id})) items.append(r);
    p["combo_items"] = items;
    stripCost(p);
    cb(json(p));
  }, {Get});

  app().registerHandler("/api/quote", [](const Req& req, Cb&& cb) {
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    std::vector<std::string> errs;
    std::vector<CartLine> lines;
    Validator v(*b);
    auto voucher = v.str("voucher", {.max = 30, .nullable = true});
    if (!v.ok() || !parseLines(*b, lines, errs)) { errs.insert(errs.end(), v.errors.begin(), v.errors.end()); return cb(validationFailed(errs)); }
    auto q = quote(lines, voucher);
    if (!q.error.empty()) {
      Json::Value e(Json::objectValue);
      e["productId"] = q.productId ? Json::Value(Json::Int64(*q.productId)) : Json::Value();
      return cb(bad(q.error, 409, e));
    }
    cb(json(q.json()));
  }, {Post});

  // Generated SVG food tile so every product has a working local image.
  app().registerHandler("/api/img/{slug}", [](const Req&, Cb&& cb, const std::string& slug) {
    static const std::map<std::string, std::array<std::string, 3>> PALETTE = {
        {"hotpot", {"#7f1d1d", "#E85D26", "🍲"}}, {"bbq", {"#3b1d0c", "#F5A623", "🥩"}}, {"side", {"#14532d", "#84cc16", "🥗"}},
        {"drink", {"#0c4a6e", "#38bdf8", "🥤"}}, {"combo", {"#581c87", "#E85D26", "🍱"}}};
    auto p = db().one("SELECT p.name,p.kind,c.group_key FROM products p JOIN categories c ON c.id=p.category_id WHERE p.slug=$1", {slug});
    auto group = p.isNull() ? "side" : p["group_key"].asString();
    auto it = PALETTE.find(group);
    const auto& pal = it == PALETTE.end() ? PALETTE.at("side") : it->second;
    std::string emo = !p.isNull() && p["kind"].asString() == "seafood" ? "🦐" : !p.isNull() && p["kind"].asString() == "dessert" ? "🍨" : pal[2];
    std::string name = p.isNull() ? slug : p["name"].asString();
    name.erase(std::remove_if(name.begin(), name.end(), [](char c) { return c == '<' || c == '>' || c == '&' || c == '"'; }), name.end());
    auto svg = "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 400 300\"><defs><linearGradient id=\"g\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\"><stop offset=\"0\" stop-color=\"" + pal[0] +
               "\"/><stop offset=\"1\" stop-color=\"" + pal[1] + "\"/></linearGradient></defs><rect width=\"400\" height=\"300\" fill=\"url(#g)\"/><circle cx=\"320\" cy=\"60\" r=\"90\" fill=\"#fff\" opacity=\".07\"/>"
               "<text x=\"200\" y=\"165\" font-size=\"96\" text-anchor=\"middle\">" + emo + "</text><text x=\"200\" y=\"250\" font-size=\"24\" font-family=\"sans-serif\" font-weight=\"700\" fill=\"#fff\" text-anchor=\"middle\">" + name + "</text></svg>";
    auto res = text(svg, 200, "image/svg+xml");
    res->addHeader("Cache-Control", "public, max-age=3600");
    cb(res);
  }, {Get});

  app().registerHandler("/api/uploads/{name}", [](const Req&, Cb&& cb, const std::string& name) {
    static const std::regex ok("^[a-f0-9-]{36}\\.(jpg|png|webp)$");
    if (!std::regex_match(name, ok)) return cb(text("not found", 404));
    auto path = std::filesystem::path(config().uploadDir) / name;
    std::ifstream f(path, std::ios::binary);
    if (!f) return cb(text("not found", 404));
    std::string data((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>());
    auto ext = path.extension().string();
    auto res = text(data, 200, ext == ".jpg" ? "image/jpeg" : ext == ".png" ? "image/png" : "image/webp");
    res->addHeader("Cache-Control", "public, max-age=86400");
    cb(res);
  }, {Get});
}

}  // namespace hb
