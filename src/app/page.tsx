"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { Sparkles, Clock, MapPin, QrCode, Phone, ArrowRight, Check, Star, Users, Plus } from "lucide-react";
import { PromoCard } from "@/components/PromoCard";
import { useApp } from "@/components/Providers";
import { ProductCard, CardSkeleton } from "@/components/ProductCard";
import { Img } from "@/components/ui";
import { fmt } from "@/lib/i18n";
import { useMenu } from "@/lib/useMenu";
import { SITE } from "@/lib/site";
import { CallButton } from "@/components/CallButton";

const REVIEWS = [
  ["Minh Anh", "Lẩu kim chi đậm vị, ba chỉ bò nướng cực mềm. Gọi món bằng điện thoại rất tiện!", "Kimchi hotpot is rich and the beef belly is so tender. Ordering by phone is super easy!"],
  ["Tuấn Kiệt", "Thay vỉ nướng chỉ sau vài phút bấm nút, nhân viên rất nhanh.", "Grill plate swapped minutes after tapping the button. Staff are quick."],
  ["Lan Phương", "Mia gợi ý combo vừa đúng ngân sách cho nhóm 6 người.", "Mia suggested a perfect combo within our budget for 6 people."],
];
const CAT_TILES = ["hotpot", "bbq-meat", "bbq-seafood", "side", "juice-tea", "combo"];
const ask = (message: string) => window.dispatchEvent(new CustomEvent("open-chat", { detail: { message } }));

