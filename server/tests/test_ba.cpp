// AI Business Analyst: hand-checked finance formulas, menu engineering, optimizer properties, simulate, proposals, chat.
#include <catch_amalgamated.hpp>

#include "ba.hpp"
#include "mia/analyst.hpp"
#include "util.hpp"

using namespace hb;
using namespace hb::ba;

namespace {

Item mk(long long id, const char* name, const char* kind, long long price, std::optional<long long> cost, std::vector<Part> parts = {}) {
  Item i;
  i.id = id;
  i.name = name;
  i.kind = kind;
  i.group = std::string(kind) == "combo" ? "combo" : std::string(kind) == "hotpot" ? "hotpot" : std::string(kind) == "drink" ? "drink" : "bbq";
  i.price = price;
  i.costPrice = cost;
  i.parts = parts;
  return i;
}

Catalog fixture() {
  Catalog c;
  for (auto& i : {mk(1, "Lẩu bò", "hotpot", 100000, 40000), mk(2, "Bò", "meat", 80000, 30000), mk(3, "Heo", "meat", 60000, 30000), mk(4, "Rau", "veg", 20000, 5000),
                  mk(5, "Coca", "drink", 20000, std::nullopt), mk(6, "Combo Một", "combo", 250000, std::nullopt, {{1, 1}, {2, 1}, {4, 2}}),
                  mk(7, "Combo Hai", "combo", 200000, std::nullopt, {{1, 1}, {5, 1}})})
    c[i.id] = i;
  return c;
}

// A: 189.000 revenue (200.000 − 20.000 + 9.000); B: combo, 262.500.
std::vector<Order> orders() {
  Order a;
  a.id = "A"; a.day = "2026-11-01"; a.subtotal = 200000; a.discount = 20000; a.serviceCharge = 9000;
  a.lines = {{1, 1, 100000, 38000}, {2, 1, 80000, std::nullopt}, {5, 1, 20000, std::nullopt}};
  Order b;
  b.id = "B"; b.day = "2026-11-02"; b.subtotal = 250000; b.serviceCharge = 12500;
  b.lines = {{6, 1, 250000, std::nullopt}};
  return {a, b};
}

}  // namespace

TEST_CASE("ba: rounding and Vietnamese formatting", "[ba]") {
  CHECK(divRound(5, 2) == 3);
  CHECK(divRound(7, 2) == 4);
  CHECK(divRound(-5, 2) == -2);  // half up
  CHECK(divRound(451500, 2) == 225750);
  CHECK(pct1(1, 3) == 33.3);
  CHECK(pct1(2, 3) == 66.7);
  CHECK(pct1(1, 8) == 12.5);
  CHECK(vnd(3200000) == "3.200.000đ");
  CHECK(vnd(-838350) == "-838.350đ");
  CHECK(vnd(0) == "0đ");
  CHECK(pctVi(38.2) == "38,2%");
}

TEST_CASE("ba: revenue, COGS, gross profit, margin and AOV on a fixture", "[ba]") {
  auto c = fixture();
  auto s = summarize(orders(), c);
  CHECK(s.total.orders == 2);
  CHECK(s.total.revenue == 189000 + 262500);
  CHECK(s.total.itemRevenue == 450000);
  CHECK(s.total.coveredItemRevenue == 430000);           // Coca has no cost
  CHECK(*s.total.cogsOrNull() == 38000 + 30000 + 80000);  // snapshot, current cost, combo from components
  CHECK(*s.total.grossProfit() == 451500 - 148000);
  CHECK(*s.total.marginPct() == 67.2);                    // 303.500 / 451.500
  CHECK(s.total.coveragePct() == 95.6);                   // 430.000 / 450.000
  CHECK(s.total.aov() == 225750);
  CHECK(s.cogsEstimated);
  CHECK(s.days.at("2026-11-01").revenue == 189000);
  CHECK(s.days.at("2026-11-02").cogs == 80000);
  CHECK_FALSE(s.items.at(5).cogsComplete);
  CHECK(s.items.at(6).cogs == 80000);
}

