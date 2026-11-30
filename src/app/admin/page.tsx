"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { BarChart3, UtensilsCrossed, QrCode, BadgePercent, Users, LogOut, MonitorSmartphone, Wallet, ReceiptText, TrendingUp, Flame, Gauge, Plus, Search, Pencil, Trash2, X, Printer, Download, Lock, Unlock, KeyRound, BrainCircuit } from "lucide-react";
import { useApp } from "@/components/Providers";
import { OriginNotice } from "@/components/OriginNotice";
import { LangToggle, Logo } from "@/components/Header";
import { Img, Sheet } from "@/components/ui";
import { fmt, fmtShort } from "@/lib/i18n";
import { baReady } from "@/lib/ba";
import { Analyst } from "@/components/analyst/Analyst";

const TABS = [["Analytics", "ad.analytics", BarChart3], ["Analyst", "ad.analyst", BrainCircuit], ["Menu", "ad.menu", UtensilsCrossed], ["Tables", "ad.tables", QrCode], ["Promotions", "ad.promos", BadgePercent], ["Accounts", "ad.accounts", Users]] as const;
type Tab = (typeof TABS)[number][0];
const COLORS = ["#E85D26", "#F5A623", "#22C55E", "#38BDF8", "#A78BFA", "#F472B6", "#FACC15", "#94A3B8"];
const J = (method: string, body?: unknown) => ({ method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

export default function Admin() {
  const router = useRouter();
  const { t } = useApp();
  const [tab, setTab] = useState<Tab>("Analytics"), [me, setMe] = useState<any>(null);
  useEffect(() => { baReady.then(() => fetch("/api/auth/me")).then((r) => r.json()).then((j) => (j.user?.role === "admin" ? setMe(j.user) : router.push("/login"))); }, [router]);
  useEffect(() => {
    const sync = () => { const h = location.hash.slice(1) as Tab; if (TABS.some(([k]) => k === h)) setTab(h); };
    sync(); window.addEventListener("hashchange", sync); return () => window.removeEventListener("hashchange", sync);
  }, []);
  if (!me) return <div className="grid h-[60vh] place-items-center text-muted">{t("loading")}</div>;
  const go = (k: Tab) => { setTab(k); history.replaceState(null, "", `#${k}`); };
  // Analyst is admin-only; the server enforces ADMIN_ONLY on /api/admin/ba/* as well.
  const tabs = TABS.filter(([k]) => k !== "Analyst" || me.role === "admin");
  return (
    <div className="grid gap-5 lg:grid-cols-[240px_1fr] [&>*]:min-w-0">
      <aside className="rounded-3xl border border-line bg-surface p-3 lg:sticky lg:top-4 lg:flex lg:h-[calc(100svh-2rem)] lg:flex-col">
        <div className="flex items-center gap-3 px-2 pb-3 pt-1"><Logo compact /><div className="leading-tight"><b className="block">{t("ad.title")}</b><span className="text-xs text-muted">{me.name}</span></div></div>
        <nav className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1 lg:mx-0 lg:flex-col lg:px-0" aria-label={t("ad.title")}>
          {tabs.map(([k, label, I]) => (
            <button key={k} data-testid={`tab-${k}`} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}
              className={`flex min-h-[44px] shrink-0 items-center gap-3 rounded-2xl px-3.5 text-sm font-medium transition ${tab === k ? "bg-primary-strong text-white shadow-glow" : "text-neutral-300 hover:bg-white/[.06]"}`}>
              <I size={18} />{t(label)}
            </button>
          ))}
        </nav>
        <div className="mt-3 hidden space-y-1 border-t border-line pt-3 lg:mt-auto lg:block">
          <Link href="/staff" className="flex min-h-[44px] items-center gap-3 rounded-2xl px-3.5 text-sm text-neutral-300 hover:bg-white/[.06]"><MonitorSmartphone size={18} />{t("ad.staffView")}</Link>
          <div className="flex items-center justify-between px-1.5 pt-1"><LangToggle /><button className="icon-btn" aria-label={t("logout")} title={t("logout")} onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}><LogOut size={17} /></button></div>
        </div>
      </aside>
      <section className="min-w-0">
        <div className="mb-5 flex items-center justify-between gap-3">
          {tab === "Analyst" ? <h1 className="h-display text-xl leading-tight sm:text-2xl xl:text-3xl" data-testid="ba-title">{t("ba.title")}</h1> : <h1 className="h-display text-3xl sm:text-4xl">{t(TABS.find(([k]) => k === tab)![1])}</h1>}
          <div className="flex items-center gap-2 lg:hidden"><LangToggle /><Link href="/staff" className="icon-btn" aria-label={t("ad.staffView")}><MonitorSmartphone size={18} /></Link><button className="icon-btn" aria-label={t("logout")} onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); }}><LogOut size={17} /></button></div>
        </div>
        {tab === "Analytics" && <Analytics />}{tab === "Menu" && <MenuAdmin />}{tab === "Tables" && <TablesAdmin />}{tab === "Promotions" && <PromoAdmin />}{tab === "Accounts" && <Accounts me={me} />}{tab === "Analyst" && me.role === "admin" && <Analyst onGoMenu={() => go("Menu")} />}
      </section>
    </div>
  );
}

