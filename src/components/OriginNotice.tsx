"use client";
import { AlertTriangle, Link2 } from "lucide-react";
import { useApp } from "@/components/Providers";

// Shows which address the QR codes carry and warns when phones could not open it.
export function OriginNotice({ origin, source, warning, compact = false }: { origin?: string; source?: string; warning?: boolean; compact?: boolean }) {
  const { t } = useApp();
  if (!origin) return null;
  const src = t(`qo.src.${source ?? "request"}`);
  return (
    <div className={`space-y-2 print:hidden ${compact ? "text-left" : ""}`} data-testid="qr-origin">
      <p className="flex items-start gap-2 text-xs text-muted">
        <Link2 size={14} className="mt-0.5 shrink-0" />
        <span className="min-w-0">{t("qo.label")}: <b className="break-all text-neutral-200" data-testid="qr-origin-url">{origin}</b> <span className="whitespace-nowrap">({src})</span></span>
      </p>
      {warning ? (
        <p className="flex items-start gap-2 rounded-2xl bg-warn/10 p-3 text-sm text-amber-200 ring-1 ring-inset ring-warn/30" role="alert" data-testid="qr-origin-warning">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" /><span className="min-w-0">{t("qo.warn")}</span>
        </p>
      ) : source === "lan-auto" ? (
        <p className="text-xs text-muted">{t("qo.lanNote")}</p>
      ) : null}
    </div>
  );
}
