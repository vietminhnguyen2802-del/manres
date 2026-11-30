// AI Business Analyst: pure finance math, menu engineering, combo optimizer and proposal rules (no DB access).
// Formulas follow docs/AI_BUSINESS_ANALYST.md §3–4; every amount is integer VND. ba_data.cpp loads the inputs.
#pragma once
#include <json/json.h>

#include <cstdint>
#include <map>
#include <optional>
#include <string>
#include <vector>

namespace hb::ba {

// ---------- rounding / formatting ----------
long long divRound(long long num, long long den);       // half-up integer division (den > 0)
double pct1(long long num, long long den);              // num/den*100 rounded half-up to 1 decimal (den > 0)
double round1(double v);
std::string vnd(long long v);                           // 3200000 -> "3.200.000đ"
std::string pctVi(double v);                            // 38.2 -> "38,2%"

// ---------- dates (local calendar, tz offset from config) ----------
long long daysFromCivil(int y, int m, int d);
std::string civilFromDays(long long z);                 // YYYY-MM-DD
std::optional<long long> parseDate(const std::string& ymd);  // days since 1970-01-01, strict
std::optional<int64_t> parseIsoMs(const std::string& iso);   // ISO-8601 UTC (…Z or +00) -> epoch ms
std::string localDay(int64_t utcMs, int tzOffsetSeconds);
std::string isoUtc(int64_t ms);                         // 2026-11-08T03:04:05.000Z

struct Range {
  std::string key, from, to, label;  // from/to inclusive local dates
  long long fromDay = 0, toDay = 0;
  std::string startIso, endIso;      // UTC bounds: created_at >= start AND < end
  int days() const { return static_cast<int>(toDay - fromDay + 1); }
  Range previous(int tzOffsetSeconds) const;  // same length, immediately before
  Json::Value json() const;
};
// range=today|7d|30d|month|custom (custom needs from/to, ≤ 366 days). Empty error on success.
std::optional<Range> parseRange(const std::string& key, const std::string& from, const std::string& to, int64_t nowMs, int tzOffsetSeconds, std::string& error);
Range makeRange(const std::string& key, long long fromDay, long long toDay, int tzOffsetSeconds, const std::string& label);

// ---------- catalog ----------
struct Part { long long productId = 0; int quantity = 1; };
struct Item {
  long long id = 0;
  std::string name, group, kind;  // group = category group_key
  long long price = 0;
  std::optional<long long> costPrice;
  bool costIsDemo = false, available = true, recommended = false;
  int popularity = 0;
  std::vector<Part> parts;  // combo components
  bool combo() const { return kind == "combo"; }
};
using Catalog = std::map<long long, Item>;

struct Cost { std::optional<long long> value; bool demo = false; };
// Own cost_price; a combo without one costs Σ(component cost × qty), only when every component has a cost.
Cost effectiveCost(const Catalog& c, long long id);

// ---------- orders and summaries ----------
struct Line { long long productId = 0; int quantity = 0; long long unitPrice = 0; std::optional<long long> unitCost; };
struct Order { std::string id, day; bool demo = false; long long subtotal = 0, discount = 0, serviceCharge = 0; std::vector<Line> lines; };

struct Agg {
  long long orders = 0, revenue = 0, itemRevenue = 0, coveredItemRevenue = 0, cogs = 0;
  double coveragePct() const;                 // covered item revenue / item revenue × 100 (0 when no items)
  std::optional<long long> cogsOrNull() const;  // null when coverage is 0
  std::optional<long long> grossProfit() const;
  std::optional<double> marginPct() const;     // gross profit / revenue × 100
  long long aov() const;                       // revenue / orders, half-up
};
struct ItemAgg { long long qty = 0, revenue = 0, cogs = 0; bool cogsComplete = true; };
struct Summary {
  Agg total;
  std::map<std::string, Agg> days;
  std::map<long long, ItemAgg> items;
  bool cogsEstimated = false;   // some line had no snapshot and used today's cost
  bool usesDemoCost = false, usesDemoOrders = false;
};
// Revenue = Σ(subtotal − discount + service_charge); COGS = Σ(qty × (unit_cost ?? current cost)).
Summary summarize(const std::vector<Order>& orders, const Catalog& c);

// Menu engineering (Kasavana & Smith) on items with a known cost: star | plowhorse | puzzle | dog.
struct MeIn { long long id = 0; long long qty = 0; long long unitProfit = 0; };
std::map<long long, std::string> classify(const std::vector<MeIn>& in);

// ---------- optimizer ----------
struct OptItem { long long id = 0; std::string name, kind; long long price = 0, cost = 0; int popularity = 0; };
struct OptPlan {
  std::vector<std::pair<OptItem, int>> items;
  long long price = 0, cogs = 0, grossProfit = 0, popularity = 0;
  double marginPct = 0;
  bool servesOk = false;
};
// Max gross profit with Σprice ≤ budget, ≥1 meat/seafood portion per person, a hotpot (hotpot/both) and veg/side.
// Branch and bound over bounded quantities; top `maxPlans` distinct plans, ties: popularity then closer to budget.
std::vector<OptPlan> optimizeCombos(const std::vector<OptItem>& items, int people, long long budget, const std::string& mode, int maxPlans = 3);
bool planServes(const OptPlan& p, int people, const std::string& mode);
Json::Value planJson(const OptPlan& p);

// ---------- simulate ----------
struct Fin { long long revenue = 0, cogs = 0, grossProfit = 0; std::optional<double> marginPct; Json::Value json() const; };
struct Sim { long long oldPrice = 0, newPrice = 0, qty = 0; Fin before, after; long long deltaRevenue = 0, deltaGrossProfit = 0; };
long long priceFromPct(long long price, double pct);  // half-up to the đồng
Sim simulate(long long oldPrice, long long newPrice, long long unitCost, long long qty);  // volume held constant

// ---------- proposals ----------
// Snapshot of the source rows a proposal depends on (price, is_recommended, combo parts).
Json::Value snapshotOf(const Catalog& c, const std::vector<long long>& ids);
// 0 = ok; 400 = no confirm / not applicable; 409 = not pending or stale (stale=true when data changed).
int applyCheck(const std::string& type, const std::string& status, bool confirm, const Json::Value& snapshot, const Catalog& now, bool* stale);

struct Context { std::string rangeLabel; int rangeDays = 7; };
// Proposals (without id/status) from the current catalog and the period summary; each has "target" and "snapshot".
std::vector<Json::Value> generateProposals(const Catalog& c, const Summary& s, const Context& ctx, int newCombos = 1);
std::vector<Json::Value> newComboProposals(const Catalog& c, int count);
std::string impactFromPricePct(double pct);  // |Δ| ≤ 5 low, ≤ 10 medium, else high

// ---------- JSON builders ----------
Json::Value missingCosts(const Catalog& c);  // [{field:"cost_price",…}] or []
Json::Value inventoryMissing();
Json::Value itemsJson(const Catalog& c, const Summary& s);   // overview.items
Json::Value combosJson(const Catalog& c, const Summary& s);  // overview.combos
Json::Value overviewJson(const Catalog& c, const Summary& s, const Range& r, const std::string& dataMode);
Json::Value menuMatrix(const Catalog& c, const Summary& s);  // {star:[…],plowhorse:[…],puzzle:[…],dog:[…]}

struct Timing { long long seconds = 0; bool usedMia = false; };
struct TestRun {
  long long id = 0;
  std::string at;
  long long pricingTested = 0, pricingPassed = 0, budgetTested = 0, budgetPassed = 0;
  long long pricingOrders = 0, pricingSynthetic = 0, budgetCases = 0;
  bool present = false;
};
Json::Value kpisJson(const Summary& cur, const Summary& prev, const std::vector<Timing>& timings, const std::vector<Timing>& prevTimings, const TestRun& run, int tzOffsetSeconds);
std::string kpiStatus(const std::string& key, std::optional<double> value, std::optional<double> target);

}  // namespace hb::ba
