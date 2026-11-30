// Mia unit tests: NLU (port of tests/nlu.test.ts), demo dialogue (mirrors tests/api/test_chat.py at unit level),
// Claude provider with a fake transport (port of tests/anthropic.test.ts) and a local fake HTTP server.
#include <catch_amalgamated.hpp>

#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <map>
#include <regex>
#include <set>
#include <sstream>
#include <thread>

#include "mia/mia.hpp"
#include "nlu.hpp"
#include "pricing.hpp"
#include "util.hpp"
#include "win_compat.hpp"

#ifndef _WIN32
#include <arpa/inet.h>
#include <netinet/in.h>
#include <sys/socket.h>
#include <unistd.h>
#endif

using namespace hb;
using namespace hb::mia;

namespace {

// ---------- fixture: the real seed menu (server/tests/mia/menu.json) ----------

struct Fixture {
  std::vector<Product> menu;
  Json::Value promotions;
};

const Fixture& fixture() {
  static const Fixture f = [] {
    auto path = std::filesystem::path(__FILE__).parent_path() / "menu.json";
    std::ifstream in(path);
    std::stringstream ss;
    ss << in.rdbuf();
    auto j = parseJson(ss.str());
    REQUIRE(j);
    Fixture x;
    for (auto& p : (*j)["products"]) x.menu.push_back(Product::fromJson(p));
    x.promotions = (*j)["promotions"];
    return x;
  }();
  return f;
}

const Product& bySlug(const std::vector<Product>& m, const std::string& slug) {
  for (auto& p : m) if (p.slug == slug) return p;
  FAIL("no product " << slug);
  return m.front();
}

// A guest session with fake hooks; remembers history like the controller does.
struct Session {
  std::vector<Product> menu = fixture().menu;
  Json::Value orders = Json::Value(Json::arrayValue);
  std::vector<std::pair<std::string, Json::Value>> pending;  // type, payload
  std::vector<Turn> history;
  Guest guest{"sid-1", 4, "T04"};

  Input input(const std::string& msg, const std::string& lang) {
    Input in;
    in.lang = lang;
    in.message = msg;
    in.guest = guest;
    in.hours = "10:00 – 23:00";
    in.address = "Số 1 Võ Văn Ngân, Phường Thủ Đức, TP.HCM";
    in.hooks.loadMenu = [this] { return menu; };
    in.hooks.promotions = [] { return fixture().promotions; };
    in.hooks.quote = [this](const std::vector<QuoteLine>& lines, const std::optional<std::string>& voucher) {
      QuoteResult q;
      for (auto& l : lines) {
        const Product* p = nullptr;
        for (auto& m : menu) if (m.id == l.productId) p = &m;
        if (!p || !p->is_available) { q.error = p ? "product_unavailable" : "product_not_found"; q.productId = l.productId; return q; }
        Json::Value row;
        row["productId"] = Json::Int64(p->id);
        row["name"] = p->name;
        row["quantity"] = l.quantity;
        row["unitPrice"] = Json::Int64(p->price);
        q.lines.append(row);
        q.subtotal += p->price * l.quantity;
      }
      for (auto& pr : fixture().promotions) {
        const bool coded = pr["code"].isString();
        if (coded != static_cast<bool>(voucher) || (coded && pr["code"].asString() != *voucher)) continue;
        q.discount = std::max(q.discount, promoDiscount(pr["discount_type"].asString(), pr["discount_value"].asInt64(), pr["min_order"].asInt64(), q.subtotal));
      }
      if (voucher && q.discount == 0) q.voucherError = true;
      q.total = computeTotals(q.subtotal, q.discount).total;
      return q;
    };
    in.hooks.createPending = [this](const std::string& type, const Json::Value& payload) {
      pending.emplace_back(type, payload);
      return "ACT-" + std::to_string(pending.size());
    };
    in.hooks.ownOrders = [this] { return orders; };
    in.hooks.orderStatus = [](const std::string&) { return Json::Value(); };
    return in;
  }

