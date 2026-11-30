"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Lock, User as UserIcon, Shield, Store, Users, Sparkles } from "lucide-react";
import { useApp } from "@/components/Providers";
import { Logo } from "@/components/Header";

const DEMO_ACCOUNTS = [
  { role: "1. Super Admin (Chủ Web SaaS)", email: "superadmin@demo.local", pw: "super123", badge: "Unit Economics · Toàn quyền", icon: Shield, tone: "border-violet-500/40 bg-violet-500/10 text-violet-200" },
  { role: "2. Chủ quán Lửa Hồng (Tenant 1)", email: "admin@demo.local", pw: "admin123", badge: "AI Profit Engine · P&L · BOM", icon: Store, tone: "border-primary/40 bg-primary/10 text-orange-200" },
  { role: "2b. Chủ quán Phố Đêm (Tenant 2)", email: "owner2@demo.local", pw: "owner123", badge: "Multi-Tenant · Gói Cơ Bản", icon: Store, tone: "border-secondary/40 bg-secondary/10 text-amber-200" },
  { role: "3. Nhân viên (Staff)", email: "staff@demo.local", pw: "staff123", badge: "Đơn bàn · SOP · Quiz (Ẩn lãi)", icon: Users, tone: "border-sky-500/40 bg-sky-500/10 text-sky-200" },
  { role: "4. Khách hàng (Customer)", email: "customer@demo.local", pw: "customer123", badge: "Tích điểm · Gửi đánh giá", icon: Sparkles, tone: "border-success/40 bg-success/10 text-green-200" },
];

export default function Page() {
  const { t, toast } = useApp();
  const r = useRouter();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState(""), [reg, setReg] = useState(false), [busy, setBusy] = useState(false);

  async function loginWith(em: string, pw: string, isReg = false) {
    setBusy(true);
    const res = await fetch(isReg ? "/api/auth/register" : "/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: em, password: pw, name }),
    });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return toast(t(j.error), "err");
    const role = j.user.role;
    r.push(role === "super_admin" ? "/super-admin" : role === "admin" || role === "tenant_admin" ? "/admin" : role === "staff" ? "/staff" : "/orders");
  }

  function go(e: React.FormEvent) {
    e.preventDefault();
    loginWith(email, password, reg);
  }

  return (
    <div className="mx-auto grid w-full max-w-lg gap-6 py-6 [&>*]:min-w-0">
      <div className="text-center">
        <div className="mb-5 flex justify-center"><Logo /></div>
        <h1 className="h-display text-3xl">{reg ? t("register") : t("login")}</h1>
        <p className="mt-2 text-sm text-muted">{t("loginSub")}</p>
      </div>
      <form onSubmit={go} className="card w-full min-w-0 space-y-3 p-5 sm:p-6">
        {reg && <Field icon={UserIcon}><input className="input pl-11" placeholder={t("name")} aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} required /></Field>}
        <Field icon={Mail}><input className="input pl-11" type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="email" /></Field>
        <Field icon={Lock}><input className="input pl-11" type="password" autoComplete={reg ? "new-password" : "current-password"} placeholder={t("password")} aria-label={t("password")} value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="password" /></Field>
        <button className="btn-primary h-12 w-full text-base" data-testid="login-submit" disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" />}{reg ? t("register") : t("login")}</button>
        <button type="button" className="w-full py-2 text-sm text-muted underline-offset-4 hover:text-white hover:underline" onClick={() => setReg(!reg)}>{reg ? t("login") : t("register")}</button>
      </form>

      <div className="card w-full min-w-0 space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-secondary">Đăng nhập nhanh 4 cấp (Demo Thi đấu)</h2>
          <span className="chip shrink-0 bg-white/10 text-[11px] text-muted">1-Click</span>
        </div>
        <div className="grid gap-2 [&>*]:min-w-0">
          {DEMO_ACCOUNTS.map((a) => {
            const Icon = a.icon;
            return (
              <button key={a.email} type="button" disabled={busy} onClick={() => loginWith(a.email, a.pw)}
                className={`flex w-full min-w-0 items-center justify-between gap-2.5 rounded-2xl border p-3 text-left transition hover:scale-[1.01] active:scale-[0.99] ${a.tone}`}>
                <div className="flex items-center gap-3 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-black/30"><Icon size={17} /></span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold">{a.role}</div>
                    <div className="truncate text-xs opacity-80">{a.email} · {a.badge}</div>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-black/30 px-2.5 py-1 text-xs font-semibold">Vào →</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Field({ icon: I, children }: { icon: any; children: React.ReactNode }) {
  return <div className="relative"><I size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />{children}</div>;
}
