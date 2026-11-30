"use client";
// C. Tối ưu lợi nhuận: menu-engineering matrix, lists, proposals (apply/reject), combo optimizer, price simulator.
import { useEffect, useMemo, useState } from "react";
import { Calculator, RefreshCw, Sparkles } from "lucide-react";
import { useApp } from "@/components/Providers";
import { fmt } from "@/lib/i18n";
import { baCall, money, num, pct, signed, type ComboOptRes, type MenuClass, type OptimizeRes, type Overview, type Proposal, type SimRes } from "@/lib/ba";
import { Confirm, H2, Note, PlanCard, ProposalCard, Skel } from "./parts";

type Prod = { id: number; name: string; price: number; cost: number | null; isDemo?: boolean };

export function Optimize({ q, ov, focusId, onApplied, onDemo }: { q: string; ov: Overview | null; focusId: string | null; onApplied: () => void; onDemo: (b: boolean) => void }) {
  const { t, toast } = useApp();
  const [d, setD] = useState<OptimizeRes | null>(null), [err, setErr] = useState(""), [tick, setTick] = useState(0);
  const [prods, setProds] = useState<Prod[]>([]), [ask, setAsk] = useState<Proposal | null>(null), [busy, setBusy] = useState<string | null>(null);
  // GET /optimize regenerates pending proposals, so it only runs on filter change or explicit refresh.
  useEffect(() => {
    let live = true; setD(null); setErr("");
    baCall<OptimizeRes>(`/api/admin/ba/optimize?${q}`).then((r) => { if (!live) return; if (r.ok) { setD(r.data); onDemo(!!r.data.usesDemo); } else setErr(r.error); });
    return () => { live = false; };
  }, [q, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { baCall<{ products: any[] }>("/api/admin/products").then((r) => r.ok && setProds((r.data.products ?? []).map((p) => ({ id: p.id, name: p.name, price: p.price, cost: p.cost_price ?? null, isDemo: !!p.cost_is_demo })))); }, []);
  useEffect(() => {
    if (!focusId || !d) return;
    const el = document.getElementById(`ba-p-${focusId}`);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("ring-2", "ring-secondary"); setTimeout(() => el.classList.remove("ring-2", "ring-secondary"), 2500); }
    else document.getElementById("ba-proposals")?.scrollIntoView({ behavior: "smooth" });
  }, [focusId, d]);

  // productId → display info, from overview first then the admin product list.
  const info = useMemo(() => {
    const m = new Map<number, { name: string; price?: number; qty?: number; marginPct?: number | null }>();
    prods.forEach((p) => m.set(p.id, { name: p.name, price: p.price }));
    ov?.combos.forEach((c) => { m.set(c.productId, { name: c.name, price: c.price, qty: c.qty, marginPct: c.marginPct }); c.components.forEach((x) => !m.has(x.productId) && m.set(x.productId, { name: x.name, price: x.price })); });
    ov?.items.forEach((i) => m.set(i.productId, { name: i.name, price: i.price, qty: i.qty, marginPct: i.marginPct }));
    return m;
  }, [ov, prods]);
  const nm = (id: number) => info.get(id)?.name ?? `#${id}`;

  // Plain-language list of exactly what "apply" will change.
  const changeLines = (p: Proposal): React.ReactNode[] => {
    const c = p.change ?? {};
    switch (p.type) {
      case "combo_reprice": return [<>{t("ba.chg.price")} <b>{nm(c.productId)}</b>: {money(info.get(c.productId)?.price)} → <b>{money(c.newPrice)}</b></>];
      case "combo_swap": return [<>{t("ba.chg.inCombo")} <b>{nm(c.comboId)}</b>:</>, <>{t("ba.chg.remove")} <b>{nm(c.removeProductId)}</b></>, <>{t("ba.chg.add")} <b>{c.quantity ?? 1} × {nm(c.addProductId)}</b></>];
      case "promote_item": case "demote_item": return [<>{t(c.is_recommended ? "ba.chg.recOn" : "ba.chg.recOff")} <b>{nm(c.productId)}</b></>];
      case "new_combo": return [<>{t("ba.chg.newCombo")} <b>{c.name}</b> — {money(c.price)}</>, ...(c.items ?? []).map((x: any) => <>{x.quantity} × {nm(x.productId)}</>), <>{t("ba.chg.hidden")}</>];
      default: return [JSON.stringify(c)];
    }
  };
  const setStatus = (id: string, status: Proposal["status"]) => setD((x) => x && { ...x, proposals: x.proposals.map((p) => (p.id === id ? { ...p, status } : p)) });
  const apply = async () => {
    if (!ask) return;
    setBusy(ask.id);
    const r = await baCall<{ ok: boolean; proposal: Proposal }>(`/api/admin/ba/proposals/${encodeURIComponent(ask.id)}/apply`, { confirm: true });
    setBusy(null);
    if (r.ok) { setStatus(ask.id, r.data.proposal?.status ?? "applied"); setAsk(null); toast(t("ba.applied")); onApplied(); return; }
    setAsk(null);
    if (r.status === 409) { setStatus(ask.id, r.body?.proposal?.status ?? "stale"); toast(`${t("ba.conflict")}${r.error ? ` (${r.error})` : ""}`, "err"); }
    else if (r.status === 404) { setStatus(ask.id, "stale"); toast(t("ba.gone"), "err"); }
    else toast(r.error, "err");
  };
  const reject = async (p: Proposal) => {
    setBusy(p.id);
    const r = await baCall(`/api/admin/ba/proposals/${encodeURIComponent(p.id)}/reject`, {});
    setBusy(null);
    if (r.ok) { setStatus(p.id, "rejected"); toast(t("ba.rejected")); } else if (r.status === 409) { setStatus(p.id, r.body?.proposal?.status ?? "stale"); toast(t("ba.conflict"), "err"); } else toast(r.error, "err");
  };

  return (
    <div className="space-y-6">
      {err && <Note tone="err">{err}</Note>}
      {!d && !err && <Skel h="h-40" n={4} cols="sm:grid-cols-2" />}
      {d && <>
        {!!d.missing?.length && <Note tone="warn">{d.missing.map((m) => m.message).join(" · ")}</Note>}
        <Matrix menu={d.menu} nm={nm} />
        <div className="grid gap-3 md:grid-cols-3 [&>*]:min-w-0">
          <IdList title={t("ba.topSellers")} ids={d.topSellers} render={(id) => <>{nm(id)}<span className="text-muted">{num(info.get(id)?.qty)} {t("ba.sold")}</span></>} tid="ba-top-sellers" />
          <IdList title={t("ba.highMargin")} ids={d.highMargin} render={(id) => <>{nm(id)}<span className="text-green-300">{pct(info.get(id)?.marginPct)}</span></>} tid="ba-high-margin" />
          <IdList title={t("ba.slowMovers")} ids={d.slowMovers} render={(id) => <>{nm(id)}<span className="text-muted">{num(info.get(id)?.qty)} {t("ba.sold")}</span></>} tid="ba-slow-movers" />
        </div>
        <section id="ba-proposals">
          <H2 sub={t("ba.proposalsSub")} right={<button className="btn-ghost btn-sm" onClick={() => setTick((x) => x + 1)} data-testid="ba-regen"><RefreshCw size={14} />{t("ba.regen")}</button>}>{t("ba.proposals")}</H2>
          {d.proposals.length ? <div className="grid gap-3 xl:grid-cols-2 [&>*]:min-w-0">{d.proposals.map((p) => <ProposalCard key={p.id} p={p} busy={busy === p.id} onApply={() => setAsk(p)} onReject={() => reject(p)} />)}</div> : <p className="text-sm text-muted">{t("ba.noProposals")}</p>}
        </section>
      </>}
      <div className="grid items-start gap-4 xl:grid-cols-2 [&>*]:min-w-0"><ComboOptimizer /><Simulator prods={prods} /></div>
      <Confirm open={!!ask} tid="ba-apply-dialog" title={`${t("ba.confirmApply")}: ${ask?.title ?? ""}`} lines={ask ? changeLines(ask) : []} confirmLabel={t("ba.apply")} busy={!!busy} onConfirm={apply} onClose={() => setAsk(null)}>
        {ask && <Note tone="warn">{t("ba.applyWarn").replace("{d}", signed(ask.expected?.deltaGrossProfit))}</Note>}
      </Confirm>
    </div>
  );
}

