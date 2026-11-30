// Core helpers: pricing math, JWT, bcrypt (compatible with bcryptjs hashes), menu-card validation.
#include <catch_amalgamated.hpp>

#include "crypto.hpp"
#include "menu_card.hpp"
#include "pricing.hpp"
#include "util.hpp"

using namespace hb;

TEST_CASE("computeTotals applies service charge and VAT on the discounted amount", "[pricing]") {
  auto t = computeTotals(198000, 0, 5, 8);
  CHECK(t.serviceCharge == 9900);
  CHECK(t.tax == 16632);
  CHECK(t.total == 198000 + 9900 + 16632);
  auto d = computeTotals(600000, 60000, 5, 8);
  CHECK(d.discount == 60000);
  CHECK(d.total == 540000 + 27000 + 45360);
  CHECK(computeTotals(1000, 5000, 5, 8).discount == 1000);  // never more than the subtotal
}

TEST_CASE("promoDiscount respects minimum order and caps at subtotal", "[pricing]") {
  CHECK(promoDiscount("percent", 10, 500000, 499000) == 0);
  CHECK(promoDiscount("percent", 10, 500000, 600000) == 60000);
  CHECK(promoDiscount("fixed", 50000, 0, 30000) == 30000);
}

TEST_CASE("JWT HS256 round trip, tamper and expiry", "[crypto]") {
  Json::Value p(Json::objectValue);
  p["sid"] = "abc";
  p["tableId"] = 5;
  auto t = jwtSign(p, "secret-1", 60);
  auto v = jwtVerify(t, "secret-1");
  REQUIRE(v);
  CHECK((*v)["tableId"].asInt() == 5);
  CHECK_FALSE(jwtVerify(t, "secret-2"));
  CHECK_FALSE(jwtVerify(t.substr(0, t.size() - 2) + "xx", "secret-1"));
  CHECK_FALSE(jwtVerify(jwtSign(p, "secret-1", -10), "secret-1"));
  CHECK_FALSE(jwtVerify("garbage", "secret-1"));
}

TEST_CASE("bcrypt hashes verify, including a hash made by bcryptjs", "[crypto]") {
  auto h = bcryptHash("admin123", 4);
  CHECK(startsWith(h, "$2b$04$"));
  CHECK(bcryptVerify("admin123", h));
  CHECK_FALSE(bcryptVerify("admin124", h));
  // Generated with bcryptjs 3: bcrypt.hashSync("staff123", 8)
  CHECK(bcryptVerify("staff123", "$2b$08$43VMZI6hIxCu0T1fELVydOKmJhL7E6TFcaeozmXBVqr4RJMtCW.j2"));
}

TEST_CASE("menu card validation is strict and normalizes stored values", "[menu-card]") {
  std::vector<std::string> errs;
  auto ok = validateMenuCard(defaultMenuCard(), errs);
  REQUIRE(ok);
  auto bad = defaultMenuCard();
  bad["theme"] = "neon";
  CHECK_FALSE(validateMenuCard(bad, errs));
  auto extra = defaultMenuCard();
  extra["evil"] = 1;
  CHECK_FALSE(validateMenuCard(extra, errs));
  auto dup = defaultMenuCard();
  dup["groups"][1]["key"] = "hotpot";
  CHECK_FALSE(validateMenuCard(dup, errs));
  Json::Value partial(Json::objectValue);
  partial["theme"] = "ember";
  CHECK(normalizeMenuCard(partial)["theme"].asString() == "ember");
  CHECK(normalizeMenuCard(Json::Value("junk"))["theme"].asString() == "charcoal");
}