  Reply say(const std::string& msg, const std::string& lang = "vi") {
    history.push_back({"user", msg, Json::Value()});
    auto in = input(msg, lang);
    in.history = history;
    auto r = demoReply(in);
    history.push_back({"assistant", r.text, Json::Value(toJson(r.meta))});  // stored as a JSON string, like a DB text column
    return r;
  }
};

std::set<long long> menuPrices(const std::vector<Product>& m) {
  std::set<long long> s;
  for (auto& p : m) s.insert(p.price);
  return s;
}

// Amounts like "584.000 ₫" in the text.
std::set<long long> amounts(const std::string& text) {
  std::set<long long> out;
  static const std::regex re(R"((\d{1,3}(?:\.\d{3})+) ₫)");
  for (std::sregex_iterator it(text.begin(), text.end(), re), end; it != end; ++it) out.insert(std::stoll(replaceAll((*it)[1].str(), ".", "")));
  return out;
}

// Every amount Mia may legitimately quote for a plan reply (same rule as tests/api/test_chat.py::real_amounts).
std::set<long long> realAmounts(const Json::Value& meta, const std::vector<Product>& m) {
  auto ok = menuPrices(m);
  const auto b = meta["budget"]["budget"].asInt64();
  ok.insert(b);
  ok.insert(roundHalfUp(static_cast<double>(b) / meta["plan"]["people"].asInt() / 1000.0) * 1000);
  if (meta["budget"].isMember("target")) ok.insert(meta["budget"]["target"].asInt64());
  for (auto& pl : meta["plan"]["plans"]) {
    ok.insert(pl["total"].asInt64());
    ok.insert(pl["remaining"].asInt64());
    for (auto& i : pl["items"]) ok.insert(i["price"].asInt64() * i["quantity"].asInt64());
  }
  return ok;
}

void checkPlansWithinBudget(const Json::Value& meta, const std::vector<Product>& m) {
  const auto b = meta["budget"]["budget"].asInt64();
  REQUIRE(meta["plan"]["plans"].size() >= 1);
  for (auto& pl : meta["plan"]["plans"]) {
    long long sum = 0;
    for (auto& i : pl["items"])
      for (auto& p : m)
        if (p.id == i["productId"].asInt64()) sum += p.price * i["quantity"].asInt64();
    CHECK(pl["total"].asInt64() <= b);
    CHECK(pl["total"].asInt64() == sum);
    CHECK(pl["remaining"].asInt64() == b - pl["total"].asInt64());
  }
}

const Product& prodOf(const Json::Value& item, const std::vector<Product>& m) {
  for (auto& p : m) if (p.id == item["productId"].asInt64()) return p;
  FAIL("unknown product");
  return m.front();
}

std::vector<nlu::Named> namedMenu() {
  return {{6, "lau-tom-yum", "Lẩu Tom Yum", "Tom Yum Hotpot"}, {5, "lau-kim-chi", "Lẩu kim chi", "Korean Kimchi Hotpot"}, {16, "kimchi", "Kim chi", "Kimchi"},
          {8, "bo-bulgogi", "Bò sốt Bulgogi", "Beef Bulgogi"},   {10, "suon-bo", "Sườn bò", "Beef Short Ribs"},             {13, "tom-nuong", "Tôm nướng", "Grilled Shrimp"}};
}
std::vector<long long> found(const std::string& text) {
  auto m = namedMenu();
  std::vector<long long> ids;
  for (auto i : nlu::findProducts(text, m)) ids.push_back(m[i].id);
  return ids;
}

}  // namespace

// ================= NLU (tests/nlu.test.ts) =================

TEST_CASE("nlu: parseBudget", "[mia][nlu]") {
  const std::vector<std::pair<std::string, long long>> cases = {
      {"ngân sách 600k", 600000}, {"600 nghìn", 600000}, {"600.000 VNĐ", 600000}, {"khoang 600000d", 600000}, {"1tr2", 1200000},     {"1.2 triệu", 1200000}, {"1,5 trieu", 1500000},
      {"nửa triệu", 500000},     {"1 củ", 1000000},     {"budget of 800k", 800000}, {"800,000 VND", 800000},   {"1.5m", 1500000},    {"ngan sach 500", 500000}};
  for (auto& [s, v] : cases) {
    INFO(s);
    REQUIRE(nlu::parseBudget(s) == v);
  }
  CHECK_FALSE(nlu::parseBudget("4 người"));
  CHECK_FALSE(nlu::parseBudget("nhóm 6 đứa"));
}

