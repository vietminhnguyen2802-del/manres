// Poster menu card settings (settings.key = 'menu_card'); prices and photos always come from the live menu.
#pragma once
#include <json/json.h>

#include <optional>
#include <string>
#include <vector>

namespace hb {

Json::Value defaultMenuCard();
// Strict validation (unknown keys rejected); returns the cleaned config or nullopt with errors.
std::optional<Json::Value> validateMenuCard(const Json::Value& v, std::vector<std::string>& errors);
// Stored value merged over defaults; falls back to defaults when invalid.
Json::Value normalizeMenuCard(const Json::Value& stored);

}  // namespace hb
