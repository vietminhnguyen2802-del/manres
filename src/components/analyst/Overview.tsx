"use client";
// A. Tổng quan: KPI cards, daily revenue/COGS/profit chart, item ranking, combo table.
import { useMemo, useState } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { ArrowDown, ArrowUp, Award, Coins, Percent, ReceiptText, TrendingUp, Wallet, ShoppingBasket } from "lucide-react";
import { useApp } from "@/components/Providers";
import { fmt, fmtShort } from "@/lib/i18n";
import { money, num, pct, type Item, type Overview as Ov } from "@/lib/ba";
import { DemoChip, H2, NoCost, Note } from "./parts";

type SortKey = "qty" | "revenue" | "grossProfit" | "marginPct";
const CLS: Record<string, string> = { star: "bg-success/15 text-green-300", plowhorse: "bg-sky-500/15 text-sky-300", puzzle: "bg-violet-500/15 text-violet-300", dog: "bg-white/10 text-muted" };

export function Overview({ ov }: { ov: Ov }) {
  const { t } = useApp();
  const k = ov.kpi, noCogs = t("ba.noCost");
  const cards: [string, React.ElementType, string, React.ReactNode, string | null, string][] = [
    ["revenue", Wallet, t("ba.revenue"), fmt(k.revenue), k.vatExcluded ? t("ba.vatExcluded") : null, "from-primary/25"],
    ["cogs", Coins, t("ba.cogs"), money(k.cogs), k.cogs == null ? noCogs : null, "from-white/10"],
    ["grossProfit", TrendingUp, t("ba.grossProfit"), money(k.grossProfit), k.grossProfit == null ? noCogs : null, "from-success/20"],
    ["margin", Percent, t("ba.margin"), pct(k.grossMarginPct), k.grossMarginPct == null ? noCogs : null, "from-secondary/20"],
    ["orders", ReceiptText, t("ba.orders"), num(k.orders), null, "from-sky-500/20"],
    ["aov", ShoppingBasket, t("ba.aov"), fmt(k.avgOrderValue), null, "from-violet-500/20"],
    ["bestCombo", Award, t("ba.bestCombo"), ov.bestCombo ? ov.bestCombo.name : "—", ov.bestCombo ? `${num(ov.bestCombo.qty)} ${t("ba.sold")} · ${fmt(ov.bestCombo.revenue)}${ov.bestCombo.grossProfit == null ? ` · ${noCogs}` : ""}` : t("ba.noData"), "from-danger/20"],
  ];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
        {cards.map(([id, I, label, v, hint, g]) => (
          <div key={id} data-testid={`ba-kpi-${id}`} className={`card bg-gradient-to-br ${g} to-transparent p-4 ${id === "bestCombo" ? "col-span-2 md:col-span-1" : ""}`}>
            <span className="mb-3 grid h-9 w-9 place-items-center rounded-xl bg-black/30"><I size={17} /></span>
            <div className="text-xs text-muted">{label}</div>
            <div className={`mt-0.5 font-bold tabular-nums ${id === "bestCombo" ? "line-clamp-2 text-base leading-snug" : "break-words text-lg sm:text-xl"}`} title={typeof v === "string" ? v : undefined}>{v}</div>
            {hint && <div className="mt-1 text-[11px] leading-snug text-muted">{hint}</div>}
          </div>
        ))}
      </div>
      {k.cogsCoveragePct < 100 && <Note tone="warn" tid="ba-cogs-coverage">{t("ba.coverage").replace("{p}", pct(k.cogsCoveragePct))}</Note>}
      {k.cogsEstimated && <Note>{t("ba.cogsEstimated")}</Note>}
      <div className="card p-5">
        <h3 className="mb-4 text-sm font-semibold text-neutral-200">{t("ba.dailyChart")}</h3>
        <div className="h-72" data-testid="ba-daily-chart"><DailyChart data={ov.daily} /></div>
      </div>
      <ItemTable items={ov.items} />
      <ComboTable ov={ov} />
    </div>
  );
}

