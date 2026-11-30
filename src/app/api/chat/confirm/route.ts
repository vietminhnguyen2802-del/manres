import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getTableSession, jsonError } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events";

export async function POST(req: NextRequest) {
  const ts = getTableSession(req);
  const { actionId, confirm } = await req.json().catch(() => ({}));
  if (!actionId) return jsonError("validation_failed", 400);

  const action = await db.one<any>(
    `SELECT pa.*, cs.guest_session_id, cs.restaurant_id, cs.table_id
     FROM pending_actions pa JOIN chat_sessions cs ON cs.id = pa.session_id
     WHERE pa.id = $1`,
    [actionId],
  );
  if (!action) return jsonError("not_found", 404);
  if (action.guest_session_id !== ts.gsid) return jsonError("forbidden", 403);
  if (action.status !== "pending") return jsonError("already_resolved", 409);

  if (!confirm) {
    await db.query("UPDATE pending_actions SET status = 'rejected' WHERE id = $1", [actionId]);
    return NextResponse.json({ ok: true, status: "rejected" });
  }

  if (action.action_type === "service_request") {
    const tid = action.table_id || ts.tid;
    if (!tid) return jsonError("table_required", 400);
    const reqType = action.payload?.type || "staff";
    const dup = await db.one("SELECT id FROM service_requests WHERE table_id = $1 AND request_type = $2 AND status IN ('new','assigned','in_progress')", [tid, reqType]);
    if (dup) return jsonError("duplicate_active_request", 409);

    const srId = `SR-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const tRow = await db.one<{ table_number: string }>("SELECT table_number FROM tables WHERE id = $1", [tid]);
    await db.query("INSERT INTO service_requests(id,restaurant_id,table_id,request_type,status) VALUES($1,$2,$3,$4,'new')", [srId, action.restaurant_id, tid, reqType]);
    await db.query("UPDATE pending_actions SET status = 'confirmed' WHERE id = $1", [actionId]);
    emitEvent("service.created", { id: srId, table_number: tRow?.table_number, request_type: reqType, status: "new" }, { restaurantId: Number(action.restaurant_id), tableId: Number(tid) });
    return NextResponse.json({ type: "service_request", request: { id: srId, request_type: reqType, status: "new" } });
  }

  await db.query("UPDATE pending_actions SET status = 'confirmed' WHERE id = $1", [actionId]);
  return NextResponse.json({ type: "add_to_cart", items: action.payload?.items ?? [] });
}
