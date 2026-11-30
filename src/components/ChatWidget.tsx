"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle, X, Send, Trash2, Sparkles, Plus, ShieldCheck, Check, RotateCcw, Search } from "lucide-react";
import { useApp } from "./Providers";
import { Img } from "./ui";
import { fmt } from "@/lib/i18n";

const QUICK: [string, string][] = [
  ["Tư vấn món ăn theo ngân sách", "Plan a meal by budget"], ["Món bán chạy nhất", "Best sellers"], ["Combo cho 2 người", "Combo for 2 people"],
  ["Combo cho nhóm 4–6 người", "Combo for a group of 4–6"], ["Món không cay", "Non-spicy dishes"], ["Tôi cần hỗ trợ", "I need help"],
];
// **bold** markup; an unmatched trailing ** (mid-typing) is hidden.
const bold = (s: string) => {
  if ((s.match(/\*\*/g)?.length ?? 0) % 2) s = s.replace(/\*\*(?!.*\*\*)/, "");
  return s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") ? <b key={i} className="text-white">{p.slice(2, -2)}</b> : p));
};

export function ChatWidget() {
  const { lang, t, L, add, toast, table, openProduct, sheet } = useApp();
  const path = usePathname();
  const [open, setOpen] = useState(false), [msgs, setMsgs] = useState<any[]>([]), [status, setStatus] = useState<Record<string, string>>({});
  const [text, setText] = useState(""), [typing, setTyping] = useState(false), [provider, setProvider] = useState("demo");
  const [animId, setAnimId] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const sheetOpen = useRef(false); sheetOpen.current = sheet != null;

  const seq = useRef(0);
  const load = useCallback(async (animateLast = false) => {
    const my = ++seq.current;
    const j = await fetch("/api/chat").then((r) => r.json()).catch(() => null);
    if (!j || my !== seq.current) return; // a newer load (e.g. after sending) already won
    const list = j.messages ?? [];
    setMsgs((cur) => [...list, ...cur.filter((m) => m.failed)]); setStatus(j.pendingStatus ?? {}); setProvider(j.provider); // keep unsent messages for retry
    if (animateLast) { const last = [...list].reverse().find((m: any) => m.role === "assistant"); setAnimId(last?.id ?? null); }
  }, []);
  useEffect(() => { if (open) load(); }, [open, load, table]);
  const lastRef = useRef<HTMLDivElement>(null);
  // New reply: show it from its first line (plans are long); otherwise stick to the bottom.
  useEffect(() => {
    const last = msgs[msgs.length - 1];
    if (!typing && last?.role === "assistant" && last.id === animId) lastRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    else end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length, typing, open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    // Escape closes the dish sheet first when it is open on top of the chat.
    const k = (e: KeyboardEvent) => e.key === "Escape" && !sheetOpen.current && setOpen(false);
    window.addEventListener("keydown", k);
    const mobile = window.matchMedia("(max-width: 1023px)").matches, prev = document.body.style.overflow;
    if (mobile) document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open]);

  const send = useCallback(async (m: string) => {
    if (!m.trim()) return;
    const tmp = "tmp" + Date.now();
    seq.current++; // drop any history load still in flight
    setText(""); setMsgs((x) => [...x.filter((y) => !y.failed), { id: tmp, role: "user", content: m }]); setTyping(true);
    const t0 = Date.now();
    const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: m, lang }) }).catch(() => null);
    // Keep a calm minimum 420ms reasoning beat so the 3-dot wave feels natural rather than jarring instant pop.
    const elapsed = Date.now() - t0;
    if (elapsed < 420) await new Promise((res) => setTimeout(res, 420 - elapsed));
    setTyping(false);
    if (!r?.ok) { setMsgs((x) => x.map((y) => (y.id === tmp ? { ...y, failed: true } : y))); return; }
    await load(true);
  }, [lang, load]);
  const sendRef = useRef(send); sendRef.current = send;
  useEffect(() => {
    const f = (e: Event) => { setOpen(true); const m = (e as CustomEvent).detail?.message; if (m) setTimeout(() => sendRef.current(m), 150); };
    window.addEventListener("open-chat", f); return () => window.removeEventListener("open-chat", f);
  }, []);
  if (path.startsWith("/staff") || path.startsWith("/admin") || path.startsWith("/super-admin")) return null;

  async function resolve(id: string, confirm: boolean) {
    const r = await fetch("/api/chat/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ actionId: id, confirm }) });
    const j = await r.json();
    if (!r.ok) { toast(j.error === "duplicate_active_request" ? t("reqActive") : j.error, "err"); await load(); return; }
    if (confirm && j.type === "add_to_cart") { for (const i of j.items) add(i.productId, i.quantity, undefined, true); toast(t("added")); }
    if (confirm && j.type === "service_request") toast(`${t("req." + j.request.request_type)} · ${j.request.id}`);
    await load();
  }
  async function clear() { await fetch("/api/chat", { method: "DELETE" }); setMsgs([]); setStatus({}); setAnimId(null); }

  const lastBot = [...msgs].reverse().find((m) => m.role === "assistant");
  const quick: string[] = lastBot?.meta?.quick?.length && lastBot.id !== animId ? lastBot.meta.quick : QUICK.map(([vi, en]) => (lang === "vi" ? vi : en));

  return (
    <>
      <button aria-label={open ? t("close") : "Open chat"} data-testid="chat-fab" onClick={() => setOpen(!open)}
        className="fixed bottom-6 right-6 z-50 hidden h-16 w-16 place-items-center rounded-full bg-gradient-to-br from-secondary to-primary-strong shadow-glow ring-4 ring-bg transition hover:scale-105 lg:grid">
        {open ? <X /> : <MessageCircle size={26} />}
        {!open && <span className="absolute -left-1 -top-1 grid h-6 place-items-center rounded-full bg-white px-2 text-[10px] font-bold text-neutral-900">Mia</span>}
      </button>
      {open && (
        <div data-testid="chat-window" role="dialog" aria-label="Mia"
          className="fixed inset-0 z-[80] flex flex-col overflow-hidden bg-surface animate-rise lg:inset-auto lg:bottom-28 lg:right-6 lg:h-[min(740px,calc(100vh-8.5rem))] lg:w-[460px] lg:rounded-3xl lg:border lg:border-white/10 lg:shadow-2xl">
          <div className="safe-t flex items-center gap-3 border-b border-line bg-[#261914] px-4 pb-3">
            <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-secondary to-primary-strong"><Sparkles size={19} /><span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-success ring-2 ring-surface" /></span>
            <div className="min-w-0 flex-1 leading-tight"><b className="block text-[15px]">Mia · {t("mia.title")}</b>
              <span className="block truncate text-xs text-muted" data-testid="chat-provider">{provider === "gemini" ? `Gemini · ${t("mia.online")}` : provider === "claude" ? `Claude · ${t("mia.online")}` : "Trợ lý AI tư vấn thực đơn"}{table ? ` · ${t("table")} ${table.number}` : ""}</span></div>
            <button aria-label={t("mia.clear")} title={t("mia.clear")} data-testid="chat-clear" onClick={clear} className="icon-btn !h-9 !w-9"><Trash2 size={16} /></button>
            <button aria-label={t("close")} onClick={() => setOpen(false)} className="icon-btn !h-9 !w-9"><X size={18} /></button>
          </div>
          <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 text-[14.5px] leading-relaxed" role="log" aria-live="polite" aria-relevant="additions">
            <Bubble role="assistant">{t("mia.hello")}</Bubble>
            {!msgs.length && <div className="grid grid-cols-2 gap-2 pt-1">{QUICK.map(([vi, en]) => <button key={vi} onClick={() => send(lang === "vi" ? vi : en)} className="rounded-2xl bg-white/[.05] p-3 text-left text-[13px] font-medium leading-snug ring-1 ring-inset ring-white/10 transition hover:bg-white/10 hover:ring-secondary/40">{lang === "vi" ? vi : en}</button>)}</div>}
            {msgs.map((m, idx) => (
              <div key={m.id} className={`scroll-mt-3 space-y-2.5 ${m.id === animId ? "animate-msg-in" : ""}`} ref={idx === msgs.length - 1 ? lastRef : undefined}>
                <Bubble role={m.role}>
                  <Lines text={m.content} />
                </Bubble>
                {m.failed && (
                  <div className="ml-auto flex w-fit items-center gap-2 text-xs text-red-300" role="alert" data-testid="chat-failed">
                    {t("mia.failed")}<button className="inline-flex items-center gap-1 font-semibold text-secondary hover:underline" onClick={() => send(m.content)} data-testid="chat-retry"><RotateCcw size={13} />{t("mia.retry")}</button>
                  </div>
                )}
                {m.role === "assistant" && m.meta && <Extras meta={m.meta} status={status} resolve={resolve} L={L} lang={lang} t={t} add={add} toast={toast} openProduct={openProduct} />}
              </div>
            ))}
            {typing && (
              <div className="flex w-fit items-center gap-2.5 rounded-2xl rounded-bl-md bg-white/[.06] px-4 py-3 animate-msg-in" data-testid="typing" aria-label="Mia…">
                <div className="flex items-center gap-1.5">
                  {[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ animationDelay: `${i * 180}ms` }} />)}
                </div>
                <span className="text-xs text-neutral-300">{lang === "vi" ? "Mia đang suy luận…" : "Mia is thinking…"}</span>
              </div>
            )}
            <div ref={end} />
          </div>
          {msgs.length > 0 && <div className="no-scrollbar flex gap-2 overflow-x-auto px-4 pb-2" data-testid="quick-replies">{quick.map((q) => <button key={q} disabled={typing} onClick={() => send(q)} className="pill-off !min-h-[34px] shrink-0 !px-3 !text-xs">{q}</button>)}</div>}
          <form className="safe-b flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); if (!typing) send(text); }}>
            <input ref={input} data-testid="chat-input" className="input h-12 rounded-full px-4" value={text} onChange={(e) => setText(e.target.value)} placeholder={t("mia.placeholder")} maxLength={1000} aria-label={t("mia.placeholder")} />
            <button aria-label="Send" data-testid="chat-send" disabled={typing} className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary-strong shadow-glow transition hover:bg-primary-deep disabled:opacity-50"><Send size={18} /></button>
          </form>
        </div>
      )}
    </>
  );
}