function DailyChart({ data }: { data: Ov["daily"] }) {
  const { t } = useApp();
  const tip = { contentStyle: { background: "#1f1f1f", border: "1px solid rgba(255,255,255,.1)", borderRadius: 14, color: "#fff", fontSize: 12 }, labelStyle: { color: "#A3A3A3" }, formatter: (v: any) => (typeof v === "number" ? fmt(v) : "—") };
  const ax = { stroke: "#737373", fontSize: 11, tickLine: false, axisLine: false };
  return (
    <ResponsiveContainer>
      <ComposedChart data={data} margin={{ left: 0, right: 8 }}>
        <defs><linearGradient id="baRev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E85D26" stopOpacity={0.45} /><stop offset="100%" stopColor="#E85D26" stopOpacity={0} /></linearGradient></defs>
        <CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} />
        <XAxis dataKey="day" {...ax} tickFormatter={(d: string) => d.slice(5).split("-").reverse().join("/")} minTickGap={16} />
        <YAxis {...ax} tickFormatter={fmtShort} width={44} />
        <Tooltip {...tip} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "#A3A3A3" }} />
        <Area type="monotone" dataKey="revenue" name={t("ba.revenue")} stroke="#E85D26" strokeWidth={2.5} fill="url(#baRev)" />
        <Line type="monotone" dataKey="cogs" name={t("ba.cogs")} stroke="#94A3B8" strokeWidth={2} dot={false} connectNulls={false} />
        <Line type="monotone" dataKey="grossProfit" name={t("ba.grossProfit")} stroke="#22C55E" strokeWidth={2.5} dot={false} connectNulls={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

function ItemTable({ items }: { items: Item[] }) {
  const { t } = useApp();
  const [sort, setSort] = useState<SortKey>("revenue"), [asc, setAsc] = useState(false);
  // Null values (no cost yet) always sort last.
  const rows = useMemo(() => items.slice().sort((a, b) => { const x = a[sort], y = b[sort]; if (x == null) return y == null ? 0 : 1; if (y == null) return -1; return asc ? x - y : y - x; }), [items, sort, asc]);
  const Th = ({ k, l }: { k: SortKey; l: string }) => (
    <th className="whitespace-nowrap px-2 text-right" aria-sort={sort === k ? (asc ? "ascending" : "descending") : "none"}>
      <button className={`inline-flex min-h-[36px] items-center gap-1 uppercase tracking-wider ${sort === k ? "text-white" : ""}`} data-testid={`ba-sort-${k}`} onClick={() => (sort === k ? setAsc(!asc) : (setSort(k), setAsc(false)))}>{l}{sort === k && (asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
    </th>
  );
  return (
    <section>
      <H2 sub={t("ba.itemsSub")}>{t("ba.itemsTitle")}</H2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm [&_.tabular-nums]:whitespace-nowrap" data-testid="ba-items-table">
          <thead className="text-left text-xs text-muted"><tr><th className="p-3 pl-4 uppercase tracking-wider">{t("ba.item")}</th><th className="px-2 text-right uppercase tracking-wider">{t("ba.price")}</th><th className="px-2 text-right uppercase tracking-wider">{t("ba.unitCost")}</th><Th k="qty" l={t("ba.qty")} /><Th k="revenue" l={t("ba.revenue")} /><Th k="grossProfit" l={t("ba.grossProfit")} /><Th k="marginPct" l={t("ba.margin")} /><th className="px-3 uppercase tracking-wider">{t("ba.class")}</th></tr></thead>
          <tbody>{rows.map((i, n) => (
            <tr key={i.productId} className="border-t border-line hover:bg-white/[.02]">
              <td className="p-2.5 pl-4"><div className="flex items-center gap-2"><span className="w-5 text-right text-xs text-muted tabular-nums">{n + 1}</span><span className="font-medium">{i.name}</span></div></td>
              <td className="px-2 text-right tabular-nums">{fmt(i.price)}</td>
              <td className="px-2 text-right tabular-nums">{i.unitCost == null ? <NoCost /> : <span className="inline-flex items-center gap-1">{fmt(i.unitCost)}{i.costIsDemo && <DemoChip />}</span>}</td>
              <td className="px-2 text-right tabular-nums">{num(i.qty)}</td><td className="px-2 text-right tabular-nums">{fmt(i.revenue)}</td>
              <td className="px-2 text-right tabular-nums">{i.grossProfit == null ? "—" : fmt(i.grossProfit)}</td><td className="px-2 text-right tabular-nums">{pct(i.marginPct)}</td>
              <td className="px-3">{i.class ? <span className={`chip ${CLS[i.class]}`}>{t(`ba.cls.${i.class}`)}</span> : <span className="text-xs text-muted">—</span>}</td>
            </tr>
          ))}</tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-muted">{t("ba.noData")}</p>}
      </div>
    </section>
  );
}

function ComboTable({ ov }: { ov: Ov }) {
  const { t } = useApp();
  return (
    <section>
      <H2 sub={t("ba.combosSub")}>{t("ba.combosTitle")}</H2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm [&_.tabular-nums]:whitespace-nowrap" data-testid="ba-combos-table">
          <thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-3 pl-4">{t("ba.combo")}</th><th className="px-2 text-right">{t("ba.comboPrice")}</th><th className="px-2 text-right">{t("ba.retail")}</th><th className="px-2 text-right">{t("ba.saving")}</th><th className="px-2 text-right">{t("ba.unitCost")}</th><th className="px-2 text-right">{t("ba.margin")}</th><th className="px-2 text-right">{t("ba.qty")}</th><th className="px-2 text-right">{t("ba.revenue")}</th><th className="px-3 text-right">{t("ba.grossProfit")}</th></tr></thead>
          <tbody>{ov.combos.map((c) => {
            const save = c.componentsRetail ? ((c.componentsRetail - c.price) / c.componentsRetail) * 100 : null;
            return (
              <tr key={c.productId} className="border-t border-line align-top hover:bg-white/[.02]">
                <td className="p-2.5 pl-4"><div className="font-medium">{c.name}</div><div className="mt-0.5 max-w-[260px] text-[11px] leading-snug text-muted">{c.components.map((x) => `${x.quantity}× ${x.name}${x.unitCost == null ? "*" : ""}`).join(", ")}</div></td>
                <td className="px-2 pt-2.5 text-right tabular-nums">{fmt(c.price)}</td><td className="px-2 pt-2.5 text-right tabular-nums text-muted">{fmt(c.componentsRetail)}</td>
                <td className={`px-2 pt-2.5 text-right tabular-nums ${save != null && save < 0 ? "text-red-300" : ""}`}>{pct(save)}</td>
                <td className="px-2 pt-2.5 text-right tabular-nums">{c.unitCost == null ? <NoCost /> : fmt(c.unitCost)}</td><td className="px-2 pt-2.5 text-right tabular-nums">{pct(c.marginPct)}</td>
                <td className="px-2 pt-2.5 text-right tabular-nums">{num(c.qty)}</td><td className="px-2 pt-2.5 text-right tabular-nums">{fmt(c.revenue)}</td><td className="px-3 pt-2.5 text-right tabular-nums">{c.grossProfit == null ? "—" : fmt(c.grossProfit)}</td>
              </tr>
            );
          })}</tbody>
        </table>
        {!ov.combos.length && <p className="p-4 text-sm text-muted">{t("ba.noData")}</p>}
        {ov.combos.some((c) => c.components.some((x) => x.unitCost == null)) && <p className="border-t border-line px-4 py-2 text-[11px] text-muted">{t("ba.compNoCost")}</p>}
      </div>
    </section>
  );
}
