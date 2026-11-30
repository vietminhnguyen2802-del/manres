"use client";
import { Copy, BadgePercent } from "lucide-react";
import { useApp } from "./Providers";
import { fmt } from "@/lib/i18n";

export function PromoCard({ p }: { p: any }) {
  const { t, L, toast } = useApp();
  const big = p.discount_type === "percent" ? `-${p.discount_value}%` : `-${Math.round(p.discount_value / 1000)}k`;
  return (
    <article className="relative flex overflow-hidden rounded-3xl bg-gradient-to-br from-primary-strong/90 via-[#7a2a0c] to-[#2a140c] ring-1 ring-white/10">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-secondary/25 blur-2xl" />
      <div className="relative flex w-28 shrink-0 flex-col items-center justify-center border-r border-dashed border-white/25 p-4 text-center">
        <BadgePercent size={22} className="mb-1 text-secondary" /><span className="font-display text-3xl font-bold leading-none">{big}</span>
      </div>
      <div className="relative flex flex-1 flex-col gap-2 p-5">
        <h3 className="font-semibold leading-snug">{L(p)}</h3>
        <p className="text-sm text-orange-100/80">{t("home.minOrder")} {fmt(p.min_order)}</p>
        {p.code ? (
          <button className="mt-auto inline-flex w-fit items-center gap-2 rounded-full border border-dashed border-secondary/60 bg-black/30 px-3 py-1.5 text-sm font-bold tracking-wider text-secondary hover:bg-black/50"
            onClick={() => { navigator.clipboard?.writeText(p.code).then(() => toast(`${t("home.copied")}: ${p.code}`)).catch(() => toast(p.code)); }} aria-label={`${t("home.copy")} ${p.code}`}>
            {p.code}<Copy size={14} />
          </button>
        ) : <span className="mt-auto w-fit rounded-full bg-success/20 px-3 py-1.5 text-xs font-semibold text-green-300">{t("home.auto")}</span>}
      </div>
    </article>
  );
}
