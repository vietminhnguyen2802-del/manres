"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, PackageCheck, CalendarClock, MessageSquareHeart, CreditCard, AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert } from "lucide-react";
import { fmt } from "@/lib/i18n";
import { useApp } from "@/components/Providers";

function errLabel(code?: string): string {
  if (code === "subscription_expired") return "Gói thuê bao đã hết hạn — AI nâng cao đang bị khóa. Vui lòng gia hạn ở tab Gói SaaS.";
  if (code === "subscription_cancelled") return "Gói thuê bao đã bị thu hồi/hủy — Vui lòng kích hoạt lại gói.";
  if (code === "quota_exceeded") return "Đã hết hạn mức lượt AI tháng này — Nâng cấp gói để mở rộng Quota.";
  if (code === "feature_locked") return "Tính năng này yêu cầu nâng cấp lên gói Growth hoặc Chain Pro.";
  return code || "Không thực hiện được";
}

export function BomInventoryPanel({ onChanged }: { onChanged?: () => void }) {
  const { toast } = useApp();
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [stockForm, setStockForm] = useState({ ingredient_name: "Ba chỉ bò Mỹ nhập khẩu", opening_stock: 10, purchased_qty: 12, theoretical_used_qty: 14.5, closing_stock: 7.2, unit_cost: 195000 });

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/profit-engine/bom");
    if (r.ok) setD(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const generateBom = async () => {
    setBusy(true);
    const r = await fetch("/api/admin/profit-engine/bom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "generate_bom" }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return toast(errLabel(j.error), "err");
    toast(`AI Quick-BOM đã sinh định lượng tự động cho ${j.generatedCount} món!`);
    load();
    onChanged?.();
  };

  const submitStock = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await fetch("/api/admin/profit-engine/bom", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "reconcile_stock", ...stockForm }) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return toast(errLabel(j.error), "err");
    toast(`Đã đối soát kho & ghi nhận ${fmt(j.log.saved_cost)} tiền cứu thất thoát!`);
    load();
    onChanged?.();
  };

  if (!d) return <div className="skeleton h-64 rounded-3xl" />;

  return (
    <div className="space-y-5" data-testid="bom-inventory-panel">
      <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <span className="eyebrow">Công cụ AI #4 · Xóa rào cản nhập liệu</span>
          <h2 className="mt-1 text-xl font-bold">AI Quick-BOM &amp; Dự Báo Chống Thất Thoát Kho</h2>
          <p className="text-xs text-muted">
            Đã phủ BOM <b>{d.summary.bomCoverageCount}</b> món · Còn <b>{d.missingBomProducts.length}</b> món chưa có định lượng · Tiền AI cứu được: <b className="text-green-300">{fmt(d.summary.totalSaved)}</b>
          </p>
        </div>
        <button type="button" disabled={busy || d.missingBomProducts.length === 0} onClick={generateBom} className="btn-primary">
          <Sparkles size={16} />{d.missingBomProducts.length ? `AI Sinh định lượng cho ${d.missingBomProducts.length} món` : "Đã đủ BOM 100% thực đơn"}
        </button>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {/* 14-day Restock Forecast */}
        <div className="card space-y-3 p-5">
          <h3 className="flex items-center gap-2 font-semibold"><PackageCheck size={17} className="text-secondary" />Dự báo nhập hàng (14 ngày + hệ số cuối tuần)</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-muted"><tr><th className="pb-2">Nguyên liệu</th><th className="pb-2 text-right">Đã dùng 14d</th><th className="pb-2 text-right">Đề xuất nhập 3 ngày tới</th></tr></thead>
              <tbody>
                {d.forecasts.map((f: any) => (
                  <tr key={f.ingredient} className="border-t border-line">
                    <td className="py-2 font-medium">{f.ingredient}<div className="text-[11px] text-muted">{f.note}</div></td>
                    <td className="py-2 text-right tabular-nums">{f.used14d} {f.unit}</td>
                    <td className="py-2 text-right font-bold tabular-nums text-secondary">{f.suggestedNext3dOrder} {f.unit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Daily Stock Reconciliation */}
        <form onSubmit={submitStock} className="card space-y-3 p-5">
          <h3 className="font-semibold">Đối soát cuối ngày: Tiêu hao thực tế vs. Lý thuyết BOM</h3>
          <p className="text-xs text-muted">Công thức: Tiêu hao thực tế = Tồn đầu + Nhập − Tồn cuối</p>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="col-span-2 text-muted">Tên nguyên liệu<input className="input mt-1" value={stockForm.ingredient_name} onChange={(e) => setStockForm({ ...stockForm, ingredient_name: e.target.value })} /></label>
            <label className="text-muted">Tồn đầu (kg)<input type="number" step="0.1" className="input mt-1" value={stockForm.opening_stock} onChange={(e) => setStockForm({ ...stockForm, opening_stock: +e.target.value })} /></label>
            <label className="text-muted">Nhập thêm (kg)<input type="number" step="0.1" className="input mt-1" value={stockForm.purchased_qty} onChange={(e) => setStockForm({ ...stockForm, purchased_qty: +e.target.value })} /></label>
            <label className="text-muted">BOM lý thuyết (kg)<input type="number" step="0.1" className="input mt-1" value={stockForm.theoretical_used_qty} onChange={(e) => setStockForm({ ...stockForm, theoretical_used_qty: +e.target.value })} /></label>
            <label className="text-muted">Tồn cuối cân thực tế (kg)<input type="number" step="0.1" className="input mt-1" value={stockForm.closing_stock} onChange={(e) => setStockForm({ ...stockForm, closing_stock: +e.target.value })} /></label>
          </div>
          <button className="btn-primary w-full" disabled={busy}>Chốt kiểm kho &amp; Tính tiền cứu thất thoát</button>
        </form>
      </div>

      {/* Inventory Reconciliation Logs */}
      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 font-semibold">Lịch sử đối soát kho &amp; Chống hủy thực phẩm tươi</h3>
        <table className="w-full min-w-[680px] text-xs">
          <thead className="text-left uppercase text-muted"><tr><th className="pb-2">Nguyên liệu</th><th>Đầu + Nhập − Cuối</th><th>BOM Lý thuyết</th><th className="text-right">Thất thoát</th><th className="text-right">AI Cứu được</th></tr></thead>
          <tbody>
            {d.inventoryLogs.map((l: any) => {
              const actual = (Number(l.opening_stock) + Number(l.purchased_qty) - Number(l.closing_stock)).toFixed(1);
              return (
                <tr key={l.id} className="border-t border-line">
                  <td className="py-2 font-medium">{l.ingredient_name} <span className="text-muted">({String(l.log_date).slice(0, 10)})</span></td>
                  <td className="tabular-nums">{actual} {l.unit}</td>
                  <td className="tabular-nums">{l.theoretical_used_qty} {l.unit}</td>
                  <td className="text-right tabular-nums text-red-300">{fmt(l.wasted_cost)}</td>
                  <td className="text-right font-bold tabular-nums text-green-300">+{fmt(l.saved_cost)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function ShiftsAndCrmPanel() {
  const { toast } = useApp();
  const [shifts, setShifts] = useState<any>(null);
  const [crm, setCrm] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [s, c] = await Promise.all([fetch("/api/admin/profit-engine/shifts").then((r) => r.json()), fetch("/api/admin/profit-engine/crm").then((r) => r.json())]);
    setShifts(s);
    setCrm(c);
  }, []);
  useEffect(() => { load(); }, [load]);

  const applyShifts = async () => {
    setBusy(true);
    const r = await fetch("/api/admin/profit-engine/shifts", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (r.ok) { toast("Đã áp dụng lịch xếp ca AI cho ngày mai!"); load(); }
    else toast(errLabel(j.error), "err");
  };

  if (!shifts || !crm) return <div className="skeleton h-64 rounded-3xl" />;

  const axisName: Record<string, string> = { food_quality: "Chất lượng món", service_speed: "Tốc độ phục vụ", space_attitude: "Không gian & Thái độ" };

  return (
    <div className="space-y-6">
      {/* Shift Optimizer */}
      <div className="card space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="eyebrow flex items-center gap-1.5"><CalendarClock size={13} />Công cụ AI #5 · Tối ưu quỹ lương biến thiên</span>
            <h2 className="mt-1 text-xl font-bold">AI Xếp Ca Theo Lưu Lượng Cao Điểm / Thấp Điểm</h2>
          </div>
          <button type="button" disabled={busy} onClick={applyShifts} className="btn-primary btn-sm"><Sparkles size={14} />Áp dụng lịch ca AI ngày mai</button>
        </div>
        {shifts.seasonalAlert && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-warn/40 bg-warn/10 px-4 py-2.5 text-xs text-amber-100">
            <AlertTriangle size={16} className="shrink-0 text-warn" /><span>{shifts.seasonalAlert.message}</span>
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          {shifts.recommendations.map((rec: any) => (
            <div key={rec.slot} className="rounded-2xl bg-black/25 p-4 ring-1 ring-inset ring-white/10">
              <div className="font-bold text-secondary">{rec.slot}</div>
              <div className="mt-1 text-xs text-muted">Lưu lượng: {rec.traffic} ({rec.ordersObserved} đơn mẫu)</div>
              <div className="mt-2 flex gap-2 text-xs">
                <span className="chip bg-primary/20 text-orange-200">Bếp: {rec.recommendedKitchen}</span>
                <span className="chip bg-sky-500/20 text-sky-200">Phục vụ: {rec.recommendedFloor}</span>
              </div>
              <p className="mt-2 text-xs text-neutral-300">{rec.payrollNote}</p>
            </div>
          ))}
        </div>
      </div>

      {/* CRM & 3-Axis Sentiment */}
      <div className="card space-y-4 p-5">
        <div>
          <span className="eyebrow flex items-center gap-1.5"><MessageSquareHeart size={13} />Công cụ AI #6 · Tích sản khách hàng</span>
          <h2 className="mt-1 text-xl font-bold">AI Phân Tích Đánh Giá 3 Trục &amp; Đồng Bộ Chuỗi (CHARM)</h2>
        </div>
        {crm.consistencyAlert && (
          <div className="flex items-center gap-2.5 rounded-2xl border border-danger/40 bg-danger/10 px-4 py-2.5 text-xs text-red-100">
            <ShieldAlert size={16} className="shrink-0 text-danger" /><span>{crm.consistencyAlert}</span>
          </div>
        )}
        <div className="grid gap-3 md:grid-cols-3">
          {crm.axisStats.map((a: any) => (
            <div key={a.axis} className="rounded-2xl bg-black/25 p-4 ring-1 ring-inset ring-white/10">
              <div className="text-xs text-muted">{axisName[a.axis] ?? a.axis}</div>
              <div className="mt-1 text-2xl font-bold text-secondary">{a.avgRating} ★</div>
              <div className="mt-1 text-xs text-neutral-300">Tích cực: {a.positive} · Cần xử lý: {a.negative}</div>
            </div>
          ))}
        </div>
        <div className="space-y-2">
          {crm.reviews.slice(0, 4).map((r: any) => (
            <div key={r.id} className="rounded-2xl bg-white/[.03] p-3 text-xs ring-1 ring-inset ring-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <b>{r.customer_name} · {r.rating}★</b>
                <span className="chip bg-white/10">{r.branch_name} · {axisName[r.sentiment_category]}</span>
              </div>
              <p className="mt-1 text-neutral-300">&ldquo;{r.comment}&rdquo;</p>
              {r.ai_reply_suggestion && <p className="mt-1 text-secondary">🤖 Gợi ý phản hồi: {r.ai_reply_suggestion}</p>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function BillingSandboxPanel({ onChanged }: { onChanged?: () => void } = {}) {
  const { toast } = useApp();
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/saas/plans");
    if (r.ok) setD(await r.json());
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (payload: any) => {
    setBusy(true);
    const r = await fetch("/api/saas/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) return toast(errLabel(j.error), "err");
    toast(j.message || `Đã kích hoạt hóa đơn ${j.invoiceCode}`);
    await load();
    onChanged?.();
  };

  if (!d) return <div className="skeleton h-64 rounded-3xl" />;
  const sub = d.subscription;
  const pct = sub ? Math.min(100, Math.round((sub.ai_used_count / Math.max(1, sub.ai_quota_monthly)) * 100)) : 0;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border-2 border-warn/60 bg-warn/15 px-4 py-3 text-xs font-semibold text-amber-100 sm:text-sm">
        CHẾ ĐỘ MÔ PHỎNG THANH TOÁN (DEMO SANDBOX): Hệ thống đang chạy ở chế độ trình diễn phục vụ đánh giá cuộc thi. Mọi thao tác mua gói, nâng cấp hoặc gia hạn sẽ kích hoạt thành công tức thì mà không phát sinh giao dịch tiền thật.
      </div>

      <div className="card grid gap-4 p-5 md:grid-cols-2">
        <div className="space-y-2">
          <span className="eyebrow">Gói thuê bao hiện tại</span>
          <h2 className="text-2xl font-bold">{sub?.plan_name ?? "—"}</h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className={`chip ${sub?.status === "active" ? "bg-success/20 text-green-300" : sub?.status === "expiring_soon" ? "bg-warn/20 text-amber-200" : "bg-danger/20 text-red-300"}`}>
              Trạng thái: {sub?.status}
            </span>
            <span className="chip bg-white/10">Hạn: {sub?.end_date ? String(sub.end_date).slice(0, 10) : "—"}</span>
          </div>
          <div className="pt-2">
            <div className="mb-1 flex justify-between text-xs text-muted"><span>AI Quota đã dùng</span><b className="text-white">{sub?.ai_used_count} / {sub?.ai_quota_monthly} lượt ({pct}%)</b></div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-secondary" style={{ width: `${pct}%` }} /></div>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wider text-secondary">Kiểm thử vòng đời gói (Giám khảo &amp; Super Admin)</div>
          <div className="flex flex-wrap gap-2">
            <Link href="/pricing" className="btn-primary btn-sm"><CreditCard size={14} />Mua / Nâng cấp gói (Demo)</Link>
            <button type="button" disabled={busy} onClick={() => act({ action: "subscribe", planCode: "chain_pro", cycleMonths: 1 })} className="btn-ghost btn-sm"><RefreshCw size={14} />Kích hoạt nhanh Chain Pro</button>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" disabled={busy} onClick={() => act({ action: "simulate_expiring" })} className="btn-ghost btn-sm border border-warn/40 text-amber-200">1. Mô phỏng sắp hết hạn (1 ngày)</button>
            <button type="button" disabled={busy} onClick={() => act({ action: "simulate_expired" })} className="btn-ghost btn-sm border border-danger/40 text-red-200">2. Mô phỏng hết hạn ngay (Khóa AI)</button>
            <button type="button" disabled={busy} onClick={() => act({ action: "revoke" })} className="btn-ghost btn-sm border border-danger/40 text-red-300">3. Thu hồi/hủy gói</button>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto p-5">
        <h3 className="mb-3 font-semibold">Lịch sử hóa đơn Demo Sandbox</h3>
        <table className="w-full min-w-[540px] text-xs">
          <thead className="text-left uppercase text-muted"><tr><th className="pb-2">Mã hóa đơn</th><th>Gói</th><th>Chu kỳ</th><th className="text-right">Số tiền</th><th>Ghi chú</th></tr></thead>
          <tbody>
            {d.invoices.map((inv: any) => (
              <tr key={inv.id} className="border-t border-line">
                <td className="py-2 font-mono font-bold text-secondary">{inv.invoice_code}</td>
                <td>{inv.plan_name}</td>
                <td>{inv.cycle_months} tháng</td>
                <td className="text-right tabular-nums">{fmt(Number(inv.amount))}</td>
                <td className="text-muted">{inv.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
