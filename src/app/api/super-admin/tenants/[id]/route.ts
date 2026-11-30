import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, isSuperAdmin, jsonError } from "@/lib/server/auth";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isSuperAdmin(user?.role)) return jsonError("forbidden", 403);
  const { id } = await params;
  const rid = Number(id);
  if (!Number.isInteger(rid) || rid <= 0) return jsonError("not_found", 404);

  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "update");

  if (action === "grant_plan") {
    const plan = await db.one<any>("SELECT * FROM subscription_plans WHERE code = $1", [body.planCode || "chain_pro"]);
    if (!plan) return jsonError("plan_not_found", 404);
    const days = Math.max(1, Number(body.days || 30));
    const code = `INV-SA-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomBytes(3).toString("hex").toUpperCase().slice(0, 5)}`;
    await db.tx(async (tx) => {
      await tx.query(
        `UPDATE subscriptions SET plan_id = $1, status = 'active', start_date = now(), end_date = now() + make_interval(days => $2::int), ai_used_count = 0, granted_by_super_admin = true, updated_at = now() WHERE restaurant_id = $3`,
        [plan.id, days, rid],
      );
      await tx.query(
        `INSERT INTO billing_invoices(restaurant_id,plan_id,amount,cycle_months,is_demo_mode,invoice_code,note) VALUES($1,$2,$3,1,true,$4,$5)`,
        [rid, plan.id, Number(plan.price_monthly), code, `Super Admin cấp gói ${plan.name} (${days} ngày)`],
      );
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "extend_days") {
    const days = Math.max(1, Number(body.days || 30));
    await db.query(
      `UPDATE subscriptions SET status = 'active', end_date = GREATEST(now(), end_date) + make_interval(days => $1::int), granted_by_super_admin = true, updated_at = now() WHERE restaurant_id = $2`,
      [days, rid],
    );
    return NextResponse.json({ ok: true });
  }

  if (action === "set_status") {
    const st = String(body.status || "active");
    if (!["active", "expiring_soon", "grace_period", "expired", "cancelled"].includes(st)) return jsonError("invalid_status", 400);
    const endSql = st === "expiring_soon" ? ", end_date = now() + interval '1 day'" : st === "expired" ? ", end_date = now() - interval '1 hour'" : "";
    await db.query(`UPDATE subscriptions SET status = $1 ${endSql}, updated_at = now() WHERE restaurant_id = $2`, [st, rid]);
    return NextResponse.json({ ok: true });
  }

  if (action === "reset_quota") {
    await db.query("UPDATE subscriptions SET ai_used_count = 0, updated_at = now() WHERE restaurant_id = $1", [rid]);
    return NextResponse.json({ ok: true });
  }

  return jsonError("invalid_action", 400);
}
