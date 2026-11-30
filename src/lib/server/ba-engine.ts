import { db } from "./db";
import { computeTotals } from "./pricing";
import { computePnlStressTest, type PnlInput } from "../pnl-math";

export interface DateRange {
  key: "today" | "7d" | "30d" | "month" | "custom";
  from: string;
  to: string;
  label: string;
}

function vnDateStr(d: Date): string {
  return new Date(d.getTime() + 7 * 3600_000).toISOString().slice(0, 10);
}

export function resolveRange(params: URLSearchParams): DateRange {
  const key = (params.get("range") || "7d") as DateRange["key"];
  const now = new Date();
  const today = vnDateStr(now);
  if (key === "today") return { key: "today", from: today, to: today, label: "Hôm nay" };
  if (key === "month") {
    const start = `${today.slice(0, 7)}-01`;
    return { key: "month", from: start, to: today, label: "Tháng này" };
  }
  if (key === "30d") {
    const start = vnDateStr(new Date(now.getTime() - 29 * 86400_000));
    return { key: "30d", from: start, to: today, label: "30 ngày qua" };
  }
  if (key === "custom") {
    const from = params.get("from") || today;
    const to = params.get("to") || today;
    return { key: "custom", from, to, label: `${from} → ${to}` };
  }
  const start = vnDateStr(new Date(now.getTime() - 6 * 86400_000));
  return { key: "7d", from: start, to: today, label: "7 ngày qua" };
}

export function demoFilterSql(dataMode: string): string {
  if (dataMode === "demo") return "AND o.is_demo = true";
  if (dataMode === "all") return "";
  return "AND o.is_demo = false";
}

