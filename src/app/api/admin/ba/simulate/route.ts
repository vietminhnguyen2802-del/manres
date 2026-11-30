import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  const prod = await db.one<any>("SELECT * FROM products WHERE id = $1 AND restaurant_id = $2", [Number(b.productId), rid]);
  if (!prod) return jsonError("not_found", 404);
  if (prod.cost_price == null) return jsonError("cost_missing", 422);

  const oldPrice = Number(prod.price);
  const newPrice = b.newPrice != null ? Math.max(0, Number(b.newPrice)) : Math.round(oldPrice * (1 + Number(b.pricePct || 0) / 100));
  const qtyRow = await db.one<{ q: string }>(
    `SELECT COALESCE(SUM(oi.quantity),0)::text AS q FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.restaurant_id = $1 AND oi.product_id = $2 AND o.status <> 'cancelled'`,
    [rid, prod.id],
  );
  const qty = Math.max(10, Number(qtyRow?.q ?? 10));
  const cogs = Number(prod.cost_price) * qty;
  const revBefore = oldPrice * qty;
  const revAfter = newPrice * qty;
  const gpBefore = revBefore - cogs;
  const gpAfter = revAfter - cogs;

  return NextResponse.json({
    productId: Number(prod.id),
    name: prod.name,
    oldPrice,
    newPrice,
    qty,
    before: { revenue: revBefore, cogs, grossProfit: gpBefore, marginPct: revBefore > 0 ? Number(((gpBefore / revBefore) * 100).toFixed(1)) : null },
    after: { revenue: revAfter, cogs, grossProfit: gpAfter, marginPct: revAfter > 0 ? Number(((gpAfter / revAfter) * 100).toFixed(1)) : null },
    delta: { revenue: revAfter - revBefore, grossProfit: gpAfter - gpBefore },
    assumptions: ["Giả định sản lượng tiêu thụ giữ nguyên theo kỳ gần nhất"],
  });
}
