// /api/admin/ba/*: AI Business Analyst (admin only). Contract: docs/AI_BUSINESS_ANALYST.md §5.
#include <algorithm>
#include <cmath>

#include "app.hpp"
#include "ba.hpp"
#include "ba_data.hpp"
#include "http.hpp"
#include "mia/analyst.hpp"
#include "routes.hpp"
#include "text.hpp"
#include "util.hpp"

using namespace drogon;

namespace hb {
namespace {

#define BA_ADMIN(req)                                  \
  Res err_;                                            \
  auto admin_ = requireRole(req, {"admin"}, err_);     \
  if (!admin_) return cb(err_)

struct Filter { ba::Range range; std::string mode = "real"; };

std::optional<Filter> makeFilter(const std::string& range, const std::string& from, const std::string& to, const std::string& data, std::string& error) {
  Filter f;
  f.mode = data.empty() ? "real" : data;
  if (f.mode != "real" && f.mode != "demo" && f.mode != "all") { error = "invalid_data"; return std::nullopt; }
  auto r = ba::parseRange(range, from, to, nowMs(), config().tzOffsetSeconds, error);
  if (!r) return std::nullopt;
  f.range = *r;
  return f;
}

std::optional<Filter> filterOf(const Req& req, std::string& error) {
  return makeFilter(query(req, "range"), query(req, "from"), query(req, "to"), query(req, "data"), error);
}

struct Ctx { ba::Catalog cat; ba::Summary sum; Filter f; };
Ctx compute(const Filter& f) {
  Ctx c;
  c.f = f;
  c.cat = ba::loadCatalog();
  c.sum = ba::summarize(ba::loadOrders(f.range, f.mode), c.cat);
  return c;
}

// Same meaning as overview.usesDemo: demo orders in the period or any demo cost in use.
bool usesDemo(const Ctx& c) {
  if (c.sum.usesDemoOrders || c.sum.usesDemoCost) return true;
  for (auto& [id, p] : c.cat) { auto cost = ba::effectiveCost(c.cat, id); if (cost.value && cost.demo) return true; }
  return false;
}

Json::Value overview(const Filter& f) {
  auto c = compute(f);
  return ba::overviewJson(c.cat, c.sum, f.range, f.mode);
}

Json::Value kpis(const Filter& f) {
  auto c = compute(f);
  auto prev = f.range.previous(config().tzOffsetSeconds);
  auto ps = ba::summarize(ba::loadOrders(prev, f.mode), c.cat);
  auto out = ba::kpisJson(c.sum, ps, ba::loadTimings(f.range, f.mode), ba::loadTimings(prev, f.mode), ba::lastTestRun(), config().tzOffsetSeconds);
  out["usesDemo"] = usesDemo(c);
  out["range"] = f.range.json();
  out["dataMode"] = f.mode;
  return out;
}

Json::Value ids(const std::vector<Json::Value>& rows, size_t n) {
  Json::Value a(Json::arrayValue);
  for (size_t i = 0; i < rows.size() && i < n; ++i) a.append(rows[i]["productId"]);
  return a;
}

// GET /optimize: regenerates and stores pending proposals plus the menu-engineering view.
Json::Value optimize(const Filter& f) {
  auto c = compute(f);
  ba::Context ctx{f.range.label, f.range.days()};
  Json::Value out(Json::objectValue);
  out["proposals"] = ba::storeProposals(ba::generateProposals(c.cat, c.sum, ctx, 1));
  out["menu"] = ba::menuMatrix(c.cat, c.sum);
  std::vector<Json::Value> items;
  for (auto& i : ba::itemsJson(c.cat, c.sum)) items.push_back(i);
  auto sorted = [&](auto cmp, auto keep) {
    std::vector<Json::Value> v;
    for (auto& i : items) if (keep(i)) v.push_back(i);
    std::stable_sort(v.begin(), v.end(), cmp);
    return v;
  };
  out["topSellers"] = ids(sorted([](auto& a, auto& b) { return a["qty"].asInt64() > b["qty"].asInt64(); }, [](auto& i) { return i["qty"].asInt64() > 0; }), 5);
  out["highMargin"] = ids(sorted([](auto& a, auto& b) { return a["marginPct"].asDouble() > b["marginPct"].asDouble(); }, [](auto& i) { return !i["marginPct"].isNull(); }), 5);
  out["slowMovers"] = ids(sorted([](auto& a, auto& b) { return a["qty"].asInt64() < b["qty"].asInt64(); }, [](auto& i) { return i["available"].asBool(); }), 5);
  Json::Value missing = ba::missingCosts(c.cat);
  missing.append(ba::inventoryMissing());
  out["missing"] = missing;
  out["range"] = f.range.json();
  out["dataMode"] = f.mode;
  out["usesDemo"] = usesDemo(c);
  return out;
}

Json::Value optimizeCombo(long long budget, int people, const std::string& mode) {
  auto cat = ba::loadCatalog();
  std::vector<ba::OptItem> pool;
  Json::Value excluded(Json::arrayValue);
  for (auto& [id, p] : cat) {
    if (p.combo()) continue;
    auto cost = ba::effectiveCost(cat, id);
    if (!p.available || !cost.value) {
      Json::Value e(Json::objectValue);
      e["productId"] = Json::Int64(id);
      e["reason"] = !p.available ? "unavailable" : "no_cost";
      excluded.append(e);
      continue;
    }
    pool.push_back({id, p.name, p.kind, p.price, *cost.value, p.popularity});
  }
  Json::Value plans(Json::arrayValue);
  for (auto& p : ba::optimizeCombos(pool, people, budget, mode)) {
    auto j = ba::planJson(p);
    j["withinBudget"] = p.price <= budget;
    plans.append(j);
  }
  Json::Value out(Json::objectValue);
  out["feasible"] = !plans.empty();
  out["budget"] = Json::Int64(budget);
  out["people"] = people;
  out["mode"] = mode;
  out["plans"] = plans;
  out["excluded"] = excluded;
  return out;
}

std::pair<int, Json::Value> simulateFor(long long id, std::optional<long long> newPrice, std::optional<double> pct, const Filter& f) {
  auto c = compute(f);
  auto it = c.cat.find(id);
  Json::Value e(Json::objectValue);
  if (it == c.cat.end()) { e["error"] = "not_found"; return {404, e}; }
  auto cost = ba::effectiveCost(c.cat, id);
  if (!cost.value) {
    e["error"] = "cost_missing";
    Json::Value m(Json::objectValue), list(Json::arrayValue), pid(Json::arrayValue);
    m["field"] = "cost_price";
    m["message"] = it->second.name + " chưa có giá vốn";
    pid.append(Json::Int64(id));
    m["productIds"] = pid;
    list.append(m);
    e["missing"] = list;
    return {422, e};
  }
  long long np = newPrice ? *newPrice : ba::priceFromPct(it->second.price, *pct);
  if (np < 0) { e["error"] = "invalid_price"; return {400, e}; }
  auto ia = c.sum.items.count(id) ? c.sum.items.at(id) : ba::ItemAgg{};
  auto s = ba::simulate(it->second.price, np, *cost.value, ia.qty);
  Json::Value out(Json::objectValue), delta(Json::objectValue), as(Json::arrayValue);
  out["productId"] = Json::Int64(id);
  out["name"] = it->second.name;
  out["oldPrice"] = Json::Int64(s.oldPrice);
  out["newPrice"] = Json::Int64(s.newPrice);
  out["qty"] = Json::Int64(s.qty);
  out["before"] = s.before.json();
  out["after"] = s.after.json();
  delta["revenue"] = Json::Int64(s.deltaRevenue);
  delta["grossProfit"] = Json::Int64(s.deltaGrossProfit);
  out["delta"] = delta;
  as.append("Giữ nguyên sản lượng " + f.range.label + " (" + std::to_string(s.qty) + " phần); chưa có dữ liệu co giãn giá");
  as.append("Giá vốn hiện tại " + ba::vnd(*cost.value) + "/phần" + (cost.demo ? " (giá vốn DEMO)" : ""));
  as.append("Doanh thu chưa gồm VAT và phí phục vụ");
  out["assumptions"] = as;
  out["usesDemo"] = cost.demo || c.sum.usesDemoOrders;
  out["range"] = f.range.json();
  return {200, out};
}

// Executes an approved proposal inside the transaction; throws on failure.
Json::Value applyChange(Conn& q, const std::string& type, const Json::Value& ch, const ba::Catalog& cat) {
  Json::Value extra(Json::objectValue);
  if (type == "combo_reprice") {
    q.query("UPDATE products SET price=$2, updated_at=now() WHERE id=$1", {ch["productId"].asInt64(), ch["newPrice"].asInt64()});
  } else if (type == "combo_swap") {
    long long combo = ch["comboId"].asInt64(), add = ch["addProductId"].asInt64();
    int qty = ch["quantity"].asInt();
    q.query("DELETE FROM combo_items WHERE combo_id=$1 AND product_id=$2", {combo, ch["removeProductId"].asInt64()});
    if (q.one("SELECT 1 AS x FROM combo_items WHERE combo_id=$1 AND product_id=$2", {combo, add}).isNull())
      q.query("INSERT INTO combo_items(combo_id,product_id,quantity) VALUES($1,$2,$3)", {combo, add, qty});
    else
      q.query("UPDATE combo_items SET quantity=quantity+$3 WHERE combo_id=$1 AND product_id=$2", {combo, add, qty});
    q.query("UPDATE products SET updated_at=now() WHERE id=$1", {combo});
  } else if (type == "promote_item" || type == "demote_item") {
    q.query("UPDATE products SET is_recommended=$2, updated_at=now() WHERE id=$1", {ch["productId"].asInt64(), ch["is_recommended"].asBool()});
  } else if (type == "new_combo") {
    auto cat0 = q.one("SELECT id FROM categories WHERE group_key='combo' ORDER BY sort_order, id LIMIT 1");
    if (cat0.isNull()) throw std::runtime_error("no_combo_category");
    auto name = ch["name"].asString();
    auto slug = slugify(name) + "-" + base36(randomU64()).substr(0, 3);
    std::vector<std::string> parts;
    for (auto& i : ch["items"]) {
      auto it = cat.find(i["productId"].asInt64());
      if (it != cat.end()) parts.push_back(std::to_string(i["quantity"].asInt()) + "× " + it->second.name);
    }
    // Created hidden (is_available=false) so the admin reviews it before guests see it.
    auto row = q.one("INSERT INTO products(category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,is_available,is_recommended,protein,kind) "
                     "VALUES($1,$2,$3,$3,$4,$4,$5,$6,$7,$8,$8,'none','combo') RETURNING id",
                     {cat0["id"].asInt64(), slug, name, "Combo do AI Business Analyst đề xuất.", "/api/img/" + slug, ch["price"].asInt64(), join(parts, ", "), false});
    for (auto& i : ch["items"]) q.query("INSERT INTO combo_items(combo_id,product_id,quantity) VALUES($1,$2,$3)", {row["id"].asInt64(), i["productId"].asInt64(), i["quantity"].asInt()});
    extra["createdProductId"] = row["id"];
  } else {
    throw std::runtime_error("not_applicable");
  }
  return extra;
}

// 409 body: {error, proposal:{id,status}} with the proposal's current status (stale/applied/rejected/…).
Res conflict(const std::string& code, const std::string& id) {
  auto row = db().one("SELECT id,status FROM ba_proposals WHERE id=$1", {id});
  Json::Value extra(Json::objectValue), p(Json::objectValue);
  p["id"] = id;
  p["status"] = row.isNull() ? Json::Value() : row["status"];
  extra["proposal"] = p;
  return bad(code, 409, extra);
}

std::vector<analyst::ProductName> productNames() {
  std::vector<analyst::ProductName> out;
  for (auto& r : db().query("SELECT id,name,kind FROM products ORDER BY id")) out.push_back({r["id"].asInt64(), r["name"].asString(), r["kind"].asString()});
  return out;
}

double median(std::vector<double> v) {
  if (v.empty()) return 0;
  std::sort(v.begin(), v.end());
  size_t n = v.size();
  return n % 2 ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2.0;
}

// Backend tools for the analyst chat; defaults come from the chat request's filter.
Json::Value runTool(const std::string& name, const Json::Value& args, const Filter& def) {
  auto err = [](const std::string& code) { Json::Value e(Json::objectValue); e["error"] = code; return e; };
  auto str = [&](const char* k, const std::string& d) { return args[k].isString() ? args[k].asString() : d; };
  std::string ferr;
  auto f = makeFilter(str("range", def.range.key), str("from", def.range.from), str("to", def.range.to), str("data", def.mode), ferr);
  if (!f) return err(ferr);
  auto trimmed = [&](Json::Value o, std::initializer_list<const char*> drop) { for (auto k : drop) o.removeMember(k); return o; };
  if (name == "get_overview") return trimmed(overview(*f), {"items", "combos"});
  if (name == "get_item_profit" || name == "get_combo_profit") {
    auto o = overview(*f);
    bool items = name == "get_item_profit";
    std::vector<Json::Value> rows;
    for (auto& i : o[items ? "items" : "combos"]) rows.push_back(i);
    Json::Value out = trimmed(o, {"items", "combos", "daily", "kpi", "bestCombo"});
    if (items) {
      auto sort = str("sort", "grossProfit");
      if (sort != "qty" && sort != "revenue" && sort != "grossProfit" && sort != "marginPct") sort = "grossProfit";
      bool asc = str("order", "desc") == "asc";
      std::stable_sort(rows.begin(), rows.end(), [&](const Json::Value& a, const Json::Value& b) {
        if (a[sort].isNull() != b[sort].isNull()) return b[sort].isNull();  // nulls last
        if (a[sort].isNull()) return false;
        return asc ? a[sort].asDouble() < b[sort].asDouble() : a[sort].asDouble() > b[sort].asDouble();
      });
      long long limit = args["limit"].isIntegral() ? std::max<long long>(1, std::min<long long>(50, args["limit"].asInt64())) : 10;
      if (rows.size() > static_cast<size_t>(limit)) rows.resize(static_cast<size_t>(limit));
    }
    Json::Value a(Json::arrayValue);
    std::vector<double> margins;
    for (auto& r : rows) { a.append(r); if (!items && !r["marginPct"].isNull()) margins.push_back(r["marginPct"].asDouble()); }
    out[items ? "items" : "combos"] = a;
    if (!items) out["medianMarginPct"] = margins.empty() ? Json::Value() : Json::Value(ba::round1(median(margins)));
    return out;
  }
  if (name == "get_kpis") return kpis(*f);
  if (name == "simulate_price_change") {
    long long id = args["productId"].isIntegral() ? args["productId"].asInt64() : 0;
    if (!id && args["name"].isString()) {
      auto want = norm(args["name"].asString());
      for (auto& p : productNames()) if (norm(p.name) == want) id = p.id;
      if (!id) for (auto& p : productNames()) if (norm(p.name).find(want) != std::string::npos) { id = p.id; break; }
    }
    if (!id) return err("product_not_found");
    std::optional<long long> np;
    std::optional<double> pct;
    if (args["newPrice"].isNumeric()) np = static_cast<long long>(std::llround(args["newPrice"].asDouble()));
    else if (args["pricePct"].isNumeric()) pct = args["pricePct"].asDouble();
    else return err("newPrice_or_pricePct_required");
    if (pct && (*pct < -90 || *pct > 500)) return err("invalid_pricePct");
    return simulateFor(id, np, pct, *f).second;
  }
  if (name == "optimize_combo") {
    if (!args["budget"].isNumeric()) return err("budget_required");
    long long budget = static_cast<long long>(args["budget"].asDouble());
    int people = args["people"].isNumeric() ? args["people"].asInt() : 2;
    auto mode = str("mode", "both");
    if (budget <= 0 || budget > 100000000 || people < 1 || people > 20 || (mode != "hotpot" && mode != "bbq" && mode != "both")) return err("invalid_args");
    return optimizeCombo(budget, people, mode);
  }
  if (name == "get_proposals") {
    if (args["refresh"].asBool()) return trimmed(optimize(*f), {"topSellers", "highMargin", "slowMovers"});
    Json::Value out(Json::objectValue);
    out["proposals"] = ba::listProposals("pending");
    if (out["proposals"].empty()) return trimmed(optimize(*f), {"topSellers", "highMargin", "slowMovers"});
    return out;
  }
  if (name == "generate_new_combos") {
    int count = args["count"].isNumeric() ? std::max(1, std::min(5, args["count"].asInt())) : 3;
    Json::Value out(Json::objectValue);
    out["proposals"] = ba::storeProposals(ba::newComboProposals(ba::loadCatalog(), count));
    return out;
  }
  return err("unknown_tool");
}

}  // namespace

void registerBaRoutes() {
  app().registerHandler("/api/admin/ba/overview", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    std::string e;
    auto f = filterOf(req, e);
    if (!f) return cb(bad(e));
    cb(json(overview(*f)));
  }, {Get});