TEST_CASE("nlu: deltas", "[mia][nlu]") {
  CHECK(nlu::parseBudgetDelta("thêm 100k nữa") == 100000);
  CHECK(nlu::parseBudgetDelta("bớt 50k đi") == -50000);
  CHECK_FALSE(nlu::parseBudgetDelta("tăng lên 800k"));
  CHECK(nlu::parseBudgetDelta("add 200k more") == 200000);
  CHECK(nlu::parsePeopleDelta("thêm 2 người") == 2);
  CHECK(nlu::parsePeopleDelta("bớt 1 người") == -1);
}

TEST_CASE("nlu: parsePeople", "[mia][nlu]") {
  const std::vector<std::pair<std::string, int>> cases = {{"Nhóm mình có 3 người", 3}, {"6 đứa", 6}, {"tụi mình 4 người", 4}, {"nhom 5", 5}, {"we are 4", 4},
                                                          {"table for 2", 2},         {"ba người", 3}, {"cặp đôi", 2},       {"4 people", 4}, {"4 pax", 4}};
  for (auto& [s, v] : cases) {
    INFO(s);
    auto p = nlu::parsePeople(s);
    REQUIRE(p);
    CHECK(p->people == v);
  }
  auto a = nlu::parsePeople("2 người lớn 1 trẻ em");
  REQUIRE(a);
  CHECK((a->people == 3 && a->kids == 1));
  auto b = nlu::parsePeople("2 adults and 2 kids");
  REQUIRE(b);
  CHECK((b->people == 4 && b->kids == 2));
  CHECK_FALSE(nlu::parsePeople("ba chỉ bò"));
  CHECK_FALSE(nlu::parsePeople("lẩu nấm"));
  CHECK_FALSE(nlu::parsePeople("600k"));
}

TEST_CASE("nlu: parsePrefPatch", "[mia][nlu]") {
  CHECK(nlu::parsePrefPatch("không cay").noSpicy == true);
  CHECK(nlu::parsePrefPatch("ko an cay duoc").noSpicy == true);
  CHECK(nlu::parsePrefPatch("ăn cay được").noSpicy == false);
  CHECK(nlu::parsePrefPatch("not spicy please").noSpicy == true);
  using V = std::vector<std::string>;
  CHECK(nlu::parsePrefPatch("bỏ hải sản").exclude == V{"seafood"});
  CHECK(nlu::parsePrefPatch("không ăn bò").exclude == V{"beef"});
  CHECK(nlu::parsePrefPatch("thêm hải sản").prefer == V{"seafood"});
  CHECK(nlu::parsePrefPatch("cả lẩu và nướng").exclude.empty());
  CHECK(nlu::parsePrefPatch("no seafood").exclude == V{"seafood"});
  CHECK(nlu::parsePrefPatch("chỉ ăn lẩu thôi").mode == "hotpot");
  CHECK(nlu::parsePrefPatch("chi nuong").mode == "bbq");
  CHECK(nlu::parsePrefPatch("mình ăn chay").vegetarian == true);
  CHECK(nlu::inferMode("thích ăn lẩu") == "hotpot");
}

TEST_CASE("nlu: findProducts longest match and aliases", "[mia][nlu]") {
  using V = std::vector<long long>;
  CHECK(found("thành phần lẩu kim chi") == V{5});
  CHECK(found("đổi sang lẩu thái") == V{6});
  CHECK(found("so sánh sườn bò và bulgogi") == V{10, 8});
  CHECK(found("cho thêm tôm") == V{13});
  CHECK(found("kimchi là gì") == V{16});
}

TEST_CASE("nlu: plan pick and language", "[mia][nlu]") {
  CHECK(nlu::parsePlanPick("lấy phương án 2") == 2);
  CHECK(nlu::parsePlanPick("option 3 please") == 3);
  CHECK_FALSE(nlu::parsePlanPick("3 người"));
  CHECK(nlu::detectLang("toi muon an lau", "en") == "vi");
  CHECK(nlu::detectLang("We are 4 people", "vi") == "en");
  CHECK(nlu::detectLang("Nhóm mình", "en") == "vi");
}

// ================= demo dialogue =================

