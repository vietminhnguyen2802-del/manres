import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const origin = process.env.APP_URL?.trim() || `${req.nextUrl.protocol}//${req.headers.get("host") || "localhost:3100"}`;

  const tables = await db.query<any>(
    `SELECT t.*,
       (SELECT count(*)::int FROM orders o WHERE o.table_id = t.id AND o.status NOT IN ('completed','cancelled')) AS open_orders,
       (SELECT COALESCE(SUM(o.total), 0)::bigint FROM orders o WHERE o.table_id = t.id AND o.status NOT IN ('completed','cancelled')) AS running_bill,
       (SELECT COALESCE(MAX(o.number_of_guests), 0)::int FROM orders o WHERE o.table_id = t.id AND o.status NOT IN ('completed','cancelled')) AS active_guests,
       (SELECT count(*)::int FROM service_requests sr WHERE sr.table_id = t.id AND sr.status IN ('new','assigned','in_progress')) AS open_requests
     FROM tables t WHERE t.restaurant_id = $1 ORDER BY t.table_number ASC`,
    [rid],
  );

  const mapped = tables.map((t) => {
    const openOrders = Number(t.open_orders || 0);
    const openRequests = Number(t.open_requests || 0);
    const runningBill = Number(t.running_bill || 0);
    const menuPath = `/menu?table=${encodeURIComponent(t.table_number)}&k=${encodeURIComponent(t.qr_key)}`;
    return {
      ...t,
      id: Number(t.id),
      capacity: Number(t.capacity),
      open_orders: openOrders,
      open_requests: openRequests,
      running_bill: runningBill,
      active_guests: Number(t.active_guests || 0),
      occupied: openOrders > 0 || openRequests > 0,
      menu_path: menuPath,
      menu_url: `${origin}${menuPath}`,
    };
  });

  const summary = {
    total: mapped.length,
    occupied: mapped.filter((x) => x.occupied && x.status === "active").length,
    free: mapped.filter((x) => !x.occupied && x.status === "active").length,
    disabled: mapped.filter((x) => x.status === "disabled").length,
    totalRunningBill: mapped.reduce((s, x) => s + x.running_bill, 0),
    totalOpenRequests: mapped.reduce((s, x) => s + x.open_requests, 0),
  };

  return NextResponse.json({ tables: mapped, summary, origin });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  const num = String(b.table_number || "").trim().toUpperCase();
  if (!num) return jsonError("validation_failed", 400);
  const dup = await db.one("SELECT id FROM tables WHERE restaurant_id = $1 AND table_number = $2", [rid, num]);
  if (dup) return jsonError("duplicate_table", 409);
  const pin = String(100000 + Math.floor(Math.random() * 900000));
  const row = await db.one(
    "INSERT INTO tables(restaurant_id,table_number,capacity,qr_key,pin) VALUES($1,$2,$3,$4,$5) RETURNING *",
    [rid, num, Math.max(1, Number(b.capacity) || 4), crypto.randomBytes(4).toString("hex"), pin],
  );
  return NextResponse.json({ table: row }, { status: 201 });
}
