import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const status = req.nextUrl.searchParams.get("status");

  const rows = await db.query<any>(
    `SELECT id, type, title, payload, status, created_at, decided_at
     FROM ba_proposals
     WHERE restaurant_id = $1 ${status ? "AND status = $2" : ""}
     ORDER BY created_at DESC LIMIT 30`,
    status ? [rid, status] : [rid],
  );
  return NextResponse.json({
    proposals: rows.map((r) => ({ id: r.id, ...r.payload, status: r.status, created_at: r.created_at, decided_at: r.decided_at })),
  });
}