TEST_CASE("ba: combo cost from components, demo flag and missing costs", "[ba]") {
  auto c = fixture();
  CHECK(*effectiveCost(c, 6).value == 40000 + 30000 + 2 * 5000);
  CHECK_FALSE(effectiveCost(c, 7).value);  // a component has no cost
  c[6].costPrice = 99000;                  // an explicit combo cost wins
  CHECK(*effectiveCost(c, 6).value == 99000);
  c[6].costPrice.reset();
  c[4].costIsDemo = true;
  CHECK(effectiveCost(c, 6).demo);
  auto miss = missingCosts(c);
  REQUIRE(miss.size() == 1);
  CHECK(miss[0]["message"].asString() == "2/7 món chưa có giá vốn");
  CHECK(miss[0]["productIds"][0].asInt64() == 5);
  CHECK(miss[0]["productIds"][1].asInt64() == 7);
}

TEST_CASE("ba: null handling when no cost is known", "[ba]") {
  Catalog c = fixture();
  for (auto& [id, p] : c) p.costPrice.reset();
  auto os = orders();
  CHECK(summarize(os, c).total.coveragePct() == 22.2);  // only the snapshot line is covered (100.000/450.000)
  for (auto& o : os) for (auto& l : o.lines) l.unitCost.reset();
  auto s = summarize(os, c);
  CHECK(s.total.coveragePct() == 0.0);
  CHECK_FALSE(s.total.cogsOrNull());
  CHECK_FALSE(s.total.grossProfit());
  CHECK_FALSE(s.total.marginPct());
  auto r = makeRange("custom", *parseDate("2026-11-01"), *parseDate("2026-11-02"), 7 * 3600, "x");
  auto o = overviewJson(c, s, r, "real");
  CHECK(o["kpi"]["cogs"].isNull());
  CHECK(o["kpi"]["grossProfit"].isNull());
  CHECK(o["kpi"]["grossMarginPct"].isNull());
  CHECK(o["kpi"]["revenue"].asInt64() == 451500);
  CHECK(o["daily"].size() == 2);
  CHECK(o["daily"][0]["cogs"].isNull());
  auto empty = overviewJson(c, summarize({}, c), r, "real");
  CHECK_FALSE(empty["hasData"].asBool());
  CHECK(empty["bestCombo"].isNull());
  CHECK(empty["kpi"]["orders"].asInt64() == 0);
  CHECK(empty["kpi"]["avgOrderValue"].asInt64() == 0);
}

TEST_CASE("ba: overview JSON items, combos and best combo", "[ba]") {
  auto c = fixture();
  auto s = summarize(orders(), c);
  auto r = makeRange("custom", *parseDate("2026-11-01"), *parseDate("2026-11-02"), 7 * 3600, "x");
  auto o = overviewJson(c, s, r, "real");
  CHECK(o["bestCombo"]["productId"].asInt64() == 6);
  CHECK(o["bestCombo"]["grossProfit"].asInt64() == 170000);
  for (auto& i : o["items"]) {
    if (i["productId"].asInt64() == 2) {
      CHECK(i["unitProfit"].asInt64() == 50000);
      CHECK(i["marginPct"].asDouble() == 62.5);
      CHECK(i["cogs"].asInt64() == 30000);
    }
    if (i["productId"].asInt64() == 5) { CHECK(i["cogs"].isNull()); CHECK(i["marginPct"].isNull()); }
  }
  for (auto& x : o["combos"])
    if (x["productId"].asInt64() == 6) {
      CHECK(x["componentsRetail"].asInt64() == 100000 + 80000 + 2 * 20000);
      CHECK(x["marginPct"].asDouble() == 68.0);
    }
}

TEST_CASE("ba: menu engineering classification (Kasavana & Smith)", "[ba]") {
  // N=4 → mix threshold 17,5%; weighted avg CM = 2625/100 = 26,25.
  auto k = classify({{1, 50, 10}, {2, 30, 40}, {3, 15, 60}, {4, 5, 5}});
  CHECK(k[1] == "plowhorse");
  CHECK(k[2] == "star");
  CHECK(k[3] == "puzzle");
  CHECK(k[4] == "dog");
  // Exactly on the thresholds counts as high: N=2 → 35%, avg CM 20.
  auto e = classify({{1, 35, 20}, {2, 65, 20}});
  CHECK(e[1] == "star");
  CHECK(classify({}).empty());
  CHECK(classify({{1, 0, 10}}).empty());  // no sales: no classes
}