export async function getBaOverview(restaurantId: number, range: DateRange, dataMode: string) {
  const rest = await db.one<any>("SELECT * FROM restaurants WHERE id = $1", [restaurantId]);
  const demoSql = demoFilterSql(dataMode);

  const orders = await db.query<any>(
    `SELECT o.*, to_char(o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day_vn
     FROM orders o
     WHERE o.restaurant_id = $1 AND o.status <> 'cancelled'
       ${demoSql}
       AND (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date >= $2::date
       AND (o.created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date <= $3::date
     ORDER BY o.created_at ASC`,
    [restaurantId, range.from, range.to],
  );

  const products = await db.query<any>(
    `SELECT p.*, c.group_key FROM products p JOIN categories c ON c.id = p.category_id WHERE p.restaurant_id = $1`,
    [restaurantId],
  );
  const prodMap = new Map(products.map((p) => [Number(p.id), p]));

  const comboRows = await db.query<any>(
    `SELECT ci.combo_id, ci.product_id, ci.quantity, p.name, p.price, p.cost_price
     FROM combo_items ci
     JOIN products cp ON cp.id = ci.combo_id AND cp.restaurant_id = $1
     JOIN products p ON p.id = ci.product_id`,
    [restaurantId],
  );

  const orderIds = orders.map((o) => o.id);
  const itemsRows = orderIds.length
    ? await db.query<any>("SELECT * FROM order_items WHERE order_id = ANY($1::text[])", [orderIds])
    : [];

  let revenue = 0;
  let totalItemRev = 0;
  let coveredRev = 0;
  let totalCogs = 0;
  let cogsEstimated = false;
  let aiUpsellRevenue = 0;
  let usesDemo = dataMode === "demo";

  const itemAgg = new Map<number, { productId: number; name: string; group: string; kind: string; price: number; unitCost: number | null; costIsDemo: boolean; qty: number; revenue: number; cogs: number | null; grossProfit: number | null; marginPct: number | null; unitProfit: number | null; class: string | null }>();

  for (const p of products) {
    if (p.kind === "combo") continue;
    itemAgg.set(Number(p.id), {
      productId: Number(p.id),
      name: p.name,
      group: p.group_key,
      kind: p.kind,
      price: Number(p.price),
      unitCost: p.cost_price != null ? Number(p.cost_price) : null,
      costIsDemo: !!p.cost_is_demo,
      qty: 0,
      revenue: 0,
      cogs: 0,
      grossProfit: null,
      marginPct: null,
      unitProfit: p.cost_price != null ? Number(p.price) - Number(p.cost_price) : null,
      class: null,
    });
  }

  const dailyMap = new Map<string, { day: string; revenue: number; cogs: number; grossProfit: number; orders: number }>();
  const orderRevById = new Map<string, number>();

  for (const o of orders) {
    const rev = Number(o.subtotal) - Number(o.discount) + Number(o.service_charge);
    revenue += rev;
    aiUpsellRevenue += Number(o.ai_upsell_amount || 0);
    if (o.is_demo) usesDemo = true;
    orderRevById.set(o.id, rev);
    const day = o.day_vn;
    const d = dailyMap.get(day) ?? { day, revenue: 0, cogs: 0, grossProfit: 0, orders: 0 };
    d.revenue += rev;
    d.orders += 1;
    dailyMap.set(day, d);
  }

  const orderDayMap = new Map(orders.map((o) => [o.id, o.day_vn]));
  const comboQty = new Map<number, { qty: number; rev: number; cogs: number | null }>();

  for (const it of itemsRows) {
    const pid = Number(it.product_id);
    const qty = Number(it.quantity);
    const lineRev = Number(it.unit_price) * qty;
    totalItemRev += lineRev;
    const p = prodMap.get(pid);
    let unitCost: number | null = it.unit_cost != null ? Number(it.unit_cost) : p?.cost_price != null ? Number(p.cost_price) : null;
    if (it.unit_cost == null && p?.cost_price != null) cogsEstimated = true;
    if (p?.cost_is_demo) usesDemo = true;

    if (p?.kind === "combo") {
      if (unitCost == null) {
        const comps = comboRows.filter((c) => Number(c.combo_id) === pid);
        if (comps.length && comps.every((c) => c.cost_price != null)) {
          unitCost = comps.reduce((s, c) => s + Number(c.cost_price) * Number(c.quantity), 0);
        }
      }
      const cAgg = comboQty.get(pid) ?? { qty: 0, rev: 0, cogs: 0 };
      cAgg.qty += qty;
      cAgg.rev += lineRev;
      if (unitCost != null && cAgg.cogs != null) cAgg.cogs += unitCost * qty;
      else cAgg.cogs = null;
      comboQty.set(pid, cAgg);
    } else if (itemAgg.has(pid)) {
      const a = itemAgg.get(pid)!;
      a.qty += qty;
      a.revenue += lineRev;
      if (unitCost != null) {
        a.cogs = (a.cogs ?? 0) + unitCost * qty;
      }
    }

    if (unitCost != null) {
      coveredRev += lineRev;
      totalCogs += unitCost * qty;
      const day = orderDayMap.get(it.order_id);
      if (day && dailyMap.has(day)) {
        dailyMap.get(day)!.cogs += unitCost * qty;
      }
    }
  }

  for (const d of dailyMap.values()) {
    d.grossProfit = d.revenue - d.cogs;
  }

  // Menu Engineering (Kasavana & Smith)
  const itemsList = Array.from(itemAgg.values());
  const totalQty = itemsList.reduce((s, i) => s + i.qty, 0);
  const pricedItems = itemsList.filter((i) => i.unitCost != null && i.qty > 0);
  const mixThreshold = pricedItems.length ? (0.7 / pricedItems.length) * totalQty : 0;
  const weightedAvgProfit = pricedItems.reduce((s, i) => s + (i.unitProfit ?? 0) * i.qty, 0) / Math.max(1, pricedItems.reduce((s, i) => s + i.qty, 0));

  for (const item of itemsList) {
    if (item.unitCost != null && item.revenue > 0) {
      item.grossProfit = item.revenue - (item.cogs ?? 0);
      item.marginPct = Number(((item.grossProfit / item.revenue) * 100).toFixed(1));
      if (item.qty > 0) {
        const highPop = item.qty >= mixThreshold;
        const highProf = (item.unitProfit ?? 0) >= weightedAvgProfit;
        item.class = highPop && highProf ? "star" : highPop ? "plowhorse" : highProf ? "puzzle" : "dog";
      }
    } else if (item.unitCost != null && item.price > 0) {
      item.cogs = 0;
      item.grossProfit = 0;
      item.marginPct = Number((((item.price - item.unitCost) / item.price) * 100).toFixed(1));
    } else {
      item.cogs = null;
    }
  }

  const combos = products
    .filter((p) => p.kind === "combo")
    .map((c) => {
      const cid = Number(c.id);
      const comps = comboRows
        .filter((r) => Number(r.combo_id) === cid)
        .map((r) => ({
          productId: Number(r.product_id),
          name: r.name,
          quantity: Number(r.quantity),
          price: Number(r.price),
          unitCost: r.cost_price != null ? Number(r.cost_price) : null,
        }));
      const componentsRetail = comps.reduce((s, x) => s + x.price * x.quantity, 0);
      const unitCost =
        c.cost_price != null
          ? Number(c.cost_price)
          : comps.length && comps.every((x) => x.unitCost != null)
            ? comps.reduce((s, x) => s + (x.unitCost ?? 0) * x.quantity, 0)
            : null;
      const agg = comboQty.get(cid) ?? { qty: 0, rev: 0, cogs: unitCost != null ? 0 : null };
      const gp = agg.cogs != null ? agg.rev - agg.cogs : null;
      const marginPct = gp != null && agg.rev > 0 ? Number(((gp / agg.rev) * 100).toFixed(1)) : unitCost != null ? Number((((Number(c.price) - unitCost) / Number(c.price)) * 100).toFixed(1)) : null;
      return {
        productId: cid,
        name: c.name,
        price: Number(c.price),
        unitCost,
        componentsRetail,
        components: comps,
        qty: agg.qty,
        revenue: agg.rev,
        cogs: agg.cogs,
        grossProfit: gp,
        marginPct,
      };
    });

  const bestComboRow = combos.slice().sort((a, b) => b.qty - a.qty)[0] ?? null;
  const bestCombo = bestComboRow && bestComboRow.qty > 0 ? { productId: bestComboRow.productId, name: bestComboRow.name, qty: bestComboRow.qty, revenue: bestComboRow.revenue, grossProfit: bestComboRow.grossProfit } : null;

  const missing: { field: string; message: string; productIds?: number[] }[] = [];
  const noCostProds = itemsList.filter((i) => i.unitCost == null).map((i) => i.productId);
  if (noCostProds.length) {
    missing.push({ field: "cost_price", message: `Có ${noCostProds.length} món chưa có giá vốn.`, productIds: noCostProds });
  }

  const cogsCoveragePct = totalItemRev > 0 ? Number(((coveredRev / totalItemRev) * 100).toFixed(1)) : 100;
  const grossProfit = cogsCoveragePct > 0 ? revenue - totalCogs : null;
  const grossMarginPct = grossProfit != null && revenue > 0 ? Number(((grossProfit / revenue) * 100).toFixed(1)) : null;
  const avgOrderValue = orders.length ? Math.round(revenue / orders.length) : 0;

  // 3 AI-Attributed Profit Gauges + Financial Guard metrics
  const invSavedRow = await db.one<{ saved: string; wasted: string }>(
    `SELECT COALESCE(SUM(saved_cost),0)::text AS saved, COALESCE(SUM(wasted_cost),0)::text AS wasted
     FROM inventory_logs WHERE restaurant_id = $1`,
    [restaurantId],
  );
  const sunkCostSaved = Number(invSavedRow?.saved ?? 0);
  const totalWasted = Number(invSavedRow?.wasted ?? 0);

  const todayStr = vnDateStr(new Date());
  const todayStats = await db.one<{ rev: string; cnt: string; upsell: string }>(
    `SELECT COALESCE(SUM(subtotal - discount + service_charge),0)::text AS rev,
            COUNT(*)::text AS cnt,
            COALESCE(SUM(ai_upsell_amount),0)::text AS upsell
     FROM orders WHERE restaurant_id = $1 AND status <> 'cancelled' AND is_demo = false
       AND (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = $2::date`,
    [restaurantId, todayStr],
  );
  const allUpsellRow = await db.one<{ upsell: string; cnt: string }>(
    `SELECT COALESCE(SUM(ai_upsell_amount),0)::text AS upsell, COUNT(*) FILTER (WHERE ai_upsell_amount > 0)::text AS cnt
     FROM orders WHERE restaurant_id = $1 AND status <> 'cancelled' AND is_demo = false`,
    [restaurantId],
  );

  const fixedDaily = Math.round((Number(rest?.fixed_monthly_cost || 45000000) + Number(rest?.staff_monthly_budget || 38000000)) / 30);
  const foodCostPct = revenue > 0 && totalCogs > 0 ? Number(((totalCogs / revenue) * 100).toFixed(1)) : Number(rest?.food_cost_target || 35);
  const contributionMarginRatio = Math.max(0.15, 1 - foodCostPct / 100 - Number(rest?.marketing_pct || 5) / 100);
  const dailyBreakEvenRevenue = Math.round(fixedDaily / contributionMarginRatio);
  const todayRevenue = Number(todayStats?.rev ?? 0);
  const todayOrders = Number(todayStats?.cnt ?? 0);
  const effectiveAov = avgOrderValue > 0 ? avgOrderValue : 360000;
  const remainingBreakEvenRev = Math.max(0, dailyBreakEvenRevenue - todayRevenue);
  const ordersNeededForBreakEven = remainingBreakEvenRev > 0 ? Math.ceil(remainingBreakEvenRev / effectiveAov) : 0;

  // Food cost alerts (items exceeding restaurant target)
  const targetFc = Number(rest?.food_cost_target || 35);
  const highFoodCostItems = itemsList
    .filter((i) => i.unitCost != null && i.price > 0)
    .map((i) => ({
      productId: i.productId,
      name: i.name,
      price: i.price,
      unitCost: i.unitCost!,
      foodCostPct: Number(((i.unitCost! / i.price) * 100).toFixed(1)),
      qty: i.qty,
    }))
    .filter((x) => x.foodCostPct > targetFc)
    .sort((a, b) => b.foodCostPct - a.foodCostPct);

  // Repeat customer rate
  const repeatStats = await db.one<{ total_cust: string; repeat_cust: string }>(
    `SELECT COUNT(DISTINCT customer_id)::text AS total_cust,
            COUNT(*) FILTER (WHERE cnt >= 2)::text AS repeat_cust
     FROM (SELECT customer_id, COUNT(*) AS cnt FROM orders WHERE restaurant_id = $1 AND customer_id IS NOT NULL GROUP BY customer_id) sub`,
    [restaurantId],
  );

  return {
    range,
    dataMode,
    hasData: orders.length > 0,
    usesDemo,
    missing,
    kpi: {
      revenue,
      cogs: cogsCoveragePct > 0 ? totalCogs : null,
      grossProfit,
      grossMarginPct,
      orders: orders.length,
      avgOrderValue,
      cogsCoveragePct,
      cogsEstimated,
      vatExcluded: true,
    },
    bestCombo,
    daily: Array.from(dailyMap.values()),
    items: itemsList,
    combos,
    profitEngine: {
      aiUpsellTotal: Number(allUpsellRow?.upsell ?? aiUpsellRevenue),
      aiUpsellRange: aiUpsellRevenue,
      aiUpsellOrdersCount: Number(allUpsellRow?.cnt ?? 0),
      sunkCostSaved,
      totalWasted,
      todayRevenue,
      todayOrders,
      todayUpsell: Number(todayStats?.upsell ?? 0),
      dailyBreakEvenRevenue,
      ordersNeededForBreakEven,
      breakEvenPct: Math.min(100, Math.round((todayRevenue / Math.max(1, dailyBreakEvenRevenue)) * 100)),
      foodCostPct,
      foodCostTarget: targetFc,
      highFoodCostItems,
      repeatCustomerRate: Number(repeatStats?.total_cust || 0) > 0 ? Math.round((Number(repeatStats?.repeat_cust || 0) / Number(repeatStats?.total_cust || 1)) * 100) : 34,
      restaurantConfig: {
        name: rest?.name,
        modelType: rest?.model_type,
        foodCostTarget: targetFc,
        fixedMonthlyCost: Number(rest?.fixed_monthly_cost || 45000000),
        initialCapex: Number(rest?.initial_capex || 650000000),
        staffMonthlyBudget: Number(rest?.staff_monthly_budget || 38000000),
        marketingPct: Number(rest?.marketing_pct || 5),
        reserveFund: Number(rest?.reserve_fund || 180000000),
        seatsCount: Number(rest?.seats_count || 48),
      },
    },
  };
}

