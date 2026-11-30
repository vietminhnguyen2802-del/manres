"use client";
// A. Tổng quan: Executive AI Briefing, clean KPI cards, daily chart, searchable item ranking with Food Cost %, combo table.
import { useMemo, useState } from "react";
import { ComposedChart, Area, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { ArrowDown, ArrowUp, Award, Coins, Percent, ReceiptText, TrendingUp, Wallet, ShoppingBasket, Sparkles, Search, AlertTriangle } from "lucide-react";
import { useApp } from "@/components/Providers";
import { fmt, fmtShort } from "@/lib/i18n";
import { money, num, pct, type Item, type Overview as Ov } from "@/lib/ba";
import { DemoChip, H2, NoCost, Note } from "./parts";

type SortKey = "qty" | "revenue" | "grossProfit" | "marginPct" | "foodCostPct";
const CLS: Record<string, string> = {
  star: "bg-success/15 text-green-300",
  plowhorse: "bg-sky-500/15 text-sky-300",
  puzzle: "bg-violet-500/15 text-violet-300",
  dog: "bg-white/10 text-muted",
};

export function Overview({ ov }: { ov: Ov }) {
  const { t } = useApp();
  const k = ov.kpi, noCogs = t("ba.noCost");

  // Automatic Scientific Executive Briefing derived directly from real DB metrics
  const briefing = useMemo(() => {
    const priced = ov.items.filter((i) => i.unitCost != null && i.price > 0);
    const topProfit = priced.slice().sort((a, b) => (b.grossProfit ?? 0) - (a.grossProfit ?? 0))[0];
    const highFc = priced
      .map((i) => ({ ...i, fc: (i.unitCost! / i.price) * 100 }))
      .filter((i) => i.fc > 35)
      .sort((a, b) => b.fc - a.fc);
    const bestPuzzle = priced.filter((i) => i.class === "puzzle").sort((a, b) => (b.marginPct ?? 0) - (a.marginPct ?? 0))[0];
    return { topProfit, highFc, bestPuzzle };
  }, [ov.items]);

  const cards: [string, React.ElementType, string, React.ReactNode, string | null, string][] = [
    ["revenue", Wallet, t("ba.revenue"), fmt(k.revenue), k.vatExcluded ? t("ba.vatExcluded") : null, "text-primary"],
    ["cogs", Coins, t("ba.cogs"), money(k.cogs), k.cogs == null ? noCogs : k.revenue > 0 && k.cogs != null ? `Food Cost ${pct((k.cogs / k.revenue) * 100)}` : null, "text-neutral-300"],
    ["grossProfit", TrendingUp, t("ba.grossProfit"), money(k.grossProfit), k.grossProfit == null ? noCogs : null, "text-success"],
    ["margin", Percent, t("ba.margin"), pct(k.grossMarginPct), k.grossMarginPct == null ? noCogs : "Mục tiêu ≥ 65%", "text-secondary"],
    ["orders", ReceiptText, t("ba.orders"), num(k.orders), null, "text-sky-400"],
    ["aov", ShoppingBasket, t("ba.aov"), fmt(k.avgOrderValue), null, "text-violet-400"],
    ["bestCombo", Award, t("ba.bestCombo"), ov.bestCombo ? ov.bestCombo.name : "—", ov.bestCombo ? `${num(ov.bestCombo.qty)} ${t("ba.sold")} · ${fmt(ov.bestCombo.revenue)}` : t("ba.noData"), "text-orange-400"],
  ];

  return (
    <div className="space-y-6">
      {/* Executive AI Briefing Strip */}
      <div className="card border-l-4 border-l-secondary bg-surface p-4 sm:p-5">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-secondary">
          <Sparkles size={14} />Tóm tắt thông minh kỳ {ov.range.label}
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-3">
          <div className="rounded-xl bg-black/25 p-3">
            <div className="text-muted">Món sinh lời lớn nhất</div>
            <div className="mt-1 font-bold text-green-300">{briefing.topProfit ? `${briefing.topProfit.name} (+${fmt(briefing.topProfit.grossProfit ?? 0)})` : "Chưa có dữ liệu"}</div>
            <div className="mt-0.5 text-[11px] text-neutral-400">{briefing.topProfit ? `Biên ${pct(briefing.topProfit.marginPct)} · Bán ${briefing.topProfit.qty} phần` : ""}</div>
          </div>
          <div className="rounded-xl bg-black/25 p-3">
            <div className="flex items-center gap-1 text-muted"><AlertTriangle size={12} className="text-danger" />Kiểm soát Food Cost (&gt;35%)</div>
            <div className={`mt-1 font-bold ${briefing.highFc.length ? "text-red-300" : "text-green-300"}`}>
              {briefing.highFc.length ? `${briefing.highFc.length} món vượt ngưỡng: ${briefing.highFc[0].name} (${pct(briefing.highFc[0].fc)})` : "100% món nằm trong vùng an toàn"}
            </div>
            <div className="mt-0.5 text-[11px] text-neutral-400">{briefing.highFc.length ? "Cần tối ưu định lượng BOM hoặc giá bán" : "Biên lãi đang được bảo vệ tốt"}</div>
          </div>
          <div className="rounded-xl bg-black/25 p-3">
            <div className="text-muted">Cơ hội tăng lãi nhanh (Câu đố)</div>
            <div className="mt-1 font-bold text-violet-300">{briefing.bestPuzzle ? `${briefing.bestPuzzle.name} (Biên ${pct(briefing.bestPuzzle.marginPct)})` : "Đẩy Upsell đồ uống biên >70%"}</div>
            <div className="mt-0.5 text-[11px] text-neutral-400">Gắn đề xuất để Mia &amp; nhân viên ưu tiên gợi ý</div>
          </div>
        </div>
      </div>

      {/* Clean Executive KPI Grid */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 [&>*]:min-w-0">
        {cards.map(([id, I, label, v, hint, color]) => (
          <div key={id} data-testid={`ba-kpi-${id}`} className={`card p-4 ${id === "bestCombo" ? "col-span-2 md:col-span-2" : ""}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted">{label}</span>
              <span className={`grid h-8 w-8 place-items-center rounded-xl bg-white/[.05] ${color}`}><I size={16} /></span>
            </div>
            <div className={`mt-2 font-bold tabular-nums ${id === "bestCombo" ? "line-clamp-1 text-lg" : "break-words text-xl"}`} title={typeof v === "string" ? v : undefined}>{v}</div>
            {hint && <div className="mt-1 text-[11px] leading-snug text-neutral-400">{hint}</div>}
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
        <defs><linearGradient id="baRev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E85D26" stopOpacity={0.35} /><stop offset="100%" stopColor="#E85D26" stopOpacity={0} /></linearGradient></defs>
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
  const [q, setQ] = useState(""), [clsFilter, setClsFilter] = useState<string>("all"), [showAll, setShowAll] = useState(false);

  const enriched = useMemo(
    () =>
      items.map((i) => ({
        ...i,
        foodCostPct: i.unitCost != null && i.price > 0 ? Number(((i.unitCost / i.price) * 100).toFixed(1)) : null,
      })),
    [items],
  );

  const rows = useMemo(() => {
    const filtered = enriched.filter((i) => {
      if (q && !i.name.toLowerCase().includes(q.toLowerCase())) return false;
      if (clsFilter === "high_fc") return (i.foodCostPct ?? 0) > 35;
      if (clsFilter !== "all") return i.class === clsFilter;
      return true;
    });
    return filtered.sort((a, b) => {
      const x = a[sort], y = b[sort];
      if (x == null) return y == null ? 0 : 1;
      if (y == null) return -1;
      return asc ? x - y : y - x;
    });
  }, [enriched, q, clsFilter, sort, asc]);

  const visible = showAll ? rows : rows.slice(0, 12);

  const Th = ({ k, l }: { k: SortKey; l: string }) => (
    <th className="whitespace-nowrap px-2 text-right" aria-sort={sort === k ? (asc ? "ascending" : "descending") : "none"}>
      <button className={`inline-flex min-h-[36px] items-center gap-1 uppercase tracking-wider ${sort === k ? "text-white" : ""}`} data-testid={`ba-sort-${k}`} onClick={() => (sort === k ? setAsc(!asc) : (setSort(k), setAsc(false)))}>{l}{sort === k && (asc ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}</button>
    </th>
  );

  const FILTERS = [
    ["all", "Tất cả"],
    ["star", "Ngôi sao"],
    ["plowhorse", "Ngựa kéo"],
    ["puzzle", "Câu đố"],
    ["dog", "Chó"],
    ["high_fc", "Food Cost >35%"],
  ];

  return (
    <section className="space-y-3">
      <H2 sub={t("ba.itemsSub")}>{t("ba.itemsTitle")} ({rows.length})</H2>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-56">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input className="input !min-h-[38px] !py-1.5 pl-9 text-xs" placeholder="Lọc theo tên món…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map(([k, lbl]) => (
            <button key={k} type="button" onClick={() => setClsFilter(k)} className={clsFilter === k ? "pill-on !min-h-[34px] !px-3 !text-xs" : "pill-off !min-h-[34px] !px-3 !text-xs"}>
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm [&_.tabular-nums]:whitespace-nowrap" data-testid="ba-items-table">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="p-3 pl-4 uppercase tracking-wider">{t("ba.item")}</th>
              <th className="px-2 text-right uppercase tracking-wider">{t("ba.price")}</th>
              <th className="px-2 text-right uppercase tracking-wider">{t("ba.unitCost")}</th>
              <Th k="foodCostPct" l="Food Cost" />
              <Th k="qty" l={t("ba.qty")} />
              <Th k="revenue" l={t("ba.revenue")} />
              <Th k="grossProfit" l={t("ba.grossProfit")} />
              <Th k="marginPct" l={t("ba.margin")} />
              <th className="px-3 uppercase tracking-wider">{t("ba.class")}</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((i, n) => {
              const fcTone = i.foodCostPct == null ? "text-muted" : i.foodCostPct > 38 ? "text-red-300 font-bold" : i.foodCostPct > 35 ? "text-amber-300 font-semibold" : "text-green-300";
              return (
                <tr key={i.productId} className="border-t border-line hover:bg-white/[.02]">
                  <td className="p-2.5 pl-4"><div className="flex items-center gap-2"><span className="w-5 text-right text-xs text-muted tabular-nums">{n + 1}</span><span className="font-medium">{i.name}</span></div></td>
                  <td className="px-2 text-right tabular-nums">{fmt(i.price)}</td>
                  <td className="px-2 text-right tabular-nums">{i.unitCost == null ? <NoCost /> : <span className="inline-flex items-center gap-1">{fmt(i.unitCost)}{i.costIsDemo && <DemoChip />}</span>}</td>
                  <td className={`px-2 text-right tabular-nums ${fcTone}`}>{pct(i.foodCostPct)}</td>
                  <td className="px-2 text-right tabular-nums">{num(i.qty)}</td>
                  <td className="px-2 text-right tabular-nums">{fmt(i.revenue)}</td>
                  <td className="px-2 text-right tabular-nums">{i.grossProfit == null ? "—" : fmt(i.grossProfit)}</td>
                  <td className="px-2 text-right tabular-nums">{pct(i.marginPct)}</td>
                  <td className="px-3">{i.class ? <span className={`chip ${CLS[i.class]}`}>{t(`ba.cls.${i.class}`)}</span> : <span className="text-xs text-muted">—</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!rows.length && <p className="p-4 text-sm text-muted">{t("ba.noData")}</p>}
        {rows.length > 12 && (
          <div className="border-t border-line p-3 text-center">
            <button type="button" onClick={() => setShowAll(!showAll)} className="btn-ghost btn-sm">
              {showAll ? "Thu gọn (Top 12)" : `Xem tất cả ${rows.length} món`}
            </button>
          </div>
        )}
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
      </div>
    </section>
  );
}
