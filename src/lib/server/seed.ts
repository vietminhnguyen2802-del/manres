import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { QueryClient } from "./db";
import { computeTotals } from "./pricing";

function hashSeedPw(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 32).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

function imgFor(slug: string): string {
  const p = path.join(process.cwd(), "public", "images", "products", `${slug}.jpg`);
  return fs.existsSync(p) ? `/images/products/${slug}.jpg` : `/api/img/${slug}`;
}

interface ProdSeed {
  slug: string;
  cat: string;
  name: string;
  en: string;
  desc: string;
  descEn: string;
  price: number;
  cost: number;
  ing: string;
  allergens: string;
  spicy: number;
  veg: boolean;
  best: boolean;
  rec: boolean;
  pop: number;
  protein: "beef" | "pork" | "chicken" | "seafood" | "none";
  kind: "meat" | "seafood" | "veg" | "hotpot" | "side" | "drink" | "dessert";
}

const PRODUCTS: ProdSeed[] = [
  { slug: "lau-bo", cat: "hotpot", name: "Lẩu bò", en: "Beef Hotpot", desc: "Nước dùng xương hầm 8 tiếng, bò thái mỏng, rau tươi.", descEn: "8-hour bone broth with thin-sliced beef and fresh greens.", price: 169000, cost: 56000, ing: "Bò, xương ống, hành tây, cà chua, rau cải", allergens: "", spicy: 0, veg: false, best: true, rec: true, pop: 90, protein: "beef", kind: "hotpot" },
  { slug: "lau-hai-san", cat: "hotpot", name: "Lẩu hải sản", en: "Seafood Hotpot", desc: "Tôm, mực, nghêu trong nước dùng ngọt thanh.", descEn: "Shrimp, squid and clams in a clear sweet broth.", price: 179000, cost: 66000, ing: "Tôm, mực, nghêu, cà chua, thì là", allergens: "Hải sản có vỏ", spicy: 0, veg: false, best: false, rec: true, pop: 70, protein: "seafood", kind: "hotpot" },
  { slug: "lau-nam", cat: "hotpot", name: "Lẩu nấm", en: "Mushroom Hotpot", desc: "Nhiều loại nấm tươi, nước dùng chay thanh ngọt.", descEn: "Assorted fresh mushrooms in a light vegetarian broth.", price: 149000, cost: 42000, ing: "Nấm hương, nấm đùi gà, nấm kim châm, ngô, cà rốt", allergens: "", spicy: 0, veg: true, best: false, rec: true, pop: 65, protein: "none", kind: "hotpot" },
  { slug: "lau-cay", cat: "hotpot", name: "Lẩu cay Tứ Xuyên", en: "Spicy Sichuan Hotpot", desc: "Nước dùng cay tê đặc trưng, bò và đậu hũ.", descEn: "Numbing-spicy Sichuan broth with beef and tofu.", price: 165000, cost: 58000, ing: "Ớt, tiêu Tứ Xuyên, bò, đậu hũ, rau", allergens: "Đậu nành", spicy: 3, veg: false, best: false, rec: false, pop: 55, protein: "beef", kind: "hotpot" },
  { slug: "lau-kim-chi", cat: "hotpot", name: "Lẩu kim chi", en: "Korean Kimchi Hotpot", desc: "Kim chi lên men, thịt ba chỉ, đậu hũ non.", descEn: "Fermented kimchi, pork belly and soft tofu.", price: 159000, cost: 49000, ing: "Kim chi, ba chỉ heo, đậu hũ, hành", allergens: "Đậu nành", spicy: 2, veg: false, best: true, rec: true, pop: 88, protein: "pork", kind: "hotpot" },
  { slug: "lau-tom-yum", cat: "hotpot", name: "Lẩu Tom Yum", en: "Tom Yum Hotpot", desc: "Chua cay kiểu Thái với tôm và sả.", descEn: "Thai hot-and-sour broth with prawns and lemongrass.", price: 169000, cost: 62000, ing: "Tôm, sả, lá chanh, nấm, ớt", allergens: "Hải sản có vỏ", spicy: 2, veg: false, best: false, rec: false, pop: 60, protein: "seafood", kind: "hotpot" },
  { slug: "ba-chi-bo-my", cat: "bbq-meat", name: "Ba chỉ bò Mỹ", en: "US Beef Belly", desc: "Ba chỉ bò Mỹ thái lát, béo mềm khi nướng.", descEn: "Sliced US beef belly, rich and tender when grilled.", price: 129000, cost: 43000, ing: "Ba chỉ bò Mỹ, muối tiêu", allergens: "", spicy: 0, veg: false, best: true, rec: true, pop: 100, protein: "beef", kind: "meat" },
  { slug: "bo-bulgogi", cat: "bbq-meat", name: "Bò sốt Bulgogi", en: "Beef Bulgogi", desc: "Bò ướp sốt Bulgogi ngọt mặn kiểu Hàn.", descEn: "Beef marinated in sweet-savory Korean bulgogi sauce.", price: 149000, cost: 48000, ing: "Bò, nước tương, lê, tỏi, mè", allergens: "Mè, đậu nành", spicy: 0, veg: false, best: true, rec: true, pop: 95, protein: "beef", kind: "meat" },
  { slug: "ba-chi-heo", cat: "bbq-meat", name: "Ba chỉ heo", en: "Pork Belly", desc: "Ba chỉ heo nướng giòn, ăn kèm xà lách.", descEn: "Crispy grilled pork belly served with lettuce.", price: 99000, cost: 34000, ing: "Ba chỉ heo, muối", allergens: "", spicy: 0, veg: false, best: true, rec: true, pop: 92, protein: "pork", kind: "meat" },
  { slug: "suon-bo", cat: "bbq-meat", name: "Sườn bò", en: "Beef Short Ribs", desc: "Sườn bò cắt kiểu LA (galbi), ướp sẵn.", descEn: "LA-cut galbi short ribs, pre-marinated.", price: 189000, cost: 81000, ing: "Sườn bò, sốt galbi, lê", allergens: "Mè, đậu nành", spicy: 0, veg: false, best: true, rec: true, pop: 85, protein: "beef", kind: "meat" }, // Food cost ~42.8% -> triggers Financial Guard red alert!
  { slug: "nam-bo", cat: "bbq-meat", name: "Nạm bò", en: "Beef Brisket", desc: "Nạm bò mềm, thơm, nướng hoặc nhúng lẩu.", descEn: "Tender beef brisket for grilling or hotpot.", price: 139000, cost: 48000, ing: "Nạm bò, tiêu", allergens: "", spicy: 0, veg: false, best: false, rec: false, pop: 60, protein: "beef", kind: "meat" },
  { slug: "dui-ga", cat: "bbq-meat", name: "Đùi gà nướng", en: "Chicken Thigh", desc: "Đùi gà lóc xương ướp mật ong.", descEn: "Boneless chicken thigh in honey marinade.", price: 89000, cost: 28000, ing: "Đùi gà, mật ong, tỏi", allergens: "", spicy: 0, veg: false, best: false, rec: false, pop: 58, protein: "chicken", kind: "meat" },
  { slug: "tom-nuong", cat: "bbq-seafood", name: "Tôm nướng", en: "Grilled Shrimp", desc: "Tôm sú tươi nướng bơ tỏi.", descEn: "Fresh tiger prawns grilled with garlic butter.", price: 119000, cost: 43000, ing: "Tôm sú, bơ, tỏi", allergens: "Hải sản có vỏ, sữa", spicy: 0, veg: false, best: true, rec: true, pop: 80, protein: "seafood", kind: "seafood" },
  { slug: "muc-nuong", cat: "bbq-seafood", name: "Mực nướng", en: "Grilled Squid", desc: "Mực ống nướng sa tế nhẹ.", descEn: "Squid grilled with mild satay.", price: 109000, cost: 38000, ing: "Mực ống, sa tế", allergens: "Hải sản có vỏ", spicy: 1, veg: false, best: false, rec: false, pop: 66, protein: "seafood", kind: "seafood" },
  { slug: "bach-tuoc", cat: "bbq-seafood", name: "Bạch tuộc nướng", en: "Grilled Octopus", desc: "Bạch tuộc giòn sần sật, sốt cay ngọt.", descEn: "Chewy octopus with sweet chili glaze.", price: 125000, cost: 51000, ing: "Bạch tuộc, ớt, mật ong", allergens: "Hải sản có vỏ", spicy: 2, veg: false, best: false, rec: false, pop: 50, protein: "seafood", kind: "seafood" }, // Food cost 40.8%
  { slug: "kimchi", cat: "side", name: "Kim chi", en: "Kimchi", desc: "Kim chi cải thảo truyền thống.", descEn: "Traditional napa cabbage kimchi.", price: 29000, cost: 7500, ing: "Cải thảo, ớt bột, tỏi", allergens: "", spicy: 1, veg: true, best: false, rec: false, pop: 70, protein: "none", kind: "side" },
  { slug: "khoai-tay-chien", cat: "side", name: "Khoai tây chiên", en: "French Fries", desc: "Khoai tây chiên vàng giòn.", descEn: "Golden crispy fries.", price: 45000, cost: 12000, ing: "Khoai tây, muối", allergens: "", spicy: 0, veg: true, best: false, rec: false, pop: 62, protein: "none", kind: "side" },
  { slug: "com-chien-kim-chi", cat: "side", name: "Cơm chiên kim chi", en: "Kimchi Fried Rice", desc: "Cơm chiên kim chi với trứng.", descEn: "Kimchi fried rice topped with egg.", price: 59000, cost: 16500, ing: "Cơm, kim chi, trứng, hành", allergens: "Trứng", spicy: 1, veg: false, best: true, rec: false, pop: 84, protein: "none", kind: "side" },
  { slug: "com-nam", cat: "side", name: "Cơm nắm Hàn Quốc", en: "Korean Rice Balls", desc: "Cơm nắm rong biển nhân cá ngừ.", descEn: "Seaweed rice balls with tuna filling.", price: 39000, cost: 11000, ing: "Cơm, rong biển, cá ngừ", allergens: "Cá", spicy: 0, veg: false, best: false, rec: false, pop: 40, protein: "seafood", kind: "side" },
  { slug: "salad", cat: "side", name: "Salad", en: "Salad", desc: "Salad rau củ sốt mè rang.", descEn: "Fresh salad with roasted sesame dressing.", price: 45000, cost: 12000, ing: "Xà lách, cà chua, dưa leo, sốt mè", allergens: "Mè", spicy: 0, veg: true, best: false, rec: false, pop: 45, protein: "none", kind: "side" },
  { slug: "bap-pho-mai", cat: "side", name: "Bắp phô mai", en: "Cheese Corn", desc: "Bắp ngọt phủ phô mai mozzarella nướng.", descEn: "Sweet corn baked with mozzarella.", price: 49000, cost: 13000, ing: "Bắp, phô mai, bơ", allergens: "Sữa", spicy: 0, veg: true, best: false, rec: true, pop: 72, protein: "none", kind: "side" }, // High-margin upsell!
  { slug: "trung-hap", cat: "side", name: "Trứng hấp", en: "Steamed Egg", desc: "Trứng hấp kiểu Hàn mềm mịn.", descEn: "Fluffy Korean-style steamed egg.", price: 39000, cost: 10500, ing: "Trứng, hành lá", allergens: "Trứng", spicy: 0, veg: false, best: false, rec: false, pop: 55, protein: "none", kind: "side" },
  { slug: "rau-nam", cat: "side", name: "Rau nấm tổng hợp", en: "Mixed Veggies & Mushrooms", desc: "Rau cải, nấm, bắp non, đậu hũ cho lẩu và nướng.", descEn: "Greens, mushrooms, baby corn and tofu for hotpot or grill.", price: 49000, cost: 15000, ing: "Cải, nấm, bắp non, đậu hũ", allergens: "Đậu nành", spicy: 0, veg: true, best: true, rec: true, pop: 96, protein: "none", kind: "veg" },
  { slug: "coca", cat: "soft-drinks", name: "Coca-Cola", en: "Coca-Cola", desc: "Lon 330ml, phục vụ kèm ly đá.", descEn: "330ml can, served with an iced glass.", price: 20000, cost: 8000, ing: "Nước ngọt có gas", allergens: "", spicy: 0, veg: true, best: false, rec: false, pop: 75, protein: "none", kind: "drink" },
  { slug: "sprite", cat: "soft-drinks", name: "Sprite", en: "Sprite", desc: "Lon 330ml, phục vụ kèm ly đá.", descEn: "330ml can, served with an iced glass.", price: 20000, cost: 8000, ing: "Nước ngọt có gas", allergens: "", spicy: 0, veg: true, best: false, rec: false, pop: 50, protein: "none", kind: "drink" },
  { slug: "nuoc-cam", cat: "juice-tea", name: "Nước ép cam", en: "Fresh Orange Juice", desc: "Cam vắt tươi không đường.", descEn: "Freshly squeezed, no added sugar.", price: 39000, cost: 11000, ing: "Cam", allergens: "", spicy: 0, veg: true, best: false, rec: false, pop: 48, protein: "none", kind: "drink" },
  { slug: "tra-dao", cat: "juice-tea", name: "Trà đào", en: "Peach Tea", desc: "Trà đào cam sả mát lạnh.", descEn: "Iced peach tea with orange and lemongrass.", price: 35000, cost: 7500, ing: "Trà, đào, cam, sả", allergens: "", spicy: 0, veg: true, best: true, rec: true, pop: 89, protein: "none", kind: "drink" }, // Star upsell (78% margin)!
  { slug: "tra-hoa-cuc", cat: "juice-tea", name: "Trà hoa cúc", en: "Chamomile Tea", desc: "Trà hoa cúc mật ong thanh nhiệt.", descEn: "Chamomile and honey tea.", price: 29000, cost: 6500, ing: "Hoa cúc, mật ong", allergens: "", spicy: 0, veg: true, best: false, rec: false, pop: 30, protein: "none", kind: "drink" },
  { slug: "bia-tiger", cat: "beer", name: "Bia Tiger", en: "Tiger Beer", desc: "Bia lon 330ml, rót ly lạnh.", descEn: "330ml can, poured into a chilled glass.", price: 35000, cost: 16500, ing: "Bia", allergens: "Lúa mạch", spicy: 0, veg: true, best: false, rec: false, pop: 68, protein: "none", kind: "drink" },
  { slug: "bia-heineken", cat: "beer", name: "Bia Heineken", en: "Heineken", desc: "Bia lon 330ml, rót ly lạnh.", descEn: "330ml can, poured into a chilled glass.", price: 40000, cost: 19000, ing: "Bia", allergens: "Lúa mạch", spicy: 0, veg: true, best: false, rec: false, pop: 64, protein: "none", kind: "drink" },
  { slug: "kem-dua", cat: "dessert", name: "Kem dừa", en: "Coconut Ice Cream", desc: "Kem dừa béo mát, topping đậu phộng.", descEn: "Creamy coconut ice cream with peanuts.", price: 39000, cost: 10500, ing: "Dừa, sữa, đậu phộng", allergens: "Đậu phộng, sữa", spicy: 0, veg: true, best: false, rec: false, pop: 42, protein: "none", kind: "dessert" },
  { slug: "banh-flan", cat: "dessert", name: "Bánh flan", en: "Caramel Flan", desc: "Bánh flan caramel mềm mịn.", descEn: "Silky caramel flan.", price: 29000, cost: 8000, ing: "Trứng, sữa, caramel", allergens: "Trứng, sữa", spicy: 0, veg: false, best: false, rec: false, pop: 35, protein: "none", kind: "dessert" },
];