const QUAD: [MenuClass, string, string][] = [["puzzle", "border-violet-500/40 bg-violet-500/[.06]", "text-violet-300"], ["star", "border-success/40 bg-success/[.06]", "text-green-300"], ["dog", "border-white/10 bg-white/[.02]", "text-neutral-300"], ["plowhorse", "border-sky-500/40 bg-sky-500/[.06]", "text-sky-300"]];
function Matrix({ menu, nm }: { menu: OptimizeRes["menu"]; nm: (id: number) => string }) {
  const { t } = useApp();
  return (
    <section data-testid="ba-matrix">
      <H2 sub={t("ba.matrixSub")}>{t("ba.matrix")}</H2>
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <div className="flex items-center"><span className="text-[10px] font-semibold uppercase tracking-wider text-muted [writing-mode:vertical-rl] rotate-180">{t("ba.axisProfit")} →</span></div>
        <div className="grid grid-cols-2 gap-2">
          {QUAD.map(([k, box, txt]) => (
            <div key={k} className={`min-w-0 rounded-2xl border p-3 sm:p-4 ${box}`} data-testid={`ba-quad-${k}`}>
              <div className={`font-semibold ${txt}`}>{t(`ba.cls.${k}`)} <span className="text-xs text-muted">({menu[k]?.length ?? 0})</span></div>
              <p className="mt-0.5 text-[11px] leading-snug text-muted">{t(`ba.clsHint.${k}`)}</p>
              <div className="mt-2 flex flex-wrap gap-1">{(menu[k] ?? []).map((id) => <span key={id} className="chip max-w-full truncate bg-black/30 font-medium text-neutral-200">{nm(id)}</span>)}{!menu[k]?.length && <span className="text-xs text-muted">—</span>}</div>
            </div>
          ))}
          <div className="col-span-2 text-center text-[10px] font-semibold uppercase tracking-wider text-muted">{t("ba.axisPop")} →</div>
        </div>
      </div>
    </section>
  );
}

