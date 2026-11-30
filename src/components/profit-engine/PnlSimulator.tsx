"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertOctagon, CheckCircle2, Database, Flame, Save, SlidersHorizontal, Sparkles } from "lucide-react";
import { fmt } from "@/lib/i18n";
import { computePnlStressTest, type PnlInput } from "@/lib/pnl-math";
import { useApp } from "@/components/Providers";

const DEFAULT_FORM: PnlInput = {
  fixedMonthlyCost: 45000000,
  staffMonthlyBudget: 38000000,
  initialCapex: 650000000,
  avgOrderValue: 380000,
  foodCostPct: 35,
  marketingPct: 5,
  seatsCount: 48,
  dailyOrdersEstimate: 24,
};

export function PnlSimulator({
  lockedReason,
  onUpgrade,
  onSaved,
}: {
  lockedReason?: string | null;
  onUpgrade?: () => void;
  onSaved?: () => void;
} = {}) {
  const { toast } = useApp();
  const [form, setForm] = useState<PnlInput>(DEFAULT_FORM);
  const [actuals, setActuals] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sim = useMemo(() => computePnlStressTest(form), [form]);

  // 3-Case Sensitivity Matrix (-20% low season, Base, +20% peak)
  const sensitivity = useMemo(() => {
    const baseOrders = form.dailyOrdersEstimate ?? 20;
    return [
      { label: "Mùa vắng (-20% khách)", orders: Math.max(1, Math.round(baseOrders * 0.8)) },
      { label: "Kịch bản hiện tại", orders: baseOrders },
      { label: "Cao điểm (+20% khách)", orders: Math.round(baseOrders * 1.2) },
    ].map((c) => ({ ...c, res: computePnlStressTest({ ...form, dailyOrdersEstimate: c.orders }) }));
  }, [form]);

  useEffect(() => {
    fetch("/api/admin/profit-engine/pnl")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.defaults) setForm(j.defaults);
        if (j?.actuals) setActuals(j.actuals);
      })
      .catch(() => {});
    return () => {
      if (syncTimer.current) clearTimeout(syncTimer.current);
    };
  }, []);

  if (lockedReason) {
    return (
      <div className="card space-y-3 border-danger/40 bg-danger/[.06] p-6 text-center" data-testid="pnl-locked">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-danger/15 text-red-300"><AlertOctagon size={24} /></div>
        <h2 className="text-lg font-bold text-red-100">AI Stress-Test P&amp;L đang tạm khóa</h2>
        <p className="mx-auto max-w-md text-sm text-neutral-300">{lockedReason}</p>
        {onUpgrade && <button type="button" onClick={onUpgrade} className="btn-primary">Mở khóa / Gia hạn gói ngay (Demo)</button>}
      </div>
    );
  }

  const scheduleServerSync = (next: PnlInput) => {
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(async () => {
      setSyncing(true);
      await fetch("/api/admin/profit-engine/pnl", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      }).catch(() => {});
      setSyncing(false);
    }, 450);
  };

  const update = (k: keyof PnlInput, v: number) => {
    const next = { ...form, [k]: v };
    setForm(next);
    scheduleServerSync(next);
  };

  const loadActuals = () => {
    if (!actuals) return;
    const next: PnlInput = {
      ...form,
      avgOrderValue: actuals.actualAov,
      foodCostPct: actuals.actualFoodCostPct,
      dailyOrdersEstimate: actuals.actualDailyOrders,
    };
    setForm(next);
    scheduleServerSync(next);
    toast("Đã nạp đúng số liệu thực tế 30 ngày gần nhất của quán!");
  };

  const saveConfig = async () => {
    setSaving(true);
    const r = await fetch("/api/admin/profit-engine/pnl", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, foodCostTarget: form.foodCostPct }),
    });
    setSaving(false);
    if (r.ok) {
      toast("Đã lưu cấu hình chi phí thật vào CSDL — Đồng hồ Hòa vốn ngày & Cảnh báo Food Cost đã cập nhật!");
      onSaved?.();
    } else {
      toast("Không lưu được cấu hình", "err");
    }
  };

  // Cost structure slices (% of monthly revenue)
  const rev = Math.max(1, sim.monthlyRevenue);
  const foodPct = Math.min(100, form.foodCostPct);
  const staffPct = Math.min(100, Number(((form.staffMonthlyBudget / rev) * 100).toFixed(1)));
  const fixedPct = Math.min(100, Number(((form.fixedMonthlyCost / rev) * 100).toFixed(1)));
  const mktPct = form.marketingPct + 4;
  const netPct = sim.netMarginPct;

  return (
    <div className="space-y-5" data-testid="pnl-simulator">
      {/* Real 30-day Actual Baseline Banner */}
      {actuals && (
        <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl bg-black/25 p-3">
            <div className="text-xs text-muted">Thực tế 30 ngày · Số đơn/ngày</div>
            <div className="mt-1 text-lg font-bold tabular-nums">{actuals.actualDailyOrders} đơn/ngày</div>
            <div className="text-[11px] text-neutral-400">Tổng {actuals.orders30d} đơn / {actuals.activeDays} ngày bán</div>
          </div>
          <div className="rounded-xl bg-black/25 p-3">
            <div className="text-xs text-muted">Thực tế · Giá trị đơn TB (AOV)</div>
            <div className="mt-1 text-lg font-bold tabular-nums text-secondary">{fmt(actuals.actualAov)}</div>
            <div className="text-[11px] text-neutral-400">Từ hóa đơn thật chưa VAT</div>
          </div>
          <div className="rounded-xl bg-black/25 p-3">
            <div className="text-xs text-muted">Thực tế · Tỷ lệ Giá vốn</div>
            <div className={`mt-1 text-lg font-bold tabular-nums ${actuals.actualFoodCostPct > 38 ? "text-red-300" : "text-green-300"}`}>{actuals.actualFoodCostPct}%</div>
            <div className="text-[11px] text-neutral-400">COGS {fmt(actuals.cogs30d)} / DT {fmt(actuals.rev30d)}</div>
          </div>
          <div className="flex flex-col justify-center gap-2 rounded-xl bg-black/25 p-3">
            <button type="button" onClick={loadActuals} className="btn-ghost btn-sm w-full"><Database size={14} />Nạp số liệu thật vào mô phỏng</button>
            <button type="button" disabled={saving} onClick={saveConfig} className="btn-primary btn-sm w-full"><Save size={14} />{saving ? "Đang lưu…" : "Lưu cấu hình chi phí quán"}</button>
          </div>
        </div>
      )}

      <div className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <span className="eyebrow flex items-center gap-1.5"><SlidersHorizontal size={13} />Hoạch định Tài chính &amp; Giả lập P&amp;L</span>
            <h2 className="mt-1 text-xl font-bold">Thiết lập Chi phí Vận hành &amp; Stress-Test Hòa vốn</h2>
            <p className="mt-0.5 text-[13px] text-muted">Nhập hoặc kéo thanh trượt chi phí thật của quán để tính điểm hòa vốn, độ nhạy khi vắng khách và lưu vào hệ thống.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                const trap = { ...form, fixedMonthlyCost: 95000000, initialCapex: 1200000000, avgOrderValue: 290000, foodCostPct: 42, marketingPct: 12, dailyOrdersEstimate: 22 };
                setForm(trap); scheduleServerSync(trap);
              }}
              className="btn-ghost btn-sm border border-danger/40 text-red-200 hover:bg-danger/15"
            >
              Thử kịch bản &ldquo;Hoàn vốn ảo&rdquo;
            </button>
            <button
              type="button"
              onClick={() => {
                const opt = { ...form, foodCostPct: Math.min(33, form.foodCostPct), avgOrderValue: Math.max(form.avgOrderValue, 420000), marketingPct: 5 };
                setForm(opt); scheduleServerSync(opt);
              }}
              className="btn-ghost btn-sm text-secondary"
            >
              <Sparkles size={14} />Tối ưu biên lãi
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-[1.05fr_1fr]">
          {/* Exact Input + Smooth Slider Controls */}
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Slider label="Mặt bằng &amp; Chi phí cố định/tháng" unit="₫" min={10000000} max={150000000} step={1000000} value={form.fixedMonthlyCost} onChange={(v) => update("fixedMonthlyCost", v)} />
            <Slider label="Quỹ lương nhân sự/tháng" unit="₫" min={10000000} max={120000000} step={1000000} value={form.staffMonthlyBudget} onChange={(v) => update("staffMonthlyBudget", v)} />
            <Slider label="Vốn đầu tư ban đầu (CAPEX)" unit="₫" min={150000000} max={2500000000} step={25000000} value={form.initialCapex} onChange={(v) => update("initialCapex", v)} />
            <Slider label="Giá trị đơn trung bình (AOV)" unit="₫" min={120000} max={900000} step={5000} value={form.avgOrderValue} onChange={(v) => update("avgOrderValue", v)} />
            <Slider label="Tỷ lệ Giá vốn (Food Cost)" unit="%" min={20} max={55} step={0.5} value={form.foodCostPct} warn={form.foodCostPct > 38} onChange={(v) => update("foodCostPct", v)} />
            <Slider label="Ngân sách Marketing" unit="%" min={0} max={20} step={0.5} value={form.marketingPct} onChange={(v) => update("marketingPct", v)} />
            <Slider label="Quy mô chỗ ngồi" unit="ghế" min={12} max={200} step={4} value={form.seatsCount} onChange={(v) => update("seatsCount", v)} />
            <Slider label="Sản lượng dự kiến/ngày" unit="đơn" min={5} max={90} step={1} value={form.dailyOrdersEstimate ?? 24} onChange={(v) => update("dailyOrdersEstimate", v)} />
          </div>

          {/* Live Stress Test Output */}
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Metric title="Đơn tối thiểu/ngày để hòa vốn" value={`${sim.minOrdersPerDay} đơn/ngày`} sub={`Công suất trần: ~${sim.maxRealisticDailyOrders} đơn/ngày`} danger={sim.minOrdersPerDay > sim.maxRealisticDailyOrders} />
              <Metric title="Doanh thu hòa vốn/ngày" value={fmt(sim.dailyBreakEvenRev)} sub={`Tháng: ${fmt(sim.monthlyBreakEvenRev)}`} />
              <Metric title="Lãi ròng ước tính/tháng" value={fmt(sim.monthlyNetProfit)} sub={`Biên lãi ròng: ${sim.netMarginPct}%`} danger={sim.monthlyNetProfit <= 0} />
              <Metric title="Thời gian hoàn vốn thực tế" value={sim.paybackMonths ? `${sim.paybackMonths} tháng` : "Không hoàn vốn"} sub={`Quỹ dự phòng 3 tháng: ${fmt(sim.recommendedReserveFund)}`} danger={!sim.paybackMonths || sim.paybackMonths > 48} />
            </div>

            {/* Visual Cost Structure Breakdown Bar */}
            <div className="rounded-2xl bg-black/25 p-4 ring-1 ring-inset ring-white/10">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-200">Cơ cấu phân bổ 100% Doanh thu tháng ({fmt(sim.monthlyRevenue)})</span>
                <span className={`font-bold ${netPct > 0 ? "text-green-300" : "text-red-300"}`}>Lãi ròng: {netPct}%</span>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-white/10">
                <div style={{ width: `${Math.min(100, foodPct)}%` }} className="bg-primary" title={`Food Cost ${foodPct}%`} />
                <div style={{ width: `${Math.min(100, staffPct)}%` }} className="bg-sky-400" title={`Lương ${staffPct}%`} />
                <div style={{ width: `${Math.min(100, fixedPct)}%` }} className="bg-violet-400" title={`Cố định ${fixedPct}%`} />
                <div style={{ width: `${Math.min(100, mktPct)}%` }} className="bg-secondary" title={`MKT & Khác ${mktPct}%`} />
                {netPct > 0 && <div style={{ width: `${Math.min(100, netPct)}%` }} className="bg-success" title={`Lãi ròng ${netPct}%`} />}
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-300">
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-primary" />Giá vốn {foodPct}%</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-sky-400" />Lương {staffPct}%</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-violet-400" />Mặt bằng {fixedPct}%</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-secondary" />MKT+ĐH {mktPct}%</span>
                <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-success" />Lãi ròng {netPct}%</span>
              </div>
            </div>

            {sim.warnings.length > 0 ? (
              <div className="space-y-2">
                {sim.warnings.map((w, idx) => (
                  <div key={idx} className={`flex gap-2.5 rounded-2xl border p-3 text-xs ${w.level === "red" ? "border-danger/45 bg-danger/10 text-red-100" : "border-warn/45 bg-warn/10 text-amber-100"}`}>
                    <AlertOctagon size={16} className="mt-0.5 shrink-0" />
                    <div><div className="font-bold">{w.title}</div><p className="mt-0.5 opacity-90">{w.detail}</p></div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2.5 rounded-2xl border border-success/40 bg-success/10 p-3 text-xs text-green-200">
                <CheckCircle2 size={17} className="shrink-0 text-success" />
                <span>Cấu trúc P&amp;L an toàn! Biên lãi ròng đạt chuẩn vận hành F&amp;B bền vững.</span>
              </div>
            )}

            <div className="rounded-2xl bg-black/30 p-4 ring-1 ring-inset ring-white/10">
              <div className="mb-2 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-secondary">
                <span className="flex items-center gap-1.5"><Flame size={14} />Khuyến nghị tài chính AI CFO</span>
                {syncing && <span className="text-[11px] font-normal normal-case text-muted">đang đồng bộ…</span>}
              </div>
              <ul className="space-y-1.5 text-xs leading-relaxed text-neutral-300">
                {sim.recommendations.map((r, i) => <li key={i} className="flex gap-2"><span className="text-secondary">•</span><span>{r}</span></li>)}
              </ul>
            </div>
          </div>
        </div>

        {/* 3-Case Sensitivity Table */}
        <div className="mt-6 overflow-x-auto border-t border-line pt-5">
          <h3 className="mb-3 text-sm font-bold text-neutral-200">Bảng Phân Tích Độ Nhạy (Khi lượng khách biến động ±20%)</h3>
          <table className="w-full min-w-[600px] text-xs">
            <thead className="text-left uppercase text-muted">
              <tr><th className="pb-2">Kịch bản lưu lượng</th><th className="text-right">Đơn/ngày</th><th className="text-right">Doanh thu/tháng</th><th className="text-right">Lãi ròng/tháng</th><th className="text-right">Biên ròng</th><th className="text-right">Hoàn vốn</th></tr>
            </thead>
            <tbody>
              {sensitivity.map((s) => (
                <tr key={s.label} className="border-t border-line">
                  <td className="py-2.5 font-medium">{s.label}</td>
                  <td className="text-right tabular-nums">{s.orders}</td>
                  <td className="text-right tabular-nums">{fmt(s.res.monthlyRevenue)}</td>
                  <td className={`text-right font-bold tabular-nums ${s.res.monthlyNetProfit > 0 ? "text-green-300" : "text-red-300"}`}>{fmt(s.res.monthlyNetProfit)}</td>
                  <td className="text-right tabular-nums">{s.res.netMarginPct}%</td>
                  <td className="text-right tabular-nums">{s.res.paybackMonths ? `${s.res.paybackMonths} tháng` : "Âm vốn"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Slider({ label, unit, min, max, step, value, onChange, warn }: { label: string; unit: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void; warn?: boolean }) {
  const pct = Math.min(100, Math.max(0, ((value - min) / Math.max(1, max - min)) * 100));
  const trackColor = warn ? "#EF4444" : "#E85D26";
  return (
    <div className="rounded-2xl bg-black/25 p-3.5 ring-1 ring-inset ring-white/10 transition hover:ring-white/20">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-neutral-300">{label}</span>
        <div className="flex items-center gap-1">
          <input
            type="number"
            min={min}
            max={max * 2}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value) || 0)}
            aria-label={label}
            className={`w-28 rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-right text-xs font-bold tabular-nums outline-none focus:border-secondary ${warn ? "text-red-300" : "text-secondary"}`}
          />
          <span className="text-[11px] text-muted">{unit}</span>
        </div>
      </div>
      <input
        type="range"
        className="range-slider mt-3 w-full"
        style={{ background: `linear-gradient(to right, ${trackColor} ${pct}%, rgba(255,255,255,0.14) ${pct}%)` }}
        min={min}
        max={max}
        step={step}
        value={Math.min(max, Math.max(min, value))}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Metric({ title, value, sub, danger }: { title: string; value: string; sub: string; danger?: boolean }) {
  return (
    <div className={`min-w-0 rounded-2xl border p-3.5 ${danger ? "border-danger/45 bg-danger/10" : "border-line bg-black/25"}`}>
      <div className="text-[11px] text-muted">{title}</div>
      <div className={`mt-1 truncate text-[15px] font-bold tabular-nums sm:text-lg ${danger ? "text-red-300" : "text-white"}`}>{value}</div>
      <div className="mt-0.5 text-[11px] text-neutral-400">{sub}</div>
    </div>
  );
}
