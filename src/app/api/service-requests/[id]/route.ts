import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const { action, eta_minutes } = await req.json().catch(() => ({}));
  const row = await db.one<any>("SELECT * FROM service_requests WHERE id = $1", [id]);
  if (!row) return jsonError("not_found", 404);

  if (isStaffOrAbove(user?.role)) {
    if (action === "accept") {
      await db.query("UPDATE service_requests SET status = 'assigned', assigned_staff_id = $1, eta_minutes = $2, accepted_at = COALESCE(accepted_at, now()) WHERE id = $3", [user!.id, eta_minutes ?? 3, id]);
    } else if (action === "start") {
      await db.query("UPDATE service_requests SET status = 'in_progress', assigned_staff_id = COALESCE(assigned_staff_id,$1), accepted_at = COALESCE(accepted_at, now()) WHERE id = $2", [user!.id, id]);
    } else if (action === "complete") {
      await db.query("UPDATE service_requests SET status = 'completed', completed_at = now() WHERE id = $1", [id]);
    } else if (action === "cancel") {
      await db.query("UPDATE service_requests SET status = 'cancelled' WHERE id = $1", [id]);
    } else {
      return jsonError("invalid_action", 400);
    }
  } else {
    if (row.table_id !== ts.tid || action !== "cancel") return jsonError("forbidden", 403);
    await db.query("UPDATE service_requests SET status = 'cancelled' WHERE id = $1", [id]);
  }

  const updated = await db.one<any>("SELECT * FROM service_requests WHERE id = $1", [id]);
  emitEvent("service.updated", { id, status: updated?.status, request_type: updated?.request_type }, { restaurantId: Number(row.restaurant_id), tableId: Number(row.table_id) });
  return NextResponse.json({ request: updated });
}
