// DEMO provider (port of src/lib/chat/mock.ts): rule-based dialogue with multi-turn memory, no LLM.
// Same tools and budget engine as the Claude provider, so every dish, price and total comes from the menu.
#include <algorithm>
#include <cctype>
#include <map>
#include <mutex>
#include <regex>
#include <set>
#include <unordered_map>

#include "../nlu.hpp"
#include "../pricing.hpp"
#include "../text.hpp"
#include "../util.hpp"
#include "mia.hpp"

namespace hb::mia {
namespace {

using Strs = std::vector<std::string>;

// ---------- small helpers ----------

bool T(const std::string& n, const std::string& pattern) { return nlu::test(n, pattern); }

// Regex with captures (patterns are fixed literals, compiled once).
bool M(const std::string& s, const std::string& pattern, std::smatch& m) {
  static std::mutex mu;
  static std::unordered_map<std::string, std::unique_ptr<std::regex>> cache;
  const std::regex* re;
  {
    std::lock_guard<std::mutex> lk(mu);
    auto& slot = cache[pattern];
    if (!slot) slot = std::make_unique<std::regex>(pattern, std::regex::ECMAScript);
    re = slot.get();
  }
  return std::regex_search(s, m, *re);
}

template <class X>
bool has(const std::vector<X>& v, const X& x) { return std::find(v.begin(), v.end(), x) != v.end(); }
template <class X>
void addUnique(std::vector<X>& v, const X& x) { if (!has(v, x)) v.push_back(x); }
template <class X>
void erase(std::vector<X>& v, const X& x) { v.erase(std::remove(v.begin(), v.end(), x), v.end()); }

std::string cap(std::string s) {
  if (!s.empty()) s[0] = static_cast<char>(std::toupper(static_cast<unsigned char>(s[0])));
  return s;
}

// Digits-only text to a number; empty when too long to be a sane amount.
std::optional<long long> digits(const std::string& s) {
  if (s.empty() || s.size() > 12) return std::nullopt;
  try { return std::stoll(s); } catch (...) { return std::nullopt; }
}

long long asInt(const Json::Value& v, long long def = 0) {
  if (v.isIntegral()) return v.asInt64();
  if (v.isDouble()) return static_cast<long long>(v.asDouble());
  if (v.isString()) { try { return std::stoll(v.asString()); } catch (...) { return def; } }
  return def;
}

Json::Value parseMeta(const Json::Value& meta) {
  if (meta.isString()) { auto p = parseJson(meta.asString()); return p ? *p : Json::Value(); }
  return meta;
}

// ---------- conversation state (persisted in meta.state) ----------

struct PlanMemo {
  Label label;
  std::vector<std::pair<long long, int>> items;  // product id, quantity
  long long total = 0;
};

struct State {
  std::optional<long long> budget, target;
  std::optional<int> people, planIdx;
  int kids = 0;
  Prefs prefs;
  std::optional<std::vector<PlanMemo>> plans;
  std::optional<std::string> awaiting;  // "people" | "budget"
  std::vector<long long> focus;

  const PlanMemo* selected() const {
    if (!plans) return nullptr;
    size_t i = static_cast<size_t>(planIdx.value_or(0));
    return i < plans->size() ? &(*plans)[i] : nullptr;
  }

  Json::Value json() const {
    Json::Value o(Json::objectValue);
    if (budget) o["budget"] = Json::Int64(*budget);
    if (people) o["people"] = *people;
    if (budget || people) o["kids"] = kids;
    if (target) o["target"] = Json::Int64(*target);
    Json::Value p(Json::objectValue);
    if (prefs.mode) p["mode"] = *prefs.mode;
    if (prefs.noSpicy) p["noSpicy"] = true;
    if (prefs.vegetarian) p["vegetarian"] = true;
    auto strs = [](const Strs& v) { Json::Value a(Json::arrayValue); for (auto& x : v) a.append(x); return a; };
    auto ids = [](const std::vector<long long>& v) { Json::Value a(Json::arrayValue); for (auto x : v) a.append(Json::Int64(x)); return a; };
    if (!prefs.excludeProteins.empty()) p["excludeProteins"] = strs(prefs.excludeProteins);
    if (!prefs.preferProteins.empty()) p["preferProteins"] = strs(prefs.preferProteins);
    if (!prefs.excludeIds.empty()) p["excludeIds"] = ids(prefs.excludeIds);
    if (!prefs.mustInclude.empty()) p["mustInclude"] = ids(prefs.mustInclude);
    o["prefs"] = p;
    if (planIdx) o["planIdx"] = *planIdx;
    if (plans) {
      Json::Value a(Json::arrayValue);
      for (auto& m : *plans) {
        Json::Value x;
        x["label"]["vi"] = m.label.vi;
        x["label"]["en"] = m.label.en;
        x["items"] = Json::Value(Json::arrayValue);
        for (auto& [id, q] : m.items) { Json::Value it; it["id"] = Json::Int64(id); it["q"] = q; x["items"].append(it); }
        x["total"] = Json::Int64(m.total);
        a.append(x);
      }
      o["plans"] = a;
    }
    if (awaiting) o["awaiting"] = *awaiting;
    if (!focus.empty()) o["focus"] = ids(focus);
    return o;
  }

  static State from(const Json::Value& s) {
    State st;
    if (!s.isObject()) return st;
    if (s["budget"].isNumeric()) st.budget = asInt(s["budget"]);
    if (s["target"].isNumeric()) st.target = asInt(s["target"]);
    if (s["people"].isNumeric()) st.people = static_cast<int>(asInt(s["people"]));
    if (s["planIdx"].isNumeric()) st.planIdx = static_cast<int>(asInt(s["planIdx"]));
    st.kids = static_cast<int>(asInt(s["kids"]));
    const auto& p = s["prefs"];
    if (p.isObject()) {
      if (p["mode"].isString()) st.prefs.mode = p["mode"].asString();
      st.prefs.noSpicy = p["noSpicy"].asBool();
      st.prefs.vegetarian = p["vegetarian"].asBool();
      for (auto& x : p["excludeProteins"]) if (x.isString()) st.prefs.excludeProteins.push_back(x.asString());
      for (auto& x : p["preferProteins"]) if (x.isString()) st.prefs.preferProteins.push_back(x.asString());
      for (auto& x : p["excludeIds"]) st.prefs.excludeIds.push_back(asInt(x));
      for (auto& x : p["mustInclude"]) st.prefs.mustInclude.push_back(asInt(x));
    }
    if (s["plans"].isArray()) {
      std::vector<PlanMemo> v;
      for (auto& x : s["plans"]) {
        PlanMemo m;
        m.label = {x["label"]["vi"].asString(), x["label"]["en"].asString()};
        for (auto& it : x["items"]) m.items.emplace_back(asInt(it["id"]), static_cast<int>(asInt(it["q"])));
        m.total = asInt(x["total"]);
        v.push_back(std::move(m));
      }
      st.plans = std::move(v);
    }
    if (s["awaiting"].isString()) st.awaiting = s["awaiting"].asString();
    for (auto& x : s["focus"]) st.focus.push_back(asInt(x));
    return st;
  }
};

std::optional<State> lastState(const std::vector<Turn>& history) {
  for (size_t i = history.size(); i-- > 0;) {
    const auto& h = history[i];
    if (h.role != "assistant") continue;
    auto m = parseMeta(h.meta);
    if (m.isObject() && m.isMember("state") && m["state"].isObject()) return State::from(m["state"]);
  }
  return std::nullopt;
}

const std::map<std::string, std::pair<std::string, std::string>> kStatus = {
    {"pending", {"chờ nhà hàng xác nhận", "waiting for confirmation"}}, {"confirmed", {"đã xác nhận", "confirmed"}},
    {"preparing", {"bếp đang làm", "being prepared"}}, {"serving", {"đang mang ra bàn", "on its way to your table"}},
    {"completed", {"đã phục vụ xong", "served"}}};
const Strs kKidSlugs = {"khoai-tay-chien", "bap-pho-mai", "trung-hap", "dui-ga", "kem-dua", "nuoc-cam", "lau-nam", "com-chien-kim-chi"};

struct Category { Strs kinds; std::string vi, en; };

// ---------- the dialogue ----------

class Demo {
 public:
  Demo(const Input& in, Json::Value& out) : in_(in), out_(out), ctx_{in, out} {}