export async function runPnlStressTest(input: PnlInput) {
  return computePnlStressTest(input);
}

export async function optimizeComboPlans(restaurantId: number, budget: number, people: number, mode: string) {
  const prods = await db.query<any>(
    `SELECT p.*, c.group_key FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1 AND p.is_available = true AND p.kind <> 'combo'`,
    [restaurantId],
  );
  const excluded = prods
    .filter((p) => p.cost_price == null)
    .map((p) => ({ productId: Number(p.id), reason: "no_cost" }));
  const usable = prods.filter((p) => p.cost_price != null);

  const byKind = (kinds: string[]) =>
    usable
      .filter((p) => kinds.includes(p.kind))
      .sort((a, b) => (Number(b.price) - Number(b.cost_price)) - (Number(a.price) - Number(a.cost_price)));

  const hots = mode === "bbq" ? [] : byKind(["hotpot"]);
  const meats = mode === "hotpot" ? [] : byKind(["meat", "seafood"]);
  const vegs = byKind(["veg"]);
  const drinks = byKind(["drink"]);
  const sides = byKind(["side"]);

  const buildVariant = (offset: number) => {
    const picked = new Map<number, { prod: any; qty: number }>();
    let sum = 0;
    const add = (p: any, qty = 1) => {
      if (!p || sum + Number(p.price) * qty > budget) return false;
      const cur = picked.get(Number(p.id));
      picked.set(Number(p.id), { prod: p, qty: (cur?.qty ?? 0) + qty });
      sum += Number(p.price) * qty;
      return true;
    };

    if (hots.length) add(hots[offset % hots.length], 1);
    if (vegs.length) add(vegs[0], Math.max(1, Math.ceil(people / 3)));
    for (let i = 0; i < Math.max(1, people); i++) {
      const m = meats[(i + offset) % Math.max(1, meats.length)];
      if (m) add(m, 1);
    }
    if (drinks.length) add(drinks[offset % drinks.length], Math.min(people, 4));
    if (sides.length) add(sides[offset % sides.length], 1);

    const items = Array.from(picked.values()).map(({ prod, qty }) => ({
      productId: Number(prod.id),
      name: prod.name,
      quantity: qty,
      price: Number(prod.price),
      unitCost: Number(prod.cost_price),
    }));
    const price = items.reduce((s, x) => s + x.price * x.quantity, 0);
    const cogs = items.reduce((s, x) => s + x.unitCost * x.quantity, 0);
    const grossProfit = price - cogs;
    const marginPct = price > 0 ? Number(((grossProfit / price) * 100).toFixed(1)) : 0;
    return { items, price, cogs, grossProfit, marginPct, withinBudget: price <= budget };
  };

  const plans = [0, 1, 2]
    .map((o) => buildVariant(o))
    .filter((p) => p.items.length > 0 && p.withinBudget)
    .sort((a, b) => b.grossProfit - a.grossProfit);

  return { feasible: plans.length > 0, plans, excluded };
}

