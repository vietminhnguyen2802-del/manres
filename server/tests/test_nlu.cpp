// Port of tests/nlu.test.ts: Vietnamese/English parsing for Mia (amounts, people, preferences, dishes).
#include <catch_amalgamated.hpp>

#include "nlu.hpp"
#include "text.hpp"

using namespace hb;
using namespace hb::nlu;

namespace {
const std::vector<Named> MENU = {
    {6, "lau-tom-yum", "Lẩu Tom Yum", "Tom Yum Hotpot"}, {5, "lau-kim-chi", "Lẩu kim chi", "Korean Kimchi Hotpot"}, {16, "kimchi", "Kim chi", "Kimchi"},
    {8, "bo-bulgogi", "Bò sốt Bulgogi", "Beef Bulgogi"}, {10, "suon-bo", "Sườn bò", "Beef Short Ribs"}, {13, "tom-nuong", "Tôm nướng", "Grilled Shrimp"},
};
std::vector<long long> ids(const std::string& text) {
  std::vector<long long> out;
  for (auto i : findProducts(text, MENU)) out.push_back(MENU[i].id);
  return out;
}
}  // namespace

TEST_CASE("parseBudget understands Vietnamese and English amounts", "[nlu]") {
  const std::vector<std::pair<std::string, long long>> cases = {
      {"ngân sách 600k", 600000}, {"600 nghìn", 600000}, {"600.000 VNĐ", 600000}, {"khoang 600000d", 600000}, {"1tr2", 1200000}, {"1.2 triệu", 1200000},
      {"1,5 trieu", 1500000}, {"nửa triệu", 500000}, {"1 củ", 1000000}, {"budget of 800k", 800000}, {"800,000 VND", 800000}, {"1.5m", 1500000}, {"ngan sach 500", 500000}};
  for (auto& [s, v] : cases) {
    INFO(s);
    REQUIRE(parseBudget(s).has_value());
    CHECK(*parseBudget(s) == v);
  }
  CHECK_FALSE(parseBudget("4 người").has_value());
  CHECK_FALSE(parseBudget("nhóm 6 đứa").has_value());
}

TEST_CASE("budget and people deltas", "[nlu]") {
  CHECK(parseBudgetDelta("thêm 100k nữa") == 100000);
  CHECK(parseBudgetDelta("bớt 50k đi") == -50000);
  CHECK_FALSE(parseBudgetDelta("tăng lên 800k").has_value());
  CHECK(parseBudgetDelta("add 200k more") == 200000);
  CHECK(parsePeopleDelta("thêm 2 người") == 2);
  CHECK(parsePeopleDelta("bớt 1 người") == -1);
}

TEST_CASE("parsePeople", "[nlu]") {
  const std::vector<std::pair<std::string, int>> cases = {{"Nhóm mình có 3 người", 3}, {"6 đứa", 6}, {"tụi mình 4 người", 4}, {"nhom 5", 5}, {"we are 4", 4},
                                                          {"table for 2", 2}, {"ba người", 3}, {"cặp đôi", 2}, {"4 people", 4}, {"4 pax", 4}};
  for (auto& [s, v] : cases) {
    INFO(s);
    REQUIRE(parsePeople(s).has_value());
    CHECK(parsePeople(s)->people == v);
  }
  auto a = parsePeople("2 người lớn 1 trẻ em");
  REQUIRE(a);
  CHECK(a->people == 3);
  CHECK(a->kids == 1);
  auto b = parsePeople("2 adults and 2 kids");
  REQUIRE(b);
  CHECK(b->people == 4);
  CHECK(b->kids == 2);
  CHECK_FALSE(parsePeople("ba chỉ bò").has_value());
  CHECK_FALSE(parsePeople("lẩu nấm").has_value());
  CHECK_FALSE(parsePeople("600k").has_value());
}

TEST_CASE("parsePrefPatch: spicy, proteins, mode, diet", "[nlu]") {
  CHECK(parsePrefPatch("không cay").noSpicy == true);
  CHECK(parsePrefPatch("ko an cay duoc").noSpicy == true);
  CHECK(parsePrefPatch("ăn cay được").noSpicy == false);
  CHECK(parsePrefPatch("not spicy please").noSpicy == true);
  CHECK(parsePrefPatch("bỏ hải sản").exclude == std::vector<std::string>{"seafood"});
  CHECK(parsePrefPatch("không ăn bò").exclude == std::vector<std::string>{"beef"});
  CHECK(parsePrefPatch("thêm hải sản").prefer == std::vector<std::string>{"seafood"});
  CHECK(parsePrefPatch("cả lẩu và nướng").exclude.empty());
  CHECK(parsePrefPatch("no seafood").exclude == std::vector<std::string>{"seafood"});
  CHECK(parsePrefPatch("chỉ ăn lẩu thôi").mode == "hotpot");
  CHECK(parsePrefPatch("chi nuong").mode == "bbq");
  CHECK(parsePrefPatch("mình ăn chay").vegetarian == true);
  CHECK(inferMode("thích ăn lẩu") == "hotpot");
}

TEST_CASE("findProducts: longest match and aliases", "[nlu]") {
  CHECK(ids("thành phần lẩu kim chi") == std::vector<long long>{5});
  CHECK(ids("đổi sang lẩu thái") == std::vector<long long>{6});
  CHECK(ids("so sánh sườn bò và bulgogi") == std::vector<long long>{10, 8});
  CHECK(ids("cho thêm tôm") == std::vector<long long>{13});
  CHECK(ids("kimchi là gì") == std::vector<long long>{16});
}

TEST_CASE("plan pick and language detection", "[nlu]") {
  CHECK(parsePlanPick("lấy phương án 2") == 2);
  CHECK(parsePlanPick("option 3 please") == 3);
  CHECK_FALSE(parsePlanPick("3 người").has_value());
  CHECK(detectLang("toi muon an lau", "en") == "vi");
  CHECK(detectLang("We are 4 people", "vi") == "en");
  CHECK(detectLang("Nhóm mình", "en") == "vi");
}

TEST_CASE("text helpers: diacritic folding and VND format", "[nlu]") {
  CHECK(norm("  Lẩu   Bò ĐẶC BIỆT ") == "lau bo dac biet");
  CHECK(fmtVnd(129000) == "129.000 ₫");
  CHECK(fmtVnd(1090000) == "1.090.000 ₫");
  CHECK(slugify("Lẩu Bò!") == "lau-bo");
}
