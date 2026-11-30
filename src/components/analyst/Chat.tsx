"use client";
// D. Chat quản lý: read-only Q&A over BA tools; proposals link to section C, never applied from here.
import { useEffect, useRef, useState } from "react";
import { Bot, Send, User, Wrench } from "lucide-react";
import { useApp } from "@/components/Providers";
import { baCall, type BaFilter, type ChatRes } from "@/lib/ba";
import { DataTable, PlanCard, ProposalCard } from "./parts";

export type ChatMsg = { role: "user" | "assistant"; content: string; res?: ChatRes; err?: boolean };
const SAMPLES = ["hôm nay lời bao nhiêu", "món nào lợi nhuận cao nhất", "combo nào biên thấp nhất", "giảm giá combo A 5% thì sao", "ngân sách 500.000 nên đề xuất combo nào", "điều chỉnh thực đơn tuần tới", "đề xuất 3 combo mới"];

export function Chat({ msgs, setMsgs, onOpenProposal, filter }: { msgs: ChatMsg[]; setMsgs: React.Dispatch<React.SetStateAction<ChatMsg[]>>; onOpenProposal: (id: string) => void; filter: BaFilter }) {
  const { t } = useApp();
  const [text, setText] = useState(""), [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Scroll the message list only, never the page.
  useEffect(() => { const b = box.current; if (b) b.scrollTop = b.scrollHeight; }, [msgs, busy]);
  const send = async (m: string) => {
    const message = m.trim().slice(0, 1000);
    if (!message || busy) return;
    const history = msgs.filter((x) => !x.err).slice(-20).map(({ role, content }) => ({ role, content }));
    setMsgs((x) => [...x, { role: "user", content: message }]); setText(""); setBusy(true);
    // Tools default to the tab's current filter so answers match sections A–C.
    const scope = filter.range === "custom" ? (filter.from && filter.to ? { range: "custom", from: filter.from, to: filter.to } : {}) : { range: filter.range };
    const r = await baCall<ChatRes>("/api/admin/ba/chat", { message, history, ...scope, data: filter.data });
    setBusy(false);
    setMsgs((x) => [...x, r.ok ? { role: "assistant", content: r.data.text ?? "", res: r.data } : { role: "assistant", content: `${t("ba.chatErr")}: ${r.error}`, err: true }]);
  };
  const last = [...msgs].reverse().find((m) => m.res)?.res?.provider;
  return (
    <section className="card flex flex-col overflow-hidden" data-testid="ba-chat">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h3 className="flex items-center gap-2 font-semibold"><Bot size={18} className="text-secondary" />{t("ba.chatTitle")}</h3>
        {last && <span className={`chip ${last === "claude" ? "bg-primary/20 text-orange-300" : "bg-white/10 text-neutral-200"}`} data-testid="ba-provider">{last === "claude" ? "Claude" : "Demo"}</span>}
      </header>
      <div ref={box} className="max-h-[60svh] min-h-[280px] space-y-4 overflow-y-auto p-4" aria-live="polite">
        {!msgs.length && <p className="text-sm text-muted">{t("ba.chatHint")}</p>}
        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-2.5 animate-msg-in ${m.role === "user" ? "flex-row-reverse" : ""}`} data-testid={m.role === "user" ? "ba-chat-user" : "ba-chat-answer"}>
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${m.role === "user" ? "bg-white/10" : "bg-primary-strong"}`}>{m.role === "user" ? <User size={15} /> : <Bot size={15} />}</span>
            <div className={`min-w-0 space-y-2 ${m.role === "user" ? "max-w-[85%]" : "flex-1"}`}>
              <div className={`whitespace-pre-wrap break-words rounded-2xl px-4 py-3 text-[14.5px] leading-relaxed ${m.role === "user" ? "bg-white/10" : m.err ? "bg-danger/10 text-red-200" : "bg-surface-2"}`}>
                {m.content}
                {m.res && <span className={`ml-2 align-middle chip !py-0 text-[10px] ${m.res.provider === "claude" ? "bg-primary/20 text-orange-300" : "bg-white/10 text-muted"}`}>{m.res.provider === "claude" ? "Claude" : "Demo"}</span>}
              </div>
              {!!(m.res?.data as any)?.reasoningSteps?.length && (
                <ul className="space-y-0.5 rounded-xl bg-black/25 px-3 py-2 text-[11px] text-neutral-400">
                  {((m.res?.data as any).reasoningSteps as string[]).map((st, idx) => <li key={idx}>✓ {st}</li>)}
                </ul>
              )}
              {!!m.res?.toolCalls?.length && <p className="flex flex-wrap items-center gap-1 text-[11px] text-muted"><Wrench size={11} />{t("ba.tools")}: {m.res.toolCalls.map((c) => <code key={c.name + JSON.stringify(c.args)} className="rounded bg-black/30 px-1">{c.name}</code>)}</p>}
              {m.res?.data?.tables?.map((tb, j) => <DataTable key={j} tb={tb} />)}
              {m.res?.data?.plans?.map((p, j) => <PlanCard key={j} p={p} i={j} />)}
              {m.res?.data?.proposals?.map((p) => <ProposalCard key={p.id} p={p} compact onOpen={() => onOpenProposal(p.id)} />)}
              {!!m.res?.data?.proposals?.length && <p className="text-[11px] text-muted">{t("ba.chatNoApply")}</p>}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2.5 animate-msg-in">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-primary-strong"><Bot size={15} /></span>
            <div className="flex items-center gap-2.5 rounded-2xl bg-surface-2 px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                {[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ animationDelay: `${i * 180}ms` }} />)}
              </div>
              <span className="text-xs text-neutral-300">AI CFO đang phân tích &amp; đối chiếu số liệu…</span>
            </div>
          </div>
        )}
      </div>
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto border-t border-line px-4 py-2.5" role="list" aria-label={t("ba.samples")}>
        {SAMPLES.map((s) => <button key={s} role="listitem" className="pill-off !min-h-[34px] !px-3 text-xs" disabled={busy} onClick={() => send(s)} data-testid="ba-chat-sample">{s}</button>)}
      </div>
      <form className="flex gap-2 border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input className="input" maxLength={1000} placeholder={t("ba.chatPh")} aria-label={t("ba.chatPh")} value={text} onChange={(e) => setText(e.target.value)} data-testid="ba-chat-input" />
        <button className="btn-primary !px-4" disabled={busy || !text.trim()} aria-label={t("ba.send")} data-testid="ba-chat-send"><Send size={16} /></button>
      </form>
    </section>
  );
}
