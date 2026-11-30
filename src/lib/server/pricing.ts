import type { QueryClient } from "./db";

export interface Totals {
  subtotal: number;
  discount: number;
  serviceCharge: number;
  tax: number;
  total: number;
}

export function servicePct(): number {
  const v = Number(process.env.SERVICE_CHARGE_PCT ?? 5);
  return Number.isFinite(v) ? v : 5;
}

export function vatPct(): number {
  const v = Number(process.env.VAT_PCT ?? 8);
  return Number.isFinite(v) ? v : 8;
}

export function roundHalfUp(v: number): number {
  return Math.floor(v + 0.5);
}

export function computeTotals(subtotal: number, discount = 0): Totals {
  const sPct = servicePct();
  const vPct = vatPct();
  const safeDisc = Math.min(Math.max(0, discount), subtotal);
  const net = subtotal - safeDisc;
  const serviceCharge = roundHalfUp((net * sPct) / 100);
  const tax = roundHalfUp(((net + serviceCharge) * vPct) / 100);
  const total = net + serviceCharge + tax;
  return { subtotal, discount: safeDisc, serviceCharge, tax, total };
}

export function promoDiscount(type: string, value: number, minOrder: number, subtotal: number): number {
  if (subtotal < minOrder) return 0;
  const raw = type === "percent" ? roundHalfUp((subtotal * value) / 100) : value;
  return Math.min(raw, subtotal);
}

export interface QuoteLineInput {
  productId: number;
  quantity: number;
  note?: string;
  isAiUpsell?: boolean;
}

export interface QuotedLine {
  productId: number;
  name: string;
  nameEn: string;
  categoryGroup: string;
  image: string;
  quantity: number;
  unitPrice: number;
  unitCost: number | null;
  note?: string;
  isAiUpsell: boolean;
}

export async function quoteCart(
  q: QueryClient,
  restaurantId: number,
  items: QuoteLineInput[],
  voucher?: string | null,
): Promise<{
  ok: true;
  lines: QuotedLine[];
  totals: Totals;
  appliedPromo: string | null;
  appliedPromoId: number | null;
  voucherError: string | null;
  aiUpsellAmount: number;
} | { ok: false; error: string; productId?: number }> {
  if (!items.length) return { ok: false, error: "empty_cart" };

  const ids = [...new Set(items.map((i) => Number(i.productId)))];
  const prods = await q.query<any>(
    `SELECT p.*, c.group_key FROM products p
     JOIN categories c ON c.id = p.category_id
     WHERE p.restaurant_id = $1 AND p.id = ANY($2::int[])`,
    [restaurantId, ids],
  );
  const byId = new Map<number, any>(prods.map((p) => [Number(p.id), p]));

  // Preload combo costs if needed
  const comboIds = prods.filter((p) => p.kind === "combo" && p.cost_price == null).map((p) => Number(p.id));
  const comboCostMap = new Map<number, number | null>();
  if (comboIds.length) {
    const compRows = await q.query<any>(
      `SELECT ci.combo_id, ci.quantity, p.cost_price FROM combo_items ci JOIN products p ON p.id = ci.product_id WHERE ci.combo_id = ANY($1::int[])`,
      [comboIds],
    );
    for (const cid of comboIds) {
      const comps = compRows.filter((r) => Number(r.combo_id) === cid);
      if (!comps.length || comps.some((c) => c.cost_price == null)) {
        comboCostMap.set(cid, null);
      } else {
        comboCostMap.set(cid, comps.reduce((s, c) => s + Number(c.cost_price) * Number(c.quantity), 0));
      }
    }
  }

  const lines: QuotedLine[] = [];
  let subtotal = 0;
  let aiUpsellAmount = 0;

  for (const item of items) {
    const pid = Number(item.productId);
    const qty = Math.min(99, Math.max(1, Math.floor(Number(item.quantity) || 1)));
    const p = byId.get(pid);
    if (!p || !p.is_available) {
      return { ok: false, error: "product_unavailable", productId: pid };
    }
    const unitPrice = Number(p.price);
    const unitCost = p.cost_price != null ? Number(p.cost_price) : comboCostMap.get(pid) ?? null;
    subtotal += unitPrice * qty;
    const isAi = !!item.isAiUpsell;
    if (isAi) aiUpsellAmount += unitPrice * qty;
    lines.push({
      productId: pid,
      name: p.name,
      nameEn: p.name_en,
      categoryGroup: p.group_key,
      image: p.image_url,
      quantity: qty,
      unitPrice,
      unitCost,
      note: item.note ? String(item.note).slice(0, 200) : undefined,
      isAiUpsell: isAi,
    });
  }

  const promos = await q.query<any>(
    `SELECT * FROM promotions
     WHERE restaurant_id = $1 AND is_active = true
       AND start_date <= CURRENT_DATE AND end_date >= CURRENT_DATE
       AND (max_uses IS NULL OR used_count < max_uses)`,
    [restaurantId],
  );

  let bestDiscount = 0;
  let appliedPromo: string | null = null;
  let appliedPromoId: number | null = null;

  for (const pr of promos) {
    if (pr.code) continue; // automatic only
    const d = promoDiscount(pr.discount_type, Number(pr.discount_value), Number(pr.min_order), subtotal);
    if (d > bestDiscount) {
      bestDiscount = d;
      appliedPromo = pr.name;
      appliedPromoId = Number(pr.id);
    }
  }

  let voucherError: string | null = null;
  if (voucher && voucher.trim()) {
    const code = voucher.trim().toUpperCase();
    const v = promos.find((p) => String(p.code || "").toUpperCase() === code);
    if (!v) {
      voucherError = "voucher_invalid";
    } else if (subtotal < Number(v.min_order)) {
      voucherError = "voucher_min_order";
    } else {
      const vd = promoDiscount(v.discount_type, Number(v.discount_value), Number(v.min_order), subtotal);
      if (vd > bestDiscount) {
        bestDiscount = vd;
        appliedPromo = v.code;
        appliedPromoId = Number(v.id);
      }
    }
  }

  return {
    ok: true,
    lines,
    totals: computeTotals(subtotal, bestDiscount),
    appliedPromo,
    appliedPromoId,
    voucherError,
    aiUpsellAmount,
  };
}
