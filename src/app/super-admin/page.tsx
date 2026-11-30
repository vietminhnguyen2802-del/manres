"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Shield, DollarSign, Cpu, TrendingUp, LogOut, LayoutDashboard, RefreshCw, Ban, AlertTriangle, Clock } from "lucide-react";
import { fmt } from "@/lib/i18n";
import { useApp } from "@/components/Providers";
import { Logo } from "@/components/Header";

export default function SuperAdminPage() {
  const router = useRouter();
  const { toast } = useApp();
  const [d, setD] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch("/api/super-admin/overview");
    if (r.status === 401 || r.status === 403) return router.push("/login");
    if (r.ok) setD(await r.json());
  }, [router]);
  useEffect(() => { load(); }, [load]);

  const actTenant = async (id: number, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    const r = await fetch(`/api/super-admin/tenants/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(false);
    if (r.ok) { toast(msg); load(); } else toast("Không thực hiện được", "err");
  };

  const toggleSandbox = async () => {
    const r = await fetch("/api/super-admin/overview", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ demoSandbox: !d.demoSandbox }) });
    if (r.ok) { toast(`Đã ${!d.demoSandbox ? "bật" : "tắt"} Demo Sandbox toàn hệ thống`); load(); }
  };

  if (!d) return <div className="grid h-[60vh] place-items-center text-muted">Đang tải cổng Super Admin…</div>;
  const ue = d.unitEconomics;

  return (
    <div className="space-y-6 pb-10">
      <header className="flex flex-wrap items-center gap-3 rounded-3xl border border-violet-500/30 bg-surface p-4">
        <Logo compact />
        <div className="mr-auto">
          <div className="flex items-center gap-2"><Shield size={17} className="text-violet-400" /><h1 className="text-xl font-bold">Super Admin — Cổng Quản Trị Tối Cao SaaS</h1></div>
          <p className="text-xs text-muted">Đòn bẩy 3: Chứng minh Unit Economics nền tảng (MRR − Chi phí Token AI − Hạ tầng = Biên lãi gộp 70–85%)</p>
        </div>
        <button type="button" onClick={toggleSandbox} className={`btn-sm rounded-full px-3.5 font-bold ${d.demoSandbox ? "bg-warn/20 text-amber-200 ring-1 ring-warn/50" : "bg-white/10 text-muted"}`}>
          Demo Sandbox: {d.demoSandbox ? "BẬT" : "TẮT"}
        </button>
        <Link href="/admin" className="btn-ghost btn-sm"><LayoutDashboard size={15} />Xem Dashboard Nhà hàng</Link>
        <button className="icon-btn" onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}><LogOut size={16} /></button>
      </header>

      {/* Unit Economics Cards */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={DollarSign} title="Doanh thu thuê gói (MRR)" val={fmt(ue.totalMrr)} sub={`${ue.activeTenantsCount}/${ue.totalTenantsCount} nhà hàng đang hoạt động`} tone="from-primary/25" />
        <StatCard icon={Cpu} title="Chi phí API Token AI thực tế" val={fmt(ue.totalTokenCostVnd)} sub={`~$${ue.totalTokenCostUsd} USD (đã kiểm soát Quota)`} tone="from-sky-500/20" />
        <StatCard icon={RefreshCw} title="Chi phí hạ tầng Cloud" val={fmt(ue.infraMonthlyVnd)} sub="Vercel + PostgreSQL Serverless" tone="from-white/10" />
        <StatCard icon={TrendingUp} title="Biên lợi nhuận gộp SaaS" val={`${ue.grossMarginPct}%`} sub={`Lãi gộp nền tảng: ${fmt(ue.grossProfitVnd)}/tháng (Mục tiêu 70–85%)`} tone="from-success/25" highlight />
      </div>

      {/* Multi-Tenant Control Table */}
      <div className="card overflow-x-auto p-5">
        <h2 className="mb-4 text-lg font-bold">Quản lý Multi-Tenant &amp; Phân bổ Gói / AI Quota</h2>
        <table className="w-full min-w-[920px] text-xs">
          <thead className="text-left uppercase text-muted">
            <tr><th className="pb-3">Nhà hàng (Tenant)</th><th>Gói hiện tại</th><th>Trạng thái</th><th>AI Quota</th><th>Chi phí Token</th><th className="text-right">Quyền tối cao Super Admin</th></tr>
          </thead>
          <tbody>
            {d.tenants.map((t: any) => {
              const pct = Math.min(100, Math.round((t.ai_used_count / Math.max(1, t.ai_quota_monthly)) * 100));
              return (
                <tr key={t.id} className="border-t border-line align-middle">
                  <td className="py-3.5">
                    <div className="font-bold text-sm">{t.name}</div>
                    <div className="text-muted">Chủ quán: {t.owner_email} · {t.branch_count} chi nhánh</div>
                  </td>
                  <td>
                    <div className="font-semibold text-secondary">{t.plan_name}</div>
                    <div className="text-muted">{fmt(Number(t.price_monthly || 0))}/tháng</div>
                  </td>
                  <td>
                    <span className={`chip ${t.sub_status === "active" ? "bg-success/20 text-green-300" : t.sub_status === "expiring_soon" ? "bg-warn/20 text-amber-200" : "bg-danger/20 text-red-300"}`}>
                      {t.sub_status}
                    </span>
                  </td>
                  <td>
                    <div className="tabular-nums">{t.ai_used_count} / {t.ai_quota_monthly} ({pct}%)</div>
                    <div className="mt-1 h-1.5 w-28 overflow-hidden rounded-full bg-white/10"><div className="h-full bg-secondary" style={{ width: `${pct}%` }} /></div>
                  </td>
                  <td className="tabular-nums">${Number(t.token_cost_usd).toFixed(4)}</td>
                  <td className="text-right">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "grant_plan", planCode: "chain_pro", days: 30 }, `Đã cấp Chain Pro cho ${t.name}`)} className="btn-primary btn-sm">Cấp Chain Pro</button>
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "extend_days", days: 30 }, `Đã cộng +30 ngày cho ${t.name}`)} className="btn-ghost btn-sm">+30 ngày</button>
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "reset_quota" }, `Đã reset AI Quota cho ${t.name}`)} className="btn-ghost btn-sm">Reset Quota</button>
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "set_status", status: "expiring_soon" }, `Đã đặt sắp hết hạn (1 ngày)`)} title="Mô phỏng sắp hết hạn" className="icon-btn !h-8 !w-8 text-amber-300"><Clock size={14} /></button>
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "set_status", status: "expired" }, `Đã đặt hết hạn (khóa AI)`)} title="Mô phỏng hết hạn" className="icon-btn !h-8 !w-8 text-orange-300"><AlertTriangle size={14} /></button>
                      <button disabled={busy} onClick={() => actTenant(t.id, { action: "set_status", status: "cancelled" }, `Đã thu hồi gói của ${t.name}`)} title="Thu hồi gói" className="icon-btn !h-8 !w-8 text-red-300"><Ban size={14} /></button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Platform Invoices */}
      <div className="card overflow-x-auto p-5">
        <h2 className="mb-3 font-bold">Nhật ký giao dịch thuê bao SaaS</h2>
        <table className="w-full min-w-[640px] text-xs">
          <thead className="text-left uppercase text-muted"><tr><th className="pb-2">Mã hóa đơn</th><th>Nhà hàng</th><th>Gói</th><th className="text-right">Số tiền</th><th>Ghi chú</th></tr></thead>
          <tbody>
            {d.invoices.map((inv: any) => (
              <tr key={inv.id} className="border-t border-line">
                <td className="py-2 font-mono font-bold text-secondary">{inv.invoice_code}</td>
                <td>{inv.restaurant_name}</td>
                <td>{inv.plan_name}</td>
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

function StatCard({ icon: I, title, val, sub, tone, highlight }: any) {
  return (
    <div className={`card bg-gradient-to-br ${tone} to-surface p-5 ${highlight ? "border-success/40" : ""}`}>
      <span className="mb-3 grid h-9 w-9 place-items-center rounded-xl bg-black/30"><I size={18} /></span>
      <div className="text-xs text-muted">{title}</div>
      <div className={`mt-1 text-2xl font-extrabold tabular-nums ${highlight ? "text-green-300" : "text-white"}`}>{val}</div>
      <div className="mt-1 text-xs text-neutral-300">{sub}</div>
    </div>
  );
}
