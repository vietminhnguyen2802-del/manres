import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const products = await db.query<any>(
    `SELECT p.*, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1 ORDER BY p.id ASC`,
    [rid],
  );
  return NextResponse.json({ products });
}

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const b = await req.json().catch(() => ({}));
  if (!b.name || !b.category_id) return jsonError("validation_failed", 400);

  const slug = (b.slug || b.name).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + Date.now().toString(36).slice(-4);
  const row = await db.one<any>(
    `INSERT INTO products(restaurant_id,category_id,slug,name,name_en,description,image_url,price,ingredients,spicy_level,is_vegetarian,is_available,is_best_seller,is_recommended,protein,kind,cost_price,cost_is_demo)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,false) RETURNING *`,
    [rid, Number(b.category_id), slug, b.name, b.name_en || b.name, b.description || "", b.image_url || `/api/img/${slug}`, Math.max(0, Number(b.price) || 0), b.ingredients || "", Number(b.spicy_level) || 0, !!b.is_vegetarian, b.is_available !== false, !!b.is_best_seller, !!b.is_recommended, b.protein || "none", b.kind || "side", b.cost_price ?? null],
  );
  return NextResponse.json({ product: row }, { status: 201 });
}
