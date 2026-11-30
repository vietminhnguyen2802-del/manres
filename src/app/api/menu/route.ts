import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getTableSession } from "@/lib/server/auth";
import { normVi } from "@/lib/server/mia-nlu";

export async function GET(req: NextRequest) {
  const ts = getTableSession(req);
  const sp = req.nextUrl.searchParams;
  const rid = Number(sp.get("restaurant_id") || ts.rid || 1);

  const group = sp.get("group")?.trim() || "";
  const category = sp.get("category")?.trim() || "";
  const q = sp.get("q")?.trim() || "";
  const min = sp.get("min") ? Number(sp.get("min")) : null;
  const max = sp.get("max") ? Number(sp.get("max")) : null;
  const best = sp.get("best") === "1";
  const veg = sp.get("veg") === "1";
  const spicy = sp.get("spicy");
  const sort = sp.get("sort") || "pop";

  const categories = await db.query<any>(
    "SELECT id, slug, group_key, name, name_en, description, sort_order FROM categories WHERE restaurant_id = $1 ORDER BY sort_order ASC, id ASC",
    [rid],
  );

  // Never expose cost_price or cost_is_demo on customer /api/menu!
  let products = await db.query<any>(
    `SELECT p.id, p.category_id, c.slug AS category_slug, c.group_key, c.name AS category_name, c.name_en AS category_name_en,
            p.slug, p.name, p.name_en, p.description, p.description_en, p.image_url, p.price, p.ingredients, p.allergens,
            p.spicy_level, p.is_vegetarian, p.is_available, p.is_best_seller, p.is_recommended, p.popularity, p.protein, p.kind, p.serves
     FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1
     ORDER BY p.is_best_seller DESC, p.popularity DESC, p.id ASC`,
    [rid],
  );

  if (group) products = products.filter((p) => p.group_key === group);
  if (category) products = products.filter((p) => p.category_slug === category);
  if (min != null && Number.isFinite(min) && min > 0) products = products.filter((p) => Number(p.price) >= min);
  if (max != null && Number.isFinite(max) && max > 0) products = products.filter((p) => Number(p.price) <= max);
  if (best) products = products.filter((p) => !!p.is_best_seller);
  if (veg) products = products.filter((p) => !!p.is_vegetarian);
  if (spicy === "1") products = products.filter((p) => Number(p.spicy_level) > 0);
  else if (spicy === "0") products = products.filter((p) => Number(p.spicy_level) === 0);

  if (q) {
    const nq = normVi(q);
    products = products.filter((p) => {
      const hay = normVi(`${p.name} ${p.name_en} ${p.description} ${p.ingredients} ${p.category_name}`);
      return hay.includes(nq);
    });
  }

  if (sort === "price_asc") {
    products.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (sort === "price_desc") {
    products.sort((a, b) => Number(b.price) - Number(a.price));
  } else {
    products.sort((a, b) => Number(b.popularity) - Number(a.popularity) || Number(a.id) - Number(b.id));
  }

  const promotions = await db.query<any>(
    `SELECT id, name, name_en, description, code, discount_type, discount_value, min_order, start_date, end_date, is_active
     FROM promotions
     WHERE restaurant_id = $1 AND is_active = true AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE
     ORDER BY id ASC`,
    [rid],
  );

  return NextResponse.json({ products, categories, promotions });
}
