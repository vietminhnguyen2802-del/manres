"use client";
// AI Business Analyst tab (admin only): shared filters + sections A–D. Spec: docs/AI_BUSINESS_ANALYST.md §6.
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BarChart3, Bot, Database, Gauge, Lightbulb, PackagePlus, Trash2 } from "lucide-react";
import { useApp } from "@/components/Providers";
import { BA_MOCK, baCall, baQuery, type BaFilter, type DataMode, type Overview as Ov, type RangeKey } from "@/lib/ba";
import { Overview } from "./Overview";
import { Kpis } from "./Kpis";
import { Optimize } from "./Optimize";
import { Chat, type ChatMsg } from "./Chat";
import { Confirm, Note, Skel } from "./parts";

type Sec = "overview" | "kpi" | "optimize" | "chat";
const SECS: [Sec, string, React.ElementType][] = [["overview", "ba.secA", BarChart3], ["kpi", "ba.secB", Gauge], ["optimize", "ba.secC", Lightbulb], ["chat", "ba.secD", Bot]];
const RANGES: RangeKey[] = ["today", "7d", "30d", "month", "custom"];
const MODES: DataMode[] = ["real", "demo", "all"];
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);

const Seg = <T extends string>({ value, opts, label, onChange, tid, lbl }: { value: T; opts: T[]; label: string; onChange: (v: T) => void; tid: string; lbl: (v: T) => string }) => (
  <div role="radiogroup" aria-label={label} className="no-scrollbar inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-black/30 p-1 ring-1 ring-inset ring-white/10">
    {opts.map((o) => <button key={o} type="button" role="radio" aria-checked={value === o} data-testid={`${tid}-${o}`} onClick={() => onChange(o)} className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition ${value === o ? "bg-white text-neutral-900" : "text-muted hover:text-white"}`}>{lbl(o)}</button>)}
  </div>
);

export function Analyst({ onGoMenu }: { onGoMenu: () => void }) {
  const { t, toast } = useApp();
  const [f, setF] = useState<BaFilter>({ range: "7d", from: "", to: "", data: "real" });
  const [sec, setSec] = useState<Sec>("overview"), [seen, setSeen] = useState<Set<Sec>>(new Set(["overview"]));
  const [ov, setOv] = useState<Ov | null>(null), [err, setErr] = useState(""), [ovTick, setOvTick] = useState(0);
  const [demoSeen, setDemoSeen] = useState<Record<string, boolean>>({});
  const [chat, setChat] = useState<ChatMsg[]>([]), [focus, setFocus] = useState<string | null>(null);
  const [dlg, setDlg] = useState<null | "load" | "clear">(null), [gen, setGen] = useState({ days: 30, ordersPerDay: 25 }), [busy, setBusy] = useState(false);
  const q = baQuery(f);
  const badRange = f.range === "custom" && !!f.from && !!f.to && f.from > f.to;

  useEffect(() => {
    if (!q || badRange) return;
    let live = true; setOv(null); setErr("");
    baCall<Ov>(`/api/admin/ba/overview?${q}`).then((r) => { if (!live) return; r.ok ? setOv(r.data) : setErr(r.status === 401 || r.status === 403 ? t("ba.forbidden") : r.error); });
    return () => { live = false; };
  }, [q, ovTick, badRange]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (s: Sec) => { setSec(s); setSeen((x) => new Set(x).add(s)); };
  const markDemo = useCallback((k: string) => (b: boolean) => setDemoSeen((x) => (x[k] === b ? x : { ...x, [k]: b })), []);
  const demo = f.data === "demo" || !!ov?.usesDemo || Object.values(demoSeen).some(Boolean);

  // Load = generate demo orders then fill missing costs with sample values; both flagged demo server-side.
  const runDemo = async () => {
    setBusy(true);
    if (dlg === "load") {
      const a = await baCall<{ ok: boolean; counts: Record<string, number> }>("/api/admin/ba/demo-data", { action: "generate", days: gen.days, ordersPerDay: gen.ordersPerDay });
      const b = a.ok ? await baCall<{ ok: boolean; counts: Record<string, number> }>("/api/admin/ba/demo-data", { action: "fill_demo_costs" }) : a;
      setBusy(false); setDlg(null);
      if (!a.ok || !b.ok) return toast(`${t("ba.demoErr")}: ${!a.ok ? a.error : !b.ok ? b.error : ""}`, "err");
      toast(`${t("ba.demoLoaded")} ${counts({ ...a.data.counts, ...b.data.counts })}`);
      setF((x) => ({ ...x, data: x.data === "real" ? "demo" : x.data }));
    } else {
      const a = await baCall<{ ok: boolean; counts: Record<string, number> }>("/api/admin/ba/demo-data", { action: "clear" });
      setBusy(false); setDlg(null);
      if (!a.ok) return toast(`${t("ba.demoErr")}: ${a.error}`, "err");
      toast(`${t("ba.demoCleared")} ${counts(a.data.counts)}`);
    }
    setOvTick((x) => x + 1);
  };
  const counts = (c: Record<string, number> = {}) => Object.entries(c).map(([k, v]) => `${k}: ${v}`).join(", ");

  return (
    <div className="space-y-5" data-testid="analyst">
      {BA_MOCK && <Note tone="warn" tid="ba-mock-note">{t("ba.mockNote")}</Note>}
      <div className="card space-y-3 p-4" data-testid="ba-filters">
        <div className="flex flex-wrap items-center gap-2">
          <Seg value={f.range} opts={RANGES} label={t("ba.range")} tid="ba-range" lbl={(r) => t(`ba.range.${r}`)} onChange={(range) => setF((x) => ({ ...x, range, ...(range === "custom" && !x.from ? { from: new Date(Date.now() - 6 * 864e5 + 7 * 3600e3).toISOString().slice(0, 10), to: today() } : {}) }))} />
          <Seg value={f.data} opts={MODES} label={t("ba.dataMode")} tid="ba-data" lbl={(m) => t(`ba.data.${m}`)} onChange={(data) => setF((x) => ({ ...x, data }))} />
        </div>
        {f.range === "custom" && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-medium text-muted">{t("ba.from")}<input type="date" className="input mt-1 !w-44" value={f.from} max={f.to || undefined} onChange={(e) => setF({ ...f, from: e.target.value })} data-testid="ba-from" /></label>
            <label className="text-xs font-medium text-muted">{t("ba.to")}<input type="date" className="input mt-1 !w-44" value={f.to} min={f.from || undefined} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="ba-to" /></label>
            {(badRange || !q) && <span className="pb-3 text-xs text-red-300">{t(badRange ? "ba.badRange" : "ba.needDates")}</span>}
          </div>
        )}
        {ov && <p className="text-xs text-muted">{ov.range.label} · {ov.range.from} → {ov.range.to}</p>}
      </div>
      {demo && <div role="status" data-testid="ba-demo-banner" className="flex items-center gap-3 rounded-2xl border-2 border-warn/60 bg-warn/15 px-4 py-3 text-sm font-semibold text-amber-200"><AlertTriangle size={20} className="shrink-0" /><span><span className="mr-2 rounded-md bg-warn px-1.5 py-0.5 text-xs font-extrabold tracking-widest text-neutral-900">DEMO</span>{t("ba.demoBanner")}</span></div>}
      <nav className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1" aria-label={t("ba.sections")}>
        {SECS.map(([k, l, I]) => <button key={k} data-testid={`ba-sec-${k}`} aria-current={sec === k ? "page" : undefined} onClick={() => go(k)} className={sec === k ? "pill-on" : "pill-off"}><I size={16} />{t(l)}</button>)}
      </nav>
      {err && <Note tone="err" tid="ba-error">{err}</Note>}
      {ov && sec !== "chat" && (!ov.hasData || ov.missing.length > 0) && (
        <section className={`card space-y-3 p-5 ${!ov.hasData ? "border-2 border-dashed border-white/15" : ""}`} data-testid={ov.hasData ? "ba-missing" : "ba-empty"}>
          <h3 className="flex items-center gap-2 font-semibold"><Database size={17} className="text-secondary" />{t(ov.hasData ? "ba.missingTitle" : "ba.emptyTitle")}</h3>
          {!ov.hasData && <p className="text-sm text-muted">{t("ba.emptyText")}</p>}
          {!!ov.missing.length && <ul className="space-y-1 text-sm">{ov.missing.map((m) => <li key={m.field} className="flex gap-2" data-testid="ba-missing-item"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warn" /><span><b className="mr-1 font-mono text-xs text-muted">{m.field}</b>{m.message}</span></li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary btn-sm" onClick={onGoMenu} data-testid="ba-go-cost"><PackagePlus size={15} />{t("ba.enterCost")}</button>
            <button className="btn-ghost btn-sm" onClick={() => setDlg("load")} data-testid="ba-demo-load"><Database size={15} />{t("ba.loadDemo")}</button>
            <button className="btn-ghost btn-sm text-red-300" onClick={() => setDlg("clear")} data-testid="ba-demo-clear"><Trash2 size={15} />{t("ba.clearDemo")}</button>
          </div>
        </section>
      )}
      {q && !badRange && !ov && !err && sec === "overview" && <Skel n={8} cols="grid-cols-2 md:grid-cols-4" />}
      {q && !badRange && <>
        <div hidden={sec !== "overview"}>{ov?.hasData && <Overview ov={ov} />}</div>
        {seen.has("kpi") && <div hidden={sec !== "kpi"}><Kpis q={q} onDemo={markDemo("kpi")} /></div>}
        {seen.has("optimize") && <div hidden={sec !== "optimize"}><Optimize q={q} ov={ov} focusId={focus} onApplied={() => setOvTick((x) => x + 1)} onDemo={markDemo("opt")} /></div>}
      </>}
      {seen.has("chat") && <div hidden={sec !== "chat"}><Chat msgs={chat} setMsgs={setChat} filter={f} onOpenProposal={(id) => { setFocus(id); go("optimize"); }} /></div>}
      <Confirm open={dlg === "load"} tid="ba-demo-load-dialog" title={t("ba.loadDemo")} confirmLabel={t("ba.loadDemo")} busy={busy} onConfirm={runDemo} onClose={() => setDlg(null)}
        lines={[t("ba.loadL1").replace("{d}", String(gen.days)).replace("{n}", String(gen.ordersPerDay)), t("ba.loadL2"), t("ba.loadL3")]}>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs font-medium text-muted">{t("ba.days")}<input className="input mt-1" type="number" min={1} max={90} value={gen.days} onChange={(e) => setGen({ ...gen, days: Math.min(90, Math.max(1, +e.target.value || 1)) })} /></label>
          <label className="text-xs font-medium text-muted">{t("ba.perDay")}<input className="input mt-1" type="number" min={1} max={80} value={gen.ordersPerDay} onChange={(e) => setGen({ ...gen, ordersPerDay: Math.min(80, Math.max(1, +e.target.value || 1)) })} /></label>
        </div>
      </Confirm>
      <Confirm open={dlg === "clear"} tid="ba-demo-clear-dialog" danger title={t("ba.clearDemo")} confirmLabel={t("ba.clearDemo")} busy={busy} onConfirm={runDemo} onClose={() => setDlg(null)} lines={[t("ba.clearL1"), t("ba.clearL2"), t("ba.clearL3")]} />
    </div>
  );
}