TEST_CASE("ba: optimizer hand-checked optimum", "[ba][optimizer]") {
  std::vector<OptItem> menu = {{1, "A", "meat", 80000, 30000, 10}, {2, "B", "meat", 60000, 30000, 10}, {3, "Rau", "veg", 20000, 5000, 10}, {4, "Nước", "drink", 20000, 2000, 10}};
  auto p = optimizeCombos(menu, 1, 200000, "bbq");
  REQUIRE_FALSE(p.empty());
  CHECK(p[0].grossProfit == 113000);  // everything at its cap
  CHECK(p[0].price == 180000);
  auto q = optimizeCombos(menu, 1, 150000, "bbq");
  REQUIRE_FALSE(q.empty());
  CHECK(q[0].grossProfit == 83000);  // A + Rau + Nước
  CHECK(q[0].price == 120000);
  CHECK(optimizeCombos(menu, 1, 50000, "bbq").empty());   // cannot buy a protein and a side
  CHECK(optimizeCombos(menu, 1, 500000, "both").empty());  // no hotpot on this menu
}

TEST_CASE("ba: optimizer never exceeds budget and meets portions (grid)", "[ba][optimizer]") {
  std::vector<OptItem> menu = {
      {1, "Lẩu bò", "hotpot", 169000, 60000, 90}, {2, "Lẩu nấm", "hotpot", 149000, 50000, 65}, {3, "Ba chỉ bò", "meat", 129000, 55000, 100},
      {4, "Ba chỉ heo", "meat", 99000, 40000, 92}, {5, "Đùi gà", "meat", 89000, 35000, 58}, {6, "Tôm", "seafood", 119000, 50000, 80},
      {7, "Mực", "seafood", 109000, 45000, 66}, {8, "Rau nấm", "veg", 49000, 15000, 96}, {9, "Kim chi", "side", 29000, 9000, 70},
      {10, "Trà đào", "drink", 35000, 9000, 89}, {11, "Coca", "drink", 20000, 6000, 75}, {12, "Kem", "dessert", 39000, 12000, 42}};
  int feasible = 0;
  for (const char* mode : {"both", "bbq", "hotpot"})
    for (int people = 1; people <= 8; ++people)
      for (long long budget = 150000; budget <= 3000000; budget += 150000) {
        auto plans = optimizeCombos(menu, people, budget, mode);
        CHECK(plans.size() <= 3);
        for (size_t i = 0; i < plans.size(); ++i) {
          const auto& p = plans[i];
          long long price = 0, cogs = 0;
          for (auto& [it, n] : p.items) { price += it.price * n; cogs += it.cost * n; CHECK(n > 0); }
          CHECK(p.price == price);
          CHECK(p.cogs == cogs);
          CHECK(p.grossProfit == price - cogs);
          CHECK(price <= budget);
          CHECK(planServes(p, people, mode));
          CHECK(p.servesOk);
          if (i > 0) CHECK(plans[i - 1].grossProfit >= p.grossProfit);
        }
        if (!plans.empty()) ++feasible;
      }
  CHECK(feasible > 300);  // most of the 480 grid cells have a plan
}

TEST_CASE("ba: simulate price change holds volume", "[ba]") {
  CHECK(priceFromPct(250000, -5) == 237500);
  CHECK(priceFromPct(729000, -5) == 692550);
  CHECK(priceFromPct(99999, 10) == 109999);  // 109.998,9 → half up
  auto s = simulate(250000, 237500, 80000, 10);
  CHECK(s.before.revenue == 2500000);
  CHECK(s.before.cogs == 800000);
  CHECK(s.before.grossProfit == 1700000);
  CHECK(*s.before.marginPct == 68.0);
  CHECK(s.after.revenue == 2375000);
  CHECK(s.after.grossProfit == 1575000);
  CHECK(*s.after.marginPct == 66.3);
  CHECK(s.deltaRevenue == -125000);
  CHECK(s.deltaGrossProfit == -125000);
}

