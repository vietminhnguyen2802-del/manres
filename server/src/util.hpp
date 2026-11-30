// Small shared helpers: environment, JSON, ids, time, strings.
#pragma once
#include <json/json.h>

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace hb {

// Environment (process env wins over .env, like Next.js).
std::string env(const char* key, const std::string& def = "");
bool envSet(const char* key);
void loadDotEnv(const std::string& path);
bool isProduction();

// JSON
std::string toJson(const Json::Value& v);
std::optional<Json::Value> parseJson(std::string_view s);
Json::Value obj();
Json::Value arr();

// Randomness and ids
std::string randomHex(size_t bytes);
uint64_t randomU64();
int randomInt(int lo, int hiExclusive);
std::string uuid4();
std::string base36(uint64_t v);
std::string genId(const std::string& prefix);  // e.g. ORD-K3F9AB12

// Time (UTC)
int64_t nowMs();
std::string isoNow();                       // 2026-11-08T03:04:05.123Z
std::string isoFromMs(int64_t ms);
std::string utcDate(int64_t offsetDays = 0);  // YYYY-MM-DD
std::string pgTimestampToIso(const std::string& pg);  // "2026-11-08 03:04:05.12+00" -> ISO Z

// Strings
std::string trim(std::string_view s);
std::string upper(std::string s);
std::string lower(std::string s);
bool startsWith(std::string_view s, std::string_view p);
bool endsWith(std::string_view s, std::string_view p);
std::vector<std::string> split(std::string_view s, char sep);
std::string join(const std::vector<std::string>& xs, const std::string& sep);
std::string replaceAll(std::string s, std::string_view from, std::string_view to);
std::string urlEncode(std::string_view s);
std::string padStart(std::string s, size_t n, char c);

}  // namespace hb
