import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const { id } = await params;
  const { confirm } = await req.json().catch(() => ({}));
  if (confirm !== true) return jsonError("confirm_required", 400);

  const row = await db.one<any>("SELECT * FROM ba_proposals WHERE id = $1 AND restaurant_id = $2", [id, rid]);
  if (!row) return jsonError("not_found", 404);
  if (row.status !== "pending") return jsonError("not_pending", 409, { proposal: { id: row.id, status: row.status } });

  const chg = row.payload?.change ?? {};
  if (row.type === "combo_reprice" && chg.productId && chg.newPrice != null) {
    await db.query("UPDATE products SET price = $1, updated_at = now() WHERE id = $2 AND restaurant_id = $3", [Number(chg.newPrice), Number(chg.productId), rid]);
  } else if ((row.type === "promote_item" || row.type === "demote_item") && chg.productId) {
    await db.query("UPDATE products SET is_recommended = $1, updated_at = now() WHERE id = $2 AND restaurant_id = $3", [!!chg.is_recommended, Number(chg.productId), rid]);
  }

  await db.query("UPDATE ba_proposals SET status = 'applied', decided_at = now(), decided_by = $1 WHERE id = $2", [user!.id, id]);
  return NextResponse.json({ ok: true, proposal: { ...row.payload, status: "applied" } });
}
