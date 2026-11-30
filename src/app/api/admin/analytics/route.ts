import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const days = Math.min(90, Math.max(1, Number(req.nextUrl.searchParams.get("days") || 7)));

  const kpi = await db.one<any>(
    `SELECT COALESCE(SUM(total),0)::bigint AS revenue, COUNT(*)::int AS orders,
            COALESCE(ROUND(AVG(total)),0)::bigint AS avg_order_value
     FROM orders WHERE restaurant_id = $1 AND status <> 'cancelled' AND created_at >= now() - ($2 || ' days')::interval`,
    [rid, days],
  );
  const daily = await db.query<any>(
    `SELECT to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'MM-DD') AS day,
            COALESCE(SUM(total),0)::bigint AS revenue, COUNT(*)::int AS orders
     FROM orders WHERE restaurant_id = $1 AND status <> 'cancelled' AND created_at >= now() - ($2 || ' days')::interval
     GROUP BY 1 ORDER BY 1 ASC`,
    [rid, days],
  );
  const best = await db.query<any>(
    `SELECT oi.name, SUM(oi.quantity)::int AS qty
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.restaurant_id = $1 AND o.status <> 'cancelled' AND o.created_at >= now() - ($2 || ' days')::interval
     GROUP BY oi.name ORDER BY qty DESC LIMIT 8`,
    [rid, days],
  );
  const byCat = await db.query<any>(
    `SELECT COALESCE(NULLIF(oi.category_group,''),'other') AS category, SUM(oi.quantity * oi.unit_price)::bigint AS revenue
     FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.restaurant_id = $1 AND o.status <> 'cancelled' AND o.created_at >= now() - ($2 || ' days')::interval
     GROUP BY 1 ORDER BY revenue DESC`,
    [rid, days],
  );
  const hours = await db.query<any>(
    `SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::int AS h_num,
            EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::int || 'h' AS hour,
            COUNT(*)::int AS orders
     FROM orders WHERE restaurant_id = $1 AND status <> 'cancelled' AND created_at >= now() - ($2 || ' days')::interval
     GROUP BY 1 ORDER BY 1 ASC`,
    [rid, days],
  );
  const grill = await db.query<any>(
    `SELECT to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'MM-DD') AS day, COUNT(*)::int AS requests
     FROM service_requests WHERE restaurant_id = $1 AND request_type = 'grill_replacement' AND created_at >= now() - ($2 || ' days')::interval
     GROUP BY 1 ORDER BY 1 ASC`,
    [rid, days],
  );
  const resp = await db.one<any>(
    `SELECT COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (accepted_at - created_at)))), 42)::int AS avg_response_seconds
     FROM service_requests WHERE restaurant_id = $1 AND accepted_at IS NOT NULL`,
    [rid],
  );

  return NextResponse.json({
    kpi: { revenue: Number(kpi?.revenue ?? 0), orders: Number(kpi?.orders ?? 0), avg_order_value: Number(kpi?.avg_order_value ?? 0) },
    daily: daily.map((x) => ({ ...x, revenue: Number(x.revenue) })),
    best,
    byCat: byCat.map((x) => ({ ...x, revenue: Number(x.revenue) })),
    hours,
    grill,
    response: resp ?? { avg_response_seconds: 42 },
  });
}
