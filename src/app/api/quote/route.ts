import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { getTableSession, jsonError } from "@/lib/server/auth";
import { quoteCart } from "@/lib/server/pricing";

export async function POST(req: NextRequest) {
  const ts = getTableSession(req);
  const body = await req.json().catch(() => ({}));
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return jsonError("empty_cart", 400);

  const q = await db.tx((tx) => quoteCart(tx, ts.rid, items, body.voucher));
  if (!q.ok) return jsonError(q.error, 409, q.productId ? { productId: q.productId } : undefined);

  return NextResponse.json({
    lines: q.lines.map(({ unitCost: _c, ...rest }) => rest),
    totals: q.totals,
    appliedPromo: q.appliedPromo,
    voucherError: q.voucherError,
  });
}
