"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Search, SlidersHorizontal, X, Leaf, Star, Flame, Snowflake } from "lucide-react";
import { useApp } from "./Providers";
import { ProductCard, CardSkeleton } from "./ProductCard";
import { Sheet } from "./ui";

const PRICES: [string, number, number][] = [["", 0, 0], ["< 50k", 0, 49999], ["50k – 100k", 50000, 100000], ["100k – 150k", 100001, 150000], ["> 150k", 150001, 0]];
const SORTS = ["pop", "asc", "desc"] as const;

export function MenuView({ group, title, eyebrow }: { group?: string; title: string; eyebrow?: string }) {
  const { t, L, table } = useApp();
  const [data, setData] = useState<{ products: any[]; categories: any[] } | null>(null);
  const [busy, setBusy] = useState(true);
  const [q, setQ] = useState(""), [price, setPrice] = useState(0), [sort, setSort] = useState<(typeof SORTS)[number]>("pop");
  const [best, setBest] = useState(false), [veg, setVeg] = useState(false), [spicy, setSpicy] = useState("");
  const [sheet, setSheet] = useState(false), [activeCat, setActiveCat] = useState("");
  const tabsRef = useRef<HTMLDivElement>(null), scrolledHash = useRef(false);

  useEffect(() => {
    const p = new URLSearchParams();
    if (group) p.set("group", group);
    if (q) p.set("q", q);
    const [, mn, mx] = PRICES[price];
    if (mn) p.set("min", String(mn)); if (mx) p.set("max", String(mx));
    if (best) p.set("best", "1"); if (veg) p.set("veg", "1"); if (spicy) p.set("spicy", spicy);
    p.set("sort", sort === "asc" ? "price_asc" : sort === "desc" ? "price_desc" : "pop");
    setBusy(true);
    let live = true;
    const h = setTimeout(() => fetch("/api/menu?" + p).then((r) => r.json()).then((j) => { if (live) { setData(j); setBusy(false); } }).catch(() => setBusy(false)), q ? 250 : 0);
    return () => { live = false; clearTimeout(h); };
  }, [group, q, price, sort, best, veg, spicy]);

  const sections = useMemo(() => {
    if (!data) return [];
    return data.categories.filter((c: any) => !group || c.group_key === group)
      .map((c: any) => ({ c, items: data.products.filter((p: any) => p.category_slug === c.slug) }))
      .filter((s) => s.items.length);
  }, [data, group]);

  // Scroll-spy: highlight the category whose section is under the sticky tabs.
  useEffect(() => {
    if (!sections.length) return;
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (vis) setActiveCat(vis.target.id.replace("cat-", ""));
    }, { rootMargin: "-140px 0px -55% 0px" });
    sections.forEach((s) => { const el = document.getElementById(`cat-${s.c.slug}`); if (el) io.observe(el); });
    if (!scrolledHash.current && location.hash.startsWith("#cat-")) { scrolledHash.current = true; setTimeout(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" }), 80); }
    return () => io.disconnect();
  }, [sections]);
  useEffect(() => {
    const box = tabsRef.current, el = box?.querySelector<HTMLElement>(`[data-cat="${activeCat}"]`);
    if (box && el) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" });
  }, [activeCat]);

  const jump = (slug: string) => { setActiveCat(slug); document.getElementById(`cat-${slug}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  const nFilters = (price ? 1 : 0) + (sort !== "pop" ? 1 : 0) + (best ? 1 : 0) + (veg ? 1 : 0) + (spicy ? 1 : 0);
  const reset = () => { setPrice(0); setSort("pop"); setBest(false); setVeg(false); setSpicy(""); };
  const total = data?.products.length ?? 0;
  const diet = [
    { on: best, set: () => setBest(!best), label: t("best"), icon: Star },
    { on: veg, set: () => setVeg(!veg), label: t("veg"), icon: Leaf },
    { on: spicy === "1", set: () => setSpicy(spicy === "1" ? "" : "1"), label: t("spicy"), icon: Flame },
    { on: spicy === "0", set: () => setSpicy(spicy === "0" ? "" : "0"), label: t("nonspicy"), icon: Snowflake },
  ];

  return (
    <div>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">{eyebrow ?? (table ? `${t("table")} ${table.number}` : "Lửa Hồng")}</p>
          <h1 className="h-display mt-1 text-4xl sm:text-5xl">{title}</h1>
          <p className="mt-2 max-w-xl text-sm text-muted">{t("menu.sub")}</p>
        </div>
      </header>

      <div className="mb-3 flex gap-2">
        <label className="relative flex-1">
          <span className="sr-only">{t("search")}</span>
          <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
          <input data-testid="search" type="search" className="input h-12 rounded-full pl-11 pr-10 text-[15px]" placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
          {q && <button aria-label={t("filter.reset")} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full hover:bg-white/10" onClick={() => setQ("")}><X size={16} /></button>}
        </label>
        <button className="relative inline-flex h-12 items-center gap-2 rounded-full bg-white/[.07] px-4 text-sm font-semibold ring-1 ring-inset ring-white/10 lg:hidden" onClick={() => setSheet(true)} aria-label={t("filter.title")}>
          <SlidersHorizontal size={18} /><span className="max-[380px]:sr-only">{t("filter.title")}</span>
          {nFilters > 0 && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-secondary px-1 text-[11px] font-bold text-neutral-900">{nFilters}</span>}
        </button>
        <div className="hidden items-center gap-2 lg:flex">
          <select aria-label={t("filter.price")} className="input h-12 w-44 rounded-full" value={price} onChange={(e) => setPrice(+e.target.value)}>{PRICES.map((p, i) => <option key={i} value={i}>{i ? p[0] : t("filter.anyPrice")}</option>)}</select>
          <select aria-label={t("filter.sort")} className="input h-12 w-48 rounded-full" value={sort} onChange={(e) => setSort(e.target.value as any)}>{SORTS.map((s) => <option key={s} value={s}>{t(`sort.${s}`)}</option>)}</select>
        </div>
      </div>
      <div className="mb-2 hidden flex-wrap items-center gap-2 lg:flex">
        {diet.map((d) => <button key={d.label} aria-pressed={d.on} onClick={d.set} className={d.on ? "pill-on" : "pill-off"}><d.icon size={15} />{d.label}</button>)}
        {nFilters > 0 && <button className="pill text-muted underline-offset-4 hover:text-white hover:underline" onClick={reset}>{t("filter.reset")}</button>}
        <span className="ml-auto text-sm text-muted">{total} {t("menu.results")}</span>
      </div>

      {sections.length > 1 && (
        <div className="sticky top-[60px] z-30 -mx-4 mb-4 border-b border-line bg-bg/85 px-4 py-2.5 backdrop-blur-xl sm:-mx-6 sm:px-6">
          <div ref={tabsRef} className="no-scrollbar flex gap-2 overflow-x-auto" role="tablist" aria-label={t("ad.category")}>
            {sections.map(({ c, items }) => (
              <button key={c.slug} role="tab" aria-selected={activeCat === c.slug} data-cat={c.slug} data-testid={`cat-${c.slug}`} onClick={() => jump(c.slug)} className={activeCat === c.slug ? "pill-on" : "pill-off"}>
                {L(c)}<span className={`text-xs ${activeCat === c.slug ? "text-neutral-700" : "text-neutral-400"}`}>{items.length}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!data ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)}</div>
      ) : !total ? (
        <div className="card grid place-items-center gap-3 px-6 py-16 text-center"><Search className="text-muted" size={32} /><p className="text-muted">{t("menu.none")}</p>{(nFilters > 0 || q) && <button className="btn-ghost" onClick={() => { reset(); setQ(""); }}>{t("filter.reset")}</button>}</div>
      ) : (
        <div className={`space-y-10 transition-opacity ${busy ? "opacity-60" : ""}`} data-testid="product-grid">
          {sections.map(({ c, items }, si) => (
            <section key={c.slug} id={`cat-${c.slug}`} aria-labelledby={`h-${c.slug}`}>
              {sections.length > 1 && <h2 id={`h-${c.slug}`} className="mb-4 flex items-baseline gap-3 font-display text-2xl font-bold sm:text-3xl">{L(c)}<span className="font-sans text-sm font-medium text-muted">{items.length}</span></h2>}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
                {items.map((p: any, i: number) => <ProductCard key={p.id} p={p} priority={si === 0 && i < 2} />)}
              </div>
            </section>
          ))}
        </div>
      )}

      <Sheet open={sheet} onClose={() => setSheet(false)} label={t("filter.title")}>
        <div className="space-y-6 p-5">
          <div className="flex items-center justify-between"><h2 className="text-xl font-bold">{t("filter.title")}</h2><button className="icon-btn" aria-label={t("close")} onClick={() => setSheet(false)}><X size={18} /></button></div>
          <Group label={t("filter.sort")}>{SORTS.map((s) => <button key={s} aria-pressed={sort === s} onClick={() => setSort(s)} className={sort === s ? "pill-on" : "pill-off"}>{t(`sort.${s}`)}</button>)}</Group>
          <Group label={t("filter.price")}>{PRICES.map((p, i) => <button key={i} aria-pressed={price === i} onClick={() => setPrice(i)} className={price === i ? "pill-on" : "pill-off"}>{i ? p[0] : t("filter.anyPrice")}</button>)}</Group>
          <Group label={t("filter.diet")}>{diet.map((d) => <button key={d.label} aria-pressed={d.on} onClick={d.set} className={d.on ? "pill-on" : "pill-off"}><d.icon size={15} />{d.label}</button>)}</Group>
          <div className="sticky bottom-0 -mx-5 -mb-5 flex gap-3 border-t border-line bg-surface p-4"><button className="btn-ghost flex-1" onClick={reset}>{t("filter.reset")}</button><button className="btn-primary flex-[2]" onClick={() => setSheet(false)}>{t("filter.apply")} ({total})</button></div>
        </div>
      </Sheet>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><h3 className="mb-2.5 text-sm font-semibold text-neutral-300">{label}</h3><div className="flex flex-wrap gap-2">{children}</div></div>;
}
