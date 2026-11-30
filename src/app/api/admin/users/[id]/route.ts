import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, hashPassword, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const target = await db.one<any>("SELECT * FROM users WHERE id = $1 AND restaurant_id = $2", [Number(id), rid]);
  if (!target) return jsonError("not_found", 404);
  if (target.role !== "staff") return jsonError("forbidden", 403);

  const b = await req.json().catch(() => ({}));
  if (typeof b.is_active === "boolean") {
    await db.query("UPDATE users SET is_active = $1, token_version = token_version + 1 WHERE id = $2", [b.is_active, target.id]);
  }
  if (b.password && String(b.password).length >= 8) {
    await db.query("UPDATE users SET password_hash = $1, token_version = token_version + 1 WHERE id = $2", [hashPassword(String(b.password)), target.id]);
  }
  return NextResponse.json({ ok: true });
}
