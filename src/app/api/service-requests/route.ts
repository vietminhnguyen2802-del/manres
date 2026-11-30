import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events";

const VALID_TYPES = new Set(["grill_replacement", "charcoal", "utensils", "water", "staff", "bill"]);

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const all = req.nextUrl.searchParams.get("all") === "1";

  if (all) {
    if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
    const rid = effectiveRestaurantId(req, user, ts);
    const requests = await db.query<any>(
      `SELECT sr.*, t.table_number, u.name AS assigned_staff_name, u.name AS staff_name
       FROM service_requests sr
       JOIN tables t ON t.id = sr.table_id
       LEFT JOIN users u ON u.id = sr.assigned_staff_id
       WHERE sr.restaurant_id = $1
       ORDER BY sr.created_at DESC LIMIT 60`,
      [rid],
    );
    return NextResponse.json({ requests });
  }

  if (!ts.tid) return NextResponse.json({ requests: [] });
  const requests = await db.query<any>(
    `SELECT sr.*, t.table_number FROM service_requests sr JOIN tables t ON t.id = sr.table_id
     WHERE sr.table_id = $1 ORDER BY sr.created_at DESC LIMIT 20`,
    [ts.tid],
  );
  return NextResponse.json({ requests });
}

export async function POST(req: NextRequest) {
  const ts = getTableSession(req);
  if (!ts.tid) return jsonError("table_required", 400);
  const { type } = await req.json().catch(() => ({}));
  if (!VALID_TYPES.has(type)) return jsonError("validation_failed", 400);

  const dup = await db.one(
    "SELECT id FROM service_requests WHERE table_id = $1 AND request_type = $2 AND status IN ('new','assigned','in_progress')",
    [ts.tid, type],
  );
  if (dup) return jsonError("duplicate_active_request", 409);

  const id = `SR-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  const tRow = await db.one<{ table_number: string }>("SELECT table_number FROM tables WHERE id = $1", [ts.tid]);
  await db.query(
    `INSERT INTO service_requests(id,restaurant_id,table_id,request_type,status) VALUES($1,$2,$3,$4,'new')`,
    [id, ts.rid, ts.tid, type],
  );
  emitEvent("service.created", { id, table_number: tRow?.table_number, request_type: type, status: "new" }, { restaurantId: ts.rid, tableId: ts.tid });
  return NextResponse.json({ id, request_type: type, status: "new" }, { status: 201 });
}
