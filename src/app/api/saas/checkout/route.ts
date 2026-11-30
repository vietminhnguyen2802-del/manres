import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "subscribe");

  if (action === "simulate_expiring") {
    await db.query(
      `UPDATE subscriptions SET status = 'expiring_soon', end_date = now() + interval '1 day', updated_at = now() WHERE restaurant_id = $1`,
      [rid],
    );
    return NextResponse.json({ ok: true, status: "expiring_soon", message: "Đã mô phỏng gói còn 1 ngày — cảnh báo gia hạn đã kích hoạt." });
  }

  if (action === "simulate_expired") {
    await db.query(
      `UPDATE subscriptions SET status = 'expired', end_date = now() - interval '1 hour', updated_at = now() WHERE restaurant_id = $1`,
      [rid],
    );
    return NextResponse.json({ ok: true, status: "expired", message: "Đã mô phỏng hết hạn — AI nâng cao đã bị khóa tự động." });
  }

  if (action === "revoke") {
    await db.query(
      `UPDATE subscriptions SET status = 'cancelled', updated_at = now() WHERE restaurant_id = $1`,
      [rid],
    );
    return NextResponse.json({ ok: true, status: "cancelled", message: "Gói thuê bao đã bị thu hồi/hủy tức thì." });
  }

  const planCode = String(body.planCode || "growth");
  const cycleMonths = [1, 6, 12].includes(Number(body.cycleMonths)) ? Number(body.cycleMonths) : 1;
  const plan = await db.one<any>("SELECT * FROM subscription_plans WHERE code = $1", [planCode]);
  if (!plan) return jsonError("plan_not_found", 404);

  const discountMultiplier = cycleMonths === 12 ? 0.85 : cycleMonths === 6 ? 0.92 : 1;
  const amount = Math.round(Number(plan.price_monthly) * cycleMonths * discountMultiplier);
  const todayStr = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "");
  const seq = crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5);
  const invoiceCode = `INV-DEMO-${todayStr}-${seq}`;

  await db.tx(async (tx) => {
    await tx.query(
      `UPDATE subscriptions
       SET plan_id = $1, status = 'active', billing_cycle_months = $2,
           start_date = now(),
           end_date = GREATEST(now(), end_date) + make_interval(days => ($2::int * 30)),
           ai_used_count = 0,
           granted_by_super_admin = $3,
           updated_at = now()
       WHERE restaurant_id = $4`,
      [plan.id, cycleMonths, user!.role === "super_admin", rid],
    );
    await tx.query(
      `INSERT INTO billing_invoices(restaurant_id,plan_id,amount,cycle_months,is_demo_mode,invoice_code,note)
       VALUES($1,$2,$3,$4,true,$5,$6)`,
      [rid, plan.id, amount, cycleMonths, invoiceCode, `Kích hoạt ${plan.name} (${cycleMonths} tháng) — Demo Sandbox`],
    );
  });

  return NextResponse.json({
    ok: true,
    invoiceCode,
    amount,
    planCode: plan.code,
    planName: plan.name,
    cycleMonths,
  });
}
