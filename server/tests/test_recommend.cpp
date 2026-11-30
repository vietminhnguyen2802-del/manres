// Port of tests/recommend.test.ts: the budget engine never exceeds the budget and uses real menu prices.
#include <catch_amalgamated.hpp>

#include <set>

#include "recommend.hpp"

using namespace hb;

namespace {
Prod P(long long id, const char* name, long long price, const char* kind, const char* protein = "none") {
  Prod p;
  p.id = id; p.name = name; p.name_en = name; p.price = price; p.kind = kind; p.protein = protein; p.popularity = 50;
  return p;
}
std::vector<Prod> menu() {
  std::vector<Prod> m = {P(1, "Ba chỉ bò", 129000, "meat", "beef"), P(2, "Ba chỉ heo", 99000, "meat", "pork"), P(3, "Tôm", 119000, "seafood", "seafood"),
                         P(4, "Sườn bò", 189000, "meat", "beef"), P(5, "Lẩu kim chi", 159000, "hotpot", "pork"), P(6, "Lẩu nấm", 149000, "hotpot", "none"),
                         P(7, "Rau nấm", 49000, "veg"), P(8, "Trà đào", 35000, "drink"), P(9, "Coca", 20000, "drink"),
                         P(10, "Cơm chiên", 59000, "side"), P(11, "Mực", 109000, "seafood", "seafood"), P(12, "Combo", 400000, "combo")};
  m[0].popularity = 100;
  m[4].spicy_level = 2;
  m[5].is_vegetarian = m[6].is_vegetarian = m[7].is_vegetarian = m[8].is_vegetarian = true;
  m[10].is_available = false;
  return m;
}
long long priceOf(long long id) { for (auto& p : menu()) if (p.id == id) return p.price; return -1; }
}  // namespace

TEST_CASE("recommendMeal never exceeds the budget across many inputs", "[recommend]") {
  for (int people : {1, 2, 3, 4, 6, 8, 12})
    for (long long budget : {100000LL, 250000LL, 600000LL, 1000000LL, 3000000LL}) {
      auto r = recommendMeal(menu(), people, budget);
      if (r.feasible)
        for (auto& p : r.plans) { CHECK(p.total <= budget); CHECK(p.remaining == budget - p.total); }
    }
}

TEST_CASE("plan total equals the sum of real menu prices", "[recommend]") {
  auto r = recommendMeal(menu(), 3, 600000);
  REQUIRE(r.feasible);
  for (auto& pl : r.plans) {
    long long sum = 0;
    for (auto& i : pl.items) sum += priceOf(i.product.id) * i.quantity;
    CHECK(pl.total == sum);
  }
}

TEST_CASE("never recommends unavailable items or combos", "[recommend]") {
  auto r = recommendMeal(menu(), 4, 1500000);
  REQUIRE(r.feasible);
  for (auto& pl : r.plans)
    for (auto& i : pl.items) { CHECK(i.product.id != 11); CHECK(i.product.kind != "combo"); }
}

TEST_CASE("honours no-spicy", "[recommend]") {
  Prefs p;
  p.noSpicy = true;
  auto r = recommendMeal(menu(), 3, 700000, p);
  REQUIRE(r.feasible);
  for (auto& pl : r.plans) for (auto& i : pl.items) CHECK(i.product.spicy_level == 0);
}

TEST_CASE("honours vegetarian and excluded proteins", "[recommend]") {
  Prefs veg;
  veg.vegetarian = true;
  auto v = recommendMeal(menu(), 2, 500000, veg);
  REQUIRE(v.feasible);
  for (auto& pl : v.plans) for (auto& i : pl.items) CHECK(i.product.is_vegetarian);
  Prefs nb;
  nb.excludeProteins = {"beef"};
  auto r = recommendMeal(menu(), 3, 700000, nb);
  REQUIRE(r.feasible);
  for (auto& pl : r.plans) for (auto& i : pl.items) CHECK(i.product.protein != "beef");
}

TEST_CASE("reports insufficient budget with the minimum needed", "[recommend]") {
  auto r = recommendMeal(menu(), 6, 50000);
  CHECK_FALSE(r.feasible);
  CHECK(r.minimum > 50000);
}

TEST_CASE("gives alternatives and balances categories", "[recommend]") {
  auto r = recommendMeal(menu(), 3, 600000);
  REQUIRE(r.feasible);
  CHECK(r.plans.size() > 1);
  std::set<std::string> kinds;
  for (auto& i : r.plans[0].items) kinds.insert(i.product.kind);
  CHECK(kinds.count("hotpot"));
  CHECK((kinds.count("meat") || kinds.count("seafood")));
  CHECK(kinds.count("veg"));
}

TEST_CASE("mustInclude puts a requested dish into the plan when it fits", "[recommend]") {
  Prefs p;
  p.mustInclude = {10};  // fried rice (side) asked for by name
  auto r = recommendMeal(menu(), 3, 700000, p);
  REQUIRE(r.feasible);
  bool found = false;
  for (auto& i : r.plans[0].items) found = found || i.product.id == 10;
  CHECK(found);
}
