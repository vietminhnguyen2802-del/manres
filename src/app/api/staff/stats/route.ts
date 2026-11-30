import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const row = await db.one<any>(
    `SELECT
       (SELECT count(*)::int FROM orders WHERE restaurant_id = $1 AND status NOT IN ('completed','cancelled')) AS active_orders,
       (SELECT count(*)::int FROM orders WHERE restaurant_id = $1 AND status = 'pending') AS pending_orders,
       (SELECT count(*)::int FROM service_requests WHERE restaurant_id = $1 AND status = 'new') AS new_requests,
       (SELECT count(*)::int FROM service_requests WHERE restaurant_id = $1 AND request_type = 'grill_replacement' AND status IN ('new','assigned','in_progress')) AS grill_requests,
       (SELECT count(*)::int FROM orders WHERE restaurant_id = $1 AND status = 'completed' AND (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date) AS completed_today,
       (SELECT COALESCE(ROUND(AVG(EXTRACT(EPOCH FROM (accepted_at - created_at)))), 42)::int FROM service_requests WHERE restaurant_id = $1 AND accepted_at IS NOT NULL) AS avg_response_seconds`,
    [rid],
  );
  return NextResponse.json(row ?? {});
}
