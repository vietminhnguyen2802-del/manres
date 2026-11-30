import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const promotions = await db.query("SELECT * FROM promotions WHERE restaurant_id = $1 ORDER BY id DESC", [rid]);
  return NextResponse.json({ promotions });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  if (!b.name?.trim()) return jsonError("validation_failed", 400);
  const row = await db.one(
    `INSERT INTO promotions(restaurant_id,name,name_en,code,discount_type,discount_value,min_order,start_date,end_date,is_active)
     VALUES($1,$2,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [rid, b.name.trim(), b.code ? String(b.code).trim().toUpperCase() : null, b.discount_type || "percent", Math.max(1, Number(b.discount_value) || 10), Math.max(0, Number(b.min_order) || 0), b.start_date, b.end_date, b.is_active !== false],
  );
  return NextResponse.json({ promotion: row }, { status: 201 });
}
