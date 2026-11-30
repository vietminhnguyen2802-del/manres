#include "seed.hpp"

#include <ctime>
#include <filesystem>
#include <map>
#include <vector>

#include "app.hpp"
#include "crypto.hpp"
#include "pricing.hpp"
#include "util.hpp"
#include "win_compat.hpp"

namespace hb {
namespace {

struct P {
  const char *slug, *cat, *name, *en, *desc, *descEn;
  int price;
  const char* ing;
  int spicy;
  bool veg, best, rec;
  int pop;
  const char *protein, *kind;
};

const std::vector<P> PRODUCTS = {
    {"lau-bo", "hotpot", "Lẩu bò", "Beef Hotpot", "Nước dùng xương hầm 8 tiếng, bò thái mỏng, rau tươi.", "8-hour bone broth with thin-sliced beef and fresh greens.", 169000, "Bò, xương ống, hành tây, cà chua, rau cải", 0, false, true, true, 90, "beef", "hotpot"},
    {"lau-hai-san", "hotpot", "Lẩu hải sản", "Seafood Hotpot", "Tôm, mực, nghêu trong nước dùng ngọt thanh.", "Shrimp, squid and clams in a clear sweet broth.", 179000, "Tôm, mực, nghêu, cà chua, thì là", 0, false, false, true, 70, "seafood", "hotpot"},
    {"lau-nam", "hotpot", "Lẩu nấm", "Mushroom Hotpot", "Nhiều loại nấm tươi, nước dùng chay thanh ngọt.", "Assorted fresh mushrooms in a light vegetarian broth.", 149000, "Nấm hương, nấm đùi gà, nấm kim châm, ngô, cà rốt", 0, true, false, true, 65, "none", "hotpot"},
    {"lau-cay", "hotpot", "Lẩu cay Tứ Xuyên", "Spicy Sichuan Hotpot", "Nước dùng cay tê đặc trưng, bò và đậu hũ.", "Numbing-spicy Sichuan broth with beef and tofu.", 165000, "Ớt, tiêu Tứ Xuyên, bò, đậu hũ, rau", 3, false, false, false, 55, "beef", "hotpot"},
    {"lau-kim-chi", "hotpot", "Lẩu kim chi", "Korean Kimchi Hotpot", "Kim chi lên men, thịt ba chỉ, đậu hũ non.", "Fermented kimchi, pork belly and soft tofu.", 159000, "Kim chi, ba chỉ heo, đậu hũ, hành", 2, false, true, true, 88, "pork", "hotpot"},
    {"lau-tom-yum", "hotpot", "Lẩu Tom Yum", "Tom Yum Hotpot", "Chua cay kiểu Thái với tôm và sả.", "Thai hot-and-sour broth with prawns and lemongrass.", 169000, "Tôm, sả, lá chanh, nấm, ớt", 2, false, false, false, 60, "seafood", "hotpot"},
    {"ba-chi-bo-my", "bbq-meat", "Ba chỉ bò Mỹ", "US Beef Belly", "Ba chỉ bò Mỹ thái lát, béo mềm khi nướng.", "Sliced US beef belly, rich and tender when grilled.", 129000, "Ba chỉ bò Mỹ, muối tiêu", 0, false, true, true, 100, "beef", "meat"},
    {"bo-bulgogi", "bbq-meat", "Bò sốt Bulgogi", "Beef Bulgogi", "Bò ướp sốt Bulgogi ngọt mặn kiểu Hàn.", "Beef marinated in sweet-savory Korean bulgogi sauce.", 149000, "Bò, nước tương, lê, tỏi, mè", 0, false, true, true, 95, "beef", "meat"},
    {"ba-chi-heo", "bbq-meat", "Ba chỉ heo", "Pork Belly", "Ba chỉ heo nướng giòn, ăn kèm xà lách.", "Crispy grilled pork belly served with lettuce.", 99000, "Ba chỉ heo, muối", 0, false, true, true, 92, "pork", "meat"},
    {"suon-bo", "bbq-meat", "Sườn bò", "Beef Short Ribs", "Sườn bò cắt kiểu LA (galbi), ướp sẵn.", "LA-cut galbi short ribs, pre-marinated.", 189000, "Sườn bò, sốt galbi, lê", 0, false, true, true, 85, "beef", "meat"},
    {"nam-bo", "bbq-meat", "Nạm bò", "Beef Brisket", "Nạm bò mềm, thơm, nướng hoặc nhúng lẩu.", "Tender beef brisket for grilling or hotpot.", 139000, "Nạm bò, tiêu", 0, false, false, false, 60, "beef", "meat"},
    {"dui-ga", "bbq-meat", "Đùi gà nướng", "Chicken Thigh", "Đùi gà lóc xương ướp mật ong.", "Boneless chicken thigh in honey marinade.", 89000, "Đùi gà, mật ong, tỏi", 0, false, false, false, 58, "chicken", "meat"},
    {"tom-nuong", "bbq-seafood", "Tôm nướng", "Grilled Shrimp", "Tôm sú tươi nướng bơ tỏi.", "Fresh tiger prawns grilled with garlic butter.", 119000, "Tôm sú, bơ, tỏi", 0, false, true, true, 80, "seafood", "seafood"},
    {"muc-nuong", "bbq-seafood", "Mực nướng", "Grilled Squid", "Mực ống nướng sa tế nhẹ.", "Squid grilled with mild satay.", 109000, "Mực ống, sa tế", 1, false, false, false, 66, "seafood", "seafood"},
    {"bach-tuoc", "bbq-seafood", "Bạch tuộc nướng", "Grilled Octopus", "Bạch tuộc giòn sần sật, sốt cay ngọt.", "Chewy octopus with sweet chili glaze.", 125000, "Bạch tuộc, ớt, mật ong", 2, false, false, false, 50, "seafood", "seafood"},
    {"kimchi", "side", "Kim chi", "Kimchi", "Kim chi cải thảo truyền thống.", "Traditional napa cabbage kimchi.", 29000, "Cải thảo, ớt bột, tỏi", 1, true, false, false, 70, "none", "side"},
    {"khoai-tay-chien", "side", "Khoai tây chiên", "French Fries", "Khoai tây chiên vàng giòn.", "Golden crispy fries.", 45000, "Khoai tây, muối", 0, true, false, false, 62, "none", "side"},
    {"com-chien-kim-chi", "side", "Cơm chiên kim chi", "Kimchi Fried Rice", "Cơm chiên kim chi với trứng.", "Kimchi fried rice topped with egg.", 59000, "Cơm, kim chi, trứng, hành", 1, false, true, false, 84, "none", "side"},
    {"com-nam", "side", "Cơm nắm Hàn Quốc", "Korean Rice Balls", "Cơm nắm rong biển nhân cá ngừ.", "Seaweed rice balls with tuna filling.", 39000, "Cơm, rong biển, cá ngừ", 0, false, false, false, 40, "seafood", "side"},
    {"salad", "side", "Salad", "Salad", "Salad rau củ sốt mè rang.", "Fresh salad with roasted sesame dressing.", 45000, "Xà lách, cà chua, dưa leo, sốt mè", 0, true, false, false, 45, "none", "side"},
    {"bap-pho-mai", "side", "Bắp phô mai", "Cheese Corn", "Bắp ngọt phủ phô mai mozzarella nướng.", "Sweet corn baked with mozzarella.", 49000, "Bắp, phô mai, bơ", 0, true, false, false, 72, "none", "side"},
    {"trung-hap", "side", "Trứng hấp", "Steamed Egg", "Trứng hấp kiểu Hàn mềm mịn.", "Fluffy Korean-style steamed egg.", 39000, "Trứng, hành lá", 0, false, false, false, 55, "none", "side"},
    {"rau-nam", "side", "Rau nấm tổng hợp", "Mixed Veggies & Mushrooms", "Rau cải, nấm, bắp non, đậu hũ cho lẩu và nướng.", "Greens, mushrooms, baby corn and tofu for hotpot or grill.", 49000, "Cải, nấm, bắp non, đậu hũ", 0, true, true, true, 96, "none", "veg"},
    {"coca", "soft-drinks", "Coca-Cola", "Coca-Cola", "Lon 330ml, phục vụ kèm ly đá.", "330ml can, served with an iced glass.", 20000, "Nước ngọt có gas", 0, true, false, false, 75, "none", "drink"},
    {"sprite", "soft-drinks", "Sprite", "Sprite", "Lon 330ml, phục vụ kèm ly đá.", "330ml can, served with an iced glass.", 20000, "Nước ngọt có gas", 0, true, false, false, 50, "none", "drink"},
    {"nuoc-cam", "juice-tea", "Nước ép cam", "Fresh Orange Juice", "Cam vắt tươi không đường.", "Freshly squeezed, no added sugar.", 39000, "Cam", 0, true, false, false, 48, "none", "drink"},
    {"tra-dao", "juice-tea", "Trà đào", "Peach Tea", "Trà đào cam sả mát lạnh.", "Iced peach tea with orange and lemongrass.", 35000, "Trà, đào, cam, sả", 0, true, true, true, 89, "none", "drink"},
    {"tra-hoa-cuc", "juice-tea", "Trà hoa cúc", "Chamomile Tea", "Trà hoa cúc mật ong thanh nhiệt.", "Chamomile and honey tea.", 29000, "Hoa cúc, mật ong", 0, true, false, false, 30, "none", "drink"},
    {"bia-tiger", "beer", "Bia Tiger", "Tiger Beer", "Bia lon 330ml, rót ly lạnh.", "330ml can, poured into a chilled glass.", 35000, "Bia", 0, true, false, false, 68, "none", "drink"},
    {"bia-heineken", "beer", "Bia Heineken", "Heineken", "Bia lon 330ml, rót ly lạnh.", "330ml can, poured into a chilled glass.", 40000, "Bia", 0, true, false, false, 64, "none", "drink"},
    {"kem-dua", "dessert", "Kem dừa", "Coconut Ice Cream", "Kem dừa béo mát, topping đậu phộng.", "Creamy coconut ice cream with peanuts.", 39000, "Dừa, sữa, đậu phộng", 0, true, false, false, 42, "none", "dessert"},
    {"banh-flan", "dessert", "Bánh flan", "Caramel Flan", "Bánh flan caramel mềm mịn.", "Silky caramel flan.", 29000, "Trứng, sữa, caramel", 0, false, false, false, 35, "none", "dessert"},
};

struct Cat { const char *slug, *group, *name, *en; int order; };
const std::vector<Cat> CATS = {
    {"hotpot", "hotpot", "Lẩu", "Hot Pot", 1}, {"bbq-meat", "bbq", "Thịt nướng", "BBQ Meats", 2}, {"bbq-seafood", "bbq", "Hải sản nướng", "BBQ Seafood", 3},
    {"side", "side", "Món ăn kèm", "Side Dishes", 4}, {"soft-drinks", "drink", "Nước ngọt", "Soft Drinks", 5}, {"juice-tea", "drink", "Nước ép & Trà", "Juice & Tea", 6},
    {"beer", "drink", "Bia", "Beer", 7}, {"dessert", "drink", "Tráng miệng", "Desserts", 8}, {"combo", "combo", "Combo & Set", "Combo & Set", 9},
};

struct Combo { const char *slug, *name, *en; int serves, price; bool veg; std::vector<std::pair<const char*, int>> items; };
const std::vector<Combo> COMBOS = {
    {"combo-cap-doi", "Combo Cặp Đôi", "Couple Combo", 2, 449000, false, {{"ba-chi-bo-my", 1}, {"ba-chi-heo", 1}, {"lau-kim-chi", 1}, {"rau-nam", 1}, {"tra-dao", 2}}},
    {"combo-ban-be", "Combo Bạn Bè", "Friends Combo", 4, 729000, false, {{"suon-bo", 1}, {"bo-bulgogi", 1}, {"tom-nuong", 1}, {"lau-hai-san", 1}, {"rau-nam", 2}, {"coca", 4}}},
    {"combo-gia-dinh", "Combo Gia Đình", "Family Combo", 6, 1090000, false, {{"suon-bo", 1}, {"ba-chi-bo-my", 1}, {"ba-chi-heo", 2}, {"tom-nuong", 1}, {"muc-nuong", 1}, {"lau-bo", 1}, {"rau-nam", 2}, {"coca", 6}}},
    {"combo-chay", "Combo Chay", "Vegetarian Combo", 2, 359000, true, {{"lau-nam", 1}, {"rau-nam", 2}, {"salad", 1}, {"bap-pho-mai", 1}, {"tra-hoa-cuc", 2}}},
    {"combo-bbq-party", "Combo BBQ Party", "BBQ Party Combo", 4, 679000, false, {{"ba-chi-bo-my", 1}, {"suon-bo", 1}, {"ba-chi-heo", 1}, {"dui-ga", 1}, {"muc-nuong", 1}, {"kimchi", 1}, {"com-chien-kim-chi", 1}, {"coca", 4}}},
};

// Deterministic LCG for the sample history (same constants as the TS seed).
struct Rnd {
  uint64_t s;
  double operator()() { s = (s * 1664525ULL + 1013904223ULL) % 4294967296ULL; return static_cast<double>(s) / 4294967296.0; }
};

int64_t atLocalHour(int64_t ms, int hour) {
  std::time_t t = static_cast<std::time_t>(ms / 1000);
  std::tm tm{};
  localtime_r(&t, &tm);
  tm.tm_hour = hour; tm.tm_min = 0; tm.tm_sec = 0; tm.tm_isdst = -1;
  return static_cast<int64_t>(std::mktime(&tm)) * 1000;
}

}  // namespace

std::string seedImage(const std::string& slug) {
  auto p = std::filesystem::path(config().publicImages) / (slug + ".jpg");
  auto q = std::filesystem::path(config().webRoot) / "images" / "products" / (slug + ".jpg");
  return std::filesystem::exists(p) || std::filesystem::exists(q) ? "/images/products/" + slug + ".jpg" : "/api/img/" + slug;
}

void seedIfEmpty(Database& d) {
  auto n = d.one("SELECT count(*) AS n FROM categories");
  if (n["n"].asInt64() > 0) return;
  d.tx([&](Conn& q) {
    for (auto [name, email, role, pw] : std::vector<std::tuple<const char*, const char*, const char*, const char*>>{
             {"Demo Admin", "admin@demo.local", "admin", "admin123"}, {"Demo Staff", "staff@demo.local", "staff", "staff123"}, {"Demo Customer", "customer@demo.local", "customer", "customer123"}})
      q.query("INSERT INTO users(name,email,role,password_hash) VALUES($1,$2,$3,$4)", {name, email, role, bcryptHash(pw, 8)});

    for (int i = 1; i <= 10; ++i) {
      auto num = "T" + padStart(std::to_string(i), 2, '0');
      q.query("INSERT INTO tables(table_number,capacity,qr_key) VALUES($1,$2,$3)", {num, i <= 4 ? 4 : i <= 8 ? 6 : 10, randomHex(4)});
    }
    for (auto& c : CATS) q.query("INSERT INTO categories(slug,group_key,name,name_en,sort_order) VALUES($1,$2,$3,$4,$5)", {c.slug, c.group, c.name, c.en, c.order});
    std::map<std::string, long long> cat, pid;
    for (auto& r : q.query("SELECT id,slug FROM categories", {})) cat[r["slug"].asString()] = r["id"].asInt64();

    for (auto& p : PRODUCTS)
      q.query("INSERT INTO products(category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,spicy_level,is_vegetarian,is_best_seller,is_recommended,popularity,protein,kind,serves) "
              "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)",
              {cat[p.cat], p.slug, p.name, p.en, p.desc, p.descEn, seedImage(p.slug), p.price, p.ing, p.spicy, p.veg, p.best, p.rec, p.pop, p.protein, p.kind, nullptr});
    for (auto& r : q.query("SELECT id,slug FROM products", {})) pid[r["slug"].asString()] = r["id"].asInt64();
    for (auto& c : COMBOS) {
      std::vector<std::string> parts;
      for (auto& [s, n] : c.items)
        for (auto& p : PRODUCTS) if (std::string(p.slug) == s) parts.push_back(std::to_string(n) + "× " + p.name);
      auto row = q.one("INSERT INTO products(category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,spicy_level,is_vegetarian,is_best_seller,is_recommended,popularity,protein,kind,serves) "
                       "VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,0,$10,$11,true,$12,'none','combo',$13) RETURNING id",
                       {cat["combo"], c.slug, c.name, c.en, "Set tiết kiệm cho " + std::to_string(c.serves) + " người.", "Value set for " + std::to_string(c.serves) + " guests.", seedImage(c.slug), c.price,
                        join(parts, ", "), c.veg, std::string(c.slug) == "combo-ban-be", 80, c.serves});
      for (auto& [s, n] : c.items) q.query("INSERT INTO combo_items(combo_id,product_id,quantity) VALUES($1,$2,$3)", {row["id"].asInt64(), pid[s], n});
    }

    struct Promo { const char *name, *en, *d; const char* code; const char* type; int val, min; };
    for (auto& p : std::vector<Promo>{
             {"Giảm 10% hoá đơn từ 500.000₫", "10% off orders over 500,000₫", "Tự động áp dụng.", nullptr, "percent", 10, 500000},
             {"Mã WELCOME50", "Voucher WELCOME50", "Giảm 50.000₫ cho hoá đơn từ 300.000₫.", "WELCOME50", "fixed", 50000, 300000},
             {"Mã HOTPOT15", "Voucher HOTPOT15", "Giảm 15% tối đa theo hoá đơn từ 400.000₫.", "HOTPOT15", "percent", 15, 400000}})
      q.query("INSERT INTO promotions(name,name_en,description,code,discount_type,discount_value,min_order,start_date,end_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
              {p.name, p.en, p.d, p.code ? Param(p.code) : Param(), p.type, p.val, p.min, utcDate(-30), utcDate(90)});

    q.query("INSERT INTO settings(key,value) VALUES('grill_eta_minutes','')", {});

    // Sample history: ~45 completed orders over the past 7 days for analytics.
    Rnd r{42};
    auto prods = q.query("SELECT p.id,p.name,p.price,c.group_key FROM products p JOIN categories c ON c.id=p.category_id WHERE p.kind<>'combo'", {});
    auto tables = q.query("SELECT id FROM tables ORDER BY id", {});
    auto staffId = q.one("SELECT id FROM users WHERE role='staff'")["id"].asInt64();
    auto mkOrder = [&](int64_t atMs, const char* status, long long tableId, const std::string& sid) {
      int count = 3 + static_cast<int>(r() * 4);
      std::vector<Json::Value> items;
      for (int k = 0; k < count; ++k) items.push_back(prods[static_cast<size_t>(r() * prods.size())]);
      long long sub = 0;
      for (auto& p : items) sub += p["price"].asInt64();
      auto t = computeTotals(sub);
      auto id = genId("ORD");
      auto at = isoFromMs(atMs);
      // Sample orders are demo data (is_demo); cost prices stay NULL until the admin enters them.
      q.query("INSERT INTO orders(id,table_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,created_at,updated_at,is_demo) VALUES($1,$2,$3,$4,$5,$6,0,$7,$8,$9,$10,$10,$11)",
              {id, tableId, sid, 2 + static_cast<int>(r() * 4), status, t.subtotal, t.serviceCharge, t.tax, t.total, at, true});
      for (auto& p : items)
        q.query("INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price) VALUES($1,$2,$3,$4,1,$5)", {id, p["id"].asInt64(), p["name"].asString(), p["group_key"].asString(), p["price"].asInt64()});
    };
    int64_t now = nowMs();
    for (int i = 0; i < 45; ++i) {
      int ageH = 6 + static_cast<int>(r() * 24 * 7);
      int hour = 11 + static_cast<int>(r() * 11);
      int64_t base = atLocalHour(now - static_cast<int64_t>(ageH) * 3600000, hour);
      mkOrder(base, "completed", tables[static_cast<size_t>(r() * 10)]["id"].asInt64(), "seed-" + std::to_string(i));
    }
    mkOrder(now - static_cast<int64_t>(0.3 * 3600000), "preparing", tables[2]["id"].asInt64(), "seed-active-3");
    mkOrder(now - static_cast<int64_t>(0.1 * 3600000), "pending", tables[4]["id"].asInt64(), "seed-active-5");
    const char* types[] = {"grill_replacement", "grill_replacement", "water", "utensils", "staff", "charcoal"};
    for (int i = 0; i < 18; ++i) {
      int64_t created = now - static_cast<int64_t>(2 + static_cast<int>(r() * 24 * 6)) * 3600000;
      const char* type = types[static_cast<int>(r() * 6)];
      long long table = tables[static_cast<size_t>(r() * 10)]["id"].asInt64();
      int64_t acc = created + static_cast<int64_t>((1 + r() * 4) * 60000), done = created + static_cast<int64_t>((4 + r() * 8) * 60000);
      q.query("INSERT INTO service_requests(id,table_id,request_type,status,assigned_staff_id,created_at,accepted_at,completed_at) VALUES($1,$2,$3,'completed',$4,$5,$6,$7)",
              {genId("SR"), table, type, staffId, isoFromMs(created), isoFromMs(acc), isoFromMs(done)});
    }
    q.query("INSERT INTO service_requests(id,table_id,request_type,status) VALUES($1,$2,'grill_replacement','new')", {genId("SR"), tables[4]["id"].asInt64()});
  });
}

}  // namespace hb
