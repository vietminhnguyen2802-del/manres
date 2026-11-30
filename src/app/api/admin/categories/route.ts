import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const categories = await db.query("SELECT * FROM categories WHERE restaurant_id = $1 ORDER BY sort_order ASC, id ASC", [rid]);
  return NextResponse.json({ categories });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { name, group_key = "side" } = await req.json().catch(() => ({}));
  if (!name?.trim()) return jsonError("validation_failed", 400);
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString(36).slice(-3);
  const row = await db.one(
    "INSERT INTO categories(restaurant_id,slug,group_key,name,name_en,sort_order) VALUES($1,$2,$3,$4,$4,99) RETURNING *",
    [rid, slug, group_key, name.trim()],
  );
  return NextResponse.json({ category: row }, { status: 201 });
}
