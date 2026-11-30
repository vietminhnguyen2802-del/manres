import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, hashPassword, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const users = await db.query(
    "SELECT id, name, email, role, is_active FROM users WHERE restaurant_id = $1 AND role IN ('admin','tenant_admin','staff') ORDER BY id ASC",
    [rid],
  );
  return NextResponse.json({ users });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { name, email, password } = await req.json().catch(() => ({}));
  if (!name?.trim() || !email?.trim() || !password || String(password).length < 8) return jsonError("validation_failed", 400);

  // Enforce SaaS max_staff quota
  const sub = await db.one<any>("SELECT p.max_staff FROM subscriptions s JOIN subscription_plans p ON p.id = s.plan_id WHERE s.restaurant_id = $1", [rid]);
  const staffCount = await db.one<{ n: string }>("SELECT count(*)::text AS n FROM users WHERE restaurant_id = $1 AND role = 'staff'", [rid]);
  if (sub && Number(staffCount?.n ?? 0) >= Number(sub.max_staff)) {
    return jsonError("staff_limit_reached", 403);
  }

  const dup = await db.one("SELECT id FROM users WHERE lower(email) = lower($1)", [String(email).trim()]);
  if (dup) return jsonError("email_taken", 409);

  const created = await db.one(
    "INSERT INTO users(name,email,password_hash,role,restaurant_id) VALUES($1,$2,$3,'staff',$4) RETURNING id,name,email,role,is_active",
    [name.trim(), String(email).trim().toLowerCase(), hashPassword(String(password)), rid],
  );
  return NextResponse.json({ user: created }, { status: 201 });
}