TEST_CASE("ba: proposal apply checks confirm, status and stale data", "[ba][proposals]") {
  auto c = fixture();
  auto snap = snapshotOf(c, {6, 1, 2, 4});
  bool stale = true;
  CHECK(applyCheck("combo_reprice", "pending", true, snap, c, &stale) == 0);
  CHECK_FALSE(stale);
  CHECK(applyCheck("combo_reprice", "pending", false, snap, c, &stale) == 400);
  CHECK(applyCheck("review_cost", "pending", true, snap, c, &stale) == 400);
  CHECK(applyCheck("combo_reprice", "applied", true, snap, c, &stale) == 409);
  CHECK_FALSE(stale);
  auto priced = c;
  priced[1].price = 105000;  // a component price changed
  CHECK(applyCheck("combo_reprice", "pending", true, snap, priced, &stale) == 409);
  CHECK(stale);
  auto parts = c;
  parts[6].parts.push_back({3, 1});
  CHECK(applyCheck("combo_swap", "pending", true, snap, parts, &stale) == 409);
  CHECK(stale);
  auto gone = c;
  gone.erase(2);
  CHECK(applyCheck("promote_item", "pending", true, snap, gone, &stale) == 409);
  auto other = c;
  other[5].price = 1;  // unrelated product: still fresh
  CHECK(applyCheck("combo_reprice", "pending", true, snap, other, &stale) == 0);
}

TEST_CASE("ba: generated proposals carry change names and expected impact", "[ba][proposals]") {
  auto c = fixture();
  c[7].parts = {{1, 1}, {3, 1}};  // both combos now have costs
  // Combo Hai sells the most but has the lower margin → reprice to the median.
  std::vector<Order> os;
  for (int i = 0; i < 4; ++i) { Order o; o.id = "H" + std::to_string(i); o.day = "2026-11-01"; o.subtotal = 200000; o.lines = {{7, 1, 200000, std::nullopt}}; os.push_back(o); }
  { Order o; o.id = "M"; o.day = "2026-11-01"; o.subtotal = 250000; o.lines = {{6, 1, 250000, std::nullopt}}; os.push_back(o); }
  auto s = summarize(os, c);
  auto ps = generateProposals(c, s, {"7 ngày gần nhất", 7}, 0);
  const Json::Value* rep = nullptr;
  for (auto& p : ps) if (p["type"] == "combo_reprice") rep = &p;
  REQUIRE(rep);
  // cost 70.000, margin 65,0% vs median (65,0 + 68,0)/2 = 66,5% → 70.000/0,335 = 208.955 → 209.000.
  CHECK((*rep)["change"]["productId"].asInt64() == 7);
  CHECK((*rep)["change"]["productName"].asString() == "Combo Hai");
  CHECK((*rep)["change"]["oldPrice"].asInt64() == 200000);
  CHECK((*rep)["change"]["newPrice"].asInt64() == 209000);
  CHECK((*rep)["expected"]["deltaGrossProfit"].asInt64() == 4 * 9000);
  CHECK((*rep)["customerImpact"].asString() == "low");
  CHECK((*rep)["snapshot"].isMember("7"));
  CHECK(impactFromPricePct(7.5) == "medium");
  CHECK(impactFromPricePct(-12) == "high");
}

TEST_CASE("ba: date ranges in local time", "[ba]") {
  const int tz = 7 * 3600;
  int64_t now = *parseIsoMs("2026-11-09T03:00:00.000Z");  // 10:00 VNT
  std::string e;
  auto r = parseRange("", "", "", now, tz, e);
  REQUIRE(r);
  CHECK(r->key == "7d");
  CHECK(r->from == "2026-11-03");
  CHECK(r->to == "2026-11-09");
  CHECK(r->startIso == "2026-11-02T17:00:00.000Z");
  CHECK(r->endIso == "2026-11-09T17:00:00.000Z");
  CHECK(r->previous(tz).from == "2026-10-27");
  CHECK(parseRange("month", "", "", now, tz, e)->from == "2026-11-01");
  CHECK(parseRange("today", "", "", now, tz, e)->days() == 1);
  CHECK(localDay(*parseIsoMs("2026-11-08T17:30:00Z"), tz) == "2026-11-09");
  CHECK_FALSE(parseRange("week", "", "", now, tz, e));
  CHECK(e == "invalid_range");
  CHECK_FALSE(parseRange("custom", "", "", now, tz, e));
  CHECK(e == "from_to_required");
  CHECK_FALSE(parseRange("custom", "2026-02-30", "2026-03-01", now, tz, e));
  CHECK(e == "invalid_from");
  CHECK_FALSE(parseRange("custom", "2026-03-02", "2026-03-01", now, tz, e));
  CHECK(e == "from_after_to");
  CHECK_FALSE(parseRange("custom", "2025-01-01", "2026-01-02", now, tz, e));
  CHECK(e == "range_too_long");
  CHECK(parseRange("custom", "2025-01-01", "2026-01-01", now, tz, e)->days() == 366);
}

