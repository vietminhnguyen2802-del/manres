import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { computeTotals } from "@/lib/server/pricing";
import { getRecommendedOrderPlan } from "@/lib/server/ba-engine";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const orders = await db.query<any>("SELECT id, subtotal, discount, service_charge, tax, total FROM orders WHERE restaurant_id = $1 LIMIT 40", [rid]);
  let pricingPassed = 0;
  const pricingFailures: any[] = [];
  for (const o of orders) {
    const items = await db.query<any>("SELECT quantity, unit_price FROM order_items WHERE order_id = $1", [o.id]);
    const sub = items.reduce((s, x) => s + Number(x.quantity) * Number(x.unit_price), 0);
    const calc = computeTotals(sub, Number(o.discount));
    if (calc.total === Number(o.total) && calc.subtotal === Number(o.subtotal)) {
      pricingPassed++;
    } else {
      pricingFailures.push({ orderId: o.id, expected: calc.total, stored: Number(o.total) });
    }
  }

  const grid: [number, number][] = [
    [2, 350000], [3, 550000], [4, 700000], [4, 900000], [6, 1200000], [8, 1800000],
  ];
  let budgetPassed = 0;
  const budgetFailures: any[] = [];
  for (const [people, budget] of grid) {
    const res = await getRecommendedOrderPlan(rid, { people, budget });
    const ok = res.plans.length > 0 && res.plans.every((p) => p.total <= budget);
    if (ok) budgetPassed++;
    else budgetFailures.push({ people, budget, total: res.plans[0]?.total ?? 0 });
  }

  const pr = await db.one<any>(
    "INSERT INTO kpi_test_runs(restaurant_id,kind,tested,passed,details) VALUES($1,'pricing',$2,$3,$4::jsonb) RETURNING id, created_at",
    [rid, orders.length, pricingPassed, JSON.stringify({ failures: pricingFailures })],
  );
  await db.query(
    "INSERT INTO kpi_test_runs(restaurant_id,kind,tested,passed,details) VALUES($1,'budget',$2,$3,$4::jsonb)",
    [rid, grid.length, budgetPassed, JSON.stringify({ failures: budgetFailures })],
  );

  return NextResponse.json({
    run: {
      id: pr.id,
      at: pr.created_at,
      pricing: { tested: orders.length, passed: pricingPassed, pct: orders.length ? (pricingPassed / orders.length) * 100 : 100, failures: pricingFailures },
      budget: { tested: grid.length, passed: budgetPassed, pct: (budgetPassed / grid.length) * 100, failures: budgetFailures },
    },
  });
}
