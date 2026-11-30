import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { checkAiQuota, logAiUsage } from "@/lib/server/ai";
import { runPnlStressTest } from "@/lib/server/ba-engine";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const rest = await db.one<any>("SELECT * FROM restaurants WHERE id = $1", [rid]);

  // Compute REAL 30-day actual performance from PostgreSQL
  const agg = await db.one<any>(
    `SELECT COUNT(*)::int AS orders_30d,
            COUNT(DISTINCT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date)::int AS active_days,
            COALESCE(SUM(subtotal - discount + service_charge), 0)::bigint AS rev_30d,
            COALESCE(SUM(ai_upsell_amount), 0)::bigint AS upsell_30d
     FROM orders
     WHERE restaurant_id = $1 AND status <> 'cancelled' AND is_demo = false
       AND created_at >= now() - interval '30 days'`,
    [rid],
  );
  const cogsRow = await db.one<any>(
    `SELECT COALESCE(SUM(oi.quantity * COALESCE(oi.unit_cost, p.cost_price, 0)), 0)::bigint AS cogs_30d
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE o.restaurant_id = $1 AND o.status <> 'cancelled' AND o.is_demo = false
       AND o.created_at >= now() - interval '30 days'`,
    [rid],
  );

  const orders30d = Number(agg?.orders_30d ?? 0);
  const activeDays = Math.max(1, Number(agg?.active_days ?? 1));
  const rev30d = Number(agg?.rev_30d ?? 0);
  const cogs30d = Number(cogsRow?.cogs_30d ?? 0);
  const actualDailyOrders = Math.max(1, Math.round(orders30d / activeDays));
  const actualAov = orders30d > 0 ? Math.round(rev30d / orders30d) : 380000;
  const actualFoodCostPct = rev30d > 0 && cogs30d > 0 ? Number(((cogs30d / rev30d) * 100).toFixed(1)) : Number(rest?.food_cost_target || 35);

  const actuals = {
    orders30d,
    activeDays,
    rev30d,
    cogs30d,
    upsell30d: Number(agg?.upsell_30d ?? 0),
    actualDailyOrders,
    actualAov,
    actualFoodCostPct,
    projectedMonthlyRev: actualDailyOrders * actualAov * 30,
  };

  const defaults = {
    fixedMonthlyCost: Number(rest?.fixed_monthly_cost || 45000000),
    staffMonthlyBudget: Number(rest?.staff_monthly_budget || 38000000),
    initialCapex: Number(rest?.initial_capex || 650000000),
    avgOrderValue: actualAov,
    foodCostPct: actualFoodCostPct,
    marketingPct: Number(rest?.marketing_pct || 5),
    seatsCount: Number(rest?.seats_count || 48),
    dailyOrdersEstimate: actualDailyOrders,
    reserveFund: Number(rest?.reserve_fund || 180000000),
    foodCostTarget: Number(rest?.food_cost_target || 35),
  };

  const simulation = await runPnlStressTest(defaults);
  return NextResponse.json({ defaults, actuals, simulation });
}

export async function PUT(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));

  await db.query(
    `UPDATE restaurants SET
       fixed_monthly_cost = $1,
       staff_monthly_budget = $2,
       initial_capex = $3,
       food_cost_target = $4,
       marketing_pct = $5,
       seats_count = $6,
       reserve_fund = COALESCE($7, reserve_fund)
     WHERE id = $8`,
    [
      Math.max(0, Math.round(Number(b.fixedMonthlyCost ?? 45000000))),
      Math.max(0, Math.round(Number(b.staffMonthlyBudget ?? 38000000))),
      Math.max(0, Math.round(Number(b.initialCapex ?? 650000000))),
      Math.min(70, Math.max(15, Number(b.foodCostTarget ?? b.foodCostPct ?? 35))),
      Math.min(40, Math.max(0, Number(b.marketingPct ?? 5))),
      Math.min(500, Math.max(8, Math.round(Number(b.seatsCount ?? 48)))),
      b.reserveFund != null ? Math.max(0, Math.round(Number(b.reserveFund))) : null,
      rid,
    ],
  );
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const quota = await checkAiQuota(rid, "pnl_simulator");
  if (!quota.allowed) return jsonError(quota.reason || "quota_exceeded", 403, { quota });

  const b = await req.json().catch(() => ({}));
  const input = {
    fixedMonthlyCost: Math.max(0, Number(b.fixedMonthlyCost ?? 45000000)),
    staffMonthlyBudget: Math.max(0, Number(b.staffMonthlyBudget ?? 38000000)),
    initialCapex: Math.max(0, Number(b.initialCapex ?? 650000000)),
    avgOrderValue: Math.max(20000, Number(b.avgOrderValue ?? 380000)),
    foodCostPct: Math.min(85, Math.max(10, Number(b.foodCostPct ?? 35))),
    marketingPct: Math.min(40, Math.max(0, Number(b.marketingPct ?? 5))),
    seatsCount: Math.min(300, Math.max(8, Number(b.seatsCount ?? 48))),
    dailyOrdersEstimate: b.dailyOrdersEstimate != null ? Math.max(1, Number(b.dailyOrdersEstimate)) : undefined,
  };
  const simulation = await runPnlStressTest(input);
  await logAiUsage({ restaurantId: rid, userId: user!.id, toolName: "pnl_simulator", provider: "rule-engine", promptTokens: 120, completionTokens: 160 });
  return NextResponse.json({ input, simulation });
}
