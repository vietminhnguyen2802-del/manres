import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { clearAuthCookie, createAuthToken, getAuthUser, hashPassword, jsonError, setAuthCookie, verifyPassword } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ user: null });
  const rest = await db.one<any>("SELECT id, name, slug, model_type FROM restaurants WHERE id = $1", [user.restaurant_id]);
  const sub = await db.one<any>(
    `SELECT s.status, s.end_date, s.ai_used_count, p.code AS plan_code, p.name AS plan_name, p.ai_quota_monthly
     FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id
     WHERE s.restaurant_id = $1`,
    [user.restaurant_id],
  );
  return NextResponse.json({ user, restaurant: rest, subscription: sub });
}
