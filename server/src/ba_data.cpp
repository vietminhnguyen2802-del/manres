#include "ba_data.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <random>
#include <set>

#include "app.hpp"
#include "orders.hpp"
#include "pricing.hpp"
#include "recommend.hpp"
#include "util.hpp"

namespace hb::ba {
namespace {

std::set<std::string> columnsOf(Database& d, const std::string& table) {
  std::set<std::string> out;
  auto rows = d.pg() ? d.query("SELECT column_name AS name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=$1", {table})
                     : d.query("SELECT name FROM pragma_table_info('" + table + "')");
  for (auto& r : rows) out.insert(r["name"].asString());
  return out;
}

// data=real|demo|all as an SQL filter on alias.is_demo (appends the parameter).
std::string demoFilter(const std::string& alias, const std::string& mode, Params& ps) {
  if (mode == "all") return "";
  ps.emplace_back(mode == "demo");
  return " AND " + alias + ".is_demo=$" + std::to_string(ps.size());
}

Json::Value counts(std::initializer_list<std::pair<const char*, long long>> xs) {
  Json::Value out(Json::objectValue), c(Json::objectValue);
  for (auto& [k, v] : xs) c[k] = Json::Int64(v);
  out["ok"] = true;
  out["counts"] = c;
  return out;
}

std::string orderId() { return "ORD-" + upper(randomHex(5)); }

}  // namespace

void migrateBa(Database& d) {
  const bool pg = d.pg();
  const std::string intType = pg ? "INT" : "INTEGER", falseLit = pg ? "false" : "0";  // FALSE/INT are Windows macros/typedefs
  struct Col { const char *table, *name; std::string def; };
  const std::vector<Col> cols = {
      {"products", "cost_price", intType + " CHECK (cost_price >= 0)"},
      {"products", "cost_is_demo", "BOOLEAN NOT NULL DEFAULT " + falseLit},
      {"orders", "is_demo", "BOOLEAN NOT NULL DEFAULT " + falseLit},
      {"order_items", "unit_cost", intType},
  };
  std::map<std::string, std::set<std::string>> have;
  for (auto& c : cols) {
    if (!have.count(c.table)) have[c.table] = columnsOf(d, c.table);
    if (have[c.table].count(c.name)) continue;
    d.exec(std::string("ALTER TABLE ") + c.table + " ADD COLUMN " + c.name + " " + c.def);
  }
  d.exec("CREATE INDEX IF NOT EXISTS idx_orders_demo ON orders(is_demo, created_at)");
  d.query("UPDATE orders SET is_demo=$1 WHERE session_id LIKE 'seed-%' AND is_demo=$2", {true, false});
}

Catalog loadCatalog() {
  Catalog c;
  for (auto& r : db().query("SELECT p.id,p.name,p.kind,p.price,p.cost_price,p.cost_is_demo,p.is_available,p.is_recommended,p.popularity,c.group_key "
                            "FROM products p JOIN categories c ON c.id=p.category_id")) {
    Item it;
    it.id = r["id"].asInt64();
    it.name = r["name"].asString();
    it.kind = r["kind"].asString();
    it.group = r["group_key"].asString();
    it.price = r["price"].asInt64();
    if (!r["cost_price"].isNull()) it.costPrice = r["cost_price"].asInt64();
    it.costIsDemo = r["cost_is_demo"].asBool();
    it.available = r["is_available"].asBool();
    it.recommended = r["is_recommended"].asBool();
    it.popularity = static_cast<int>(r["popularity"].asInt64());
    c[it.id] = it;
  }
  for (auto& r : db().query("SELECT combo_id, product_id, quantity FROM combo_items ORDER BY combo_id, product_id")) {
    auto it = c.find(r["combo_id"].asInt64());
    if (it != c.end()) it->second.parts.push_back({r["product_id"].asInt64(), static_cast<int>(r["quantity"].asInt64())});
  }
  return c;
}

std::vector<Order> loadOrders(const Range& r, const std::string& mode) {
  Params ps{r.startIso, r.endIso};
  std::string where = "o.status<>'cancelled' AND o.created_at >= $1 AND o.created_at < $2" + demoFilter("o", mode, ps);
  std::vector<Order> out;
  std::map<std::string, size_t> idx;
  const int tz = config().tzOffsetSeconds;
  for (auto& row : db().query("SELECT o.id,o.created_at,o.is_demo,o.subtotal,o.discount,o.service_charge FROM orders o WHERE " + where + " ORDER BY o.created_at", ps)) {
    Order o;
    o.id = row["id"].asString();
    auto ms = parseIsoMs(row["created_at"].asString());
    o.day = ms ? localDay(*ms, tz) : row["created_at"].asString().substr(0, 10);
    o.demo = row["is_demo"].asBool();
    o.subtotal = row["subtotal"].asInt64();
    o.discount = row["discount"].asInt64();
    o.serviceCharge = row["service_charge"].asInt64();
    idx[o.id] = out.size();
    out.push_back(std::move(o));
  }
  for (auto& row : db().query("SELECT oi.order_id,oi.product_id,oi.quantity,oi.unit_price,oi.unit_cost FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE " + where + " ORDER BY oi.id", ps)) {
    auto it = idx.find(row["order_id"].asString());
    if (it == idx.end()) continue;
    Line l;
    l.productId = row["product_id"].isNull() ? 0 : row["product_id"].asInt64();
    l.quantity = static_cast<int>(row["quantity"].asInt64());
    l.unitPrice = row["unit_price"].asInt64();
    if (!row["unit_cost"].isNull()) l.unitCost = row["unit_cost"].asInt64();
    out[it->second].lines.push_back(l);
  }
  return out;
}

std::vector<Timing> loadTimings(const Range& r, const std::string& mode) {
  Params ps{r.startIso, r.endIso};
  std::vector<Timing> out;
  for (auto& row : db().query("SELECT t.seconds, t.used_mia FROM selection_timings t WHERE t.seconds IS NOT NULL AND t.started_at >= $1 AND t.started_at < $2" + demoFilter("t", mode, ps), ps))
    out.push_back({row["seconds"].asInt64(), row["used_mia"].asBool()});
  return out;
}

std::optional<long long> snapshotCost(const Catalog& c, long long productId, bool demoOrder) {
  auto cost = effectiveCost(c, productId);
  if (!cost.value || (cost.demo && !demoOrder)) return std::nullopt;
  return cost.value;
}

void timingStarted(const std::string& sid, std::optional<long long> tableId) {
  if (!db().one("SELECT id FROM selection_timings WHERE guest_session_id=$1 LIMIT 1", {sid}).isNull()) return;
  db().query("INSERT INTO selection_timings(guest_session_id,table_id,started_at) VALUES($1,$2,$3)", {sid, tableId, isoNow()});
}

void timingOrdered(const std::string& sid) {
  auto row = db().one("SELECT id, started_at FROM selection_timings WHERE guest_session_id=$1 AND ordered_at IS NULL ORDER BY id LIMIT 1", {sid});
  if (row.isNull()) return;
  auto started = parseIsoMs(row["started_at"].asString());
  auto now = nowMs();
  auto at = isoFromMs(now);
  long long secs = started ? std::max<long long>(0, (now - *started) / 1000) : 0;
  bool mia = !db().one("SELECT 1 AS x FROM chat_sessions WHERE guest_session_id=$1 AND created_at < $2 LIMIT 1", {sid, at}).isNull();
  db().query("UPDATE selection_timings SET ordered_at=$2, seconds=$3, used_mia=$4 WHERE id=$1", {row["id"].asInt64(), at, secs, mia});
}

// ---------- demo data ----------

Json::Value demoGenerate(int days, int perDay) {
  auto cat = loadCatalog();
  std::vector<const Item*> singles, combos;
  for (auto& [id, p] : cat) {
    if (!p.available || p.price <= 0) continue;
    (p.combo() ? combos : singles).push_back(&p);
  }
  if (singles.empty()) return counts({{"orders", 0}, {"items", 0}, {"timings", 0}});
  auto tables = db().query("SELECT id FROM tables ORDER BY id");
  std::mt19937_64 rng(randomU64());
  auto uni = [&](long long lo, long long hi) { return std::uniform_int_distribution<long long>(lo, hi)(rng); };
  std::vector<double> w;
  for (auto* p : singles) w.push_back(std::max(1, p->popularity));
  std::discrete_distribution<size_t> pick(w.begin(), w.end());
  const int tz = config().tzOffsetSeconds;
  const int64_t now = nowMs();
  const long long today = static_cast<long long>(std::floor(static_cast<double>(now + tz * 1000LL) / 86400000.0));
  long long nOrders = 0, nItems = 0, nTimings = 0;
  db().tx([&](Conn& q) {
    for (long long d = today - days + 1; d <= today; ++d) {
      for (int k = 0; k < perDay; ++k) {
        int64_t at = d * 86400000LL - tz * 1000LL + uni(10 * 3600, 22 * 3600 + 3599) * 1000LL;
        if (at > now) at = now - uni(60, 5400) * 1000LL;
        // 2–6 distinct dishes by popularity, sometimes a combo.
        std::map<long long, std::pair<const Item*, int>> lines;
        int n = static_cast<int>(uni(2, 6));
        for (int i = 0; i < n; ++i) { auto* p = singles[pick(rng)]; auto& e = lines[p->id]; e.first = p; e.second = std::min(3, e.second + static_cast<int>(uni(1, 2))); }
        if (!combos.empty() && uni(1, 100) <= 35) { auto* p = combos[static_cast<size_t>(uni(0, static_cast<long long>(combos.size()) - 1))]; lines[p->id] = {p, 1}; }
        long long sub = 0;
        for (auto& [id, e] : lines) sub += e.first->price * e.second;
        auto t = computeTotals(sub, 0);
        auto id = orderId();
        auto sid = "demo-" + randomHex(8);
        Param table = tables.empty() ? Param() : Param(tables[static_cast<size_t>(uni(0, static_cast<long long>(tables.size()) - 1))]["id"].asInt64());
        auto iso = isoFromMs(at);
        bool cancelled = uni(1, 100) <= 4;
        q.query("INSERT INTO orders(id,table_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,created_at,updated_at,is_demo) "
                "VALUES($1,$2,$3,$4,$5,$6,0,$7,$8,$9,$10,$10,$11)",
                {id, table, sid, static_cast<int>(uni(1, 6)), cancelled ? "cancelled" : "completed", t.subtotal, t.serviceCharge, t.tax, t.total, iso, true});
        for (auto& [pid, e] : lines) {
          auto* p = e.first;
          q.query("INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,unit_cost) VALUES($1,$2,$3,$4,$5,$6,$7)",
                  {id, pid, p->name, p->group, e.second, p->price, snapshotCost(cat, pid, true)});
          ++nItems;
        }
        ++nOrders;
        bool mia = uni(1, 100) <= 45;
        long long secs = mia ? uni(80, 420) : uni(150, 900);
        q.query("INSERT INTO selection_timings(guest_session_id,table_id,started_at,ordered_at,seconds,used_mia,is_demo) VALUES($1,$2,$3,$4,$5,$6,$7)",
                {sid, table, isoFromMs(at - secs * 1000), iso, secs, mia, true});
        ++nTimings;
      }
    }
  });
  return counts({{"orders", nOrders}, {"items", nItems}, {"timings", nTimings}});
}

Json::Value demoFillCosts(std::optional<double> ratio) {
  long long n = 0;
  db().tx([&](Conn& q) {
    for (auto& r : q.query("SELECT p.id,p.price,p.kind,c.group_key FROM products p JOIN categories c ON c.id=p.category_id WHERE p.cost_price IS NULL AND p.kind<>'combo'", {})) {
      auto g = r["group_key"].asString(), kind = r["kind"].asString();
      // Typical food-cost ratios by group (sample values, flagged cost_is_demo).
      double k = ratio ? *ratio : kind == "dessert" ? 0.30 : g == "hotpot" ? 0.36 : g == "bbq" ? 0.42 : g == "drink" ? 0.28 : 0.32;
      long long cost = roundHalfUp(static_cast<double>(r["price"].asInt64()) * k / 100.0) * 100;
      q.query("UPDATE products SET cost_price=$2, cost_is_demo=$3, updated_at=now() WHERE id=$1", {r["id"].asInt64(), cost, true});
      ++n;
    }
  });
  return counts({{"products", n}});
}

Json::Value demoClear() {
  long long o = 0, t = 0, c = 0;
  db().tx([&](Conn& q) {
    o = q.one("SELECT count(*) AS n FROM orders WHERE is_demo=$1", {true})["n"].asInt64();
    q.query("DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE is_demo=$1)", {true});
    q.query("DELETE FROM orders WHERE is_demo=$1", {true});
    t = q.one("SELECT count(*) AS n FROM selection_timings WHERE is_demo=$1", {true})["n"].asInt64();
    q.query("DELETE FROM selection_timings WHERE is_demo=$1", {true});
    c = q.one("SELECT count(*) AS n FROM products WHERE cost_is_demo=$1", {true})["n"].asInt64();
    q.query("UPDATE products SET cost_price=NULL, cost_is_demo=$2, updated_at=now() WHERE cost_is_demo=$1", {true, false});
  });
  return counts({{"orders", o}, {"timings", t}, {"costs", c}});
}

// ---------- proposals ----------

Json::Value proposalOut(const Json::Value& row) {
  Json::Value p = row["payload"];
  if (p.isString()) if (auto j = parseJson(p.asString())) p = *j;
  if (!p.isObject()) p = Json::Value(Json::objectValue);
  p.removeMember("snapshot");
  p.removeMember("target");
  p["id"] = row["id"];
  p["type"] = row["type"];
  p["title"] = row["title"];
  p["status"] = row["status"];
  p["createdAt"] = row["created_at"];
  p["decidedAt"] = row["decided_at"];
  p["decidedBy"] = row["decided_by"];
  return p;
}

Json::Value storeProposals(const std::vector<Json::Value>& gen) {
  Json::Value out(Json::arrayValue);
  db().tx([&](Conn& q) {
    auto pending = q.query("SELECT id,type,payload FROM ba_proposals WHERE status='pending'", {});
    for (auto& g : gen) {
      for (auto& r : pending) {
        Json::Value p = r["payload"];
        if (p.isString()) if (auto j = parseJson(p.asString())) p = *j;
        if (r["type"].asString() == g["type"].asString() && p["target"].asString() == g["target"].asString())
          q.query("DELETE FROM ba_proposals WHERE id=$1 AND status='pending'", {r["id"].asString()});
      }
      auto id = genId("BAP");
      auto row = q.one("INSERT INTO ba_proposals(id,type,title,payload) VALUES($1,$2,$3,$4) RETURNING *", {id, g["type"].asString(), g["title"].asString(), toJson(g)});
      out.append(proposalOut(row));
    }
  });
  return out;
}

Json::Value listProposals(const std::string& status) {
  Json::Value a(Json::arrayValue);
  auto rows = status.empty() ? db().query("SELECT * FROM ba_proposals ORDER BY created_at DESC, id")
                             : db().query("SELECT * FROM ba_proposals WHERE status=$1 ORDER BY created_at DESC, id", {status});
  for (auto& r : rows) a.append(proposalOut(r));
  return a;
}

// ---------- KPI tests ----------

Json::Value runKpiTests() {
  // Pricing: stored orders recomputed independently from their lines, then fixed-seed synthetic carts through quote().
  long long pTested = 0, pPassed = 0, nOrders = 0, nSynthetic = 0;
  Json::Value pFail(Json::arrayValue);
  auto tot = [](long long sub, long long sc, long long tax, long long total) {
    Json::Value v(Json::objectValue);
    v["subtotal"] = Json::Int64(sub); v["serviceCharge"] = Json::Int64(sc); v["tax"] = Json::Int64(tax); v["total"] = Json::Int64(total);
    return v;
  };
  auto orders = db().query("SELECT id,subtotal,discount,service_charge,tax,total FROM orders ORDER BY created_at DESC LIMIT 500");
  std::map<std::string, long long> sums;
  if (!orders.empty()) {
    std::vector<std::string> ids;
    for (auto& o : orders) ids.push_back(o["id"].asString());
    Params ps;
    auto in = Database::inList(ids, ps);
    for (auto& r : db().query("SELECT order_id, sum(quantity*unit_price) AS s FROM order_items WHERE order_id IN " + in + " GROUP BY order_id", ps)) sums[r["order_id"].asString()] = r["s"].asInt64();
  }
  for (auto& o : orders) {
    auto id = o["id"].asString();
    auto t = computeTotals(sums[id], o["discount"].asInt64());
    bool ok = t.subtotal == o["subtotal"].asInt64() && t.serviceCharge == o["service_charge"].asInt64() && t.tax == o["tax"].asInt64() && t.total == o["total"].asInt64();
    ++pTested; ++nOrders;
    if (ok) ++pPassed;
    else if (pFail.size() < 20) {
      Json::Value f(Json::objectValue);
      f["orderId"] = id;
      f["expected"] = tot(t.subtotal, t.serviceCharge, t.tax, t.total);
      f["stored"] = tot(o["subtotal"].asInt64(), o["service_charge"].asInt64(), o["tax"].asInt64(), o["total"].asInt64());
      pFail.append(f);
    }
  }
  auto cat = loadCatalog();
  std::vector<const Item*> avail;
  for (auto& [id, p] : cat) if (p.available) avail.push_back(&p);
  std::mt19937_64 rng(20261109);
  auto uni = [&](long long lo, long long hi) { return std::uniform_int_distribution<long long>(lo, hi)(rng); };
  for (int i = 0; i < 200 && !avail.empty(); ++i) {
    std::vector<CartLine> lines;
    long long expectSub = 0;
    std::set<long long> used;
    int n = static_cast<int>(uni(1, 6));
    for (int k = 0; k < n; ++k) {
      auto* p = avail[static_cast<size_t>(uni(0, static_cast<long long>(avail.size()) - 1))];
      if (used.count(p->id)) continue;
      used.insert(p->id);
      int qn = static_cast<int>(uni(1, 4));
      lines.push_back({p->id, qn, std::nullopt});
      expectSub += p->price * qn;
    }
    auto qt = quote(lines);
    ++pTested; ++nSynthetic;
    auto t = computeTotals(expectSub, qt.totals.discount);
    bool ok = qt.error.empty() && qt.totals.subtotal == t.subtotal && qt.totals.serviceCharge == t.serviceCharge && qt.totals.tax == t.tax && qt.totals.total == t.total;
    if (ok) ++pPassed;
    else if (pFail.size() < 20) {
      Json::Value f(Json::objectValue);
      f["orderId"] = "cart-" + std::to_string(i + 1);
      f["expected"] = tot(t.subtotal, t.serviceCharge, t.tax, t.total);
      f["stored"] = tot(qt.totals.subtotal, qt.totals.serviceCharge, qt.totals.tax, qt.totals.total);
      pFail.append(f);
    }
  }
  // Budget: Mia's recommendMeal and the profit optimizer on a grid; valid when Σprice ≤ budget (Mia's convention).
  std::vector<Prod> prods;
  std::vector<OptItem> opt;
  for (auto& r : db().query("SELECT id,name,name_en,kind,protein,image_url,slug,price,spicy_level,is_vegetarian,is_available,is_best_seller,popularity FROM products")) {
    Prod p;
    p.id = r["id"].asInt64(); p.name = r["name"].asString(); p.name_en = r["name_en"].asString(); p.kind = r["kind"].asString(); p.protein = r["protein"].asString();
    p.image_url = r["image_url"].asString(); p.slug = r["slug"].asString(); p.price = r["price"].asInt64(); p.spicy_level = static_cast<int>(r["spicy_level"].asInt64());
    p.is_vegetarian = r["is_vegetarian"].asBool(); p.is_available = r["is_available"].asBool(); p.is_best_seller = r["is_best_seller"].asBool(); p.popularity = static_cast<int>(r["popularity"].asInt64());
    prods.push_back(p);
  }
  for (auto& [id, p] : cat) {
    if (p.combo() || !p.available) continue;
    auto c = effectiveCost(cat, id);
    if (c.value) opt.push_back({id, p.name, p.kind, p.price, *c.value, p.popularity});
  }
  long long bTested = 0, bPassed = 0, cases = 0;
  Json::Value bFail(Json::arrayValue);
  auto check = [&](int people, long long budget, long long total) {
    ++bTested;
    if (total <= budget) { ++bPassed; return; }
    if (bFail.size() < 20) {
      Json::Value f(Json::objectValue);
      f["people"] = people; f["budget"] = Json::Int64(budget); f["total"] = Json::Int64(total);
      bFail.append(f);
    }
  };
  for (int people = 1; people <= 8; ++people)
    for (long long budget = 150000; budget <= 3000000; budget += 150000) {
      ++cases;
      for (auto& p : recommendMeal(prods, people, budget).plans) check(people, budget, p.total);
      if (!opt.empty()) for (auto& p : optimizeCombos(opt, people, budget, "both")) check(people, budget, p.price);
    }
  Json::Value pd(Json::objectValue), bd(Json::objectValue);
  pd["orders"] = Json::Int64(nOrders); pd["synthetic"] = Json::Int64(nSynthetic); pd["failures"] = pFail;
  bd["cases"] = Json::Int64(cases); bd["failures"] = bFail;
  db().query("INSERT INTO kpi_test_runs(kind,tested,passed,details) VALUES('pricing',$1,$2,$3)", {pTested, pPassed, toJson(pd)});
  auto row = db().one("INSERT INTO kpi_test_runs(kind,tested,passed,details) VALUES('budget',$1,$2,$3) RETURNING id, created_at", {bTested, bPassed, toJson(bd)});
  auto part = [](long long tested, long long passed, const Json::Value& fails) {
    Json::Value v(Json::objectValue);
    v["tested"] = Json::Int64(tested); v["passed"] = Json::Int64(passed);
    v["pct"] = tested > 0 ? Json::Value(pct1(passed, tested)) : Json::Value();
    v["failures"] = fails;
    return v;
  };
  Json::Value run(Json::objectValue);
  run["id"] = row["id"];
  run["at"] = row["created_at"];
  run["pricing"] = part(pTested, pPassed, pFail);
  run["budget"] = part(bTested, bPassed, bFail);
  Json::Value out(Json::objectValue);
  out["run"] = run;
  return out;
}

TestRun lastTestRun() {
  TestRun t;
  auto p = db().one("SELECT * FROM kpi_test_runs WHERE kind='pricing' ORDER BY id DESC LIMIT 1");
  auto b = db().one("SELECT * FROM kpi_test_runs WHERE kind='budget' ORDER BY id DESC LIMIT 1");
  if (p.isNull() && b.isNull()) return t;
  t.present = true;
  auto details = [](const Json::Value& r) {
    Json::Value d = r["details"];
    if (d.isString()) if (auto j = parseJson(d.asString())) d = *j;
    return d;
  };
  if (!p.isNull()) {
    t.pricingTested = p["tested"].asInt64(); t.pricingPassed = p["passed"].asInt64();
    auto d = details(p);
    t.pricingOrders = d["orders"].asInt64(); t.pricingSynthetic = d["synthetic"].asInt64();
    t.id = p["id"].asInt64(); t.at = p["created_at"].asString();
  }
  if (!b.isNull()) {
    t.budgetTested = b["tested"].asInt64(); t.budgetPassed = b["passed"].asInt64();
    t.budgetCases = details(b)["cases"].asInt64();
    if (b["id"].asInt64() > t.id) { t.id = b["id"].asInt64(); t.at = b["created_at"].asString(); }
  }
  return t;
}

}  // namespace hb::ba