TEST_CASE("demo: budget plan stays within budget with real prices", "[mia][demo]") {
  Session s;
  auto r = s.say("Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ. Tư vấn giúp mình ăn gì nhé.");
  CHECK(r.meta["budget"]["budget"].asInt64() == 600000);
  checkPlansWithinBudget(r.meta, s.menu);
  for (auto& pl : r.meta["plan"]["plans"]) {
    bool main = false;
    for (auto& i : pl["items"]) { auto k = prodOf(i, s.menu).kind; main |= k == "meat" || k == "seafood" || k == "hotpot"; }
    CHECK(main);
  }
  CHECK(r.meta["budget"]["remaining"].asInt64() == 600000 - r.meta["budget"]["total"].asInt64());
  CHECK(r.text.find("600.000") != std::string::npos);
  // The proposal is a pending action only; nothing else happened.
  REQUIRE(r.meta["pending"].size() == 1);
  CHECK(r.meta["pending"][0]["type"] == "add_to_cart");
  CHECK(r.meta["pending"][0]["total"].asInt64() <= 600000);
  CHECK(r.meta["pending"][0]["summary"]["vi"].asString().rfind("Thêm phương án", 0) == 0);
}

TEST_CASE("demo: asks for missing info then continues", "[mia][demo]") {
  Session s;
  CHECK(lower(s.say("Tư vấn món ăn theo ngân sách").text).find("ngân sách") != std::string::npos);
  CHECK(s.say("ngân sách 500k").text.find("mấy người") != std::string::npos);
  Session t;
  CHECK(t.say("tư vấn giúp mình").text.find("ngân sách") != std::string::npos);
  auto m = t.say("tụi mình 4 người");
  CHECK(m.text.find("ngân sách") != std::string::npos);
  CHECK(m.meta["quick"].size() == 3);
  m = t.say("600k");
  CHECK(m.meta["plan"]["people"] == 4);
  CHECK(m.meta["budget"]["budget"].asInt64() == 600000);
}

TEST_CASE("demo: English", "[mia][demo]") {
  Session s;
  auto m = s.say("We are 4 people with a budget of 800000 VND, please recommend", "en");
  CHECK(m.text.find("Estimated total") != std::string::npos);
  CHECK(m.meta["plan"]["plans"][0]["total"].asInt64() <= 800000);
  m = s.say("a bit cheaper", "en");
  CHECK(m.text.find("Updated") != std::string::npos);
}

TEST_CASE("demo: insufficient budget", "[mia][demo]") {
  Session s;
  auto m = s.say("6 người, ngân sách 60k");
  CHECK_FALSE(m.meta.isMember("plan"));
  CHECK_FALSE(m.meta.isMember("pending"));
  CHECK(m.text.find("tối thiểu") != std::string::npos);
}

TEST_CASE("demo: dietary restrictions and unavailable dishes", "[mia][demo]") {
  Session s;
  auto m = s.say("4 người ngân sách 900k, không cay, không ăn hải sản");
  for (auto& pl : m.meta["plan"]["plans"])
    for (auto& i : pl["items"]) { auto& p = prodOf(i, s.menu); CHECK(p.spicy_level == 0); CHECK(p.protein != "seafood"); }
  m = s.say("2 người 500k đồ chay");
  for (auto& pl : m.meta["plan"]["plans"])
    for (auto& i : pl["items"]) CHECK(prodOf(i, s.menu).is_vegetarian);

  Session u;
  std::set<long long> off;
  for (auto& p : u.menu)
    if (p.slug == "tom-nuong" || p.slug == "ba-chi-bo-my") { p.is_available = false; off.insert(p.id); }
  m = u.say("3 người ngân sách 700k");
  for (auto& pl : m.meta["plan"]["plans"])
    for (auto& i : pl["items"]) CHECK_FALSE(off.count(i["productId"].asInt64()));
}

TEST_CASE("demo: lookups (best sellers, combos, not spicy, ingredients)", "[mia][demo]") {
  Session s;
  CHECK(s.say("Món bán chạy nhất").meta["cards"].size() > 0);
  auto combos = s.say("Combo cho 2 người").meta["cards"];
  REQUIRE(combos.size() > 0);
  for (auto& c : combos) CHECK(c["kind"] == "combo");
  auto cards = s.say("Món không cay").meta["cards"];
  REQUIRE(cards.size() > 0);
  for (auto& c : cards) CHECK(c["spicy_level"].asInt() == 0);
  auto m = s.say("Thành phần của lẩu kim chi là gì?");
  CHECK(m.text.find("159.000") != std::string::npos);
  CHECK(m.text.find("Kim chi") != std::string::npos);
}