function Lines({ text }: { text: string }) {
  return <>{text.split("\n").map((l, i) => <div key={i} className="min-h-[1em]">{bold(l)}</div>)}</>;
}

function Bubble({ role, children }: { role: string; children: React.ReactNode }) {
  const me = role === "user";
  return <div className={`w-fit max-w-[88%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 leading-relaxed ${me ? "ml-auto rounded-br-md bg-primary-strong text-white" : "rounded-bl-md bg-white/[.06] text-neutral-200"}`} data-testid={me ? "msg-user" : "msg-bot"}>{children}</div>;
}

function Budget({ budget, total, t }: { budget: number; total: number; t: (k: string) => string }) {
  const pct = Math.min(100, Math.round((total / budget) * 100)), rem = budget - total;
  return (
    <div className="rounded-xl bg-black/30 p-3 ring-1 ring-inset ring-white/10" data-testid="budget-indicator">
      <div className="mb-2 grid grid-cols-3 gap-2 text-center">
        <div><div className="text-[11px] text-muted">{t("mia.budget")}</div><b className="text-[13px] tabular-nums">{fmt(budget)}</b></div>
        <div><div className="text-[11px] text-muted">{t("mia.estimated")}</div><b className="text-[13px] tabular-nums text-secondary">{fmt(total)}</b></div>
        <div><div className="text-[11px] text-muted">{t("mia.remaining")}</div><b className={`text-[13px] tabular-nums ${rem >= 0 ? "text-green-400" : "text-red-400"}`}>{fmt(rem)}</b></div>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("mia.estimated")}><div className="h-full rounded-full bg-gradient-to-r from-secondary to-primary transition-all duration-700" style={{ width: `${pct}%` }} /></div>
      <div className="mt-1 text-right text-[11px] text-muted">{pct}%</div>
    </div>
  );
}

