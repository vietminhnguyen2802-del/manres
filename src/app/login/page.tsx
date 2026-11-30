"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Mail, Lock, User as UserIcon } from "lucide-react";
import { useApp } from "@/components/Providers";
import { Logo } from "@/components/Header";

export default function Page() {
  const { t, toast } = useApp();
  const r = useRouter();
  const [email, setEmail] = useState(""), [password, setPassword] = useState(""), [name, setName] = useState(""), [reg, setReg] = useState(false), [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault(); setBusy(true);
    const res = await fetch(reg ? "/api/auth/register" : "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, name }) });
    const j = await res.json(); setBusy(false);
    if (!res.ok) return toast(t(j.error), "err");
    r.push(j.user.role === "admin" ? "/admin" : j.user.role === "staff" ? "/staff" : "/orders");
  }
  return (
    <div className="mx-auto grid max-w-md gap-6 py-6">
      <div className="text-center"><div className="mb-5 flex justify-center"><Logo /></div><h1 className="h-display text-3xl">{reg ? t("register") : t("login")}</h1><p className="mt-2 text-sm text-muted">{t("loginSub")}</p></div>
      <form onSubmit={go} className="card space-y-3 p-6">
        {reg && <Field icon={UserIcon}><input className="input pl-11" placeholder={t("name")} aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} required /></Field>}
        <Field icon={Mail}><input className="input pl-11" type="email" autoComplete="email" placeholder="Email" aria-label="Email" value={email} onChange={(e) => setEmail(e.target.value)} required data-testid="email" /></Field>
        <Field icon={Lock}><input className="input pl-11" type="password" autoComplete={reg ? "new-password" : "current-password"} placeholder={t("password")} aria-label={t("password")} value={password} onChange={(e) => setPassword(e.target.value)} required data-testid="password" /></Field>
        <button className="btn-primary h-12 w-full text-base" data-testid="login-submit" disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" />}{reg ? t("register") : t("login")}</button>
        <button type="button" className="w-full py-2 text-sm text-muted underline-offset-4 hover:text-white hover:underline" onClick={() => setReg(!reg)}>{reg ? t("login") : t("register")}</button>
      </form>
      <p className="rounded-2xl bg-white/[.04] p-4 text-center text-xs leading-relaxed text-muted ring-1 ring-inset ring-white/10">Demo: admin@demo.local / admin123 · staff@demo.local / staff123<br />{t("demo")}</p>
    </div>
  );
}
function Field({ icon: I, children }: { icon: any; children: React.ReactNode }) {
  return <div className="relative"><I size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />{children}</div>;
}
