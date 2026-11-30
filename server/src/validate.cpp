#include "validate.hpp"

#include <cmath>
#include <mutex>
#include <regex>
#include <unordered_map>

#include "text.hpp"
#include "util.hpp"

namespace hb {

bool jsonIsInt(const Json::Value& v) {
  if (v.isIntegral() && !v.isBool()) return true;
  if (v.isDouble()) { double d = v.asDouble(); return std::isfinite(d) && std::floor(d) == d && std::fabs(d) < 9e15; }
  return false;
}

bool fullMatch(const std::string& s, const char* pattern) {
  static std::mutex m;
  static std::unordered_map<std::string, std::regex> cache;
  std::lock_guard<std::mutex> lk(m);
  auto it = cache.find(pattern);
  if (it == cache.end()) it = cache.emplace(pattern, std::regex(pattern, std::regex::ECMAScript)).first;
  return std::regex_match(s, it->second);
}

Validator::Validator(const Json::Value& body) : b_(body), obj_(body.isObject()) {
  if (!obj_) errors.push_back(": Expected object");
}

bool Validator::present(const char* key) const { return obj_ && b_.isMember(key) && !b_[key].isNull(); }

std::optional<std::string> Validator::str(const char* key, StrRule r) {
  if (!obj_) return std::nullopt;
  if (!b_.isMember(key) || (r.nullable && b_[key].isNull())) {
    if (r.required) fail(key, "Required");
    return std::nullopt;
  }
  const auto& v = b_[key];
  if (!v.isString()) { fail(key, "Expected string"); return std::nullopt; }
  std::string s = v.asString();
  if (r.trim) s = trim(s);
  auto len = utf8Length(s);
  if (len < r.min) { fail(key, "Too small"); return std::nullopt; }
  if (len > r.max) { fail(key, "Too big"); return std::nullopt; }
  if (r.pattern && !fullMatch(s, r.pattern)) { fail(key, "Invalid"); return std::nullopt; }
  return s;
}

std::optional<std::string> Validator::email(const char* key, bool required) {
  return str(key, {.required = required, .max = 254, .pattern = R"([A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})"});
}

std::optional<std::string> Validator::oneOf(const char* key, bool required, std::initializer_list<const char*> values) {
  if (!obj_) return std::nullopt;
  if (!b_.isMember(key)) { if (required) fail(key, "Required"); return std::nullopt; }
  const auto& v = b_[key];
  if (v.isString()) for (auto x : values) if (v.asString() == x) return v.asString();
  fail(key, "Invalid option");
  return std::nullopt;
}

std::optional<long long> Validator::integer(const char* key, bool required, long long min, long long max, bool nullable) {
  if (!obj_) return std::nullopt;
  if (!b_.isMember(key) || (nullable && b_[key].isNull())) { if (required) fail(key, "Required"); return std::nullopt; }
  const auto& v = b_[key];
  if (!jsonIsInt(v)) { fail(key, "Expected integer"); return std::nullopt; }
  long long x = v.isDouble() ? static_cast<long long>(v.asDouble()) : v.asInt64();
  if (x < min || x > max) { fail(key, "Out of range"); return std::nullopt; }
  return x;
}

std::optional<bool> Validator::boolean(const char* key, bool required) {
  if (!obj_) return std::nullopt;
  if (!b_.isMember(key)) { if (required) fail(key, "Required"); return std::nullopt; }
  if (!b_[key].isBool()) { fail(key, "Expected boolean"); return std::nullopt; }
  return b_[key].asBool();
}

}  // namespace hb
