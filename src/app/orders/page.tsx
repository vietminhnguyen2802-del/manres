"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Flame, Droplets, Utensils, BellRing, Receipt, Wind, QrCode, Clock, Check, X, ChefHat, Loader2, Star, Award } from "lucide-react";
import { useApp } from "@/components/Providers";
import { Sheet, timeAgo } from "@/components/ui";
import { useSSE } from "@/lib/useSSE";
import { fmt } from "@/lib/i18n";

const ICONS: Record<string, any> = { grill_replacement: Flame, charcoal: Wind, utensils: Utensils, water: Droplets, staff: BellRing, bill: Receipt };
const OTHER = ["charcoal", "utensils", "water", "staff", "bill"];
const ACTIVE = ["new", "assigned", "in_progress"];
const SR_STEPS = ["new", "assigned", "in_progress", "completed"];
const ORDER_STEPS = ["pending", "confirmed", "preparing", "serving", "completed"];
const SR_CHIP: Record<string, string> = { new: "bg-danger/15 text-red-300 ring-danger/40", assigned: "bg-secondary/15 text-secondary ring-secondary/40", in_progress: "bg-orange-500/15 text-orange-300 ring-orange-500/40", completed: "bg-success/15 text-green-300 ring-success/40", cancelled: "bg-white/5 text-muted ring-white/10" };

