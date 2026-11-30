// Pure budget recommendation engine (port of src/lib/recommend.ts). Works only on the products it is given.
#pragma once
#include <optional>
#include <string>
#include <vector>

namespace hb {

struct Prod {
  long long id = 0;
  std::string name, name_en, kind, protein, image_url, slug;
  long long price = 0;
  int spicy_level = 0;
  bool is_vegetarian = false, is_available = true, is_best_seller = false;
  int popularity = 0;
};

struct Prefs {
  std::optional<std::string> mode;  // hotpot | bbq | both
  bool noSpicy = false, vegetarian = false;
  std::vector<std::string> excludeProteins, preferProteins;
  std::vector<long long> excludeIds, mustInclude;  // mustInclude: dishes asked for by name
};

struct Label { std::string vi, en; };
struct PlanItem { Prod product; int quantity = 0; Label reason; };
struct Plan { Label label; std::vector<PlanItem> items; long long total = 0, budget = 0, remaining = 0; };

struct RecResult {
  bool feasible = false;
  long long perPerson = 0;
  long long minimum = 0;  // when not feasible
  std::vector<Plan> plans;
};

RecResult recommendMeal(const std::vector<Prod>& all, int people, long long budget, const Prefs& pref = {});

}  // namespace hb
