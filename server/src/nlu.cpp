#include "nlu.hpp"

#include <algorithm>
#include <cmath>
#include <map>
#include <mutex>
#include <regex>
#include <set>
#include <unordered_map>

#include "util.hpp"

namespace hb::nlu {
namespace {

// Compiled regex cache (patterns are built at runtime from word lists).
const std::regex& rx(const std::string& pattern, bool icase = false) {
  static std::mutex m;
  static std::unordered_map<std::string, std::unique_ptr<std::regex>> cache;
  std::lock_guard<std::mutex> lk(m);
  auto key = (icase ? "i:" : "c:") + pattern;
  auto it = cache.find(key);
  if (it != cache.end()) return *it->second;
  auto flags = std::regex::ECMAScript | std::regex::optimize;
  if (icase) flags |= std::regex::icase;
  auto& slot = cache[key];
  slot = std::make_unique<std::regex>(pattern, flags);
  return *slot;
}

bool search(const std::string& s, const std::string& pattern, std::smatch* m = nullptr) {
  std::smatch tmp;
  return std::regex_search(s, m ? *m : tmp, rx(pattern));
}

size_t countMatches(const std::string& s, const std::string& pattern, bool icase) {
  const auto& re = rx(pattern, icase);
  return static_cast<size_t>(std::distance(std::sregex_iterator(s.begin(), s.end(), re), std::sregex_iterator()));
}

const char* EN_WORDS = R"(\b(we|are|please|what|how|people|budget|hello|help|best|order|with|want|cheaper|add|remove|compare|kids?|spicy|drinks?|thanks?|what's|which|you|is it|can i|do you|need|would|like|today)\b)";
const char* VI_WORDS = R"(\b(nguoi|ngan sach|mon|lau|nuong|khong|cho|minh|toi|ban|nhe|oi|duoc|gi|bao nhieu|them|bot|re hon|chay|cay|the nao|hom nay|sao|vay|nhu the|nao|co|la|va|voi|di|an|uong)\b)";

const std::map<std::string, int>& numWords() {
  static const std::map<std::string, int> m = {{"mot", 1}, {"hai", 2}, {"ba", 3}, {"bon", 4}, {"tu", 4}, {"nam", 5}, {"sau", 6}, {"bay", 7}, {"tam", 8}, {"chin", 9}, {"muoi", 10},
                                               {"one", 1}, {"two", 2}, {"three", 3}, {"four", 4}, {"five", 5}, {"six", 6}, {"seven", 7}, {"eight", 8}, {"nine", 9}, {"ten", 10}};
  return m;
}
// Same key order as Object.keys in the TS source (alternation order matters for regex).
const std::string& W() {
  static const std::string w = "mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi|one|two|three|four|five|six|seven|eight|nine|ten";
  return w;
}
const std::string UNIT = "nguoi|ng|dua|khach|ban|thanh vien|pax|people|persons?|guests?|of us|adults?|nguoi lon";

int num(const std::string& s) {
  if (!s.empty() && std::all_of(s.begin(), s.end(), ::isdigit)) return std::stoi(s);
  auto it = numWords().find(s);
  return it == numWords().end() ? -1 : it->second;
}

double parseDec(std::string s) {
  std::replace(s.begin(), s.end(), ',', '.');
  try { return std::stod(s); } catch (...) { return 0; }
}

}  // namespace

bool test(const std::string& normalized, const std::string& pattern) { return search(normalized, pattern); }
bool has(const std::string& text, const std::string& pattern) { return search(norm(text), pattern); }

std::string detectLang(const std::string& text, const std::string& ui) {
  if (hasVietnameseMarks(text)) return "vi";
  auto n = norm(text);
  auto en = countMatches(text, EN_WORDS, true), vi = countMatches(n, VI_WORDS, false);
  if (en > vi) return "en";
  if (vi > en) return "vi";
  return ui;
}

// Amounts: 600k, 600 nghìn, 600.000, 1tr2, 1.2 triệu, nửa triệu, 1 củ, 1.5m, 800,000.
std::optional<long long> parseAmount(const std::string& raw) {
  std::string t = std::regex_replace(norm(raw), rx(R"((\d),(\d{3})\b)"), "$1$2");
  std::smatch m;
  if (search(t, R"(\bnua (?:trieu|cu)\b)") || search(t, R"(\bhalf a million\b)")) return 500000;
  if (search(t, R"((\d+)\s*(?:tr|trieu|cu|m)\s*(\d{1,3})(?![\d.,])(?!\s*(?:k|nghin|ngan|nguoi)))", &m)) {
    std::string frac = (m[2].str() + "000").substr(0, 3);
    return std::stoll(m[1].str()) * 1000000LL + std::stoll(frac) * 1000LL;
  }
  if (search(t, R"((\d+(?:[.,]\d+)?)\s*(?:trieu|tr|cu|m|million)\b)", &m)) return static_cast<long long>(std::llround(parseDec(m[1].str()) * 1e6));
  if (search(t, R"((\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan|thousand)\b)", &m)) return static_cast<long long>(std::llround(parseDec(m[1].str()) * 1000));
  if (search(t, R"((\d{1,3}(?:[.]\d{3})+|\d{5,})(?:\s*(?:d|vnd|dong))?)", &m)) {
    auto d = replaceAll(m[1].str(), ".", "");
    try { return std::stoll(d); } catch (...) { return std::nullopt; }
  }
  return std::nullopt;
}

std::optional<long long> parseBudget(const std::string& text) {
  auto v = parseAmount(text);
  if (v && *v) return v;
  // "ngân sách 500" -> 500k (people rarely write the zeros)
  std::smatch m;
  auto n = norm(text);
  if (search(n, R"(\b(?:ngan sach|budget|tam|khoang|co)\s*(?:la\s*|khoang\s*|of\s*)?(\d{2,4})\b(?!\s*(?:nguoi|ng|dua|khach|people|guests|pax)))", &m)) {
    long long x = std::stoll(m[1].str());
    if (x >= 50) return x * 1000;
  }
  return std::nullopt;
}

// "thêm 100k nữa" -> +100000, "bớt 50k" -> -50000; "tăng lên 800k" is an absolute budget (nullopt here).
std::optional<long long> parseBudgetDelta(const std::string& text) {
  auto n = norm(text);
  if (search(n, R"(\b(len|thanh|to)\s+\d)")) return std::nullopt;
  std::smatch m;
  bool found = search(n, R"(\b(them|tang|cong|add|plus|raise by|extra|more)\s+(?:them\s+|khoang\s+|another\s+)?(\d[\d.,]*\s*(?:k|nghin|ngan|tr|trieu|cu|m|000)?\w*))", &m) ||
               search(n, R"(\b(bot|giam|tru|less|minus|lower by|cut)\s+(?:di\s+|khoang\s+)?(\d[\d.,]*\s*(?:k|nghin|ngan|tr|trieu|cu|m|000)?\w*))", &m);
  if (!found) return std::nullopt;
  auto v = parseAmount(m[2].str());
  if (!v || *v < 1000) return std::nullopt;
  return search(m[1].str(), "^(bot|giam|tru|less|minus|lower|cut)") ? -*v : *v;
}

std::optional<People> parsePeople(const std::string& text) {
  auto n = norm(text);
  std::smatch kidM, adultM, m;
  bool hasKid = search(n, "(\\d+|" + W() + ")\\s*(?:tre em|tre con|be|chau|kids?|children|child)\\b", &kidM);
  std::string kidStr = hasKid ? kidM[1].str() : "";
  bool hasAdult = search(n, "(\\d+|" + W() + ")\\s*(?:nguoi lon|adults?)\\b", &adultM);
  if (hasKid && hasAdult) {
    int a = num(adultM[1].str()), k = num(kidStr);
    if (a > 0 && k >= 0) return People{std::min(50, a + k), k};
  }
  if (search(n, R"(\b(cap doi|couple|2 vo chong|vo chong|hai dua minh|2 dua minh)\b)")) return People{2, 0};
  if (search(n, R"(\b(mot minh|1 minh|alone|just me|by myself)\b)")) return People{1, 0};
  bool ok = search(n, "(\\d+|" + W() + ")\\s*(?:" + UNIT + ")\\b", &m);
  if (!ok)
    ok = search(n, "(?:nhom|tui minh|tui toi|chung minh|chung toi|bon minh|ban minh|group of|party of|table for|we are|we're|for)\\s*(?:co\\s*)?(\\d+|" + W() +
                       ")\\b(?!\\s*(?:k|tr|trieu|nghin|ngan|000|m\\b))",
                &m);
  if (!ok) return std::nullopt;
  int v = num(m[1].str());
  if (!(v >= 1)) return std::nullopt;
  int kids = 0;
  if (hasKid) { int k = num(kidStr); kids = std::min(v, k > 0 ? k : 0); }
  return People{std::min(50, v), kids};
}

std::optional<int> parsePeopleDelta(const std::string& text) {
  auto n = norm(text);
  std::smatch m;
  if (!search(n, "\\b(them|bot|giam|plus|add|minus|less)\\s+(\\d+|" + W() + ")\\s*(?:" + UNIT + ")\\b", &m)) return std::nullopt;
  int v = num(m[2].str());
  return search(m[1].str(), "^(bot|giam|minus|less)") ? -v : v;
}

PrefPatch parsePrefPatch(const std::string& text) {
  static const std::vector<std::pair<std::string, std::string>> PROTEINS = {
      {"seafood", "hai san|seafood|do bien|tom|muc|bach tuoc|shrimp|squid|octopus|fish"}, {"beef", "bo|beef"}, {"pork", "heo|lon|pork"}, {"chicken", "ga|chicken"}};
  static const std::string NEG =
      "khong an|ko an|k an|khong thich|ko thich|khong lay|ko lay|khong muon|di ung|tranh|bo bot|bo|bot|khong co|khong|no|without|skip|remove|drop|allergic to|don't eat|dont eat|do not eat|hold the|except|minus";
  static const std::string POS = "them|nhieu|thich|uu tien|muon an|an nhieu|more|add|love|prefer|extra|want|with|nhieu hon";
  auto n = " " + norm(text) + " ";
  PrefPatch p;
  if (search(n, R"(\b(khong|ko|k|chang|it|not|no|non|without)\s*(an\s*)?(duoc\s*)?(cay|spicy|spice|chili)\b|\bmild\b|\bnon.?spicy\b)")) p.noSpicy = true;
  else if (search(n, R"(\b(an cay duoc|cay cung duoc|thich cay|cay nhieu|them cay|an cay|spicy is fine|spicy ok|love spicy|like spicy|extra spicy|more spicy|spicy please)\b)")) p.noSpicy = false;
  if (search(n, R"(\b(khong an chay|ko an chay|an man|not vegetarian)\b)")) p.vegetarian = false;
  else if (search(n, R"(\b(an chay|do chay|mon chay|nguoi chay|chay thoi|vegetarian|vegan|veggie only|plant.?based)\b)")) p.vegetarian = true;
  if (search(n, R"(\b(chi|moi|toan|only|just)\s+(an\s+)?(lau|hotpot|hot pot)\b)")) p.mode = "hotpot";
  else if (search(n, R"(\b(chi|moi|toan|only|just)\s+(an\s+)?(nuong|bbq|grill)\b)")) p.mode = "bbq";
  else if (search(n, R"(\b(ca lau (va|lan|voi) nuong|lau va nuong|lau lan nuong|nuong va lau|both|hotpot and bbq|bbq and hotpot)\b)")) p.mode = "both";
  for (auto& [k, words] : PROTEINS) {
    if (!search(n, "\\b(?:" + words + ")\\b")) continue;
    if (search(n, "\\b(?:" + NEG + ")\\s+(?:an\\s+|mon\\s+|cac mon\\s+|any\\s+|the\\s+)?(?:" + words + ")\\b")) p.exclude.push_back(k);
    else if (search(n, "\\b(?:" + POS + ")\\s+(?:an\\s+|mon\\s+|them\\s+|some\\s+)?(?:" + words + ")\\b")) { p.prefer.push_back(k); p.unexclude.push_back(k); }
  }
  return p;
}

std::optional<std::string> inferMode(const std::string& text) {
  auto n = norm(text);
  bool hot = search(n, R"(\blau\b|hotpot|hot pot)"), bbq = search(n, R"(\bnuong\b|bbq|grill|barbecue)");
  if (hot && !bbq) return "hotpot";
  if (bbq && !hot) return "bbq";
  if (hot && bbq) return "both";
  return std::nullopt;
}

std::vector<size_t> findProducts(const std::string& text, const std::vector<Named>& menu) {
  static const std::map<std::string, std::vector<std::string>> ALIASES = {
      {"lau-tom-yum", {"lau thai", "thai hotpot", "tom yum", "tomyum", "lau chua cay"}},
      {"lau-cay", {"lau tu xuyen", "tu xuyen", "sichuan", "lau cay"}},
      {"lau-kim-chi", {"lau kimchi", "kimchi hotpot", "kimchi jjigae"}},
      {"lau-hai-san", {"lau hai san", "seafood hotpot", "haemul"}},
      {"lau-nam", {"lau nam", "mushroom hotpot"}}, {"lau-bo", {"lau bo", "beef hotpot"}},
      {"bo-bulgogi", {"bulgogi", "bo xao bulgogi"}}, {"ba-chi-bo-my", {"ba chi bo", "ba roi bo", "beef belly", "chadol"}},
      {"ba-chi-heo", {"ba chi heo", "ba roi heo", "ba chi lon", "samgyeopsal", "pork belly"}}, {"suon-bo", {"suon bo", "galbi", "short rib", "short ribs"}},
      {"nam-bo", {"nam bo", "brisket", "beef brisket"}}, {"tom-nuong", {"tom nuong", "tom", "shrimp", "prawn"}}, {"muc-nuong", {"muc nuong", "muc", "squid"}},
      {"bach-tuoc", {"bach tuoc", "octopus"}}, {"dui-ga", {"dui ga", "ga nuong", "chicken thigh", "chicken"}}, {"trung-hap", {"trung hap", "gyeran", "steamed egg"}},
      {"kimchi", {"kim chi", "kimchi"}}, {"com-chien-kim-chi", {"com chien", "fried rice"}}, {"com-nam", {"com nam", "rice ball", "jumeokbap", "onigiri"}},
      {"bap-pho-mai", {"bap pho mai", "bap phomai", "cheese corn", "corn cheese"}}, {"khoai-tay-chien", {"khoai tay chien", "khoai chien", "french fries", "fries"}},
      {"rau-nam", {"rau nam", "rau", "veggies", "vegetables"}}, {"salad", {"salad", "xa lach"}},
      {"tra-dao", {"tra dao", "peach tea"}}, {"tra-hoa-cuc", {"tra hoa cuc", "tra cuc", "chamomile"}}, {"nuoc-cam", {"nuoc cam", "cam ep", "orange juice"}},
      {"coca", {"coca", "coke", "coca cola"}}, {"sprite", {"sprite", "seven up", "7up"}}, {"bia-tiger", {"tiger"}}, {"bia-heineken", {"heineken", "ken"}},
      {"kem-dua", {"kem dua", "kem", "ice cream"}}, {"banh-flan", {"flan", "banh flan", "caramen"}},
  };
  auto n = " " + norm(text) + " ";
  struct Span { size_t s, e, p; };
  std::vector<Span> spans;
  for (size_t pi = 0; pi < menu.size(); ++pi) {
    const auto& p = menu[pi];
    std::vector<std::string> keys = {norm(p.name), norm(p.name_en)};
    if (auto it = ALIASES.find(p.slug); it != ALIASES.end()) keys.insert(keys.end(), it->second.begin(), it->second.end());
    std::set<std::string> uniq;
    for (auto& k : keys) {
      if (k.size() < 2 || !uniq.insert(k).second) continue;
      auto needle = " " + k;
      size_t i = n.find(needle);
      while (i != std::string::npos) {
        size_t end = i + 1 + k.size();
        char after = end < n.size() ? n[end] : ' ';
        if (!std::isalnum(static_cast<unsigned char>(after)) || static_cast<unsigned char>(after) >= 0x80) spans.push_back({i + 1, end, pi});
        i = n.find(needle, i + 1);
      }
    }
  }
  std::stable_sort(spans.begin(), spans.end(), [](const Span& a, const Span& b) { return (b.e - b.s) < (a.e - a.s); });
  std::vector<Span> taken;
  for (auto& sp : spans) {
    bool overlap = false;
    for (auto& t : taken) if (sp.s < t.e && t.s < sp.e) { overlap = true; break; }
    if (!overlap) taken.push_back(sp);
  }
  std::stable_sort(taken.begin(), taken.end(), [](const Span& a, const Span& b) { return a.s < b.s; });
  std::vector<size_t> out;
  for (auto& t : taken) if (std::find(out.begin(), out.end(), t.p) == out.end()) out.push_back(t.p);
  return out;
}

std::optional<int> parsePlanPick(const std::string& text) {
  auto n = norm(text);
  std::smatch m;
  bool ok = search(n, R"(\b(?:phuong an|pa|option|plan|cach|lua chon|so)\s*(?:so\s*)?(\d|mot|hai|ba|one|two|three|1st|2nd|3rd)\b)", &m) ||
            search(n, R"(\b(?:cai|phuong an) thu (nhat|hai|ba)\b)", &m);
  if (!ok) return std::nullopt;
  static const std::map<std::string, int> map = {{"1", 1}, {"2", 2}, {"3", 3}, {"mot", 1}, {"hai", 2}, {"ba", 3}, {"one", 1}, {"two", 2}, {"three", 3}, {"1st", 1}, {"2nd", 2}, {"3rd", 3}, {"nhat", 1}};
  auto it = map.find(m[1].str());
  if (it == map.end()) return std::nullopt;
  return it->second;
}

}  // namespace hb::nlu
