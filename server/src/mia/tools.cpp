// Mia's tools (port of src/lib/chat/tools.ts). Side-effect tools only record pending actions the guest confirms.
#include <algorithm>
#include <cmath>

#include "../util.hpp"
#include "mia.hpp"

namespace hb::mia {
namespace {

long long asInt(const Json::Value& v, long long def = 0) {
  if (v.isIntegral()) return v.asInt64();
  if (v.isDouble()) return static_cast<long long>(v.asDouble());
  if (v.isBool()) return v.asBool() ? 1 : 0;
  if (v.isString()) { try { return std::stoll(v.asString()); } catch (...) { return def; } }
  return def;
}
double asNum(const Json::Value& v) {
  if (v.isNumeric()) return v.asDouble();
  if (v.isString()) { try { return std::stod(v.asString()); } catch (...) { return NAN; } }
  return NAN;
}
std::string asStr(const Json::Value& v) {
  if (v.isString()) return v.asString();
  if (v.isIntegral()) return std::to_string(v.asInt64());
  return "";
}

Json::Value labelJson(const Label& l) {
  Json::Value o;
  o["vi"] = l.vi;
  o["en"] = l.en;
  return o;
}

Json::Value slim(const Product& p) {
  Json::Value o;
  o["id"] = Json::Int64(p.id);
  o["name"] = p.name;
  o["name_en"] = p.name_en;
  o["price_vnd"] = Json::Int64(p.price);
  o["category"] = p.category;
  o["spicy_level"] = p.spicy_level;
  o["vegetarian"] = p.is_vegetarian;
  o["available"] = p.is_available;
  o["best_seller"] = p.is_best_seller;
  return o;
}

Json::Value& pendingList(Json::Value& out) {
  if (!out.isMember("pending")) out["pending"] = Json::Value(Json::arrayValue);
  return out["pending"];
}

// Same table-id guard as the TS tools: a tool can never address another table.
bool foreignTable(const Ctx& c, const Json::Value& a) {
  if (!a.isObject() || !a.isMember("table_id") || a["table_id"].isNull()) return false;
  auto t = upper(asStr(a["table_id"]));
  return t != std::to_string(*c.in.guest.tableId) && t != c.in.guest.tableNumber.value_or("");
}

Prefs prefsFrom(const Json::Value& v) {
  Prefs p;
  if (!v.isObject()) return p;
  if (v["mode"].isString()) p.mode = v["mode"].asString();
  p.noSpicy = v["noSpicy"].asBool();
  p.vegetarian = v["vegetarian"].asBool();
  for (auto& x : v["excludeProteins"]) if (x.isString()) p.excludeProteins.push_back(x.asString());
  for (auto& x : v["preferProteins"]) if (x.isString()) p.preferProteins.push_back(x.asString());
  for (auto& x : v["excludeIds"]) p.excludeIds.push_back(asInt(x));
  for (auto& x : v["mustInclude"]) p.mustInclude.push_back(asInt(x));
  return p;
}

std::vector<Prod> prods(const std::vector<Product>& menu) {
  std::vector<Prod> v;
  v.reserve(menu.size());
  for (auto& p : menu) v.push_back(p.prod());
  return v;
}

}  // namespace

const std::vector<std::string> kRequestTypes = {"grill_replacement", "charcoal", "utensils", "water", "staff", "bill"};

Label requestLabel(const std::string& type) {
  if (type == "grill_replacement") return {"thay vỉ nướng", "grill plate replacement"};
  if (type == "charcoal") return {"thêm than / chỉnh bếp", "new charcoal / grill adjustment"};
  if (type == "utensils") return {"thêm dụng cụ ăn", "extra utensils"};
  if (type == "water") return {"thêm nước", "water"};
  if (type == "staff") return {"gọi nhân viên hỗ trợ", "staff assistance"};
  if (type == "bill") return {"thanh toán", "the bill"};
  return {type, type};
}

Json::Value Product::json() const {
  Json::Value o;
  o["id"] = Json::Int64(id);
  o["slug"] = slug;
  o["name"] = name;
  o["name_en"] = name_en;
  o["description"] = description;
  o["ingredients"] = ingredients;
  o["price"] = Json::Int64(price);
  o["kind"] = kind;
  o["protein"] = protein;
  o["spicy_level"] = spicy_level;
  o["is_vegetarian"] = is_vegetarian;
  o["is_available"] = is_available;
  o["is_best_seller"] = is_best_seller;
  o["popularity"] = popularity;
  o["image_url"] = image_url.empty() ? Json::Value() : Json::Value(image_url);
  o["serves"] = serves ? Json::Value(*serves) : Json::Value();
  o["category"] = category;
  o["group_key"] = group_key;
  return o;
}

Prod Product::prod() const {
  Prod p;
  p.id = id;
  p.name = name;
  p.name_en = name_en;
  p.kind = kind;
  p.protein = protein;
  p.image_url = image_url;
  p.slug = slug;
  p.price = price;
  p.spicy_level = spicy_level;
  p.is_vegetarian = is_vegetarian;
  p.is_available = is_available;
  p.is_best_seller = is_best_seller;
  p.popularity = popularity;
  return p;
}

Product Product::fromJson(const Json::Value& r) {
  Product p;
  auto s = [&](const char* k) { return r[k].isString() ? r[k].asString() : std::string(); };
  auto b = [&](const char* k) { const auto& v = r[k]; return v.isBool() ? v.asBool() : asInt(v) != 0; };
  p.id = asInt(r["id"]);
  p.slug = s("slug");
  p.name = s("name");
  p.name_en = s("name_en");
  p.description = s("description");
  p.ingredients = s("ingredients");
  p.category = s("category");
  p.group_key = s("group_key");
  p.kind = s("kind");
  p.protein = s("protein");
  p.image_url = s("image_url");
  p.price = asInt(r["price"]);
  p.spicy_level = static_cast<int>(asInt(r["spicy_level"]));
  p.popularity = static_cast<int>(asInt(r["popularity"]));
  p.is_vegetarian = b("is_vegetarian");
  p.is_available = r.isMember("is_available") ? b("is_available") : true;
  p.is_best_seller = b("is_best_seller");
  if (!r["serves"].isNull() && r.isMember("serves")) p.serves = static_cast<int>(asInt(r["serves"]));
  return p;
}

const std::vector<Product>& Ctx::menu() const {
  if (!cache) cache = in.hooks.loadMenu ? in.hooks.loadMenu() : std::vector<Product>{};
  return *cache;
}

Json::Value planView(const Plan& p) {
  Json::Value o;
  o["label"] = labelJson(p.label);
  o["total"] = Json::Int64(p.total);
  o["budget"] = Json::Int64(p.budget);
  o["remaining"] = Json::Int64(p.remaining);
  Json::Value items(Json::arrayValue);
  for (auto& i : p.items) {
    Json::Value it;
    it["productId"] = Json::Int64(i.product.id);
    it["name"] = i.product.name;
    it["name_en"] = i.product.name_en;
    it["price"] = Json::Int64(i.product.price);
    it["image_url"] = i.product.image_url.empty() ? Json::Value() : Json::Value(i.product.image_url);
    it["quantity"] = i.quantity;
    it["reason"] = labelJson(i.reason);
    items.append(it);
  }
  o["items"] = items;
  return o;
}

Json::Value runTool(Ctx& c, const std::string& name, const Json::Value& a, bool* unknown) {
  if (unknown) *unknown = false;
  const auto& g = c.in.guest;
  Json::Value r;
  if (name == "get_menu" || name == "get_available_products") {
    r["currency"] = "VND";
    Json::Value list(Json::arrayValue);
    for (auto& p : c.menu()) if (name == "get_menu" || p.is_available) list.append(slim(p));
    r["products"] = list;
    return r;
  }
  if (name == "get_product_details") {
    auto id = asInt(a["product_id"], -1);
    for (auto& p : c.menu()) {
      if (p.id != id) continue;
      r = slim(p);
      r["description"] = p.description;
      r["ingredients"] = p.ingredients;
      return r;
    }
    r["error"] = "product_not_found";
    return r;
  }
  if (name == "get_promotions") {
    r["promotions"] = c.in.hooks.promotions ? c.in.hooks.promotions() : Json::Value(Json::arrayValue);
    if (!r["promotions"].isArray()) r["promotions"] = Json::Value(Json::arrayValue);
    return r;
  }
  if (name == "calculate_meal_budget" || name == "recommend_meal") {
    double people = asNum(a["people"]), budget = asNum(a["budget"]);
    if (!(people >= 1 && people <= 50) || !(budget > 0 && budget <= 1e9)) { r["error"] = "invalid_arguments"; return r; }
    auto res = recommendMeal(prods(c.menu()), static_cast<int>(people), static_cast<long long>(budget), prefsFrom(a["preferences"]));
    r["feasible"] = res.feasible;
    r["per_person_vnd"] = Json::Int64(res.perPerson);
    if (!res.feasible) { r["minimum_needed_vnd"] = Json::Int64(res.minimum); return r; }
    if (name == "calculate_meal_budget") {
      long long low = res.plans.empty() ? 0 : res.plans[0].total;
      for (auto& p : res.plans) low = std::min(low, p.total);
      r["cheapest_plan_total_vnd"] = Json::Int64(low);
      return r;
    }
    r.removeMember("per_person_vnd");
    Json::Value plan;
    plan["people"] = static_cast<int>(people);
    plan["plans"] = Json::Value(Json::arrayValue);
    Json::Value plans(Json::arrayValue);
    for (auto& p : res.plans) {
      plan["plans"].append(planView(p));
      Json::Value o;
      o["label"] = labelJson(p.label);
      o["total_vnd"] = Json::Int64(p.total);
      o["remaining_vnd"] = Json::Int64(p.remaining);
      Json::Value items(Json::arrayValue);
      for (auto& i : p.items) {
        Json::Value it;
        it["id"] = Json::Int64(i.product.id);
        it["name"] = i.product.name;
        it["quantity"] = i.quantity;
        it["unit_price_vnd"] = Json::Int64(i.product.price);
        it["reason"] = labelJson(i.reason);
        items.append(it);
      }
      o["items"] = items;
      plans.append(o);
    }
    c.out["plan"] = plan;
    const auto& first = res.plans.front();
    Json::Value b;
    b["budget"] = Json::Int64(first.budget);
    b["total"] = Json::Int64(first.total);
    b["remaining"] = Json::Int64(first.remaining);
    c.out["budget"] = b;
    r["plans"] = plans;
    return r;
  }
  if (name == "add_items_to_cart") {
    std::vector<QuoteLine> lines;
    bool ok = a["items"].isArray() && !a["items"].empty();
    if (ok)
      for (auto& i : a["items"]) {
        double q = std::floor(asNum(i["quantity"]));
        if (!(q >= 1 && q <= 99)) { ok = false; break; }
        lines.push_back({asInt(i["product_id"]), static_cast<int>(q)});
      }
    if (!ok || !c.in.hooks.quote || !c.in.hooks.createPending) { r["error"] = "invalid_items"; return r; }
    auto qt = c.in.hooks.quote(lines, std::nullopt);
    if (!qt.error.empty()) {
      r["error"] = qt.error;
      r["product_id"] = qt.productId ? Json::Value(Json::Int64(*qt.productId)) : Json::Value();
      return r;
    }
    Json::Value payload;
    payload["items"] = Json::Value(Json::arrayValue);
    for (auto& l : lines) {
      Json::Value it;
      it["productId"] = Json::Int64(l.productId);
      it["quantity"] = l.quantity;
      payload["items"].append(it);
    }
    auto id = c.in.hooks.createPending("add_to_cart", payload);
    Json::Value items(Json::arrayValue);
    for (auto& l : qt.lines) {
      Json::Value it;
      it["productId"] = l["productId"];
      it["name"] = l["name"];
      it["quantity"] = l["quantity"];
      it["unitPrice"] = l["unitPrice"];
      items.append(it);
    }
    Json::Value info;
    info["id"] = id;
    info["type"] = "add_to_cart";
    info["summary"]["vi"] = "Thêm " + std::to_string(items.size()) + " món vào giỏ";
    info["summary"]["en"] = "Add " + std::to_string(items.size()) + " items to cart";
    info["items"] = items;
    info["total"] = Json::Int64(qt.subtotal);
    pendingList(c.out).append(info);
    r["status"] = "awaiting_customer_confirmation";
    r["pending_action_id"] = id;
    r["subtotal_vnd"] = Json::Int64(qt.subtotal);
    return r;
  }
  if (name == "get_current_order") {
    if (!g.tableId) { r["error"] = "no_table_session"; return r; }
    if (foreignTable(c, a)) { r["error"] = "access_denied"; return r; }
    r["table"] = g.tableNumber.value_or("");
    r["orders"] = c.in.hooks.ownOrders ? c.in.hooks.ownOrders() : Json::Value(Json::arrayValue);
    if (!r["orders"].isArray()) r["orders"] = Json::Value(Json::arrayValue);
    return r;
  }
  if (name == "create_service_request") {
    if (!g.tableId) { r["error"] = "no_table_session"; return r; }
    if (foreignTable(c, a)) { r["error"] = "access_denied"; return r; }
    auto type = asStr(a["request_type"]);
    if (std::find(kRequestTypes.begin(), kRequestTypes.end(), type) == kRequestTypes.end() || !c.in.hooks.createPending) {
      r["error"] = "invalid_request_type";
      return r;
    }
    Json::Value payload;
    payload["request_type"] = type;
    auto id = c.in.hooks.createPending("service_request", payload);
    auto l = requestLabel(type);
    auto tn = g.tableNumber.value_or("");
    Json::Value info;
    info["id"] = id;
    info["type"] = "service_request";
    info["summary"]["vi"] = "Gửi yêu cầu " + l.vi + " cho bàn " + tn;
    info["summary"]["en"] = "Send " + l.en + " request for table " + tn;
    pendingList(c.out).append(info);
    r["status"] = "awaiting_customer_confirmation";
    r["pending_action_id"] = id;
    return r;
  }
  if (name == "get_order_status") {
    auto o = c.in.hooks.orderStatus ? c.in.hooks.orderStatus(asStr(a["order_id"])) : Json::Value();
    if (o.isNull()) { r["error"] = "order_not_found"; return r; }
    return o;
  }
  if (unknown) *unknown = true;
  r["error"] = "unknown_tool";
  return r;
}

}  // namespace hb::mia
