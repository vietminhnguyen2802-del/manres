"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { Lang, tr } from "@/lib/i18n";

export interface CartLine { productId: number; quantity: number; note?: string; isAiUpsell?: boolean }
interface Ctx {
  lang: Lang; setLang: (l: Lang) => void; t: (k: string) => string; L: (o: any, f?: string) => string;
  cart: CartLine[]; add: (id: number, qty?: number, note?: string, isAiUpsell?: boolean) => void; setQty: (id: number, q: number) => void; setNote: (id: number, n: string) => void; clear: () => void; count: number; qtyOf: (id: number) => number; bump: number;
  table: { id: number; number: string } | null; refreshTable: () => Promise<void>; pinRequired: boolean;
  openTable: (body: { table: string; k?: string; pin?: string }) => Promise<{ ok: boolean; error?: string }>;
  picker: boolean; pickerScan: boolean; openPicker: (scan?: boolean) => void; closePicker: () => void;
  toast: (m: string, kind?: "ok" | "err") => void; toasts: { id: number; m: string; kind: string }[];
  sheet: number | null; openProduct: (id: number) => void; closeProduct: () => void;
}
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);

export function Providers({ children }: { children: ReactNode }) {
  const [lang, setLangS] = useState<Lang>("vi");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [table, setTable] = useState<Ctx["table"]>(null);
  const [toasts, setToasts] = useState<Ctx["toasts"]>([]);
  const [sheet, setSheet] = useState<number | null>(null);
  const [bump, setBump] = useState(0);
  const [pinRequired, setPinRequired] = useState(false), [picker, setPicker] = useState(false), [pickerScan, setPickerScan] = useState(false);

  useEffect(() => {
    try {
      const l = localStorage.getItem("lang"); if (l === "en" || l === "vi") setLangS(l);
      const c = localStorage.getItem("cart"); if (c) setCart(JSON.parse(c));
    } catch {}
  }, []);
  useEffect(() => { try { localStorage.setItem("cart", JSON.stringify(cart)); } catch {} }, [cart]);
  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (l: Lang) => { setLangS(l); try { localStorage.setItem("lang", l); } catch {} };

  const toast = useCallback((m: string, kind: "ok" | "err" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((x) => [...x.slice(-2), { id, m, kind }]);
    setTimeout(() => setToasts((x) => x.filter((y) => y.id !== id)), 3200);
  }, []);

  const refreshTable = useCallback(async () => {
    const sp = new URLSearchParams(window.location.search);
    const body = sp.get("table") ? { table: sp.get("table"), k: sp.get("k") || undefined } : {};
    const r = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json();
    if (typeof j.pinRequired === "boolean") setPinRequired(j.pinRequired);
    if (!r.ok) { toast(tr(j.error, lang), "err"); return; }
    setTable(j.table);
  }, [toast]); // eslint-disable-line react-hooks/exhaustive-deps

  // Manual entry or in-page QR scan; the server still decides and signs the table cookie.
  const openTable = useCallback(async (body: { table: string; k?: string; pin?: string }) => {
    const r = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (typeof j.pinRequired === "boolean") setPinRequired(j.pinRequired);
    if (!r.ok) return { ok: false, error: j.error ?? "error" };
    setTable(j.table);
    return { ok: !!j.table };
  }, []);
  useEffect(() => { refreshTable(); }, [refreshTable]);

  const v = useMemo<Ctx>(() => ({
    lang, setLang, t: (k) => tr(k, lang),
    L: (o, f = "name") => (lang === "en" ? o?.[`${f}_en`] || o?.[f] : o?.[f]) ?? "",
    cart, count: cart.reduce((s, l) => s + l.quantity, 0), bump,
    qtyOf: (id) => cart.find((l) => l.productId === id)?.quantity ?? 0,
    add: (id, qty = 1, note, isAiUpsell = false) => {
      setBump((b) => b + 1);
      setCart((c) => {
        const x = c.find((l) => l.productId === id);
        if (!x) return [...c, { productId: id, quantity: Math.min(99, qty), ...(note ? { note } : {}), ...(isAiUpsell ? { isAiUpsell: true } : {}) }];
        return c.map((l) => (l === x ? { ...l, quantity: Math.min(99, l.quantity + qty), ...(note ? { note } : {}), ...(isAiUpsell || l.isAiUpsell ? { isAiUpsell: true } : {}) } : l));
      });
    },
    setQty: (id, q) => setCart((c) => (q <= 0 ? c.filter((l) => l.productId !== id) : c.map((l) => (l.productId === id ? { ...l, quantity: Math.min(99, q) } : l)))),
    setNote: (id, n) => setCart((c) => c.map((l) => (l.productId === id ? { ...l, note: n } : l))),
    clear: () => setCart([]), table, refreshTable, toast, toasts, pinRequired, openTable,
    picker, pickerScan, openPicker: (scan?: boolean) => { setPickerScan(scan === true); setPicker(true); } /* onClick passes an event, not true */, closePicker: () => setPicker(false),
    sheet, openProduct: (id) => setSheet(id), closeProduct: () => setSheet(null),
  }), [lang, cart, table, refreshTable, toast, toasts, sheet, bump, pinRequired, openTable, picker, pickerScan]);

  return <C.Provider value={v}>{children}</C.Provider>;
}
