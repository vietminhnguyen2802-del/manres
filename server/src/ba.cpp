#include "ba.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <functional>
#include <limits>
#include <set>

namespace hb::ba {

// ---------- rounding / formatting ----------

static long long floorDiv(long long a, long long b) {
  long long q = a / b;
  if ((a % b != 0) && ((a < 0) != (b < 0))) --q;
  return q;
}

long long divRound(long long num, long long den) { return floorDiv(2 * num + den, 2 * den); }
double pct1(long long num, long long den) { return static_cast<double>(divRound(num * 1000, den)) / 10.0; }
double round1(double v) { return std::floor(v * 10.0 + 0.5) / 10.0; }

std::string vnd(long long v) {
  std::string digits = std::to_string(v < 0 ? -v : v), out;
  int n = static_cast<int>(digits.size());
  for (int i = 0; i < n; ++i) {
    out += digits[static_cast<size_t>(i)];
    if ((n - i - 1) % 3 == 0 && i != n - 1) out += '.';
  }
  return (v < 0 ? "-" : "") + out + "đ";
}

std::string pctVi(double v) {
  char b[32];
  std::snprintf(b, sizeof b, "%.1f", round1(v));
  std::string s = b;
  std::replace(s.begin(), s.end(), '.', ',');
  return s + "%";
}

// ---------- dates (H. Hinnant's civil algorithms; no POSIX time APIs) ----------

long long daysFromCivil(int y, int m, int d) {
  y -= m <= 2;
  const long long era = (y >= 0 ? y : y - 399) / 400;
  const unsigned yoe = static_cast<unsigned>(y - era * 400);
  const unsigned doy = (153 * static_cast<unsigned>(m + (m > 2 ? -3 : 9)) + 2) / 5 + static_cast<unsigned>(d) - 1;
  const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
  return era * 146097 + static_cast<long long>(doe) - 719468;
}

static void civil(long long z, int& y, int& m, int& d) {
  z += 719468;
  const long long era = (z >= 0 ? z : z - 146096) / 146097;
  const unsigned doe = static_cast<unsigned>(z - era * 146097);
  const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
  const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  const unsigned mp = (5 * doy + 2) / 153;
  d = static_cast<int>(doy - (153 * mp + 2) / 5 + 1);
  m = static_cast<int>(mp < 10 ? mp + 3 : mp - 9);
  y = static_cast<int>(static_cast<long long>(yoe) + era * 400 + (m <= 2));
}

std::string civilFromDays(long long z) {
  int y, m, d;
  civil(z, y, m, d);
  char b[16];
  std::snprintf(b, sizeof b, "%04d-%02d-%02d", y, m, d);
  return b;
}

static bool digitsAt(const std::string& s, size_t pos, size_t n, int& out) {
  if (pos + n > s.size()) return false;
  out = 0;
  for (size_t i = pos; i < pos + n; ++i) {
    if (s[i] < '0' || s[i] > '9') return false;
    out = out * 10 + (s[i] - '0');
  }
  return true;
}

std::optional<long long> parseDate(const std::string& s) {
  int y, m, d;
  if (s.size() != 10 || s[4] != '-' || s[7] != '-' || !digitsAt(s, 0, 4, y) || !digitsAt(s, 5, 2, m) || !digitsAt(s, 8, 2, d)) return std::nullopt;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return std::nullopt;
  static const int dim[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
  bool leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
  if (d > dim[m - 1] + (m == 2 && leap ? 1 : 0)) return std::nullopt;
  return daysFromCivil(y, m, d);
}

std::optional<int64_t> parseIsoMs(const std::string& s) {
  int y, mo, d, h, mi, se;
  if (s.size() < 19 || !digitsAt(s, 0, 4, y) || !digitsAt(s, 5, 2, mo) || !digitsAt(s, 8, 2, d) || !digitsAt(s, 11, 2, h) || !digitsAt(s, 14, 2, mi) || !digitsAt(s, 17, 2, se))
    return std::nullopt;
  int64_t ms = 0;
  size_t i = 19;
  if (i < s.size() && s[i] == '.') {
    int scale = 100;
    for (++i; i < s.size() && s[i] >= '0' && s[i] <= '9'; ++i) { ms += (s[i] - '0') * scale; scale /= 10; }
  }
  return (daysFromCivil(y, mo, d) * 86400LL + h * 3600LL + mi * 60LL + se) * 1000LL + ms;
}

std::string localDay(int64_t utcMs, int tz) { return civilFromDays(floorDiv(utcMs + tz * 1000LL, 86400000LL)); }

std::string isoUtc(int64_t ms) {
  long long day = floorDiv(ms, 86400000LL);
  long long rest = ms - day * 86400000LL;
  char b[40];
  std::snprintf(b, sizeof b, "%sT%02lld:%02lld:%02lld.%03lldZ", civilFromDays(day).c_str(), rest / 3600000, rest / 60000 % 60, rest / 1000 % 60, rest % 1000);
  return b;
}

static std::string dmy(long long day) {
  int y, m, d;
  civil(day, y, m, d);
  char b[16];
  std::snprintf(b, sizeof b, "%02d/%02d/%04d", d, m, y);
  return b;
}

Range makeRange(const std::string& key, long long fromDay, long long toDay, int tz, const std::string& label) {
  Range r;
  r.key = key;
  r.fromDay = fromDay;
  r.toDay = toDay;
  r.from = civilFromDays(fromDay);
  r.to = civilFromDays(toDay);
  r.label = label;
  r.startIso = isoUtc(fromDay * 86400000LL - tz * 1000LL);
  r.endIso = isoUtc((toDay + 1) * 86400000LL - tz * 1000LL);
  return r;
}

Range Range::previous(int tz) const {
  long long len = toDay - fromDay + 1;
  return makeRange("previous", fromDay - len, fromDay - 1, tz, "Kỳ trước (" + dmy(fromDay - len) + " – " + dmy(fromDay - 1) + ")");
}

Json::Value Range::json() const {
  Json::Value v(Json::objectValue);
  v["key"] = key;
  v["from"] = from;
  v["to"] = to;
  v["label"] = label;
  return v;
}

std::optional<Range> parseRange(const std::string& keyIn, const std::string& from, const std::string& to, int64_t nowMs, int tz, std::string& error) {
  error.clear();
  const std::string key = keyIn.empty() ? "7d" : keyIn;
  long long today = floorDiv(nowMs + tz * 1000LL, 86400000LL);
  if (key == "today") return makeRange(key, today, today, tz, "Hôm nay");
  if (key == "7d") return makeRange(key, today - 6, today, tz, "7 ngày gần nhất");
  if (key == "30d") return makeRange(key, today - 29, today, tz, "30 ngày gần nhất");
  if (key == "month") {
    int y, m, d;
    civil(today, y, m, d);
    return makeRange(key, daysFromCivil(y, m, 1), today, tz, "Tháng này");
  }
  if (key != "custom") { error = "invalid_range"; return std::nullopt; }
  if (from.empty() || to.empty()) { error = "from_to_required"; return std::nullopt; }
  auto f = parseDate(from), t = parseDate(to);
  if (!f) { error = "invalid_from"; return std::nullopt; }
  if (!t) { error = "invalid_to"; return std::nullopt; }
  if (*f > *t) { error = "from_after_to"; return std::nullopt; }
  if (*t - *f + 1 > 366) { error = "range_too_long"; return std::nullopt; }
  return makeRange(key, *f, *t, tz, dmy(*f) + " – " + dmy(*t));
}

// ---------- catalog ----------

static Cost costDepth(const Catalog& c, long long id, int depth) {
  auto it = c.find(id);
  if (it == c.end() || depth > 3) return {};
  const auto& p = it->second;
  if (p.costPrice) return {*p.costPrice, p.costIsDemo};
  if (!p.combo() || p.parts.empty()) return {};
  Cost out{0LL, false};
  for (auto& part : p.parts) {
    auto pc = costDepth(c, part.productId, depth + 1);
    if (!pc.value) return {};
    *out.value += *pc.value * part.quantity;
    out.demo = out.demo || pc.demo;
  }
  return out;
}
Cost effectiveCost(const Catalog& c, long long id) { return costDepth(c, id, 0); }

// ---------- summaries ----------

double Agg::coveragePct() const { return itemRevenue > 0 ? pct1(coveredItemRevenue, itemRevenue) : 0.0; }
std::optional<long long> Agg::cogsOrNull() const {
  if (coveredItemRevenue == 0) return std::nullopt;
  return cogs;
}
std::optional<long long> Agg::grossProfit() const {
  auto c = cogsOrNull();
  if (!c) return std::nullopt;
  return revenue - *c;
}
std::optional<double> Agg::marginPct() const {
  auto g = grossProfit();
  if (!g || revenue <= 0) return std::nullopt;
  return pct1(*g, revenue);
}
long long Agg::aov() const { return orders > 0 ? divRound(revenue, orders) : 0; }

Summary summarize(const std::vector<Order>& orders, const Catalog& c) {
  Summary s;
  for (auto& o : orders) {
    long long rev = o.subtotal - o.discount + o.serviceCharge;
    auto& day = s.days[o.day];
    for (Agg* a : {&s.total, &day}) { a->orders += 1; a->revenue += rev; }
    s.usesDemoOrders = s.usesDemoOrders || o.demo;
    for (auto& l : o.lines) {
      long long lr = static_cast<long long>(l.quantity) * l.unitPrice;
      std::optional<long long> unit = l.unitCost;
      if (!unit) {
        auto cur = effectiveCost(c, l.productId);
        if (cur.value) {
          unit = cur.value;
          s.cogsEstimated = true;
          s.usesDemoCost = s.usesDemoCost || cur.demo;
        }
      }
      for (Agg* a : {&s.total, &day}) {
        a->itemRevenue += lr;
        if (unit) { a->coveredItemRevenue += lr; a->cogs += l.quantity * *unit; }
      }
      if (l.productId <= 0) continue;
      auto& ia = s.items[l.productId];
      ia.qty += l.quantity;
      ia.revenue += lr;
      if (unit) ia.cogs += l.quantity * *unit; else ia.cogsComplete = false;
    }
  }
  return s;
}

std::map<long long, std::string> classify(const std::vector<MeIn>& in) {
  std::map<long long, std::string> out;
  long long n = static_cast<long long>(in.size()), total = 0, sumCm = 0;
  for (auto& x : in) { total += x.qty; sumCm += x.qty * x.unitProfit; }
  if (n == 0 || total == 0) return out;
  for (auto& x : in) {
    bool popular = x.qty * n * 10 >= 7 * total;           // mix ≥ 70% × 1/N
    bool profitable = x.unitProfit * total >= sumCm;       // CM ≥ weighted average CM
    out[x.id] = popular ? (profitable ? "star" : "plowhorse") : (profitable ? "puzzle" : "dog");
  }
  return out;
}

// ---------- optimizer ----------

namespace {

enum Cls { HOT, PROT, VS, DRINK, DESSERT, OTHER };
Cls clsOf(const std::string& k) {
  if (k == "hotpot") return HOT;
  if (k == "meat" || k == "seafood") return PROT;
  if (k == "veg" || k == "side") return VS;
  if (k == "drink") return DRINK;
  if (k == "dessert") return DESSERT;
  return OTHER;
}
int ceilDiv(int a, int b) { return (a + b - 1) / b; }

struct Search {
  std::vector<OptItem> it;
  std::vector<Cls> cls;
  std::vector<int> cap;
  std::vector<size_t> byRatio;  // indices sorted by gross profit / price
  int people = 1, K = 3;
  long long budget = 0;
  bool needHot = false;
  int kindCap[6] = {0, 0, 0, 0, 0, 0};
  std::vector<int> q;
  int count[6] = {0, 0, 0, 0, 0, 0};
  long long price = 0, gp = 0, pop = 0, nodes = 0, limit = 60000;
  std::vector<int> sufProt;
  std::vector<long long> sufMin[3];  // cheapest remaining HOT, PROT, VS
  std::vector<OptPlan> best;

  static bool better(const OptPlan& a, const OptPlan& b) {
    if (a.grossProfit != b.grossProfit) return a.grossProfit > b.grossProfit;
    if (a.popularity != b.popularity) return a.popularity > b.popularity;
    return a.price > b.price;  // closer to the budget
  }

  void prepare() {
    size_t n = it.size();
    sufProt.assign(n + 1, 0);
    for (auto& v : sufMin) v.assign(n + 1, std::numeric_limits<long long>::max());
    for (size_t i = n; i-- > 0;) {
      sufProt[i] = sufProt[i + 1] + (cls[i] == PROT ? cap[i] : 0);
      for (int k = 0; k < 3; ++k) sufMin[k][i] = sufMin[k][i + 1];
      int slot = cls[i] == HOT ? 0 : cls[i] == PROT ? 1 : cls[i] == VS ? 2 : -1;
      if (slot >= 0) sufMin[slot][i] = std::min(sufMin[slot][i], it[i].price);
    }
    byRatio.resize(n);
    for (size_t i = 0; i < n; ++i) byRatio[i] = i;
    std::sort(byRatio.begin(), byRatio.end(), [&](size_t a, size_t b) {
      return (it[a].price - it[a].cost) * it[b].price > (it[b].price - it[b].cost) * it[a].price;
    });
    q.assign(n, 0);
  }

  bool satisfied() const { return count[PROT] >= people && (!needHot || count[HOT] >= 1) && count[VS] >= 1; }

  bool feasible(size_t idx) const {
    long long rem = budget - price;
    int needProt = std::max(0, people - count[PROT]);
    if (needProt > std::min(sufProt[idx], kindCap[PROT] - count[PROT])) return false;
    long long need = 0;
    auto add = [&](long long cheapest, long long times) {
      if (times <= 0) return true;
      if (cheapest == std::numeric_limits<long long>::max()) return false;
      need += cheapest * times;
      return true;
    };
    if (!add(sufMin[1][idx], needProt)) return false;
    if (needHot && count[HOT] == 0 && !add(sufMin[0][idx], 1)) return false;
    if (count[VS] == 0 && !add(sufMin[2][idx], 1)) return false;
    return need <= rem;
  }

  // Fractional knapsack over the undecided items (caps relaxed per kind): an upper bound on reachable profit.
  double bound(size_t idx) const {
    double b = static_cast<double>(gp);
    long long rem = budget - price;
    for (size_t j : byRatio) {
      if (j < idx) continue;
      long long g = it[j].price - it[j].cost;
      if (g <= 0) break;
      long long take = std::min<long long>(cap[j], rem / it[j].price);
      b += static_cast<double>(take * g);
      rem -= take * it[j].price;
      if (take < cap[j]) { b += static_cast<double>(rem) * static_cast<double>(g) / static_cast<double>(it[j].price); break; }
    }
    return b;
  }

  void record() {
    OptPlan p;
    for (size_t i = 0; i < it.size(); ++i) if (q[i] > 0) p.items.emplace_back(it[i], q[i]);
    p.price = price;
    p.grossProfit = gp;
    p.cogs = price - gp;
    p.popularity = pop;
    p.marginPct = price > 0 ? pct1(gp, price) : 0.0;
    p.servesOk = true;
    auto pos = std::find_if(best.begin(), best.end(), [&](const OptPlan& b) { return better(p, b); });
    best.insert(pos, p);
    if (static_cast<int>(best.size()) > K) best.pop_back();
  }

  void dfs(size_t idx) {
    if (++nodes > limit) return;
    if (idx == it.size()) { if (satisfied()) record(); return; }
    if (!feasible(idx)) return;
    if (static_cast<int>(best.size()) == K && bound(idx) <= static_cast<double>(best.back().grossProfit)) return;
    const auto& x = it[idx];
    int c = cls[idx];
    int maxq = static_cast<int>(std::min<long long>(std::min(cap[idx], kindCap[c] - count[c]), (budget - price) / x.price));
    for (int v = std::max(0, maxq); v >= 0; --v) {
      q[idx] = v;
      count[c] += v;
      price += v * x.price;
      gp += v * (x.price - x.cost);
      pop += static_cast<long long>(v) * x.popularity;
      dfs(idx + 1);
      count[c] -= v;
      price -= v * x.price;
      gp -= v * (x.price - x.cost);
      pop -= static_cast<long long>(v) * x.popularity;
      q[idx] = 0;
      if (nodes > limit) return;
    }
  }
};

}  // namespace

bool planServes(const OptPlan& p, int people, const std::string& mode) {
  int c[6] = {0, 0, 0, 0, 0, 0};
  for (auto& [it, n] : p.items) c[clsOf(it.kind)] += n;
  bool needHot = mode != "bbq";
  return c[PROT] >= people && (!needHot || c[HOT] >= 1) && c[VS] >= 1;
}

std::vector<OptPlan> optimizeCombos(const std::vector<OptItem>& items, int people, long long budget, const std::string& mode, int maxPlans) {
  Search s;
  s.people = std::max(1, people);
  s.budget = budget;
  s.K = std::max(1, maxPlans);
  s.needHot = mode != "bbq";
  int P = s.people;
  s.kindCap[HOT] = s.needHot ? std::max(1, ceilDiv(P, 4)) : 0;
  s.kindCap[PROT] = 2 * P;
  s.kindCap[VS] = P;
  s.kindCap[DRINK] = P;
  s.kindCap[DESSERT] = P;
  s.kindCap[OTHER] = 0;
  // Proteins first so the hard constraint is decided early, then pot, greens, drinks, desserts.
  std::vector<OptItem> pool;
  for (auto& x : items) {
    Cls c = clsOf(x.kind);
    if (x.price <= 0 || c == OTHER || (c == HOT && !s.needHot)) continue;
    pool.push_back(x);
  }
  std::stable_sort(pool.begin(), pool.end(), [](const OptItem& a, const OptItem& b) {
    int ca = clsOf(a.kind), cb = clsOf(b.kind);
    static const int order[] = {1, 0, 2, 3, 4, 5};
    if (order[ca] != order[cb]) return order[ca] < order[cb];
    return (a.price - a.cost) * b.price > (b.price - b.cost) * a.price;
  });
  for (auto& x : pool) {
    Cls c = clsOf(x.kind);
    int cap = c == HOT ? s.kindCap[HOT] : (c == PROT || c == VS) ? std::max(1, ceilDiv(P, 2)) : P;
    s.it.push_back(x);
    s.cls.push_back(c);
    s.cap.push_back(cap);
  }
  s.prepare();
  s.dfs(0);
  for (auto& p : s.best) p.servesOk = planServes(p, P, mode);
  return s.best;
}

Json::Value planJson(const OptPlan& p) {
  Json::Value v(Json::objectValue), items(Json::arrayValue);
  for (auto& [it, n] : p.items) {
    Json::Value x(Json::objectValue);
    x["productId"] = Json::Int64(it.id);
    x["name"] = it.name;
    x["kind"] = it.kind;
    x["quantity"] = n;
    x["price"] = Json::Int64(it.price);
    x["unitCost"] = Json::Int64(it.cost);
    items.append(x);
  }
  v["items"] = items;
  v["price"] = Json::Int64(p.price);
  v["cogs"] = Json::Int64(p.cogs);
  v["grossProfit"] = Json::Int64(p.grossProfit);
  v["marginPct"] = p.marginPct;
  v["servesOk"] = p.servesOk;
  return v;
}

// ---------- simulate ----------

static Json::Value optD(const std::optional<double>& d) { return d ? Json::Value(*d) : Json::Value(); }
static Json::Value optI(const std::optional<long long>& v) { return v ? Json::Value(Json::Int64(*v)) : Json::Value(); }

Json::Value Fin::json() const {
  Json::Value v(Json::objectValue);
  v["revenue"] = Json::Int64(revenue);
  v["cogs"] = Json::Int64(cogs);
  v["grossProfit"] = Json::Int64(grossProfit);
  v["marginPct"] = optD(marginPct);
  return v;
}

long long priceFromPct(long long price, double pct) { return static_cast<long long>(std::floor(static_cast<double>(price) * (100.0 + pct) / 100.0 + 0.5)); }

Sim simulate(long long oldPrice, long long newPrice, long long cost, long long qty) {
  Sim s;
  s.oldPrice = oldPrice;
  s.newPrice = newPrice;
  s.qty = qty;
  auto fin = [&](long long price) {
    Fin f;
    f.revenue = qty * price;
    f.cogs = qty * cost;
    f.grossProfit = f.revenue - f.cogs;
    if (price > 0) f.marginPct = pct1(price - cost, price);
    return f;
  };
  s.before = fin(oldPrice);
  s.after = fin(newPrice);
  s.deltaRevenue = s.after.revenue - s.before.revenue;
  s.deltaGrossProfit = s.after.grossProfit - s.before.grossProfit;
  return s;
}

// ---------- proposals ----------

Json::Value snapshotOf(const Catalog& c, const std::vector<long long>& ids) {
  Json::Value v(Json::objectValue);
  for (auto id : ids) {
    auto it = c.find(id);
    auto key = std::to_string(id);
    if (it == c.end()) { v[key] = Json::Value(); continue; }
    Json::Value x(Json::objectValue), parts(Json::arrayValue);
    x["price"] = Json::Int64(it->second.price);
    auto ps = it->second.parts;
    std::sort(ps.begin(), ps.end(), [](const Part& a, const Part& b) { return a.productId < b.productId; });
    for (auto& p : ps) {
      Json::Value pair(Json::arrayValue);
      pair.append(Json::Int64(p.productId));
      pair.append(p.quantity);
      parts.append(pair);
    }
    x["parts"] = parts;
    v[key] = x;
  }
  return v;
}

int applyCheck(const std::string& type, const std::string& status, bool confirm, const Json::Value& snapshot, const Catalog& now, bool* stale) {
  if (stale) *stale = false;
  if (!confirm || type == "review_cost") return 400;
  if (status != "pending") return 409;
  std::vector<long long> ids;
  if (snapshot.isObject())
    for (auto& k : snapshot.getMemberNames()) { try { ids.push_back(std::stoll(k)); } catch (...) {} }
  if (snapshotOf(now, ids) != snapshot) {
    if (stale) *stale = true;
    return 409;
  }
  return 0;
}

std::string impactFromPricePct(double pct) {
  double a = std::fabs(pct);
  return a <= 5.0 ? "low" : a <= 10.0 ? "medium" : "high";
}

namespace {

Json::Value strs(std::initializer_list<std::string> xs) {
  Json::Value a(Json::arrayValue);
  for (auto& x : xs) a.append(x);
  return a;
}

Json::Value expected(long long cost, long long revenue, long long gp, long long delta, Json::Value assumptions) {
  Json::Value e(Json::objectValue);
  e["cost"] = Json::Int64(cost);
  e["revenue"] = Json::Int64(revenue);
  e["grossProfit"] = Json::Int64(gp);
  e["deltaGrossProfit"] = Json::Int64(delta);
  e["assumptions"] = assumptions;
  return e;
}

Json::Value proposal(const std::string& type, const std::string& target, const std::string& title, const std::string& problem, Json::Value evidence,
                     const std::string& text, Json::Value change, Json::Value exp, const std::string& impact, const std::string& note, Json::Value snapshot) {
  Json::Value p(Json::objectValue);
  p["type"] = type;
  p["target"] = target;
  p["title"] = title;
  p["problem"] = problem;
  p["evidence"] = evidence;
  p["proposal"] = text;
  p["change"] = change;
  p["expected"] = exp;
  p["customerImpact"] = impact;
  p["impactNote"] = note;
  p["snapshot"] = snapshot;
  return p;
}

double median(std::vector<double> v) {
  if (v.empty()) return 0;
  std::sort(v.begin(), v.end());
  size_t n = v.size();
  return n % 2 ? v[n / 2] : (v[n / 2 - 1] + v[n / 2]) / 2.0;
}

long long ceilTo1000(double v) { return static_cast<long long>(std::ceil(v / 1000.0 - 1e-9)) * 1000; }

const char* HOLD = "Giữ nguyên sản lượng kỳ hiện tại (chưa có dữ liệu co giãn giá)";

}  // namespace

std::vector<Json::Value> newComboProposals(const Catalog& c, int count) {
  std::vector<Json::Value> out;
  std::vector<OptItem> pool;
  for (auto& [id, p] : c) {
    if (p.combo() || !p.available) continue;
    auto cost = effectiveCost(c, id);
    if (!cost.value) continue;
    pool.push_back({id, p.name, p.kind, p.price, *cost.value, p.popularity});
  }
  if (pool.empty() || count <= 0) return out;
  // Signatures of combos already on the menu so suggestions are new.
  std::set<std::string> seen;
  auto sigOf = [](std::vector<std::pair<long long, int>> v) {
    std::sort(v.begin(), v.end());
    std::string s;
    for (auto& [id, n] : v) s += std::to_string(id) + "x" + std::to_string(n) + ",";
    return s;
  };
  for (auto& [id, p] : c)
    if (p.combo()) {
      std::vector<std::pair<long long, int>> v;
      for (auto& part : p.parts) v.emplace_back(part.productId, part.quantity);
      seen.insert(sigOf(v));
    }
  struct Cfg { int people; const char* mode; const char* label; };
  const std::vector<Cfg> cfgs = {{2, "both", "Lẩu & Nướng"}, {4, "both", "Lẩu & Nướng"}, {2, "bbq", "Nướng"}, {4, "hotpot", "Lẩu"},
                                 {6, "both", "Lẩu & Nướng"}, {3, "bbq", "Nướng"}, {3, "hotpot", "Lẩu"}, {8, "both", "Lẩu & Nướng"}};
  for (auto& cfg : cfgs) {
    if (static_cast<int>(out.size()) >= count) break;
    long long budget = cfg.people * 230000LL;
    auto plans = optimizeCombos(pool, cfg.people, budget, cfg.mode, 3);
    for (auto& plan : plans) {
      std::vector<std::pair<long long, int>> v;
      for (auto& [it, n] : plan.items) v.emplace_back(it.id, n);
      auto sig = sigOf(v);
      if (seen.count(sig)) continue;
      seen.insert(sig);
      long long price = std::max(plan.cogs, static_cast<long long>(std::floor(plan.price * 0.92 / 1000.0)) * 1000);
      long long gp = price - plan.cogs;
      std::string name = std::string("Combo Đề Xuất ") + std::to_string(cfg.people) + " Người – " + cfg.label;
      for (auto& o : out) if (o["change"]["name"].asString() == name) name += " (" + std::to_string(out.size() + 1) + ")";
      Json::Value items(Json::arrayValue);
      std::vector<long long> ids;
      std::vector<std::string> names;
      for (auto& [it, n] : plan.items) {
        Json::Value x(Json::objectValue);
        x["productId"] = Json::Int64(it.id);
        x["productName"] = it.name;
        x["quantity"] = n;
        items.append(x);
        ids.push_back(it.id);
        names.push_back(std::to_string(n) + "× " + it.name);
      }
      std::string list;
      for (size_t i = 0; i < names.size(); ++i) list += (i ? ", " : "") + names[i];
      Json::Value change(Json::objectValue);
      change["name"] = name;
      change["price"] = Json::Int64(price);
      change["items"] = items;
      double margin = price > 0 ? pct1(gp, price) : 0.0;
      out.push_back(proposal("new_combo", "new:" + sig, "Combo mới: " + name,
                             "Chưa có combo tối ưu lãi gộp cho nhóm " + std::to_string(cfg.people) + " người (" + cfg.label + ")",
                             strs({"Giá lẻ thành phần: " + vnd(plan.price), "Giá vốn: " + vnd(plan.cogs), "Biên gộp ở giá combo: " + pctVi(margin)}),
                             "Tạo " + name + " giá " + vnd(price) + " gồm " + list + " (tạo ở trạng thái tạm ẩn để Admin tự bật)", change,
                             expected(plan.cogs, price, gp, gp, strs({"Tính trên mỗi combo bán ra", "Combo mới chưa có lịch sử bán"})), "low",
                             "Thêm lựa chọn mới, không đổi món hiện có", snapshotOf(c, ids)));
      break;
    }
  }
  return out;
}

std::vector<Json::Value> generateProposals(const Catalog& c, const Summary& s, const Context& ctx, int newCombos) {
  std::vector<Json::Value> out;
  auto itemAgg = [&](long long id) { auto it = s.items.find(id); return it == s.items.end() ? ItemAgg{} : it->second; };

  // Combos: high revenue (top half) with margin below the combo median.
  struct CA { const Item* p; long long cost; double margin; ItemAgg a; };
  std::vector<CA> combos;
  for (auto& [id, p] : c) {
    if (!p.combo() || p.price <= 0) continue;
    auto cost = effectiveCost(c, id);
    if (!cost.value) continue;
    combos.push_back({&p, *cost.value, pct1(p.price - *cost.value, p.price), itemAgg(id)});
  }
  std::vector<double> margins;
  for (auto& x : combos) margins.push_back(x.margin);
  double med = round1(median(margins));
  auto byRev = combos;
  std::stable_sort(byRev.begin(), byRev.end(), [](const CA& a, const CA& b) { return a.a.revenue > b.a.revenue; });
  size_t half = (byRev.size() + 1) / 2;
  for (size_t i = 0; i < byRev.size() && i < half; ++i) {
    const auto& x = byRev[i];
    if (x.a.revenue <= 0 || !(x.margin < med) || med >= 100.0) continue;
    long long retail = 0;
    for (auto& part : x.p->parts) { auto it = c.find(part.productId); if (it != c.end()) retail += it->second.price * part.quantity; }
    Json::Value ev = strs({"Doanh thu " + ctx.rangeLabel + ": " + vnd(x.a.revenue) + " (" + std::to_string(x.a.qty) + " combo)",
                           "Biên " + pctVi(x.margin) + " (trung vị combo " + pctVi(med) + ")", "Giá lẻ thành phần: " + vnd(retail)});
    std::vector<long long> ids{x.p->id};
    for (auto& part : x.p->parts) ids.push_back(part.productId);
    // Reprice to the median margin, rounded up to 1.000đ.
    long long newPrice = ceilTo1000(static_cast<double>(x.cost) / (1.0 - med / 100.0));
    if (newPrice > x.p->price) {
      double pct = static_cast<double>(newPrice - x.p->price) * 100.0 / static_cast<double>(x.p->price);
      Json::Value ch(Json::objectValue);
      ch["productId"] = Json::Int64(x.p->id);
      ch["productName"] = x.p->name;
      ch["oldPrice"] = Json::Int64(x.p->price);
      ch["newPrice"] = Json::Int64(newPrice);
      long long q = x.a.qty;
      out.push_back(proposal("combo_reprice", "combo:" + std::to_string(x.p->id), "Điều chỉnh giá " + x.p->name,
                             x.p->name + " doanh thu cao nhưng biên thấp", ev,
                             "Tăng giá từ " + vnd(x.p->price) + " lên " + vnd(newPrice) + " để đạt biên ≈ " + pctVi(med) +
                                 (newPrice > retail && retail > 0 ? " (lưu ý: cao hơn tổng giá lẻ " + vnd(retail) + ")" : ""),
                             ch, expected(q * x.cost, q * newPrice, q * (newPrice - x.cost), q * (newPrice - x.p->price), strs({HOLD, "Giá vốn combo giữ nguyên " + vnd(x.cost)})),
                             impactFromPricePct(pct), "Giá tăng " + pctVi(pct) + " so với hiện tại", snapshotOf(c, ids)));
    }
    // Swap one component for a cheaper-cost item of the same kind (only when the combo cost is derived).
    if (!x.p->costPrice) {
      long long bestSave = 0;
      const Item *rm = nullptr, *add = nullptr;
      int qty = 1;
      for (auto& part : x.p->parts) {
        auto it = c.find(part.productId);
        if (it == c.end()) continue;
        auto oc = effectiveCost(c, part.productId);
        if (!oc.value) continue;
        for (auto& [cid, cand] : c) {
          if (cand.combo() || !cand.available || cand.kind != it->second.kind || cid == part.productId) continue;
          bool inCombo = std::any_of(x.p->parts.begin(), x.p->parts.end(), [&](const Part& pp) { return pp.productId == cid; });
          auto cc = effectiveCost(c, cid);
          if (inCombo || !cc.value || cand.price * 10 < it->second.price * 9) continue;  // keep ≥ 90% of the retail value
          long long save = (*oc.value - *cc.value) * part.quantity;
          if (save > bestSave) { bestSave = save; rm = &it->second; add = &cand; qty = part.quantity; }
        }
      }
      if (rm && add) {
        Json::Value ch(Json::objectValue);
        ch["comboId"] = Json::Int64(x.p->id);
        ch["productName"] = x.p->name;
        ch["removeProductId"] = Json::Int64(rm->id);
        ch["removeProductName"] = rm->name;
        ch["addProductId"] = Json::Int64(add->id);
        ch["addProductName"] = add->name;
        ch["quantity"] = qty;
        auto ids2 = ids;
        ids2.push_back(add->id);
        long long q = x.a.qty, newCost = x.cost - bestSave;
        out.push_back(proposal("combo_swap", "combo:" + std::to_string(x.p->id), "Đổi thành phần " + x.p->name,
                               x.p->name + " doanh thu cao nhưng biên thấp", ev,
                               "Đổi " + std::to_string(qty) + "× " + rm->name + " sang " + std::to_string(qty) + "× " + add->name + " (cùng loại, giá vốn thấp hơn " +
                                   vnd(bestSave) + "/combo), giữ giá " + vnd(x.p->price),
                               ch, expected(q * newCost, q * x.p->price, q * (x.p->price - newCost), q * bestSave, strs({HOLD, "Giá combo giữ nguyên"})),
                               add->price < rm->price ? "medium" : "low", "Khách nhận món khác cùng loại; giá combo không đổi", snapshotOf(c, ids2)));
      }
    }
  }

  // Single items: menu engineering.
  std::vector<MeIn> me;
  for (auto& [id, p] : c) {
    if (p.combo()) continue;
    auto cost = effectiveCost(c, id);
    if (!cost.value) continue;
    me.push_back({id, itemAgg(id).qty, p.price - *cost.value});
  }
  auto cls = classify(me);
  long long totalQty = 0, sumCm = 0;
  for (auto& x : me) { totalQty += x.qty; sumCm += x.qty * x.unitProfit; }
  long long avgCm = totalQty > 0 ? divRound(sumCm, totalQty) : 0;
  int promoted = 0, demoted = 0, reviewed = 0;
  for (auto& x : me) {
    const auto& p = c.at(x.id);
    auto a = itemAgg(x.id);
    auto k = cls.count(x.id) ? cls[x.id] : "";
    Json::Value ev = strs({"Bán " + std::to_string(a.qty) + " phần, doanh thu " + vnd(a.revenue) + " (" + ctx.rangeLabel + ")",
                           "Lãi gộp/phần " + vnd(x.unitProfit) + " (trung bình có trọng số " + vnd(avgCm) + ")"});
    long long cogs = a.qty * (p.price - x.unitProfit);
    Json::Value keep = expected(cogs, a.revenue, a.revenue - cogs, 0, strs({HOLD, "Không ước tính sản lượng tăng/giảm khi chưa có dữ liệu"}));
    if (k == "puzzle" && p.available && !p.recommended && promoted < 3) {
      Json::Value ch(Json::objectValue);
      ch["productId"] = Json::Int64(x.id);
      ch["productName"] = p.name;
      ch["is_recommended"] = true;
      ++promoted;
      out.push_back(proposal("promote_item", "item:" + std::to_string(x.id), "Đẩy mạnh " + p.name, p.name + " lãi cao nhưng bán ít (puzzle)", ev,
                             "Gắn nhãn “Gợi ý” cho " + p.name + " để khách dễ thấy hơn", ch, keep, "low", "Chỉ đổi nhãn gợi ý trên menu", snapshotOf(c, {x.id})));
    } else if (k == "dog" && p.recommended && demoted < 3) {
      Json::Value ch(Json::objectValue);
      ch["productId"] = Json::Int64(x.id);
      ch["productName"] = p.name;
      ch["is_recommended"] = false;
      ++demoted;
      out.push_back(proposal("demote_item", "item:" + std::to_string(x.id), "Bỏ gợi ý " + p.name, p.name + " bán ít và lãi thấp (dog) nhưng đang được gợi ý", ev,
                             "Bỏ nhãn “Gợi ý” của " + p.name + " để nhường chỗ cho món lãi cao", ch, keep, "low", "Món vẫn bán bình thường", snapshotOf(c, {x.id})));
    }
    double m = p.price > 0 ? pct1(x.unitProfit, p.price) : 0.0;
    if (p.price > 0 && m < 30.0 && reviewed < 3) {
      ++reviewed;
      Json::Value ch(Json::objectValue);
      ch["productId"] = Json::Int64(x.id);
      ch["productName"] = p.name;
      out.push_back(proposal("review_cost", "cost:" + std::to_string(x.id), "Rà soát giá vốn " + p.name, "Biên gộp " + pctVi(m) + " thấp hơn 30%",
                             strs({"Giá bán " + vnd(p.price) + ", giá vốn " + vnd(p.price - x.unitProfit)}), "Kiểm tra lại nhà cung cấp/định lượng hoặc giá bán của " + p.name,
                             ch, keep, "low", "Chỉ để thông tin, không tự áp dụng", snapshotOf(c, {x.id})));
    }
  }
  auto miss = missingCosts(c);
  if (!miss.empty()) {
    Json::Value ch(Json::objectValue);
    ch["productIds"] = miss[0]["productIds"];
    out.push_back(proposal("review_cost", "missing_costs", "Nhập giá vốn còn thiếu", miss[0]["message"].asString(), strs({"Không tính được lãi cho các món này"}),
                           "Nhập giá vốn để phân tích đầy đủ (Admin → Thực đơn)", ch, expected(0, 0, 0, 0, strs({"Chỉ để thông tin"})), "low", "Không ảnh hưởng khách", Json::Value(Json::objectValue)));
  }
  for (auto& p : newComboProposals(c, newCombos)) out.push_back(p);
  return out;
}

// ---------- JSON builders ----------

Json::Value missingCosts(const Catalog& c) {
  Json::Value a(Json::arrayValue), ids(Json::arrayValue);
  int total = 0;
  for (auto& [id, p] : c) {
    ++total;
    if (!effectiveCost(c, id).value) ids.append(Json::Int64(id));
  }
  if (ids.empty()) return a;
  Json::Value m(Json::objectValue);
  m["field"] = "cost_price";
  m["message"] = std::to_string(ids.size()) + "/" + std::to_string(total) + " món chưa có giá vốn";
  m["productIds"] = ids;
  a.append(m);
  return a;
}

Json::Value inventoryMissing() {
  Json::Value m(Json::objectValue);
  m["field"] = "inventory";
  m["message"] = "Chưa có dữ liệu tồn kho: hệ thống chưa quản lý kho nên không phân tích tồn kho.";
  return m;
}

static std::map<long long, std::string> classesFor(const Catalog& c, const Summary& s) {
  std::vector<MeIn> me;
  for (auto& [id, p] : c) {
    if (p.combo()) continue;
    auto cost = effectiveCost(c, id);
    if (!cost.value) continue;
    auto it = s.items.find(id);
    me.push_back({id, it == s.items.end() ? 0 : it->second.qty, p.price - *cost.value});
  }
  return classify(me);
}

Json::Value itemsJson(const Catalog& c, const Summary& s) {
  auto cls = classesFor(c, s);
  std::vector<Json::Value> rows;
  for (auto& [id, p] : c) {
    if (p.combo()) continue;
    auto cost = effectiveCost(c, id);
    auto it = s.items.find(id);
    ItemAgg a = it == s.items.end() ? ItemAgg{} : it->second;
    std::optional<long long> cogs;
    if (a.qty == 0) { if (cost.value) cogs = 0; }
    else if (a.cogsComplete) cogs = a.cogs;
    Json::Value x(Json::objectValue);
    x["productId"] = Json::Int64(id);
    x["name"] = p.name;
    x["group"] = p.group;
    x["kind"] = p.kind;
    x["price"] = Json::Int64(p.price);
    x["unitCost"] = optI(cost.value);
    x["costIsDemo"] = cost.value && cost.demo;
    x["available"] = p.available;
    x["qty"] = Json::Int64(a.qty);
    x["revenue"] = Json::Int64(a.revenue);
    x["cogs"] = optI(cogs);
    x["grossProfit"] = cogs ? Json::Value(Json::Int64(a.revenue - *cogs)) : Json::Value();
    x["marginPct"] = cost.value && p.price > 0 ? Json::Value(pct1(p.price - *cost.value, p.price)) : Json::Value();
    x["unitProfit"] = cost.value ? Json::Value(Json::Int64(p.price - *cost.value)) : Json::Value();
    x["class"] = cls.count(id) ? Json::Value(cls[id]) : Json::Value();
    rows.push_back(x);
  }
  std::stable_sort(rows.begin(), rows.end(), [](const Json::Value& a, const Json::Value& b) { return a["revenue"].asInt64() > b["revenue"].asInt64(); });
  Json::Value out(Json::arrayValue);
  for (auto& r : rows) out.append(r);
  return out;
}

Json::Value combosJson(const Catalog& c, const Summary& s) {
  std::vector<Json::Value> rows;
  for (auto& [id, p] : c) {
    if (!p.combo()) continue;
    auto cost = effectiveCost(c, id);
    auto it = s.items.find(id);
    ItemAgg a = it == s.items.end() ? ItemAgg{} : it->second;
    std::optional<long long> cogs;
    if (a.qty == 0) { if (cost.value) cogs = 0; }
    else if (a.cogsComplete) cogs = a.cogs;
    long long retail = 0;
    Json::Value comps(Json::arrayValue);
    for (auto& part : p.parts) {
      auto ci = c.find(part.productId);
      if (ci == c.end()) continue;
      retail += ci->second.price * part.quantity;
      Json::Value x(Json::objectValue);
      x["productId"] = Json::Int64(part.productId);
      x["name"] = ci->second.name;
      x["quantity"] = part.quantity;
      x["price"] = Json::Int64(ci->second.price);
      x["unitCost"] = optI(effectiveCost(c, part.productId).value);
      comps.append(x);
    }
    Json::Value x(Json::objectValue);
    x["productId"] = Json::Int64(id);
    x["name"] = p.name;
    x["price"] = Json::Int64(p.price);
    x["unitCost"] = optI(cost.value);
    x["costIsDemo"] = cost.value && cost.demo;
    x["available"] = p.available;
    x["componentsRetail"] = Json::Int64(retail);
    x["components"] = comps;
    x["qty"] = Json::Int64(a.qty);
    x["revenue"] = Json::Int64(a.revenue);
    x["cogs"] = optI(cogs);
    x["grossProfit"] = cogs ? Json::Value(Json::Int64(a.revenue - *cogs)) : Json::Value();
    x["marginPct"] = cost.value && p.price > 0 ? Json::Value(pct1(p.price - *cost.value, p.price)) : Json::Value();
    rows.push_back(x);
  }
  std::stable_sort(rows.begin(), rows.end(), [](const Json::Value& a, const Json::Value& b) { return a["revenue"].asInt64() > b["revenue"].asInt64(); });
  Json::Value out(Json::arrayValue);
  for (auto& r : rows) out.append(r);
  return out;
}

Json::Value overviewJson(const Catalog& c, const Summary& s, const Range& r, const std::string& dataMode) {
  Json::Value o(Json::objectValue);
  o["range"] = r.json();
  o["dataMode"] = dataMode;
  o["hasData"] = s.total.orders > 0;
  bool demoCosts = false;
  for (auto& [id, p] : c) { auto cost = effectiveCost(c, id); if (cost.value && cost.demo) { demoCosts = true; break; } }
  o["usesDemo"] = s.usesDemoOrders || s.usesDemoCost || demoCosts;
  Json::Value missing = missingCosts(c);
  missing.append(inventoryMissing());
  o["missing"] = missing;
  const auto& t = s.total;
  Json::Value k(Json::objectValue);
  k["revenue"] = Json::Int64(t.revenue);
  k["cogs"] = optI(t.cogsOrNull());
  k["grossProfit"] = optI(t.grossProfit());
  k["grossMarginPct"] = optD(t.marginPct());
  k["orders"] = Json::Int64(t.orders);
  k["avgOrderValue"] = Json::Int64(t.aov());
  k["cogsCoveragePct"] = t.coveragePct();
  k["cogsEstimated"] = s.cogsEstimated;
  k["vatExcluded"] = true;
  o["kpi"] = k;
  // Best combo = most sold combo in the period (ties: revenue).
  const Item* best = nullptr;
  ItemAgg bestA;
  for (auto& [id, p] : c) {
    if (!p.combo()) continue;
    auto it = s.items.find(id);
    if (it == s.items.end() || it->second.qty <= 0) continue;
    if (!best || it->second.qty > bestA.qty || (it->second.qty == bestA.qty && it->second.revenue > bestA.revenue)) { best = &p; bestA = it->second; }
  }
  if (best) {
    Json::Value b(Json::objectValue);
    b["productId"] = Json::Int64(best->id);
    b["name"] = best->name;
    b["qty"] = Json::Int64(bestA.qty);
    b["revenue"] = Json::Int64(bestA.revenue);
    b["grossProfit"] = bestA.cogsComplete ? Json::Value(Json::Int64(bestA.revenue - bestA.cogs)) : Json::Value();
    o["bestCombo"] = b;
  } else {
    o["bestCombo"] = Json::Value();
  }
  Json::Value daily(Json::arrayValue);
  bool cogsKnown = t.cogsOrNull().has_value();
  for (long long d = r.fromDay; d <= r.toDay; ++d) {
    auto key = civilFromDays(d);
    auto it = s.days.find(key);
    Agg a = it == s.days.end() ? Agg{} : it->second;
    Json::Value x(Json::objectValue);
    x["day"] = key;
    x["revenue"] = Json::Int64(a.revenue);
    x["cogs"] = cogsKnown ? Json::Value(Json::Int64(a.cogs)) : Json::Value();
    x["grossProfit"] = cogsKnown ? Json::Value(Json::Int64(a.revenue - a.cogs)) : Json::Value();
    x["orders"] = Json::Int64(a.orders);
    daily.append(x);
  }
  o["daily"] = daily;
  o["items"] = itemsJson(c, s);
  o["combos"] = combosJson(c, s);
  return o;
}

Json::Value menuMatrix(const Catalog& c, const Summary& s) {
  Json::Value m(Json::objectValue);
  for (auto k : {"star", "plowhorse", "puzzle", "dog"}) m[k] = Json::Value(Json::arrayValue);
  for (auto& [id, k] : classesFor(c, s)) m[k].append(Json::Int64(id));
  return m;
}

// ---------- KPIs ----------

std::string kpiStatus(const std::string& key, std::optional<double> v, std::optional<double> target) {
  if (!v) return "no_data";
  if (key == "pricing_accuracy") return *v >= 100.0 ? "good" : *v >= 99.0 ? "warn" : "bad";
  if (key == "budget_compliance") return *v >= 100.0 ? "good" : *v >= 95.0 ? "warn" : "bad";
  if (key == "gross_margin") return *v >= 60.0 ? "good" : *v >= 45.0 ? "warn" : "bad";
  if (key == "selection_time") {
    if (!target) return "good";
    return *v <= *target ? "good" : *v <= *target * 1.2 ? "warn" : "bad";
  }
  if (!target || *target <= 0) return "good";  // higher is better, compared with the previous period
  return *v >= *target ? "good" : *v >= *target * 0.9 ? "warn" : "bad";
}

namespace {

struct TStats { long long n = 0; std::optional<double> avg, med; };
TStats tstats(const std::vector<Timing>& ts, int mia) {  // mia: -1 all, 0 without, 1 with
  std::vector<double> v;
  for (auto& t : ts)
    if (t.seconds >= 0 && t.seconds <= 7200 && (mia < 0 || t.usedMia == (mia == 1))) v.push_back(static_cast<double>(t.seconds));
  TStats s;
  s.n = static_cast<long long>(v.size());
  if (v.empty()) return s;
  double sum = 0;
  for (auto x : v) sum += x;
  s.avg = round1(sum / static_cast<double>(v.size()));
  s.med = round1(median(v));
  return s;
}
Json::Value tjson(const TStats& s) {
  Json::Value v(Json::objectValue);
  v["n"] = Json::Int64(s.n);
  v["avgSec"] = optD(s.avg);
  v["medianSec"] = optD(s.med);
  return v;
}

std::string atLocal(const std::string& iso, int tz) {
  auto ms = parseIsoMs(iso);
  if (!ms) return iso;
  auto local = isoUtc(*ms + tz * 1000LL);
  std::string zone = tz == 7 * 3600 ? "VNT" : "UTC" + std::string(tz >= 0 ? "+" : "") + std::to_string(tz / 3600);
  return local.substr(0, 10) + " " + local.substr(11, 5) + " " + zone;
}

}  // namespace

Json::Value kpisJson(const Summary& cur, const Summary& prev, const std::vector<Timing>& timings, const std::vector<Timing>& prevTimings, const TestRun& run, int tz) {
  Json::Value kpis(Json::arrayValue);
  auto kpi = [&](const std::string& key, const std::string& name, const std::string& formula, std::optional<double> value, const std::string& unit,
                 std::optional<double> target, long long n, const std::string& basis, const std::string& reason, Json::Value extra, std::string status = "") {
    Json::Value k(Json::objectValue);
    k["key"] = key;
    k["name"] = name;
    k["formula"] = formula;
    k["value"] = optD(value);
    k["unit"] = unit;
    k["status"] = status.empty() ? kpiStatus(key, value, target) : status;
    k["target"] = optD(target);
    k["n"] = Json::Int64(n);
    k["basis"] = basis;
    k["reason"] = reason;
    k["extra"] = extra.isNull() ? Json::Value(Json::objectValue) : extra;
    kpis.append(k);
  };
  const std::string when = run.present ? atLocal(run.at, tz) : "";
  // 1. pricing accuracy
  if (run.present && run.pricingTested > 0) {
    double v = pct1(run.pricingPassed, run.pricingTested);
    long long bad = run.pricingTested - run.pricingPassed;
    kpi("pricing_accuracy", "Độ chính xác tổng tiền", "Số lần tính đúng / Tổng số lần kiểm thử × 100%", v, "%", 100.0, run.pricingTested,
        "Lần kiểm thử " + when + ", " + std::to_string(run.pricingOrders) + " đơn + " + std::to_string(run.pricingSynthetic) + " giỏ tổng hợp",
        bad == 0 ? "Mọi lần tính khớp đến từng đồng" : std::to_string(bad) + " lần tính lệch so với tính lại độc lập", Json::Value());
  } else {
    kpi("pricing_accuracy", "Độ chính xác tổng tiền", "Số lần tính đúng / Tổng số lần kiểm thử × 100%", std::nullopt, "%", 100.0, 0, "Chưa chạy kiểm thử",
        "Bấm “Chạy kiểm thử” để đo", Json::Value());
  }
  // 2. budget compliance
  if (run.present && run.budgetTested > 0) {
    double v = pct1(run.budgetPassed, run.budgetTested);
    long long bad = run.budgetTested - run.budgetPassed;
    kpi("budget_compliance", "Tỷ lệ combo đúng ngân sách", "Số combo hợp lệ / Tổng số combo kiểm × 100%", v, "%", 100.0, run.budgetTested,
        "Lần kiểm thử " + when + ", lưới " + std::to_string(run.budgetCases) + " cặp (số người 1–8, ngân sách 150.000–3.000.000đ)",
        bad == 0 ? "Không combo nào vượt ngân sách" : std::to_string(bad) + " combo vượt ngân sách", Json::Value());
  } else {
    kpi("budget_compliance", "Tỷ lệ combo đúng ngân sách", "Số combo hợp lệ / Tổng số combo kiểm × 100%", std::nullopt, "%", 100.0, 0, "Chưa chạy kiểm thử",
        "Bấm “Chạy kiểm thử” để đo", Json::Value());
  }
  // 3. selection time
  {
    auto all = tstats(timings, -1), with = tstats(timings, 1), without = tstats(timings, 0), before = tstats(prevTimings, -1);
    Json::Value extra(Json::objectValue);
    extra["withMia"] = tjson(with);
    extra["withoutMia"] = tjson(without);
    std::optional<double> target;
    std::string basis;
    if (before.n >= 5) { target = before.med; basis = "Trung vị kỳ trước (n=" + std::to_string(before.n) + ")"; }
    else if (with.n >= 5) { target = with.med; basis = "Trung vị nhóm có dùng Mia (n=" + std::to_string(with.n) + ")"; }
    else if (all.n >= 5) { target = all.med; basis = "Trung vị hiện có"; }
    if (all.n < 5) {
      kpi("selection_time", "Thời gian chọn món", "Trung vị (giây) từ lúc mở phiên bàn đến đơn đầu tiên, bỏ giá trị > 2 giờ", std::nullopt, "s", target, all.n,
          "Ghi tự động ở server khi mở bàn bằng QR/PIN", "Chưa đủ dữ liệu (n=" + std::to_string(all.n) + " < 5)", extra, "no_data");
    } else {
      auto avg = pctVi(*all.avg);
      std::string reason = "Trung bình " + avg.substr(0, avg.size() - 1) + " giây";
      if (with.med && without.med) reason += "; có Mia " + std::to_string(static_cast<long long>(*with.med)) + "s, không Mia " + std::to_string(static_cast<long long>(*without.med)) + "s";
      kpi("selection_time", "Thời gian chọn món", "Trung vị (giây) từ lúc mở phiên bàn đến đơn đầu tiên, bỏ giá trị > 2 giờ", all.med, "s", target, all.n,
          basis.empty() ? "Dữ liệu kỳ đang xem" : basis, reason, extra);
    }
  }
  // 4–6. finance
  const auto& t = cur.total;
  const auto& p = prev.total;
  auto gp = t.grossProfit();
  auto pgp = p.orders > 0 ? p.grossProfit() : std::nullopt;
  if (t.orders == 0) {
    kpi("gross_profit", "Lợi nhuận gộp", "Doanh thu − Giá vốn", std::nullopt, "VND", pgp ? std::optional<double>(static_cast<double>(*pgp)) : std::nullopt, 0, "Kỳ đang xem",
        "Chưa có đơn trong kỳ", Json::Value(), "no_data");
  } else if (!gp) {
    kpi("gross_profit", "Lợi nhuận gộp", "Doanh thu − Giá vốn", std::nullopt, "VND", std::nullopt, t.orders, "Kỳ đang xem", "Thiếu giá vốn: chưa tính được lợi nhuận", Json::Value(), "no_data");
  } else {
    std::optional<double> target = pgp ? std::optional<double>(static_cast<double>(*pgp)) : std::nullopt;
    std::string status = target ? "" : kpiStatus("gross_margin", t.marginPct(), std::nullopt);
    Json::Value extra(Json::objectValue);
    extra["cogsCoveragePct"] = t.coveragePct();
    kpi("gross_profit", "Lợi nhuận gộp", "Doanh thu − Giá vốn", static_cast<double>(*gp), "VND", target, t.orders,
        target ? "Kỳ trước: " + vnd(*pgp) : "Chưa có số liệu kỳ trước; đánh giá theo biên gộp",
        target ? (*gp >= *pgp ? "Không thấp hơn kỳ trước" : "Thấp hơn kỳ trước " + vnd(*pgp - *gp)) : "Biên gộp " + pctVi(t.marginPct().value_or(0)), extra, status);
  }
  {
    auto m = t.orders > 0 ? t.marginPct() : std::nullopt;
    Json::Value extra(Json::objectValue);
    extra["cogsCoveragePct"] = t.coveragePct();
    extra["cogsEstimated"] = cur.cogsEstimated;
    kpi("gross_margin", "Biên lợi nhuận gộp", "Lợi nhuận gộp / Doanh thu × 100%", m, "%", 60.0, t.orders,
        "Biên gộp tham khảo nhà hàng lẩu nướng 60–70% (food cost 30–40%)",
        !m ? (t.orders == 0 ? "Chưa có đơn trong kỳ" : "Thiếu giá vốn") : *m >= 60 ? "Đạt mức tham khảo" : *m >= 45 ? "Dưới mức tham khảo 60%" : "Thấp hơn nhiều so với mức 60%", extra);
  }
  {
    std::optional<double> v = t.orders > 0 ? std::optional<double>(static_cast<double>(t.aov())) : std::nullopt;
    std::optional<double> target = p.orders > 0 ? std::optional<double>(static_cast<double>(p.aov())) : std::nullopt;
    kpi("avg_order_value", "Giá trị đơn trung bình", "Doanh thu / Số đơn", v, "VND", target, t.orders,
        target ? "Kỳ trước: " + vnd(p.aov()) + " (" + std::to_string(p.orders) + " đơn)" : "Chưa có số liệu kỳ trước",
        !v ? "Chưa có đơn trong kỳ" : target ? (*v >= *target ? "Không thấp hơn kỳ trước" : "Thấp hơn kỳ trước") : "Chưa có kỳ trước để so sánh", Json::Value());
  }
  // Priorities: up to three weakest (bad, then warn, then no_data on finance KPIs).
  Json::Value pr(Json::arrayValue);
  for (const char* want : {"bad", "warn", "no_data"}) {
    for (auto& k : kpis) {
      if (pr.size() >= 3) break;
      if (k["status"].asString() != want) continue;
      auto key = k["key"].asString();
      if (std::string(want) == "no_data" && key != "gross_profit" && key != "gross_margin" && key != "pricing_accuracy") continue;
      Json::Value x(Json::objectValue);
      x["key"] = key;
      x["why"] = k["name"].asString() + ": " + k["reason"].asString();
      std::string tgt;
      if (k["target"].isNull()) tgt = key == "gross_profit" ? "Nhập đủ giá vốn để đo" : "Có dữ liệu để đo";
      else if (k["unit"].asString() == "VND") tgt = (key == "selection_time" ? "≤ " : "≥ ") + vnd(static_cast<long long>(k["target"].asDouble()));
      else tgt = (key == "selection_time" ? "≤ " : "≥ ") + (k["unit"].asString() == "%" ? pctVi(k["target"].asDouble()) : std::to_string(static_cast<long long>(k["target"].asDouble())) + " giây");
      x["target"] = tgt;
      x["basis"] = k["basis"];
      pr.append(x);
    }
  }
  Json::Value out(Json::objectValue);
  out["kpis"] = kpis;
  out["priorities"] = pr;
  if (run.present) {
    Json::Value r(Json::objectValue), pz(Json::objectValue), bz(Json::objectValue);
    r["id"] = Json::Int64(run.id);
    r["at"] = run.at;
    pz["tested"] = Json::Int64(run.pricingTested);
    pz["passed"] = Json::Int64(run.pricingPassed);
    bz["tested"] = Json::Int64(run.budgetTested);
    bz["passed"] = Json::Int64(run.budgetPassed);
    r["pricing"] = pz;
    r["budget"] = bz;
    out["lastTestRun"] = r;
  } else {
    out["lastTestRun"] = Json::Value();
  }
  return out;
}

}  // namespace hb::ba
