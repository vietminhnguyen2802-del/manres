"use client";
import { Sparkles, ShieldCheck, Target, AlertTriangle, TrendingUp } from "lucide-react";
import { fmt } from "@/lib/i18n";

export interface ProfitEngineSummary {
  aiUpsellTotal: number;
  aiUpsellOrdersCount: number;
  sunkCostSaved: number;
  totalWasted: number;
  todayRevenue: number;
  todayOrders: number;
  todayUpsell: number;
  dailyBreakEvenRevenue: number;
  ordersNeededForBreakEven: number;
  breakEvenPct: number;
  foodCostPct: number;
  foodCostTarget: number;
  highFoodCostItems: { productId: number; name: string; price: number; unitCost: number; foodCostPct: number; qty: number }[];
  repeatCustomerRate: number;
}

export function ProfitGauges({ data }: { data: ProfitEngineSummary | null | undefined }) {
  if (!data) {
    return (
      <div className="grid gap-3 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="skeleton h-36 rounded-3xl" />)}
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="ai-profit-gauges">
      <div className="grid gap-4 md:grid-cols-3">
        {/* Gauge 1: Tiền AI kiếm thêm */}
        <div className="card border-t-2 border-t-primary p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-300"><Sparkles size={14} />AI Upsell</span>
            <span className="text-xs text-muted">{data.aiUpsellOrdersCount} đơn chốt</span>
          </div>
          <div className="mt-2.5 text-[13px] text-neutral-300">Tiền AI kiếm thêm</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-white">{fmt(data.aiUpsellTotal)}</div>
          <div className="mt-2.5 flex items-center gap-1.5 text-xs text-green-300">
            <TrendingUp size={13} />
            <span>Hôm nay: <b>+{fmt(data.todayUpsell)}</b></span>
          </div>
        </div>

        {/* Gauge 2: Tiền AI cứu được */}
        <div className="card border-t-2 border-t-success p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-300"><ShieldCheck size={14} />Kho BOM</span>
            <span className="text-xs text-muted">Thất thoát: {fmt(data.totalWasted)}</span>
          </div>
          <div className="mt-2.5 text-[13px] text-neutral-300">Tiền AI cứu được</div>
          <div className="mt-1 text-2xl font-bold tabular-nums text-green-300">{fmt(data.sunkCostSaved)}</div>
          <div className="mt-2.5 text-xs text-muted">
            Chống hủy thực phẩm tươi &amp; kiểm soát định lượng
          </div>
        </div>

        {/* Gauge 3: Live Break-even Tracker */}
        <div className="card border-t-2 border-t-secondary p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary"><Target size={14} />Hòa vốn ngày</span>
            <span className="text-xs font-bold tabular-nums text-white">{data.breakEvenPct}%</span>
          </div>
          <div className="mt-2.5 text-[13px] text-neutral-300">Doanh thu / Mục tiêu ngày</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold tabular-nums text-secondary">{fmt(data.todayRevenue)}</span>
            <span className="text-xs tabular-nums text-muted">/ {fmt(data.dailyBreakEvenRevenue)}</span>
          </div>
          <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-secondary transition-all duration-700" style={{ width: `${data.breakEvenPct}%` }} />
          </div>
          <div className="mt-2 text-xs text-neutral-300">
            {data.ordersNeededForBreakEven > 0
              ? <>Còn thiếu <b className="text-secondary">{data.ordersNeededForBreakEven} đơn</b> để có lãi ròng</>
              : <span className="text-green-300">✓ Đã vượt điểm hòa vốn ({data.todayOrders} đơn)</span>}
          </div>
        </div>
      </div>

      {/* Red Food Cost Guard Strip */}
      {data.highFoodCostItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-danger/35 bg-danger/[.08] px-4 py-3 text-[13px]">
          <AlertTriangle size={17} className="shrink-0 text-danger" />
          <div className="flex-1 text-neutral-200">
            <b className="text-red-300">Cảnh báo Food Cost (&gt;{data.foodCostTarget}%):</b>{" "}
            {data.highFoodCostItems.slice(0, 3).map((x) => `${x.name} (${x.foodCostPct}%)`).join(" · ")}
          </div>
          <span className="chip bg-white/10 text-neutral-200">Khách quay lại: {data.repeatCustomerRate}%</span>
        </div>
      )}
    </div>
  );
}
