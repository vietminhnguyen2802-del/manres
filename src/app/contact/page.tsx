"use client";
import { MapPin, Clock, Phone, QrCode, ArrowUpRight } from "lucide-react";
import { useApp } from "@/components/Providers";
import { SITE } from "@/lib/site";
import { CallButton } from "@/components/CallButton";

export default function Page() {
  const { t, openPicker } = useApp();
  const rows: [any, string, string, string?][] = [
    [MapPin, t("contact.addr"), SITE.address, SITE.mapUrl], [Clock, t("contact.hours"), `${SITE.hours}, ${t("contact.daily")}`],
    [Phone, t("contact.phone"), SITE.phone, SITE.phoneHref], [QrCode, t("contact.qr"), t("contact.qrVal"), "scan"],
  ];
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
      <div className="space-y-6">
        <div><p className="eyebrow">Lửa Hồng</p><h1 className="h-display mt-1 text-4xl sm:text-5xl">{t("nav.contact")}</h1><p className="mt-3 max-w-md text-muted">{t("contact.sub")}</p></div>
        <div className="card divide-y divide-line">
          {rows.map(([I, k, v, href]) => (
            <div key={k} className="flex items-center gap-4 p-4 sm:p-5">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary"><I size={20} /></span>
              <div className="min-w-0 flex-1"><div className="text-xs text-muted">{k}</div><div className="font-semibold">{v}</div></div>
              {href === "scan" ? <button type="button" onClick={() => openPicker(true)} className="icon-btn" aria-label={t("contact.scan")} data-testid="scan-qr-entry"><ArrowUpRight size={18} /></button>
                : href && (href.startsWith("tel")
                ? <CallButton className="icon-btn" label={t("contact.call")}><ArrowUpRight size={18} /></CallButton>
                : <a href={href} target="_blank" rel="noreferrer" className="icon-btn" aria-label={t("contact.map")}><ArrowUpRight size={18} /></a>)}
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-3"><CallButton className="btn-primary"><Phone size={17} />{t("contact.call")}</CallButton><button type="button" onClick={() => openPicker(true)} className="btn-ghost"><QrCode size={17} />{t("contact.scan")}</button><a href={SITE.mapUrl} target="_blank" rel="noreferrer" className="btn-ghost"><MapPin size={17} />{t("contact.map")}</a></div>
        <p className="text-xs text-neutral-400">{t("demo")}</p>
      </div>
      <div className="relative aspect-[4/5] overflow-hidden rounded-4xl bg-surface ring-1 ring-white/10 max-lg:aspect-[4/3]" data-testid="contact-map">
        <iframe src={SITE.mapEmbed} title={`${t("contact.addr")}: ${SITE.address}`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen className="absolute inset-0 h-full w-full border-0" />
        <a href={SITE.mapUrl} target="_blank" rel="noreferrer" className="btn-primary absolute bottom-4 right-4 shadow-lg"><MapPin size={17} />{t("contact.map")}</a>
      </div>
    </div>
  );
}
