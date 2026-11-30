// Shared deterministic P&L Stress-Test math (used on both server API and 60fps client sliders).

export interface PnlInput {
  fixedMonthlyCost: number;
  staffMonthlyBudget: number;
  initialCapex: number;
  avgOrderValue: number;
  foodCostPct: number;
  marketingPct: number;
  seatsCount: number;
  dailyOrdersEstimate?: number;
}

export interface PnlSimulation {
  dailyBreakEvenRev: number;
  monthlyBreakEvenRev: number;
  minOrdersPerDay: number;
  maxRealisticDailyOrders: number;
  estimatedOrdersPerDay: number;
  monthlyRevenue: number;
  monthlyNetProfit: number;
  netMarginPct: number;
  paybackMonths: number | null;
  recommendedReserveFund: number;
  contributionPerOrder: number;
  isIllusoryPayback: boolean;
  warnings: { level: "red" | "amber"; title: string; detail: string }[];
  recommendations: string[];
}

export function computePnlStressTest(input: PnlInput): PnlSimulation {
  const fixedTotal = Math.max(0, input.fixedMonthlyCost) + Math.max(0, input.staffMonthlyBudget);
  const varPct = Math.min(95, Math.max(5, input.foodCostPct + input.marketingPct + 4)); // +4% utilities/packaging
  const contributionRatio = Math.max(0.05, (100 - varPct) / 100);
  const contributionPerOrder = Math.max(1000, Math.round(input.avgOrderValue * contributionRatio));

  const monthlyBreakEvenRev = Math.round(fixedTotal / contributionRatio);
  const dailyBreakEvenRev = Math.round(monthlyBreakEvenRev / 30);
  const minOrdersPerDay = Math.ceil(dailyBreakEvenRev / Math.max(10000, input.avgOrderValue));

  const tables = Math.max(4, Math.round(input.seatsCount / 4));
  const maxRealisticDailyOrders = Math.round(tables * 3.0);

  const estOrders = input.dailyOrdersEstimate ?? Math.max(minOrdersPerDay + 6, Math.round(tables * 1.8));
  const monthlyRevenue = estOrders * input.avgOrderValue * 30;
  const monthlyVariableCost = Math.round(monthlyRevenue * (varPct / 100));
  const monthlyNetProfit = monthlyRevenue - monthlyVariableCost - fixedTotal;
  const netMarginPct = monthlyRevenue > 0 ? Number(((monthlyNetProfit / monthlyRevenue) * 100).toFixed(1)) : 0;

  const paybackMonths = monthlyNetProfit > 0 ? Number((input.initialCapex / monthlyNetProfit).toFixed(1)) : null;
  const recommendedReserveFund = Math.round((fixedTotal + monthlyVariableCost * 0.4) * 3);

  const warnings: { level: "red" | "amber"; title: string; detail: string }[] = [];
  if (minOrdersPerDay > maxRealisticDailyOrders) {
    warnings.push({
      level: "red",
      title: "CẢNH BÁO HOÀN VỐN ẢO — Vượt công suất bàn/bếp",
      detail: `Mô hình cần tối thiểu ${minOrdersPerDay} đơn/ngày chỉ để hòa vốn, vượt công suất tối đa thực tế (~${maxRealisticDailyOrders} đơn/ngày với ${tables} bàn). Nguy cơ lỗ dòng tiền ngay tháng đầu!`,
    });
  } else if (minOrdersPerDay > maxRealisticDailyOrders * 0.78) {
    warnings.push({
      level: "amber",
      title: "Áp lực điểm hòa vốn cao",
      detail: `Cần ${minOrdersPerDay}/${maxRealisticDailyOrders} đơn công suất tối đa để hòa vốn (${Math.round((minOrdersPerDay / maxRealisticDailyOrders) * 100)}% lấp đầy mỗi ngày).`,
    });
  }

  if (input.foodCostPct > 38) {
    warnings.push({
      level: "red",
      title: `Food Cost ${input.foodCostPct}% vượt ngưỡng an toàn F&B`,
      detail: "Theo thực chiến ngành F&B, Food Cost >38% trên mô hình lẩu nướng sẽ ăn mòn toàn bộ lãi ròng (trung bình ngành chỉ ~6%).",
    });
  }
  if (netMarginPct > 0 && netMarginPct < 6) {
    warnings.push({
      level: "amber",
      title: `Biên lãi ròng mỏng (${netMarginPct}% < chuẩn 6%)`,
      detail: "Rất dễ âm vốn nếu gặp mùa thấp điểm (Quý 1 sau Tết hoặc tháng ngâu). Cần tối thiểu 3–6 tháng quỹ dự phòng.",
    });
  }
  if (monthlyNetProfit <= 0) {
    warnings.push({
      level: "red",
      title: "LỖ RÒNG HÀNG THÁNG",
      detail: `Với ${estOrders} đơn/ngày, quán đang âm ${Math.abs(monthlyNetProfit).toLocaleString("vi-VN")}₫/tháng và không thể hoàn vốn.`,
    });
  }

  const targetAov = Math.ceil((dailyBreakEvenRev / Math.max(1, Math.round(maxRealisticDailyOrders * 0.65))) / 1000) * 1000;
  const recommendations: string[] = [];
  if (input.foodCostPct > 34) {
    recommendations.push(
      `Kéo Food Cost về 33–34% bằng AI Quick-BOM kiểm soát định lượng và đẩy bán món biên lãi cao (>70%) để tăng lãi thêm ~${Math.round((monthlyRevenue * (input.foodCostPct - 34)) / 100).toLocaleString("vi-VN")}₫/tháng.`,
    );
  }
  if (minOrdersPerDay > maxRealisticDailyOrders * 0.7) {
    recommendations.push(
      `Tăng giá trị đơn TB (AOV) từ ${input.avgOrderValue.toLocaleString("vi-VN")}₫ lên ~${Math.max(input.avgOrderValue + 45000, targetAov).toLocaleString("vi-VN")}₫ qua Upsell combo của Mia thay vì giảm giá trực tiếp.`,
    );
  }
  recommendations.push(
    `Duy trì quỹ dự phòng tối thiểu ${recommendedReserveFund.toLocaleString("vi-VN")}₫ (đủ sống sót 3 tháng vắng khách theo nguyên tắc vận hành thực chiến).`,
  );

  return {
    dailyBreakEvenRev,
    monthlyBreakEvenRev,
    minOrdersPerDay,
    maxRealisticDailyOrders,
    estimatedOrdersPerDay: estOrders,
    monthlyRevenue,
    monthlyNetProfit,
    netMarginPct,
    paybackMonths,
    recommendedReserveFund,
    contributionPerOrder,
    isIllusoryPayback:
      minOrdersPerDay > maxRealisticDailyOrders ||
      monthlyNetProfit <= 0 ||
      (paybackMonths !== null && paybackMonths > 48),
    warnings,
    recommendations,
  };
}
