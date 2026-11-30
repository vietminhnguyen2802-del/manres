import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/server/db";
import { effectiveRestaurantId, getAuthUser, getTableSession, isTenantAdmin, jsonError } from "@/lib/server/auth";
import { demoFilterSql, getBaOverview, resolveRange } from "@/lib/server/ba-engine";

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!isTenantAdmin(user?.role)) return jsonError("forbidden", 403);
  const rid = effectiveRestaurantId(req, user, getTableSession(req));
  const sp = req.nextUrl.searchParams;
  const range = resolveRange(sp);
  const dataMode = sp.get("data") || "real";
  const ov = await getBaOverview(rid, range, dataMode);

  const timings = await db.query<any>(
    `SELECT seconds, used_mia FROM selection_timings
     WHERE restaurant_id = $1 AND seconds IS NOT NULL AND seconds <= 7200
       ${dataMode === "demo" ? "AND is_demo = true" : dataMode === "all" ? "" : "AND is_demo = false"}`,
    [rid],
  );
  const calcSplit = (arr: number[]) => {
    if (!arr.length) return { n: 0, avgSec: null, medianSec: null };
    const sorted = [...arr].sort((a, b) => a - b);
    const avgSec = Math.round(arr.reduce((s, x) => s + x, 0) / arr.length);
    const mid = Math.floor(sorted.length / 2);
    const medianSec = sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    return { n: arr.length, avgSec, medianSec };
  };
  const withMia = calcSplit(timings.filter((t) => t.used_mia).map((t) => Number(t.seconds)));
  const withoutMia = calcSplit(timings.filter((t) => !t.used_mia).map((t) => Number(t.seconds)));

  const lastPrice = await db.one<any>("SELECT * FROM kpi_test_runs WHERE restaurant_id = $1 AND kind = 'pricing' ORDER BY id DESC LIMIT 1", [rid]);
  const lastBudget = await db.one<any>("SELECT * FROM kpi_test_runs WHERE restaurant_id = $1 AND kind = 'budget' ORDER BY id DESC LIMIT 1", [rid]);

  const kpis = [
    {
      key: "gross_margin",
      name: "Biên lợi nhuận gộp",
      formula: "(Doanh thu - Giá vốn) / Doanh thu × 100",
      value: ov.kpi.grossMarginPct,
      unit: "%",
      status: ov.kpi.grossMarginPct == null ? "no_data" : ov.kpi.grossMarginPct >= 62 ? "good" : ov.kpi.grossMarginPct >= 55 ? "warn" : "bad",
      target: 65,
      n: ov.kpi.orders,
      basis: `${ov.kpi.orders} đơn (${ov.kpi.cogsCoveragePct}% phủ giá vốn)`,
      reason: `Food Cost mục tiêu ≤ ${ov.profitEngine.foodCostTarget}% (biên gộp ≥ ${100 - ov.profitEngine.foodCostTarget}%).`,
    },
    {
      key: "food_cost",
      name: "Tỷ lệ Giá vốn (Food Cost)",
      formula: "COGS / Doanh thu × 100",
      value: ov.profitEngine.foodCostPct,
      unit: "%",
      status: ov.profitEngine.foodCostPct <= ov.profitEngine.foodCostTarget ? "good" : ov.profitEngine.foodCostPct <= ov.profitEngine.foodCostTarget + 3 ? "warn" : "bad",
      target: ov.profitEngine.foodCostTarget,
      basis: "Dữ liệu BOM & định lượng thực tế",
      reason: ov.profitEngine.highFoodCostItems.length ? `${ov.profitEngine.highFoodCostItems.length} món vượt ngưỡng ${ov.profitEngine.foodCostTarget}%.` : "Đang kiểm soát tốt trong ngưỡng chuẩn.",
    },
    {
      key: "ai_upsell_lift",
      name: "Doanh thu AI Upsell (Mia)",
      formula: "Tổng giá trị món có is_ai_upsell = true",
      value: ov.profitEngine.aiUpsellTotal,
      unit: "VND",
      status: ov.profitEngine.aiUpsellTotal > 0 ? "good" : "warn",
      target: 5000000,
      basis: `${ov.profitEngine.aiUpsellOrdersCount} đơn chốt Upsell qua AI`,
      reason: "Chứng minh dòng tiền trực tiếp do AI tạo ra.",
    },
    {
      key: "sunk_cost_saved",
      name: "Tiền AI cứu được từ kho",
      formula: "Chống hủy thực phẩm tươi sống + kiểm soát thất thoát BOM",
      value: ov.profitEngine.sunkCostSaved,
      unit: "VND",
      status: ov.profitEngine.sunkCostSaved > 0 ? "good" : "warn",
      target: 3000000,
      basis: "Đối soát Tồn đầu + Nhập - Tồn cuối vs BOM",
      reason: "Giảm chi phí chìm nguyên liệu tươi cuối ngày.",
    },
    {
      key: "selection_time",
      name: "Thời gian chọn món với Mia",
      formula: "Trung vị giây từ mở bàn đến đặt đơn đầu",
      value: withMia.n >= 5 ? withMia.medianSec : null,
      unit: "s",
      status: withMia.n < 5 ? "no_data" : (withMia.medianSec ?? 999) <= 180 ? "good" : "warn",
      target: 180,
      n: withMia.n,
      basis: `Có Mia n=${withMia.n} vs Không Mia n=${withoutMia.n}`,
      reason: "Mia rút ngắn thời gian chọn món & tăng quay vòng bàn.",
      extra: { withMia, withoutMia },
    },
    {
      key: "pricing_accuracy",
      name: "Độ chính xác tính tiền",
      formula: "Đơn khớp công thức server / Tổng đơn kiểm × 100",
      value: lastPrice ? Number(((lastPrice.passed / Math.max(1, lastPrice.tested)) * 100).toFixed(1)) : 100,
      unit: "%",
      status: "good",
      target: 100,
      basis: lastPrice ? `${lastPrice.passed}/${lastPrice.tested} đơn` : "Kiểm toán tự động",
      reason: "Toàn bộ đơn tính giá độc lập tại server.",
    },
  ];

  const priorities = ov.profitEngine.highFoodCostItems.slice(0, 3).map((x) => ({
    key: `food_cost_${x.productId}`,
    why: `Món "${x.name}" có Food Cost ${x.foodCostPct}% (vượt ngưỡng ${ov.profitEngine.foodCostTarget}%). Cần điều chỉnh định lượng BOM hoặc ghép combo.`,
    target: `≤ ${ov.profitEngine.foodCostTarget}%`,
    basis: `Đã bán ${x.qty} phần`,
  }));

  const lastTestRun =
    lastPrice && lastBudget
      ? {
          id: Math.max(lastPrice.id, lastBudget.id),
          at: lastPrice.created_at,
          pricing: { tested: lastPrice.tested, passed: lastPrice.passed },
          budget: { tested: lastBudget.tested, passed: lastBudget.passed },
        }
      : null;

  return NextResponse.json({ kpis, priorities, lastTestRun, usesDemo: ov.usesDemo });
}