export default function Home() {
  const { t, L, lang, table, toast, add, openProduct, openPicker } = useApp();
  const d = useMenu();
  const [liveReviews, setLiveReviews] = useState<any[]>([]);
  useEffect(() => {
    fetch("/api/reviews").then((r) => (r.ok ? r.json() : null)).then((j) => { if (j?.reviews?.length) setLiveReviews(j.reviews.slice(0, 3)); }).catch(() => {});
  }, []);
  const items = d?.products.filter((p) => p.kind !== "combo") ?? [];
  const best = items.filter((p) => p.is_best_seller).slice(0, 4);
  const used = new Set(best.map((p) => p.id));
  // Chef's picks never repeat a best seller, so the two rows always differ.
  const picks = items.filter((p) => p.is_recommended && !p.is_best_seller).slice(0, 4);
  for (const k of ["seafood", "meat", "hotpot", "side"]) { const x = items.find((p) => p.kind === k && !p.is_best_seller && !used.has(p.id) && !picks.includes(p)); if (x && picks.length < 4) picks.push(x); }
  const combos = d?.products.filter((p) => p.kind === "combo") ?? [];
  const cats = CAT_TILES.map((slug) => d?.categories.find((c) => c.slug === slug)).filter(Boolean).map((c: any) => ({ c, img: d!.products.find((p) => p.category_slug === c.slug)?.image_url, n: d!.products.filter((p) => p.category_slug === c.slug).length }));

  return (
    <div>
      {/* Hero */}
      <section className="relative isolate flex h-[78svh] max-h-[760px] min-h-[540px] items-end overflow-hidden sm:items-center">
        <Image src="/images/hero.jpg" alt="" fill priority quality={72} sizes="(max-width: 640px) 150vw, 100vw" className="-z-20 object-cover object-[72%_50%] sm:object-center" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-bg via-black/60 to-black/35 sm:bg-gradient-to-r sm:from-black/90 sm:via-black/65 sm:to-black/20" />
        <div className="absolute inset-x-0 bottom-0 -z-10 h-32 bg-gradient-to-t from-bg to-transparent" />
        <div className="container-x pb-20 sm:pb-0">
          <div className="max-w-xl animate-rise space-y-5">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3.5 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-secondary ring-1 ring-inset ring-white/15">
              <span className="h-1.5 w-1.5 rounded-full bg-secondary" />{t("hero.eyebrow")}
            </span>
            <h1 className="h-display text-3xl leading-[1.14] sm:text-5xl lg:text-[3.35rem]">{t("hero.title")}</h1>
            <p className="max-w-lg text-[15px] leading-relaxed text-neutral-300 sm:text-[17px]">{t("hero.sub")}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/menu" className="btn-primary h-12 px-6 text-base">{table ? `${t("cta.order")} · ${t("table")} ${table.number}` : t("cta.order")}<ArrowRight size={18} /></Link>
              <button className="btn-ghost h-12 bg-black/40 px-6 text-base" onClick={() => window.dispatchEvent(new Event("open-chat"))}><Sparkles size={18} className="text-secondary" />{t("cta.askMia")}</button>
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 pt-1 text-sm text-neutral-300">
              {["hero.f1", "hero.f2", "hero.f3"].map((k) => <li key={k} className="flex items-center gap-1.5"><Check size={16} className="text-secondary" />{t(k)}</li>)}
            </ul>
          </div>
        </div>
      </section>

      {/* Info strip */}
      <div className="container-x relative z-10 -mt-12 sm:-mt-16">
        <div className="card grid grid-cols-2 divide-line overflow-hidden lg:grid-cols-4 lg:divide-x">
          {[
            [Clock, t("contact.hours"), `${SITE.hours}, ${t("contact.daily")}`],
            [MapPin, t("contact.addr"), SITE.address, SITE.mapUrl],
            [QrCode, t("contact.qr"), t("contact.qrVal"), "scan"],
            [Phone, t("contact.phone"), SITE.phone, "tel"],
          ].map(([I, k, v, href]: any, i) => {
            const cls = `flex items-start gap-3 p-4 sm:p-5 ${i < 2 ? "border-b border-line lg:border-b-0" : ""} ${i % 2 === 0 ? "border-r border-line lg:border-r-0" : ""}`;
            const inner = <><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><I size={19} /></span>
              <span className="min-w-0"><span className="block text-xs text-muted">{k}</span><span className="block text-sm font-semibold leading-snug">{v}</span></span></>;
            // Address opens Google Maps in a new tab
            if (href === "scan") return <button key={k} type="button" onClick={() => openPicker(true)} className={`${cls} text-left transition hover:bg-white/5`} data-testid="scan-qr-entry">{inner}</button>;
            if (href === "tel") return <CallButton key={k} className={`${cls} transition hover:bg-white/5`}>{inner}</CallButton>;
            return href ? <a key={k} href={href} target="_blank" rel="noreferrer" className={`${cls} transition hover:bg-white/5`}>{inner}</a> : <div key={k} className={cls}>{inner}</div>;
          })}
        </div>
      </div>

      <div className="container-x space-y-20 py-16 sm:space-y-24 sm:py-20">
        {/* Categories */}
        <section>
          <SectionHead eyebrow="Menu" title={t("home.cats")} href="/menu" more={t("cta.viewAll")} />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {(cats.length ? cats : Array.from({ length: 6 }).map(() => null)).map((x: any, i) => x ? (
              <Link key={x.c.slug} href={x.c.slug === "combo" ? "/combos" : `/menu#cat-${x.c.slug}`} className="group relative aspect-[4/5] overflow-hidden rounded-3xl ring-1 ring-white/10">
                <Img src={x.img} alt="" fill sizes="(min-width: 1024px) 180px, 45vw" className="object-cover transition duration-500 group-hover:scale-110" />
                <span className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
                <span className="absolute inset-x-3 bottom-3"><span className="block font-semibold leading-tight">{L(x.c)}</span><span className="text-xs text-neutral-300">{x.n} {t("menu.results")}</span></span>
              </Link>
            ) : <div key={i} className="skeleton aspect-[4/5] rounded-3xl" />)}
          </div>
        </section>

        <ProductRow eyebrow={t("rec")} title={t("home.featured")} sub={t("home.featuredSub")} list={picks} loading={!d} />

        {/* Mia */}
        <section className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-[#3a1a0c] via-[#2a1510] to-surface p-6 ring-1 ring-primary/25 sm:p-10">
          <div className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-primary/25 blur-3xl" />
          <div className="relative grid items-center gap-6 lg:grid-cols-[1.3fr_1fr]">
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2 text-sm font-semibold text-secondary"><span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-secondary to-primary-strong text-white"><Sparkles size={17} /></span>Mia · AI</span>
              <h2 className="section-title">{t("home.miaTitle")}</h2>
              <p className="max-w-xl text-neutral-300">{t("home.miaSub")}</p>
            </div>
            <div className="flex flex-col gap-2.5">
              {["home.miaQ1", "home.miaQ2", "home.miaQ3"].map((k) => (
                <button key={k} onClick={() => ask(lang === "vi" ? (k === "home.miaQ1" ? "Nhóm mình có 3 người, ngân sách khoảng 600.000 VNĐ" : t(k)) : (k === "home.miaQ1" ? "We are 3 people with a budget of 600,000 VND" : t(k)))}
                  className="group flex min-h-[52px] items-center justify-between gap-3 rounded-2xl bg-black/30 px-4 text-left text-sm font-medium ring-1 ring-inset ring-white/10 transition hover:bg-black/50 hover:ring-secondary/50">
                  “{t(k)}”<ArrowRight size={16} className="shrink-0 text-secondary transition group-hover:translate-x-1" />
                </button>
              ))}
            </div>
          </div>
        </section>

        <ProductRow eyebrow={t("best")} title={t("home.best")} sub={t("home.bestSub")} list={best} loading={!d} />

        {/* Combos */}
        <section>
          <SectionHead eyebrow="Combo & Set" title={t("home.combos")} sub={t("home.combosSub")} href="/combos" more={t("cta.viewAll")} />
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {(combos.length ? combos.slice(0, 3) : [null, null, null]).map((p: any, i) => p ? (
              <article key={p.id} className="card group flex w-[82%] shrink-0 snap-start flex-col overflow-hidden sm:w-auto">
                <div className="relative aspect-[16/10] overflow-hidden">
                  <button className="absolute inset-0" onClick={() => openProduct(p.id)} aria-label={`${t("detail.open")}: ${L(p)}`}>
                    <Img src={p.image_url} alt={L(p)} fill sizes="(min-width: 1024px) 380px, 80vw" className="object-cover transition duration-500 group-hover:scale-105" />
                  </button>
                  <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                  <span className="chip pointer-events-none absolute left-3 top-3 bg-black/60 text-white"><Users size={12} />{p.serves} {t("home.serves")}</span>
                </div>
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <div className="flex items-start justify-between gap-3"><h3 className="font-display text-xl font-bold">{L(p)}</h3><span className="whitespace-nowrap font-bold tabular-nums text-secondary">{fmt(p.price)}</span></div>
                  {p.combo_items?.length > 0 && <p className="text-sm leading-relaxed text-muted"><span className="text-neutral-300">{t("home.includes")}: </span>{p.combo_items.slice(0, 5).map((c: any) => `${c.quantity}× ${L(c)}`).join(" · ")}{p.combo_items.length > 5 ? ` · +${p.combo_items.length - 5}` : ""}</p>}
                  <div className="mt-auto flex gap-2 pt-1"><button className="btn-ghost flex-1" onClick={() => openProduct(p.id)}>{t("details")}</button>
                    <button className="btn-primary flex-1" disabled={!p.is_available} onClick={() => { add(p.id, 1); toast(`${t("added")}: ${L(p)}`); }}><Plus size={16} />{t("addShort")}</button></div>
                </div>
              </article>
            ) : <div key={i} className="skeleton h-96 w-[82%] shrink-0 rounded-3xl sm:w-auto" />)}
          </div>
        </section>

        {/* Promotions */}
        {!!d?.promotions.length && (
          <section>
            <SectionHead eyebrow={t("nav.promo")} title={t("home.promos")} href="/promotions" more={t("cta.viewAll")} />
            <div className="grid gap-4 lg:grid-cols-3">{d.promotions.map((p: any) => <PromoCard key={p.id} p={p} />)}</div>
          </section>
        )}

        {/* Reviews */}
        <section>
          <SectionHead eyebrow="★★★★★" title={t("home.reviews")} sub={liveReviews.length ? (lang === "vi" ? "Đánh giá thực tế từ khách hàng tại bàn" : "Verified guest reviews") : t("home.reviewsNote")} />
          <div className="grid gap-4 md:grid-cols-3">
            {(liveReviews.length
              ? liveReviews.map((r) => ({ name: r.customer_name, text: r.comment, rating: Number(r.rating || 5) }))
              : REVIEWS.map(([n, vi, en]) => ({ name: n, text: lang === "vi" ? vi : en, rating: 5 }))
            ).map((rv, i) => (
              <figure key={`${rv.name}-${i}`} className="card flex flex-col gap-4 p-6">
                <div className="flex text-secondary" role="img" aria-label={`${rv.rating}/5`}>{Array.from({ length: rv.rating }).map((_, k) => <Star key={k} size={16} fill="currentColor" />)}</div>
                <blockquote className="flex-1 leading-relaxed text-neutral-200">“{rv.text}”</blockquote>
                <figcaption className="flex items-center gap-3"><span className={`grid h-10 w-10 place-items-center rounded-full text-sm font-bold text-white ${["bg-gradient-to-br from-primary to-primary-deep", "bg-gradient-to-br from-secondary to-primary", "bg-gradient-to-br from-emerald-500 to-teal-700"][i % 3]}`}>{rv.name.split(" ").map((w: string) => w[0]).join("").slice(0, 2)}</span><span className="text-sm font-semibold">{rv.name}</span></figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Story */}
        <section className="grid items-center gap-8 lg:grid-cols-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-4xl ring-1 ring-white/10"><Img src="/images/products/lau-kim-chi.jpg" alt="" fill sizes="(min-width: 1024px) 560px, 100vw" className="object-cover" /></div>
          <div className="space-y-4"><p className="eyebrow">Lửa Hồng</p><h2 className="section-title">{t("home.about")}</h2><p className="leading-relaxed text-neutral-300">{t("home.aboutText")}</p>
            <div className="flex flex-wrap gap-3 pt-2"><Link href="/menu" className="btn-primary">{t("cta.explore")}</Link><Link href="/contact" className="btn-ghost">{t("nav.contact")}</Link></div></div>
        </section>
      </div>
    </div>
  );
}

function SectionHead({ eyebrow, title, sub, href, more }: { eyebrow?: string; title: string; sub?: string; href?: string; more?: string }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4">
      <div><p className="eyebrow">{eyebrow}</p><h2 className="section-title mt-1.5">{title}</h2>{sub && <p className="mt-1.5 text-sm text-muted">{sub}</p>}</div>
      {href && <Link href={href} className="hidden shrink-0 items-center gap-1 text-sm font-semibold text-secondary hover:underline sm:inline-flex">{more}<ArrowRight size={16} /></Link>}
    </div>
  );
}

function ProductRow({ eyebrow, title, sub, list, loading }: { eyebrow: string; title: string; sub: string; list: any[]; loading: boolean }) {
  const { t } = useApp();
  return (
    <section>
      <SectionHead eyebrow={eyebrow} title={title} sub={sub} href="/menu" more={t("cta.viewAll")} />
      <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {(loading ? Array.from({ length: 4 }).map(() => null) : list).map((p: any, i) => (
          <div key={p?.id ?? i} className="w-[68%] shrink-0 snap-start sm:w-auto">{p ? <ProductCard p={p} variant="tile" /> : <CardSkeleton variant="tile" />}</div>
        ))}
      </div>
    </section>
  );
}
