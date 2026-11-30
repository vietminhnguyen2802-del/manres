import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, isSuperAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isSuperAdmin(user?.role)) return jsonError("forbidden", 403);

  const plans = await db.query<any>("SELECT * FROM subscription_plans ORDER BY price_monthly ASC");
  const tenants = await db.query<any>(
    `SELECT r.id, r.name, r.slug, r.model_type, r.branch_count, r.seats_count,
            u.name AS owner_name, u.email AS owner_email,
            s.status AS sub_status, s.billing_cycle_months, s.start_date, s.end_date, s.ai_used_count, s.granted_by_super_admin,
            p.id AS plan_id, p.code AS plan_code, p.name AS plan_name, p.price_monthly, p.ai_quota_monthly, p.token_budget_usd,
            COALESCE((SELECT SUM(estimated_cost_usd) FROM ai_usage_logs l WHERE l.restaurant_id = r.id), 0) AS token_cost_usd,
            COALESCE((SELECT COUNT(*) FROM ai_usage_logs l WHERE l.restaurant_id = r.id), 0) AS ai_calls_logged
     FROM restaurants r
     LEFT JOIN users u ON u.id = r.owner_id
     LEFT JOIN subscriptions s ON s.restaurant_id = r.id
     LEFT JOIN subscription_plans p ON p.id = s.plan_id
     ORDER BY r.id ASC`,
  );

  const invoices = await db.query<any>(
    `SELECT bi.*, r.name AS restaurant_name, p.name AS plan_name
     FROM billing_invoices bi
     JOIN restaurants r ON r.id = bi.restaurant_id
     JOIN subscription_plans p ON p.id = bi.plan_id
     ORDER BY bi.created_at DESC LIMIT 25`,
  );

  const usdToVnd = 25400;
  const activeTenants = tenants.filter((t) => ["active", "expiring_soon", "grace_period"].includes(t.sub_status));
  const totalMrr = activeTenants.reduce((s, t) => s + Number(t.price_monthly || 0), 0);
  const totalTokenCostUsd = tenants.reduce((s, t) => s + Number(t.token_cost_usd || 0), 0);
  const totalTokenCostVnd = Math.round(totalTokenCostUsd * usdToVnd);
  // Realistic serverless cloud infra allocation (~180.000đ/month base on free/pro tier scaling)
  const infraMonthlyVnd = 350000;
  const grossProfitVnd = totalMrr - totalTokenCostVnd - infraMonthlyVnd;
  const grossMarginPct = totalMrr > 0 ? Number(((grossProfitVnd / totalMrr) * 100).toFixed(1)) : 0;

  const sandboxSetting = await db.one<{ value: string }>("SELECT value FROM settings WHERE key = 'demo_sandbox_enabled'");

  return NextResponse.json({
    demoSandbox: sandboxSetting ? sandboxSetting.value !== "false" : true,
    unitEconomics: {
      totalMrr,
      totalTokenCostUsd: Number(totalTokenCostUsd.toFixed(4)),
      totalTokenCostVnd,
      infraMonthlyVnd,
      grossProfitVnd,
      grossMarginPct,
      activeTenantsCount: activeTenants.length,
      totalTenantsCount: tenants.length,
    },
    plans,
    tenants,
    invoices,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isSuperAdmin(user?.role)) return jsonError("forbidden", 403);
  const { demoSandbox } = await req.json().catch(() => ({}));
  if (typeof demoSandbox === "boolean") {
    await db.query("INSERT INTO settings(key,value) VALUES('demo_sandbox_enabled',$1) ON CONFLICT (key) DO UPDATE SET value = $1", [String(demoSandbox)]);
  }
  return NextResponse.json({ ok: true, demoSandbox: !!demoSandbox });
}