TEST_CASE("demo: shorthand amounts without diacritics", "[mia][demo]") {
  Session s;
  auto m = s.say("3 nguoi ngan sach 600k");
  CHECK(m.meta["budget"]["budget"].asInt64() == 600000);
  checkPlansWithinBudget(m.meta, s.menu);
  for (auto& [msg, v] : std::vector<std::pair<std::string, long long>>{{"4 người 1tr2", 1200000}, {"2 người nửa triệu", 500000}, {"5 dua 1.5 trieu", 1500000}}) {
    INFO(msg);
    CHECK(s.say(msg).meta["budget"]["budget"].asInt64() == v);
  }
}

TEST_CASE("demo: never quotes an amount that is not real", "[mia][demo]") {
  Session s;
  for (auto msg : {"Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ", "rẻ hơn chút", "thêm 100k nữa", "bỏ hải sản"}) {
    INFO(msg);
    auto m = s.say(msg);
    REQUIRE(m.meta.isMember("plan"));
    auto real = realAmounts(m.meta, s.menu);
    for (auto a : amounts(m.text)) { INFO(m.text); CHECK(real.count(a)); }
    checkPlansWithinBudget(m.meta, s.menu);
  }
}

TEST_CASE("demo: multi-turn memory", "[mia][demo]") {
  Session s;
  auto first = s.say("4 người 800k").meta;
  CHECK(first["budget"]["budget"].asInt64() == 800000);
  CHECK(first["plan"]["people"] == 4);
  auto cheaper = s.say("rẻ hơn chút").meta;
  CHECK(cheaper["budget"]["budget"].asInt64() == 800000);
  CHECK(cheaper["budget"]["total"].asInt64() < first["budget"]["total"].asInt64());
  auto noSea = s.say("bỏ hải sản").meta;
  CHECK(noSea["plan"]["people"] == 4);
  for (auto& pl : noSea["plan"]["plans"])
    for (auto& i : pl["items"]) CHECK(prodOf(i, s.menu).protein != "seafood");
  auto more = s.say("thêm 100k nữa").meta;
  CHECK(more["budget"]["budget"].asInt64() == 900000);
  for (auto& pl : more["plan"]["plans"]) {
    CHECK(pl["total"].asInt64() <= 900000);
    for (auto& i : pl["items"]) CHECK(prodOf(i, s.menu).protein != "seafood");  // remembered across the budget change
  }
  auto thai = s.say("đổi sang lẩu Thái");
  const auto tomYum = bySlug(s.menu, "lau-tom-yum").id;
  bool has = false;
  for (auto& i : thai.meta["plan"]["plans"][0]["items"]) has |= i["productId"].asInt64() == tomYum;
  CHECK(has);
  CHECK(thai.text.find("Lẩu Tom Yum") != std::string::npos);
  auto two = s.say("phương án 2").meta;
  CHECK(two["plan"]["selected"] == 1);
  CHECK(two["pending"][0]["total"].asInt64() == two["plan"]["plans"][1]["total"].asInt64());
}

TEST_CASE("demo: kids get fries and context quick replies", "[mia][demo]") {
  Session s;
  auto m = s.say("2 người lớn 1 trẻ em, 600k");
  CHECK(m.meta["plan"]["people"] == 3);
  CHECK(m.meta["budget"]["total"].asInt64() <= 600000);
  std::set<std::string> q;
  for (auto& x : m.meta["quick"]) q.insert(x.asString());
  CHECK(q.count("Rẻ hơn chút"));
  CHECK(q.count("Thêm vào giỏ"));
  const auto fries = bySlug(s.menu, "khoai-tay-chien").id;
  bool hasFries = false;
  for (auto& i : m.meta["plan"]["plans"][0]["items"]) hasFries |= i["productId"].asInt64() == fries;
  CHECK(hasFries);
}

TEST_CASE("demo: compare, explain, out of scope", "[mia][demo]") {
  Session s;
  auto m = s.say("so sánh sườn bò và ba chỉ bò");
  REQUIRE(m.meta["cards"].size() == 2);
  CHECK(m.meta["cards"][0]["id"].asInt64() == bySlug(s.menu, "suon-bo").id);
  CHECK(m.meta["cards"][1]["id"].asInt64() == bySlug(s.menu, "ba-chi-bo-my").id);
  CHECK(m.text.find("189.000") != std::string::npos);
  CHECK(m.text.find("129.000") != std::string::npos);
  m = s.say("bulgogi là gì");
  CHECK(m.meta["cards"][0]["id"].asInt64() == bySlug(s.menu, "bo-bulgogi").id);
  CHECK(m.text.find("149.000") != std::string::npos);
  m = s.say("thời tiết hôm nay thế nào");
  CHECK_FALSE(m.meta.isMember("cards"));
  CHECK_FALSE(m.meta.isMember("plan"));
  CHECK(m.text.find("Lửa Hồng") != std::string::npos);
}

