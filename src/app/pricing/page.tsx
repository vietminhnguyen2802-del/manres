"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Check, Sparkles, ShieldCheck, X, Loader2, ArrowRight } from "lucide-react";
import { fmt } from "@/lib/i18n";
import { useApp } from "@/components/Providers";
import { Sheet } from "@/components/ui";

export default function PricingPage() {
  const { toast } = useApp();
  const [d, setD] = useState<any>(null);
  const [me, setMe] = useState<any>(null);
  const [cycle, setCycle] = useState<1 | 6 | 12>(1);
  const [checkoutPlan, setCheckoutPlan] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [invoice, setInvoice] = useState<any>(null);

  const load = useCallback(async () => {
    const [p, u] = await Promise.all([fetch("/api/saas/plans").then((r) => r.json()), fetch("/api/auth/me").then((r) => r.json())]);
    setD(p);
    setMe(u.user ?? null);
  }, []);
  useEffect(() => { load(); }, [load]);

  const discountPct = cycle === 12 ? 15 : cycle === 6 ? 8 : 0;
  const calcTotal = (monthly: number) => Math.round(monthly * cycle * (1 - discountPct / 100));

  async function confirmDemoPay() {
    if (!checkoutPlan) return;
    setBusy(true);
    const r = await fetch("/api/saas/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "subscribe", planCode: checkoutPlan.code, cycleMonths: cycle }),
    });
    const j = await r.json();
    setBusy(false);
    if (!r.ok) {
      toast(r.status === 403 ? "Vui lòng đăng nhập bằng tài khoản Chủ quán hoặc Super Admin để kích hoạt gói." : j.error, "err");
      return;
    }
    setInvoice(j);
    setCheckoutPlan(null);
    toast(`Đã kích hoạt ${j.planName} (${j.invoiceCode})!`);
    load();
  }

  return (
    <div className="container-x space-y-8 py-10">
      {/* Mandatory Demo Sandbox Banner */}
      <div className="rounded-3xl border-2 border-warn/60 bg-warn/15 p-4 text-center text-xs font-semibold leading-relaxed text-amber-100 sm:text-sm" data-testid="sandbox-banner">
        CHẾ ĐỘ MÔ PHỎNG THANH TOÁN (DEMO SANDBOX): Hệ thống đang chạy ở chế độ trình diễn phục vụ đánh giá cuộc thi. Mọi thao tác mua gói, nâng cấp hoặc gia hạn sẽ kích hoạt thành công tức thì mà không phát sinh giao dịch tiền thật.
      </div>

      <div className="mx-auto max-w-2xl text-center">
        <span className="eyebrow">AI Profit Engine SaaS F&amp;B</span>
        <h1 className="h-display mt-2 text-4xl sm:text-5xl">Bảng Giá Gói Thuê Bao Thông Minh</h1>
        <p className="mt-3 text-sm text-muted sm:text-base">
          Khác với POS truyền thống chỉ ghi chép lịch sử, nền tảng đóng vai trò CFO &amp; Chốt sale AI bảo vệ biên lãi ròng 70–85% Unit Economics.
        </p>

        <div className="mt-6 inline-flex gap-1 rounded-full bg-white/[.05] p-1 ring-1 ring-inset ring-white/10">
          {([1, 6, 12] as const).map((m) => (
            <button key={m} onClick={() => setCycle(m)}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${cycle === m ? "bg-secondary text-neutral-900" : "text-muted hover:text-white"}`}>
              {m} tháng {m === 6 ? "(-8%)" : m === 12 ? "(-15%)" : ""}
            </button>
          ))}
        </div>
      </div>

      {invoice && (
        <div className="mx-auto max-w-xl rounded-3xl border border-success/50 bg-success/10 p-5 text-sm">
          <div className="flex items-center gap-2 font-bold text-green-300"><ShieldCheck size={18} />Kích hoạt thành công (Demo Sandbox)</div>
          <div className="mt-2 grid gap-1 text-xs text-neutral-200">
            <div>Mã hóa đơn: <b className="font-mono text-secondary">{invoice.invoiceCode}</b></div>
            <div>Gói: <b>{invoice.planName}</b> · Chu kỳ: <b>{invoice.cycleMonths} tháng</b> · Số tiền: <b>{fmt(invoice.amount)}</b></div>
          </div>
          <div className="mt-3 flex gap-2">
            <Link href="/admin" className="btn-primary btn-sm">Vào Dashboard Chủ quán <ArrowRight size={14} /></Link>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        {(d?.plans ?? []).map((p: any) => {
          const isCurrent = d?.subscription?.plan_code === p.code;
          const features: string[] = p.enabled_features_json ?? [];
          const featLabels: Record<string, string> = {
            qr_menu: "Menu QR điện tử tại bàn & Gọi phục vụ",
            mia_upsell: "AI Mia Tư vấn món & Smart Upsell",
            basic_breakeven: "Báo cáo doanh thu & Điểm hòa vốn cơ bản",
            menu_engineering: "AI Menu Engineering & Cảnh báo Đỏ Food Cost",
            sop_copilot: "AI Operations Copilot, SOP & Quiz nhân viên",
            quick_bom_inventory: "AI Quick-BOM tự động & Dự báo chống thất thoát kho",
            pnl_simulator: "AI Stress-Test Tài chính & Giả lập P&L",
            shift_optimizer: "AI Xếp ca thông minh theo giờ cao/thấp điểm",
            crm_sentiment: "AI Phân tích cảm xúc 3 trục & CRM đa điểm",
            multi_branch_compare: "So sánh đồng bộ chuẩn CHARM/CHAMPS liên chi nhánh",
          };
          return (
            <div key={p.code} className={`card flex flex-col justify-between p-6 ${p.code === "growth" ? "border-2 border-primary/70 bg-gradient-to-b from-primary/10 to-surface" : ""}`}>
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-xl font-bold">{p.name}</h2>
                  {p.code === "growth" && <span className="chip shrink-0 whitespace-nowrap bg-primary-strong text-white"><Sparkles size={11} />Phổ biến</span>}
                  {isCurrent && <span className="chip shrink-0 whitespace-nowrap bg-success/20 text-green-300">Đang dùng</span>}
                </div>
                <div className="mt-4 flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold tabular-nums text-secondary">{fmt(calcTotal(p.price_monthly))}</span>
                  <span className="text-xs text-muted">/ {cycle} tháng</span>
                </div>
                <div className="mt-1 text-xs text-muted">
                  Tối đa {p.max_branches >= 999 ? "Không giới hạn" : p.max_branches} chi nhánh · {p.max_staff >= 999 ? "Không giới hạn" : p.max_staff} nhân viên · <b>{p.ai_quota_monthly.toLocaleString("vi-VN")} lượt AI/tháng</b>
                </div>
                <ul className="mt-5 space-y-2.5 text-xs text-neutral-200">
                  {features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check size={15} className="mt-0.5 shrink-0 text-success" />
                      <span>{featLabels[f] ?? f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-6 pt-4 border-t border-line">
                {me && ["admin", "tenant_admin", "super_admin"].includes(me.role) ? (
                  <button type="button" onClick={() => setCheckoutPlan(p)} className={`w-full ${p.code === "growth" ? "btn-primary" : "btn-ghost"}`}>
                    {isCurrent ? "Gia hạn gói này (Demo)" : "Chọn & Nâng cấp (Demo)"}
                  </button>
                ) : (
                  <Link href="/login" className="btn-ghost w-full">Đăng nhập Chủ quán để kích hoạt</Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Checkout Modal with Mandatory Sandbox Notice */}
      <Sheet open={!!checkoutPlan} onClose={() => setCheckoutPlan(null)} label="Demo Sandbox Checkout">
        {checkoutPlan && (
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xl font-bold">Xác nhận gói {checkoutPlan.name}</h3>
              <button className="icon-btn" onClick={() => setCheckoutPlan(null)}><X size={18} /></button>
            </div>
            <div className="rounded-2xl border border-warn/50 bg-warn/15 p-3 text-xs font-semibold text-amber-100">
              CHẾ ĐỘ MÔ PHỎNG THANH TOÁN (DEMO SANDBOX): Thao tác này sẽ kích hoạt gói và cấp hóa đơn INV-DEMO tức thì, không trừ tiền thật.
            </div>
            <div className="space-y-2 rounded-2xl bg-black/30 p-4 text-sm">
              <div className="flex justify-between"><span className="text-muted">Gói thuê bao</span><b>{checkoutPlan.name}</b></div>
              <div className="flex justify-between"><span className="text-muted">Chu kỳ</span><b>{cycle} tháng {discountPct > 0 ? `(Giảm ${discountPct}%)` : ""}</b></div>
              <div className="flex justify-between"><span className="text-muted">Hạn mức AI</span><b>{checkoutPlan.ai_quota_monthly.toLocaleString("vi-VN")} lượt/tháng</b></div>
              <div className="flex justify-between border-t border-line pt-2 text-base"><span className="font-bold">Tổng thanh toán mô phỏng</span><b className="text-secondary">{fmt(calcTotal(checkoutPlan.price_monthly))}</b></div>
            </div>
            <button type="button" disabled={busy} onClick={confirmDemoPay} className="btn-primary h-12 w-full text-base" data-testid="confirm-demo-checkout">
              {busy && <Loader2 size={18} className="animate-spin" />}Xác nhận thanh toán mô phỏng (Demo)
            </button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