function Plans({ plan, lang, t, add, toast, openProduct }: any) {
  const [tab, setTab] = useState<number>(plan.selected ?? 0);
  const [asking, setAsking] = useState(false);
  const pl = plan.plans[Math.min(tab, plan.plans.length - 1)];
  const count = pl.items.reduce((s: number, i: any) => s + i.quantity, 0);
  return (
    <div className="overflow-hidden rounded-2xl bg-black/20 ring-1 ring-inset ring-white/10">
      {plan.plans.length > 1 && (
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line p-1.5" role="tablist" aria-label={t("mia.option")}>
          {plan.plans.map((p: any, i: number) => (
            <button key={i} role="tab" aria-selected={i === tab} data-testid="plan-tab" onClick={() => { setTab(i); setAsking(false); }}
              className={`min-w-0 flex-1 rounded-xl px-2.5 py-2 text-left text-[11px] leading-tight transition ${i === tab ? "bg-white/10 text-white ring-1 ring-inset ring-secondary/50" : "text-muted hover:bg-white/5"}`}>
              <span className="block font-semibold">{t("mia.option")} {i + 1}</span><span className="block tabular-nums text-secondary">{fmt(p.total)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2.5 p-3" data-testid="plan-card" role="tabpanel">
        <div className="flex items-center justify-between gap-2 text-xs"><b className="text-[13px]">{lang === "vi" ? pl.label.vi : pl.label.en}</b><span className="text-muted">{count} {t("mia.items")}</span></div>
        <Budget budget={pl.budget} total={pl.total} t={t} />
        <div className="divide-y divide-line">
          {pl.items.map((i: any) => {
            const name = lang === "vi" ? i.name : i.name_en;
            return (
              <div key={i.productId} className="flex items-center gap-3 py-2">
                <button type="button" onClick={() => openProduct(i.productId)} aria-label={`${t("mia.viewDish")}: ${name}`} data-testid="chat-dish-open"
                  className="group relative h-12 w-12 shrink-0 cursor-pointer overflow-hidden rounded-xl ring-1 ring-white/10 transition hover:ring-secondary">
                  <Img src={i.image_url} alt="" fill sizes="48px" loading="eager" className="object-cover transition group-hover:scale-110" />
                  <span className="absolute inset-0 grid place-items-center bg-black/40 opacity-0 transition group-hover:opacity-100"><Search size={14} /></span>
                </button>
                <button type="button" onClick={() => openProduct(i.productId)} className="min-w-0 flex-1 cursor-pointer text-left text-xs" tabIndex={-1}>
                  <div className="font-medium text-neutral-100 hover:text-secondary">{i.quantity}× {name}</div>
                  <div className="line-clamp-2 text-muted">{lang === "vi" ? i.reason.vi : i.reason.en}</div>
                </button>
                <span className="text-xs tabular-nums">{fmt(i.price * i.quantity)}</span>
              </div>
            );
          })}
        </div>
        {!asking ? (
          <button className="flex w-full items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-semibold text-secondary ring-1 ring-inset ring-secondary/30 hover:bg-white/5" data-testid="add-plan" onClick={() => setAsking(true)}><Plus size={14} />{t("mia.addPlan")}</button>
        ) : (
          <div className="rounded-xl bg-secondary/[.08] p-3 ring-1 ring-inset ring-secondary/40" data-testid="add-plan-confirm">
            <div className="text-[13px] font-medium">{t("mia.addPlanQ").replace("{n}", String(count))} <span className="tabular-nums text-secondary">{fmt(pl.total)}</span></div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button className="btn-ghost btn-sm" onClick={() => setAsking(false)}>{t("cancel")}</button>
              <button className="btn-primary btn-sm" data-testid="add-plan-yes" onClick={() => { for (const i of pl.items) add(i.productId, i.quantity, undefined, true); toast(t("added")); setAsking(false); }}><Check size={14} />{t("confirm")}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Extras({ meta, status, resolve, L, lang, t, add, toast, openProduct }: any) {
  const [showReason, setShowReason] = useState(false);
  return (
    <div className="space-y-2.5 animate-msg-in">
      {meta.reasoning?.steps?.length > 0 && (
        <div className="text-[11px]">
          <button type="button" onClick={() => setShowReason(!showReason)} className="inline-flex items-center gap-1.5 rounded-full bg-white/[.05] px-2.5 py-1 text-neutral-400 transition hover:bg-white/10 hover:text-neutral-200">
            <Sparkles size={11} className="text-secondary" />
            {showReason ? "Ẩn quá trình suy luận" : "Xem suy luận & kiểm chứng giá"}
          </button>
          {showReason && (
            <ul className="mt-1.5 space-y-1 rounded-xl bg-black/30 p-2.5 text-neutral-300 ring-1 ring-inset ring-white/10">
              {meta.reasoning.steps.map((s: string, i: number) => <li key={i}>• {s}</li>)}
            </ul>
          )}
        </div>
      )}
      {meta.budget && !meta.plan && <Budget budget={meta.budget.budget} total={meta.budget.total} t={t} />}
      {meta.plan?.plans?.length > 0 && <Plans plan={meta.plan} lang={lang} t={t} add={add} toast={toast} openProduct={openProduct} />}
      {meta.cards?.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {meta.cards.map((p: any) => (
            <div key={p.id} className="overflow-hidden rounded-2xl bg-black/20 ring-1 ring-inset ring-white/10 transition hover:ring-secondary/50" data-testid="chat-product">
              <button type="button" onClick={() => openProduct(p.id)} aria-label={`${t("mia.viewDish")}: ${L(p)}`} data-testid="chat-dish-open" className="group relative block aspect-[4/3] w-full cursor-pointer overflow-hidden">
                <Img src={p.image_url} alt="" fill sizes="200px" loading="eager" className="object-cover transition duration-300 group-hover:scale-105" />
                <span className="absolute bottom-1.5 right-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/60 opacity-0 transition group-hover:opacity-100"><Search size={13} /></span>
              </button>
              <div className="space-y-1.5 p-2.5 text-xs">
                <button type="button" onClick={() => openProduct(p.id)} className="line-clamp-1 cursor-pointer text-left text-[13px] font-bold hover:text-secondary" tabIndex={-1}>{L(p)}</button>
                <div className="tabular-nums text-secondary">{fmt(p.price)}</div>
                <button className="flex h-8 w-full items-center justify-center gap-1 rounded-full bg-primary-strong text-xs font-semibold disabled:bg-white/10 disabled:text-muted" disabled={!p.is_available} onClick={() => { add(p.id, 1, undefined, true); toast(t("added")); }}><Plus size={13} />{p.is_available ? (p.is_ai_upsell ? "Thêm nhanh (AI)" : t("addShort")) : t("unavailable")}</button>
              </div>
            </div>
          ))}
        </div>
      )}
      {meta.pending?.map((a: any) => {
        const st = status[a.id] ?? "pending";
        return (
          <div key={a.id} className="rounded-2xl bg-secondary/[.08] p-3.5 ring-1 ring-inset ring-secondary/40" data-testid="pending-action">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-secondary"><ShieldCheck size={13} />{t("mia.needConfirm")}</div>
            <div className="text-[13px] font-medium">{lang === "vi" ? a.summary.vi : a.summary.en}{a.total ? <span className="tabular-nums text-secondary"> · {fmt(a.total)}</span> : ""}</div>
            {st === "pending" ? (
              <div className="mt-3 grid grid-cols-2 gap-2"><button className="btn-ghost btn-sm" onClick={() => resolve(a.id, false)}>{t("cancel")}</button><button data-testid="confirm-action" className="btn-primary btn-sm" onClick={() => resolve(a.id, true)}><Check size={14} />{t("confirm")}</button></div>
            ) : <div className="mt-2 text-xs text-muted">{st === "confirmed" ? `✓ ${t("mia.done")}` : `✗ ${t("mia.declined")}`}</div>}
          </div>
        );
      })}
    </div>
  );
}