TEST_CASE("demo: actions are proposals only", "[mia][demo]") {
  Session s;
  s.say("3 người 600k");
  const auto before = s.pending.size();
  auto m = s.say("thêm vào giỏ");
  REQUIRE(m.meta["pending"].size() == 1);
  CHECK(m.meta["pending"][0]["type"] == "add_to_cart");
  CHECK(m.meta["pending"][0]["total"].asInt64() <= 600000);
  CHECK(s.pending.size() == before + 1);
  // a typed "ok" never runs anything
  m = s.say("ok");
  CHECK_FALSE(m.meta.isMember("pending"));
  CHECK(m.text.find("Xác nhận") != std::string::npos);

  auto g = s.say("Cho mình thay vỉ nướng với");
  REQUIRE(g.meta["pending"].size() == 1);
  CHECK(g.meta["pending"][0]["type"] == "service_request");
  CHECK(s.pending.back().second["request_type"] == "grill_replacement");
  CHECK(s.say("mình cần thêm nước").meta["pending"][0]["summary"]["vi"].asString().find("thêm nước") != std::string::npos);
}

TEST_CASE("demo: no table session cannot request service; orders are own only", "[mia][demo]") {
  Session s;
  s.guest = {"sid-x", std::nullopt, std::nullopt};
  auto m = s.say("thay vỉ nướng");
  CHECK_FALSE(m.meta.isMember("pending"));
  CHECK(m.text.find("QR") != std::string::npos);

  Session o;
  CHECK(o.say("đơn của tôi thế nào rồi").text.find("chưa có đơn") != std::string::npos);
  Json::Value ord;
  ord["id"] = "ORD-TEST1";
  ord["status"] = "preparing";
  ord["total"] = 214000;
  o.orders.append(ord);
  auto r = o.say("đơn của tôi thế nào rồi");
  CHECK(r.text.find("ORD-TEST1") != std::string::npos);
  CHECK(r.text.find("bếp đang làm") != std::string::npos);
  CHECK(r.text.find("214.000") != std::string::npos);
}

TEST_CASE("demo: memory is per session history", "[mia][demo]") {
  Session a, b;
  a.say("4 người 800k");
  CHECK_FALSE(b.say("rẻ hơn chút").meta.isMember("plan"));
}

TEST_CASE("demo: promotions pick the best code for the selected plan", "[mia][demo]") {
  Session s;
  s.say("4 người 800k");
  auto m = s.say("có khuyến mãi gì không");
  CHECK(m.text.find("WELCOME50") != std::string::npos);
  CHECK(m.text.find("HOTPOT15") != std::string::npos);
  CHECK(m.text.find("Với phương án đang chọn") != std::string::npos);
}

TEST_CASE("demo: small talk, info and fallback", "[mia][demo]") {
  Session s;
  CHECK(s.say("xin chào").text.find("Mia") != std::string::npos);
  CHECK(s.say("bạn là ai").text.find("Mia") != std::string::npos);
  CHECK(s.say("mấy giờ mở cửa").text.find("10:00") != std::string::npos);
  CHECK(s.say("địa chỉ ở đâu").text.find("Võ Văn Ngân") != std::string::npos);
  CHECK(s.say("cảm ơn nha").meta.isMember("state"));
  auto f = s.say("xyzzy plugh");
  CHECK(f.meta["quick"].size() == 3);
}

// ================= Claude provider (tests/anthropic.test.ts) =================

namespace {
struct FakeTransport {
  std::vector<Json::Value> replies, bodies;
  Transport fn() {
    return [this](const Json::Value& body) {
      bodies.push_back(body);
      REQUIRE_FALSE(replies.empty());
      auto r = replies.front();
      replies.erase(replies.begin());
      return r;
    };
  }
};
Json::Value J(const std::string& s) { return *parseJson(s); }
}  // namespace