function Analytics() {
  const { t } = useApp();
  const [days, setDays] = useState(7), [d, setD] = useState<any>(null);
  useEffect(() => { fetch(`/api/admin/analytics?days=${days}`).then((r) => r.json()).then(setD); }, [days]);
  const tip = { contentStyle: { background: "#1f1f1f", border: "1px solid rgba(255,255,255,.1)", borderRadius: 14, color: "#fff", fontSize: 12 }, labelStyle: { color: "#A3A3A3" }, cursor: { fill: "rgba(255,255,255,.04)" }, formatter: (v: any) => (typeof v === "number" && v > 5000 ? fmt(v) : v) };
  const ax = { stroke: "#737373", fontSize: 11, tickLine: false, axisLine: false };
  const Box = ({ title, children, wide }: any) => <div className={`card p-5 ${wide ? "xl:col-span-2" : ""}`}><h3 className="mb-4 text-sm font-semibold text-neutral-200">{title}</h3><div className="h-64">{children}</div></div>;
  return (
    <div className="space-y-5" data-testid="analytics">
      <div className="inline-flex gap-1 rounded-full bg-black/30 p-1 ring-1 ring-inset ring-white/10">{[1, 7, 30].map((n) => <button key={n} onClick={() => setDays(n)} aria-pressed={days === n} className={`min-h-[36px] rounded-full px-4 text-sm font-semibold transition ${days === n ? "bg-white text-neutral-900" : "text-muted hover:text-white"}`}>{n}d</button>)}</div>
      {!d ? <div className="grid gap-3 sm:grid-cols-5">{Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-3xl" />)}</div> : <>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          {([[Wallet, t("ad.revenue"), fmt(d.kpi.revenue), "from-primary/25"], [ReceiptText, t("ad.orders"), d.kpi.orders, "from-secondary/20"], [TrendingUp, t("ad.aov"), fmt(d.kpi.avg_order_value), "from-success/20"], [Flame, t("ad.grill"), d.grill.reduce((s: number, x: any) => s + x.requests, 0), "from-danger/20"], [Gauge, t("ad.resp"), `${d.response.avg_response_seconds}s`, "from-sky-500/20"]] as const).map(([I, k, v, g]) => (
            <div key={k} className={`card bg-gradient-to-br ${g} to-transparent p-4`}><span className="mb-3 grid h-9 w-9 place-items-center rounded-xl bg-black/30"><I size={17} /></span><div className="text-xs text-muted">{k}</div><div className="mt-0.5 truncate text-xl font-bold tabular-nums">{v}</div></div>
          ))}
        </div>
        <div className="grid gap-4 xl:grid-cols-2 [&>*]:min-w-0">
          <Box title={t("ad.revDay")} wide><ResponsiveContainer><AreaChart data={d.daily}><defs><linearGradient id="rev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E85D26" stopOpacity={0.5} /><stop offset="100%" stopColor="#E85D26" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} /><XAxis dataKey="day" {...ax} /><YAxis {...ax} tickFormatter={fmtShort} width={44} /><Tooltip {...tip} /><Area type="monotone" dataKey="revenue" stroke="#E85D26" strokeWidth={2.5} fill="url(#rev)" /></AreaChart></ResponsiveContainer></Box>
          <Box title={t("ad.bestProd")}><ResponsiveContainer><BarChart data={d.best} layout="vertical" margin={{ left: 8 }}><CartesianGrid stroke="rgba(255,255,255,.06)" horizontal={false} /><XAxis type="number" {...ax} /><YAxis type="category" dataKey="name" width={120} {...ax} /><Tooltip {...tip} /><Bar dataKey="qty" fill="#F5A623" radius={[0, 8, 8, 0]} barSize={14} /></BarChart></ResponsiveContainer></Box>
          <Box title={t("ad.byCat")}><ResponsiveContainer><PieChart><Pie data={d.byCat} dataKey="revenue" nameKey="category" innerRadius={58} outerRadius={92} paddingAngle={2} stroke="none">{d.byCat.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip {...tip} /><Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11, color: "#A3A3A3" }} /></PieChart></ResponsiveContainer></Box>
          <Box title={t("ad.peak")}><ResponsiveContainer><BarChart data={d.hours}><CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} /><XAxis dataKey="hour" {...ax} /><YAxis {...ax} allowDecimals={false} width={28} /><Tooltip {...tip} /><Bar dataKey="orders" fill="#22C55E" radius={[8, 8, 0, 0]} barSize={18} /></BarChart></ResponsiveContainer></Box>
          <Box title={t("ad.grillDay")}><ResponsiveContainer><LineChart data={d.grill}><CartesianGrid stroke="rgba(255,255,255,.06)" vertical={false} /><XAxis dataKey="day" {...ax} /><YAxis {...ax} allowDecimals={false} width={28} /><Tooltip {...tip} /><Line type="monotone" dataKey="requests" stroke="#EF4444" strokeWidth={2.5} dot={{ r: 3, fill: "#EF4444" }} /></LineChart></ResponsiveContainer></Box>
        </div>
      </>}
    </div>
  );
}