  app().registerHandler("/api/admin/ba/kpis", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    std::string e;
    auto f = filterOf(req, e);
    if (!f) return cb(bad(e));
    cb(json(kpis(*f)));
  }, {Get});

  app().registerHandler("/api/admin/ba/kpis/run-tests", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    cb(json(ba::runKpiTests()));
  }, {Post});

  app().registerHandler("/api/admin/ba/optimize", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    std::string e;
    auto f = filterOf(req, e);
    if (!f) return cb(bad(e));
    cb(json(optimize(*f)));
  }, {Get});

  app().registerHandler("/api/admin/ba/optimize/combo", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto budget = v.integer("budget", true, 1, 100000000);
    auto people = v.integer("people", true, 1, 20);
    auto mode = v.present("mode") ? v.oneOf("mode", true, {"hotpot", "bbq", "both"}) : std::optional<std::string>("both");
    if (!v.ok()) return cb(validationFailed(v.errors));
    cb(json(optimizeCombo(*budget, static_cast<int>(*people), *mode)));
  }, {Post});

  app().registerHandler("/api/admin/ba/simulate", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    std::string e;
    auto f = filterOf(req, e);
    if (!f) return cb(bad(e));
    Validator v(*b);
    auto id = v.integer("productId", true, 1);
    auto np = v.integer("newPrice", false, 0, 100000000);
    std::optional<double> pct;
    if (v.present("pricePct")) {
      const auto& x = (*b)["pricePct"];
      if (!x.isNumeric() || x.asDouble() < -90 || x.asDouble() > 500) v.fail("pricePct", "Expected number -90..500");
      else pct = x.asDouble();
    }
    if (v.ok() && np.has_value() == pct.has_value()) v.fail("", "exactly one of newPrice, pricePct");
    if (!v.ok()) return cb(validationFailed(v.errors));
    auto [status, out] = simulateFor(*id, np, pct, *f);
    cb(json(out, status));
  }, {Post});

  app().registerHandler("/api/admin/ba/proposals", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    auto status = query(req, "status");
    if (!status.empty() && status != "pending" && status != "applied" && status != "rejected" && status != "stale") return cb(bad("invalid_status"));
    Json::Value out(Json::objectValue);
    out["proposals"] = ba::listProposals(status);
    cb(json(out));
  }, {Get});

  app().registerHandler("/api/admin/ba/proposals/{id}/apply", [](const Req& req, Cb&& cb, const std::string& id) {
    BA_ADMIN(req);
    auto b = body(req);
    bool confirm = b && b->isObject() && (*b)["confirm"].isBool() && (*b)["confirm"].asBool();
    auto row = db().one("SELECT * FROM ba_proposals WHERE id=$1", {id});
    if (row.isNull()) return cb(bad("not_found", 404));
    Json::Value payload = row["payload"];
    if (payload.isString()) if (auto j = parseJson(payload.asString())) payload = *j;
    auto type = row["type"].asString();
    auto cat = ba::loadCatalog();
    bool stale = false;
    int code = ba::applyCheck(type, row["status"].asString(), confirm, payload["snapshot"], cat, &stale);
    if (code == 400) return cb(bad(confirm ? "not_applicable" : "confirm_required"));
    if (code == 409) {
      if (stale) db().query("UPDATE ba_proposals SET status='stale', decided_at=now(), decided_by=$2 WHERE id=$1 AND status='pending'", {id, admin_->id});
      return cb(conflict(stale ? "stale" : "not_pending", id));
    }
    Json::Value extra;
    try {
      db().tx([&](Conn& q) {
        auto done = q.query("UPDATE ba_proposals SET status='applied', decided_at=now(), decided_by=$2 WHERE id=$1 AND status='pending' RETURNING id", {id, admin_->id});
        if (done.empty()) throw std::runtime_error("not_pending");
        extra = applyChange(q, type, payload["change"], cat);
      });
    } catch (const std::runtime_error& e) {
      return cb(conflict(e.what(), id));
    }
    Json::Value out(Json::objectValue);
    out["ok"] = true;
    out["proposal"] = ba::proposalOut(db().one("SELECT * FROM ba_proposals WHERE id=$1", {id}));
    for (auto& k : extra.getMemberNames()) out[k] = extra[k];
    cb(json(out));
  }, {Post});

  app().registerHandler("/api/admin/ba/proposals/{id}/reject", [](const Req& req, Cb&& cb, const std::string& id) {
    BA_ADMIN(req);
    auto r = db().query("UPDATE ba_proposals SET status='rejected', decided_at=now(), decided_by=$2 WHERE id=$1 AND status='pending' RETURNING id", {id, admin_->id});
    if (r.empty()) return cb(db().one("SELECT id FROM ba_proposals WHERE id=$1", {id}).isNull() ? bad("not_found", 404) : conflict("not_pending", id));
    Json::Value out(Json::objectValue);
    out["ok"] = true;
    cb(json(out));
  }, {Post});

  app().registerHandler("/api/admin/ba/demo-data", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto action = v.oneOf("action", true, {"generate", "fill_demo_costs", "clear"});
    if (!v.ok()) return cb(validationFailed(v.errors));
    if (*action == "generate") {
      auto days = v.integer("days", false, 1, 90);
      auto per = v.integer("ordersPerDay", false, 1, 80);
      if (!v.ok()) return cb(validationFailed(v.errors));
      return cb(json(ba::demoGenerate(static_cast<int>(days.value_or(14)), static_cast<int>(per.value_or(20)))));
    }
    if (*action == "fill_demo_costs") {
      std::optional<double> ratio;
      if (v.present("ratio") && !(*b)["ratio"].isNull()) {
        const auto& x = (*b)["ratio"];
        if (!x.isNumeric() || x.asDouble() < 0.2 || x.asDouble() > 0.6) return cb(validationFailed({"ratio: Expected number 0.2..0.6"}));
        ratio = x.asDouble();
      }
      return cb(json(ba::demoFillCosts(ratio)));
    }
    cb(json(ba::demoClear()));
  }, {Post});

  app().registerHandler("/api/admin/ba/chat", [](const Req& req, Cb&& cb) {
    BA_ADMIN(req);
    auto b = body(req);
    if (!b) return cb(bad("invalid_json"));
    Validator v(*b);
    auto message = v.str("message", {.required = true, .min = 1, .max = 1000, .trim = true});
    auto range = v.str("range", {.max = 10});
    auto from = v.str("from", {.max = 10});
    auto to = v.str("to", {.max = 10});
    auto data = v.str("data", {.max = 10});
    std::vector<analyst::Turn> history;
    const auto& h = (*b)["history"];
    if (!h.isNull()) {
      if (!h.isArray() || h.size() > 20) v.fail("history", "Expected array of at most 20 turns");
      else
        for (Json::ArrayIndex i = 0; i < h.size(); ++i) {
          const auto& t = h[i];
          auto role = t["role"].isString() ? t["role"].asString() : "";
          if ((role != "user" && role != "assistant") || !t["content"].isString() || t["content"].asString().size() > 8000) { v.fail("history." + std::to_string(i), "Expected {role,content}"); break; }
          history.push_back({role, t["content"].asString()});
        }
    }
    if (!v.ok()) return cb(validationFailed(v.errors));
    std::string e;
    auto f = makeFilter(range.value_or(""), from.value_or(""), to.value_or(""), data.value_or(""), e);
    if (!f) return cb(bad(e));
    analyst::Input in;
    in.message = *message;
    in.history = history;
    in.products = productNames();
    Filter def = *f;
    in.run = [def](const std::string& name, const Json::Value& args) { return runTool(name, args, def); };
    cb(json(analyst::reply(in).json()));
  }, {Post});
}

}  // namespace hb
