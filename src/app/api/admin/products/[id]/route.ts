import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const pid = Number(id);
  const b = await req.json().catch(() => ({}));

  const existing = await db.one<any>("SELECT * FROM products WHERE id = $1 AND restaurant_id = $2", [pid, rid]);
  if (!existing) return jsonError("not_found", 404);

  const costUpdated = Object.prototype.hasOwnProperty.call(b, "cost_price");
  const nextCost = costUpdated ? (b.cost_price === null ? null : Math.max(0, Number(b.cost_price))) : existing.cost_price;
  const nextCostDemo = costUpdated ? (b.cost_is_demo ?? false) : existing.cost_is_demo;

  const updated = await db.one<any>(
    `UPDATE products SET
       name = COALESCE($1, name), name_en = COALESCE($2, name_en), description = COALESCE($3, description),
       price = COALESCE($4, price), ingredients = COALESCE($5, ingredients), category_id = COALESCE($6, category_id),
       spicy_level = COALESCE($7, spicy_level), is_vegetarian = COALESCE($8, is_vegetarian),
       is_available = COALESCE($9, is_available), is_best_seller = COALESCE($10, is_best_seller),
       is_recommended = COALESCE($11, is_recommended), protein = COALESCE($12, protein),
       kind = COALESCE($13, kind), image_url = COALESCE($14, image_url),
       cost_price = $15, cost_is_demo = $16, updated_at = now()
     WHERE id = $17 AND restaurant_id = $18 RETURNING *`,
    [
      b.name ?? null, b.name_en ?? null, b.description ?? null,
      b.price != null ? Number(b.price) : null, b.ingredients ?? null, b.category_id != null ? Number(b.category_id) : null,
      b.spicy_level != null ? Number(b.spicy_level) : null, b.is_vegetarian ?? null,
      b.is_available ?? null, b.is_best_seller ?? null,
      b.is_recommended ?? null, b.protein ?? null,
      b.kind ?? null, b.image_url ?? null,
      nextCost, nextCostDemo, pid, rid,
    ],
  );
  return NextResponse.json({ product: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  await db.query("DELETE FROM products WHERE id = $1 AND restaurant_id = $2", [Number(id), rid]);
  return NextResponse.json({ ok: true });
}