const EMPTY = { name: "", name_en: "", description: "", price: 0, ingredients: "", category_id: 0, spicy_level: 0, is_vegetarian: false, is_available: true, is_best_seller: false, is_recommended: false, protein: "none", kind: "side", image_url: "", cost_price: null };

function MenuAdmin() {
  const { t, lang } = useApp();
  const [rows, setRows] = useState<any[]>([]), [cats, setCats] = useState<any[]>([]), [edit, setEdit] = useState<any>(null), [msg, setMsg] = useState(""), [newCat, setNewCat] = useState(""), [q, setQ] = useState(""), [noCost, setNoCost] = useState(false);
  const load = useCallback(async () => {
    setRows((await fetch("/api/admin/products").then((r) => r.json())).products ?? []);
    setCats((await fetch("/api/admin/categories").then((r) => r.json())).categories ?? []);
  }, []);
  useEffect(() => { load(); }, [load]);
  const [saving, setSaving] = useState<string | null>(null);
  // Switch stays disabled until the server confirms, so the UI never shows an unsaved state as saved.
  const toggle = async (p: any, f: string) => {
    setSaving(`${p.id}:${f}`);
    const r = await fetch(`/api/admin/products/${p.id}`, J("PUT", { [f]: !p[f] }));
    if (!r.ok) setMsg(t((await r.json().catch(() => ({}))).error ?? "error"));
    await load(); setSaving(null);
  };
  const save = async () => {
    // cost_price is sent only when changed, so editing other fields never turns a sample (demo) cost into a real one.
    const { _cost0, cost_is_demo, cost_price, ...rest } = edit, c = cost_price === "" || cost_price == null ? null : +cost_price;
    if (c != null && (!Number.isInteger(c) || c < 0)) return setMsg(t("ad.costInvalid"));
    const body: any = { ...rest, price: +edit.price, category_id: +edit.category_id };
    if (edit.id ? c !== (_cost0 ?? null) : c != null) body.cost_price = c;
    const r = await fetch(edit.id ? `/api/admin/products/${edit.id}` : "/api/admin/products", J(edit.id ? "PUT" : "POST", body));
    if (!r.ok) return setMsg((await r.json()).error ?? "error");
    setEdit(null); setMsg(""); load();
  };
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    const r = await fetch("/api/admin/upload", { method: "POST", body: fd }); const j = await r.json();
    r.ok ? setEdit((e: any) => ({ ...e, image_url: j.url })) : setMsg(j.error);
  };
  const del = async (p: any) => { if (confirm(`${t("ad.confirmDelete")} ${p.name}?`)) { await fetch(`/api/admin/products/${p.id}`, J("DELETE")); load(); } };
  const addCat = async () => { const r = await fetch("/api/admin/categories", J("POST", { name: newCat, group_key: "side" })); if (r.ok) { setNewCat(""); load(); } else setMsg("category error"); };
  const list = useMemo(() => rows.filter((p) => (!q || `${p.name} ${p.name_en}`.toLowerCase().includes(q.toLowerCase())) && (!noCost || p.cost_price == null)), [rows, q, noCost]);
  const F = (k: string, label: string, type = "text", tid?: string) => <label className="text-xs font-medium text-muted">{label}<input className="input mt-1.5" type={type} data-testid={tid} value={edit[k] ?? ""} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></label>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1"><Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" /><input className="input pl-10" placeholder={t("ad.search")} aria-label={t("ad.search")} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <button className="btn-primary" data-testid="new-product" disabled={!cats.length} onClick={() => setEdit({ ...EMPTY, category_id: cats[0]?.id })}><Plus size={17} />{t("ad.newProduct")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2"><input className="input !w-56" placeholder={t("ad.newCat")} aria-label={t("ad.newCat")} value={newCat} onChange={(e) => setNewCat(e.target.value)} /><button className="btn-ghost" disabled={!newCat.trim()} onClick={addCat}>{t("ad.addCat")}</button><label className="ml-auto flex items-center gap-2 text-sm text-muted"><input type="checkbox" className="h-4 w-4 accent-primary" checked={noCost} onChange={(e) => setNoCost(e.target.checked)} data-testid="filter-no-cost" />{t("ad.noCostOnly")} ({rows.filter((p) => p.cost_price == null).length})</label>{msg && <span className="text-sm text-red-300">{msg}</span>}</div>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[740px] text-sm [&_.tabular-nums]:whitespace-nowrap" data-testid="product-table">
          <thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-3 pl-4">{t("ad.product")}</th><th>{t("ad.category")}</th><th>{t("ad.price")}</th><th>{t("ad.cost")}</th><th className="text-center">{t("ad.availableCol")}</th><th className="text-center">{t("ad.bestCol")}</th><th /></tr></thead>
          <tbody>{list.map((p) => (
            <tr key={p.id} className="border-t border-line transition hover:bg-white/[.02]">
              <td className="p-2.5 pl-4"><div className="flex items-center gap-3"><span className="relative h-10 w-12 shrink-0 overflow-hidden rounded-lg"><Img src={p.image_url} alt="" fill sizes="48px" className="object-cover" /></span><span className="font-medium">{lang === "en" ? p.name_en || p.name : p.name}</span></div></td>
              <td className="text-muted">{p.category_name}</td><td className="tabular-nums">{fmt(p.price)}</td>
              <td className="tabular-nums" data-testid="product-cost">{p.cost_price == null ? <span className="text-muted" title={t("ba.noCost")}>—</span> : <span className="inline-flex items-center gap-1">{fmt(p.cost_price)}{!!p.cost_is_demo && <span className="chip bg-warn/15 !px-1.5 text-[10px] text-amber-300">{t("ba.sample")}</span>}</span>}</td>
              <td className="text-center"><Switch on={p.is_available} busy={saving === `${p.id}:is_available`} onChange={() => toggle(p, "is_available")} label={`${t("ad.availableCol")}: ${p.name}`} tid="toggle-available" /></td>
              <td className="text-center"><Switch on={p.is_best_seller} busy={saving === `${p.id}:is_best_seller`} onChange={() => toggle(p, "is_best_seller")} label={`${t("ad.bestCol")}: ${p.name}`} tid="toggle-best" /></td>
              <td className="pr-3 text-right"><div className="flex justify-end gap-1"><button className="icon-btn !h-9 !w-9" aria-label={`${t("ad.edit")} ${p.name}`} data-testid="edit-product" onClick={() => setEdit({ ...p, _cost0: p.cost_price ?? null })}><Pencil size={15} /></button><button className="icon-btn !h-9 !w-9 text-red-300" aria-label={`${t("ad.delete")} ${p.name}`} data-testid="del-product" onClick={() => del(p)}><Trash2 size={15} /></button></div></td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Sheet open={!!edit} onClose={() => { setEdit(null); setMsg(""); }} label={t("ad.editProduct")} wide>
        {edit && (
          <div className="grid gap-4 p-6 sm:grid-cols-2" data-testid="product-form">
            <div className="flex items-center justify-between sm:col-span-2"><h3 className="text-xl font-bold">{edit.id ? t("ad.editProduct") : t("ad.newProduct")}</h3><button className="icon-btn" aria-label={t("close")} onClick={() => { setEdit(null); setMsg(""); }}><X size={18} /></button></div>
            {F("name", t("ad.nameVi"), "text", "f-name")}{F("name_en", t("ad.nameEn"), "text", "f-name-en")}{F("price", t("ad.priceVnd"), "number", "f-price")}{F("ingredients", t("ingredients"))}
            <label className="text-xs font-medium text-muted"><span className="flex items-center gap-1.5">{t("ad.costVnd")}{!!edit.cost_is_demo && (edit.cost_price ?? null) === (edit._cost0 ?? null) && <span className="chip bg-warn/15 !px-1.5 text-[10px] text-amber-300" data-testid="f-cost-demo">{t("ba.sample")}</span>}</span><input className="input mt-1.5" type="number" min={0} step={1000} inputMode="numeric" placeholder={t("ad.costPh")} data-testid="f-cost" value={edit.cost_price ?? ""} onChange={(e) => setEdit({ ...edit, cost_price: e.target.value === "" ? null : e.target.value })} /></label>
            <label className="text-xs font-medium text-muted sm:col-span-2">{t("ad.desc")}<textarea className="input mt-1.5" rows={2} value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></label>
            <label className="text-xs font-medium text-muted">{t("ad.category")}<select className="input mt-1.5" value={edit.category_id} onChange={(e) => setEdit({ ...edit, category_id: +e.target.value })}>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="text-xs font-medium text-muted">{t("ad.kind")}<select className="input mt-1.5" value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}>{["meat", "seafood", "veg", "hotpot", "side", "drink", "dessert", "combo"].map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="text-xs font-medium text-muted">{t("ad.protein")}<select className="input mt-1.5" value={edit.protein} onChange={(e) => setEdit({ ...edit, protein: e.target.value })}>{["none", "beef", "pork", "chicken", "seafood"].map((k) => <option key={k}>{k}</option>)}</select></label>
            <label className="text-xs font-medium text-muted">{t("ad.spicy")}<input className="input mt-1.5" type="number" min={0} max={3} value={edit.spicy_level} onChange={(e) => setEdit({ ...edit, spicy_level: +e.target.value })} /></label>
            <div className="flex flex-wrap gap-x-5 gap-y-3 text-sm sm:col-span-2">{([["is_vegetarian", "veg"], ["is_available", "ad.availableCol"], ["is_best_seller", "best"], ["is_recommended", "rec"]] as const).map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-primary" checked={!!edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.checked })} />{t(l)}</label>)}</div>
            <label className="text-xs font-medium text-muted sm:col-span-2">{t("ad.image")}<input data-testid="upload" type="file" accept="image/*" className="input mt-1.5 file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1 file:text-white" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} /></label>
            {edit.image_url && <span className="relative h-24 w-32 overflow-hidden rounded-xl"><Img src={edit.image_url} alt="" fill sizes="128px" className="object-cover" /></span>}
            {msg && <p className="text-sm text-red-300 sm:col-span-2" role="alert">{msg}</p>}
            <div className="sticky bottom-0 -mx-6 -mb-6 flex gap-2 border-t border-line bg-surface p-4 sm:col-span-2"><button className="btn-ghost flex-1" onClick={() => { setEdit(null); setMsg(""); }}>{t("cancel")}</button><button className="btn-primary flex-1" data-testid="save-product" onClick={save}>{t("ad.save")}</button></div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function Switch({ on, onChange, label, tid, busy = false }: { on: boolean; onChange: () => void; label: string; tid?: string; busy?: boolean }) {
  return <input type="checkbox" role="switch" className="switch disabled:cursor-wait disabled:opacity-50" checked={!!on} disabled={busy} aria-busy={busy} onChange={onChange} aria-label={label} title={label} data-testid={tid} />;
}

function TablesAdmin() {
  const { t, toast } = useApp();
  const [rows, setRows] = useState<any[]>([]), [num, setNum] = useState(""), [cap, setCap] = useState(4), [qr, setQr] = useState<any>(null), [msg, setMsg] = useState("");
  const load = useCallback(async () => setRows((await fetch("/api/admin/tables").then((r) => r.json())).tables ?? []), []);
  useEffect(() => { load(); }, [load]);
  const add = async () => { const r = await fetch("/api/admin/tables", J("POST", { table_number: num, capacity: cap })); r.ok ? (setNum(""), setMsg(""), load()) : setMsg((await r.json()).error); };
  const rename = async (x: any) => { const n = prompt(t("ad.tableNumber"), x.table_number); if (n) { const r = await fetch(`/api/admin/tables/${x.id}`, J("PUT", { table_number: n, capacity: x.capacity, status: x.status })); r.ok ? load() : setMsg((await r.json()).error); } };
  const del = async (x: any) => { if (confirm(`${t("ad.confirmDelete")} ${x.table_number}?`)) { await fetch(`/api/admin/tables/${x.id}`, J("DELETE")); load(); } };
  const showQr = async (x: any) => setQr(await fetch(`/api/admin/tables/${x.id}/qr`).then((r) => r.json()));
  const rotate = async (x: any) => { if (!confirm(`${t("ad.rotatePin")} ${x.table_number}?`)) return; const r = await fetch(`/api/admin/tables/${x.id}/pin`, J("POST")); if (r.ok) { toast(t("ad.pinRotated")); load(); } };
  const busy = rows.filter((x) => x.occupied).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <input className="input !w-32" placeholder="T11" aria-label={t("ad.tableNumber")} value={num} onChange={(e) => setNum(e.target.value)} data-testid="table-number" />
        <input className="input !w-24" type="number" min={1} aria-label={t("ad.seats")} value={cap} onChange={(e) => setCap(+e.target.value)} />
        <button className="btn-primary" disabled={!num.trim()} onClick={add}><Plus size={17} />{t("ad.addTable")}</button>
        <Link href="/admin/qr" className="btn-ghost ml-auto" data-testid="print-all-qr"><Printer size={17} />{t("ad.printAll")}</Link>
        {msg && <span className="w-full text-sm text-red-300">{msg}</span>}
      </div>
      <div className="flex gap-4 text-sm text-muted"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-primary" />{t("ad.occupied")} {busy}</span><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full bg-success" />{t("ad.free")} {rows.length - busy}</span></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {rows.map((x) => (
          <div key={x.id} className={`card space-y-3 border-2 p-4 ${x.occupied ? "border-primary/70 bg-primary/[.06]" : "border-success/30"}`}>
            <div className="flex items-start justify-between"><b className="font-display text-2xl">{x.table_number}</b><span className={`chip ${x.occupied ? "bg-primary-strong text-white" : "bg-success/15 text-green-300"}`}>{x.occupied ? t("ad.occupied") : t("ad.free")}</span></div>
            <div className="text-xs text-muted">{x.capacity} {t("ad.seats")} · {x.open_orders} {t("ad.openOrders")} · {x.open_requests} {t("ad.openReq")}</div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl bg-black/25 px-3 py-1.5 text-xs"><span className="whitespace-nowrap text-muted">{t("ad.pinLabel")}</span><b className="font-mono tracking-widest text-neutral-100" data-testid="table-pin">{x.pin}</b>
              <button className="ml-auto whitespace-nowrap text-secondary hover:underline" onClick={() => rotate(x)} data-testid="rotate-pin">{t("ad.rotatePin")}</button></div>
            <div className="flex gap-1">
              <button className="btn-ghost btn-sm flex-1" data-testid="qr-btn" onClick={() => showQr(x)}><QrCode size={14} />QR</button>
              <button className="icon-btn !h-9 !w-9" aria-label={`${t("ad.edit")} ${x.table_number}`} onClick={() => rename(x)}><Pencil size={14} /></button>
              <button className="icon-btn !h-9 !w-9 text-red-300" aria-label={`${t("ad.delete")} ${x.table_number}`} onClick={() => del(x)}><Trash2 size={14} /></button>
            </div>
          </div>
        ))}
      </div>
      <Sheet open={!!qr} onClose={() => setQr(null)} label={`QR ${qr?.table ?? ""}`}>
        {qr && (
          <div className="space-y-4 p-6 text-center">
            <h3 className="font-display text-3xl font-bold">{t("table")} {qr.table}</h3>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.dataUrl} alt={`QR ${qr.table}`} data-testid="qr-img" className="mx-auto w-64 rounded-2xl bg-white p-3" />
            <p className="text-sm">{t("ad.pinLabel")}: <b className="font-mono tracking-widest">{qr.pin}</b></p>
            <p className="break-all text-xs text-muted">{qr.url}</p>
            <OriginNotice origin={qr.origin} source={qr.originSource} warning={qr.originWarning} compact />
            <div className="grid grid-cols-2 gap-2"><button className="btn-ghost" onClick={() => setQr(null)}>{t("close")}</button><a className="btn-primary" href={qr.dataUrl} download={`qr-${qr.table}.png`}><Download size={16} />{t("ad.download")}</a></div>
          </div>
        )}
      </Sheet>
    </div>
  );
}

function PromoAdmin() {
  const { t } = useApp();
  const [rows, setRows] = useState<any[]>([]), [f, setF] = useState<any>({ name: "", code: "", discount_type: "percent", discount_value: 10, min_order: 0, start_date: new Date().toISOString().slice(0, 10), end_date: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10), is_active: true }), [msg, setMsg] = useState("");
  const load = useCallback(async () => setRows((await fetch("/api/admin/promotions").then((r) => r.json())).promotions ?? []), []);
  useEffect(() => { load(); }, [load]);
  const add = async () => { const r = await fetch("/api/admin/promotions", J("POST", { ...f, discount_value: +f.discount_value, min_order: +f.min_order, code: f.code || null })); r.ok ? (setMsg(""), load()) : setMsg((await r.json()).error); };
  return (
    <div className="space-y-4">
      <div className="card grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-4">
        <L l={t("ad.promoName")} span="sm:col-span-2"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="promo-name" /></L>
        <L l={t("ad.code")} span="sm:col-span-2"><input className="input uppercase" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} /></L>
        <L l={t("ad.discount")}><select className="input" value={f.discount_type} onChange={(e) => setF({ ...f, discount_type: e.target.value })}><option value="percent">{t("ad.pct")}</option><option value="fixed">{t("ad.fixed")}</option></select></L>
        <L l={t("ad.discount")}><input className="input" type="number" value={f.discount_value} onChange={(e) => setF({ ...f, discount_value: e.target.value })} /></L>
        <L l={t("ad.minOrder")}><input className="input" type="number" value={f.min_order} onChange={(e) => setF({ ...f, min_order: e.target.value })} /></L>
        <L l={t("ad.valid")} span="sm:col-span-2"><div className="grid grid-cols-2 gap-2"><input className="input" type="date" aria-label="start" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /><input className="input" type="date" aria-label="end" value={f.end_date} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></div></L>
        <div className="flex items-end sm:col-span-2"><button className="btn-primary" onClick={add} disabled={!f.name.trim()} data-testid="add-promo"><Plus size={17} />{t("ad.create")}</button>{msg && <span className="ml-3 text-sm text-red-300">{msg}</span>}</div>
      </div>
      <div className="card overflow-x-auto"><table className="w-full min-w-[720px] text-sm"><thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-3 pl-4">{t("ad.promoName")}</th><th>Code</th><th>{t("ad.discount")}</th><th>{t("ad.minOrder")}</th><th>{t("ad.valid")}</th><th>{t("ad.used")}</th><th>{t("ad.active")}</th><th /></tr></thead>
        <tbody>{rows.map((p) => <tr key={p.id} className="border-t border-line"><td className="p-3 pl-4 font-medium">{p.name}</td><td>{p.code ? <span className="chip bg-secondary/15 font-mono text-secondary">{p.code}</span> : <span className="text-muted">auto</span>}</td><td className="tabular-nums">{p.discount_type === "percent" ? `${p.discount_value}%` : fmt(p.discount_value)}</td><td className="tabular-nums">{fmt(p.min_order)}</td><td className="text-xs text-muted">{String(p.start_date).slice(0, 10)} → {String(p.end_date).slice(0, 10)}</td><td className="tabular-nums">{p.used_count}</td>
          <td><Switch on={p.is_active} label={`${t("ad.active")}: ${p.name}`} onChange={async () => { await fetch(`/api/admin/promotions/${p.id}`, J("PUT", { is_active: !p.is_active })); load(); }} /></td>
          <td className="pr-3 text-right"><button className="icon-btn !h-9 !w-9 text-red-300" aria-label={`${t("ad.delete")} ${p.name}`} onClick={async () => { if (confirm(`${t("ad.confirmDelete")} ${p.name}?`)) { await fetch(`/api/admin/promotions/${p.id}`, J("DELETE")); load(); } }}><Trash2 size={15} /></button></td></tr>)}</tbody></table></div>
    </div>
  );
}

function L({ l, children, span = "" }: { l: string; children: React.ReactNode; span?: string }) {
  return <label className={`text-xs font-medium text-muted ${span}`}>{l}<div className="mt-1.5">{children}</div></label>;
}

function Accounts({ me }: { me: any }) {
  const { t, toast } = useApp();
  const [rows, setRows] = useState<any[]>([]), [pw, setPw] = useState({ current: "", next: "" }), [nu, setNu] = useState({ name: "", email: "", password: "" }), [msg, setMsg] = useState("");
  const load = useCallback(async () => setRows((await fetch("/api/admin/users").then((r) => r.json())).users ?? []), []);
  useEffect(() => { load(); }, [load]);
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch("/api/auth/password", J("POST", { currentPassword: pw.current, newPassword: pw.next }));
    if (r.ok) { setPw({ current: "", next: "" }); toast(t("ad.pwChanged")); } else toast(t((await r.json()).error), "err");
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await fetch("/api/admin/users", J("POST", nu));
    if (r.ok) { setNu({ name: "", email: "", password: "" }); setMsg(""); load(); } else setMsg(t((await r.json()).error));
  };
  const resetPw = async (u: any) => {
    const pw = prompt(`${t("ad.resetPwPrompt")} ${u.email}`);
    if (!pw) return;
    const r = await fetch(`/api/admin/users/${u.id}`, J("PATCH", { password: pw }));
    r.ok ? toast(t("ad.pwReset")) : toast(t((await r.json()).error), "err");
  };
  const lock = async (u: any) => { const r = await fetch(`/api/admin/users/${u.id}`, J("PATCH", { is_active: !u.is_active })); if (!r.ok) toast(t((await r.json()).error), "err"); load(); };
  return (
    <div className="grid gap-5 xl:grid-cols-[380px_1fr] [&>*]:min-w-0">
      <form onSubmit={changePw} className="card h-fit space-y-3 p-5" data-testid="pw-form">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound size={18} className="text-secondary" />{t("ad.myPassword")}</h2>
        <p className="text-xs text-muted">{me.email}</p>
        <input className="input" type="password" autoComplete="current-password" placeholder={t("ad.curPw")} aria-label={t("ad.curPw")} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
        <input className="input" type="password" autoComplete="new-password" minLength={8} placeholder={t("ad.newPw")} aria-label={t("ad.newPw")} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
        <button className="btn-primary w-full">{t("ad.save")}</button>
      </form>
      <div className="space-y-4">
        <form onSubmit={create} className="card grid gap-3 p-5 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-end">
          <h2 className="font-semibold sm:col-span-4">{t("ad.newStaff")}</h2>
          <input className="input" placeholder={t("name")} aria-label={t("name")} value={nu.name} onChange={(e) => setNu({ ...nu, name: e.target.value })} required />
          <input className="input" type="email" placeholder="Email" aria-label="Email" value={nu.email} onChange={(e) => setNu({ ...nu, email: e.target.value })} required />
          <input className="input" type="password" minLength={8} placeholder={t("ad.newPw")} aria-label={t("password")} value={nu.password} onChange={(e) => setNu({ ...nu, password: e.target.value })} required />
          <button className="btn-primary"><Plus size={17} />{t("ad.create")}</button>
          {msg && <p className="text-sm text-red-300 sm:col-span-4">{msg}</p>}
        </form>
        <div className="card overflow-x-auto"><table className="w-full min-w-[560px] text-sm"><thead className="text-left text-xs uppercase tracking-wider text-muted"><tr><th className="p-3 pl-4">{t("name")}</th><th>{t("ad.email")}</th><th>{t("ad.role")}</th><th>{t("ad.status")}</th><th /></tr></thead>
          <tbody>{rows.map((u) => (
            <tr key={u.id} className="border-t border-line"><td className="p-3 pl-4 font-medium">{u.name}</td><td className="text-muted">{u.email}</td><td><span className={`chip ${u.role === "admin" ? "bg-primary/20 text-orange-300" : "bg-white/10 text-neutral-200"}`}>{u.role}</span></td>
              <td>{u.is_active ? <span className="text-green-400">{t("ad.activeAcc")}</span> : <span className="text-red-300">{t("ad.locked")}</span>}</td>
              <td className="pr-3 text-right">{u.id !== me.id && u.role === "staff" && <div className="flex justify-end gap-1.5"><button className="btn-ghost btn-sm" onClick={() => resetPw(u)} data-testid="reset-pw"><KeyRound size={14} />{t("ad.resetPw")}</button><button className="btn-ghost btn-sm" onClick={() => lock(u)}>{u.is_active ? <><Lock size={14} />{t("ad.lock")}</> : <><Unlock size={14} />{t("ad.unlock")}</>}</button></div>}</td></tr>
          ))}</tbody></table></div>
      </div>
    </div>
  );
}
