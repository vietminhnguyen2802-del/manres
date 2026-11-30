"use client";
import { Leaf, Plus, Star, ChefHat } from "lucide-react";
import { useApp } from "./Providers";
import { Img, SpiceMeter, Stepper } from "./ui";
import { fmt } from "@/lib/i18n";

// "auto": horizontal row on phones, vertical tile from sm up. "tile": always vertical (carousels).
export function ProductCard({ p, variant = "auto", priority = false }: { p: any; variant?: "auto" | "tile"; priority?: boolean }) {
  const { t, L, add, toast, qtyOf, setQty, openProduct } = useApp();
  const inCart = qtyOf(p.id);
  const tile = variant === "tile";
  const open = () => openProduct(p.id);
  return (
    <article data-testid="product-card" className={`group card relative flex overflow-hidden transition duration-300 hover:border-white/15 ${tile ? "flex-col" : "flex-row-reverse gap-3 p-3 sm:flex-col sm:gap-0 sm:p-0"}`}>
      <div className={`relative shrink-0 overflow-hidden ${tile ? "aspect-[4/3] w-full" : "h-28 w-28 rounded-2xl sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-none"}`}>
        <button type="button" onClick={open} aria-label={`${t("detail.open")}: ${L(p)}`} className="absolute inset-0"><Img src={p.image_url} alt={L(p)} fill priority={priority} sizes={tile ? "(min-width: 1024px) 280px, 70vw" : "(min-width: 1280px) 280px, (min-width: 640px) 45vw, 112px"}
          className={`object-cover transition duration-500 group-hover:scale-[1.04] ${p.is_available ? "" : "grayscale"}`} /></button>

        <span className={`pointer-events-none absolute left-2 top-2 flex flex-wrap gap-1 ${tile ? "" : "max-sm:hidden"}`}>
          {p.is_best_seller && <span className="chip bg-secondary text-neutral-900 shadow"><Star size={11} fill="currentColor" />{t("best")}</span>}
          {p.is_recommended && !p.is_best_seller && <span className="chip bg-primary-strong text-white shadow"><ChefHat size={11} />{t("rec")}</span>}
        </span>
        {!p.is_available && <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55"><span className="chip bg-danger px-3 py-1 text-white">{t("unavailable")}</span></span>}
      </div>

      <div className={`flex min-w-0 flex-1 flex-col ${tile ? "p-4" : "sm:p-4"}`}>
        {!tile && (p.is_best_seller || (p.is_recommended && !p.is_best_seller)) && (
          <span className="mb-1 flex gap-1 sm:hidden">{p.is_best_seller ? <span className="chip bg-secondary/15 px-2 text-[10px] text-secondary"><Star size={10} fill="currentColor" />{t("best")}</span> : <span className="chip bg-primary/15 px-2 text-[10px] text-orange-300"><ChefHat size={10} />{t("rec")}</span>}</span>
        )}
        <button type="button" onClick={open} className="text-left">
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug transition group-hover:text-secondary sm:text-base">{L(p)}</h3>
        </button>
        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted sm:text-[13px]">{L(p, "description")}</p>
        <div className="mt-2 flex min-h-[18px] items-center gap-2 text-xs">
          <SpiceMeter level={p.spicy_level} label={t("detail.spice")} />
          {p.is_vegetarian && <span className="flex items-center gap-1 text-green-400"><Leaf size={12} />{t("veg")}</span>}
          {p.serves && <span className="text-muted">{p.serves} {t("home.serves")}</span>}
        </div>
        <div className="mt-auto flex items-center justify-between gap-2 pt-3">
          <span className="font-bold tabular-nums text-secondary">{fmt(p.price)}</span>
          {inCart > 0 && p.is_available ? (
            <Stepper size="sm" value={inCart} onChange={(v) => setQty(p.id, v)} label={L(p)} />
          ) : (
            <button data-testid="add-to-cart" disabled={!p.is_available} aria-label={`${t("add")}: ${L(p)}`}
              onClick={() => { add(p.id, 1); toast(`${t("added")}: ${L(p)}`); }}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-primary-strong pl-2.5 pr-3.5 text-sm font-semibold text-white shadow-glow transition hover:bg-primary-deep active:scale-95 disabled:bg-white/10 disabled:text-muted disabled:shadow-none">
              <Plus size={16} />{t("addShort")}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function CardSkeleton({ variant = "auto" }: { variant?: "auto" | "tile" }) {
  const tile = variant === "tile";
  return (
    <div className={`card flex overflow-hidden ${tile ? "flex-col" : "flex-row-reverse gap-3 p-3 sm:flex-col sm:p-0"}`} aria-hidden>
      <div className={`skeleton ${tile ? "aspect-[4/3]" : "h-28 w-28 rounded-2xl sm:aspect-[4/3] sm:h-auto sm:w-full sm:rounded-none"}`} />
      <div className={`flex-1 space-y-2 ${tile ? "p-4" : "sm:p-4"}`}><div className="skeleton h-4 w-3/4 rounded" /><div className="skeleton h-3 w-full rounded" /><div className="skeleton h-3 w-2/3 rounded" /><div className="skeleton mt-4 h-8 w-24 rounded-full" /></div>
    </div>
  );
}
