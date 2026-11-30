import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const row = await db.one("UPDATE promotions SET is_active = COALESCE($1, is_active) WHERE id = $2 AND restaurant_id = $3 RETURNING *", [b.is_active ?? null, Number(id), rid]);
  return NextResponse.json({ promotion: row });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  await db.query("DELETE FROM promotions WHERE id = $1 AND restaurant_id = $2", [Number(id), rid]);
  return NextResponse.json({ ok: true });
}
