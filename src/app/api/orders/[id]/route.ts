import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";
import { emitEvent } from "@/lib/server/events";

const FLOW = ["pending", "confirmed", "preparing", "serving", "completed"];

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const order = await db.one<any>("SELECT * FROM orders WHERE id = $1", [id]);
  if (!order) return jsonError("not_found", 404);
  if (!isStaffOrAbove(user?.role) && order.session_id !== ts.gsid && order.customer_id !== user?.id) {
    return jsonError("not_found", 404);
  }
  const items = await db.query("SELECT id, product_id, name, category_group, quantity, unit_price, note FROM order_items WHERE order_id = $1", [id]);
  return NextResponse.json({ order: { ...order, items } });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const { status } = await req.json().catch(() => ({}));
  const order = await db.one<any>("SELECT * FROM orders WHERE id = $1", [id]);
  if (!order) return jsonError("not_found", 404);

  if (isStaffOrAbove(user?.role)) {
    const validNext = status === "cancelled" || FLOW.indexOf(status) > FLOW.indexOf(order.status);
    if (!validNext) return jsonError("invalid_transition", 409);
  } else {
    if (order.session_id !== ts.gsid && order.customer_id !== user?.id) return jsonError("forbidden", 403);
    if (order.status !== "pending" || status !== "cancelled") return jsonError("forbidden", 403);
  }

  await db.query("UPDATE orders SET status = $1, updated_at = now() WHERE id = $2", [status, id]);
  emitEvent("order.updated", { id, status }, { restaurantId: Number(order.restaurant_id), tableId: order.table_id ? Number(order.table_id) : null });
  return NextResponse.json({ ok: true, id, status });
}