const CATS = [
  { slug: "hotpot", group: "hotpot", name: "Lẩu", en: "Hot Pot", order: 1 },
  { slug: "bbq-meat", group: "bbq", name: "Thịt nướng", en: "BBQ Meats", order: 2 },
  { slug: "bbq-seafood", group: "bbq", name: "Hải sản nướng", en: "BBQ Seafood", order: 3 },
  { slug: "side", group: "side", name: "Món ăn kèm", en: "Side Dishes", order: 4 },
  { slug: "soft-drinks", group: "drink", name: "Nước ngọt", en: "Soft Drinks", order: 5 },
  { slug: "juice-tea", group: "drink", name: "Nước ép & Trà", en: "Juice & Tea", order: 6 },
  { slug: "beer", group: "drink", name: "Bia", en: "Beer", order: 7 },
  { slug: "dessert", group: "drink", name: "Tráng miệng", en: "Desserts", order: 8 },
  { slug: "combo", group: "combo", name: "Combo & Set", en: "Combo & Set", order: 9 },
];

const COMBOS = [
  { slug: "combo-cap-doi", name: "Combo Cặp Đôi", en: "Couple Combo", serves: 2, price: 449000, veg: false, items: [["ba-chi-bo-my", 1], ["ba-chi-heo", 1], ["lau-kim-chi", 1], ["rau-nam", 1], ["tra-dao", 2]] as [string, number][] },
  { slug: "combo-ban-be", name: "Combo Bạn Bè", en: "Friends Combo", serves: 4, price: 729000, veg: false, items: [["suon-bo", 1], ["bo-bulgogi", 1], ["tom-nuong", 1], ["lau-hai-san", 1], ["rau-nam", 2], ["coca", 4]] as [string, number][] },
  { slug: "combo-gia-dinh", name: "Combo Gia Đình", en: "Family Combo", serves: 6, price: 1090000, veg: false, items: [["suon-bo", 1], ["ba-chi-bo-my", 1], ["ba-chi-heo", 2], ["tom-nuong", 1], ["muc-nuong", 1], ["lau-bo", 1], ["rau-nam", 2], ["coca", 6]] as [string, number][] },
  { slug: "combo-chay", name: "Combo Chay", en: "Vegetarian Combo", serves: 2, price: 359000, veg: true, items: [["lau-nam", 1], ["rau-nam", 2], ["salad", 1], ["bap-pho-mai", 1], ["tra-hoa-cuc", 2]] as [string, number][] },
  { slug: "combo-bbq-party", name: "Combo BBQ Party", en: "BBQ Party Combo", serves: 4, price: 679000, veg: false, items: [["ba-chi-bo-my", 1], ["suon-bo", 1], ["ba-chi-heo", 1], ["dui-ga", 1], ["muc-nuong", 1], ["kimchi", 1], ["com-chien-kim-chi", 1], ["coca", 4]] as [string, number][] },
];

