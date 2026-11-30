import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { computeTotals } from "@/lib/server/pricing";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { action, days = 14, ordersPerDay = 12 } = await req.json().catch(() => ({}));

  if (action === "clear") {
    const delOrders = await db.query("DELETE FROM orders WHERE restaurant_id = $1 AND is_demo = true RETURNING id", [rid]);
    await db.query("DELETE FROM selection_timings WHERE restaurant_id = $1 AND is_demo = true", [rid]);
    await db.query("UPDATE products SET cost_price = NULL, cost_is_demo = false WHERE restaurant_id = $1 AND cost_is_demo = true", [rid]);
    return NextResponse.json({ ok: true, counts: { orders_deleted: delOrders.length } });
  }

  if (action === "fill_demo_costs") {
    const prods = await db.query<any>("SELECT id, price FROM products WHERE restaurant_id = $1 AND kind <> 'combo' AND cost_price IS NULL", [rid]);
    for (const p of prods) {
      await db.query("UPDATE products SET cost_price = $1, cost_is_demo = true WHERE id = $2", [Math.round(Number(p.price) * 0.34), p.id]);
    }
    return NextResponse.json({ ok: true, counts: { filled_costs: prods.length } });
  }

  if (action === "generate") {
    const prods = await db.query<any>("SELECT p.id, p.name, p.price, p.cost_price, c.group_key FROM products p JOIN categories c ON c.id = p.category_id WHERE p.restaurant_id = $1 AND p.kind <> 'combo'", [rid]);
    const tables = await db.query<any>("SELECT id FROM tables WHERE restaurant_id = $1", [rid]);
    if (!prods.length || !tables.length) return NextResponse.json({ ok: true, counts: { orders_created: 0 } });

    let created = 0;
    const totalOrders = Math.min(200, Number(days) * Number(ordersPerDay));
    for (let i = 0; i < totalOrders; i++) {
      const p1 = prods[i % prods.length];
      const p2 = prods[(i + 3) % prods.length];
      const sub = Number(p1.price) + Number(p2.price);
      const t = computeTotals(sub);
      const id = `DEMO-${Date.now().toString(36).toUpperCase()}-${i}`;
      const daysAgo = i % Math.max(1, Number(days));
      await db.query(
        `INSERT INTO orders(id,restaurant_id,table_id,session_id,number_of_guests,status,subtotal,discount,service_charge,tax,total,ai_upsell_amount,is_demo,created_at,updated_at)
         VALUES($1,$2,$3,$4,3,'completed',$5,0,$6,$7,$8,$9,true,now() - ($10 || ' days')::interval,now())`,
        [id, rid, tables[i % tables.length].id, `demo-${i}`, t.subtotal, t.serviceCharge, t.tax, t.total, i % 2 === 0 ? Number(p2.price) : 0, daysAgo],
      );
      await db.query(
        "INSERT INTO order_items(order_id,product_id,name,category_group,quantity,unit_price,unit_cost,is_ai_upsell) VALUES($1,$2,$3,$4,1,$5,$6,false),($1,$7,$8,$9,1,$10,$11,$12)",
        [id, p1.id, p1.name, p1.group_key, p1.price, p1.cost_price, p2.id, p2.name, p2.group_key, p2.price, p2.cost_price, i % 2 === 0],
      );
      created++;
    }
    return NextResponse.json({ ok: true, counts: { orders_created: created } });
  }

  return jsonError("invalid_action", 400);
}
