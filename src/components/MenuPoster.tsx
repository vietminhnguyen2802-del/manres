"use client";
import "@fontsource/dancing-script/700.css";
import { Flame, Phone, MapPin, Globe } from "lucide-react";
import { SITE } from "@/lib/site";
import { GROUPS, MenuCardConfig } from "@/lib/menu-card";

// A4-landscape poster menu for one table. Pure render: the editor and the print view both use it.
export type PosterTable = { table: string; pin?: string; dataUrl: string };

const K = (v: number) => `${new Intl.NumberFormat("vi-VN").format(Math.round(v / 1000))}K`;
const SCRIPT = "'Dancing Script', cursive";
const PALETTES = {
  charcoal: {
    bg: "radial-gradient(160mm 120mm at 105% 110%, rgba(232,100,30,.20), transparent 60%), radial-gradient(120mm 80mm at 60% -20%, rgba(245,158,46,.10), transparent 70%), repeating-linear-gradient(90deg, rgba(255,255,255,.018) 0 0.35mm, transparent 0.35mm 6mm), repeating-linear-gradient(0deg, rgba(0,0,0,.16) 0 0.25mm, transparent 0.25mm 2.6mm), linear-gradient(180deg, #1C1713, #110E0B)",
    fg: "#F4ECE1", muted: "#B9AC9C", accent: "#F5A03A", accent2: "#E8641E", line: "rgba(244,236,225,.22)", dots: "rgba(244,236,225,.30)", chip: "rgba(245,160,58,.16)", qrRing: "#E8641E", foot: "rgba(0,0,0,.28)",
  },
  ember: {
    bg: "radial-gradient(150mm 110mm at 100% 110%, rgba(255,140,40,.28), transparent 60%), radial-gradient(140mm 90mm at 30% -10%, rgba(255,90,40,.18), transparent 70%), repeating-linear-gradient(0deg, rgba(0,0,0,.14) 0 0.25mm, transparent 0.25mm 2.6mm), linear-gradient(160deg, #4A140C, #2A0B07 60%, #1A0705)",
    fg: "#FFF1E3", muted: "#E8C3AB", accent: "#FFC15E", accent2: "#FF7A2F", line: "rgba(255,241,227,.25)", dots: "rgba(255,241,227,.32)", chip: "rgba(255,193,94,.16)", qrRing: "#FFC15E", foot: "rgba(0,0,0,.25)",
  },
  light: {
    bg: "radial-gradient(150mm 110mm at 105% 110%, rgba(232,100,30,.10), transparent 60%), linear-gradient(180deg, #FCF8F2, #F5EEE4)",
    fg: "#211A14", muted: "#6E6053", accent: "#B93D0C", accent2: "#E8641E", line: "rgba(33,26,20,.18)", dots: "rgba(33,26,20,.32)", chip: "rgba(185,61,12,.10)", qrRing: "#E8641E", foot: "rgba(33,26,20,.05)",
  },
} as const;

export function pickItems(cfg: MenuCardConfig, products: any[]) {
  const live = products.filter((p) => p.is_available && !cfg.exclude.includes(p.slug));
  const rank = (a: any, b: any) => Number(b.is_best_seller) - Number(a.is_best_seller) || (b.popularity ?? 0) - (a.popularity ?? 0) || a.price - b.price;
  const groups = cfg.groups.map((g) => ({ ...g, items: live.filter((p) => (GROUPS[g.key].cats as readonly string[]).includes(p.category_slug)).sort(rank).slice(0, g.limit) })).filter((g) => g.items.length);
  const hero = live.find((p) => p.slug === cfg.heroSlug) ?? live.filter((p) => p.category_slug !== "combo").sort(rank)[0];
  const circles = cfg.circles.map((s) => live.find((p) => p.slug === s)).filter(Boolean) as any[];
  return { groups, hero, circles };
}

// Two columns, sections kept in order: each goes to the currently shorter column (header ≈ 2 rows).
function balance<T extends { items: unknown[] }>(groups: T[]): T[][] {
  const cols: T[][] = [[], []], h = [0, 0];
  for (const g of groups) { const i = h[0] <= h[1] ? 0 : 1; cols[i].push(g); h[i] += g.items.length + 2; }
  return cols;
}

