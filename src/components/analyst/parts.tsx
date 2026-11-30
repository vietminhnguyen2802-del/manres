"use client";
// Shared building blocks for the AI Business Analyst tab.
import { AlertTriangle, Check, Info, X } from "lucide-react";
import { useApp } from "@/components/Providers";
import { Sheet } from "@/components/ui";
import { money, pct, signed, type ChatTable, type Plan, type Proposal } from "@/lib/ba";

export const H2 = ({ children, sub, right }: { children: React.ReactNode; sub?: string; right?: React.ReactNode }) => (
  <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><h2 className="h-display text-xl sm:text-2xl">{children}</h2>{sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}</div>{right}</div>
);

export const Note = ({ children, tone = "info", tid }: { children: React.ReactNode; tone?: "info" | "warn" | "err"; tid?: string }) => (
  <p data-testid={tid} role={tone === "err" ? "alert" : undefined} className={`flex items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs ${tone === "err" ? "bg-danger/10 text-red-200 ring-1 ring-inset ring-danger/30" : tone === "warn" ? "bg-warn/10 text-amber-200 ring-1 ring-inset ring-warn/30" : "bg-white/[.04] text-muted ring-1 ring-inset ring-white/10"}`}>
    {tone === "info" ? <Info size={14} className="mt-px shrink-0" /> : <AlertTriangle size={14} className="mt-px shrink-0" />}<span className="min-w-0">{children}</span>
  </p>
);

export const NoCost = () => { const { t } = useApp(); return <span className="text-muted" title={t("ba.noCost")}>—<span className="ml-1 text-[10px]">{t("ba.noCost")}</span></span>; };
export const DemoChip = () => { const { t } = useApp(); return <span className="chip bg-warn/15 !px-1.5 text-[10px] text-amber-300">{t("ba.sample")}</span>; };
export const Skel = ({ h = "h-24", n = 4, cols = "sm:grid-cols-4" }: { h?: string; n?: number; cols?: string }) => <div className={`grid gap-3 ${cols}`}>{Array.from({ length: n }).map((_, i) => <div key={i} className={`skeleton rounded-3xl ${h}`} />)}</div>;

// Confirmation dialog listing exactly what will change.
export function Confirm({ open, title, lines, children, confirmLabel, danger, busy, onConfirm, onClose, tid }: { open: boolean; title: string; lines?: React.ReactNode[]; children?: React.ReactNode; confirmLabel: string; danger?: boolean; busy?: boolean; onConfirm: () => void; onClose: () => void; tid?: string }) {
  const { t } = useApp();
  return (
    <Sheet open={open} onClose={onClose} label={title} testid={tid}>
      <div className="space-y-4 p-6">
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-bold">{title}</h3><button className="icon-btn !h-9 !w-9" aria-label={t("close")} onClick={onClose}><X size={16} /></button></div>
        {lines && <ul className="space-y-1.5 text-sm">{lines.map((l, i) => <li key={i} className="flex gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-secondary" /><span className="min-w-0">{l}</span></li>)}</ul>}
        {children}
        <div className="grid grid-cols-2 gap-2 pt-1"><button className="btn-ghost" onClick={onClose} disabled={busy}>{t("cancel")}</button><button className={danger ? "btn-danger" : "btn-primary"} data-testid="ba-confirm" disabled={busy} onClick={onConfirm}><Check size={16} />{confirmLabel}</button></div>
      </div>
    </Sheet>
  );
}

const IMPACT: Record<string, [string, string]> = { low: ["ba.impLow", "bg-success/15 text-green-300"], medium: ["ba.impMed", "bg-warn/15 text-amber-300"], high: ["ba.impHigh", "bg-danger/15 text-red-300"] };
const STATUS: Record<string, string> = { pending: "bg-white/10 text-neutral-200", applied: "bg-success/15 text-green-300", rejected: "bg-white/10 text-muted", stale: "bg-warn/15 text-amber-300" };

