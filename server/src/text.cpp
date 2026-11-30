#include "text.hpp"

#include <cstdint>
#include <unordered_map>
#include <vector>

namespace hb {
namespace {

// Decodes one UTF-8 sequence; invalid bytes are returned as-is.
uint32_t next(std::string_view s, size_t& i) {
  unsigned char c = static_cast<unsigned char>(s[i]);
  int n = c < 0x80 ? 0 : (c >> 5) == 6 ? 1 : (c >> 4) == 14 ? 2 : (c >> 3) == 30 ? 3 : -1;
  if (n <= 0 || i + n >= s.size()) { ++i; return c; }
  uint32_t cp = c & (0x3f >> n);
  for (int k = 1; k <= n; ++k) {
    unsigned char d = static_cast<unsigned char>(s[i + k]);
    if ((d >> 6) != 2) { ++i; return c; }
    cp = (cp << 6) | (d & 0x3f);
  }
  i += n + 1;
  return cp;
}

void put(std::string& out, uint32_t cp) {
  if (cp < 0x80) out += static_cast<char>(cp);
  else if (cp < 0x800) { out += static_cast<char>(0xc0 | (cp >> 6)); out += static_cast<char>(0x80 | (cp & 0x3f)); }
  else if (cp < 0x10000) { out += static_cast<char>(0xe0 | (cp >> 12)); out += static_cast<char>(0x80 | ((cp >> 6) & 0x3f)); out += static_cast<char>(0x80 | (cp & 0x3f)); }
  else { out += static_cast<char>(0xf0 | (cp >> 18)); out += static_cast<char>(0x80 | ((cp >> 12) & 0x3f)); out += static_cast<char>(0x80 | ((cp >> 6) & 0x3f)); out += static_cast<char>(0x80 | (cp & 0x3f)); }
}

// Precomposed Latin letters -> base ASCII letter (covers Vietnamese and common Western accents).
const std::unordered_map<uint32_t, char>& foldMap() {
  static const std::unordered_map<uint32_t, char> m = [] {
    std::unordered_map<uint32_t, char> t;
    const std::vector<std::pair<std::string_view, char>> groups = {
        {"àáảãạăằắẳẵặâầấẩẫậäåāÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÄÅĀ", 'a'}, {"èéẻẽẹêềếểễệëēÈÉẺẼẸÊỀẾỂỄỆËĒ", 'e'},
        {"ìíỉĩịïīÌÍỈĨỊÏĪ", 'i'}, {"òóỏõọôồốổỗộơờớởỡợöøōÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÖØŌ", 'o'},
        {"ùúủũụưừứửữựüūÙÚỦŨỤƯỪỨỬỮỰÜŪ", 'u'}, {"ỳýỷỹỵÿỲÝỶỸỴŸ", 'y'}, {"đĐ", 'd'}, {"çÇ", 'c'}, {"ñÑ", 'n'},
    };
    for (auto& [chars, base] : groups) {
      size_t i = 0;
      while (i < chars.size()) t[next(chars, i)] = base;
    }
    return t;
  }();
  return m;
}

}  // namespace

std::string norm(std::string_view s) {
  const auto& fm = foldMap();
  std::string out;
  bool space = false;
  size_t i = 0;
  while (i < s.size()) {
    uint32_t cp = next(s, i);
    if (cp >= 0x300 && cp <= 0x36f) continue;  // combining marks (NFD input)
    if (auto it = fm.find(cp); it != fm.end()) cp = static_cast<unsigned char>(it->second);
    if (cp < 0x80) {
      char c = static_cast<char>(std::tolower(static_cast<int>(cp)));
      if (c == ' ' || c == '\t' || c == '\n' || c == '\r' || c == '\f' || c == '\v') { space = true; continue; }
      if (space && !out.empty()) out += ' ';
      space = false;
      out += c;
    } else {
      if (cp == 0xa0) { space = true; continue; }
      if (space && !out.empty()) out += ' ';
      space = false;
      put(out, cp);
    }
  }
  return out;
}

bool hasVietnameseMarks(std::string_view s) {
  static const std::string_view marks = "ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵĂÂĐÊÔƠƯÀÁẢÃẠÈÉẺẼẸÌÍỈĨỊÒÓỎÕỌÙÚỦŨỤỲÝỶỸỴ";
  static const std::vector<uint32_t> set = [] {
    std::vector<uint32_t> v;
    size_t i = 0;
    while (i < marks.size()) v.push_back(next(marks, i));
    return v;
  }();
  size_t i = 0;
  while (i < s.size()) {
    uint32_t cp = next(s, i);
    if (cp >= 0x80)
      for (auto m : set) if (m == cp) return true;
  }
  return false;
}

size_t utf8Length(std::string_view s) {
  size_t n = 0, i = 0;
  while (i < s.size()) { next(s, i); ++n; }
  return n;
}

std::string fmtVnd(long long n) {
  bool neg = n < 0;
  unsigned long long v = neg ? static_cast<unsigned long long>(-n) : static_cast<unsigned long long>(n);
  std::string d = std::to_string(v), out;
  int c = 0;
  for (auto it = d.rbegin(); it != d.rend(); ++it) {
    if (c && c % 3 == 0) out.insert(out.begin(), '.');
    out.insert(out.begin(), *it);
    ++c;
  }
  return (neg ? "-" : "") + out + " ₫";
}

std::string slugify(std::string_view s) {
  auto n = norm(s);
  std::string out;
  for (char c : n) {
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out += c;
    else if (out.empty() || out.back() != '-') out += '-';
  }
  while (!out.empty() && out.front() == '-') out.erase(out.begin());
  while (!out.empty() && out.back() == '-') out.pop_back();
  return out.empty() ? "item" : out;
}

}  // namespace hb
