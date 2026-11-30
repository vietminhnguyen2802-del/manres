import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isStaffOrAbove, jsonError } from "@/lib/server/auth";

// Staff-authorized menu availability toggle (strictly hides cost_price & profit!)
export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const products = await db.query<any>(
    `SELECT p.id, p.name, p.price, p.is_available, c.name AS category_name
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1 ORDER BY c.sort_order ASC, p.name ASC`,
    [rid],
  );
  return NextResponse.json({ products });
}

export async function PATCH(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isStaffOrAbove(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { productId, is_available } = await req.json().catch(() => ({}));
  if (!productId || typeof is_available !== "boolean") return jsonError("validation_failed", 400);

  const row = await db.one<any>(
    "UPDATE products SET is_available = $1, updated_at = now() WHERE id = $2 AND restaurant_id = $3 RETURNING id, name, is_available",
    [is_available, Number(productId), rid],
  );
  if (!row) return jsonError("not_found", 404);
  return NextResponse.json({ product: row });
}
