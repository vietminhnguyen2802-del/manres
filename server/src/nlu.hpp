// Pure parsing helpers for Mia's demo assistant (port of src/lib/chat/nlu.ts). No DB access.
#pragma once
#include <optional>
#include <string>
#include <vector>

#include "text.hpp"

namespace hb::nlu {

std::string detectLang(const std::string& text, const std::string& ui);  // "vi" | "en"
std::optional<long long> parseAmount(const std::string& raw);
std::optional<long long> parseBudget(const std::string& text);
std::optional<long long> parseBudgetDelta(const std::string& text);

struct People { int people = 0; int kids = 0; };
std::optional<People> parsePeople(const std::string& text);
std::optional<int> parsePeopleDelta(const std::string& text);

struct PrefPatch {
  std::optional<bool> noSpicy, vegetarian;
  std::optional<std::string> mode;
  std::vector<std::string> exclude, prefer, unexclude;
};
PrefPatch parsePrefPatch(const std::string& text);
std::optional<std::string> inferMode(const std::string& text);

struct Named { long long id = 0; std::string slug, name, name_en; };
// Indices into menu of mentioned products: longest match wins, ordered by position in the text.
std::vector<size_t> findProducts(const std::string& text, const std::vector<Named>& menu);
std::optional<int> parsePlanPick(const std::string& text);

// Regex test on the normalized text (ECMAScript syntax).
bool has(const std::string& text, const std::string& pattern);
bool test(const std::string& normalized, const std::string& pattern);

}  // namespace hb::nlu
