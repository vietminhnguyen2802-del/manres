// AI Business Analyst client: types for /api/admin/ba/* (docs/AI_BUSINESS_ANALYST.md §5) and fetch helpers.
import { fmt } from "@/lib/i18n";

export type RangeKey = "today" | "7d" | "30d" | "month" | "custom";
export type DataMode = "real" | "demo" | "all";
export interface BaFilter { range: RangeKey; from: string; to: string; data: DataMode }
export interface Missing { field: string; message: string; productIds?: number[] }
export type MenuClass = "star" | "plowhorse" | "puzzle" | "dog";
export interface Item { productId: number; name: string; group: string; kind: string; price: number; unitCost: number | null; costIsDemo: boolean; qty: number; revenue: number; cogs: number | null; grossProfit: number | null; marginPct: number | null; unitProfit: number | null; class: MenuClass | null }
export interface ComboComp { productId: number; name: string; quantity: number; price: number; unitCost: number | null }
export interface Combo { productId: number; name: string; price: number; unitCost: number | null; componentsRetail: number; components: ComboComp[]; qty: number; revenue: number; cogs: number | null; grossProfit: number | null; marginPct: number | null }
export interface Overview {
  range: { key: RangeKey; from: string; to: string; label: string }; dataMode: DataMode; hasData: boolean; usesDemo: boolean; missing: Missing[];
  kpi: { revenue: number; cogs: number | null; grossProfit: number | null; grossMarginPct: number | null; orders: number; avgOrderValue: number; cogsCoveragePct: number; cogsEstimated: boolean; vatExcluded: boolean };
  bestCombo: { productId: number; name: string; qty: number; revenue: number; grossProfit: number | null } | null;
  daily: { day: string; revenue: number; cogs: number | null; grossProfit: number | null; orders: number }[]; items: Item[]; combos: Combo[];
}
export type KpiStatus = "good" | "warn" | "bad" | "no_data";
export interface MiaSplit { n: number; avgSec: number | null; medianSec: number | null }
export interface Kpi { key: string; name: string; formula: string; value: number | null; unit: string; status: KpiStatus; target: number | null; n?: number; basis: string; reason: string; extra?: { withMia?: MiaSplit; withoutMia?: MiaSplit } & Record<string, unknown> }
export interface KpisRes { kpis: Kpi[]; priorities: { key: string; why: string; target: string; basis: string }[]; lastTestRun: { id: number; at: string; pricing: { tested: number; passed: number }; budget: { tested: number; passed: number } } | null; usesDemo?: boolean }
export interface TestRun { id: number; at: string; pricing: { tested: number; passed: number; pct: number | null; failures: { orderId: number | string; expected: unknown; stored: unknown }[] }; budget: { tested: number; passed: number; pct: number | null; failures: { people: number; budget: number; total: number }[] } }
export type ProposalType = "combo_reprice" | "combo_swap" | "promote_item" | "new_combo" | "review_cost" | "demote_item";
export interface Proposal {
  id: string; type: ProposalType; title: string; problem: string; evidence: string[]; proposal: string; change: Record<string, any>;
  expected: { cost: number; revenue: number; grossProfit: number; deltaGrossProfit: number; assumptions: string[] };
  customerImpact: "low" | "medium" | "high"; impactNote: string; status: "pending" | "applied" | "rejected" | "stale";
}
export interface OptimizeRes { proposals: Proposal[]; menu: Record<MenuClass, number[]>; topSellers: number[]; highMargin: number[]; slowMovers: number[]; missing: Missing[]; usesDemo?: boolean }
export interface Plan { items: { productId: number; name: string; quantity: number; price: number; unitCost: number | null }[]; price: number; cogs: number; grossProfit: number; marginPct: number; withinBudget: boolean }
export interface ComboOptRes { feasible: boolean; plans: Plan[]; excluded: { productId: number; reason: "no_cost" | "unavailable" | string }[] }
export interface Money4 { revenue: number; cogs: number; grossProfit: number; marginPct: number | null }
export interface SimRes { productId: number; name: string; oldPrice: number; newPrice: number; qty: number; before: Money4; after: Money4; delta: { revenue: number; grossProfit: number }; assumptions: string[] }
export interface ChatTable { title: string; columns: string[]; rows: unknown[][] }
export interface ChatRes { provider: "claude" | "demo"; text: string; toolCalls: { name: string; args: unknown }[]; data: { tables?: ChatTable[]; proposals?: Proposal[]; plans?: Plan[] } }

// Dev-only mock: NEXT_PUBLIC_BA_MOCK=1 at build time swaps in fixtures; the default build calls the real API.
export const BA_MOCK = process.env.NEXT_PUBLIC_BA_MOCK === "1";
export const baReady: Promise<void> = BA_MOCK && typeof window !== "undefined" ? import("@/lib/ba-fixtures").then((m) => m.installBaMock()) : Promise.resolve();

export type Res<T> = { ok: true; status: number; data: T } | { ok: false; status: number; error: string; body: any };
export async function baCall<T>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<Res<T>> {
  await baReady;
  try {
    const r = await fetch(path, { method, headers: body === undefined ? undefined : { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    return r.ok ? { ok: true, status: r.status, data: j as T } : { ok: false, status: r.status, error: j?.error ?? `HTTP ${r.status}`, body: j };
  } catch (e) { return { ok: false, status: 0, error: String((e as Error)?.message ?? e), body: null }; }
}

// null while a custom range is incomplete, so callers skip the request.
export function baQuery(f: BaFilter): string | null {
  const p = new URLSearchParams({ range: f.range, data: f.data });
  if (f.range === "custom") { if (!f.from || !f.to) return null; p.set("from", f.from); p.set("to", f.to); }
  return p.toString();
}

const nf1 = new Intl.NumberFormat("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const pct = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? "—" : `${nf1.format(v)}%`);
export const money = (v: number | null | undefined) => (v == null ? "—" : fmt(v));
export const signed = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${fmt(v)}`);
export const num = (v: number | null | undefined) => (v == null ? "—" : new Intl.NumberFormat("vi-VN").format(v));
// KPI value by unit: "%", money ("VND"/"đ"/"₫") or seconds.
export function kpiVal(v: number | null | undefined, unit: string) {
  if (v == null) return "—";
  const u = (unit || "").toLowerCase();
  if (u === "%") return pct(v);
  if (["vnd", "đ", "₫", "vnđ"].includes(u)) return fmt(v);
  if (["s", "sec", "giây", "seconds"].includes(u)) return secs(v);
  return `${num(v)}${unit ? ` ${unit}` : ""}`;
}
export const secs = (v: number | null | undefined) => (v == null ? "—" : v >= 90 ? `${nf1.format(v / 60)} phút` : `${Math.round(v)} giây`);
