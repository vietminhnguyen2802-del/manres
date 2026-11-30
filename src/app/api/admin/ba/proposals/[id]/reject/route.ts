import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const row = await db.one<any>("SELECT * FROM ba_proposals WHERE id = $1 AND restaurant_id = $2", [id, rid]);
  if (!row) return jsonError("not_found", 404);
  await db.query("UPDATE ba_proposals SET status = 'rejected', decided_at = now(), decided_by = $1 WHERE id = $2", [user!.id, id]);
  return NextResponse.json({ ok: true, status: "rejected" });
}
