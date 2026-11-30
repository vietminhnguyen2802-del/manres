// Request body validation (the zod schemas of the TS version, written out by hand).
#pragma once
#include <json/json.h>

#include <cstdint>
#include <initializer_list>
#include <limits>
#include <optional>
#include <string>
#include <vector>

namespace hb {

struct StrRule {
  bool required = false;
  size_t min = 0, max = std::numeric_limits<size_t>::max();
  bool trim = false;      // z.string().trim()
  bool nullable = false;  // .nullable(): null counts as absent
  const char* pattern = nullptr;  // ECMAScript regex the whole value must match
};

class Validator {
 public:
  explicit Validator(const Json::Value& body);
  bool isObject() const { return obj_; }
  bool ok() const { return errors.empty(); }
  std::vector<std::string> errors;

  std::optional<std::string> str(const char* key, StrRule r);
  std::optional<std::string> email(const char* key, bool required);
  std::optional<std::string> oneOf(const char* key, bool required, std::initializer_list<const char*> values);
  std::optional<long long> integer(const char* key, bool required, long long min = std::numeric_limits<long long>::min(),
                                   long long max = std::numeric_limits<long long>::max(), bool nullable = false);
  std::optional<bool> boolean(const char* key, bool required);
  bool present(const char* key) const;
  void fail(const std::string& path, const std::string& msg) { errors.push_back(path + ": " + msg); }
  const Json::Value& raw() const { return b_; }

 private:
  const Json::Value& b_;
  bool obj_;
};

bool jsonIsInt(const Json::Value& v);
bool fullMatch(const std::string& s, const char* pattern);

}  // namespace hb
