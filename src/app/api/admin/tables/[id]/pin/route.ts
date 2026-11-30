import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const pin = String(100000 + Math.floor(Math.random() * 900000));
  const row = await db.one("UPDATE tables SET pin = $1 WHERE id = $2 AND restaurant_id = $3 RETURNING id, table_number, pin", [pin, Number(id), rid]);
  if (!row) return jsonError("not_found", 404);
  return NextResponse.json(row);
}
