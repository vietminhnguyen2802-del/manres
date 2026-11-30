import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { jsonError } from "@/lib/server/auth";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) return jsonError("not_found", 404);

  const product = await db.one<any>(
    `SELECT p.id, p.category_id, c.slug AS category_slug, c.group_key, c.name AS category_name, c.name_en AS category_name_en,
            p.slug, p.name, p.name_en, p.description, p.description_en, p.image_url, p.price, p.ingredients, p.allergens,
            p.spicy_level, p.is_vegetarian, p.is_available, p.is_best_seller, p.is_recommended, p.popularity, p.protein, p.kind, p.serves
     FROM products p JOIN categories c ON c.id = p.category_id WHERE p.id = $1`,
    [numId],
  );
  if (!product) return jsonError("not_found", 404);

  const comboItems = await db.query<any>(
    `SELECT p.id, p.name, p.name_en, p.price, p.image_url, ci.quantity
     FROM combo_items ci JOIN products p ON p.id = ci.product_id WHERE ci.combo_id = $1`,
    [numId],
  );

  return NextResponse.json({ ...product, combo_items: comboItems });
}
