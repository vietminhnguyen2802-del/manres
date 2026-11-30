"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bell, Settings, LogOut, Flame, Wind, Utensils, Droplets, BellRing, Receipt, ClipboardList, Clock, Timer, CheckCheck, Gauge, Users, X, LayoutDashboard, KeyRound, BookOpen, Send } from "lucide-react";
import { useApp } from "@/components/Providers";
import { LangToggle, Logo } from "@/components/Header";
import { Sheet } from "@/components/ui";
import { useSSE } from "@/lib/useSSE";
import { fmt } from "@/lib/i18n";

const ICONS: Record<string, any> = { grill_replacement: Flame, charcoal: Wind, utensils: Utensils, water: Droplets, staff: BellRing, bill: Receipt };
// Border classes follow the spec: red = new, orange = in progress, green = completed.
const SR_COLOR: Record<string, string> = { new: "border-danger bg-danger/[.08]", assigned: "border-orange-500 bg-orange-500/[.08]", in_progress: "border-orange-500 bg-orange-500/[.08]", completed: "border-success bg-success/[.06]", cancelled: "border-white/10 opacity-60" };
const SR_DOT: Record<string, string> = { new: "bg-danger", assigned: "bg-orange-500", in_progress: "bg-orange-500", completed: "bg-success", cancelled: "bg-neutral-500" };
const COLS = ["pending", "confirmed", "preparing", "serving"] as const;
const NEXT: Record<string, string> = { pending: "confirmed", confirmed: "preparing", preparing: "serving", serving: "completed" };
const COL_TONE: Record<string, string> = { pending: "text-red-300", confirmed: "text-secondary", preparing: "text-orange-300", serving: "text-sky-300" };
const ACTIVE = ["new", "assigned", "in_progress"];
const post = (u: string, method: string, body: unknown) => fetch(u, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Staff() {
  const router = useRouter();
  const { t, toast } = useApp();
  const [me, setMe] = useState<any>(null), [stats, setStats] = useState<any>({}), [reqs, setReqs] = useState<any[]>([]), [orders, setOrders] = useState<any[]>([]);
  const [alert, setAlert] = useState<string | null>(null), [showSet, setShowSet] = useState(false), [now, setNow] = useState(Date.now());
  const [cfg, setCfg] = useState({ sound: true, volume: 0.5, visual: true });
  const [pwOpen, setPwOpen] = useState(false), [pw, setPw] = useState({ current: "", next: "" });
  const [sopOpen, setSopOpen] = useState(false), [sopData, setSopData] = useState<any>(null), [sopQ, setSopQ] = useState(""), [sopAns, setSopAns] = useState(""), [quizPick, setQuizPick] = useState<Record<string, number>>({});
  const [availOpen, setAvailOpen] = useState(false), [availItems, setAvailItems] = useState<any[]>([]);
  const openAvail = async () => {
    setAvailOpen(true);
    const r = await fetch("/api/staff/availability");
    if (r.ok) setAvailItems((await r.json()).products ?? []);
  };
  const toggleAvail = async (p: any) => {
    const r = await post("/api/staff/availability", "PATCH", { productId: p.id, is_available: !p.is_available });
    if (r.ok) {
      setAvailItems((list) => list.map((x) => (x.id === p.id ? { ...x, is_available: !p.is_available } : x)));
      toast(`${p.name}: ${!p.is_available ? "Đã bật lại (Còn món)" : "Đã báo Hết món"}`);
    }
  };
  const openSop = async () => {
    setSopOpen(true);
    if (!sopData) {
      const r = await fetch("/api/staff/copilot");
      if (r.ok) setSopData(await r.json());
    }
  };
  const askSop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sopQ.trim()) return;
    const r = await post("/api/staff/copilot", "POST", { message: sopQ });
    const j = await r.json();
    setSopAns(j.text ?? "");
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = await post("/api/auth/password", "POST", { currentPassword: pw.current, newPassword: pw.next });
    if (r.ok) { setPw({ current: "", next: "" }); setPwOpen(false); toast(t("ad.pwChanged")); } else toast(t((await r.json()).error), "err");
  };
  const cfgRef = useRef(cfg); cfgRef.current = cfg;
  const tRef = useRef(t); tRef.current = t;

  useEffect(() => { try { const s = localStorage.getItem("staffCfg"); if (s) setCfg(JSON.parse(s)); } catch {} }, []);
  useEffect(() => { const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  const saveCfg = (c: typeof cfg) => { setCfg(c); try { localStorage.setItem("staffCfg", JSON.stringify(c)); } catch {} };
  const beep = useCallback((vol = cfgRef.current.volume) => {
    try {
      const a = new AudioContext();
      [0, 0.18].forEach((d, i) => { const o = a.createOscillator(), g = a.createGain(); o.frequency.value = i ? 1175 : 880; g.gain.value = vol; o.connect(g); g.connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + 0.15); });
      setTimeout(() => a.close(), 700);
    } catch {}
  }, []);

  const load = useCallback(async () => {
    const [s, r, o] = await Promise.all([fetch("/api/staff/stats"), fetch("/api/service-requests?all=1"), fetch("/api/orders?all=1")]);
    if (s.status === 401 || s.status === 403) return router.push("/login");
    setStats(await s.json()); setReqs((await r.json()).requests ?? []); setOrders((await o.json()).orders ?? []);
  }, [router]);
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json()).then((j) => (j.user ? setMe(j.user) : router.push("/login"))); load(); }, [load, router]);

  const notify = (msg: string) => { if (cfgRef.current.sound) beep(); if (cfgRef.current.visual) { setAlert(msg); setTimeout(() => setAlert(null), 6000); } load(); };
  useSSE({
    "service.created": (d) => notify(`${tRef.current("table")} ${d.table_number}: ${tRef.current("req." + d.request_type)}`),
    "order.created": (d) => notify(`${tRef.current("st.newOrder")} ${d.tableNumber ?? tRef.current("st.takeaway")}`),
    "service.updated": load, "order.updated": load,
  }, load, !!me);

  const act = async (id: string, action: string, eta?: number) => { await post(`/api/service-requests/${id}`, "PATCH", { action, ...(eta !== undefined ? { eta_minutes: eta } : {}) }); load(); };
  const setStatus = async (id: string, status: string) => { await post(`/api/orders/${id}`, "PATCH", { status }); load(); };
  const logout = async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/login"); };
  const rank: Record<string, number> = { new: 0, assigned: 1, in_progress: 2 };
  const activeReqs = reqs.filter((r) => ACTIVE.includes(r.status)).sort((a, b) => rank[a.status] - rank[b.status] || +new Date(a.created_at) - +new Date(b.created_at));
  const doneReqs = reqs.filter((r) => !ACTIVE.includes(r.status)).slice(0, 4);
  const activeOrders = orders.filter((o) => !["completed", "cancelled"].includes(o.status));

  const kpis: [any, string, any, string?][] = [
    [ClipboardList, t("st.activeOrders"), stats.active_orders], [Clock, t("st.pendingOrders"), stats.pending_orders, stats.pending_orders ? "text-red-300" : ""],
    [Bell, t("st.newReq"), stats.new_requests, stats.new_requests ? "text-red-300" : ""], [Flame, t("st.grillReq"), stats.grill_requests],
    [CheckCheck, t("st.completedToday"), stats.completed_today], [Gauge, t("st.avgResp"), `${stats.avg_response_seconds ?? 0}s`],
  ];
  return (
    <div className="space-y-5">
      {alert && <div className="fixed inset-x-0 top-0 z-[80] flex animate-rise items-center justify-center gap-2 bg-danger px-4 py-3.5 text-center font-bold shadow-2xl" role="alert" data-testid="alert-banner"><Bell className="animate-bounce" size={20} />{alert}</div>}
      <header className="flex flex-wrap items-center gap-3 rounded-3xl border border-line bg-surface px-4 py-3">
        <Logo compact />
        <div className="mr-auto"><h1 className="text-lg font-bold leading-tight">{t("st.title")}</h1><span className="flex items-center gap-1.5 text-xs text-muted"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" /><span className="relative h-2 w-2 rounded-full bg-success" /></span>{t("st.live")} · {me?.name}</span></div>
        <LangToggle />
        <button className="btn-ghost btn-sm !min-h-[44px]" aria-expanded={showSet} onClick={() => setShowSet(!showSet)}><Settings size={16} />{t("st.notif")}</button>
        <button className="btn-ghost btn-sm !min-h-[44px]" onClick={openAvail} data-testid="staff-avail-btn"><Utensils size={16} />Báo hết món</button>
        <button className="btn-primary btn-sm !min-h-[44px]" onClick={openSop} data-testid="staff-sop-btn"><BookOpen size={16} />SOP &amp; Menu Quiz</button>
        {(me?.role === "admin" || me?.role === "tenant_admin" || me?.role === "super_admin") && <Link href="/admin" className="btn-ghost btn-sm !min-h-[44px]"><LayoutDashboard size={16} />{t("ad.title")}</Link>}
        <button className="icon-btn" aria-label={t("st.myPw")} title={t("st.myPw")} onClick={() => setPwOpen(true)} data-testid="staff-pw"><KeyRound size={17} /></button>
        <button className="icon-btn" aria-label={t("logout")} title={t("logout")} onClick={logout}><LogOut size={17} /></button>
      </header>
      <Sheet open={pwOpen} onClose={() => setPwOpen(false)} label={t("st.myPw")}>
        <form className="space-y-3 p-6" onSubmit={changePw}>
          <h2 className="flex items-center gap-2 text-lg font-bold"><KeyRound size={18} className="text-secondary" />{t("st.myPw")}</h2>
          <input className="input" type="password" autoComplete="current-password" placeholder={t("ad.curPw")} aria-label={t("ad.curPw")} value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required />
          <input className="input" type="password" autoComplete="new-password" minLength={8} placeholder={t("ad.newPw")} aria-label={t("ad.newPw")} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} required />
          <div className="grid grid-cols-2 gap-2"><button type="button" className="btn-ghost" onClick={() => setPwOpen(false)}>{t("cancel")}</button><button className="btn-primary">{t("ad.save")}</button></div>
        </form>
      </Sheet>
      <Sheet open={availOpen} onClose={() => setAvailOpen(false)} label="Báo hết món nhanh" wide>
        <div className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <div><h2 className="text-xl font-bold">Báo hết món / Mở lại món</h2><p className="text-xs text-muted">Cập nhật ngay lên Menu QR và tự động ẩn khỏi gợi ý của Mia</p></div>
            <button className="icon-btn" onClick={() => setAvailOpen(false)}><X size={18} /></button>
          </div>
          <div className="divide-y divide-line rounded-2xl border border-line bg-black/20">
            {availItems.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div><div className="font-medium">{p.name}</div><div className="text-xs text-muted">{p.category_name} · {fmt(p.price)}</div></div>
                <label className="flex items-center gap-2 text-xs">
                  <span className={p.is_available ? "text-green-300" : "text-red-300"}>{p.is_available ? "Còn món" : "Hết món"}</span>
                  <input type="checkbox" role="switch" className="switch" checked={!!p.is_available} onChange={() => toggleAvail(p)} />
                </label>
              </div>
            ))}
          </div>
        </div>
      </Sheet>
      <Sheet open={sopOpen} onClose={() => setSopOpen(false)} label="SOP & Menu Quiz" wide>
        <div className="space-y-5 p-6">
          <div className="flex items-center justify-between">
            <div><h2 className="text-xl font-bold">Trợ lý SOP &amp; Kiểm tra Menu Tuần</h2><p className="text-xs text-muted">Tra cứu thành phần, dị ứng, khuyến mãi đồng bộ (chỉ dành cho nhân viên)</p></div>
            <button className="icon-btn" onClick={() => setSopOpen(false)}><X size={18} /></button>
          </div>
          <form onSubmit={askSop} className="flex gap-2">
            <input className="input" placeholder="Hỏi nhanh: thành phần lẩu bò, khuyến mãi đang chạy, kịch bản khiếu nại…" value={sopQ} onChange={(e) => setSopQ(e.target.value)} />
            <button className="btn-primary"><Send size={16} /></button>
          </form>
          {sopAns && <div className="whitespace-pre-wrap rounded-2xl bg-black/30 p-4 text-xs leading-relaxed text-neutral-200 ring-1 ring-inset ring-white/10">{sopAns}</div>}
          {sopData && (
            <>
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-secondary">Quy trình chuẩn (SOP) &amp; Khuyến mãi Online–Offline</h3>
                {sopData.sops.map((s: any) => (
                  <div key={s.id} className="rounded-2xl bg-white/[.04] p-3 text-xs"><b>{s.title}</b><p className="mt-1 text-neutral-300">{s.content}</p></div>
                ))}
              </div>
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-secondary">Bài kiểm tra nhanh hàng tuần (AI Quiz)</h3>
                {sopData.quiz.map((q: any) => (
                  <div key={q.id} className="rounded-2xl bg-black/25 p-3.5 text-xs space-y-2">
                    <div className="font-semibold">{q.question}</div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {q.options.map((op: string, idx: number) => {
                        const chosen = quizPick[q.id];
                        const isRight = chosen != null && idx === q.correctIndex;
                        const isWrong = chosen === idx && idx !== q.correctIndex;
                        return (
                          <button key={idx} type="button" onClick={() => setQuizPick({ ...quizPick, [q.id]: idx })}
                            className={`rounded-xl border px-3 py-2 text-left transition ${isRight ? "border-success bg-success/20 text-green-200" : isWrong ? "border-danger bg-danger/20 text-red-200" : "border-white/10 bg-white/[.03] hover:bg-white/10"}`}>
                            {op}
                          </button>
                        );
                      })}
                    </div>
                    {quizPick[q.id] != null && <div className="text-[11px] text-secondary">💡 {q.explain}</div>}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </Sheet>
      {showSet && (
        <div className="card flex flex-wrap items-center gap-5 p-4 text-sm">
          <Toggle on={cfg.sound} set={(v) => saveCfg({ ...cfg, sound: v })} label={t("st.sound")} />
          <Toggle on={cfg.visual} set={(v) => saveCfg({ ...cfg, visual: v })} label={t("st.visual")} />
          <label className="flex items-center gap-3">{t("st.volume")}<input type="range" className="accent-primary" min={0.05} max={1} step={0.05} value={cfg.volume} onChange={(e) => saveCfg({ ...cfg, volume: +e.target.value })} /></label>
          <button className="btn-ghost btn-sm" onClick={() => beep(cfg.volume)}><Bell size={14} />{t("st.test")}</button>
          <button className="icon-btn ml-auto" aria-label={t("close")} onClick={() => setShowSet(false)}><X size={16} /></button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6" data-testid="stats">
        {kpis.map(([I, k, v, tone]) => (
          <div key={k} className="card flex items-center gap-3 p-4"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/[.06] text-muted"><I size={18} /></span>
            <div className="min-w-0"><div className="line-clamp-2 text-xs leading-tight text-muted">{k}</div><div className={`text-2xl font-bold tabular-nums ${tone ?? ""}`}>{v ?? "–"}</div></div></div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-[400px_1fr]">
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold">{t("st.requests")}<span className="chip bg-danger/20 text-red-300">{activeReqs.length}</span></h2>
          {!activeReqs.length && <div className="card grid place-items-center gap-2 p-8 text-center text-sm text-muted"><CheckCheck size={26} className="text-success" />{t("st.noReq")}</div>}
          {activeReqs.map((r) => <ReqCard key={r.id} r={r} act={act} now={now} />)}
          {doneReqs.length > 0 && <h3 className="pt-2 text-xs font-semibold uppercase tracking-wider text-muted">{t("st.recent")}</h3>}
          {doneReqs.map((r) => <ReqCard key={r.id} r={r} act={act} now={now} />)}
        </section>

        <section className="min-w-0 space-y-3">
          <h2 className="flex items-center gap-2 text-lg font-bold">{t("st.orders")}<span className="chip bg-secondary/20 text-secondary">{activeOrders.length}</span></h2>
          <div className="no-scrollbar -mx-3 flex snap-x gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 lg:overflow-visible">
            {COLS.map((col) => {
              const list = activeOrders.filter((o) => o.status === col);
              return (
                <div key={col} className="w-[280px] shrink-0 snap-start rounded-3xl bg-white/[.03] p-2.5 ring-1 ring-inset ring-white/[.06] lg:w-auto" data-testid={`col-${col}`}>
                  <div className="mb-2.5 flex items-center justify-between px-1.5 pt-1"><span className={`text-sm font-semibold ${COL_TONE[col]}`}>{t("status." + col)}</span><span className="text-xs text-muted">{list.length}</span></div>
                  <div className="space-y-2.5">
                    {!list.length && <p className="rounded-2xl border border-dashed border-white/10 p-4 text-center text-xs text-neutral-400">{t("st.noOrders")}</p>}
                    {list.map((o) => {
                      const age = Math.floor((now - +new Date(o.created_at)) / 1000);
                      return (
                        <article key={o.id} className="rounded-2xl border border-line bg-surface p-3.5 shadow-card" data-testid="staff-order" data-table={o.table_number ?? ""}>
                          <div className="flex items-center gap-2"><b className="text-lg">{o.table_number ? `${t("table")} ${o.table_number}` : t("st.takeaway")}</b>
                            <span className={`ml-auto flex items-center gap-1 text-xs tabular-nums ${age > 900 ? "text-red-300" : "text-muted"}`}><Timer size={12} />{mmss(Math.min(age, 359999))}</span></div>
                          <div className="mt-0.5 flex items-center gap-2 text-[11px] text-muted"><span className="font-mono">{o.id}</span>·<Users size={11} />{o.number_of_guests} {t("st.guests")}</div>
                          <ul className="mt-2.5 space-y-1 text-sm">{o.items.map((i: any, k: number) => <li key={k}><b className="text-secondary">{i.quantity}×</b> {i.name}{i.note ? <span className="block pl-5 text-xs italic text-orange-200/80">{i.note}</span> : null}</li>)}</ul>
                          {o.notes && <p className="mt-2 rounded-xl bg-secondary/10 px-2.5 py-1.5 text-xs text-secondary">{t("st.note")}: {o.notes}</p>}
                          <div className="mt-3 flex items-center gap-2">
                            {NEXT[o.status] && <button className="btn-primary btn-sm flex-1 !min-h-[40px]" data-testid="advance-order" onClick={() => setStatus(o.id, NEXT[o.status])}>{t("st.adv." + o.status)}</button>}
                            <button className="icon-btn !h-10 !w-10 text-red-300" aria-label={t("cancel")} title={t("cancel")} onClick={() => setStatus(o.id, "cancelled")}><X size={16} /></button>
                          </div>
                          <div className="mt-2 text-right text-xs font-semibold tabular-nums text-neutral-300">{fmt(o.total)}</div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

function Toggle({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <label className="flex cursor-pointer items-center gap-2.5"><input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => set(e.target.checked)} />{label}</label>;
}

function ReqCard({ r, act, now }: { r: any; act: (id: string, a: string, eta?: number) => void; now: number }) {
  const { t } = useApp();
  const [eta, setEta] = useState("");
  const live = ACTIVE.includes(r.status);
  const I = ICONS[r.request_type] ?? BellRing;
  const end = r.completed_at ? +new Date(r.completed_at) : now;
  const wait = Math.max(0, Math.floor((end - +new Date(r.created_at)) / 1000));
  const tone = !live ? "text-muted" : wait >= 300 ? "bg-danger text-white animate-pulse" : wait >= 120 ? "bg-warn text-neutral-900" : "bg-white/10 text-neutral-200";
  return (
    <div className={`rounded-3xl border-2 p-4 transition ${SR_COLOR[r.status]}`} data-testid="staff-request" data-table={r.table_number} data-type={r.request_type} data-status={r.status}>
      <div className="flex items-start gap-3">
        <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-2xl ${r.request_type === "grill_replacement" ? "bg-primary/20 text-primary" : "bg-white/[.07] text-neutral-200"}`}><I size={22} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><b className="text-xl tracking-tight">{t("table").toUpperCase()} {r.table_number}</b>
            <span className={`ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${tone}`} title={t("st.waiting")}><Timer size={12} />{mmss(Math.min(wait, 359999))}</span></div>
          <div className="text-sm font-semibold">{t("req." + r.request_type)}</div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted"><span className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${SR_DOT[r.status]}`} />{t("sr." + r.status)}</span>·<span>{new Date(r.created_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</span>{r.staff_name && <>·<span>{t("st.by")}: {r.staff_name}</span></>}{r.eta_minutes != null && live && <>·<span>{t("eta")} {r.eta_minutes} {t("min")}</span></>}</div>
        </div>
      </div>
      {live && (
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {r.status === "new" && <button className="btn-primary btn-sm !min-h-[40px]" data-testid="req-accept" onClick={() => act(r.id, "accept", eta ? +eta : undefined)}>{t("st.accept")}</button>}
          {r.status !== "in_progress" && <button className="btn-ghost btn-sm !min-h-[40px]" data-testid="req-start" onClick={() => act(r.id, "start", eta ? +eta : undefined)}>{t("st.start")}</button>}
          <button className="btn btn-sm !min-h-[40px] bg-success/90 text-neutral-900 hover:bg-success" data-testid="req-complete" onClick={() => act(r.id, "complete")}><CheckCheck size={15} />{t("st.complete")}</button>
          <input className="input !min-h-[40px] !w-24 !py-1" type="number" min={0} max={120} placeholder={t("st.etaPh")} aria-label={t("st.etaPh")} value={eta} onChange={(e) => setEta(e.target.value)} />
        </div>
      )}
    </div>
  );
}
