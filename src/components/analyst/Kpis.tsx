"use client";
// B. KPI: one card per KPI, with-vs-without-Mia selection time, priorities, test runner.
import { useEffect, useState } from "react";
import { FlaskConical, Bot, Target } from "lucide-react";
import { useApp } from "@/components/Providers";
import { baCall, kpiVal, num, pct, secs, type Kpi, type KpisRes, type TestRun } from "@/lib/ba";
import { H2, Note, Skel } from "./parts";

const TONE: Record<string, [string, string]> = {
  good: ["border-success/40", "bg-success/15 text-green-300"], warn: ["border-warn/40", "bg-warn/15 text-amber-300"],
  bad: ["border-danger/50", "bg-danger/15 text-red-300"], no_data: ["border-white/10", "bg-white/10 text-neutral-400"],
};

export function Kpis({ q, onDemo }: { q: string; onDemo: (b: boolean) => void }) {
  const { t, toast } = useApp();
  const [d, setD] = useState<KpisRes | null>(null), [err, setErr] = useState(""), [run, setRun] = useState<TestRun | null>(null), [busy, setBusy] = useState(false), [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true; setD(null); setErr("");
    baCall<KpisRes>(`/api/admin/ba/kpis?${q}`).then((r) => { if (!live) return; if (r.ok) { setD(r.data); onDemo(!!r.data.usesDemo); } else setErr(r.error); });
    return () => { live = false; };
  }, [q, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const runTests = async () => {
    setBusy(true);
    const r = await baCall<{ run: TestRun }>("/api/admin/ba/kpis/run-tests", {});
    setBusy(false);
    if (!r.ok) return toast(`${t("ba.testFail")}: ${r.error}`, "err");
    setRun(r.data.run); toast(t("ba.testDone")); setTick((x) => x + 1);
  };
  if (err) return <Note tone="err">{err}</Note>;
  if (!d) return <Skel h="h-44" n={6} cols="sm:grid-cols-2 xl:grid-cols-3" />;
  const sel = d.kpis.find((k) => k.key === "selection_time");
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 [&>*]:min-w-0">{d.kpis.map((k) => <KpiCard key={k.key} k={k} />)}</div>
      <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        {sel && <MiaCard k={sel} />}
        <section className="card p-5" data-testid="ba-priorities">
          <h3 className="mb-3 flex items-center gap-2 font-semibold"><Target size={17} className="text-secondary" />{t("ba.priorities")}</h3>
          {d.priorities.length ? <ol className="space-y-3">{d.priorities.map((p, i) => {
            const k = d.kpis.find((x) => x.key === p.key);
            return <li key={p.key} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-strong text-xs font-bold">{i + 1}</span><div className="min-w-0 text-sm"><b>{k?.name ?? p.key}</b><p className="text-neutral-300">{p.why}</p><p className="mt-0.5 text-xs text-muted">{t("ba.target")}: {p.target} · {t("ba.basis")}: {p.basis}</p></div></li>;
          })}</ol> : <p className="text-sm text-muted">{t("ba.noPriorities")}</p>}
        </section>
      </div>
      <section className="card space-y-4 p-5" data-testid="ba-tests">
        <H2 sub={d.lastTestRun ? `${t("ba.lastRun")}: ${new Date(d.lastTestRun.at).toLocaleString("vi-VN")} · ${t("ba.pricingShort")} ${d.lastTestRun.pricing.passed}/${d.lastTestRun.pricing.tested} · ${t("ba.budgetShort")} ${d.lastTestRun.budget.passed}/${d.lastTestRun.budget.tested}` : t("ba.neverRun")}
          right={<button className="btn-primary" data-testid="ba-run-tests" disabled={busy} onClick={runTests}><FlaskConical size={17} />{busy ? t("ba.running") : t("ba.runTests")}</button>}>{t("ba.testsTitle")}</H2>
        {run && <TestResult run={run} />}
      </section>
    </div>
  );
}

function KpiCard({ k }: { k: Kpi }) {
  const { t } = useApp();
  const [border, chip] = TONE[k.status] ?? TONE.no_data;
  return (
    <article className={`card space-y-2 border-2 p-4 ${border}`} data-testid={`ba-kpi-card-${k.key}`} data-status={k.status}>
      <div className="flex items-start justify-between gap-2"><h3 className="min-w-0 font-semibold">{k.name}</h3><span className={`chip shrink-0 ${chip}`}>{t(`ba.status.${k.status}`)}</span></div>
      <div className={`text-2xl font-bold tabular-nums ${k.status === "no_data" ? "text-neutral-500" : ""}`}>{k.status === "no_data" && k.value == null ? t("ba.status.no_data") : kpiVal(k.value, k.unit)}</div>
      <p className="font-mono text-[11px] leading-snug text-muted">{k.formula}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted">{t("ba.target")}</dt><dd className="tabular-nums">{kpiVal(k.target, k.unit)}</dd>
        {k.n != null && <><dt className="text-muted">n</dt><dd className="tabular-nums">{num(k.n)}</dd></>}
        <dt className="text-muted">{t("ba.basis")}</dt><dd className="text-neutral-300">{k.basis || "—"}</dd>
        <dt className="text-muted">{t("ba.reason")}</dt><dd className="text-neutral-300">{k.reason || "—"}</dd>
      </dl>
    </article>
  );
}