TEST_CASE("ba: KPI thresholds and order", "[ba][kpi]") {
  CHECK(kpiStatus("pricing_accuracy", 100.0, 100.0) == "good");
  CHECK(kpiStatus("pricing_accuracy", 99.5, 100.0) == "warn");
  CHECK(kpiStatus("pricing_accuracy", 98.0, 100.0) == "bad");
  CHECK(kpiStatus("budget_compliance", 96.0, 100.0) == "warn");
  CHECK(kpiStatus("budget_compliance", 94.9, 100.0) == "bad");
  CHECK(kpiStatus("gross_margin", 60.0, 60.0) == "good");
  CHECK(kpiStatus("gross_margin", 45.0, 60.0) == "warn");
  CHECK(kpiStatus("gross_margin", 44.9, 60.0) == "bad");
  CHECK(kpiStatus("gross_margin", std::nullopt, 60.0) == "no_data");
  auto c = fixture();
  auto s = summarize(orders(), c);
  std::vector<Timing> t = {{100, true}, {200, true}, {300, false}, {400, false}, {9000, false}};
  auto k = kpisJson(s, Summary{}, t, {}, TestRun{}, 7 * 3600);
  std::vector<std::string> keys;
  for (auto& x : k["kpis"]) keys.push_back(x["key"].asString());
  CHECK(keys == std::vector<std::string>{"pricing_accuracy", "budget_compliance", "selection_time", "gross_profit", "gross_margin", "avg_order_value"});
  CHECK(k["kpis"][0]["status"] == "no_data");  // tests never run
  CHECK(k["kpis"][2]["status"] == "no_data");  // n = 4 after dropping > 2 h
  CHECK(k["kpis"][2]["extra"]["withMia"]["medianSec"].asDouble() == 150.0);
  CHECK(k["kpis"][4]["value"].asDouble() == 67.2);
  CHECK(k["kpis"][5]["value"].asDouble() == 225750.0);
  for (auto& x : k["kpis"]) {
    auto u = x["unit"].asString();
    CHECK((u == "%" || u == "VND" || u == "s"));
  }
  CHECK(k["lastTestRun"].isNull());
}

// ---------- analyst chat ----------

namespace {
Json::Value J(const std::string& s) { return *parseJson(s); }

struct FakeRunner {
  std::vector<std::pair<std::string, Json::Value>> calls;
  analyst::ToolRunner fn() {
    return [this](const std::string& name, const Json::Value& args) {
      calls.emplace_back(name, args);
      if (name == "get_overview")
        return J(R"({"range":{"label":"Hôm nay"},"dataMode":"real","hasData":true,"usesDemo":false,"missing":[],
                    "kpi":{"revenue":451500,"cogs":148000,"grossProfit":303500,"grossMarginPct":67.2,"orders":2,"avgOrderValue":225750,"cogsCoveragePct":95.6}})");
      if (name == "simulate_price_change")
        return J(R"({"productId":6,"name":"Combo Một","oldPrice":250000,"newPrice":237500,"qty":10,"before":{"revenue":2500000,"cogs":800000,"grossProfit":1700000,"marginPct":68.0},
                    "after":{"revenue":2375000,"cogs":800000,"grossProfit":1575000,"marginPct":66.3},"delta":{"revenue":-125000,"grossProfit":-125000}})");
      return J(R"({"error":"unknown_tool"})");
    };
  }
};
}  // namespace