export default function Page() {
  const { t, lang, table, toast } = useApp();
  const [orders, setOrders] = useState<any[] | null>(null), [reqs, setReqs] = useState<any[]>([]), [confirm, setConfirm] = useState<string | null>(null), [busy, setBusy] = useState(false), [, tick] = useState(0);

  const load = useCallback(async () => {
    const [o, r] = await Promise.all([fetch("/api/orders").then((x) => x.json()), fetch("/api/service-requests").then((x) => x.json())]);
    setOrders(o.orders ?? []); setReqs(r.requests ?? []);
  }, []);
  useEffect(() => { load(); }, [load, table]);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(i); }, []);
  useSSE({
    "order.updated": (d) => { toast(`${t("orderId")} ${d.id}: ${t("status." + d.status)}`); load(); },
    "service.updated": (d) => { if (d.status === "completed") toast(`${t("req." + d.request_type)} · ${t("sr.completed")}`); load(); },
    "service.created": load,
  }, load, !!table);

  const activeOf = (type: string) => reqs.find((r) => r.request_type === type && ACTIVE.includes(r.status));
  async function send(type: string) {
    setBusy(true);
    const r = await fetch("/api/service-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type }) });
    const j = await r.json(); setBusy(false); setConfirm(null);
    if (!r.ok) toast(r.status === 409 ? t("reqActive") : j.error, "err");
    else toast(`${t("req." + type)} · ${j.id}`);
    load();
  }
  const patch = (u: string, body: unknown) => fetch(u, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(load);

  if (!table) return (
    <div className="space-y-8 py-6">
      <div className="mx-auto grid max-w-md place-items-center gap-4 py-6 text-center">
        <span className="grid h-20 w-20 place-items-center rounded-3xl bg-secondary/10 ring-1 ring-secondary/30"><QrCode size={38} className="text-secondary" /></span>
        <h1 className="text-2xl font-bold">{t("nav.table")}</h1><p className="text-muted">{t("noTable")}</p>
        <Link href="/menu" className="btn-primary">{t("cta.explore")}</Link>
        {!!orders?.length && <OrderList orders={orders} onCancel={(id) => patch(`/api/orders/${id}`, { status: "cancelled" })} />}
      </div>
      <GuestLoyaltyAndReview />
    </div>
  );

  const open = (orders ?? []).filter((o) => !["completed", "cancelled"].includes(o.status));
  const bill = open.reduce((s, o) => s + o.total, 0);
  const grill = activeOf("grill_replacement");
  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">{t("nav.table")}</p><h1 className="h-display mt-1 text-4xl sm:text-5xl">{t("table")} {table.number}</h1></div>
        <div className="card flex items-center gap-4 px-5 py-3">
          <Receipt className="text-secondary" size={22} />
          <div><div className="text-xs text-muted">{t("bill.running")} · {open.length} {t("bill.openOrders")}</div><b className="text-xl tabular-nums text-secondary" data-testid="running-bill">{fmt(bill)}</b></div>
        </div>
      </header>

      <section aria-labelledby="svc">
        <h2 id="svc" className="section-title mb-1">{t("services")}</h2>
        <p className="mb-5 text-sm text-muted">{t("servicesSub")}</p>
        <button data-testid="grill-btn" onClick={() => setConfirm("grill_replacement")} disabled={!!grill}
          className="group relative mb-4 flex w-full items-center gap-4 overflow-hidden rounded-3xl bg-gradient-to-br from-primary-strong via-primary-deep to-[#5c1e08] p-5 text-left shadow-glow ring-1 ring-white/15 transition active:scale-[.99] disabled:from-surface-2 disabled:via-surface-2 disabled:to-surface-2 disabled:shadow-none sm:p-6">
          <span className="absolute -right-8 -top-8 h-36 w-36 rounded-full bg-secondary/30 blur-2xl transition group-hover:scale-125 group-disabled:hidden" />
          <span className="relative grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-black/25 ring-1 ring-white/20 group-disabled:bg-orange-500/15">
            {grill ? <Loader2 size={30} className="animate-spin text-orange-300" /> : <Flame size={32} className="text-secondary" />}
          </span>
          <span className="relative min-w-0 flex-1">
            <span className="block text-lg font-extrabold tracking-wide sm:text-xl">{t("grill.big")}</span>
            <span className="mt-0.5 block text-sm text-orange-50/80 group-disabled:text-muted">{grill ? `${t("grill.active")} · ${t("sr." + grill.status)}` : t("grill.sub")}</span>
          </span>
        </button>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {OTHER.map((type) => {
            const I = ICONS[type], a = activeOf(type);
            return (
              <button key={type} data-testid={`svc-${type}`} disabled={!!a} onClick={() => setConfirm(type)}
                className="card flex min-h-[112px] flex-col items-start justify-between gap-3 p-4 text-left transition hover:border-primary/50 hover:bg-surface-2 active:scale-[.98] disabled:opacity-100">
                <span className={`grid h-11 w-11 place-items-center rounded-xl ${a ? "bg-orange-500/15 text-orange-300" : "bg-primary/15 text-primary"}`}><I size={21} /></span>
                <span className="w-full"><span className="block text-sm font-semibold leading-snug">{t("req." + type)}</span>{a && <span className="mt-1 block text-xs text-orange-300">{t("sr." + a.status)}</span>}</span>
              </button>
            );
          })}
        </div>
      </section>

      {reqs.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">{t("requests")}</h2>
          <div className="space-y-3" data-testid="requests">
            {reqs.map((r) => {
              const I = ICONS[r.request_type] ?? BellRing, live = ACTIVE.includes(r.status), step = SR_STEPS.indexOf(r.status);
              return (
                <div key={r.id} className="card p-4" data-testid="request-row">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06]"><I size={19} className="text-primary" /></span>
                    <div className="min-w-0 flex-1"><b className="block text-sm leading-snug">{t("req." + r.request_type)}</b><span className="text-xs text-muted">{timeAgo(r.created_at, lang)} · <span className="font-mono">{r.id}</span></span></div>
                    <span className={`chip shrink-0 whitespace-nowrap px-3 py-1 ring-1 ring-inset ${SR_CHIP[r.status]}`} data-testid="request-status">{t("sr." + r.status)}</span>
                  </div>
                  {live && (
                    <div className="mt-3 flex items-center justify-end gap-2">
                      {r.eta_minutes != null && <span className="chip mr-auto bg-white/10 text-neutral-200"><Clock size={12} />{t("eta")} ~{r.eta_minutes} {t("min")}</span>}
                      <button className="btn-ghost btn-sm" onClick={() => patch(`/api/service-requests/${r.id}`, { action: "cancel" })}>{t("cancel")}</button>
                    </div>
                  )}
                  {r.status !== "cancelled" && <Steps total={SR_STEPS.length} at={step} labels={SR_STEPS.map((s) => t("sr." + s))} />}
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-4 text-xl font-bold">{t("nav.orders")}</h2>
        {orders && !orders.length ? <div className="card flex flex-col items-center gap-3 p-8 text-center text-muted"><ChefHat size={28} />{t("orders.none")}<Link href="/menu" className="btn-primary mt-1">{t("cta.explore")}</Link></div>
          : <OrderList orders={orders ?? []} onCancel={(id) => patch(`/api/orders/${id}`, { status: "cancelled" })} />}
      </section>

      <GuestLoyaltyAndReview />

      <Sheet open={!!confirm} onClose={() => setConfirm(null)} label={t("confirmReq")}>
        {confirm && (() => { const I = ICONS[confirm]; return (
          <div className="space-y-5 p-6 text-center">
            <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-primary/15 text-primary"><I size={30} /></span>
            <div><h3 className="text-xl font-bold">{t("req." + confirm)}</h3><p className="mt-1 text-sm text-muted">{t("confirmReqSub")} <b className="text-white">{table.number}</b>.</p></div>
            <div className="grid grid-cols-2 gap-3"><button className="btn-ghost h-12" onClick={() => setConfirm(null)}>{t("cancel")}</button>
              <button data-testid="confirm-request" className="btn-primary h-12" disabled={busy} onClick={() => send(confirm)}>{busy ? <Loader2 size={18} className="animate-spin" /> : <Check size={18} />}{t("confirm")}</button></div>
          </div>
        ); })()}
      </Sheet>
    </div>
  );
}

function Steps({ total, at, labels }: { total: number; at: number; labels: string[] }) {
  return (
    <div className="mt-4">
      <div className="flex gap-1.5" aria-hidden>{Array.from({ length: total }).map((_, i) => <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${i <= at ? (at === total - 1 ? "bg-success" : "bg-secondary") : "bg-white/10"}`} />)}</div>
      <div className="mt-1.5 hidden justify-between text-[11px] text-muted sm:flex">{labels.map((l, i) => <span key={l} className={i <= at ? "text-neutral-200" : ""}>{l}</span>)}</div>
    </div>
  );
}

function OrderList({ orders, onCancel }: { orders: any[]; onCancel: (id: string) => void }) {
  const { t, lang } = useApp();
  return (
    <div className="w-full space-y-3 text-left">
      {orders.map((o) => {
        const step = ORDER_STEPS.indexOf(o.status);
        return (
          <article key={o.id} className="card p-5" data-testid="order-row">
            <div className="flex flex-wrap items-center gap-2">
              <b className="font-mono text-sm">{o.id}</b><span className="text-xs text-muted">· {timeAgo(o.created_at, lang)}</span>
              <span className={`chip ml-auto px-3 py-1 ${o.status === "cancelled" ? "bg-white/10 text-muted" : o.status === "completed" ? "bg-success/15 text-green-300" : "bg-secondary/15 text-secondary"}`} data-testid="order-status">{t("status." + o.status)}</span>
            </div>
            {o.status !== "cancelled" && <Steps total={ORDER_STEPS.length} at={step} labels={ORDER_STEPS.map((s) => t("status." + s))} />}
            <ul className="mt-4 space-y-1.5 text-sm">{o.items.map((i: any, k: number) => <li key={k} className="flex gap-2"><b className="w-7 shrink-0 text-secondary">{i.quantity}×</b><span className="text-neutral-200">{i.name}{i.note && <span className="block text-xs text-muted">{i.note}</span>}</span></li>)}</ul>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
              {o.status === "pending" ? <button className="inline-flex items-center gap-1 text-sm text-red-300 hover:text-red-200" onClick={() => onCancel(o.id)}><X size={15} />{t("cancel")}</button> : <span />}
              <b className="tabular-nums text-secondary">{fmt(o.total)}</b>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function GuestLoyaltyAndReview() {
  const { toast } = useApp();
  const [rating, setRating] = useState(5), [comment, setComment] = useState(""), [sent, setSent] = useState(false), [busy, setBusy] = useState(false);
  const [loyalty, setLoyalty] = useState<{ stamps: number; points: number; name?: string }>({ stamps: 1, points: 0 });

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.user) setLoyalty({ stamps: Number(j.user.loyalty_stamps || 0), points: Number(j.user.loyalty_points || 0), name: j.user.name });
      })
      .catch(() => {});
  }, [sent]);

  async function submitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    const r = await fetch("/api/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rating, comment }) });
    setBusy(false);
    if (r.ok) { setSent(true); setComment(""); toast("Cảm ơn đánh giá của bạn! (+20 điểm tích sản)"); }
  }

  const filled = Math.min(5, Math.max(0, loyalty.stamps));
  return (
    <section className="grid gap-4 md:grid-cols-2">
      <div className="card space-y-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-secondary"><Award size={18} />Thẻ Tích Dấu Khám Phá 5 Vị Lẩu</div>
          {loyalty.points > 0 && <span className="chip bg-secondary/15 text-secondary">{loyalty.points} điểm</span>}
        </div>
        <p className="text-xs text-muted">
          {loyalty.name ? `${loyalty.name}: đã tích ${filled}/5 dấu.` : "Đăng nhập khách hàng để tích lũy dấu & điểm."} Đủ 5 dấu nhận ngay 1 nồi Lẩu Kim Chi miễn phí!
        </p>
        <div className="flex gap-2 pt-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`grid h-11 flex-1 place-items-center rounded-2xl border text-xs font-bold ${n <= filled ? "border-secondary bg-secondary/20 text-secondary" : "border-dashed border-white/15 text-muted"}`}>
              {n <= filled ? "✓" : `Lần ${n}`}
            </span>
          ))}
        </div>
      </div>

      <form onSubmit={submitReview} className="card space-y-3 p-5">
        <div className="flex items-center justify-between">
          <span className="font-bold">Gửi đánh giá (AI CRM 3 trục)</span>
          <div className="flex gap-1">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} star`} className="p-0.5">
                <Star size={18} className={n <= rating ? "fill-secondary text-secondary" : "text-neutral-600"} />
              </button>
            ))}
          </div>
        </div>
        <div className="flex gap-2">
          <input className="input" placeholder="Chia sẻ cảm nhận về món ăn, tốc độ phục vụ…" value={comment} onChange={(e) => setComment(e.target.value)} />
          <button className="btn-primary shrink-0" disabled={busy || !comment.trim()}>{sent ? "Đã gửi ✓" : "Gửi"}</button>
        </div>
      </form>
    </section>
  );
}
