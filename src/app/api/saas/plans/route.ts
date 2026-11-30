import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const plans = await db.query<any>("SELECT * FROM subscription_plans ORDER BY price_monthly ASC");
  const current = await db.one<any>(
    `SELECT s.*, p.code AS plan_code, p.name AS plan_name, p.name_en AS plan_name_en, p.price_monthly, p.max_branches, p.max_staff, p.ai_quota_monthly, p.enabled_features_json,
            r.name AS restaurant_name
     FROM subscriptions s
     JOIN subscription_plans p ON p.id = s.plan_id
     JOIN restaurants r ON r.id = s.restaurant_id
     WHERE s.restaurant_id = $1`,
    [rid],
  );
  const invoices = await db.query<any>(
    `SELECT bi.*, p.name AS plan_name, p.code AS plan_code
     FROM billing_invoices bi JOIN subscription_plans p ON p.id = bi.plan_id
     WHERE bi.restaurant_id = $1 ORDER BY bi.created_at DESC LIMIT 20`,
    [rid],
  );
  const sandboxSetting = await db.one<{ value: string }>("SELECT value FROM settings WHERE key = 'demo_sandbox_enabled'");
  return NextResponse.json({
    demoSandbox: sandboxSetting ? sandboxSetting.value !== "false" : true,
    plans,
    subscription: current,
    invoices,
  });
}