function IdList({ title, ids, render, tid }: { title: string; ids: number[]; render: (id: number) => React.ReactNode; tid: string }) {
  const { t } = useApp();
  return <div className="card p-4" data-testid={tid}><h3 className="mb-2 text-sm font-semibold">{title}</h3>{ids.length ? <ol className="space-y-1 text-sm">{ids.map((id, i) => <li key={id} className="flex items-baseline gap-2"><span className="w-4 text-xs text-muted">{i + 1}.</span><span className="flex min-w-0 flex-1 justify-between gap-2 [&>span]:shrink-0 [&>span]:text-xs [&>span]:tabular-nums">{render(id)}</span></li>)}</ol> : <p className="text-sm text-muted">{t("ba.noData")}</p>}</div>;
}

function ComboOptimizer() {
  const { t } = useApp();
  const [f, setF] = useState({ budget: 500000, people: 2, mode: "both" }), [r, setR] = useState<ComboOptRes | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const run = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    const x = await baCall<ComboOptRes>("/api/admin/ba/optimize/combo", { budget: Math.round(+f.budget), people: Math.round(+f.people), mode: f.mode });
    setBusy(false); x.ok ? setR(x.data) : (setR(null), setErr(x.error));
  };
  return (
    <section className="card space-y-4 p-5" data-testid="ba-combo-opt">
      <h3 className="flex items-center gap-2 font-semibold"><Sparkles size={17} className="text-secondary" />{t("ba.comboOpt")}</h3>
      <form onSubmit={run} className="grid gap-3 sm:grid-cols-[1fr_90px_1fr] sm:items-end">
        <label className="text-xs font-medium text-muted">{t("ba.budget")} (₫)<input className="input mt-1.5" type="number" min={50000} step={10000} required value={f.budget} onChange={(e) => setF({ ...f, budget: +e.target.value })} data-testid="ba-opt-budget" /></label>
        <label className="text-xs font-medium text-muted">{t("ba.people")}<input className="input mt-1.5" type="number" min={1} max={20} required value={f.people} onChange={(e) => setF({ ...f, people: +e.target.value })} data-testid="ba-opt-people" /></label>
        <label className="text-xs font-medium text-muted">{t("ba.mode")}<select className="input mt-1.5" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value })} data-testid="ba-opt-mode"><option value="both">{t("ba.mode.both")}</option><option value="hotpot">{t("ba.mode.hotpot")}</option><option value="bbq">{t("ba.mode.bbq")}</option></select></label>
        <button className="btn-primary sm:col-span-3" disabled={busy} data-testid="ba-opt-run">{busy ? t("ba.running") : t("ba.optimize")}</button>
      </form>
      {err && <Note tone="err">{err}</Note>}
      {r && (r.feasible && r.plans.length ? <div className="space-y-2">{r.plans.map((p, i) => <PlanCard key={i} p={p} i={i} />)}</div> : <Note tone="warn">{t("ba.infeasible")}</Note>)}
      {!!r?.excluded?.length && <p className="text-[11px] text-muted">{t("ba.excluded")}: {r.excluded.length} ({r.excluded.filter((x) => x.reason === "no_cost").length} {t("ba.excl.no_cost")}, {r.excluded.filter((x) => x.reason === "unavailable").length} {t("ba.excl.unavailable")})</p>}
    </section>
  );
}

