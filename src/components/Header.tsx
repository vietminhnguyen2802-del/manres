"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useEffect } from "react";
import { Flame, Menu as MenuIcon, ShoppingBag, X, User, CheckCircle2, AlertCircle, LogIn, QrCode } from "lucide-react";
import { useApp } from "./Providers";

const LINKS: [string, string][] = [["/", "nav.home"], ["/menu", "nav.menu"], ["/combos", "nav.combo"], ["/promotions", "nav.promo"], ["/orders", "nav.orders"], ["/pricing", "nav.pricing"], ["/contact", "nav.contact"]];
const XL_ONLY = ["/contact"];
export const isBackOffice = (p: string) => p.startsWith("/staff") || p.startsWith("/admin") || p.startsWith("/super-admin");

export function Logo({ compact = false, tight = false }: { compact?: boolean; tight?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-secondary via-primary to-primary-deep shadow-glow"><Flame size={19} className="text-white" /></span>
      {!compact && <span className={`whitespace-nowrap leading-none ${tight ? "max-[419px]:sr-only" : ""}`}><span className="block font-display text-lg font-bold tracking-tight">Lửa Hồng</span><span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted max-[379px]:hidden">Hotpot & BBQ</span></span>}
    </span>
  );
}

export function LangToggle() {
  const { lang, setLang } = useApp();
  return (
    <button title={lang === "vi" ? "Switch to English" : "Chuyển sang Tiếng Việt"} onClick={() => setLang(lang === "vi" ? "en" : "vi")} data-testid="lang-toggle"
      className="flex h-11 items-center rounded-full bg-white/[.07] p-1 text-xs font-bold ring-1 ring-inset ring-white/10">
      {(["vi", "en"] as const).map((l) => <span key={l} className={`rounded-full px-2 py-1.5 transition sm:px-2.5 ${lang === l ? "bg-white text-neutral-900" : "text-muted"}`}>{l.toUpperCase()}</span>)}
      <span className="sr-only"> · language</span>
    </button>
  );
}

export function Header() {
  const { t, count, table, toasts, bump, openPicker } = useApp();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json()).then((j) => setRole(j.user?.role ?? null)).catch(() => {}); setOpen(false); }, [path]);
  if (isBackOffice(path)) return <Toasts toasts={toasts} />;
  const account = role ? (role === "super_admin" ? "/super-admin" : role === "admin" || role === "tenant_admin" ? "/admin" : role === "staff" ? "/staff" : "/orders") : "/login";
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  return (
    <>
      <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center gap-2 px-4 sm:px-6">
          <Link href="/" className="mr-1 shrink-0 rounded-xl sm:mr-2"><Logo tight /></Link>
          <nav className="hidden shrink-0 items-center gap-0.5 lg:flex" aria-label="Main">
            {LINKS.map(([h, k]) => (
              <Link key={h} href={h} aria-current={active(h) ? "page" : undefined}
                className={`relative whitespace-nowrap rounded-full px-2.5 py-2 text-[13.5px] font-medium transition xl:px-3 ${XL_ONLY.includes(h) ? "hidden 2xl:block" : ""} ${active(h) ? "bg-white/[.08] text-white" : "text-neutral-400 hover:text-white"}`}>
                {t(k)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
            {table ? (
              <button onClick={() => openPicker()} title={t("tp.change")} className="chip h-8 whitespace-nowrap bg-secondary-soft px-3 text-secondary ring-1 ring-inset ring-secondary/30" data-testid="table-chip"><span className="h-1.5 w-1.5 rounded-full bg-secondary" />{t("table")} {table.number}</button>
            ) : (
              <button onClick={() => openPicker()} className="chip h-8 whitespace-nowrap bg-white/[.07] px-3 text-neutral-200 ring-1 ring-inset ring-white/15" data-testid="choose-table"><QrCode size={13} />{t("tp.choose")}</button>
            )}
            <LangToggle />
            <Link href={account} aria-label="account" className="icon-btn hidden lg:grid"><User size={18} /></Link>
            <Link href="/cart" aria-label={t("cart")} data-testid="cart-link" className="relative hidden h-11 items-center gap-2 whitespace-nowrap rounded-full bg-primary-strong px-3.5 xl:px-4 text-sm font-semibold shadow-glow transition hover:bg-primary-deep lg:inline-flex">
              <ShoppingBag size={18} /><span className="hidden xl:inline">{t("cart")}</span>
              {count > 0 && <span key={bump} data-testid="cart-count" className="grid h-5 min-w-5 animate-bump place-items-center rounded-full bg-secondary px-1 text-[11px] font-bold text-neutral-900">{count}</span>}
            </Link>
            <button className="icon-btn lg:hidden" aria-label="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <X size={20} /> : <MenuIcon size={20} />}</button>
          </div>
        </div>
        {open && (
          <nav className="container-x grid gap-1 border-t border-line pb-4 pt-2 lg:hidden animate-rise" aria-label="Mobile">
            {LINKS.map(([h, k]) => <Link key={h} href={h} className={`rounded-xl px-3 py-3 text-base ${active(h) ? "bg-white/[.07] font-semibold" : "text-neutral-300"}`}>{t(k)}</Link>)}
            <Link href={account} className="mt-1 flex items-center gap-2 rounded-xl px-3 py-3 text-neutral-300">{role ? <User size={18} /> : <LogIn size={18} />}{role ? role : t("login")}</Link>
          </nav>
        )}
      </header>
      <Toasts toasts={toasts} />
    </>
  );
}

export function Toasts({ toasts }: { toasts: { id: number; m: string; kind: string }[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[70px] z-[90] flex flex-col items-center gap-2 px-4" role="status" aria-live="polite">
      {toasts.map((x) => (
        <div key={x.id} className={`pointer-events-auto flex max-w-md animate-rise items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm font-semibold shadow-2xl backdrop-blur-xl ${x.kind === "err" ? "border-danger/40 bg-[#3a1515]/95 text-red-100" : "border-success/30 bg-[#11291a]/95 text-green-50"}`}>
          {x.kind === "err" ? <AlertCircle size={18} className="shrink-0 text-danger" /> : <CheckCircle2 size={18} className="shrink-0 text-success" />}{x.m}
        </div>
      ))}
    </div>
  );
}
