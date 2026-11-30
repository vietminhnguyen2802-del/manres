"use client";
import Image, { ImageProps } from "next/image";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";

// next/image with fallback to the generated SVG tile when a product photo fails to load.
export function Img({ src, alt, className = "", ...rest }: Omit<ImageProps, "src"> & { src?: string | null }) {
  const [s, setS] = useState(src || "");
  useEffect(() => setS(src || ""), [src]);
  if (!s) return <div className={`skeleton ${className}`} aria-hidden />;
  const raw = s.startsWith("/api/") || s.startsWith("data:") || s.endsWith(".svg") || /^https?:/.test(s);
  return (
    <Image src={s} alt={alt} unoptimized={raw} className={`bg-white/[.04] ${className}`} {...rest}
      onError={() => { const m = s.match(/\/images\/products\/([a-z0-9-]+)\.jpg/); if (m) setS(`/api/img/${m[1]}`); }} />
  );
}

export function Chili({ size = 14, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M14.6 3.2c.4-.6 1.2-.7 1.7-.3.5.4.6 1.1.3 1.6-.5.8-.6 1.4-.4 2 1.6.2 3 1.4 3.3 3.1.6 3.7-2.6 9.5-9.8 11.9-2.4.8-4.8.6-6.4-.4-.6-.4-.5-1.3.2-1.5 3.7-1.3 6-3.4 7.5-6.1.8-1.5 1.5-3.3 2.2-4.7.4-.8 1-1.3 1.6-1.6-.2-1.3.2-2.6.8-4Z" />
    </svg>
  );
}

export function SpiceMeter({ level, label }: { level: number; label?: string }) {
  if (!level) return null;
  return (
    <span role="img" className="inline-flex items-center gap-0.5 text-danger" aria-label={label ? `${label} ${level}/3` : `${level}/3`} title={label ? `${label} ${level}/3` : undefined}>
      {[1, 2, 3].map((i) => <Chili key={i} size={13} className={i <= level ? "" : "opacity-25"} />)}
    </span>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, size = "md", label = "" }: { value: number; onChange: (v: number) => void; min?: number; max?: number; size?: "sm" | "md"; label?: string }) {
  const b = size === "sm" ? "h-9 w-9" : "h-11 w-11";
  return (
    <div className="inline-flex items-center rounded-full bg-black/40 ring-1 ring-inset ring-white/10">
      <button type="button" aria-label="minus" className={`${b} grid place-items-center rounded-full transition hover:bg-white/10 disabled:opacity-40`} disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))}><Minus size={16} /></button>
      <span className="min-w-7 text-center text-sm font-bold tabular-nums" aria-live="polite" aria-label={label ? `${label}: ${value}` : undefined}>{value}</span>
      <button type="button" aria-label="plus" className={`${b} grid place-items-center rounded-full transition hover:bg-white/10 disabled:opacity-40`} disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))}><Plus size={16} /></button>
    </div>
  );
}

// Bottom sheet on mobile, centred dialog on larger screens. Smooth enter + exit transitions.
export function Sheet({ open, onClose, children, label, wide = false, testid }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string; wide?: boolean; testid?: string }) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      const id = setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 170);
      return () => clearTimeout(id);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    window.addEventListener("keydown", k);
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = prev; };
  }, [open, onClose]);

  if (!rendered || typeof document === "undefined") return null;
  // Portal to <body> so parent spacing utilities (space-y-*) never offset the fixed overlay.
  return createPortal(
    <div className="fixed inset-0 z-[85] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={label} data-testid={testid}>
      <button
        aria-label="close"
        tabIndex={-1}
        className={`absolute inset-0 bg-black/70 backdrop-blur-sm ${closing ? "animate-backdrop-out" : "animate-backdrop-in"}`}
        onClick={onClose}
      />
      <div
        className={`relative max-h-[92svh] w-full overflow-y-auto rounded-t-[28px] border border-line bg-surface shadow-sheet will-change-transform sm:rounded-[28px] ${wide ? "sm:max-w-3xl" : "sm:max-w-md"} ${closing ? "animate-sheet-out" : "animate-sheet-in"}`}
      >
        <div className="sticky top-0 z-10 flex justify-center pt-2 sm:hidden"><span className="h-1.5 w-10 rounded-full bg-white/25" /></div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export const timeAgo = (iso: string, lang: string) => {
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 45) return lang === "vi" ? "vừa xong" : "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return lang === "vi" ? `${m || 1} phút trước` : `${m || 1} min ago`;
  const h = Math.floor(m / 60);
  return lang === "vi" ? `${h} giờ trước` : `${h} h ago`;
};