export async function getRecommendedOrderPlan(restaurantId: number, opts: { people: number; budget: number; noSpicy?: boolean; vegetarian?: boolean }) {
  const prods = await db.query<any>(
    `SELECT * FROM products WHERE restaurant_id = $1 AND is_available = true AND kind <> 'combo'`,
    [restaurantId],
  );
  const pool = prods.filter((p) => !(opts.noSpicy && p.spicy_level > 0) && !(opts.vegetarian && !p.is_vegetarian));
  const pick = (kinds: string[], sortProfit = false) =>
    pool
      .filter((p) => kinds.includes(p.kind))
      .sort((a, b) => {
        if (sortProfit) {
          const ma = a.cost_price != null ? (a.price - a.cost_price) / Math.max(1, a.price) : 0.6;
          const mb = b.cost_price != null ? (b.price - b.cost_price) / Math.max(1, b.price) : 0.6;
          return mb - ma;
        }
        return Number(b.popularity) - Number(a.popularity);
      });

  const makePlan = (variant: number, labelVi: string, labelEn: string) => {
    const items: { productId: number; name: string; name_en: string; price: number; image_url: string; quantity: number; reason: { vi: string; en: string }; isAiUpsell?: boolean }[] = [];
    let total = 0;
    const put = (p: any, qty: number, rVi: string, rEn: string, isAiUpsell = false) => {
      if (!p || total + Number(p.price) * qty > opts.budget) return;
      const ex = items.find((i) => i.productId === Number(p.id));
      if (ex) ex.quantity += qty;
      else items.push({ productId: Number(p.id), name: p.name, name_en: p.name_en, price: Number(p.price), image_url: p.image_url, quantity: qty, reason: { vi: rVi, en: rEn }, isAiUpsell });
      total += Number(p.price) * qty;
    };
    const hots = pick(["hotpot"], variant === 1);
    const meats = pick(["meat", "seafood"], variant === 1);
    const vegs = pick(["veg"]);
    const sides = pick(["side"], true);
    const drinks = pick(["drink"], true);

    if (hots.length) put(hots[variant % hots.length], 1, "Nồi lẩu cho cả bàn", "Shared hotpot");
    if (vegs.length) put(vegs[0], 1, "Rau nấm cân bằng vị", "Greens & mushrooms");
    for (let i = 0; i < Math.min(4, Math.max(2, opts.people)); i++) {
      if (meats[i]) put(meats[i], 1, "Món nướng được yêu thích", "Popular grill choice");
    }
    // Smart high-margin Upsell
    if (drinks.length) put(drinks[0], Math.min(opts.people, 4), "Gợi ý ghép đồ uống giải ngấy biên lãi tốt", "High-margin refreshing pairing", true);
    if (sides.length) put(sides[0], 1, "Món ăn kèm được khách thích", "Popular side upsell", true);

    return { label: { vi: labelVi, en: labelEn }, budget: opts.budget, total, items };
  };

  return {
    selected: 0,
    plans: [
      makePlan(0, "Cân bằng phổ biến + Upsell hợp vị", "Balanced Popular + Smart Pairing"),
      makePlan(1, "Tối ưu trải nghiệm đặc sản & đồ uống", "Chef's Specialty & Drink Pairing"),
    ].filter((p) => p.items.length > 0),
  };
}
