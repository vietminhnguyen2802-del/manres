import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, jsonError, setTableCookie, createTableToken } from "@/lib/server/auth";
import { quoteCart } from "@/lib/server/pricing";
import { emitEvent } from "@/lib/server/events";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const sp = req.nextUrl.searchParams;
  const all = sp.get("all") === "1";
  const status = sp.get("status");

  if (all) {
    if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
    const rid = effectiveRestaurantId(req, user, ts);
    const orders = await db.query<any>(
      `SELECT o.id, o.table_id, t.table_number, o.order_type, o.number_of_guests, o.status,
              o.subtotal, o.discount, o.service_charge, o.tax, o.total, o.notes, o.customer_name, o.customer_phone, o.created_at
       FROM orders o
       LEFT JOIN tables t ON t.id = o.table_id
       WHERE o.restaurant_id = $1 ${status ? "AND o.status = $2" : ""}
       ORDER BY o.created_at DESC LIMIT 80`,
      status ? [rid, status] : [rid],
    );
    const ids = orders.map((o) => o.id);
    const items = ids.length
      ? await db.query<any>("SELECT order_id, product_id, name, quantity, unit_price, note FROM order_items WHERE order_id = ANY($1::text[])", [ids])
      : [];
    const byOrder = new Map<string, any[]>();
    for (const it of items) {
      const arr = byOrder.get(it.order_id) ?? [];
      arr.push(it);
      byOrder.set(it.order_id, arr);
    }
    return NextResponse.json({ orders: orders.map((o) => ({ ...o, items: byOrder.get(o.id) ?? [] })) });
  }

  const where = user ? "(o.customer_id = $2 OR o.session_id = $3)" : "o.session_id = $2";
  const params = user ? [ts.rid, user.id, ts.gsid] : [ts.rid, ts.gsid];
  const orders = await db.query<any>(
    `SELECT o.id, o.table_id, t.table_number, o.order_type, o.number_of_guests, o.status,
            o.subtotal, o.discount, o.service_charge, o.tax, o.total, o.notes, o.created_at
     FROM orders o LEFT JOIN tables t ON t.id = o.table_id
     WHERE o.restaurant_id = $1 AND ${where}
     ORDER BY o.created_at DESC LIMIT 30`,
    params,
  );
  const ids = orders.map((o) => o.id);
  const items = ids.length
    ? await db.query<any>("SELECT order_id, product_id, name, quantity, unit_price, note FROM order_items WHERE order_id = ANY($1::text[])", [ids])
    : [];
  const byOrder = new Map<string, any[]>();
  for (const it of items) {
    const arr = byOrder.get(it.order_id) ?? [];
    arr.push(it);
    byOrder.set(it.order_id, arr);
  }
  return NextResponse.json({ orders: orders.map((o) => ({ ...o, items: byOrder.get(o.id) ?? [] })) });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  const ts = getTableSession(req);
  const body = await req.json().catch(() => ({}));
  const items = Array.isArray(body.items) ? body.items : [];
  const orderType = body.orderType === "takeaway" ? "takeaway" : "dine_in";
  const guests = Math.min(50, Math.max(1, Number(body.guests) || 2));

  if (!items.length) return jsonError("empty_cart", 400);
  if (orderType === "dine_in" && !ts.tid) return jsonError("table_required", 400);
  if (orderType === "takeaway" && (!body.name?.trim() || !body.phone?.trim())) return jsonError("contact_required", 400);

  const result = await db.tx(async (tx) => {
    const quoted = await quoteCart(tx, ts.rid, items, body.voucher);
    if (!quoted.ok) return quoted;

    const orderId = `ORD-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    await tx.query(
      `INSERT INTO orders(id,restaurant_id,table_id,customer_id,session_id,order_type,number_of_guests,status,subtotal,discount,service_charge,tax,total,ai_upsell_amount,voucher_code,notes,customer_name,customer_phone,is_demo)
       VALUES($1,$2,$3,$4,$5,$6,$7,'pending',$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,false)`,
      [
        orderId,
        ts.rid,
        orderType === "dine_in" ? ts.tid : null,
        user?.id ?? null,
        ts.gsid,
        orderType,
        guests,
        quoted.totals.subtotal,
        quoted.totals.discount,
        quoted.totals.serviceCharge,
        quoted.totals.tax,
        quoted.totals.total,
        quoted.aiUpsellAmount,
        body.voucher ? String(body.voucher).trim().toUpperCase() : null,
        body.notes ? String(body.notes).slice(0, 500) : null,
        body.name ? String(body.name).slice(0, 120) : null,
        body.phone ? String(body.phone).slice(0, 30) : null,
      ],
    );

    for (const l of quoted.lines) {
      await tx.query(
        `INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,note,unit_cost,is_ai_upsell)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [orderId, l.productId, l.name, l.categoryGroup, l.quantity, l.unitPrice, l.note ?? null, l.unitCost, l.isAiUpsell],
      );
      // Auto-deduct theoretical BOM usage on inventory_logs if matching ingredient exists today
      const boms = await tx.query<any>("SELECT ingredient_name, unit_qty FROM recipes_bom WHERE restaurant_id = $1 AND menu_item_id = $2", [ts.rid, l.productId]);
      for (const b of boms) {
        const kgUsed = (Number(b.unit_qty) * l.quantity) / 1000;
        await tx.query(
          `UPDATE inventory_logs SET theoretical_used_qty = theoretical_used_qty + $1
           WHERE restaurant_id = $2 AND log_date = CURRENT_DATE AND lower(ingredient_name) = lower($3)`,
          [kgUsed, ts.rid, b.ingredient_name],
        );
      }
    }

    if (quoted.appliedPromoId) {
      await tx.query("UPDATE promotions SET used_count = used_count + 1 WHERE id = $1", [quoted.appliedPromoId]);
    }
    if (user?.id) {
      const pts = Math.max(5, Math.floor(quoted.totals.total / 20000));
      await tx.query("UPDATE users SET loyalty_points = loyalty_points + $1, loyalty_stamps = LEAST(10, loyalty_stamps + 1) WHERE id = $2", [pts, user.id]);
    }

    const usedMia = quoted.aiUpsellAmount > 0 || !!(await tx.one("SELECT 1 FROM chat_sessions WHERE guest_session_id = $1", [ts.gsid]));
    await tx.query(
      `UPDATE selection_timings
       SET ordered_at = now(), seconds = GREATEST(10, EXTRACT(EPOCH FROM (now() - started_at))::int), used_mia = $2
       WHERE id = (SELECT id FROM selection_timings WHERE guest_session_id = $1 AND ordered_at IS NULL ORDER BY started_at DESC LIMIT 1)`,
      [ts.gsid, usedMia],
    );

    const tRow = ts.tid ? await tx.one<{ table_number: string }>("SELECT table_number FROM tables WHERE id = $1", [ts.tid]) : null;
    return { ok: true as const, orderId, totals: quoted.totals, tableNumber: tRow?.table_number ?? null };
  });

  if (!result.ok) return jsonError(result.error, 409, result.productId ? { productId: result.productId } : undefined);

  emitEvent("order.created", { id: result.orderId, tableNumber: result.tableNumber, status: "pending" }, { restaurantId: ts.rid, tableId: ts.tid });
  const res = NextResponse.json({ id: result.orderId, status: "pending", totals: result.totals }, { status: 201 });
  setTableCookie(res, createTableToken(ts));
  return res;
}