export function ProposalCard({ p, onApply, onReject, busy, compact, onOpen }: { p: Proposal; onApply?: () => void; onReject?: () => void; busy?: boolean; compact?: boolean; onOpen?: () => void }) {
  const { t } = useApp();
  const [impKey, impCls] = IMPACT[p.customerImpact] ?? IMPACT.low, e = p.expected;
  const Lbl = ({ k }: { k: string }) => <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted">{t(k)}</div>;
  return (
    <article id={`ba-p-${p.id}`} data-testid="ba-proposal" data-type={p.type} data-status={p.status} className={`card space-y-3 p-4 ${p.status !== "pending" ? "opacity-70" : ""} ${compact ? "!rounded-2xl bg-surface-2" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="min-w-0 font-semibold">{p.title}</h3>
        <div className="flex flex-wrap gap-1"><span className="chip bg-secondary/15 text-secondary">{t(`ba.type.${p.type}`)}</span><span className={`chip ${STATUS[p.status] ?? STATUS.pending}`} data-testid="ba-proposal-status">{t(`ba.st.${p.status}`)}</span></div>
      </div>
      {!compact && <div><Lbl k="ba.problem" /><p className="text-sm">{p.problem}</p></div>}
      {!compact && !!p.evidence?.length && <div><Lbl k="ba.evidence" /><ul className="list-disc space-y-0.5 pl-5 text-sm text-neutral-300">{p.evidence.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      <div><Lbl k="ba.plan" /><p className="text-sm">{p.proposal}</p></div>
      {p.type !== "review_cost" && e && (
        <div><Lbl k="ba.expected" />
          <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {([["ba.cost", money(e.cost)], ["ba.revenue", money(e.revenue)], ["ba.grossProfit", money(e.grossProfit)], ["ba.deltaGp", signed(e.deltaGrossProfit)]] as const).map(([k, v], i) => (
              <div key={k} className="rounded-xl bg-black/25 px-3 py-2"><div className="text-[11px] text-muted">{t(k)}</div><div className={`truncate font-semibold tabular-nums ${i === 3 ? (e.deltaGrossProfit > 0 ? "text-green-300" : e.deltaGrossProfit < 0 ? "text-red-300" : "") : ""}`} data-testid={i === 3 ? "ba-proposal-delta" : undefined}>{v}</div></div>
            ))}
          </div>
        </div>
      )}
      {!compact && <div><Lbl k="ba.custImpact" /><p className="flex flex-wrap items-center gap-2 text-sm"><span className={`chip ${impCls}`}>{t(impKey)}</span><span className="text-neutral-300">{p.impactNote}</span></p></div>}
      {!compact && !!e?.assumptions?.length && <div><Lbl k="ba.assumptions" /><ul className="list-disc space-y-0.5 pl-5 text-xs text-muted">{e.assumptions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
      {p.type === "review_cost" && !compact && <Note>{t("ba.infoOnly")}</Note>}
      {(onApply || onReject || onOpen) && (
        <div className="flex flex-wrap gap-2 pt-1">
          {onOpen && <button className="btn-ghost btn-sm" onClick={onOpen} data-testid="ba-open-proposal">{t("ba.openInC")}</button>}
          {p.status === "pending" && p.type !== "review_cost" && onApply && <button className="btn-primary btn-sm" data-testid="ba-apply" disabled={busy} onClick={onApply}><Check size={14} />{t("ba.apply")}</button>}
          {p.status === "pending" && onReject && <button className="btn-ghost btn-sm" data-testid="ba-reject" disabled={busy} onClick={onReject}><X size={14} />{t("ba.skip")}</button>}
        </div>
      )}
    </article>
  );
}

export function PlanCard({ p, i }: { p: Plan; i: number }) {
  const { t } = useApp();
  return (
    <div className="panel space-y-2 p-4" data-testid="ba-plan">
      <div className="flex items-center justify-between gap-2"><b>{t("ba.planN")} {i + 1}</b>{p.withinBudget && <span className="chip bg-success/15 text-green-300">{t("ba.withinBudget")}</span>}</div>
      <ul className="space-y-0.5 text-sm">{p.items.map((x) => <li key={x.productId} className="flex justify-between gap-2"><span className="min-w-0 truncate">{x.quantity} × {x.name}</span><span className="shrink-0 tabular-nums text-muted">{money(x.price * x.quantity)}</span></li>)}</ul>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 border-t border-line pt-2 text-xs sm:grid-cols-4">
        <span>{t("ba.price")}: <b className="tabular-nums">{money(p.price)}</b></span><span>{t("ba.cogsShort")}: <b className="tabular-nums">{money(p.cogs)}</b></span>
        <span>{t("ba.grossProfit")}: <b className="tabular-nums text-green-300">{money(p.grossProfit)}</b></span><span>{t("ba.margin")}: <b className="tabular-nums">{pct(p.marginPct)}</b></span>
      </div>
    </div>
  );
}

// Generic table from chat tool data; numbers ≥ 1000 shown as VND.
export function DataTable({ tb }: { tb: ChatTable }) {
  const cell = (v: unknown) => (typeof v === "number" ? (Math.abs(v) >= 1000 ? money(v) : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v)) : v == null ? "—" : String(v));
  return (
    <div className="panel overflow-hidden" data-testid="ba-chat-table">
      {tb.title && <div className="border-b border-line px-3 py-2 text-xs font-semibold text-neutral-200">{tb.title}</div>}
      <div className="overflow-x-auto"><table className="w-full text-xs"><thead className="text-left text-muted"><tr>{tb.columns.map((c, i) => <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{c}</th>)}</tr></thead>
        <tbody>{tb.rows.map((r, i) => <tr key={i} className="border-t border-line">{r.map((v, j) => <td key={j} className={`whitespace-nowrap px-3 py-1.5 ${typeof v === "number" ? "tabular-nums" : ""}`}>{cell(v)}</td>)}</tr>)}</tbody></table></div>
    </div>
  );
}
