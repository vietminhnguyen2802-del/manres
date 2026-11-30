import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const tableId = Number(id);

  const table = await db.one<any>("SELECT * FROM tables WHERE id = $1 AND restaurant_id = $2", [tableId, rid]);
  if (!table) return jsonError("not_found", 404);

  const [orders, requests] = await Promise.all([
    db.query<any>(
      `SELECT o.* FROM orders o
       WHERE o.table_id = $1 AND o.restaurant_id = $2 AND o.status NOT IN ('completed','cancelled')
       ORDER BY o.created_at ASC`,
      [tableId, rid],
    ),
    db.query<any>(
      `SELECT sr.*, u.name AS assigned_staff_name
       FROM service_requests sr
       LEFT JOIN users u ON u.id = sr.assigned_staff_id
       WHERE sr.table_id = $1 AND sr.restaurant_id = $2 AND sr.status IN ('new','assigned','in_progress')
       ORDER BY sr.created_at ASC`,
      [tableId, rid],
    ),
  ]);

  const orderIds = orders.map((o) => o.id);
  const items = orderIds.length
    ? await db.query<any>("SELECT * FROM order_items WHERE order_id = ANY($1::text[]) ORDER BY id ASC", [orderIds])
    : [];
  const itemsByOrder = new Map<string, any[]>();
  for (const it of items) {
    const arr = itemsByOrder.get(it.order_id) ?? [];
    arr.push(it);
    itemsByOrder.set(it.order_id, arr);
  }

  const activeOrders = orders.map((o) => ({ ...o, items: itemsByOrder.get(o.id) ?? [] }));
  const runningBill = activeOrders.reduce((s, o) => s + Number(o.total || 0), 0);
  const origin = process.env.APP_URL?.trim() || `${req.nextUrl.protocol}//${req.headers.get("host") || "localhost:3100"}`;
  const menuPath = `/menu?table=${encodeURIComponent(table.table_number)}&k=${encodeURIComponent(table.qr_key)}`;

  return NextResponse.json({
    table,
    activeOrders,
    activeRequests: requests,
    runningBill,
    menuPath,
    menuUrl: `${origin}${menuPath}`,
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const tableId = Number(id);
  const b = await req.json().catch(() => ({}));
  const action = String(b.action || "");

  const table = await db.one<any>("SELECT * FROM tables WHERE id = $1 AND restaurant_id = $2", [tableId, rid]);
  if (!table) return jsonError("not_found", 404);

  // 1. Settle & close table (complete all open orders + service requests)
  if (action === "close_table") {
    const closedOrders = await db.query<any>(
      `UPDATE orders SET status = 'completed', updated_at = now()
       WHERE table_id = $1 AND restaurant_id = $2 AND status NOT IN ('completed','cancelled')
       RETURNING id, total`,
      [tableId, rid],
    );
    const closedReqs = await db.query<any>(
      `UPDATE service_requests SET status = 'completed', completed_at = now()
       WHERE table_id = $1 AND restaurant_id = $2 AND status IN ('new','assigned','in_progress')
       RETURNING id`,
      [tableId, rid],
    );
    for (const o of closedOrders) {
      emitEvent("order.updated", { id: o.id, status: "completed", table_id: tableId }, { restaurantId: rid, tableId });
    }
    for (const r of closedReqs) {
      emitEvent("service_request.updated", { id: r.id, status: "completed", table_id: tableId }, { restaurantId: rid, tableId });
    }
    const settledAmount = closedOrders.reduce((s, o) => s + Number(o.total || 0), 0);
    return NextResponse.json({
      ok: true,
      closedOrdersCount: closedOrders.length,
      closedRequestsCount: closedReqs.length,
      settledAmount,
      message: `Đã thanh toán ${closedOrders.length} đơn (${settledAmount.toLocaleString("vi-VN")}₫) và trả bàn ${table.table_number}.`,
    });
  }

  // 2. Advance a single order's status right from Table drawer
  if (action === "advance_order") {
    const orderId = String(b.orderId || "");
    const status = String(b.status || "");
    if (!orderId || !["confirmed", "preparing", "serving", "completed", "cancelled"].includes(status)) {
      return jsonError("Trạng thái đơn không hợp lệ.", 400);
    }
    const updated = await db.one<any>(
      `UPDATE orders SET status = $1, updated_at = now()
       WHERE id = $2 AND table_id = $3 AND restaurant_id = $4 RETURNING *`,
      [status, orderId, tableId, rid],
    );
    if (!updated) return jsonError("not_found", 404);
    emitEvent("order.updated", { id: updated.id, status: updated.status, table_id: tableId }, { restaurantId: rid, tableId });
    return NextResponse.json({ ok: true, order: updated });
  }

  // 3. Complete a single service request from Table drawer
  if (action === "complete_request") {
    const requestId = String(b.requestId || "");
    if (!requestId) return jsonError("Thiếu mã yêu cầu.", 400);
    const updated = await db.one<any>(
      `UPDATE service_requests SET status = 'completed', completed_at = now(), assigned_staff_id = COALESCE(assigned_staff_id, $1)
       WHERE id = $2 AND table_id = $3 AND restaurant_id = $4 RETURNING *`,
      [user!.id, requestId, tableId, rid],
    );
    if (!updated) return jsonError("not_found", 404);
    emitEvent("service_request.updated", { id: updated.id, status: "completed", table_id: tableId }, { restaurantId: rid, tableId });
    return NextResponse.json({ ok: true, request: updated });
  }

  return jsonError("action_not_supported", 400);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const b = await req.json().catch(() => ({}));
  const row = await db.one(
    "UPDATE tables SET table_number = COALESCE($1, table_number), capacity = COALESCE($2, capacity), status = COALESCE($3, status) WHERE id = $4 AND restaurant_id = $5 RETURNING *",
    [b.table_number ? String(b.table_number).toUpperCase() : null, b.capacity ? Number(b.capacity) : null, b.status ?? null, Number(id), rid],
  );
  return NextResponse.json({ table: row });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  await db.query("DELETE FROM tables WHERE id = $1 AND restaurant_id = $2", [Number(id), rid]);
  return NextResponse.json({ ok: true });
}
