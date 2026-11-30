"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Printer, AlertTriangle, Save, RotateCcw, ChevronUp, ChevronDown, X, Plus, Loader2 } from "lucide-react";
import { useApp } from "@/components/Providers";
import { OriginNotice } from "@/components/OriginNotice";
import { MenuPoster, pickItems } from "@/components/MenuPoster";
import { DEFAULT_MENU_CARD, GROUPS, GroupKey, MenuCardConfig, THEMES } from "@/lib/menu-card";

const SHEET_PX = 297 * 96 / 25.4, SHEET_H = 210 * 96 / 25.4;

// Menu poster editor: settings on the left, live A4 preview on the right; printing renders one sheet per table.
export default function MenuCards() {
  const router = useRouter();
  const { t, toast } = useApp();
  const [qr, setQr] = useState<any>(null), [menu, setMenu] = useState<any>(null);
  const [cfg, setCfg] = useState<MenuCardConfig | null>(null), [savedCfg, setSavedCfg] = useState<string>("");
  const [tableIx, setTableIx] = useState(0), [printScope, setPrintScope] = useState<"all" | "one">("all");
  const [busy, setBusy] = useState(false), [overflow, setOverflow] = useState(false);
  const box = useRef<HTMLDivElement>(null), [scale, setScale] = useState(0.6);

  useEffect(() => {
    const guard = (r: Response) => { if (r.status === 401 || r.status === 403) { router.push("/login"); throw new Error("auth"); } return r.json(); };
    fetch("/api/admin/tables/qr").then(guard).then(setQr).catch(() => {});
    fetch("/api/admin/settings/menu-card").then(guard).then((d) => { setCfg(d.config); setSavedCfg(JSON.stringify(d.config)); }).catch(() => {});
    fetch("/api/menu").then((r) => r.json()).then(setMenu);
  }, [router]);
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / SHEET_PX)));
    ro.observe(box.current); return () => ro.disconnect();
  }, [cfg, menu, qr]); // the preview box only mounts once settings, menu and tables have all loaded

  const products: any[] = menu?.products ?? [];
  const tables: any[] = qr?.tables ?? [];
  const host = qr ? qr.origin.replace(/^https?:\/\//, "") : "";
  const dirty = !!cfg && JSON.stringify(cfg) !== savedCfg;
  const picked = useMemo(() => (cfg ? pickItems(cfg, products) : null), [cfg, products]);
  const warnings = useMemo(() => {
    if (!cfg || !products.length) return [];
    const w: string[] = [];
    const bySlug = (s: string) => products.find((p) => p.slug === s);
    const h = bySlug(cfg.heroSlug);
    if (!h || !h.is_available || cfg.exclude.includes(cfg.heroSlug)) w.push(`${t("mc.warnHero")}${picked?.hero ? ` ${picked.hero.name}` : ""}`);
    cfg.circles.forEach((s) => { const p = bySlug(s); if (!p || !p.is_available) w.push(`${t("mc.warnCircle")} ${p?.name ?? s}`); });
    const off = products.filter((p) => !p.is_available).map((p) => p.name);
    if (off.length) w.push(`${t("mc.warnSoldOut")} ${off.join(", ")}`);
    if (overflow) w.push(t("mc.warnOverflow"));
    return w;
  }, [cfg, products, picked, overflow, t]);

  // Detect a price list that spills past the sheet (extra CSS column or cut-off rows).
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = box.current?.querySelector<HTMLElement>("[data-testid=mc-list]");
      setOverflow(!!el && (el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2));
    });
    return () => cancelAnimationFrame(id);
  });

  const set = (p: Partial<MenuCardConfig>) => setCfg((c) => (c ? { ...c, ...p } : c));
  const setGroup = (i: number, p: Partial<MenuCardConfig["groups"][number]>) => set({ groups: cfg!.groups.map((g, j) => (j === i ? { ...g, ...p } : g)) });
  const move = (i: number, d: number) => { const g = [...cfg!.groups]; const [x] = g.splice(i, 1); g.splice(i + d, 0, x); set({ groups: g }); };

  async function save() {
    setBusy(true);
    const r = await fetch("/api/admin/settings/menu-card", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(cfg) });
    setBusy(false);
    if (r.ok) { const d = await r.json(); setCfg(d.config); setSavedCfg(JSON.stringify(d.config)); toast(t("mc.saved")); }
    else { const d = await r.json().catch(() => ({})); toast(`${t("mc.saveErr")}: ${(d.details ?? [d.error]).join("; ")}`, "err"); }
  }
  async function reset() {
    if (!confirm(t("mc.resetConfirm"))) return;
    const r = await fetch("/api/admin/settings/menu-card", { method: "DELETE" });
    if (r.ok) { setCfg(DEFAULT_MENU_CARD); setSavedCfg(JSON.stringify(DEFAULT_MENU_CARD)); toast(t("mc.resetDone")); }
  }

  const ready = cfg && menu && tables.length;
  const current = tables[Math.min(tableIx, tables.length - 1)];
  const printTables = printScope === "all" ? tables : current ? [current] : [];
  const unused = (Object.keys(GROUPS) as GroupKey[]).filter((k) => !cfg?.groups.some((g) => g.key === k));
  const groupProducts = (k: GroupKey) => products.filter((p) => (GROUPS[k].cats as readonly string[]).includes(p.category_slug));
  const field = "input h-10 text-sm";

  return (
    <div className="space-y-5">
      <style>{`@media print { @page { size: A4 landscape; margin: 0; } body * { visibility: hidden !important; } .mc-print, .mc-print * { visibility: visible !important; } .mc-print { position: absolute; left: 0; top: 0; display: block !important; } .mc-sheet { break-after: page; } .mc-sheet:last-child { break-after: auto; } html, body { height: auto !important; min-height: 0 !important; } * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`}</style>
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href="/admin/qr" className="btn-ghost"><ArrowLeft size={17} />{t("back")}</Link>
        <h1 className="h-display mr-auto min-w-0 text-2xl sm:text-3xl">{t("mc.title")}</h1>
        <select className="input h-11 w-auto text-sm" value={printScope} onChange={(e) => setPrintScope(e.target.value as any)} aria-label={t("mc.printScope")} data-testid="mc-print-scope">
          <option value="all">{t("mc.printAll")} ({tables.length})</option>
          <option value="one">{t("mc.printOne")} {current?.table ?? ""}</option>
        </select>
        <button className="btn-primary" disabled={!ready} onClick={() => window.print()} data-testid="mc-print"><Printer size={17} />{t("mc.print")}</button>
      </div>
      <p className="text-sm text-muted print:hidden">{t("mc.help")}</p>
      {qr && <OriginNotice origin={qr.origin} source={qr.originSource} warning={qr.originWarning} />}
      {!ready && <div className="skeleton h-[60vh] rounded-3xl print:hidden" />}
      {ready && (
        <div className="grid gap-6 lg:grid-cols-[380px_minmax(0,1fr)] print:hidden">
          <div className="card space-y-5 p-5 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto" data-testid="mc-editor">
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.theme")}</h2>
              <div className="grid grid-cols-3 gap-2">
                {THEMES.map((th) => (
                  <button key={th} type="button" onClick={() => set({ theme: th })} data-testid={`mc-theme-${th}`}
                    className={`rounded-xl px-2 py-2 text-xs font-semibold ring-1 ring-inset transition ${cfg!.theme === th ? "bg-primary text-white ring-primary" : "bg-white/[.05] ring-white/10 hover:bg-white/10"}`}>{t(`mc.theme.${th}`)}</button>
                ))}
              </div>
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.hero")}</h2>
              <select className={field} value={cfg!.heroSlug} onChange={(e) => set({ heroSlug: e.target.value })} data-testid="mc-hero-select">
                {products.filter((p) => p.is_available).map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg!.showDesc} onChange={(e) => set({ showDesc: e.target.checked })} />{t("mc.showDesc")}</label>
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.texts")}</h2>
              {([["title", 24], ["subtitle", 32], ["tagline", 80], ["footer", 80]] as const).map(([k, max]) => (
                <label key={k} className="block text-xs text-muted">{t(`mc.f.${k}`)} <span className="text-neutral-500">({(cfg![k] as string).length}/{max})</span>
                  <input className={`${field} mt-1`} maxLength={max} value={cfg![k] as string} onChange={(e) => set({ [k]: e.target.value } as any)} data-testid={`mc-${k}`} /></label>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.groups")}</h2>
              {cfg!.groups.map((g, i) => (
                <div key={g.key} className="space-y-2 rounded-xl bg-white/[.04] p-3 ring-1 ring-inset ring-white/10" data-testid="mc-group-row">
                  <div className="flex items-center gap-2">
                    <input className={`${field} flex-1`} maxLength={24} value={g.label} onChange={(e) => setGroup(i, { label: e.target.value })} aria-label={t("mc.groupLabel")} />
                    <input type="number" min={1} max={10} className={`${field} w-16`} value={g.limit} onChange={(e) => setGroup(i, { limit: Math.max(1, Math.min(10, Number(e.target.value) || 1)) })} aria-label={t("mc.limit")} data-testid={`mc-limit-${g.key}`} />
                    <button type="button" className="icon-btn h-9 w-9" disabled={i === 0} onClick={() => move(i, -1)} aria-label="up"><ChevronUp size={16} /></button>
                    <button type="button" className="icon-btn h-9 w-9" disabled={i === cfg!.groups.length - 1} onClick={() => move(i, 1)} aria-label="down"><ChevronDown size={16} /></button>
                    <button type="button" className="icon-btn h-9 w-9" disabled={cfg!.groups.length === 1} onClick={() => set({ groups: cfg!.groups.filter((_, j) => j !== i) })} aria-label={t("ad.delete")}><X size={16} /></button>
                  </div>
                  <details className="text-xs">
                    <summary className="cursor-pointer text-muted">{t("mc.pickItems")}</summary>
                    <div className="mt-2 grid grid-cols-1 gap-1">
                      {groupProducts(g.key).map((p) => (
                        <label key={p.slug} className={`flex items-center gap-2 ${p.is_available ? "" : "opacity-50"}`}>
                          <input type="checkbox" disabled={!p.is_available} checked={p.is_available && !cfg!.exclude.includes(p.slug)}
                            onChange={(e) => set({ exclude: e.target.checked ? cfg!.exclude.filter((s) => s !== p.slug) : [...cfg!.exclude, p.slug] })} />
                          <span className="min-w-0 flex-1 truncate">{p.name}</span>{!p.is_available && <span className="text-amber-300">{t("mc.soldOut")}</span>}
                        </label>
                      ))}
                    </div>
                  </details>
                </div>
              ))}
              {unused.length > 0 && cfg!.groups.length < 4 && (
                <div className="flex items-center gap-2">
                  <Plus size={16} className="text-muted" />
                  <select className={field} value="" onChange={(e) => e.target.value && set({ groups: [...cfg!.groups, { key: e.target.value as GroupKey, label: GROUPS[e.target.value as GroupKey].label, limit: 5 }] })} data-testid="mc-add-group">
                    <option value="">{t("mc.addGroup")}</option>
                    {unused.map((k) => <option key={k} value={k}>{GROUPS[k].label}</option>)}
                  </select>
                </div>
              )}
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.circles")}</h2>
              {[0, 1, 2].map((i) => (
                <select key={i} className={field} value={cfg!.circles[i] ?? ""} data-testid={`mc-circle-${i}`}
                  onChange={(e) => { const c = [...cfg!.circles]; if (e.target.value) c[i] = e.target.value; else c.splice(i, 1); set({ circles: c.filter(Boolean).slice(0, 3) }); }}>
                  <option value="">{t("mc.none")}</option>
                  {products.filter((p) => p.is_available && p.category_slug !== "combo").map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </select>
              ))}
            </section>
            <section className="space-y-2">
              <h2 className="text-sm font-semibold">{t("mc.table")}</h2>
              <select className={field} value={tableIx} onChange={(e) => setTableIx(Number(e.target.value))} data-testid="mc-table-select">
                {tables.map((x, i) => <option key={x.table} value={i}>{x.table}</option>)}
              </select>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cfg!.showPin} onChange={(e) => set({ showPin: e.target.checked })} />{t("mc.showPin")}</label>
            </section>
            {warnings.length > 0 && (
              <ul className="space-y-1.5 rounded-xl bg-warn/10 p-3 text-xs text-amber-200 ring-1 ring-inset ring-warn/30" data-testid="mc-warnings">
                {warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle size={14} className="mt-0.5 shrink-0" />{w}</li>)}
              </ul>
            )}
            <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-wrap items-center gap-2 border-t border-line bg-surface p-4">
              <button className="btn-primary" disabled={busy || !dirty} onClick={save} data-testid="mc-save">{busy ? <Loader2 size={17} className="animate-spin" /> : <Save size={17} />}{t("mc.save")}</button>
              <button className="btn-ghost" onClick={reset} data-testid="mc-reset"><RotateCcw size={17} />{t("mc.reset")}</button>
              <span className="text-xs text-muted" data-testid="mc-dirty">{dirty ? t("mc.unsaved") : t("mc.upToDate")}</span>
            </div>
          </div>
          <div className="min-w-0">
            <div ref={box} className="w-full" data-testid="mc-preview">
              <div style={{ width: SHEET_PX * scale, height: SHEET_H * scale }} className="overflow-hidden rounded-xl shadow-2xl ring-1 ring-white/10">
                <div style={{ transform: `scale(${scale})`, transformOrigin: "top left", width: SHEET_PX }}>
                  {current && <MenuPoster cfg={cfg!} products={products} table={current} host={host} />}
                </div>
              </div>
            </div>
            <p className="mt-3 text-xs text-muted">{t("mc.previewNote")}</p>
          </div>
        </div>
      )}
      {/* Portal to <body> so the printed sheets start at the page origin, not inside the admin layout padding */}
      {ready && typeof document !== "undefined" && createPortal(
        <div className="mc-print hidden" data-testid="mc-sheets">
          {printTables.map((x) => <MenuPoster key={x.table} cfg={cfg!} products={products} table={x} host={host} />)}
        </div>, document.body)}
    </div>
  );
}