TEST_CASE("analyst demo: intents call the right tools and quote their numbers", "[ba][analyst]") {
  FakeRunner r;
  analyst::Input in;
  in.run = r.fn();
  in.products = {{6, "Combo Một", "combo"}, {2, "Bò", "meat"}};
  in.message = "hôm nay lời bao nhiêu";
  auto o = analyst::demoReply(in);
  CHECK(o.provider == "demo");
  REQUIRE(o.toolCalls.size() == 1);
  CHECK(o.toolCalls[0]["name"] == "get_overview");
  CHECK(o.toolCalls[0]["args"]["range"] == "today");
  CHECK(o.text.find("451.500đ") != std::string::npos);
  CHECK(o.text.find("303.500đ") != std::string::npos);
  CHECK(o.data["tables"][0]["rows"][2][1] == "303.500đ");

  in.message = "giảm giá Combo Một 5% thì sao";
  o = analyst::demoReply(in);
  REQUIRE(o.toolCalls.size() == 1);
  CHECK(o.toolCalls[0]["name"] == "simulate_price_change");
  CHECK(o.toolCalls[0]["args"]["productId"].asInt64() == 6);
  CHECK(o.toolCalls[0]["args"]["pricePct"].asDouble() == -5.0);
  CHECK(o.text.find("-125.000đ") != std::string::npos);

  in.message = "thời tiết hôm qua thế nào";
  o = analyst::demoReply(in);
  CHECK(o.toolCalls.empty());
  CHECK(o.text.find("chưa hiểu") != std::string::npos);
}

TEST_CASE("analyst claude: request building, tool dispatch and data from tool results", "[ba][analyst][claude]") {
  FakeRunner r;
  analyst::Input in;
  in.run = r.fn();
  in.message = "hôm nay lời bao nhiêu";
  in.history = {{"user", "chào"}, {"assistant", "Chào Admin"}};
  std::vector<Json::Value> bodies;
  std::vector<Json::Value> replies = {
      J(R"({"stop_reason":"tool_use","content":[{"type":"text","text":"…"},{"type":"tool_use","id":"t1","name":"get_overview","input":{"range":"today"}},{"type":"tool_use","id":"t2","name":"nope","input":{}}]})"),
      J(R"({"stop_reason":"end_turn","content":[{"type":"text","text":"Lợi nhuận gộp hôm nay 303.500đ."}]})")};
  mia::Transport t = [&](const Json::Value& body) {
    bodies.push_back(body);
    REQUIRE_FALSE(replies.empty());
    auto x = replies.front();
    replies.erase(replies.begin());
    return x;
  };
  auto o = analyst::claudeReply(in, t);
  CHECK(o.provider == "claude");
  CHECK(o.text == "Lợi nhuận gộp hôm nay 303.500đ.");
  REQUIRE(bodies.size() == 2);
  const auto& b0 = bodies[0];
  CHECK(b0["model"].asString() == mia::anthropicModel());
  CHECK(b0["system"][0]["text"].asString().find("PHẢI lấy nguyên văn từ kết quả tool") != std::string::npos);
  CHECK(b0["messages"].size() == 3);  // history + this message
  CHECK(b0["messages"][2]["content"] == "hôm nay lời bao nhiêu");
  std::vector<std::string> names;
  for (auto& d : b0["tools"]) names.push_back(d["name"].asString());
  CHECK(names == std::vector<std::string>{"get_overview", "get_item_profit", "get_combo_profit", "get_kpis", "simulate_price_change", "optimize_combo", "get_proposals", "generate_new_combos"});
  CHECK_FALSE(b0.isMember("tool_choice"));  // forced tool use is not used
  // Both tool results go back in one user turn; the unknown tool is flagged as an error.
  const auto& last = bodies[1]["messages"][bodies[1]["messages"].size() - 1];
  CHECK(last["role"] == "user");
  REQUIRE(last["content"].size() == 2);
  CHECK(last["content"][0]["tool_use_id"] == "t1");
  CHECK_FALSE(last["content"][0].isMember("is_error"));
  CHECK(last["content"][1]["is_error"] == true);
  REQUIRE(r.calls.size() == 2);
  CHECK(r.calls[0].first == "get_overview");
  CHECK(o.toolCalls.size() == 2);
  CHECK(o.data["tables"].size() == 1);  // only successful results become tables
  CHECK(o.data["tables"][0]["rows"][0][1] == "451.500đ");
}

TEST_CASE("analyst claude: refusal stops the loop", "[ba][analyst][claude]") {
  FakeRunner r;
  analyst::Input in;
  in.run = r.fn();
  in.message = "x";
  mia::Transport t = [](const Json::Value&) { return J(R"({"stop_reason":"refusal","content":[]})"); };
  auto o = analyst::claudeReply(in, t);
  CHECK(o.text.find("Xin lỗi") != std::string::npos);
  CHECK(r.calls.empty());
}
