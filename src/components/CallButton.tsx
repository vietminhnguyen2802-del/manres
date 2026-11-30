"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Phone, X } from "lucide-react";
import { useApp } from "@/components/Providers";
import { Sheet } from "@/components/ui";
import { SITE } from "@/lib/site";

// Phones dial straight away; desktops (no tel: handler) get a dialog with the number, copy and a QR to scan.
export function CallButton({ className = "", children, label }: { className?: string; children: React.ReactNode; label?: string }) {
  const { t, toast } = useApp();
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState("");
  useEffect(() => { if (open && !qr) QRCode.toDataURL(SITE.phoneHref, { width: 220, margin: 1 }).then(setQr).catch(() => {}); }, [open, qr]);
  const onClick = (e: React.MouseEvent) => {
    const phone = window.matchMedia("(pointer: coarse)").matches && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    if (phone) return; // let the tel: link open the dialer
    e.preventDefault(); setOpen(true);
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(SITE.phone); toast(t("call.copied")); } catch { toast(SITE.phone); }
  };
  return (
    <>
      <a href={SITE.phoneHref} onClick={onClick} className={className} aria-label={label} data-testid="call-btn">{children}</a>
      <Sheet open={open} onClose={() => setOpen(false)} label={t("call.title")} testid="call-dialog">
        <div className="relative space-y-5 p-6 text-center sm:p-8">
          <button type="button" onClick={() => setOpen(false)} className="icon-btn absolute right-4 top-4" aria-label={t("close")}><X size={18} /></button>
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-primary/15 text-primary"><Phone size={26} /></span>
          <div><p className="text-sm text-muted">{t("call.title")}</p><p className="mt-1 text-3xl font-bold tabular-nums tracking-wide">{SITE.phone}</p></div>
          {qr && <div className="mx-auto w-fit rounded-2xl bg-white p-3"><img src={qr} alt={t("call.scan")} width={180} height={180} /></div>}
          <p className="text-sm text-muted">{t("call.scan")}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button type="button" onClick={copy} className="btn-primary"><Copy size={17} />{t("call.copy")}</button>
            <a href={SITE.phoneHref} className="btn-ghost"><Phone size={17} />{t("call.app")}</a>
          </div>
          <p className="text-xs text-neutral-400">{t("call.demo")}</p>
        </div>
      </Sheet>
    </>
  );
}
