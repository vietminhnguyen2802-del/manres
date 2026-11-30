import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { getBaOverview, resolveRange } from "@/lib/server/ba-engine";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const sp = req.nextUrl.searchParams;
  const ov = await getBaOverview(rid, resolveRange(sp), sp.get("data") || "real");

  const menu: Record<string, number[]> = { star: [], plowhorse: [], puzzle: [], dog: [] };
  for (const it of ov.items) {
    if (it.class && menu[it.class]) menu[it.class].push(it.productId);
  }
  const topSellers = ov.items.slice().sort((a, b) => b.qty - a.qty).slice(0, 5).map((i) => i.productId);
  const highMargin = ov.items.filter((i) => i.marginPct != null).sort((a, b) => (b.marginPct ?? 0) - (a.marginPct ?? 0)).slice(0, 5).map((i) => i.productId);
  const slowMovers = ov.items.slice().sort((a, b) => a.qty - b.qty).slice(0, 5).map((i) => i.productId);

  // Build deterministic profit proposals & persist/refresh pending ones
  const existing = await db.query<any>("SELECT * FROM ba_proposals WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 12", [rid]);
  const decided = existing.filter((r) => r.status !== "pending");
  const generated: any[] = [];

  const plow = ov.items.find((i) => i.class === "plowhorse") || ov.profitEngine.highFoodCostItems[0];
  if (plow) {
    const targetPrice = Math.ceil((plow.price * 1.06) / 1000) * 1000;
    const pid = `prop-reprice-${plow.productId}`;
    if (!decided.some((d) => d.id === pid)) {
      generated.push({
        id: pid,
        type: "combo_reprice",
        title: `Tối ưu giá bán ${plow.name} (chống đội Food Cost)`,
        problem: `${plow.name} bán chạy nhưng Food Cost đang cao, làm mỏng biên lãi ròng.`,
        evidence: [`Giá hiện tại ${plow.price.toLocaleString("vi-VN")}₫`, `Giá vốn ${plow.unitCost?.toLocaleString("vi-VN") ?? "?"}₫`],
        proposal: `Tăng nhẹ lên ${targetPrice.toLocaleString("vi-VN")}₫ hoặc bán kèm Trà đào để bảo vệ biên lãi.`,
        change: { productId: plow.productId, newPrice: targetPrice },
        expected: { cost: (plow.unitCost ?? 0) * Math.max(1, plow.qty), revenue: targetPrice * Math.max(1, plow.qty), grossProfit: (targetPrice - (plow.unitCost ?? 0)) * Math.max(1, plow.qty), deltaGrossProfit: (targetPrice - plow.price) * Math.max(1, plow.qty), assumptions: ["Giữ nguyên sản lượng bán"] },
        customerImpact: "low",
        impactNote: "Mức tăng < 7%, nằm trong vùng chấp nhận của khách.",
      });
    }
  }
  const puzzle = ov.items.find((i) => i.class === "puzzle") || ov.items.find((i) => (i.marginPct ?? 0) > 65);
  if (puzzle) {
    const pid = `prop-promote-${puzzle.productId}`;
    if (!decided.some((d) => d.id === pid)) {
      generated.push({
        id: pid,
        type: "promote_item",
        title: `Đẩy mạnh gợi ý AI cho ${puzzle.name} (Biên lãi ${puzzle.marginPct ?? 70}%)`,
        problem: `${puzzle.name} có biên lợi nhuận rất cao nhưng lượt gọi chưa tương xứng tiềm năng.`,
        evidence: [`Biên gộp ${puzzle.marginPct ?? 70}%`, `Số lượng bán ${puzzle.qty}`],
        proposal: `Gắn cờ Bếp đề xuất để Mia chủ động Upsell món này trên khung chat.`,
        change: { productId: puzzle.productId, is_recommended: true },
        expected: { cost: (puzzle.unitCost ?? 0) * (puzzle.qty + 15), revenue: puzzle.price * (puzzle.qty + 15), grossProfit: (puzzle.price - (puzzle.unitCost ?? 0)) * (puzzle.qty + 15), deltaGrossProfit: (puzzle.price - (puzzle.unitCost ?? 0)) * 15, assumptions: ["Tăng thêm 15 phần/kỳ qua Mia Upsell"] },
        customerImpact: "low",
        impactNote: "Tăng trải nghiệm ghép món cho khách.",
      });
    }
  }

  for (const p of generated) {
    await db.query(
      `INSERT INTO ba_proposals(id,restaurant_id,type,title,payload,status) VALUES($1,$2,$3,$4,$5::jsonb,'pending')
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, payload = EXCLUDED.payload WHERE ba_proposals.status = 'pending'`,
      [p.id, rid, p.type, p.title, JSON.stringify(p)],
    );
  }
  const latest = await db.query<any>("SELECT * FROM ba_proposals WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 12", [rid]);
  const proposals = latest.map((r) => ({ id: r.id, ...r.payload, status: r.status }));

  return NextResponse.json({ proposals, menu, topSellers, highMargin, slowMovers, missing: ov.missing, usesDemo: ov.usesDemo });
}
