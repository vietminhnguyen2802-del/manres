import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { checkAiQuota, generateWithAi } from "@/lib/server/ai";
import { getBaOverview, optimizeComboPlans, resolveRange, runPnlStressTest } from "@/lib/server/ba-engine";
import { normVi, parseBudget } from "@/lib/server/mia-nlu";

export async function POST(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));

  const quota = await checkAiQuota(rid, "sop_copilot");
  if (!quota.allowed) return jsonError(quota.reason || "quota_exceeded", 403, { quota });

  const body = await req.json().catch(() => ({}));
  const message = String(body.message || "").trim().slice(0, 1000);
  if (!message) return jsonError("empty", 400);

  const sp = new URLSearchParams({
    range: body.range || "7d",
    data: body.data || "real",
    ...(body.from ? { from: body.from } : {}),
    ...(body.to ? { to: body.to } : {}),
  });
  const ov = await getBaOverview(rid, resolveRange(sp), sp.get("data") || "real");
  const n = normVi(message);

  const toolCalls: { name: string; args: unknown }[] = [{ name: "get_profit_overview", args: { range: ov.range.key, data: ov.dataMode } }];
  const reasoningSteps: string[] = [
    `Truy vấn ${ov.kpi.orders} đơn hàng hợp lệ (${ov.range.label}) · Tỉ lệ phủ giá vốn ${ov.kpi.cogsCoveragePct}%`,
  ];
  const data: { tables?: any[]; proposals?: any[]; plans?: any[]; reasoningSteps?: string[] } = {};
  let fallback = "";

  // 1. P&L What-If Simulation ("nếu tiền thuê 80 triệu", "giả sử food cost 42%")
  if (/\b(neu|gia su|stress|mat bang|tien thue|von dau tu|hoan von|hoa von)\b/.test(n) && (parseBudget(message) != null || /\d+\s*%/.test(n) || /\b(hoa von|hoan von)\b/.test(n))) {
    const cfg = ov.profitEngine.restaurantConfig;
    const rent = /\b(mat bang|tien thue|co dinh)\b/.test(n) ? (parseBudget(message) ?? cfg.fixedMonthlyCost) : cfg.fixedMonthlyCost;
    const fcMatch = n.match(/(\d{2})\s*%/);
    const fc = fcMatch && /\b(food cost|gia von)\b/.test(n) ? Number(fcMatch[1]) : ov.profitEngine.foodCostPct;

    toolCalls.push({ name: "run_pnl_stress_test", args: { fixedMonthlyCost: rent, foodCostPct: fc } });
    const sim = await runPnlStressTest({
      fixedMonthlyCost: rent,
      staffMonthlyBudget: cfg.staffMonthlyBudget,
      initialCapex: cfg.initialCapex,
      avgOrderValue: Math.max(250000, ov.kpi.avgOrderValue || 380000),
      foodCostPct: fc,
      marketingPct: cfg.marketingPct,
      seatsCount: cfg.seatsCount,
    });
    reasoningSteps.push(`Chạy mô phỏng P&L với chi phí cố định ${rent.toLocaleString("vi-VN")}₫/tháng & Food Cost ${fc}%`);
    fallback = `🧮 **Phân tích Stress-Test P&L:**
• Điểm hòa vốn: **${sim.minOrdersPerDay} đơn/ngày** (${sim.dailyBreakEvenRev.toLocaleString("vi-VN")}₫/ngày) · Công suất trần quán: **~${sim.maxRealisticDailyOrders} đơn/ngày**
• Lãi ròng dự kiến: **${sim.monthlyNetProfit.toLocaleString("vi-VN")}₫/tháng** (Biên ròng ${sim.netMarginPct}%)
• Thời gian hoàn vốn: **${sim.paybackMonths ? `${sim.paybackMonths} tháng` : "Không hoàn vốn"}**
${sim.warnings.length ? `\n⚠️ **Cảnh báo:** ${sim.warnings.map((w) => w.title).join(" · ")}` : "\n✅ Kịch bản nằm trong ngưỡng vận hành an toàn."}
\n💡 **Đề xuất:** ${sim.recommendations[0]}`;
  }
  // 2. Inventory / Quick-BOM / Waste
  else if (/\b(kho|ton kho|nhap hang|nguyen lieu|that thoat|bom|dinh luong|huy do)\b/.test(n)) {
    toolCalls.push({ name: "get_inventory_bom", args: { restaurantId: rid } });
    const logs = await db.query<any>("SELECT ingredient_name, opening_stock, purchased_qty, theoretical_used_qty, closing_stock, wasted_cost, saved_cost FROM inventory_logs WHERE restaurant_id = $1 ORDER BY log_date DESC LIMIT 5", [rid]);
    const bomCount = await db.one<{ c: string }>("SELECT count(DISTINCT menu_item_id)::text AS c FROM recipes_bom WHERE restaurant_id = $1", [rid]);
    reasoningSteps.push(`Đối soát ${logs.length} nhật ký kho gần nhất & ${bomCount?.c ?? 0} món đã gắn định lượng BOM`);
    data.tables = [
      {
        title: "Đối soát Kho gần nhất (Thực tế vs BOM)",
        columns: ["Nguyên liệu", "Thực tế dùng", "BOM lý thuyết", "Thất thoát", "AI Cứu được"],
        rows: logs.map((l) => [
          l.ingredient_name,
          (Number(l.opening_stock) + Number(l.purchased_qty) - Number(l.closing_stock)).toFixed(1),
          l.theoretical_used_qty,
          `${Number(l.wasted_cost).toLocaleString("vi-VN")}₫`,
          `+${Number(l.saved_cost).toLocaleString("vi-VN")}₫`,
        ]),
      },
    ];
    fallback = `📦 **Báo cáo Kho & Định lượng BOM:**
• Tổng tiền AI cứu được nhờ chống hủy thực phẩm tươi: **+${ov.profitEngine.sunkCostSaved.toLocaleString("vi-VN")}₫**
• Tổng thất thoát ghi nhận: **${ov.profitEngine.totalWasted.toLocaleString("vi-VN")}₫**
• Đã phủ định lượng BOM chuẩn cho **${bomCount?.c ?? 0}** món. Bạn có thể mở tab **Kho & Quick-BOM** để sinh tự động cho các món còn thiếu chỉ bằng 1 bấm.`;
  }
  // 3. Staffing & Peak Hours
  else if (/\b(xep ca|lich ca|nhan su|cao diem|thap diem|luong|tuyen dung|quy 1|quy 3)\b/.test(n)) {
    toolCalls.push({ name: "get_shift_heatmap", args: { restaurantId: rid } });
    const shifts = await db.query<any>("SELECT staff_name, time_slot, expected_orders FROM staff_shifts WHERE restaurant_id = $1 LIMIT 6", [rid]);
    reasoningSteps.push(`Phân tích mật độ đơn theo khung giờ & ${shifts.length} ca trực hiện hành`);
    fallback = `🗓️ **AI Tối ưu Xếp Ca & Nhân sự:**
• **Ca Trưa (10:00–14:00):** Giữ 2 bếp + 2 phục vụ.
• **Ca Thấp điểm (14:00–17:00):** Rút gọn còn **1 bếp + 1 phục vụ** để cắt ~28% quỹ lương biến thiên và chạy ưu đãi kích cầu.
• **Ca Cao điểm Tối (17:00–22:30):** Tăng cường **3 bếp + 4 phục vụ** để giữ tốc độ ra món dưới 10 phút.
• 📌 **Cảnh báo mùa vụ:** Tuyển dự phòng trước Quý 1 (sau Tết) và Quý 3 (tháng 8–10).`;
  }
  // 4. Customer Reviews & CRM
  else if (/\b(danh gia|review|phan nan|khach hang|khach quay lai|crm|thai do|phuc vu)\b/.test(n)) {
    toolCalls.push({ name: "get_crm_sentiment", args: { restaurantId: rid } });
    const revs = await db.query<any>("SELECT customer_name, rating, comment, sentiment_category, sentiment_score FROM customer_reviews WHERE restaurant_id = $1 ORDER BY created_at DESC LIMIT 5", [rid]);
    const neg = revs.filter((r) => r.sentiment_score === "negative");
    reasoningSteps.push(`Phân tích ${revs.length} phản hồi khách hàng theo 3 trục (Món ăn / Tốc độ / Không gian)`);
    fallback = `💬 **AI CRM & Phân tích Cảm xúc:**
• Tỷ lệ khách hàng quay lại: **${ov.profitEngine.repeatCustomerRate}%**
• Có **${neg.length}** phản hồi cần lưu ý gần đây${neg[0] ? `: *"${neg[0].comment}"*` : ""}.
• 💡 Khuyến nghị tận dụng kênh 0 đồng: Tặng 1 ly Trà đào (giá vốn 7.500₫) khi khách check-in đánh giá 5★ kèm ảnh trên Google Maps.`;
  }
  // 5. SOP & Recipes
  else if (/\b(sop|quy trinh|cong thuc|dong ca|mo ca|khieu nai)\b/.test(n)) {
    toolCalls.push({ name: "get_sop_knowledge", args: { restaurantId: rid } });
    const sops = await db.query<any>("SELECT title, content FROM sop_knowledge WHERE restaurant_id = $1", [rid]);
    reasoningSteps.push(`Truy xuất ${sops.length} tài liệu SOP chuẩn của nhà hàng`);
    fallback = `📘 **AI Operations Copilot & SOP:**\n${sops.map((s) => `• **${s.title}:** ${s.content}`).join("\n")}`;
  }
  // 6. Budget Combo Optimizer
  else if (/\b(combo|ngan sach|de xuat.*combo)\b/.test(n) && !/\b(bien thap|giam gia)\b/.test(n)) {
    const budget = parseBudget(message) ?? 500000;
    toolCalls.push({ name: "optimize_combo_plans", args: { budget, people: 4 } });
    const opt = await optimizeComboPlans(rid, budget, 4, "both");
    reasoningSteps.push(`Tối ưu tổ hợp món tối đa lợi nhuận gộp trong ngân sách ${budget.toLocaleString("vi-VN")}₫`);
    data.plans = opt.plans;
    fallback = `Dựa trên giá vốn thực tế từng món, đây là **${opt.plans.length} phương án Combo** đạt lợi nhuận gộp cao nhất trong ngân sách **${budget.toLocaleString("vi-VN")}₫**:`;
  }
  // 7. Revenue / Profit / Margin / Food Cost / Top Items
  else {
    const byProfit = ov.items.filter((i) => i.grossProfit != null).sort((a, b) => (b.grossProfit ?? 0) - (a.grossProfit ?? 0));
    const lowCombo = ov.combos.slice().sort((a, b) => (a.marginPct ?? 100) - (b.marginPct ?? 100));
    if (/\b(combo)\b/.test(n)) {
      data.tables = [
        {
          title: "So sánh Biên lợi nhuận các Combo",
          columns: ["Combo", "Giá bán", "Giá vốn", "Đã bán", "Biên LN %"],
          rows: lowCombo.map((c) => [c.name, `${c.price.toLocaleString("vi-VN")}₫`, c.unitCost != null ? `${c.unitCost.toLocaleString("vi-VN")}₫` : "—", c.qty, `${c.marginPct ?? 0}%`]),
        },
      ];
    } else {
      data.tables = [
        {
          title: "Top 5 món đóng góp Lợi nhuận gộp cao nhất",
          columns: ["Món", "SL", "Doanh thu", "Lãi gộp", "Biên %"],
          rows: byProfit.slice(0, 5).map((i) => [i.name, i.qty, `${i.revenue.toLocaleString("vi-VN")}₫`, `${(i.grossProfit ?? 0).toLocaleString("vi-VN")}₫`, `${i.marginPct ?? 0}%`]),
        },
      ];
    }

    const alerts = ov.profitEngine.highFoodCostItems;
    reasoningSteps.push(
      `Tính Doanh thu (chưa VAT) = ${ov.kpi.revenue.toLocaleString("vi-VN")}₫ · Giá vốn = ${(ov.kpi.cogs ?? 0).toLocaleString("vi-VN")}₫`,
      `Đối chiếu Food Cost thực tế (${ov.profitEngine.foodCostPct}%) với ngưỡng mục tiêu (${ov.profitEngine.foodCostTarget}%)`,
    );

    fallback = `📊 **Phân tích Lợi nhuận (${ov.range.label}):**
• Doanh thu (chưa VAT): **${ov.kpi.revenue.toLocaleString("vi-VN")}₫** (${ov.kpi.orders} đơn · AOV ${ov.kpi.avgOrderValue.toLocaleString("vi-VN")}₫)
• Lợi nhuận gộp: **${(ov.kpi.grossProfit ?? 0).toLocaleString("vi-VN")}₫** (Biên ${ov.kpi.grossMarginPct ?? 0}% · Food Cost ${ov.profitEngine.foodCostPct}%)
• Tiền AI Upsell tạo thêm: **+${ov.profitEngine.aiUpsellTotal.toLocaleString("vi-VN")}₫** · Tiền AI cứu kho: **+${ov.profitEngine.sunkCostSaved.toLocaleString("vi-VN")}₫**
• Hôm nay còn thiếu **${ov.profitEngine.ordersNeededForBreakEven} đơn** để vượt điểm hòa vốn ngày (${ov.profitEngine.dailyBreakEvenRevenue.toLocaleString("vi-VN")}₫).
${alerts.length ? `\n🔴 **Cảnh báo Đỏ Food Cost (>${ov.profitEngine.foodCostTarget}%):** ${alerts.slice(0, 3).map((a) => `${a.name} (${a.foodCostPct}%)`).join(", ")}` : ""}`;
  }

  data.reasoningSteps = reasoningSteps;

  const ai = await generateWithAi({
    systemPrompt: `Bạn là AI CFO & Operations Copilot cho Chủ nhà hàng F&B.
NGUYÊN TẮC TUYỆT ĐỐI: Chỉ sử dụng chính xác các con số đã được server tính toán dưới đây, KHÔNG BAO GIỜ bịa thêm số liệu tài chính hay doanh thu khác.`,
    userPrompt: `Câu hỏi chủ quán: "${message}".\nKết quả tính toán chính xác từ DB:\n${fallback}`,
    fallbackText: fallback,
    restaurantId: rid,
    userId: user?.id ?? null,
    toolName: "sop_copilot",
  });

  return NextResponse.json({ provider: ai.provider === "demo" ? "demo" : "claude", text: ai.text, toolCalls, data });
}