function mulberry32(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export async function seedDatabase(q: QueryClient): Promise<void> {
  const existing = await q.one<{ n: string }>("SELECT count(*)::text AS n FROM restaurants");
  if (Number(existing?.n ?? 0) > 0) {
    await ensureTenant2Catalog(q);
    await ensureStaffProfiles(q);
    return;
  }

  // 1. Subscription Plans
  await q.query(
    `INSERT INTO subscription_plans(code,name,name_en,price_monthly,max_branches,max_staff,ai_quota_monthly,token_budget_usd,enabled_features_json) VALUES
    ('starter','Gói Cơ Bản (Starter)','Starter Plan',399000,1,5,500,3.50,$1::jsonb),
    ('growth','Gói Tăng Trưởng (Growth)','Growth Plan',899000,2,20,2500,9.00,$2::jsonb),
    ('chain_pro','Gói Chuỗi (Chain Pro)','Chain Pro Plan',1990000,999,999,10000,28.00,$3::jsonb)`,
    [
      JSON.stringify(["qr_menu", "mia_upsell", "basic_breakeven"]),
      JSON.stringify(["qr_menu", "mia_upsell", "basic_breakeven", "menu_engineering", "sop_copilot", "quick_bom_inventory", "pnl_simulator"]),
      JSON.stringify(["qr_menu", "mia_upsell", "basic_breakeven", "menu_engineering", "sop_copilot", "quick_bom_inventory", "pnl_simulator", "shift_optimizer", "crm_sentiment", "multi_branch_compare"]),
    ],
  );
  const plans = await q.query<{ id: number; code: string; price_monthly: number }>("SELECT id,code,price_monthly FROM subscription_plans");
  const planByCode = new Map(plans.map((p) => [p.code, p]));

  // 2. Two Tenant Restaurants
  const r1 = await q.one<{ id: number }>(
    `INSERT INTO restaurants(slug,name,model_type,food_cost_target,fixed_monthly_cost,initial_capex,staff_monthly_budget,marketing_pct,reserve_fund,branch_count,seats_count)
     VALUES('lua-hong-thu-duc','Lửa Hồng Hotpot & BBQ (CS1 Thủ Đức)','hotpot_bbq',35.0,45000000,650000000,38000000,5.0,180000000,2,48) RETURNING id`,
  );
  const r2 = await q.one<{ id: number }>(
    `INSERT INTO restaurants(slug,name,model_type,food_cost_target,fixed_monthly_cost,initial_capex,staff_monthly_budget,marketing_pct,reserve_fund,branch_count,seats_count)
     VALUES('pho-dem-binh-thanh','Quán Nướng Phố Đêm (Bình Thạnh)','casual',38.0,28000000,350000000,22000000,6.0,90000000,1,32) RETURNING id`,
  );
  const rid1 = Number(r1!.id);
  const rid2 = Number(r2!.id);

  // 3. Users (4-Tier RBAC)
  const usersSeed: [string, string, string, string, number, number, number][] = [
    ["Super Admin SaaS", "superadmin@demo.local", "super_admin", "super123", rid1, 0, 0],
    ["Chủ quán Lửa Hồng", "admin@demo.local", "admin", "admin123", rid1, 0, 0],
    ["Chủ quán Phố Đêm", "owner2@demo.local", "tenant_admin", "owner123", rid2, 0, 0],
    ["Nhân viên Phục vụ", "staff@demo.local", "staff", "staff123", rid1, 0, 0],
    ["Khách Hàng Thân Thiết", "customer@demo.local", "customer", "customer123", rid1, 140, 3],
  ];
  const userIds: Record<string, number> = {};
  for (const [name, email, role, pw, rid, pts, stamps] of usersSeed) {
    const u = await q.one<{ id: number }>(
      `INSERT INTO users(name,email,role,password_hash,restaurant_id,loyalty_points,loyalty_stamps) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [name, email, role, hashSeedPw(pw), rid, pts, stamps],
    );
    userIds[email] = Number(u!.id);
  }
  await q.query("UPDATE restaurants SET owner_id=$1 WHERE id=$2", [userIds["admin@demo.local"], rid1]);
  await q.query("UPDATE restaurants SET owner_id=$1 WHERE id=$2", [userIds["owner2@demo.local"], rid2]);

  // 4. Subscriptions & Billing Invoices
  const chainPlan = planByCode.get("chain_pro")!;
  const starterPlan = planByCode.get("starter")!;
  await q.query(
    `INSERT INTO subscriptions(restaurant_id,plan_id,status,billing_cycle_months,start_date,end_date,ai_used_count,granted_by_super_admin)
     VALUES ($1,$2,'active',1,now() - interval '12 days', now() + interval '18 days', 428, false),
            ($3,$4,'active',1,now() - interval '20 days', now() + interval '10 days', 195, true)`,
    [rid1, chainPlan.id, rid2, starterPlan.id],
  );
  await q.query(
    `INSERT INTO billing_invoices(restaurant_id,plan_id,amount,cycle_months,is_demo_mode,invoice_code,note,created_at) VALUES
     ($1,$2,$3,1,true,'INV-DEMO-20261118-001','Nâng cấp Gói Chuỗi (Demo Sandbox)', now() - interval '12 days'),
     ($4,$5,$6,1,true,'INV-DEMO-20261110-002','Kích hoạt Gói Cơ Bản (Super Admin cấp)', now() - interval '20 days')`,
    [rid1, chainPlan.id, chainPlan.price_monthly, rid2, starterPlan.id, starterPlan.price_monthly],
  );

  // 5. AI Usage Logs (Demonstrates ~79% Platform Gross Margin for Super Admin)
  const aiTools: [number, string, string, number, number, number][] = [
    [rid1, "mia_upsell", "gemini-2.5-flash", 1420, 380, 0.00042],
    [rid1, "menu_engineering", "gemini-2.5-flash", 2100, 620, 0.00068],
    [rid1, "quick_bom", "gemini-2.5-flash", 1850, 740, 0.00071],
    [rid1, "sop_copilot", "gemini-2.5-flash", 1100, 410, 0.00039],
    [rid1, "pnl_simulator", "rule-engine", 800, 320, 0.00024],
    [rid1, "shift_optimizer", "rule-engine", 960, 290, 0.00027],
    [rid2, "mia_upsell", "gemini-2.5-flash", 980, 260, 0.00031],
  ];
  for (let day = 0; day < 12; day++) {
    for (const [rid, tool, prov, pt, ct, cost] of aiTools) {
      await q.query(
        `INSERT INTO ai_usage_logs(restaurant_id,tool_name,provider,prompt_tokens,completion_tokens,estimated_cost_usd,created_at)
         VALUES($1,$2,$3,$4,$5,$6, now() - ($7 || ' days')::interval)`,
        [rid, tool, prov, pt, ct, cost, day],
      );
    }
  }

  // 6. Tables for Restaurant 1 & 2
  const tableIds1: number[] = [];
  for (let i = 1; i <= 10; i++) {
    const num = `T${String(i).padStart(2, "0")}`;
    const pin = String(100000 + i * 7919).slice(0, 6);
    const t = await q.one<{ id: number }>(
      `INSERT INTO tables(restaurant_id,table_number,capacity,qr_key,pin) VALUES($1,$2,$3,$4,$5) RETURNING id`,
      [rid1, num, i <= 4 ? 4 : i <= 8 ? 6 : 10, crypto.randomBytes(4).toString("hex"), pin],
    );
    tableIds1.push(Number(t!.id));
  }
  await q.query(
    `INSERT INTO tables(restaurant_id,table_number,capacity,qr_key,pin) VALUES($1,'T01',4,'demo1','111111'),($1,'T02',6,'demo2','222222')`,
    [rid2],
  );

  // 7. Categories & Products for Restaurant 1
  const catMap = new Map<string, number>();
  for (const c of CATS) {
    const row = await q.one<{ id: number }>(
      `INSERT INTO categories(restaurant_id,slug,group_key,name,name_en,sort_order) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [rid1, c.slug, c.group, c.name, c.en, c.order],
    );
    catMap.set(c.slug, Number(row!.id));
  }

  const prodMap = new Map<string, { id: number; price: number; cost: number; group: string; name: string }>();
  for (const p of PRODUCTS) {
    const catId = catMap.get(p.cat)!;
    const row = await q.one<{ id: number }>(
      `INSERT INTO products(restaurant_id,category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,allergens,spicy_level,is_vegetarian,is_best_seller,is_recommended,popularity,protein,kind,cost_price,cost_is_demo)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,false) RETURNING id`,
      [rid1, catId, p.slug, p.name, p.en, p.desc, p.descEn, imgFor(p.slug), p.price, p.ing, p.allergens, p.spicy, p.veg, p.best, p.rec, p.pop, p.protein, p.kind, p.cost],
    );
    const catObj = CATS.find((x) => x.slug === p.cat)!;
    prodMap.set(p.slug, { id: Number(row!.id), price: p.price, cost: p.cost, group: catObj.group, name: p.name });
  }

  // Combos for Restaurant 1
  const comboMap = new Map<string, number>();
  for (const c of COMBOS) {
    const parts = c.items.map(([s, n]) => `${n}× ${prodMap.get(s)!.name}`).join(", ");
    const row = await q.one<{ id: number }>(
      `INSERT INTO products(restaurant_id,category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,spicy_level,is_vegetarian,is_best_seller,is_recommended,popularity,protein,kind,serves,cost_is_demo)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,0,$11,$12,true,80,'none','combo',$13,false) RETURNING id`,
      [rid1, catMap.get("combo")!, c.slug, c.name, c.en, `Set tiết kiệm cho ${c.serves} người.`, `Value set for ${c.serves} guests.`, imgFor(c.slug), c.price, parts, c.veg, c.slug === "combo-ban-be", c.serves],
    );
    const cid = Number(row!.id);
    comboMap.set(c.slug, cid);
    for (const [s, qty] of c.items) {
      await q.query("INSERT INTO combo_items(combo_id,product_id,quantity) VALUES($1,$2,$3)", [cid, prodMap.get(s)!.id, qty]);
    }
  }

  // Minimal real catalog for Restaurant 2 (Multi-tenant isolation demo)
  const cat2 = await q.one<{ id: number }>(
    `INSERT INTO categories(restaurant_id,slug,group_key,name,name_en,sort_order) VALUES($1,'bbq-meat','bbq','Thịt nướng Phố Đêm','Night BBQ',1) RETURNING id`,
    [rid2],
  );
  await q.query(
    `INSERT INTO products(restaurant_id,category_id,slug,name,name_en,description,image_url,price,ingredients,is_best_seller,is_recommended,popularity,protein,kind,cost_price)
     VALUES ($1,$2,'ba-chi-nuong-pho-dem','Ba chỉ nướng ngũ vị','Five-Spice Pork Belly','Thịt ba chỉ ướp ngũ vị nướng than hoa',$3,89000,'Ba chỉ heo, ngũ vị hương, mật ong',true,true,90,'pork','meat',31000),
            ($1,$2,'bo-nuong-la-lot','Bò cuốn lá lốt','Grilled Beef in Betel Leaf','Đặc sản nướng thơm lừng',$3,109000,'Thịt bò xay, lá lốt, đậu phộng',true,false,80,'beef','meat',39000)`,
    [rid2, cat2!.id, imgFor("ba-chi-heo")],
  );

  // 8. Promotions
  await q.query(
    `INSERT INTO promotions(restaurant_id,name,name_en,description,code,discount_type,discount_value,min_order,start_date,end_date) VALUES
     ($1,'Giảm 10% hoá đơn từ 500.000₫','10% off orders over 500,000₫','Tự động áp dụng.',NULL,'percent',10,500000,CURRENT_DATE - 30,CURRENT_DATE + 90),
     ($1,'Mã WELCOME50','Voucher WELCOME50','Giảm 50.000₫ cho hoá đơn từ 300.000₫.','WELCOME50','fixed',50000,300000,CURRENT_DATE - 30,CURRENT_DATE + 90),
     ($1,'Mã HOTPOT15','Voucher HOTPOT15','Giảm 15% cho hoá đơn từ 400.000₫.','HOTPOT15','percent',15,400000,CURRENT_DATE - 30,CURRENT_DATE + 90)`,
    [rid1],
  );

  // 9. Sample BOM Recipes (for key items — leaving several without BOM so AI Quick-BOM Generator works live!)
  const bomSeed: [string, string, string, number, number][] = [
    ["ba-chi-bo-my", "Thịt ba chỉ bò Mỹ nhập khẩu", "gram", 200, 195],
    ["ba-chi-bo-my", "Gia vị muối tiêu & sốt chấm", "gram", 30, 130],
    ["lau-bo", "Xương ống bò hầm", "gram", 350, 55],
    ["lau-bo", "Thịt bò thăn thái lát", "gram", 150, 210],
    ["lau-bo", "Rau cải & gia vị lẩu", "gram", 200, 28],
    ["lau-kim-chi", "Kim chi cải thảo lên men", "gram", 220, 45],
    ["lau-kim-chi", "Ba chỉ heo & đậu hũ non", "gram", 220, 145],
    ["suon-bo", "Sườn bò LA Galbi", "gram", 280, 265],
    ["suon-bo", "Sốt ướp Galbi lê Hàn", "gram", 60, 110],
    ["tra-dao", "Cốt trà đen & đào miếng", "ml", 250, 22],
    ["tra-dao", "Sả, cam vàng & đường phèn", "gram", 45, 45],
    ["bap-pho-mai", "Bắp Mỹ ngọt tách hạt", "gram", 140, 38],
    ["bap-pho-mai", "Phô mai Mozzarella & bơ", "gram", 50, 155],
  ];
  for (const [slug, ing, unit, qty, unitCost] of bomSeed) {
    const prod = prodMap.get(slug);
    if (prod) {
      await q.query(
        `INSERT INTO recipes_bom(restaurant_id,menu_item_id,ingredient_name,unit,unit_qty,unit_cost,is_ai_generated) VALUES($1,$2,$3,$4,$5,$6,false)`,
        [rid1, prod.id, ing, unit, qty, unitCost],
      );
    }
  }

  // 10. Inventory Logs (Actual vs Theoretical BOM + Sunk Cost Saved)
  const invSeed: [string, string, number, number, number, number, number, number, number, number][] = [
    ["Ba chỉ bò Mỹ nhập khẩu", "kg", 12.0, 18.0, 21.5, 8.1, 195000, 78000, 780000, 0],
    ["Sườn bò LA Galbi", "kg", 8.0, 10.0, 11.2, 6.2, 265000, 159000, 530000, 0],
    ["Tôm sú tươi sống", "kg", 6.5, 8.0, 9.8, 4.4, 240000, 72000, 1200000, 1],
    ["Rau nấm tổng hợp tươi", "kg", 15.0, 12.0, 18.4, 8.2, 42000, 16800, 672000, 1],
    ["Bạch tuộc tươi", "kg", 5.0, 6.0, 6.5, 3.8, 210000, 147000, 420000, 2],
    ["Ba chỉ heo", "kg", 10.0, 14.0, 17.2, 6.6, 135000, 27000, 540000, 2],
    ["Nấm kim châm & đùi gà", "kg", 9.0, 8.0, 11.6, 5.1, 68000, 20400, 408000, 3],
    ["Kim chi cải thảo", "kg", 14.0, 10.0, 15.8, 8.1, 45000, 4500, 225000, 4],
  ];
  for (const [ing, unit, open, buy, theo, close, ucost, waste, saved, daysAgo] of invSeed) {
    await q.query(
      `INSERT INTO inventory_logs(restaurant_id,ingredient_name,unit,opening_stock,purchased_qty,theoretical_used_qty,closing_stock,unit_cost,wasted_cost,saved_cost,log_date)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,CURRENT_DATE - $11::int)`,
      [rid1, ing, unit, open, buy, theo, close, ucost, waste, saved, daysAgo],
    );
  }

  // 11. Historical Orders (30 days real-model data + Today's orders + AI Upsell attribution!)
  const rnd = mulberry32(42);
  const allSingle = Array.from(prodMap.entries()).map(([slug, v]) => ({ slug, ...v }));
  const upsellPool = [prodMap.get("tra-dao")!, prodMap.get("bap-pho-mai")!, prodMap.get("ba-chi-bo-my")!, prodMap.get("kem-dua")!];

  // Generate 75 realistic orders over past 29 days + 7 completed orders today so Live Break-even & AI Gauges are vibrant!
  for (let i = 0; i < 82; i++) {
    const isToday = i >= 75;
    const daysAgo = isToday ? 0 : 1 + Math.floor(rnd() * 28);
    const hour = isToday ? 11 + Math.floor(rnd() * 8) : [11, 12, 13, 18, 19, 20, 21, 14, 15][Math.floor(rnd() * 9)];
    const createdAt = new Date(Date.now() - daysAgo * 86400_000);
    createdAt.setHours(hour, Math.floor(rnd() * 55), 0, 0);

    const itemCount = 3 + Math.floor(rnd() * 4);
    const chosen: { id: number; name: string; group: string; price: number; cost: number; qty: number; ai: boolean }[] = [];
    for (let k = 0; k < itemCount; k++) {
      const p = allSingle[Math.floor(rnd() * allSingle.length)];
      chosen.push({ id: p.id, name: p.name, group: p.group, price: p.price, cost: p.cost, qty: 1, ai: false });
    }
    // ~45% of orders include an AI-suggested Upsell item!
    let aiUpsellAmt = 0;
    if (rnd() < 0.45) {
      const up = upsellPool[Math.floor(rnd() * upsellPool.length)];
      const qty = up.group === "drink" ? 2 : 1;
      chosen.push({ id: up.id, name: up.name, group: up.group, price: up.price, cost: up.cost, qty, ai: true });
      aiUpsellAmt += up.price * qty;
    }

    const sub = chosen.reduce((s, x) => s + x.price * x.qty, 0);
    const totals = computeTotals(sub, sub >= 500000 ? Math.round(sub * 0.1) : 0);
    const ordId = `ORD-${String(1000 + i)}`;
    const tableId = tableIds1[Math.floor(rnd() * tableIds1.length)];
    const custId = i % 5 === 0 ? userIds["customer@demo.local"] : null;

    await q.query(
      `INSERT INTO orders(id,restaurant_id,table_id,customer_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,ai_upsell_amount,is_demo,created_at,updated_at)
       VALUES($1,$2,$3,$4,$5,$6,'completed',$7,$8,$9,$10,$11,$12,false,$13,$13)`,
      [ordId, rid1, tableId, custId, `seed-sess-${i}`, 2 + Math.floor(rnd() * 4), totals.subtotal, totals.discount, totals.serviceCharge, totals.tax, totals.total, aiUpsellAmt, createdAt.toISOString()],
    );
    for (const c of chosen) {
      await q.query(
        `INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,unit_cost,is_ai_upsell) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [ordId, c.id, c.name, c.group, c.qty, c.price, c.cost, c.ai],
      );
    }

    // Selection timing for KPIs (Mia vs non-Mia)
    const usedMia = aiUpsellAmt > 0 || rnd() < 0.4;
    const secs = usedMia ? 95 + Math.floor(rnd() * 80) : 210 + Math.floor(rnd() * 140);
    await q.query(
      `INSERT INTO selection_timings(restaurant_id,guest_session_id,table_id,started_at,ordered_at,seconds,used_mia,is_demo)
       VALUES($1,$2,$3,$4,$5,$6,$7,false)`,
      [rid1, `seed-sess-${i}`, tableId, new Date(createdAt.getTime() - secs * 1000).toISOString(), createdAt.toISOString(), secs, usedMia],
    );
  }

  // Two active orders right now for Staff screen
  const activeTotals = computeTotals(486000, 0);
  await q.query(
    `INSERT INTO orders(id,restaurant_id,table_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,ai_upsell_amount,is_demo,created_at,updated_at)
     VALUES ('ORD-LIVE-01',$1,$2,'live-t03',4,'preparing',$3,$4,$5,$6,$7,35000,false,now() - interval '12 minutes',now()),
            ('ORD-LIVE-02',$1,$8,'live-t05',2,'pending',$3,$4,$5,$6,$7,49000,false,now() - interval '4 minutes',now())`,
    [rid1, tableIds1[2], activeTotals.subtotal, activeTotals.discount, activeTotals.serviceCharge, activeTotals.tax, activeTotals.total, tableIds1[4]],
  );
  const beef = prodMap.get("ba-chi-bo-my")!;
  const hot = prodMap.get("lau-kim-chi")!;
  const tea = prodMap.get("tra-dao")!;
  await q.query(
    `INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,unit_cost,is_ai_upsell) VALUES
     ('ORD-LIVE-01',$1,$2,$3,2,$4,$5,false),('ORD-LIVE-01',$6,$7,$8,1,$9,$10,false),('ORD-LIVE-01',$11,$12,$13,1,$14,$15,true),
     ('ORD-LIVE-02',$1,$2,$3,2,$4,$5,false),('ORD-LIVE-02',$6,$7,$8,1,$9,$10,false)`,
    [beef.id, beef.name, beef.group, beef.price, beef.cost, hot.id, hot.name, hot.group, hot.price, hot.cost, tea.id, tea.name, tea.group, tea.price, tea.cost],
  );

  // Service requests
  await q.query(
    `INSERT INTO service_requests(id,restaurant_id,table_id,request_type,status,assigned_staff_id,created_at,accepted_at,completed_at) VALUES
     ('SR-101',$1,$2,'grill_replacement','completed',$3,now() - interval '2 hours',now() - interval '118 minutes',now() - interval '114 minutes'),
     ('SR-102',$1,$4,'grill_replacement','new',NULL,now() - interval '2 minutes',NULL,NULL)`,
    [rid1, tableIds1[1], userIds["staff@demo.local"], tableIds1[4]],
  );

  // 12. Staff Shifts
  const shiftsSeed: [string, string, string, number, number][] = [
    ["Minh Tuấn (Bếp chính)", "kitchen", "10:00–14:00 (Trưa)", 14, 0],
    ["Lan Anh (Phục vụ)", "floor", "10:00–14:00 (Trưa)", 14, 0],
    ["Hoàng Nam (Phục vụ)", "floor", "14:00–17:00 (Thấp điểm)", 5, 0],
    ["Minh Tuấn (Bếp chính)", "kitchen", "17:00–22:00 (Cao điểm tối)", 28, 0],
    ["Bếp phụ Hải Sản", "kitchen", "17:00–22:00 (Cao điểm tối)", 28, 0],
    ["Lan Anh (Phục vụ)", "floor", "17:00–22:00 (Cao điểm tối)", 28, 0],
    ["Thu Hà (Thu ngân/Order)", "cashier", "17:00–22:00 (Cao điểm tối)", 28, 0],
  ];
  for (const [sname, slot, timeSlot, exp, dOff] of shiftsSeed) {
    await q.query(
      `INSERT INTO staff_shifts(restaurant_id,staff_name,role_slot,shift_date,day_of_week,time_slot,is_ai_recommended,expected_orders,status)
       VALUES($1,$2,$3,CURRENT_DATE + $4::int,'Hôm nay',$5,true,$6,'scheduled')`,
      [rid1, sname, slot, dOff, timeSlot, exp],
    );
  }

  // 13. Customer Reviews (CRM & 3-Axis Sentiment)
  const revSeed: [string, number, string, string, string, string, string][] = [
    ["Minh Anh", 5, "Lẩu kim chi đậm vị, ba chỉ bò Mỹ nướng mềm. Mia gợi ý trà đào uống hợp lắm!", "food_quality", "positive", "CS1 Thủ Đức", "Cảm ơn Minh Anh! Hẹn bạn ghé Lửa Hồng thử thêm Bắp phô mai nhé."],
    ["Tuấn Kiệt", 5, "Bấm nút thay vỉ nướng trên điện thoại chưa tới 2 phút nhân viên ra thay ngay.", "service_speed", "positive", "CS1 Thủ Đức", "Rất vui vì tốc độ phục vụ làm bạn hài lòng!"],
    ["Quốc Bảo", 3, "Đồ ăn ngon nhưng tối thứ 7 hơi đông nên lên món Sườn bò hơi chậm tầm 15 phút.", "service_speed", "negative", "CS1 Thủ Đức", "Thành thật xin lỗi Quốc Bảo, quán đã bổ sung thêm 1 nhân sự bếp ca tối cuối tuần!"],
    ["Thảo Vy", 4, "Không gian ấm cúng, nhân viên nhiệt tình tư vấn combo bạn bè rất tiết kiệm.", "space_attitude", "positive", "CS1 Thủ Đức", "Cảm ơn Thảo Vy đã ủng hộ Lửa Hồng!"],
    ["Hữu Phước", 3, "Nướng hơi có khói ở góc bàn số 8 nếu đông khách, mong quán kiểm tra lại hút mùi.", "space_attitude", "negative", "CS2 Quận 9", "Cảm ơn góp ý quý giá, kỹ thuật đã vệ sinh hệ thống hút mùi khu bàn 8."],
    ["Ngọc Hân", 5, "Nước dùng lẩu nấm thanh ngọt, gia đình có người ăn chay rất ưng.", "food_quality", "positive", "CS1 Thủ Đức", "Cảm ơn gia đình Ngọc Hân!"],
  ];
  for (const [cname, rating, comment, cat, score, branch, reply] of revSeed) {
    await q.query(
      `INSERT INTO customer_reviews(restaurant_id,customer_name,rating,comment,sentiment_category,sentiment_score,branch_name,ai_reply_suggestion)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [rid1, cname, rating, comment, cat, score, branch, reply],
    );
  }

  // 14. SOP Knowledge Base (for Staff & Owner AI Copilot)
  await q.query(
    `INSERT INTO sop_knowledge(restaurant_id,category,title,content) VALUES
     ($1,'recipe','Định lượng & Thời gian lẩu chuẩn','Lẩu bò & Lẩu kim chi: 800ml nước dùng hầm 8 tiếng + 150g thịt + 200g rau nấm. Đun sôi 3 phút trước khi phục vụ.'),
     ($1,'sop_shift','SOP Mở ca & Đóng ca bếp/phục vụ','Mở ca (9:30): Kiểm tra tồn đầu tủ mát, test hệ thống hút mùi, rã đông thịt bò đúng định mức dự báo AI. Đóng ca (23:00): Cân tồn cuối nguyên liệu tươi sống, nhập lên AI Kho để đối soát thất thoát.'),
     ($1,'complaint','Kịch bản xử lý khiếu nại khách hàng (CHARM)','Bước 1: Lắng nghe & xin lỗi trong 30 giây. Bước 2: Đổi món ngay hoặc thay vỉ mới trong 2 phút. Bước 3: Báo quản lý tặng 1 ly Trà đào hoặc Bắp phô mai giữ chân khách.'),
     ($1,'promo','Đồng bộ Khuyến mãi Online-Offline','Hiện đang chạy: (1) Tự động giảm 10% đơn từ 500k; (2) Mã WELCOME50 giảm 50k đơn từ 300k; (3) Mã HOTPOT15 giảm 15% đơn từ 400k. Nhân viên chủ động nhắc khách chọn Combo Bạn Bè + Trà đào.')`,
    [rid1],
  );

  // Settings
  await q.query("INSERT INTO settings(key,value) VALUES('grill_eta_minutes',''),('demo_sandbox_enabled','true') ON CONFLICT (key) DO NOTHING");
  await ensureTenant2Catalog(q);
  await ensureStaffProfiles(q);
}

async function ensureTenant2Catalog(q: QueryClient): Promise<void> {
  const r2 = await q.one<{ id: number }>("SELECT id FROM restaurants WHERE slug = 'pho-dem-binh-thanh'");
  if (!r2) return;
  const rid2 = Number(r2.id);
  const pCount = await q.one<{ n: string }>("SELECT count(*)::text AS n FROM products WHERE restaurant_id = $1", [rid2]);
  if (Number(pCount?.n ?? 0) > 0) return;

  let cat2 = await q.one<{ id: number }>("SELECT id FROM categories WHERE restaurant_id = $1 LIMIT 1", [rid2]);
  if (!cat2) {
    cat2 = await q.one<{ id: number }>(
      `INSERT INTO categories(restaurant_id,slug,group_key,name,name_en,sort_order) VALUES($1,'bbq-meat','bbq','Thịt nướng Phố Đêm','Night BBQ',1) RETURNING id`,
      [rid2],
    );
  }
  const cid2 = Number(cat2!.id);
  const items: [string, string, string, string, string, number, number, string, string, string][] = [
    ["ba-chi-nuong-pho-dem", "Ba chỉ nướng ngũ vị", "Five-Spice Pork Belly", "Thịt ba chỉ ướp ngũ vị nướng than hoa", imgFor("ba-chi-heo"), 89000, 31000, "Ba chỉ heo, ngũ vị hương, mật ong", "pork", "meat"],
    ["bo-nuong-la-lot", "Bò cuốn lá lốt", "Grilled Beef in Betel Leaf", "Đặc sản nướng thơm lừng ăn kèm mắm nêm", imgFor("ba-chi-bo-my"), 109000, 39000, "Thịt bò xay, lá lốt, đậu phộng", "beef", "meat"],
    ["bach-tuoc-sa-te", "Bạch tuộc nướng sa tế", "Satay Grilled Octopus", "Bạch tuộc tươi nướng cay nồng bắt mồi", imgFor("bach-tuoc"), 119000, 46000, "Bạch tuộc, sa tế, sả", "seafood", "seafood"],
    ["tra-tac-mat-ong", "Trà tắc mật ong", "Honey Kumquat Tea", "Giải nhiệt ăn đồ nướng cực hợp", imgFor("tra-dao"), 25000, 5500, "Trà, tắc, mật ong", "none", "drink"],
  ];
  const ids: { id: number; name: string; price: number; cost: number }[] = [];
  for (const [slug, name, en, desc, img, price, cost, ing, protein, kind] of items) {
    const row = await q.one<{ id: number }>(
      `INSERT INTO products(restaurant_id,category_id,slug,name,name_en,description,description_en,image_url,price,ingredients,is_best_seller,is_recommended,popularity,protein,kind,cost_price)
       VALUES($1,$2,$3,$4,$5,$6,$5,$7,$8,$9,true,true,85,$10,$11,$12) RETURNING id`,
      [rid2, cid2, slug, name, en, desc, img, price, ing, protein, kind, cost],
    );
    if (row) ids.push({ id: Number(row.id), name, price, cost });
  }
  const t2 = await q.one<{ id: number }>("SELECT id FROM tables WHERE restaurant_id = $1 LIMIT 1", [rid2]);
  if (t2 && ids.length >= 2) {
    for (let i = 0; i < 6; i++) {
      const a = ids[i % ids.length];
      const b = ids[(i + 1) % ids.length];
      const sub = a.price + b.price;
      const tot = computeTotals(sub, 0);
      const oid = `ORD-T2-${100 + i}`;
      await q.query(
        `INSERT INTO orders(id,restaurant_id,table_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,ai_upsell_amount,is_demo,created_at,updated_at)
         VALUES($1,$2,$3,$4,3,'completed',$5,0,$6,$7,$8,$9,false,now() - ($10 || ' days')::interval,now()) ON CONFLICT (id) DO NOTHING`,
        [oid, rid2, t2.id, `t2-sess-${i}`, tot.subtotal, tot.serviceCharge, tot.tax, tot.total, b.price, i],
      );
      await q.query(
        `INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,unit_cost,is_ai_upsell) VALUES($1,$2,$3,'bbq',1,$4,$5,false),($1,$6,$7,'bbq',1,$8,$9,true)`,
        [oid, a.id, a.name, a.price, a.cost, b.id, b.name, b.price, b.cost],
      );
    }
  }
  await q.query(
    `INSERT INTO customer_reviews(restaurant_id,customer_name,rating,comment,sentiment_category,sentiment_score,branch_name,ai_reply_suggestion) VALUES
     ($1,'Hoàng Minh',5,'Bò cuốn lá lốt nướng thơm, giá sinh viên rất ổn!','food_quality','positive','Phố Đêm Bình Thạnh','Cảm ơn Hoàng Minh đã ghé ủng hộ Phố Đêm!'),
     ($1,'Bảo Trâm',4,'Đồ nướng ngon, cuối tuần hơi đông nên lên hơi chậm xíu.','service_speed','neutral','Phố Đêm Bình Thạnh','Cảm ơn góp ý của bạn, quán đang tối ưu ca bếp cuối tuần!')`,
    [rid2],
  );
}

async function ensureStaffProfiles(q: QueryClient): Promise<void> {
  const restaurants = await q.query<{ id: number; slug: string }>("SELECT id, slug FROM restaurants");
  for (const rest of restaurants) {
    const rid = Number(rest.id);
    const cnt = await q.one<{ n: string }>("SELECT count(*)::text AS n FROM staff_profiles WHERE restaurant_id = $1", [rid]);
    if (Number(cnt?.n ?? 0) > 0) continue;

    if (rest.slug === "lua-hong-thu-duc") {
      const profiles: [string, string, string, string, number, number, string, string][] = [
        ["Nguyễn Minh Tuấn", "0908 112 334", "kitchen", "full_time", 52000, 11500000, "2024-03-10", "Bếp trưởng — phụ trách nước lẩu hầm xương & định lượng thịt bò."],
        ["Lê Văn Hùng", "0912 445 678", "sous_chef", "full_time", 38000, 8200000, "2024-07-01", "Phụ bếp nướng — sơ chế hải sản, ướp sườn Galbi & đứng line nướng."],
        ["Trần Lan Anh", "0938 776 221", "floor", "full_time", 32000, 6800000, "2024-09-15", "Phục vụ bàn chính — tư vấn combo tốt, thay vỉ nhanh < 90s."],
        ["Phạm Hoàng Nam", "0979 334 890", "floor", "part_time", 28000, 0, "2025-01-20", "Phục vụ part-time — sinh viên, nhận ca tối 17:00–22:00 T2–CN."],
        ["Võ Thu Hà", "0903 551 908", "cashier", "full_time", 36000, 7600000, "2024-05-05", "Thu ngân & lễ tân — kiểm soát đơn QR, chốt ca & CSKH."],
        ["Đặng Quốc Huy", "0988 612 405", "manager", "full_time", 48000, 10500000, "2024-02-01", "Quản lý ca — điều phối nhân sự giờ cao điểm & kiểm kê tồn kho."],
      ];
      for (const [name, phone, pos, empType, hourly, monthly, hired, notes] of profiles) {
        await q.query(
          `INSERT INTO staff_profiles(restaurant_id,full_name,phone,position,employment_type,hourly_rate,monthly_base,status,hired_date,notes)
           VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8,$9)`,
          [rid, name, phone, pos, empType, hourly, monthly, hired, notes],
        );
      }
    } else {
      const profiles: [string, string, string, string, number, number, string, string][] = [
        ["Trần Quốc Việt", "0909 221 884", "kitchen", "full_time", 42000, 9000000, "2024-08-01", "Bếp chính line nướng than hoa."],
        ["Nguyễn Thảo Nhi", "0933 418 772", "floor", "part_time", 27000, 0, "2025-02-10", "Phục vụ ca tối & cuối tuần."],
        ["Lý Hoàng Phúc", "0917 605 339", "cashier", "full_time", 34000, 7200000, "2024-10-05", "Thu ngân & quản lý nguyên liệu."],
      ];
      for (const [name, phone, pos, empType, hourly, monthly, hired, notes] of profiles) {
        await q.query(
          `INSERT INTO staff_profiles(restaurant_id,full_name,phone,position,employment_type,hourly_rate,monthly_base,status,hired_date,notes)
           VALUES($1,$2,$3,$4,$5,$6,$7,'active',$8,$9)`,
          [rid, name, phone, pos, empType, hourly, monthly, hired, notes],
        );
      }
    }
  }
}