  std::string run();

 private:
  const Input& in_;
  Json::Value& out_;
  Ctx ctx_;
  State st_;
  bool vi_ = true;
  size_t seed_ = 0;
  std::string n_;

  std::string L(const std::string& a, const std::string& b) const { return vi_ ? a : b; }
  const std::string& pick(const Strs& xs) const { return xs[seed_ % xs.size()]; }
  static std::string fmt(long long v) { return fmtVnd(v); }
  const std::vector<Product>& menu() { return ctx_.menu(); }
  const Product* byId(long long id) {
    for (auto& p : menu()) if (p.id == id) return &p;
    return nullptr;
  }
  std::vector<const Product*> avail() {
    std::vector<const Product*> v;
    for (auto& p : menu()) if (p.is_available) v.push_back(&p);
    return v;
  }
  std::string nm(const Product& p) const { return vi_ ? p.name : p.name_en; }
  void cards(const std::vector<const Product*>& ps) {
    Json::Value a(Json::arrayValue);
    for (auto* p : ps) a.append(p->json());
    out_["cards"] = a;
  }
  std::string finish(const std::string& msg, const Strs& quick = {}) {
    out_["state"] = st_.json();
    if (!quick.empty()) {
      Json::Value q(Json::arrayValue);
      for (auto& s : quick) q.append(s);
      out_["quick"] = q;
    }
    return msg;
  }
  void setPendingSummary(const Label& l) {
    if (!out_.isMember("pending") || out_["pending"].empty()) return;
    out_["pending"][0]["summary"]["vi"] = "Thêm phương án “" + l.vi + "” vào giỏ";
    out_["pending"][0]["summary"]["en"] = "Add “" + l.en + "” to cart";
  }
  Json::Value addToCart(const std::vector<std::pair<long long, int>>& items) {
    Json::Value a;
    a["items"] = Json::Value(Json::arrayValue);
    for (auto& [id, q] : items) { Json::Value it; it["product_id"] = Json::Int64(id); it["quantity"] = q; a["items"].append(it); }
    return runTool(ctx_, "add_items_to_cart", a);
  }
  void applyPatch(Prefs& prefs, const nlu::PrefPatch& p, Strs& notes);
  std::pair<std::string, Strs> planReply(Strs notes, const std::optional<PlanMemo>& prevSel = std::nullopt, bool picked = false);
  std::optional<Category> catOf() const;
};

void Demo::applyPatch(Prefs& prefs, const nlu::PrefPatch& p, Strs& notes) {
  static const std::map<std::string, std::pair<std::string, std::string>> label = {
      {"seafood", {"hải sản", "seafood"}}, {"beef", {"bò", "beef"}}, {"pork", {"heo", "pork"}}, {"chicken", {"gà", "chicken"}}};
  auto lbl = [&](const std::string& k, bool en) { auto it = label.find(k); return it == label.end() ? k : (en ? it->second.second : it->second.first); };
  if (p.noSpicy && *p.noSpicy != prefs.noSpicy) { prefs.noSpicy = *p.noSpicy; notes.push_back(*p.noSpicy ? L("không cay", "not spicy") : L("ăn cay được", "spicy is fine")); }
  if (p.vegetarian && *p.vegetarian != prefs.vegetarian) { prefs.vegetarian = *p.vegetarian; notes.push_back(*p.vegetarian ? L("toàn món chay", "vegetarian") : L("có thịt", "with meat")); }
  if (p.mode && p.mode != prefs.mode) {
    prefs.mode = p.mode;
    notes.push_back(*p.mode == "hotpot" ? L("chỉ lẩu", "hotpot only") : *p.mode == "bbq" ? L("chỉ nướng", "BBQ only") : L("cả lẩu và nướng", "hotpot and BBQ"));
  }
  for (auto& k : p.exclude)
    if (!has(prefs.excludeProteins, k)) { prefs.excludeProteins.push_back(k); erase(prefs.preferProteins, k); notes.push_back(L("bỏ " + lbl(k, false), "no " + lbl(k, true))); }
  for (auto& k : p.prefer)
    if (!has(prefs.preferProteins, k)) { prefs.preferProteins.push_back(k); erase(prefs.excludeProteins, k); notes.push_back(L("thêm " + lbl(k, false), "more " + lbl(k, true))); }
}

std::optional<Category> Demo::catOf() const {
  const auto& n = n_;
  if (T(n, R"(\blau\b|hotpot)")) return Category{{"hotpot"}, "lẩu", "hotpots"};
  if (T(n, R"(hai san|seafood)")) return Category{{"seafood"}, "hải sản nướng", "seafood"};
  if (T(n, R"(\bnuong\b|bbq|grill|thit)")) return Category{{"meat", "seafood"}, "món nướng", "BBQ dishes"};
  if (T(n, R"(an kem|an choi|side)")) return Category{{"side"}, "món ăn kèm", "sides"};
  if (T(n, R"(trang mieng|dessert|ngot)")) return Category{{"dessert"}, "tráng miệng", "desserts"};
  return std::nullopt;
}

std::pair<std::string, Strs> Demo::planReply(Strs notes, const std::optional<PlanMemo>& prevSel, bool picked) {
  const long long budget = *st_.budget;
  const int people = *st_.people;
  const long long target = st_.target && *st_.target < budget ? *st_.target : budget;
  std::vector<Prod> all;
  for (auto& p : menu()) all.push_back(p.prod());
  auto r = recommendMeal(all, people, target, st_.prefs);
  bool cheaperFailed = false;
  if (!r.feasible && target < budget) { cheaperFailed = true; st_.target.reset(); r = recommendMeal(all, people, budget, st_.prefs); }
  auto joined = join(notes, ", ");
  if (!r.feasible || r.plans.empty()) {
    st_.plans.reset();
    auto raise = fmt(std::max(r.minimum, budget + 100000));
    return {L("Với " + fmt(budget) + " cho " + std::to_string(people) + " người thì hơi chật" + (notes.empty() ? "" : " (" + joined + ")") + ". Mình cần tối thiểu khoảng " + fmt(r.minimum) + ". Bạn tăng ngân sách hoặc bớt yêu cầu được không?",
              fmt(budget) + " for " + std::to_string(people) + " guests is a bit tight" + (notes.empty() ? "" : " (" + joined + ")") + ". I'd need at least about " + fmt(r.minimum) + ". Could you raise the budget or relax a preference?"),
            vi_ ? Strs{"Tăng lên " + raise, "Ăn cay được", "Bớt 1 người"} : Strs{"Raise to " + raise, "Spicy is fine", "One fewer guest"}};
  }
  const int idx = std::min(st_.planIdx.value_or(0), static_cast<int>(r.plans.size()) - 1);
  st_.planIdx = idx;
  const auto& sel = r.plans[static_cast<size_t>(idx)];

  Json::Value plan;
  plan["people"] = people;
  plan["selected"] = idx;
  plan["plans"] = Json::Value(Json::arrayValue);
  for (auto& p : r.plans) {
    auto v = planView(p);
    v["budget"] = Json::Int64(budget);
    v["remaining"] = Json::Int64(budget - p.total);
    plan["plans"].append(v);
  }
  out_["plan"] = plan;
  Json::Value b;
  b["budget"] = Json::Int64(budget);
  b["total"] = Json::Int64(sel.total);
  b["remaining"] = Json::Int64(budget - sel.total);
  if (st_.target) b["target"] = Json::Int64(*st_.target);
  out_["budget"] = b;

  std::vector<PlanMemo> memos;
  for (auto& p : r.plans) {
    PlanMemo m{p.label, {}, p.total};
    for (auto& i : p.items) m.items.emplace_back(i.product.id, i.quantity);
    memos.push_back(std::move(m));
  }
  st_.plans = memos;
  auto r2 = addToCart((*st_.plans)[static_cast<size_t>(idx)].items);
  if (!r2.isMember("error")) setPendingSummary(sel.label);

  auto name = [&](long long id) { auto* p = byId(id); return p ? nm(*p) : std::string(); };
  auto by = [&](const Strs& kinds) {
    std::vector<const PlanItem*> v;
    for (auto& i : sel.items) if (has(kinds, i.product.kind)) v.push_back(&i);
    return v;
  };
  auto pots = by({"hotpot"}), mains = by({"meat", "seafood"}), vegs = by({"veg"}), drinks = by({"drink"});
  if (mains.size() > 2) mains.resize(2);
  Strs why;
  if (!pots.empty()) why.push_back(L(name(pots[0]->product.id) + " để cả bàn cùng nhúng", name(pots[0]->product.id) + " for the whole table to share"));
  if (!mains.empty()) {
    Strs ms;
    for (auto* m : mains) ms.push_back(name(m->product.id));
    why.push_back(L(join(ms, " và ") + " cho phần nướng", join(ms, " and ") + " for the grill"));
  }
  if (!vegs.empty()) why.push_back(L(name(vegs[0]->product.id) + " cho đỡ ngấy", name(vegs[0]->product.id) + " to lighten things up"));
  if (!drinks.empty()) why.push_back(L(std::to_string(drinks[0]->quantity) + " " + name(drinks[0]->product.id), std::to_string(drinks[0]->quantity) + "× " + name(drinks[0]->product.id)));

  std::string diff;
  if (prevSel && !picked) {
    auto in = [](const std::vector<std::pair<long long, int>>& v, long long id) {
      return std::any_of(v.begin(), v.end(), [&](auto& x) { return x.first == id; });
    };
    std::vector<std::pair<long long, int>> after;
    for (auto& i : sel.items) after.emplace_back(i.product.id, i.quantity);
    Strs parts;
    for (auto& [id, q] : after) if (!in(prevSel->items, id)) parts.push_back("+ " + name(id));
    for (auto& [id, q] : prevSel->items) if (!in(after, id)) parts.push_back("− " + name(id));
    if (!parts.empty()) diff = L("\nThay đổi: ", "\nChanges: ") + join(parts, " · ");
    else if (!notes.empty()) diff = L("\n(Thực đơn vẫn là lựa chọn tốt nhất sau thay đổi này.)", "\n(The menu is still the best fit after this change.)");
  }
  const auto head = !notes.empty() ? L("Đã cập nhật: " + joined + ". ", "Updated: " + joined + ". ")
                                   : pick(vi_ ? Strs{"Có ngay! ", "Mình lên thực đơn rồi nè. ", "Ok, xem thử nhé! "} : Strs{"Here you go! ", "Your meal plan is ready. ", "Okay, take a look! "});
  const auto kids = st_.kids ? L(" Có khoai tây chiên cho " + std::to_string(st_.kids) + " bé.", std::string(" Fries included for the ") + (st_.kids == 1 ? "kid" : "kids") + ".") : "";
  const auto perPerson = fmt(roundHalfUp(static_cast<double>(budget) / people / 1000.0) * 1000);
  const auto more = r.plans.size() - 1;
  std::string msg;
  if (vi_)
    msg = head + "Với ngân sách " + fmt(budget) + " cho " + std::to_string(people) + " người (~" + perPerson + "/người), mình gợi ý **" + sel.label.vi + "**: " + join(why, ", ") + "." + kids +
          (cheaperFailed ? " (Đây đã là mức rẻ nhất vẫn đủ no cho cả nhóm.)" : "") + "\n\nTổng dự kiến: **" + fmt(sel.total) + "** (còn lại " + fmt(budget - sel.total) + "), chưa gồm phí dịch vụ & VAT." + diff +
          (more ? "\nCòn " + std::to_string(more) + " phương án khác ở các tab bên dưới — bấm ảnh món để xem chi tiết." : "");
  else
    msg = head + "For " + fmt(budget) + " and " + std::to_string(people) + " guests (~" + perPerson + "/person), I suggest **" + sel.label.en + "**: " + join(why, ", ") + "." + kids +
          (cheaperFailed ? " (That's already the cheapest plan that still feeds everyone.)" : "") + "\n\nEstimated total: **" + fmt(sel.total) + "** (remaining " + fmt(budget - sel.total) + "), excluding service charge & VAT." + diff +
          (more ? "\n" + std::to_string(more) + " more option" + (more > 1 ? "s" : "") + " in the tabs below — tap a dish photo for details." : "");
  const auto& p = st_.prefs;
  const bool noSea = has(p.excludeProteins, std::string("seafood"));
  Strs quick = vi_ ? Strs{"Rẻ hơn chút", noSea ? "Thêm hải sản" : "Bỏ hải sản", p.noSpicy ? "Ăn cay được" : "Không cay", "Thêm vào giỏ"}
                   : Strs{"A bit cheaper", noSea ? "Add seafood" : "No seafood", p.noSpicy ? "Spicy is fine" : "Not spicy", "Add to cart"};
  if (r.plans.size() > 1) quick.push_back((vi_ ? "Phương án " : "Option ") + std::to_string(idx == 0 ? 2 : 1));
  quick.push_back(vi_ ? "Gợi ý đồ uống" : "Suggest drinks");
  return {msg, quick};
}

std::string Demo::run() {
  const auto& text = in_.message;
  if (auto prev = lastState(in_.history)) st_ = *prev;
  const auto lang = nlu::detectLang(text, in_.lang);
  vi_ = lang == "vi";
  seed_ = in_.history.size() + utf8Length(text);
  n_ = norm(text);
  const auto& n = n_;
  const auto& g = in_.guest;

  std::vector<nlu::Named> named;
  for (auto& p : menu()) named.push_back({p.id, p.slug, p.name, p.name_en});
  std::vector<const Product*> hits;
  for (auto i : nlu::findProducts(text, named)) hits.push_back(&menu()[i]);
  const auto awaiting = st_.awaiting;
  st_.awaiting.reset();
  const Strs qStart = vi_ ? Strs{"Tư vấn theo ngân sách", "Món bán chạy nhất", "Combo cho nhóm 4–6 người"} : Strs{"Plan a meal by budget", "Best sellers", "Combo for 4–6 people"};
  const Strs qPeople = vi_ ? Strs{"2 người", "4 người", "6 người"} : Strs{"2 people", "4 people", "6 people"};

  // 1) A typed "ok" never executes anything: actions run only from the Confirm button.
  if (T(n, R"(^(ok|oke|okay|yes|yep|dong y|xac nhan|confirm|duoc|uh|u|vang|da|co)( nhe| a| luon)?\.?!?$)"))
    return finish(L("Bạn bấm nút **Xác nhận** trên thẻ phía trên giúp mình nhé — Mia chỉ thực hiện khi bạn bấm xác nhận.", "Please tap **Confirm** on the card above — I only act once you confirm."));

  // 2) Table services (need the table session from the QR code).
  static const std::vector<std::pair<std::string, std::string>> services = {
      {"grill_replacement", R"(thay vi|doi vi|vi nuong|vi (bi )?chay|vi (bi )?dinh|grill plate|change (the )?grill|replace (the )?grill|new grill|thay ve)"},
      {"charcoal", R"(\bthan\b|charcoal|chinh bep|bep (yeu|nho|tat)|lua (nho|yeu)|tang lua|more heat)"},
      {"utensils", R"(\b(them|xin|cho|lay|can|thieu)\s+(them\s+)?(\d+\s+|mot\s+|vai\s+)?(doi dua|dua|muong|chen|bat|dia|kep|keo|ly|coc|khan)\b|dung cu an|utensils?|chopsticks?|spoons?|forks?|tongs|scissors|napkins?)"},
      {"water", R"(\b(them|xin|cho|lay|rot|can|thieu)\s+(them\s+)?(nuoc|da|nuoc loc|nuoc da|nuoc suoi)\b(?!\s*(ngot|ep|cam|lau|dua|chanh|uong gi|dao))|\bwater\b|\bnuoc loc\b|\bnuoc suoi\b)"},
      {"bill", R"(thanh toan|tinh tien|\bbill\b|check please|tra tien|lay hoa don|xin hoa don|\bpay\b)"},
      {"staff", R"((goi|can|xin|nho)\s+(nhan vien|ho tro|phuc vu|giup do|nguoi)|\bnhan vien\b|\bstaff\b|\bwaiter\b|need help|help me|\b(em|anh|chi) oi\b)"},
  };
  for (auto& [key, re] : services) {
    if (!T(n, re)) continue;
    Json::Value a;
    a["request_type"] = key;
    auto r = runTool(ctx_, "create_service_request", a);
    if (r["error"].asString() == "no_table_session")
      return finish(L("Mình chưa biết bạn ngồi bàn nào. Bạn quét mã QR trên bàn (hoặc chọn bàn trong giỏ hàng) rồi nhắn lại để mình gửi yêu cầu nhé.",
                      "I don't know your table yet. Scan the QR code on your table (or pick your table in the cart) and ask again so I can send the request."));
    const auto l = requestLabel(key);
    const auto tn = g.tableNumber.value_or("");
    return finish(pick({L("Mình gửi yêu cầu **" + l.vi + "** cho bàn " + tn + " nhé? Bạn bấm **Xác nhận** để nhân viên nhận ngay.", "Shall I send a **" + l.en + "** request for table " + tn + "? Tap **Confirm** and staff will get it right away."),
                        L("Có ngay! Bạn xác nhận giúp mình yêu cầu **" + l.vi + "** cho bàn " + tn + " ở thẻ bên dưới nhé.", "On it! Please confirm the **" + l.en + "** request for table " + tn + " below.")}));
  }

  // 3) Own orders only (session + table).
  if (T(n, R"((don|mon) (cua )?(toi|minh|ban minh|tui)|tinh trang don|trang thai don|order status|my order|where is my (food|order)|mon (ra|len|toi) chua|bao gio (co|ra) mon|cho (lau|mai)|da (goi|dat) (gi|nhung gi))")) {
    auto r = runTool(ctx_, "get_current_order", Json::Value(Json::objectValue));
    if (r.isMember("error")) return finish(L("Bạn quét mã QR tại bàn để mình xem đơn của bàn nhé.", "Please scan your table's QR code so I can look up your order."));
    if (r["orders"].empty()) return finish(L("Bàn bạn chưa có đơn nào. Bạn muốn mình gợi ý vài món không?", "There are no orders for your table yet. Want a few suggestions?"), qStart);
    Strs lines;
    for (auto& o : r["orders"]) {
      auto s = o["status"].asString();
      auto it = kStatus.find(s);
      auto label = it == kStatus.end() ? s : (vi_ ? it->second.first : it->second.second);
      lines.push_back("• " + o["id"].asString() + ": " + label + " — " + fmt(asInt(o["total"])));
    }
    auto t = r["table"].asString();
    return finish(L("Đơn của bàn " + t + ":\n" + join(lines, "\n") + "\n\nBạn xem chi tiết ở tab **Bàn của tôi** nhé.", "Orders for table " + t + ":\n" + join(lines, "\n") + "\n\nSee details under **My table**."));
  }

  // 4) Small talk.
  if (T(n, R"(^(cam on|thank|thanks|tks|thx|ok cam on))"))
    return finish(pick({L("Không có chi! Cần gì bạn cứ gọi Mia nhé 😊", "You're welcome! Just call me if you need anything 😊"), L("Rất vui được giúp bạn. Chúc cả bàn ăn ngon!", "Happy to help. Enjoy your meal!")}));
  if (T(n, R"(ban la ai|mia la ai|who are you|ban lam duoc gi|giup (duoc )?(gi|nhung gi)|what can you do|how can you help)"))
    return finish(L("Mình là **Mia**, trợ lý của Lửa Hồng. Mình có thể:\n• Lên thực đơn vừa đúng ngân sách cho cả nhóm\n• Giải thích, so sánh món\n• Gợi ý món không cay, món chay, món cho bé\n• Gửi yêu cầu thay vỉ, thêm nước, gọi nhân viên (bạn xác nhận trước)",
                    "I'm **Mia**, Lửa Hồng's assistant. I can:\n• Plan a meal that fits your group's budget\n• Explain and compare dishes\n• Suggest non-spicy, vegetarian or kid-friendly dishes\n• Send grill, water or staff requests (after you confirm)"),
                  qStart);
  if (T(n, R"(^(hi|hello|chao|xin chao|hey|alo|helo|chao mia|hi mia)\b)") || n.size() < 3)
    return finish(pick({L("Chào bạn! Mình là Mia 👋 Hôm nay nhóm mình đi mấy người, muốn ăn lẩu, nướng hay cả hai?", "Hi! I'm Mia 👋 How many are you today — hotpot, BBQ or both?"),
                        L("Xin chào! Mia đây. Bạn cho mình biết số người và ngân sách, mình lên thực đơn ngay nhé.", "Hello! Mia here. Tell me your group size and budget and I'll plan the meal.")}),
                  qStart);

  // 5) Out of scope → polite redirect.
  if (T(n, R"(thoi tiet|weather|bong da|football|soccer|chinh tri|politic|lap trinh|programming|\bcode\b|bai tap|homework|giai toan|chung khoan|stock market|bitcoin|crypto|tin tuc|\bnews\b|tong thong|president|viet (bai|van)|write (an )?essay|xo so|lottery)"))
    return finish(L("Câu này nằm ngoài chuyên môn của Mia rồi 😅 Mình chỉ rành món ăn ở Lửa Hồng thôi — bạn muốn mình gợi ý món theo ngân sách không?", "That's outside my expertise 😅 I only know Lửa Hồng's food — want me to plan a meal for your budget?"), qStart);

  // 6) Restaurant info.
  if (T(n, R"(gio mo cua|may gio (mo|dong)|mo cua|dong cua|opening|open hours|closing time|dia chi|o dau|address|where are you|wifi|wi-fi|gui xe|parking|ban do|\bmap\b|duong di)"))
    return finish(L("Lửa Hồng mở cửa **" + in_.hours + "** hằng ngày, địa chỉ **" + in_.address + "** (thông tin demo). Bạn xem bản đồ ở trang Liên hệ; Wi-Fi thì hỏi nhân viên tại bàn nhé.",
                    "We're open **" + in_.hours + "** daily at **" + in_.address + "** (demo info). The map is on the Contact page; ask staff at your table for Wi-Fi."));

  // 7) Promotions, applied to the selected plan when there is one.
  if (T(n, R"(khuyen mai|uu dai|promo|voucher|ma giam|giam gia|discount|coupon|deal)")) {
    auto promos = runTool(ctx_, "get_promotions", Json::Value(Json::objectValue))["promotions"];
    if (promos.empty()) return finish(L("Hiện chưa có khuyến mãi nào đang chạy.", "There are no active promotions right now."));
    Strs rows;
    for (auto& p : promos) {
      auto en = p["name_en"].isString() ? p["name_en"].asString() : "";
      auto nmP = vi_ ? p["name"].asString() : (en.empty() ? p["name"].asString() : en);
      auto code = p["code"].isString() ? p["code"].asString() : "";
      auto desc = p["description"].isString() ? p["description"].asString() : "";
      std::string row = "• ";
      if (!code.empty()) {
        auto pos = nmP.find(code);
        row += pos == std::string::npos ? nmP : nmP.substr(0, pos) + "**" + code + "**" + nmP.substr(pos + code.size());
        if (pos == std::string::npos) row += " — " + L("mã", "code") + " **" + code + "**";
      } else {
        row += nmP;
        if (desc.empty()) row += L(" (tự động áp dụng)", " (applied automatically)");
      }
      if (!desc.empty()) row += ": " + desc;
      rows.push_back(row);
    }
    auto msg = L("Ưu đãi đang có:\n", "Current offers:\n") + join(rows, "\n");
    if (const auto* sel = st_.selected(); sel && in_.hooks.quote) {
      std::vector<QuoteLine> lines;
      for (auto& [id, q] : sel->items) lines.push_back({id, q});
      std::vector<std::optional<std::string>> codes = {std::nullopt};
      for (auto& p : promos) if (p["code"].isString() && !p["code"].asString().empty()) codes.push_back(p["code"].asString());
      std::optional<std::string> bestCode;
      long long bestTotal = 0, bestDiscount = 0;
      bool found = false;
      for (auto& code : codes) {
        auto qt = in_.hooks.quote(lines, code);
        if (!qt.error.empty() || qt.voucherError) continue;
        if (!found || qt.total < bestTotal) { found = true; bestCode = code; bestTotal = qt.total; bestDiscount = qt.discount; }
      }
      if (found && bestDiscount > 0)
        msg += L("\n\nVới phương án đang chọn, " + (bestCode ? "nhập mã **" + *bestCode + "**" : std::string("ưu đãi tự động")) + " giúp giảm **" + fmt(bestDiscount) + "** — tổng thanh toán ước tính **" + fmt(bestTotal) + "** (đã gồm phí dịch vụ & VAT).",
                 "\n\nFor your selected plan, " + (bestCode ? "code **" + *bestCode + "**" : std::string("the automatic offer")) + " saves **" + fmt(bestDiscount) + "** — estimated total **" + fmt(bestTotal) + "** (incl. service & VAT).");
    }
    return finish(msg);
  }

  const bool planCtx = st_.budget && st_.people;

  // 8) Dish questions: compare, explain, price/ingredients.
  const bool modVerb = T(n, R"(\b(doi|thay)( sang| thanh| bang)?\b|\bthem\b|\bbo\b|khong lay|\bswap\b|\bswitch\b|\breplace\b|\bremove\b|\bwithout\b|\binstead\b|\badd\b)");
  if (hits.size() >= 2 && T(n, R"(so sanh|compare|\bvs\b|versus|\bhay\b|\bor\b|khac (gi|nhau)|nen chon|which (one|is)|better)")) {
    const auto& a = *hits[0];
    const auto& b = *hits[1];
    st_.focus = {a.id, b.id};
    cards({&a, &b});
    auto spicy = [&](const Product& p) { return p.spicy_level ? L("cay " + std::to_string(p.spicy_level) + "/3", "spicy " + std::to_string(p.spicy_level) + "/3") : L("không cay", "not spicy"); };
    const Product* cheaper = a.price == b.price ? nullptr : (a.price < b.price ? &a : &b);
    const Product* pop = a.is_best_seller && !b.is_best_seller ? &a : (b.is_best_seller && !a.is_best_seller ? &b : nullptr);
    auto msg = L("**" + a.name + "** — " + fmt(a.price) + ", " + spicy(a) + ". " + a.description + "\n**" + b.name + "** — " + fmt(b.price) + ", " + spicy(b) + ". " + b.description,
                 "**" + a.name_en + "** — " + fmt(a.price) + ", " + spicy(a) + ". " + a.description + "\n**" + b.name_en + "** — " + fmt(b.price) + ", " + spicy(b) + ". " + b.description);
    if (cheaper) msg += L("\n\n" + cheaper->name + " rẻ hơn " + fmt(std::llabs(a.price - b.price)) + ".", "\n\n" + cheaper->name_en + " is " + fmt(std::llabs(a.price - b.price)) + " cheaper.");
    if (pop) msg += L(" " + pop->name + " được gọi nhiều hơn.", " " + pop->name_en + " is the more popular pick.");
    msg += L(" Nhóm đông thì gọi cả hai để đổi vị nhé!", " For a bigger group, order both for variety!");
    return finish(msg);
  }
  if (!hits.empty() && !(planCtx && modVerb) && T(n, R"(la gi|la mon gi|what is|what's|whats|gioi thieu|co ngon|ngon khong|ngon ko|mo ta|describe|tell me about|an the nao|an voi gi|how (do|to) (i )?eat)")) {
    const auto& p = *hits[0];
    st_.focus = {p.id};
    cards({&p});
    const Product* pair = nullptr;
    for (auto* x : avail())
      if (((p.kind == "meat" || p.kind == "seafood") && x->slug == "rau-nam") || (p.kind == "hotpot" && x->kind == "meat")) { pair = x; break; }
    const auto sp = p.spicy_level ? " " + L("Độ cay ", "Spice ") + std::to_string(p.spicy_level) + "/3." : L(" Không cay.", " Not spicy.");
    return finish(L("**" + p.name + "** (" + fmt(p.price) + ") — " + p.description + " Thành phần: " + p.ingredients + "." + sp + (p.is_available ? "" : " Hiện tạm hết món.") + (pair ? " Ăn kèm **" + pair->name + "** là hợp nhất." : ""),
                    "**" + p.name_en + "** (" + fmt(p.price) + ") — " + p.description + " Ingredients: " + p.ingredients + "." + sp + (p.is_available ? "" : " Currently sold out.") + (pair ? " Best with **" + pair->name_en + "**." : "")));
  }
  if (!hits.empty() && !(planCtx && modVerb) && T(n, R"(thanh phan|nguyen lieu|ingredient|\bgia\b|bao nhieu|price|how much|co gi|what.?s in|cay khong|co cay|spicy\?|is it spicy|con (mon )?khong|het chua|available)")) {
    const auto& p = *hits[0];
    st_.focus = {p.id};
    cards({&p});
    Json::Value a;
    a["product_id"] = Json::Int64(p.id);
    auto d = runTool(ctx_, "get_product_details", a);
    const auto sp = p.spicy_level ? " " + L("Độ cay ", "Spice ") + std::to_string(p.spicy_level) + "/3." : L(" Không cay.", " Not spicy.");
    return finish(L(d["name"].asString() + ": " + fmt(asInt(d["price_vnd"])) + ". Thành phần: " + d["ingredients"].asString() + "." + sp + (d["available"].asBool() ? "" : " (Hiện hết món)"),
                    d["name_en"].asString() + ": " + fmt(asInt(d["price_vnd"])) + ". Ingredients: " + d["ingredients"].asString() + "." + sp + (d["available"].asBool() ? "" : " (Currently sold out)")));
  }

  // 9) Changes to the current plan.
  const auto dPeople = nlu::parsePeopleDelta(text);
  const auto pPeople = dPeople ? std::nullopt : nlu::parsePeople(text);
  const auto dBudget = nlu::parseBudgetDelta(text);
  const auto aBudget = dBudget ? std::nullopt : nlu::parseBudget(text);
  const auto patch = nlu::parsePrefPatch(text);
  const auto planPick = nlu::parsePlanPick(text);
  const bool wantCart = T(n, R"(them vao gio|cho vao gio|bo vao gio|dat luon|chot (luon|don|phuong an|cai nay)?|add (it |this |them |all )?to (my )?cart|order (it|this|that)|lay phuong an nay|lay luon)");
  const bool cheaper = T(n, R"(re hon|re hon chut|re thoi|tiet kiem|cheaper|less expensive|budget friendly|giam chi phi|bot tien)");
  const bool pricier = T(n, R"(sang hon|xin hon|day dan hon|nhieu mon hon|an no hon|fancier|more premium|bigger meal|no hon)");
  const bool drinks = T(n, R"(do uong|nuoc uong|uong gi|thuc uong|\bdrinks?\b|beverages?|\bbia\b|\bbeer\b)") && !aBudget && !pPeople;
  const bool kidsAsk = T(n, R"(tre em|tre con|cho be|\bbe\b.*an|\bkids?\b|children|em be)") && !(pPeople && pPeople->kids);

  if (drinks) {
    std::vector<const Product*> list;
    for (auto* p : avail()) if (p->kind == "drink") list.push_back(p);
    std::stable_sort(list.begin(), list.end(), [](auto* a, auto* b) { return a->popularity > b->popularity; });
    bool spicyPlan = false;
    if (const auto* sel = st_.selected())
      for (auto& [id, q] : sel->items) if (auto* p = byId(id); p && p->spicy_level > 0) spicyPlan = true;
    std::vector<const Product*> top;
    for (auto* p : list) if (!spicyPlan || has(Strs{"tra-dao", "bia-tiger", "nuoc-cam", "coca"}, p->slug)) top.push_back(p);
    if (top.size() > 4) top.resize(4);
    cards(top);
    return finish(spicyPlan ? L("Thực đơn có món cay nên mình gợi ý đồ uống mát, dịu vị:", "Your plan has spicy dishes, so here are cooling drinks:") : L("Đồ uống hợp với lẩu nướng nè:", "Drinks that go well with hotpot & BBQ:"));
  }

  if (planCtx && wantCart) {
    if (const auto* sel = st_.selected()) {
      const auto label = sel->label;
      auto r = addToCart(sel->items);
      if (!r.isMember("error")) setPendingSummary(label);
      return finish(r.isMember("error") ? L("Có món vừa hết nên mình chưa thêm được — mình lên lại phương án mới nhé?", "A dish just sold out — shall I rebuild the plan?")
                                        : L("Mình đã chuẩn bị **" + label.vi + "** (" + fmt(asInt(r["subtotal_vnd"])) + "). Bạn bấm **Xác nhận** để thêm vào giỏ nhé.", "**" + label.en + "** (" + fmt(asInt(r["subtotal_vnd"])) + ") is ready. Tap **Confirm** to add it to your cart."));
    }
  }
  if (!planCtx && wantCart && !hits.empty()) {
    std::smatch m;
    long long qty = 1;
    if (M(n, R"((\d+)\s*(?:phan|dia|suat|nuoi|x)?\s*$)", m)) qty = digits(m[1].str()).value_or(1);
    else if (M(n, R"(\b(\d+)\s+(?:phan|dia|suat)?)", m)) qty = digits(m[1].str()).value_or(1);
    qty = std::min<long long>(20, std::max<long long>(1, qty));
    std::vector<std::pair<long long, int>> items;
    for (auto* p : hits) if (p->is_available) items.emplace_back(p->id, static_cast<int>(qty));
    if (!items.empty()) {
      addToCart(items);
      return finish(L("Bạn bấm **Xác nhận** để mình thêm vào giỏ nhé.", "Tap **Confirm** and I'll add it to your cart."));
    }
  }

  const bool prefChanged = patch.noSpicy || patch.vegetarian || patch.mode || !patch.exclude.empty() || !patch.prefer.empty();
  const bool swap = planCtx && modVerb && !hits.empty();
  std::optional<PlanMemo> prevSel;
  if (const auto* s = st_.selected()) prevSel = *s;
  const bool digitsOnly = T(n, R"(^\d+$)");
  if (planCtx && !(aBudget && pPeople) &&
      ((dBudget && *dBudget) || aBudget || pPeople || (dPeople && *dPeople) || cheaper || pricier || prefChanged || (planPick && *planPick) || swap || (awaiting && digitsOnly))) {
    Strs notes;
    if (dBudget && *dBudget) {
      st_.budget = std::max<long long>(50000, *st_.budget + *dBudget);
      st_.target.reset();
      notes.push_back(L("ngân sách " + std::string(*dBudget > 0 ? "tăng" : "giảm") + " còn " + fmt(*st_.budget), "budget now " + fmt(*st_.budget)));
    } else if (aBudget) {
      st_.budget = *aBudget;
      st_.target.reset();
      notes.push_back(L("ngân sách " + fmt(*aBudget), "budget " + fmt(*aBudget)));
    }
    if (pPeople) {
      st_.people = pPeople->people;
      st_.kids = pPeople->kids;
      notes.push_back(L(std::to_string(*st_.people) + " người", std::to_string(*st_.people) + " guests"));
    } else if (dPeople && *dPeople) {
      st_.people = std::max(1, *st_.people + *dPeople);
      notes.push_back(L(std::to_string(*st_.people) + " người", std::to_string(*st_.people) + " guests"));
    }
    if (cheaper) {
      const auto* s = st_.selected();
      const long long cur = s ? s->total : *st_.budget;
      st_.target = roundHalfUp((static_cast<double>(cur) - std::max(cur * 0.12, 50000.0)) / 1000.0) * 1000;
      notes.push_back(L("nhắm khoảng " + fmt(*st_.target) + " cho rẻ hơn", "aiming for about " + fmt(*st_.target)));
    }
    if (pricier) { st_.target.reset(); notes.push_back(L("dùng trọn ngân sách cho đầy đặn hơn", "using the full budget for a bigger spread")); }
    applyPatch(st_.prefs, patch, notes);
    if (swap) {
      const bool removing = T(n, R"(\bbo\b|khong lay|\bremove\b|\bwithout\b|bot)") && !T(n, R"(\b(doi|thay)\b)");
      for (auto* h : hits) {
        auto& pr = st_.prefs;
        if (removing) {
          addUnique(pr.excludeIds, h->id);
          erase(pr.mustInclude, h->id);
          notes.push_back(L("bỏ " + h->name, "no " + h->name_en));
          continue;
        }
        erase(pr.excludeIds, h->id);
        if (h->kind == "hotpot")
          pr.mustInclude.erase(std::remove_if(pr.mustInclude.begin(), pr.mustInclude.end(), [&](long long x) { auto* p = byId(x); return p && p->kind == "hotpot"; }), pr.mustInclude.end());
        addUnique(pr.mustInclude, h->id);
        if (h->kind == "hotpot" && pr.mode == std::optional<std::string>("bbq")) pr.mode = "both";
        if (h->spicy_level > 0 && pr.noSpicy) {
          pr.noSpicy = false;
          notes.push_back(L(h->name + " hơi cay (" + std::to_string(h->spicy_level) + "/3) nên mình tạm bỏ lựa chọn \"không cay\"", h->name_en + " is a bit spicy (" + std::to_string(h->spicy_level) + "/3), so I dropped \"not spicy\""));
        }
        erase(pr.excludeProteins, h->protein);
        notes.push_back(L("thêm " + h->name, "with " + h->name_en));
      }
    }
    if (planPick && *planPick && st_.plans && *planPick <= static_cast<int>(st_.plans->size())) {
      st_.planIdx = *planPick - 1;
      notes.push_back(L("chọn phương án " + std::to_string(*planPick), "option " + std::to_string(*planPick) + " selected"));
    } else if (!(planPick && *planPick)) {
      st_.planIdx = 0;
    }
    auto [msg, quick] = planReply(notes, prevSel, planPick && *planPick);
    return finish(msg, quick);
  }

  // 10) A new meal plan (asks for whatever is still missing).
  std::optional<int> people = pPeople ? std::optional<int>(pPeople->people) : std::nullopt;
  std::optional<long long> budget = aBudget;
  if (awaiting == std::optional<std::string>("people") && !people && digitsOnly)
    if (auto v = digits(n); v && *v >= 1 && *v <= 50) people = static_cast<int>(*v);
  if (awaiting == std::optional<std::string>("budget") && !budget && T(n, R"(^\d+(?:[.,]\d+)?$)")) {
    if (auto v = digits(replaceAll(replaceAll(n, ".", ""), ",", ""))) budget = *v < 10000 ? *v * 1000 : *v;
  }
  const bool wantsPlan = budget || people || T(n, R"(ngan sach|budget|tu van|goi y (mon|thuc don|giup)|recommend|suggest|nen an gi|an gi|what should|len thuc don|plan (a|my|our) meal|meal plan)");
  const bool comboAsk = T(n, R"(combo|set an|set menu)");
  if (wantsPlan && !comboAsk) {
    const bool fresh = budget && people;
    if (fresh || !st_.budget || !st_.people) {
      if (fresh) { st_.prefs = Prefs{}; st_.target.reset(); st_.planIdx = 0; st_.plans.reset(); }
      if (people) { st_.people = people; st_.kids = pPeople ? pPeople->kids : 0; }
      if (budget) st_.budget = budget;
      if (auto mode = nlu::inferMode(text)) st_.prefs.mode = mode;
      Strs ignored;
      applyPatch(st_.prefs, patch, ignored);
      for (auto* h : hits) if (h->is_available) addUnique(st_.prefs.mustInclude, h->id);
    }
    if (!st_.budget || !st_.people) {
      if (st_.budget && !st_.people) {
        st_.awaiting = "people";
        return finish(pick({L("Bạn đi mấy người để mình chia khẩu phần cho vừa nhé?", "How many people are in your group?"), L("Nhóm mình mấy người vậy bạn? Mình cần biết để chia khẩu phần cho đủ.", "How many guests? I'll size the portions to match.")}), qPeople);
      }
      if (st_.people && !st_.budget) {
        st_.awaiting = "budget";
        Strs per;
        for (long long x : {150000LL, 200000LL, 300000LL}) per.push_back((vi_ ? "Ngân sách " : "Budget ") + fmt(roundHalfUp(static_cast<double>(x) * *st_.people / 50000.0) * 50000));
        return finish(L("Nhóm " + std::to_string(*st_.people) + " người, ngân sách khoảng bao nhiêu (VNĐ) ạ?", "Group of " + std::to_string(*st_.people) + " — what's your budget (VND)?"), per);
      }
      return finish(L("Cho mình biết **số người** và **ngân sách** (ví dụ: “3 người, 600k”), kèm món bạn thích hoặc kiêng (không cay, chay, không ăn hải sản…) nhé!",
                      "Tell me your **group size** and **budget** (e.g. “3 people, 600k”), plus any likes or restrictions (not spicy, vegetarian, no seafood…)."),
                    vi_ ? Strs{"2 người, 400k", "4 người, 800k", "6 người, 1tr2"} : Strs{"2 people, 400k", "4 people, 800k", "6 people, 1.2M"});
    }
    if (st_.kids)
      for (auto* p : avail())
        if (p->slug == "khoai-tay-chien") { addUnique(st_.prefs.mustInclude, p->id); break; }
    auto [msg, quick] = planReply({});
    return finish(msg, quick);
  }

  // 11) Browsing suggestions.
  if (comboAsk) {
    std::vector<const Product*> combos, list;
    for (auto* p : avail()) if (p->kind == "combo") combos.push_back(p);
    std::optional<int> ppl = pPeople ? std::optional<int>(pPeople->people) : std::nullopt;
    std::smatch m;
    if (!ppl && M(n, R"((\d)\s*(?:-|–|den|toi)\s*(\d))", m)) ppl = std::stoi(m[1].str());
    if (ppl) { for (auto* p : combos) if (p->serves.value_or(0) >= *ppl && p->serves.value_or(0) <= *ppl + 2) list.push_back(p); }
    else list = combos;
    if (patch.vegetarian && *patch.vegetarian) { list.clear(); for (auto* p : combos) if (p->is_vegetarian) list.push_back(p); }
    cards(list.empty() ? combos : list);
    return finish(ppl ? L("Các combo phù hợp cho " + std::to_string(*ppl) + " người — bấm vào ảnh để xem trong combo có gì:", "Combos that fit " + std::to_string(*ppl) + " guests — tap a photo to see what's inside:")
                      : L("Các combo hiện có — bấm vào ảnh để xem chi tiết:", "Our current combos — tap a photo for details:"),
                  vi_ ? Strs{"Tư vấn theo ngân sách", "So sánh combo", "Món bán chạy nhất"} : Strs{"Plan by budget", "Compare combos", "Best sellers"});
  }
  auto byPop = [](std::vector<const Product*>& v) { std::stable_sort(v.begin(), v.end(), [](auto* a, auto* b) { return a->popularity > b->popularity; }); };
  if (kidsAsk) {
    std::vector<const Product*> list;
    for (auto& s : kKidSlugs)
      for (auto* p : avail())
        if (p->slug == s) { list.push_back(p); break; }
    if (list.size() > 6) list.resize(6);
    cards(list);
    return finish(L("Món hợp với bé — đều không cay, dễ ăn:", "Kid-friendly picks — all mild and easy to eat:"), vi_ ? Strs{"2 người lớn 1 trẻ em, 600k", "Món không cay"} : Strs{"2 adults 1 kid, 600k", "Non-spicy dishes"});
  }
  if (T(n, R"(ban chay|best.?sell|\bbest\b|\btop\b|popular|noi bat|signature|dac san|ngon nhat|nen thu|must.?try|hot nhat|goi nhieu)")) {
    const auto cat = catOf();
    std::vector<const Product*> list;
    for (auto* p : avail()) if (p->kind != "combo" && (cat ? has(cat->kinds, p->kind) : p->is_best_seller)) list.push_back(p);
    byPop(list);
    if (list.size() > 4) list.resize(4);
    cards(list);
    const auto topVi = list.empty() ? std::string() : list[0]->name, topEn = list.empty() ? std::string() : list[0]->name_en;
    return finish(cat ? L(cap(cat->vi) + " được gọi nhiều nhất ở đây — đứng đầu là **" + topVi + "**:", "Our most-ordered " + cat->en + " — **" + topEn + "** leads the pack:")
                      : pick({L("Đây là các món bán chạy nhất hiện nay:", "Here are our current best sellers:"), L("Top món khách gọi nhiều nhất tuần này nè:", "The most-ordered dishes right now:")}),
                  vi_ ? Strs{"Lẩu nào bán chạy?", "Món nướng bán chạy", "Tư vấn theo ngân sách"} : Strs{"Best hotpot?", "Best BBQ dishes", "Plan by budget"});
  }
  if (patch.vegetarian && *patch.vegetarian) {
    std::vector<const Product*> list;
    for (auto* p : avail()) if (p->is_vegetarian && p->kind != "drink") list.push_back(p);
    byPop(list);
    if (list.size() > 6) list.resize(6);
    cards(list);
    return finish(L("Món chay ở Lửa Hồng — có cả lẩu nấm và combo chay:", "Vegetarian dishes — including the mushroom hotpot and a veggie combo:"), vi_ ? Strs{"2 người ăn chay, 400k", "Combo chay"} : Strs{"2 vegetarians, 400k", "Vegetarian combo"});
  }
  if (patch.noSpicy && *patch.noSpicy) {
    const auto cat = catOf();
    std::vector<const Product*> list;
    for (auto* p : avail())
      if (p->spicy_level == 0 && p->kind != "combo" && (cat ? has(cat->kinds, p->kind) : has(Strs{"meat", "hotpot", "seafood"}, p->kind))) list.push_back(p);
    if (!patch.prefer.empty()) std::stable_partition(list.begin(), list.end(), [&](auto* p) { return has(patch.prefer, p->protein); });
    if (list.size() > 6) list.resize(6);
    cards(list);
    const bool beef = has(patch.prefer, std::string("beef")) || T(n, R"(\bbo\b|beef)");
    return finish(beef ? L("Vậy mình gợi ý các món bò không cay dưới đây nhé:", "Here are non-spicy beef options:") : L("Các món không cay mình gợi ý:", "Non-spicy dishes I recommend:"),
                  vi_ ? Strs{"3 người, 600k, không cay", "Món bán chạy nhất"} : Strs{"3 people, 600k, not spicy", "Best sellers"});
  }
  if (const auto cat = catOf(); cat && T(n, R"(co (nhung )?(mon )?gi|menu|thuc don|loai nao|nhung mon|what (do you have|kinds?)|options|list)")) {
    std::vector<const Product*> list;
    for (auto* p : avail()) if (has(cat->kinds, p->kind)) list.push_back(p);
    byPop(list);
    if (list.size() > 6) list.resize(6);
    cards(list);
    return finish(L("Các " + cat->vi + " đang có — bấm vào ảnh để xem chi tiết:", "Our " + cat->en + " — tap a photo for details:"));
  }
  if (!hits.empty()) {
    const auto& p = *hits[0];
    std::vector<const Product*> four(hits.begin(), hits.begin() + static_cast<long>(std::min<size_t>(4, hits.size())));
    cards(four);
    return finish(L("Bạn đang hỏi về **" + p.name + "** (" + fmt(p.price) + ") phải không? Bấm vào ảnh để xem chi tiết, hoặc nhắn “" + p.name + " là gì” để mình giới thiệu nhé.",
                    "Asking about **" + p.name_en + "** (" + fmt(p.price) + ")? Tap the photo for details, or ask “what is " + p.name_en + "”."));
  }

  // 12) Fallback.
  return finish(pick({L("Mình chưa hiểu rõ ý bạn 😅 Bạn thử: “3 người, ngân sách 600k”, “món bán chạy”, “combo cho 2 người” hoặc “thay vỉ nướng” nhé.", "I didn't quite get that 😅 Try: “3 people, 600k budget”, “best sellers”, “combo for 2” or “replace grill plate”."),
                      L("Mia chưa bắt được ý này. Bạn có thể hỏi về món ăn, ngân sách, khuyến mãi hoặc nhờ mình gọi nhân viên nhé.", "I didn't catch that. Ask me about dishes, budgets, promotions, or I can call staff for you.")}),
                qStart);
}

}  // namespace

Reply demoReply(const Input& in) {
  Reply r;
  r.text = Demo(in, r.meta).run();
  return r;
}

std::string providerName() { return env("ANTHROPIC_API_KEY").empty() ? "demo" : "anthropic"; }

Reply reply(const Input& in) {
  try {
    if (providerName() == "anthropic") {
      Reply r;
      Ctx c{in, r.meta};
      r.text = anthropicReply(c, httpTransport());
      return r;
    }
    return demoReply(in);
  } catch (const std::exception&) {
    Reply r;
    r.text = in.lang == "vi" ? "Xin lỗi, mình đang gặp sự cố. Bạn thử lại hoặc gọi nhân viên nhé." : "Sorry, something went wrong. Please try again or call staff.";
    return r;
  }
}

}  // namespace hb::mia