function Simulator({ prods }: { prods: Prod[] }) {
  const { t } = useApp();
  const [pid, setPid] = useState(0), [by, setBy] = useState<"pct" | "price">("pct"), [v, setV] = useState(-5), [r, setR] = useState<SimRes | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const sel = prods.find((p) => p.id === pid);
  const run = async (e: React.FormEvent) => {
    e.preventDefault(); if (!pid) return; setBusy(true); setErr("");
    const x = await baCall<SimRes>("/api/admin/ba/simulate", by === "pct" ? { productId: pid, pricePct: +v } : { productId: pid, newPrice: Math.round(+v) });
    setBusy(false);
    if (x.ok) return setR(x.data);
    setR(null); setErr(x.status === 422 ? `${t("ba.simNoCost")}${x.body?.missing?.length ? ` — ${x.body.missing.map((m: any) => m.message).join(", ")}` : ""}` : x.error);
  };
  const Row = ({ l, b, a, money: isMoney = true }: { l: string; b: number | null; a: number | null; money?: boolean }) => (
    <tr className="border-t border-line"><td className="py-1.5 pr-2 text-muted">{l}</td><td className="text-right tabular-nums">{isMoney ? money(b) : pct(b)}</td><td className="text-right tabular-nums">{isMoney ? money(a) : pct(a)}</td><td className={`text-right tabular-nums ${a != null && b != null ? (a - b > 0 ? "text-green-300" : a - b < 0 ? "text-red-300" : "") : ""}`}>{a == null || b == null ? "—" : isMoney ? signed(a - b) : `${a - b > 0 ? "+" : ""}${pct(a - b)}`}</td></tr>
  );
  return (
    <section className="card space-y-4 p-5" data-testid="ba-simulator">
      <h3 className="flex items-center gap-2 font-semibold"><Calculator size={17} className="text-secondary" />{t("ba.simTitle")}</h3>
      <form onSubmit={run} className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted sm:col-span-2">{t("ba.item")}<select className="input mt-1.5" value={pid} onChange={(e) => { setPid(+e.target.value); setR(null); setErr(""); }} data-testid="ba-sim-product" required><option value={0}>{t("ba.pickItem")}</option>{prods.map((p) => <option key={p.id} value={p.id}>{p.name} — {fmt(p.price)}{p.cost == null ? ` (${t("ba.noCost")})` : ""}</option>)}</select></label>
        <div className="text-xs font-medium text-muted" role="radiogroup" aria-label={t("ba.simBy")}>{t("ba.simBy")}<div className="mt-1.5 inline-flex w-full gap-1 rounded-full bg-black/30 p-1 ring-1 ring-inset ring-white/10">{(["pct", "price"] as const).map((k) => <button type="button" key={k} role="radio" aria-checked={by === k} onClick={() => { setBy(k); setV(k === "pct" ? -5 : sel?.price ?? 0); }} className={`min-h-[36px] flex-1 rounded-full px-3 text-sm font-semibold transition ${by === k ? "bg-white text-neutral-900" : "text-muted hover:text-white"}`}>{t(`ba.simBy.${k}`)}</button>)}</div></div>
        <label className="text-xs font-medium text-muted">{by === "pct" ? t("ba.simPct") : t("ba.simPrice")}<input className="input mt-1.5" type="number" step={by === "pct" ? 0.5 : 1000} min={by === "pct" ? -90 : 0} max={by === "pct" ? 300 : undefined} required value={v} onChange={(e) => setV(+e.target.value)} data-testid="ba-sim-value" /></label>
        <button className="btn-primary sm:col-span-2" disabled={busy || !pid} data-testid="ba-sim-run">{busy ? t("ba.running") : t("ba.simulate")}</button>
      </form>
      {err && <Note tone="err">{err}</Note>}
      {r && (
        <div className="space-y-2" data-testid="ba-sim-result">
          <p className="text-sm"><b>{r.name}</b>: {fmt(r.oldPrice)} → <b>{fmt(r.newPrice)}</b> · {t("ba.qty")} {num(r.qty)}</p>
          <div className="overflow-x-auto"><table className="w-full min-w-[360px] text-sm"><thead className="text-xs text-muted"><tr><th /><th className="text-right font-medium">{t("ba.before")}</th><th className="text-right font-medium">{t("ba.after")}</th><th className="text-right font-medium">{t("ba.delta")}</th></tr></thead>
            <tbody><Row l={t("ba.revenue")} b={r.before.revenue} a={r.after.revenue} /><Row l={t("ba.cogs")} b={r.before.cogs} a={r.after.cogs} /><Row l={t("ba.grossProfit")} b={r.before.grossProfit} a={r.after.grossProfit} /><Row l={t("ba.margin")} b={r.before.marginPct} a={r.after.marginPct} money={false} /></tbody></table></div>
          {!!r.assumptions?.length && <div><div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t("ba.assumptions")}</div><ul className="list-disc pl-5 text-xs text-muted">{r.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul></div>}
        </div>
      )}
    </section>
  );
}
