"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Leaf, Plus, Star, X, ChefHat, Users } from "lucide-react";
import { useApp } from "./Providers";
import { Img, Sheet, SpiceMeter, Stepper } from "./ui";
import { fmt, tr } from "@/lib/i18n";
import { useMenu } from "@/lib/useMenu";

const PAIRS: Record<string, string[]> = { hotpot: ["meat", "veg", "drink"], meat: ["side", "veg", "drink"], seafood: ["side", "veg", "drink"], side: ["meat", "hotpot", "drink"], veg: ["meat", "hotpot", "drink"], drink: ["meat", "side", "dessert"], dessert: ["drink", "side", "meat"], combo: ["drink", "dessert", "side"] };
const OPTIONS: Record<string, { key: string; opts: string[]; def: string }> = {
  beef: { key: "detail.doneness", opts: ["detail.rare", "detail.medium", "detail.well"], def: "detail.medium" },
  hotpot: { key: "detail.broth", opts: ["detail.mild", "detail.hot", "detail.extra"], def: "detail.mild" },
};

export function ProductDetail({ id, inSheet = false, onClose }: { id: number; inSheet?: boolean; onClose?: () => void }) {
  const { t, L, lang, add, toast, openProduct } = useApp();
  const menu = useMenu();
  const [p, setP] = useState<any>(null), [err, setErr] = useState(false), [qty, setQty] = useState(1), [note, setNote] = useState(""), [opt, setOpt] = useState<string | null>(null);
  useEffect(() => {
    setP(null); setErr(false); setQty(1); setNote(""); setOpt(null);
    fetch(`/api/products/${id}`).then(async (r) => (r.ok ? setP(await r.json()) : setErr(true))).catch(() => setErr(true));
  }, [id]);
  const optCfg = p ? (p.kind === "hotpot" ? OPTIONS.hotpot : p.kind === "meat" && p.protein === "beef" ? OPTIONS.beef : null) : null;
  const pairs = useMemo(() => {
    if (!p || !menu) return [];
    const pool = menu.products.filter((x) => x.id !== p.id && x.is_available && x.kind !== "combo");
    return (PAIRS[p.kind] ?? ["drink"]).map((k) => pool.filter((x) => x.kind === k).sort((a, b) => b.popularity - a.popularity)[0]).filter(Boolean).slice(0, 3);
  }, [p, menu]);

  if (err) return <div className="p-10 text-center text-muted">404</div>;
  if (!p) return <DetailSkeleton inSheet={inSheet} />;
  const chosen = opt ?? optCfg?.def;
  // Kitchen notes are always written in Vietnamese.
  const fullNote = [optCfg && chosen ? `${tr(optCfg.key, "vi")}: ${tr(chosen, "vi")}` : "", note.trim()].filter(Boolean).join(" · ").slice(0, 200);
  const doAdd = () => { add(p.id, qty, fullNote || undefined); toast(`${t("added")}: ${qty}× ${L(p)}`); onClose?.(); };
  const ingredients = String(p.ingredients || "").split(/[,;]\s*/).filter(Boolean);

  return (
    <div className={inSheet ? "" : "grid gap-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12"} data-testid="product-detail">
      <div className={`relative overflow-hidden ${inSheet ? "-mt-3.5 aspect-[16/10] sm:mt-0" : "aspect-[4/3] rounded-4xl lg:sticky lg:top-24 lg:self-start"}`}>
        <Img src={p.image_url} alt={L(p)} fill priority sizes={inSheet ? "(min-width: 768px) 768px, 100vw" : "(min-width: 1024px) 600px, 100vw"} className={`object-cover ${p.is_available ? "" : "grayscale"}`} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
        {inSheet && <button aria-label={t("close")} onClick={onClose} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-black/60 backdrop-blur"><X size={20} /></button>}
        <div className="absolute bottom-3 left-3 flex flex-wrap gap-1.5">
          {p.is_best_seller && <span className="chip bg-secondary text-neutral-900"><Star size={12} fill="currentColor" />{t("best")}</span>}
          {p.is_recommended && !p.is_best_seller && <span className="chip bg-primary-strong text-white"><ChefHat size={12} />{t("rec")}</span>}
          <span className={`chip ${p.is_available ? "bg-success/90 text-neutral-900" : "bg-danger text-white"}`}>{p.is_available ? t("available") : t("unavailable")}</span>
        </div>
      </div>

      <div className={inSheet ? "space-y-6 p-5 sm:p-7" : "space-y-7"}>
        {!inSheet && <Link href="/menu" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-white"><ArrowLeft size={16} />{t("back")}</Link>}
        <div className="space-y-2">
          <p className="eyebrow">{L(p, "category_name")}</p>
          <h1 className={`h-display leading-tight ${inSheet ? "text-3xl" : "text-4xl sm:text-5xl"}`}>{L(p)}</h1>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <span className="text-2xl font-bold tabular-nums text-secondary">{fmt(p.price)}</span>
            {p.spicy_level > 0 && <span className="chip bg-danger/15 py-1 text-red-300"><SpiceMeter level={p.spicy_level} label={t("detail.spice")} />{t("detail.spice")} {p.spicy_level}/3</span>}
            {p.is_vegetarian && <span className="chip bg-success/15 py-1 text-green-300"><Leaf size={13} />{t("veg")}</span>}
            {p.serves && <span className="chip bg-white/10 py-1 text-neutral-200"><Users size={13} />{p.serves} {t("home.serves")}</span>}
          </div>
        </div>
        <p className="leading-relaxed text-neutral-300">{L(p, "description")}</p>

        {ingredients.length > 0 && (
          <div><h2 className="mb-2.5 text-sm font-semibold text-neutral-200">{t("ingredients")}</h2>
            <div className="flex flex-wrap gap-2">{ingredients.map((x) => <span key={x} className="rounded-full bg-white/[.06] px-3 py-1.5 text-sm text-neutral-300 ring-1 ring-inset ring-white/10">{x}</span>)}</div></div>
        )}
        {p.combo_items?.length > 0 && (
          <div><h2 className="mb-2.5 text-sm font-semibold text-neutral-200">{t("detail.combo")}</h2>
            <ul className="divide-y divide-line rounded-2xl bg-black/20 ring-1 ring-inset ring-white/10">{p.combo_items.map((c: any) => <li key={c.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm"><span><b className="text-secondary">{c.quantity}×</b> {L(c)}</span><span className="text-muted tabular-nums">{fmt(c.price)}</span></li>)}</ul></div>
        )}
        {optCfg && p.is_available && (
          <fieldset><legend className="mb-2.5 text-sm font-semibold text-neutral-200">{t("detail.prefs")} · {t(optCfg.key)}</legend>
            <div className="grid grid-cols-3 gap-2">{optCfg.opts.map((o) => (
              <button key={o} type="button" aria-pressed={chosen === o} onClick={() => setOpt(o)} className={`min-h-[44px] rounded-xl px-2 text-sm font-medium transition ${chosen === o ? "bg-secondary text-neutral-900" : "bg-white/[.06] text-neutral-300 ring-1 ring-inset ring-white/10 hover:bg-white/10"}`}>{t(o)}</button>
            ))}</div></fieldset>
        )}
        {p.is_available && <label className="block"><span className="mb-2 block text-sm font-semibold text-neutral-200">{t("notes")}</span>
          <input className="input" maxLength={120} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("itemNote")} data-testid="detail-note" /></label>}

        {pairs.length > 0 && (
          <div><h2 className="mb-2.5 text-sm font-semibold text-neutral-200">{t("detail.pairs")}</h2>
            <div className="grid gap-2 sm:grid-cols-3">{pairs.map((x: any) => (
              <div key={x.id} className="flex items-center gap-3 rounded-2xl bg-black/20 p-2 ring-1 ring-inset ring-white/10 sm:flex-col sm:items-stretch">
                <button className="flex flex-1 items-center gap-3 text-left sm:flex-col sm:items-stretch" onClick={() => openProduct(x.id)} aria-label={`${t("detail.open")}: ${L(x)}`}>
                  <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl sm:h-auto sm:w-full sm:aspect-[4/3]"><Img src={x.image_url} alt="" fill sizes="160px" className="object-cover" /></span>
                  <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-1 font-medium">{L(x)}</span><span className="text-xs text-secondary tabular-nums">{fmt(x.price)}</span></span>
                </button>
                <button className="icon-btn !h-9 !w-9 sm:self-end" aria-label={`${t("add")}: ${L(x)}`} onClick={() => { add(x.id, 1); toast(`${t("added")}: ${L(x)}`); }}><Plus size={16} /></button>
              </div>
            ))}</div></div>
        )}

        <div className={`${inSheet ? "sticky bottom-0 -mx-5 -mb-5 border-t border-line bg-surface/95 p-4 backdrop-blur sm:-mx-7 sm:-mb-7 sm:px-7" : "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-30 border-t border-line bg-bg/90 p-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:p-0"} flex items-center gap-3`}>
          <Stepper value={qty} onChange={setQty} min={1} label={t("qty")} />
          <button className="btn-primary h-12 flex-1 text-base" disabled={!p.is_available} onClick={doAdd} data-testid="detail-add">
            {p.is_available ? <span className="whitespace-nowrap"><span className="sm:hidden">{t("addShort")}</span><span className="hidden sm:inline">{t("add")}</span> · <span className="tabular-nums">{fmt(p.price * qty)}</span></span> : t("unavailable")}
          </button>
        </div>
        {!inSheet && <div className="h-16 lg:hidden" />}
      </div>
    </div>
  );
}

function DetailSkeleton({ inSheet }: { inSheet: boolean }) {
  return (
    <div className={inSheet ? "" : "grid gap-8 lg:grid-cols-2"} aria-busy="true">
      <div className={`skeleton ${inSheet ? "aspect-[16/10]" : "aspect-[4/3] rounded-4xl"}`} />
      <div className={`space-y-4 ${inSheet ? "p-6" : ""}`}><div className="skeleton h-4 w-24 rounded" /><div className="skeleton h-10 w-2/3 rounded-lg" /><div className="skeleton h-7 w-32 rounded" /><div className="skeleton h-20 w-full rounded-xl" /></div>
    </div>
  );
}

export function ProductSheet() {
  const { sheet, closeProduct, t } = useApp();
  return (
    <Sheet open={sheet != null} onClose={closeProduct} label={t("details")} wide testid="product-sheet">
      {sheet != null && <ProductDetail id={sheet} inSheet onClose={closeProduct} />}
    </Sheet>
  );
}
