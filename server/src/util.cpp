#include "util.hpp"

#include <openssl/rand.h>

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <fstream>
#include <regex>
#include <sstream>

#include "win_compat.hpp"

namespace hb {

std::string env(const char* key, const std::string& def) {
  const char* v = std::getenv(key);
  return v ? std::string(v) : def;
}
bool envSet(const char* key) {
  const char* v = std::getenv(key);
  return v && *v;
}

// KEY=value lines; quotes stripped; existing variables are not overridden.
void loadDotEnv(const std::string& path) {
  std::ifstream f(path);
  if (!f) return;
  std::string line;
  while (std::getline(f, line)) {
    if (!line.empty() && line.back() == '\r') line.pop_back();
    auto t = trim(line);
    if (t.empty() || t[0] == '#') continue;
    if (startsWith(t, "export ")) t = trim(t.substr(7));
    auto eq = t.find('=');
    if (eq == std::string::npos) continue;
    auto k = trim(t.substr(0, eq));
    auto v = trim(t.substr(eq + 1));
    if (v.size() >= 2 && ((v.front() == '"' && v.back() == '"') || (v.front() == '\'' && v.back() == '\''))) v = v.substr(1, v.size() - 2);
    else {
      auto hash = v.find(" #");
      if (hash != std::string::npos) v = trim(v.substr(0, hash));
    }
    if (!k.empty() && !std::getenv(k.c_str())) setenv(k.c_str(), v.c_str(), 0);
  }
}

// The server is production unless APP_ENV/NODE_ENV says development or test (dev secrets allowed only then).
bool isProduction() {
  auto e = env("APP_ENV", env("NODE_ENV"));
  return !(e == "development" || e == "test");
}

std::string toJson(const Json::Value& v) {
  Json::StreamWriterBuilder b;
  b["indentation"] = "";
  b["emitUTF8"] = true;
  return Json::writeString(b, v);
}

std::optional<Json::Value> parseJson(std::string_view s) {
  Json::CharReaderBuilder b;
  b["collectComments"] = false;
  b["strictRoot"] = false;
  std::unique_ptr<Json::CharReader> r(b.newCharReader());
  Json::Value out;
  std::string errs;
  if (s.empty() || !r->parse(s.data(), s.data() + s.size(), &out, &errs)) return std::nullopt;
  return out;
}

Json::Value obj() { return Json::Value(Json::objectValue); }
Json::Value arr() { return Json::Value(Json::arrayValue); }

uint64_t randomU64() {
  uint64_t v = 0;
  RAND_bytes(reinterpret_cast<unsigned char*>(&v), sizeof v);
  return v;
}
int randomInt(int lo, int hiExclusive) {
  if (hiExclusive <= lo) return lo;
  return lo + static_cast<int>(randomU64() % static_cast<uint64_t>(hiExclusive - lo));
}
std::string randomHex(size_t bytes) {
  std::vector<unsigned char> b(bytes);
  RAND_bytes(b.data(), static_cast<int>(bytes));
  static const char* h = "0123456789abcdef";
  std::string s;
  for (auto c : b) { s += h[c >> 4]; s += h[c & 15]; }
  return s;
}
std::string uuid4() {
  unsigned char b[16];
  RAND_bytes(b, 16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  char out[37];
  std::snprintf(out, sizeof out, "%02x%02x%02x%02x-%02x%02x-%02x%02x-%02x%02x-%02x%02x%02x%02x%02x%02x", b[0], b[1], b[2], b[3], b[4], b[5], b[6], b[7], b[8], b[9], b[10], b[11], b[12], b[13], b[14], b[15]);
  return out;
}
std::string base36(uint64_t v) {
  static const char* d = "0123456789abcdefghijklmnopqrstuvwxyz";
  if (!v) return "0";
  std::string s;
  while (v) { s += d[v % 36]; v /= 36; }
  std::reverse(s.begin(), s.end());
  return s;
}
// Same shape as the TS version: prefix-<4 chars of time><4 random chars>, upper-cased.
std::string genId(const std::string& prefix) {
  auto t = base36(static_cast<uint64_t>(nowMs()));
  auto r = base36(randomU64());
  while (r.size() < 4) r = "0" + r;
  return upper(prefix + "-" + t.substr(t.size() > 4 ? t.size() - 4 : 0) + r.substr(0, 4));
}

int64_t nowMs() {
  return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
}
std::string isoFromMs(int64_t ms) {
  std::time_t s = static_cast<std::time_t>(ms / 1000);
  std::tm tm{};
  gmtime_r(&s, &tm);
  char buf[40];
  std::snprintf(buf, sizeof buf, "%04d-%02d-%02dT%02d:%02d:%02d.%03dZ", tm.tm_year + 1900, tm.tm_mon + 1, tm.tm_mday, tm.tm_hour, tm.tm_min, tm.tm_sec, static_cast<int>(((ms % 1000) + 1000) % 1000));
  return buf;
}
std::string isoNow() { return isoFromMs(nowMs()); }
std::string utcDate(int64_t offsetDays) { return isoFromMs(nowMs() + offsetDays * 86400000LL).substr(0, 10); }

// PostgreSQL text timestamps (session TimeZone=UTC) -> JavaScript-style ISO strings.
std::string pgTimestampToIso(const std::string& pg) {
  static const std::regex re(R"(^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.(\d+))?([+-]\d{2})?(:?(\d{2}))?$)");
  std::smatch m;
  if (!std::regex_match(pg, m, re)) return pg;
  std::string frac = m[4].matched ? m[4].str() : "";
  frac = (frac + "000").substr(0, 3);
  std::tm tm{};
  std::sscanf((m[1].str() + " " + m[2].str()).c_str(), "%d-%d-%d %d:%d:%d", &tm.tm_year, &tm.tm_mon, &tm.tm_mday, &tm.tm_hour, &tm.tm_min, &tm.tm_sec);
  tm.tm_year -= 1900;
  tm.tm_mon -= 1;
  int64_t secs = static_cast<int64_t>(timegm(&tm));
  if (m[5].matched) {
    int oh = std::stoi(m[5].str());
    int om = m[7].matched ? std::stoi(m[7].str()) : 0;
    secs -= (oh * 3600 + (oh < 0 ? -om : om) * 60);
  }
  return isoFromMs(secs * 1000 + std::stoi(frac));
}

std::string trim(std::string_view s) {
  size_t a = 0, b = s.size();
  while (a < b && std::isspace(static_cast<unsigned char>(s[a]))) ++a;
  while (b > a && std::isspace(static_cast<unsigned char>(s[b - 1]))) --b;
  return std::string(s.substr(a, b - a));
}
std::string upper(std::string s) {
  for (auto& c : s) c = static_cast<char>(std::toupper(static_cast<unsigned char>(c)));
  return s;
}
std::string lower(std::string s) {
  for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
  return s;
}
bool startsWith(std::string_view s, std::string_view p) { return s.substr(0, p.size()) == p; }
bool endsWith(std::string_view s, std::string_view p) { return s.size() >= p.size() && s.substr(s.size() - p.size()) == p; }
std::vector<std::string> split(std::string_view s, char sep) {
  std::vector<std::string> out;
  size_t start = 0;
  for (size_t i = 0; i <= s.size(); ++i)
    if (i == s.size() || s[i] == sep) { out.emplace_back(s.substr(start, i - start)); start = i + 1; }
  return out;
}
std::string join(const std::vector<std::string>& xs, const std::string& sep) {
  std::string s;
  for (size_t i = 0; i < xs.size(); ++i) { if (i) s += sep; s += xs[i]; }
  return s;
}
std::string replaceAll(std::string s, std::string_view from, std::string_view to) {
  if (from.empty()) return s;
  size_t pos = 0;
  while ((pos = s.find(from, pos)) != std::string::npos) { s.replace(pos, from.size(), to); pos += to.size(); }
  return s;
}
std::string urlEncode(std::string_view s) {
  std::ostringstream o;
  for (unsigned char c : s) {
    if (std::isalnum(c) || c == '-' || c == '_' || c == '.' || c == '~') o << c;
    else { char b[4]; std::snprintf(b, sizeof b, "%%%02X", c); o << b; }
  }
  return o.str();
}
std::string padStart(std::string s, size_t n, char c) {
  while (s.size() < n) s.insert(s.begin(), c);
  return s;
}

}  // namespace hb
