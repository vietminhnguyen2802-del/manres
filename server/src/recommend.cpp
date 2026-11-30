#include "recommend.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <set>

#include "util.hpp"

namespace hb {
namespace {

const Label& reasonFor(const std::string& kind) {
  static const std::map<std::string, Label> R = {
      {"hotpot", {"Nồi lẩu để cả nhóm cùng chia sẻ", "A shared pot for the whole table"}},
      {"meat", {"Thịt nướng được gọi nhiều, hợp khẩu vị số đông", "Popular grilled meat that suits most tastes"}},
      {"seafood", {"Hải sản giúp bữa ăn cân bằng với thịt", "Seafood to balance the meats"}},
      {"veg", {"Rau nấm giải ngấy cho lẩu và nướng", "Greens and mushrooms to lighten the meal"}},
      {"side", {"Món ăn kèm no bụng", "A filling side dish"}},
      {"drink", {"Đồ uống cho mỗi người", "A drink for each guest"}},
      {"dessert", {"Tráng miệng cho vui", "A sweet finish"}},
  };
  auto it = R.find(kind);
  return it == R.end() ? R.at("side") : it->second;
}

template <class C, class V>
bool contains(const C& c, const V& v) { return std::find(c.begin(), c.end(), v) != c.end(); }

int score(const Prod& p, const Prefs& pref) {
  return p.popularity + (p.is_best_seller ? 20 : 0) + (contains(pref.preferProteins, p.protein) ? 40 : 0) + (contains(pref.mustInclude, p.id) ? 1000 : 0);
}

std::vector<Prod> usable(const std::vector<Prod>& all, const Prefs& pref) {
  std::vector<Prod> out;
  for (auto& p : all)
    if (p.is_available && p.kind != "combo" && !(pref.noSpicy && p.spicy_level > 0) && !(pref.vegetarian && !p.is_vegetarian) &&
        !contains(pref.excludeProteins, p.protein) && !contains(pref.excludeIds, p.id))
      out.push_back(p);
  return out;
}

// Insertion-ordered quantities (iteration order matters for the plan items, like a JS Map).
struct Qty {
  std::vector<std::pair<Prod, int>> v;
  int* find(long long id) { for (auto& [p, n] : v) if (p.id == id) return &n; return nullptr; }
  bool has(long long id) { return find(id) != nullptr; }
  long long total() const { long long s = 0; for (auto& [p, n] : v) s += p.price * n; return s; }
  void put(const Prod& p, int n = 1) { if (int* x = find(p.id)) *x += n; else v.emplace_back(p, n); }
};

std::optional<Plan> build(const std::vector<Prod>& pool, int people, long long budget, const Prefs& pref, const std::string& mode, const Label& label) {
  auto by = [&](std::initializer_list<const char*> kinds) {
    std::vector<Prod> r;
    for (auto& p : pool) for (auto k : kinds) if (p.kind == k) { r.push_back(p); break; }
    std::stable_sort(r.begin(), r.end(), [&](const Prod& a, const Prod& b) {
      int sa = score(a, pref), sb = score(b, pref);
      if (sa != sb) return sa > sb;
      return a.price < b.price;
    });
    return r;
  };
  auto hot = mode == "bbq" ? std::vector<Prod>{} : by({"hotpot"});
  auto meats = mode == "hotpot" ? std::vector<Prod>{} : by({"meat", "seafood"});
  auto vegs = by({"veg"}), sides = by({"side"}), drinks = by({"drink"}), desserts = by({"dessert"});
  if (hot.empty() && meats.empty()) return std::nullopt;

  Qty qty;
  auto fits = [&](const Prod& p, int n = 1) { return qty.total() + p.price * n <= budget; };
  double perHead = static_cast<double>(budget) / people;

  // 1) Core: hotpot(s) and vegetables.
  int potCount = hot.empty() ? 0 : (people >= 6 ? 2 : 1);
  for (int i = 0; i < potCount; ++i) { const auto& p = hot[i % hot.size()]; if (fits(p)) qty.put(p); }
  if (!vegs.empty()) { int n = static_cast<int>(std::ceil(people / 3.0)); for (int i = 0; i < n; ++i) if (fits(vegs[0])) qty.put(vegs[0]); }
  // Requested sides/desserts go in before the optional extras.
  for (auto& p : pool)
    if (contains(pref.mustInclude, p.id) && (p.kind == "side" || p.kind == "dessert") && !qty.has(p.id) && fits(p)) qty.put(p);

  // 2) Meat/seafood portions, interleaving proteins for variety.
  if (!meats.empty()) {
    std::vector<std::pair<std::string, std::vector<Prod>>> groups;
    for (auto& m : meats) {
      auto it = std::find_if(groups.begin(), groups.end(), [&](auto& g) { return g.first == m.protein; });
      if (it == groups.end()) groups.push_back({m.protein, {m}}); else it->second.push_back(m);
    }
    std::vector<Prod> order;
    for (size_t r = 0; order.size() < meats.size(); ++r)
      for (auto& g : groups) if (r < g.second.size()) order.push_back(g.second[r]);
    int target = mode == "bbq" ? people : std::max(1, static_cast<int>(std::ceil(people * 0.7)));
    int cap = std::max(1, static_cast<int>(std::ceil(people / 2.0)));
    int portions = 0;
    bool progressed = true;
    while (portions < target && progressed) {
      progressed = false;
      for (auto& m : order) {
        if (portions >= target) break;
        int* cur = qty.find(m.id);
        if ((cur ? *cur : 0) >= cap || !fits(m)) continue;
        qty.put(m);
        ++portions;
        progressed = true;
      }
    }
  }
  // A plan must feed the group: at least one main portion per two guests.
  int mains = 0;
  for (auto& [p, n] : qty.v) if (p.kind == "hotpot" || p.kind == "meat" || p.kind == "seafood") mains += n;
  if (mains < static_cast<int>(std::ceil(people / 2.0))) return std::nullopt;

  // 3) Drinks (one per guest), degrading to cheapest, then fewer, if the budget is tight.
  if (!drinks.empty()) {
    auto sorted = drinks;
    std::stable_sort(sorted.begin(), sorted.end(), [](const Prod& a, const Prod& b) { return a.price < b.price; });
    const Prod cheapest = sorted[0];
    const Prod* asked = nullptr;
    for (auto& d : drinks) if (contains(pref.mustInclude, d.id)) { asked = &d; break; }
    const Prod pick = asked ? *asked : (perHead >= 150000 ? drinks[0] : cheapest);
    int n = people;
    while (n > 0 && !fits(pick, n)) --n;
    if (n == 0 && pick.id != cheapest.id) {
      n = people;
      while (n > 0 && !fits(cheapest, n)) --n;
      if (n) qty.put(cheapest, n);
    } else if (n > 0) qty.put(pick, n);
  }

  // 4) Sides with leftover money, only when the budget is comfortable.
  if (perHead >= 150000) {
    int added = 0;
    for (auto& s : sides) {
      if (added >= 1 + people / 4) break;
      if (fits(s) && !qty.has(s.id)) { qty.put(s); ++added; }
    }
  }
  if (perHead >= 260000 && !desserts.empty() && fits(desserts[0], people)) qty.put(desserts[0], people);

  Plan plan;
  plan.label = label;
  for (auto& [p, n] : qty.v) plan.items.push_back({p, n, reasonFor(p.kind)});
  plan.total = qty.total();
  if (plan.total > budget) return std::nullopt;  // defensive: never exceed
  plan.budget = budget;
  plan.remaining = budget - plan.total;
  return plan;
}

}  // namespace

RecResult recommendMeal(const std::vector<Prod>& all, int people, long long budget, const Prefs& pref) {
  people = std::max(1, people);
  RecResult res;
  res.perPerson = static_cast<long long>(std::floor(static_cast<double>(budget) / people));
  auto pool = usable(all, pref);
  std::string wanted = pref.mode.value_or("both");
  std::vector<std::pair<std::string, Label>> variants;
  variants.push_back({wanted, wanted == "both" ? Label{"Cân bằng lẩu & nướng", "Balanced hotpot & BBQ"}
                               : wanted == "bbq" ? Label{"Nướng theo yêu cầu", "BBQ as requested"}
                                                 : Label{"Lẩu theo yêu cầu", "Hotpot as requested"}});
  const std::vector<std::pair<std::string, Label>> alts = {
      {"bbq", {"Phương án nghiêng về nướng", "BBQ-focused alternative"}},
      {"hotpot", {"Phương án nghiêng về lẩu", "Hotpot-focused alternative"}},
      {"both", {"Phương án cân bằng", "Balanced alternative"}}};
  for (auto& a : alts) if (a.first != wanted) variants.push_back(a);
  std::set<std::string> seen;
  for (auto& [m, l] : variants) {
    auto p = build(pool, people, budget, pref, m, l);
    if (!p) continue;
    std::vector<std::string> sig;
    for (auto& i : p->items) sig.push_back(std::to_string(i.product.id) + "x" + std::to_string(i.quantity));
    std::sort(sig.begin(), sig.end());
    auto key = join(sig, ",");
    if (seen.count(key)) continue;
    seen.insert(key);
    res.plans.push_back(*p);
    if (res.plans.size() == 3) break;
  }
  if (res.plans.empty()) {
    long long mn = -1;
    for (auto& p : pool)
      if (p.kind == "hotpot" || p.kind == "meat" || p.kind == "seafood" || p.kind == "veg") mn = mn < 0 ? p.price : std::min(mn, p.price);
    res.feasible = false;
    res.minimum = mn < 0 ? 0 : mn * std::max(1, static_cast<int>(std::ceil(people / 2.0)));
    return res;
  }
  res.feasible = true;
  return res;
}

}  // namespace hb
