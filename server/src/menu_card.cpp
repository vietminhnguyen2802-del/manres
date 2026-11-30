#include "menu_card.hpp"

#include <set>

#include "text.hpp"
#include "util.hpp"
#include "validate.hpp"

namespace hb {

static const char* SLUG = "[a-z0-9-]{1,60}";

Json::Value defaultMenuCard() {
  auto j = parseJson(R"({
    "theme": "charcoal", "heroSlug": "suon-bo", "title": "LỬA HỒNG", "subtitle": "HOTPOT & BBQ",
    "tagline": "Lẩu & nướng chuẩn vị Hàn, gọi món ngay tại bàn", "footer": "Hỏi trợ lý Mia · Thay vỉ nướng một chạm",
    "groups": [{"key":"hotpot","label":"Lẩu","limit":6},{"key":"grill","label":"Nướng","limit":8},
               {"key":"combo","label":"Combo & Set","limit":5},{"key":"side","label":"Ăn kèm","limit":5}],
    "exclude": [], "circles": ["lau-kim-chi","ba-chi-bo-my","tom-nuong"], "showDesc": true, "showPin": true })");
  return *j;
}

std::optional<Json::Value> validateMenuCard(const Json::Value& v, std::vector<std::string>& errors) {
  static const std::set<std::string> KEYS = {"theme", "heroSlug", "title", "subtitle", "tagline", "footer", "groups", "exclude", "circles", "showDesc", "showPin"};
  static const std::set<std::string> GROUPS = {"hotpot", "grill", "combo", "side", "drinks", "dessert"};
  Validator val(v);
  if (!val.isObject()) { errors = val.errors; return std::nullopt; }
  for (auto& k : v.getMemberNames()) if (!KEYS.count(k)) val.fail(k, "Unrecognized key");
  Json::Value out(Json::objectValue);
  if (auto t = val.oneOf("theme", true, {"charcoal", "ember", "light"})) out["theme"] = *t;
  if (auto s = val.str("heroSlug", {.required = true, .pattern = SLUG})) out["heroSlug"] = *s;
  if (auto s = val.str("title", {.required = true, .min = 1, .max = 24, .trim = true})) out["title"] = *s;
  if (auto s = val.str("subtitle", {.required = true, .max = 32, .trim = true})) out["subtitle"] = *s;
  if (auto s = val.str("tagline", {.required = true, .max = 80, .trim = true})) out["tagline"] = *s;
  if (auto s = val.str("footer", {.required = true, .max = 80, .trim = true})) out["footer"] = *s;
  if (auto b = val.boolean("showDesc", true)) out["showDesc"] = *b;
  if (auto b = val.boolean("showPin", true)) out["showPin"] = *b;

  const auto& g = v["groups"];
  if (!g.isArray()) val.fail("groups", "Expected array");
  else if (g.size() < 1 || g.size() > 4) val.fail("groups", "Expected 1-4 groups");
  else {
    Json::Value groups(Json::arrayValue);
    std::set<std::string> seen;
    for (Json::ArrayIndex i = 0; i < g.size(); ++i) {
      Validator gv(g[i]);
      auto key = gv.oneOf("key", true, {"hotpot", "grill", "combo", "side", "drinks", "dessert"});
      auto label = gv.str("label", {.required = true, .min = 1, .max = 24, .trim = true});
      auto limit = gv.integer("limit", true, 1, 10);
      for (auto& e : gv.errors) val.fail("groups." + std::to_string(i) + "." + e, "");
      if (key && label && limit) {
        if (!seen.insert(*key).second) val.fail("groups", "duplicate group");
        Json::Value x(Json::objectValue);
        x["key"] = *key; x["label"] = *label; x["limit"] = Json::Int64(*limit);
        groups.append(x);
      }
    }
    out["groups"] = groups;
  }
  auto slugList = [&](const char* key, unsigned max) {
    const auto& a = v[key];
    Json::Value list(Json::arrayValue);
    if (!a.isArray()) { val.fail(key, "Expected array"); return; }
    if (a.size() > max) { val.fail(key, "Too big"); return; }
    for (auto& x : a) {
      if (!x.isString() || !fullMatch(x.asString(), SLUG)) { val.fail(key, "Invalid slug"); return; }
      list.append(x.asString());
    }
    out[key] = list;
  };
  slugList("exclude", 80);
  slugList("circles", 3);
  if (!val.ok()) { errors = val.errors; return std::nullopt; }
  return out;
}

Json::Value normalizeMenuCard(const Json::Value& stored) {
  auto merged = defaultMenuCard();
  if (stored.isObject()) for (auto& k : stored.getMemberNames()) merged[k] = stored[k];
  std::vector<std::string> errs;
  auto r = validateMenuCard(merged, errs);
  return r ? *r : defaultMenuCard();
}

}  // namespace hb
