"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Trash2, CheckCircle2, ShoppingBag, Tag, X, UtensilsCrossed, ShoppingBasket, Loader2, ArrowRight, MessageSquare } from "lucide-react";
import { useApp } from "@/components/Providers";
import { TablePicker } from "@/components/TablePicker";
import { Img, Stepper } from "@/components/ui";
import { fmt } from "@/lib/i18n";

export default function Page() {
  const { t, lang, cart, setQty, setNote, clear, table, toast, openPicker } = useApp();
  const [quote, setQuote] = useState<any>(null), [quoting, setQuoting] = useState(false);
  const [voucher, setVoucher] = useState(""), [applied, setApplied] = useState("");
  const [type, setType] = useState<"dine_in" | "takeaway">("dine_in");
  const [guests, setGuests] = useState(2), [notes, setNotes] = useState(""), [name, setName] = useState(""), [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false), [done, setDone] = useState<any>(null), [openNote, setOpenNote] = useState<number | null>(null);
  const key = JSON.stringify(cart);

  useEffect(() => {
    if (!cart.length) { setQuote(null); return; }
    setQuoting(true);
    fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: cart, voucher: applied || null }) })
      .then(async (r) => ({ ok: r.ok, j: await r.json() })).then(({ ok, j }) => {
        setQuoting(false);
        if (ok) setQuote(j);
        else { setQuote(null); if (j.productId) { setQty(j.productId, 0); toast(`${t("unavailable")} (#${j.productId})`, "err"); } }
      }).catch(() => setQuoting(false));
  }, [key, applied]); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit() {
    setBusy(true);
    const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: cart, voucher: applied || null, orderType: type, guests, notes, name, phone }) });
    const j = await r.json(); setBusy(false);
    if (!r.ok) return toast(j.error, "err");
    setDone(j); clear(); window.scrollTo({ top: 0 });
  }

  if (done) return (
    <div className="mx-auto max-w-md animate-rise py-6 text-center" data-testid="order-confirmation">
      <div className="relative mx-auto mb-6 grid h-24 w-24 place-items-center"><span className="absolute inset-0 animate-ping rounded-full bg-success/20" /><span className="relative grid h-24 w-24 place-items-center rounded-full bg-success/15 ring-1 ring-success/40"><CheckCircle2 className="text-success" size={52} /></span></div>
      <h1 className="h-display text-3xl">{t("orderPlaced")}</h1>
      <p className="mt-2 text-muted">{t("orderPlacedSub")}</p>
      <div className="card mt-6 divide-y divide-line text-left">
        <Line k={t("orderId")} v={<b data-testid="order-id" className="font-mono">{done.id}</b>} />
        <Line k={t("statusLabel")} v={<span className="chip bg-secondary/15 text-secondary">{t(`status.${done.status}`)}</span>} />
        <Line k={t("total")} v={<b className="tabular-nums text-secondary">{fmt(done.totals.total)}</b>} />
      </div>
      <div className="mt-6 grid gap-3 sm:grid-cols-2"><Link href="/orders" className="btn-primary">{t("track")}</Link><Link href="/menu" className="btn-ghost">{t("orderMore")}</Link></div>
    </div>
  );
  if (!cart.length) return (
    <div className="mx-auto grid max-w-sm place-items-center gap-4 py-16 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-white/[.06]"><ShoppingBag size={34} className="text-muted" /></span>
      <h1 className="text-2xl font-bold">{t("cart.empty")}</h1><p className="text-muted">{t("cart.emptySub")}</p>
      <Link href="/menu" className="btn-primary">{t("cta.explore")}</Link>
    </div>
  );

  const T = quote?.totals;
  const lines = quote?.lines ?? cart.map((c) => ({ productId: c.productId, name: "…", quantity: c.quantity, unitPrice: 0, image: "" }));
  const canPlace = !busy && !!T && !quoting && (type === "dine_in" ? !!table : !!(name && phone));
  return (
    <div>
      <div className="mb-6 flex items-end justify-between gap-3"><div><p className="eyebrow">{table ? `${t("table")} ${table.number}` : "Lửa Hồng"}</p><h1 className="h-display mt-1 text-4xl">{t("cart")}</h1></div>
        <span className="text-sm text-muted">{cart.reduce((s, l) => s + l.quantity, 0)} {t("cart.items")}</span></div>
      <div className="grid gap-6 lg:grid-cols-[1fr_400px] lg:items-start">
        <div className="space-y-3">
          {lines.map((l: any) => {
            const note = cart.find((c) => c.productId === l.productId)?.note ?? "";
            return (
              <div key={l.productId} className="card flex gap-3 p-3 sm:gap-4 sm:p-4" data-testid="cart-line">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl sm:h-24 sm:w-24"><Img src={l.image} alt="" fill sizes="96px" className="object-cover" /></div>
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><b className="line-clamp-2 leading-snug">{lang === "en" ? l.nameEn ?? l.name : l.name}</b><span className="text-xs text-muted tabular-nums">{fmt(l.unitPrice)}</span></div>
                    <b className="whitespace-nowrap tabular-nums text-secondary">{fmt(l.unitPrice * l.quantity)}</b>
                  </div>
                  {(openNote === l.productId || note) ? (
                    <input className="input !min-h-[38px] !py-1.5" autoFocus={openNote === l.productId} maxLength={200} placeholder={t("itemNote")} value={note} onChange={(e) => setNote(l.productId, e.target.value)} aria-label={t("itemNote")} />
                  ) : <button className="flex w-fit items-center gap-1.5 text-xs text-muted hover:text-white" onClick={() => setOpenNote(l.productId)}><MessageSquare size={14} />{t("itemNote")}</button>}
                  <div className="flex items-center justify-between">
                    <Stepper size="sm" value={l.quantity} min={1} onChange={(v) => setQty(l.productId, v)} label={lang === "en" ? l.nameEn ?? l.name : l.name} />
                    <button aria-label="remove" className="grid h-9 w-9 place-items-center rounded-full text-neutral-400 transition hover:bg-danger/15 hover:text-danger" onClick={() => setQty(l.productId, 0)}><Trash2 size={17} /></button>
                  </div>
                </div>
              </div>
            );
          })}
          <Link href="/menu" className="flex items-center justify-center gap-2 rounded-3xl border border-dashed border-white/15 py-4 text-sm font-semibold text-muted hover:border-white/30 hover:text-white">+ {t("orderMore")}</Link>
        </div>

        <aside className="card space-y-5 p-5 lg:sticky lg:top-24">
          <div className="grid grid-cols-2 gap-1 rounded-full bg-black/30 p-1 ring-1 ring-inset ring-white/10" role="radiogroup" aria-label="Order type">
            {(["dine_in", "takeaway"] as const).map((o) => (
              <button key={o} role="radio" aria-checked={type === o} onClick={() => setType(o)} className={`flex min-h-[40px] items-center justify-center gap-2 rounded-full text-sm font-semibold transition ${type === o ? "bg-white text-neutral-900" : "text-muted hover:text-white"}`}>
                {o === "dine_in" ? <UtensilsCrossed size={16} /> : <ShoppingBasket size={16} />}{t(o === "dine_in" ? "dinein" : "takeaway")}
              </button>
            ))}
          </div>
          {type === "dine_in" ? (
            table ? (
              <div className="flex items-center justify-between rounded-2xl bg-secondary/10 px-4 py-3 ring-1 ring-inset ring-secondary/25">
                <span className="text-sm text-neutral-300">{t("table")} <b data-testid="checkout-table" className="text-lg text-secondary">{table.number}</b></span>
                <button className="text-sm font-semibold text-secondary underline-offset-4 hover:underline" onClick={() => openPicker()} data-testid="change-table">{t("tp.change")}</button>
              </div>
            ) : (
              <div className="rounded-2xl bg-white/[.03] p-4 ring-1 ring-inset ring-secondary/30" data-testid="cart-choose-table">
                <h2 className="font-semibold">{t("tp.title")}</h2>
                <p className="mb-4 mt-1 text-xs leading-relaxed text-muted">{t("tp.sub")}</p>
                <TablePicker />
              </div>
            )
          ) : <div className="grid gap-2"><input className="input" placeholder={t("name")} aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} /><input className="input" type="tel" placeholder={t("phone")} aria-label={t("phone")} value={phone} onChange={(e) => setPhone(e.target.value)} /></div>}
          <div className="flex items-center justify-between"><span className="text-sm text-neutral-300">{t("guests")}</span><Stepper value={guests} min={1} max={50} onChange={setGuests} label={t("guests")} /></div>
          <textarea className="input" rows={2} maxLength={500} placeholder={t("notes")} aria-label={t("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} />
          {applied && !quote?.voucherError ? (
            <div className="flex items-center justify-between rounded-2xl bg-success/10 px-4 py-2.5 text-sm ring-1 ring-inset ring-success/30"><span className="flex items-center gap-2 font-semibold text-green-300"><Tag size={16} />{applied}</span><button className="flex items-center gap-1 text-muted hover:text-white" onClick={() => { setApplied(""); setVoucher(""); }}><X size={14} />{t("remove")}</button></div>
          ) : (
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setApplied(voucher.trim().toUpperCase()); }}>
              <div className="relative flex-1"><Tag size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input className="input pl-10 uppercase" placeholder={t("voucher")} aria-label={t("voucher")} value={voucher} onChange={(e) => setVoucher(e.target.value)} /></div>
              <button className="btn-ghost" disabled={!voucher.trim()}>{t("apply")}</button>
            </form>
          )}
          {quote?.voucherError && <p className="text-sm text-red-300" role="alert">{t(quote.voucherError)}</p>}
          <dl className={`space-y-2 text-sm transition-opacity ${quoting ? "opacity-50" : ""}`}>
            {T ? <>
              <Row k={t("subtotal")} v={T.subtotal} />
              {T.discount > 0 && <Row k={`${t("discount")}${quote.appliedPromo ? ` (${quote.appliedPromo})` : ""}`} v={-T.discount} cls="text-green-400" />}
              <Row k={t("service")} v={T.serviceCharge} /><Row k={t("vat")} v={T.tax} />
              <div className="flex items-baseline justify-between border-t border-line pt-3"><dt className="font-semibold">{t("total")}</dt><dd data-testid="cart-total" className="text-2xl font-bold tabular-nums text-secondary">{fmt(T.total)}</dd></div>
            </> : <div className="skeleton h-28 rounded-xl" />}
          </dl>
          <button className="btn-primary h-14 w-full text-base" data-testid="place-order" disabled={!canPlace} onClick={submit}>
            {busy ? <><Loader2 className="animate-spin" size={18} />{t("placing")}</> : <>{t("place")}{T && <span className="tabular-nums"> · {fmt(T.total)}</span>}<ArrowRight size={18} /></>}
          </button>
          <p className="text-center text-xs text-neutral-400">{t("pricesNote")}</p>
        </aside>
      </div>
    </div>
  );
}
const Row = ({ k, v, cls = "" }: { k: string; v: number; cls?: string }) => <div className={`flex justify-between ${cls}`}><dt className="text-muted">{k}</dt><dd className="tabular-nums">{v < 0 ? "−" : ""}{fmt(Math.abs(v))}</dd></div>;
const Line = ({ k, v }: { k: string; v: React.ReactNode }) => <div className="flex items-center justify-between px-5 py-3.5 text-sm"><span className="text-muted">{k}</span>{v}</div>;