export function MenuPoster({ cfg, products, table, host }: { cfg: MenuCardConfig; products: any[]; table: PosterTable; host: string }) {
  const c = PALETTES[cfg.theme];
  const { groups, hero, circles } = pickItems(cfg, products);
  const unit = (p: any) => (p.category_slug === "hotpot" ? "nồi" : p.category_slug === "combo" ? "set" : "phần");
  return (
    <div className="mc-sheet relative flex overflow-hidden" data-testid="mc-sheet"
      style={{ width: "297mm", height: "210mm", background: c.bg, color: c.fg, fontFamily: "'Be Vietnam Pro', sans-serif" }}>
      {/* Hero column */}
      <div className="relative h-full shrink-0 overflow-hidden" style={{ width: "112mm", background: "#0D0B09" }} data-testid="mc-hero">
        {hero?.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={hero.image_url} alt={hero.name} className="absolute inset-0 h-full w-full" style={{ objectFit: "cover" }} />
        )}
        <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(10,8,6,.86) 0%, rgba(10,8,6,.35) 26%, rgba(10,8,6,.05) 42%, rgba(10,8,6,.25) 58%, rgba(10,8,6,.92) 84%, rgba(10,8,6,.97) 100%)" }} />
        <div className="absolute inset-0" style={{ background: "radial-gradient(90mm 50mm at 50% 112%, rgba(255,120,30,.45), transparent 70%)" }} />
        <div className="absolute inset-x-0 top-0 text-white" style={{ padding: "10mm 10mm 0" }}>
          <div style={{ fontFamily: SCRIPT, fontSize: "30pt", lineHeight: 1, color: "#F5A03A", textShadow: "0 0.6mm 2mm rgba(0,0,0,.6)" }}>Menu</div>
          <div className="font-extrabold uppercase" style={{ fontSize: "27pt", letterSpacing: "0.9mm", lineHeight: 1.05, marginTop: "1.5mm", textShadow: "0 0.8mm 3mm rgba(0,0,0,.6)" }} data-testid="mc-title">{cfg.title}</div>
          {cfg.subtitle && <div className="font-semibold uppercase" style={{ fontSize: "9.5pt", letterSpacing: "2mm", color: "#E9DFD2", marginTop: "1.5mm" }}>{cfg.subtitle}</div>}
        </div>
        {hero && (
          <div className="absolute inset-x-0 bottom-0 text-white" style={{ padding: "0 10mm 10mm" }}>
            <span className="inline-block rounded-full font-bold uppercase" style={{ fontSize: "8pt", letterSpacing: "0.6mm", padding: "1mm 3mm", background: "#E8641E" }}>Món đặc trưng</span>
            <div className="font-extrabold uppercase" style={{ fontSize: "20pt", lineHeight: 1.1, marginTop: "2.5mm" }} data-testid="mc-hero-name">{hero.name}</div>
            {cfg.showDesc && hero.description && <div style={{ fontSize: "9pt", lineHeight: 1.4, color: "#DDD2C5", marginTop: "1.5mm", maxWidth: "88mm" }}>{hero.description}</div>}
            <div className="flex items-baseline" style={{ gap: "2mm", marginTop: "2mm" }}>
              <span className="font-extrabold" style={{ fontSize: "38pt", lineHeight: 1, color: "#F5A03A", textShadow: "0 0.6mm 3mm rgba(232,100,30,.45)" }}>{K(hero.price)}</span>
              <span className="font-semibold" style={{ fontSize: "11pt", color: "#F4ECE1" }}>/ {unit(hero)}</span>
            </div>
          </div>
        )}
      </div>
      {/* Ember divider */}
      <div className="h-full shrink-0" style={{ width: "1.1mm", background: `linear-gradient(180deg, transparent, ${c.accent2} 25%, ${c.accent} 55%, ${c.accent2} 80%, transparent)`, boxShadow: `0 0 4mm 0.6mm ${c.accent2}55` }} />
      {/* Menu column */}
      <div className="flex min-w-0 flex-1 flex-col" style={{ padding: "9mm 10mm 7mm 11mm" }}>
        <div className="flex items-start justify-between" style={{ gap: "6mm" }}>
          <div className="min-w-0">
            <div className="font-bold uppercase" style={{ fontSize: "8pt", letterSpacing: "1.4mm", color: c.accent }}>Thực đơn</div>
            <div className="font-display font-bold" style={{ fontSize: "15pt", lineHeight: 1.25, marginTop: "1mm", maxWidth: "88mm", textWrap: "balance" } as React.CSSProperties}>{cfg.tagline}</div>
          </div>
          {circles.length > 0 && (
            <div className="flex shrink-0" style={{ gap: "3.5mm" }}>
              {circles.map((p) => (
                <div key={p.id} className="flex flex-col items-center" style={{ width: "21mm" }}>
                  <div className="overflow-hidden rounded-full" style={{ width: "19mm", height: "19mm", border: `0.7mm solid ${c.accent}`, boxShadow: "0 1mm 3mm rgba(0,0,0,.35)" }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.image_url} alt={p.name} className="h-full w-full" style={{ objectFit: "cover" }} />
                  </div>
                  <div className="text-center font-semibold" style={{ fontSize: "8pt", lineHeight: 1.15, marginTop: "1.2mm" }}>{p.name}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden" style={{ gap: "9mm", marginTop: "5mm" }} data-testid="mc-list">
          {balance(groups).map((col, ci) => (
          <div key={ci} className="flex min-w-0 flex-1 flex-col" style={{ gap: "4.5mm" }}>
          {col.map((g) => (
            <div key={g.key} data-testid="mc-group">
              <div className="flex items-center" style={{ gap: "2mm", marginBottom: "1.6mm" }}>
                <Flame style={{ width: "3.6mm", height: "3.6mm", color: c.accent2 }} />
                <span className="font-extrabold uppercase" style={{ fontSize: "11.5pt", letterSpacing: "0.8mm", color: c.accent }}>{g.label}</span>
                <span className="flex-1" style={{ height: "0.3mm", background: `linear-gradient(90deg, ${c.accent}, transparent)` }} />
              </div>
              {g.items.map((p: any, i: number) => (
                <div key={p.id} className="flex items-baseline" style={{ gap: "1.5mm", padding: "1.05mm 0" }}>
                  <span className="whitespace-nowrap font-semibold" style={{ fontSize: "10pt" }}>{p.name}</span>
                  {p.category_slug === "combo" && p.serves ? <span className="whitespace-nowrap" style={{ fontSize: "8pt", color: c.muted }}>{p.serves} người</span> : null}
                  {/* Only the top two sellers per section get a badge so the list stays calm */}
                  {p.is_best_seller && i < 2 ? <span className="whitespace-nowrap rounded-full font-bold" style={{ fontSize: "8pt", lineHeight: 1.3, padding: "0 1.6mm", background: c.chip, color: c.accent }}>Bán chạy</span> : null}
                  {p.spicy_level > 0 ? <span className="whitespace-nowrap font-bold" style={{ fontSize: "8pt", color: "#EF4444" }}>Cay</span> : null}
                  <span className="min-w-[4mm] flex-1" style={{ borderBottom: `0.35mm dotted ${c.dots}`, transform: "translateY(-0.8mm)" }} />
                  <span className="whitespace-nowrap font-extrabold" style={{ fontSize: "10.5pt", color: c.accent }}>{K(p.price)}</span>
                </div>
              ))}
            </div>
          ))}
          </div>
          ))}
        </div>

        <div className="flex items-center" style={{ gap: "5mm", borderTop: `0.3mm solid ${c.line}`, background: c.foot, margin: "0 -10mm -7mm -11mm", padding: "4mm 10mm 5mm 11mm" }} data-testid="mc-footer">
          <div className="shrink-0 rounded-[2.5mm] bg-white" style={{ padding: "1.4mm", boxShadow: `0 0 0 0.7mm ${c.qrRing}` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={table.dataUrl} alt={`QR ${table.table}`} style={{ width: "22mm", height: "22mm", display: "block" }} />
          </div>
          <div className="min-w-0">
            <div className="font-extrabold uppercase" style={{ fontSize: "13pt", lineHeight: 1.1 }}>Quét để gọi món</div>
            <div className="font-bold" style={{ fontSize: "9.5pt", color: c.accent, marginTop: "0.8mm" }} data-testid="mc-table">Bàn {table.table.replace(/^T/, "")}{cfg.showPin && table.pin ? ` · Mã bàn ${table.pin}` : ""}</div>
            {cfg.footer && <div style={{ fontSize: "8pt", color: c.muted, marginTop: "0.8mm" }}>{cfg.footer}</div>}
          </div>
          <div className="ml-auto min-w-0 text-right" style={{ fontSize: "8pt", lineHeight: 1.45, color: c.muted }}>
            <div className="flex items-center justify-end font-extrabold" style={{ gap: "1.5mm", fontSize: "13pt", color: c.fg }}><Phone style={{ width: "4mm", height: "4mm", color: c.accent }} />{SITE.phone}</div>
            <div className="flex items-center justify-end" style={{ gap: "1.2mm" }}><MapPin style={{ width: "3.2mm", height: "3.2mm" }} />{SITE.address}</div>
            <div className="flex items-center justify-end" style={{ gap: "1.2mm" }}><Globe style={{ width: "3.2mm", height: "3.2mm" }} />{host}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
