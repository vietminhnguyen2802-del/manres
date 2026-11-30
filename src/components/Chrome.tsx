"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Home, UtensilsCrossed, Sparkles, ConciergeBell, ShoppingBag, MapPin, Clock, Phone, ArrowRight } from "lucide-react";
import { useApp } from "./Providers";
import { isBackOffice, Logo } from "./Header";
import { fmt } from "@/lib/i18n";
import { SITE } from "@/lib/site";
import { CallButton } from "./CallButton";

const BARE = ["/login"];
const CART_BAR = ["/", "/menu", "/hotpot", "/bbq", "/combos", "/promotions"];

// Page frame: container width per area, bottom padding for the mobile tab bar.
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (isBackOffice(path)) return <main className="mx-auto min-h-svh w-full max-w-[1440px] px-3 py-4 sm:px-6">{children}</main>;
  if (path === "/") return <main className="pb-28 lg:pb-0">{children}</main>;
  return <main className={`container-x min-h-[70svh] py-6 sm:py-10 ${BARE.includes(path) ? "" : "pb-36 lg:pb-16"}`}>{children}</main>;
}

export function BottomNav() {
  const { t, count, bump } = useApp();
  const path = usePathname();
  if (isBackOffice(path) || BARE.includes(path)) return null;
  const items = [
    { href: "/", label: t("nav.home"), icon: Home, on: path === "/" },
    { href: "/menu", label: t("nav.menu"), icon: UtensilsCrossed, on: ["/menu", "/hotpot", "/bbq", "/combos", "/product"].some((p) => path.startsWith(p)) },
    null,
    { href: "/orders", label: t("nav.table"), icon: ConciergeBell, on: path.startsWith("/orders") },
    { href: "/cart", label: t("cart"), icon: ShoppingBag, on: path.startsWith("/cart"), badge: count },
  ];
  return (
    <nav className="safe-b fixed inset-x-0 bottom-0 z-50 border-t border-line bg-[#141414]/90 backdrop-blur-xl lg:hidden" aria-label="Quick">
      <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center px-2">
        {items.map((it, i) => it ? (
          <Link key={it.href} href={it.href} aria-current={it.on ? "page" : undefined} className={`relative flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium ${it.on ? "text-white" : "text-muted"}`}>
            <span className="relative"><it.icon size={21} className={it.on ? "text-primary" : ""} />
              {!!it.badge && <span key={bump} className="absolute -right-2.5 -top-1.5 grid h-[18px] min-w-[18px] animate-bump place-items-center rounded-full bg-secondary px-1 text-[10px] font-bold text-neutral-900" data-testid="cart-count-mobile">{it.badge}</span>}
            </span>{it.label}
          </Link>
        ) : (
          <button key="mia" onClick={() => window.dispatchEvent(new Event("open-chat"))} className="-mt-7 flex flex-col items-center gap-1 text-[11px] font-medium text-white" aria-label={t("nav.mia")}>
            <span className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-secondary to-primary-strong shadow-glow ring-4 ring-bg"><Sparkles size={22} /></span>Mia
          </button>
        ))}
      </div>
    </nav>
  );
}

// Floating "view cart" bar; subtotal comes from /api/quote so the number matches checkout.
export function CartBar() {
  const { t, cart, count } = useApp();
  const path = usePathname();
  const [sub, setSub] = useState<number | null>(null);
  const key = JSON.stringify(cart.map((c) => [c.productId, c.quantity]));
  const seq = useRef(0);
  useEffect(() => {
    if (!cart.length) { setSub(null); return; }
    const n = ++seq.current;
    const h = setTimeout(() => {
      fetch("/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: cart.map(({ productId, quantity }) => ({ productId, quantity })) }) })
        .then((r) => (r.ok ? r.json() : null)).then((j) => { if (n === seq.current) setSub(j?.totals?.subtotal ?? null); }).catch(() => {});
    }, 250);
    return () => clearTimeout(h);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const show = count > 0 && CART_BAR.some((p) => (p === "/" ? path === "/" : path.startsWith(p)));
  if (!show) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-40 px-3 lg:hidden">
      <Link href="/cart" data-testid="cart-bar" className="pointer-events-auto mx-auto flex h-14 max-w-md animate-rise items-center gap-3 rounded-2xl bg-primary-strong pl-3 pr-4 font-semibold text-white shadow-glow ring-1 ring-white/10 transition hover:bg-primary-deep">
        <span className="grid h-9 min-w-9 place-items-center rounded-xl bg-black/25 px-2 text-sm tabular-nums">{count}</span>
        <span className="flex-1 text-sm">{t("cart.view")} · {count} {t("cart.items")}</span>
        <span className="tabular-nums">{sub != null ? fmt(sub) : "…"}</span><ArrowRight size={18} />
      </Link>
    </div>
  );
}

export function Footer() {
  const { t } = useApp();
  const path = usePathname();
  if (isBackOffice(path)) return null;
  return (
    <footer className="mt-16 border-t border-line bg-[#121212] pb-28 lg:pb-0">
      <div className="container-x grid gap-10 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-3"><Logo /><p className="max-w-xs text-sm text-muted">{t("footer.tag")}</p></div>
        <div><h2 className="mb-3 text-sm font-semibold">{t("footer.explore")}</h2>
          <ul className="space-y-2 text-sm text-muted">{[["/menu", "nav.menu"], ["/hotpot", "nav.hotpot"], ["/bbq", "nav.bbq"], ["/combos", "nav.combo"], ["/promotions", "nav.promo"]].map(([h, k]) => <li key={h}><Link className="hover:text-white" href={h}>{t(k)}</Link></li>)}</ul></div>
        <div><h2 className="mb-3 text-sm font-semibold">{t("footer.visit")}</h2>
          <ul className="space-y-2.5 text-sm text-muted">
            <li className="flex gap-2"><MapPin size={16} className="mt-0.5 shrink-0 text-primary" /><a href={SITE.mapUrl} target="_blank" rel="noreferrer" className="hover:text-white">{SITE.address}</a></li>
            <li className="flex gap-2"><Clock size={16} className="mt-0.5 shrink-0 text-primary" />{SITE.hours}, {t("contact.daily")}</li>
            <li className="flex gap-2"><Phone size={16} className="mt-0.5 shrink-0 text-primary" /><CallButton className="hover:text-white">{SITE.phone}</CallButton></li>
          </ul></div>
        <div><h2 className="mb-3 text-sm font-semibold">{t("footer.team")}</h2>
          <ul className="space-y-2 text-sm text-muted"><li><Link className="hover:text-white" href="/pricing">{t("nav.pricing")}</Link></li><li><Link className="hover:text-white" href="/staff">{t("footer.staff")}</Link></li><li><Link className="hover:text-white" href="/admin">{t("footer.admin")}</Link></li><li><Link className="hover:text-white" href="/super-admin">Super Admin SaaS</Link></li><li><Link className="hover:text-white" href="/contact">{t("nav.contact")}</Link></li></ul></div>
      </div>
      <div className="container-x flex flex-wrap justify-between gap-2 border-t border-line py-5 text-xs text-neutral-400"><span>© {new Date().getFullYear()} Lửa Hồng Hotpot & BBQ</span><span className="flex gap-3"><Link className="underline-offset-4 hover:text-white hover:underline" href="/credits" data-testid="credits-link">{t("footer.credits")}</Link>{t("demo")}</span></div>
    </footer>
  );
}