TEST_CASE("claude: runs tools, returns all results in one user turn, then answers", "[mia][claude]") {
  Session s;
  s.history = {{"user", "3 người 600k", Json::Value()}};
  auto in = s.input("3 người 600k", "vi");
  in.history = s.history;
  Json::Value out(Json::objectValue);
  Ctx c{in, out};
  FakeTransport t;
  t.replies = {J(R"({"stop_reason":"tool_use","content":[{"type":"tool_use","id":"t1","name":"recommend_meal","input":{"people":3,"budget":600000}},{"type":"tool_use","id":"t2","name":"nope","input":{}}]})"),
               J(R"({"stop_reason":"end_turn","content":[{"type":"text","text":"Tổng dự kiến 585.000 ₫"}]})")};
  CHECK(anthropicReply(c, t.fn()) == "Tổng dự kiến 585.000 ₫");
  REQUIRE(t.bodies.size() == 2);
  const auto& toolTurn = t.bodies[1]["messages"][t.bodies[1]["messages"].size() - 1];
  CHECK(toolTurn["role"] == "user");
  CHECK(toolTurn["content"][0]["tool_use_id"] == "t1");
  CHECK(toolTurn["content"][1]["tool_use_id"] == "t2");
  CHECK(toolTurn["content"][1]["is_error"] == true);
  CHECK_FALSE(toolTurn["content"][0].isMember("is_error"));
  // recommend_meal really ran the budget engine on the real menu
  auto res = parseJson(toolTurn["content"][0]["content"].asString());
  REQUIRE(res);
  CHECK((*res)["feasible"] == true);
  CHECK(out["plan"]["plans"].size() >= 1);
  for (auto& p : (*res)["plans"]) CHECK(p["total_vnd"].asInt64() <= 600000);
}

TEST_CASE("claude: default model, server-side fallback, cached rules, no forced tool choice", "[mia][claude]") {
  unsetenv("ANTHROPIC_MODEL");
  Session s;
  auto in = s.input("chào", "vi");
  in.history = {{"user", "chào", Json::Value()}};
  Json::Value out(Json::objectValue);
  Ctx c{in, out};
  FakeTransport t;
  t.replies = {J(R"({"stop_reason":"end_turn","content":[{"type":"text","text":"ok"}]})")};
  anthropicReply(c, t.fn());
  const auto& b = t.bodies[0];
  CHECK(b["model"] == anthropicModel());
  CHECK(anthropicModel() == "claude-opus-5-5");
  CHECK(b["fallbacks"] == "default");
  CHECK(b["betas"][0] == "server-side-fallback-2026-07-01");
  CHECK(b["system"][0]["cache_control"]["type"] == "ephemeral");
  CHECK(b["system"][0]["text"].asString().find("never invent dishes or prices") != std::string::npos);
  CHECK(b["system"][1]["text"].asString().find("T04") != std::string::npos);
  CHECK_FALSE(b.isMember("tool_choice"));
  CHECK_FALSE(b.isMember("thinking"));
  CHECK(b["tools"].size() == 10);
}

TEST_CASE("claude: refusal and runaway loops", "[mia][claude]") {
  Session s;
  auto in = s.input("x", "vi");
  in.history = {{"user", "x", Json::Value()}};
  Json::Value out(Json::objectValue);
  Ctx c{in, out};
  FakeTransport r;
  r.replies = {J(R"({"stop_reason":"refusal","content":[]})")};
  CHECK(anthropicReply(c, r.fn()).find("không hỗ trợ") != std::string::npos);
  FakeTransport loop;
  for (int i = 0; i < 6; ++i)
    loop.replies.push_back(J(R"({"stop_reason":"tool_use","content":[{"type":"tool_use","id":"x","name":"create_service_request","input":{"request_type":"water"}}]})"));
  CHECK(anthropicReply(c, loop.fn()).find("hỏi lại") != std::string::npos);
  // each proposal only became a pending action, nothing was executed
  CHECK(s.pending.size() == 6);
  CHECK(s.pending[0].first == "service_request");
}