function MiaCard({ k }: { k: Kpi }) {
  const { t } = useApp();
  const w = k.extra?.withMia, wo = k.extra?.withoutMia;
  const diff = w?.medianSec != null && wo?.medianSec ? ((wo.medianSec - w.medianSec) / wo.medianSec) * 100 : null;
  const Col = ({ l, s, hl }: { l: string; s?: { n: number; avgSec: number | null; medianSec: number | null }; hl?: boolean }) => (
    <div className={`rounded-2xl p-3 ${hl ? "bg-primary/10 ring-1 ring-inset ring-primary/30" : "bg-black/25"}`}>
      <div className="text-xs text-muted">{l}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{s && s.n >= 5 ? secs(s.medianSec) : t("ba.status.no_data")}</div>
      <div className="text-[11px] text-muted">{t("ba.median")} · {t("ba.avg")} {secs(s?.avgSec)} · n={s?.n ?? 0}</div>
    </div>
  );
  return (
    <section className="card p-5" data-testid="ba-mia-compare">
      <h3 className="mb-3 flex items-center gap-2 font-semibold"><Bot size={17} className="text-secondary" />{t("ba.miaTitle")}</h3>
      <div className="grid grid-cols-2 gap-2"><Col l={t("ba.withMia")} s={w} hl /><Col l={t("ba.withoutMia")} s={wo} /></div>
      <p className="mt-3 text-xs text-muted">{diff != null && (w?.n ?? 0) >= 5 && (wo?.n ?? 0) >= 5 ? t(diff >= 0 ? "ba.miaFaster" : "ba.miaSlower").replace("{p}", pct(Math.abs(diff))) : t("ba.miaNeedData")}</p>
    </section>
  );
}

function TestResult({ run }: { run: TestRun }) {
  const { t } = useApp();
  const Box = ({ l, x }: { l: string; x: { tested: number; passed: number; pct: number | null } }) => (
    <div className={`rounded-2xl p-3 ${x.passed === x.tested ? "bg-success/10" : "bg-danger/10"}`}><div className="text-xs text-muted">{l}</div><div className="text-xl font-bold tabular-nums">{pct(x.pct)}</div><div className="text-[11px] text-muted">{x.passed}/{x.tested} {t("ba.passed")}</div></div>
  );
  const show = (v: unknown) => (typeof v === "number" ? new Intl.NumberFormat("vi-VN").format(v) : JSON.stringify(v));
  return (
    <div className="space-y-3" data-testid="ba-test-result">
      <div className="grid grid-cols-2 gap-2"><Box l={t("ba.pricingShort")} x={run.pricing} /><Box l={t("ba.budgetShort")} x={run.budget} /></div>
      {!run.pricing.failures.length && !run.budget.failures.length && <Note>{t("ba.noFailures")}</Note>}
      {!!run.pricing.failures.length && <div className="panel overflow-x-auto"><table className="w-full min-w-[420px] text-xs"><caption className="px-3 py-2 text-left font-semibold text-red-200">{t("ba.pricingFailures")}</caption><thead className="text-left text-muted"><tr><th className="px-3 py-1.5">{t("ba.orderId")}</th><th>{t("ba.expectedVal")}</th><th>{t("ba.storedVal")}</th></tr></thead><tbody>{run.pricing.failures.map((f, i) => <tr key={i} className="border-t border-line"><td className="px-3 py-1.5">#{f.orderId}</td><td className="font-mono">{show(f.expected)}</td><td className="font-mono">{show(f.stored)}</td></tr>)}</tbody></table></div>}
      {!!run.budget.failures.length && <div className="panel overflow-x-auto"><table className="w-full min-w-[420px] text-xs"><caption className="px-3 py-2 text-left font-semibold text-red-200">{t("ba.budgetFailures")}</caption><thead className="text-left text-muted"><tr><th className="px-3 py-1.5">{t("ba.people")}</th><th>{t("ba.budget")}</th><th>{t("ba.total")}</th></tr></thead><tbody>{run.budget.failures.map((f, i) => <tr key={i} className="border-t border-line"><td className="px-3 py-1.5">{f.people}</td><td className="tabular-nums">{show(f.budget)}</td><td className="tabular-nums text-red-300">{show(f.total)}</td></tr>)}</tbody></table></div>}
    </div>
  );
}