TEST_CASE("tools: guard against another table and invalid input", "[mia][tools]") {
  Session s;
  auto in = s.input("x", "vi");
  Json::Value out(Json::objectValue);
  Ctx c{in, out};
  CHECK(runTool(c, "create_service_request", J(R"({"table_id":"T09","request_type":"water"})"))["error"] == "access_denied");
  CHECK(runTool(c, "get_current_order", J(R"({"table_id":"T01"})"))["error"] == "access_denied");
  CHECK(runTool(c, "create_service_request", J(R"({"request_type":"massage"})"))["error"] == "invalid_request_type");
  CHECK(runTool(c, "add_items_to_cart", J(R"({"items":[{"product_id":1,"quantity":0}]})"))["error"] == "invalid_items");
  CHECK(runTool(c, "add_items_to_cart", J(R"({"items":[{"product_id":99999,"quantity":1}]})"))["error"] == "product_not_found");
  CHECK(runTool(c, "get_product_details", J(R"({"product_id":99999})"))["error"] == "product_not_found");
  CHECK(s.pending.empty());
  auto ok = runTool(c, "add_items_to_cart", J(R"({"items":[{"product_id":7,"quantity":2}]})"));
  CHECK(ok["status"] == "awaiting_customer_confirmation");
  CHECK(ok["subtotal_vnd"].asInt64() == 2 * 129000);
  CHECK(s.pending.size() == 1);
}

#ifndef _WIN32
// The real HTTP transport against a local fake server (no network, no API key): headers, path and body.
TEST_CASE("claude: http transport talks to a local fake server", "[mia][claude][http]") {
  int srv = ::socket(AF_INET, SOCK_STREAM, 0);
  REQUIRE(srv >= 0);
  int one = 1;
  ::setsockopt(srv, SOL_SOCKET, SO_REUSEADDR, &one, sizeof one);
  sockaddr_in addr{};
  addr.sin_family = AF_INET;
  addr.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
  addr.sin_port = 0;
  REQUIRE(::bind(srv, reinterpret_cast<sockaddr*>(&addr), sizeof addr) == 0);
  socklen_t len = sizeof addr;
  ::getsockname(srv, reinterpret_cast<sockaddr*>(&addr), &len);
  REQUIRE(::listen(srv, 1) == 0);
  const int port = ntohs(addr.sin_port);

  std::string request;
  std::thread th([&] {
    int cl = ::accept(srv, nullptr, nullptr);
    if (cl < 0) return;
    char buf[8192];
    size_t want = std::string::npos;
    while (true) {
      auto n = ::recv(cl, buf, sizeof buf, 0);
      if (n <= 0) break;
      request.append(buf, static_cast<size_t>(n));
      auto hdrEnd = request.find("\r\n\r\n");
      if (hdrEnd != std::string::npos && want == std::string::npos) {
        std::smatch m;
        std::string head = request.substr(0, hdrEnd);
        std::regex re("content-length: *(\\d+)", std::regex::icase);
        want = std::regex_search(head, m, re) ? hdrEnd + 4 + std::stoul(m[1].str()) : hdrEnd + 4;
      }
      if (want != std::string::npos && request.size() >= want) break;
    }
    std::string body = R"({"stop_reason":"end_turn","content":[{"type":"text","text":"xin chào"}]})";
    std::string resp = "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: " + std::to_string(body.size()) + "\r\nConnection: close\r\n\r\n" + body;
    ::send(cl, resp.data(), resp.size(), 0);
    ::close(cl);
  });

  setenv("ANTHROPIC_BASE_URL", ("http://127.0.0.1:" + std::to_string(port)).c_str(), 1);
  setenv("ANTHROPIC_API_KEY", "test-key", 1);
  Json::Value body;
  body["model"] = "m";
  body["betas"].append("server-side-fallback-2026-07-01");
  body["messages"] = Json::Value(Json::arrayValue);
  auto res = httpTransport()(body);
  th.join();
  ::close(srv);
  unsetenv("ANTHROPIC_BASE_URL");
  unsetenv("ANTHROPIC_API_KEY");

  CHECK(res["content"][0]["text"] == "xin chào");
  const auto low = lower(request);
  CHECK(low.rfind("post /v1/messages", 0) == 0);
  CHECK(low.find("x-api-key: test-key") != std::string::npos);
  CHECK(low.find("anthropic-version: 2023-06-01") != std::string::npos);
  CHECK(low.find("anthropic-beta: server-side-fallback-2026-07-01") != std::string::npos);
  auto sent = parseJson(request.substr(request.find("\r\n\r\n") + 4));
  REQUIRE(sent);
  CHECK_FALSE(sent->isMember("betas"));  // moved to the header
  CHECK((*sent)["model"] == "m");
}
#endif
